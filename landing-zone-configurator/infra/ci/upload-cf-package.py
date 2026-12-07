#!/usr/bin/env python3
"""Upload immutable API bits with CF resource matching; never stage or activate."""
import hashlib
import http.client
import json
import os
import posixpath
import re
import ssl
import stat
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile
from pathlib import Path

API = 'https://api.system.01.cf.eu01.stackit.cloud'
MAX_BYTES = 12 * 1024**3
MAX_ZIP = 4 * 1024**3
UUID = re.compile(r'^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$')


def relative_path(value):
    if not value or value.startswith('/') or '\\' in value or any(ord(c) < 32 for c in value) or any(p in ('', '.', '..') for p in value.split('/')):
        raise ValueError('Unsafe package path')
    return value


def inventory(root):
    root = Path(root).resolve()
    result = {}
    total = 0
    def add(path):
        nonlocal total
        name = relative_path(path.relative_to(root).as_posix())
        info = path.lstat()
        mode = stat.S_IMODE(info.st_mode)
        if stat.S_ISLNK(info.st_mode):
            target = os.readlink(path)
            resolved = posixpath.normpath(posixpath.join(posixpath.dirname(name), target))
            if target.startswith('/') or '\\' in target or resolved == '..' or resolved.startswith('../'):
                raise ValueError('Package link escapes root')
            data = target.encode()
            if len(data) > 4096:
                raise ValueError('Package link too large')
            result[name] = dict(size=len(data), sha256=hashlib.sha256(data).hexdigest(), sha1=hashlib.sha1(data, usedforsecurity=False).hexdigest(), mode=mode, link=target)
        elif stat.S_ISREG(info.st_mode):
            a, b = hashlib.sha1(usedforsecurity=False), hashlib.sha256()
            with path.open('rb') as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b''):
                    a.update(block); b.update(block)
            result[name] = dict(size=info.st_size, sha1=a.hexdigest(), sha256=b.hexdigest(), mode=mode, link=None)
        else:
            raise ValueError('Unsupported package entry')
        total += result[name]['size']
        if len(result) > 100000 or total > MAX_BYTES:
            raise ValueError('Package exceeds budget')
    for directory, dirs, files in os.walk(root, followlinks=False):
        for name in list(dirs):
            path = Path(directory) / name
            if path.is_symlink():
                add(path); dirs.remove(name)
        for name in files:
            add(Path(directory) / name)
    if not result:
        raise ValueError('Empty package')
    return result


def resource(name, entry):
    return {'path': name, 'size_in_bytes': entry['size'], 'checksum': {'value': entry['sha1']}, 'mode': oct(entry['mode'])[2:]}


def match_resources(entries, request):
    # Small application code is always sent. Reuse large public runtime assets.
    candidates = [resource(k, v) for k, v in entries.items() if v['link'] is None and v['size'] >= 1024 * 1024]
    matched = {}
    for offset in range(0, len(candidates), 500):
        batch = candidates[offset:offset+500]
        expected = {r['path']: r for r in batch}
        response = request('/v3/resource_matches', 'POST', {'resources': batch})
        if not isinstance(response, dict) or not isinstance(response.get('resources'), list):
            raise ValueError('Invalid CF cache response')
        for item in response['resources']:
            name = item.get('path')
            if name not in expected or name in matched or item != expected[name]:
                raise ValueError('CF cache fingerprint mismatch')
            matched[name] = item
    return matched


def write_zip(root, entries, matched, target):
    with zipfile.ZipFile(target, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for name, entry in sorted(entries.items()):
            if name in matched:
                continue
            info = zipfile.ZipInfo(name)
            info.create_system = 3
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = ((stat.S_IFLNK if entry['link'] is not None else stat.S_IFREG) | entry['mode']) << 16
            h, size = hashlib.sha256(), 0
            with archive.open(info, 'w', force_zip64=True) as output:
                if entry['link'] is not None:
                    data = os.readlink(Path(root) / name).encode()
                    output.write(data); h.update(data); size = len(data)
                else:
                    with (Path(root) / name).open('rb') as stream:
                        for block in iter(lambda: stream.read(1024 * 1024), b''):
                            output.write(block); h.update(block); size += len(block)
            if size != entry['size'] or h.hexdigest() != entry['sha256']:
                raise ValueError('Package changed during compression')
    if Path(target).stat().st_size > MAX_ZIP:
        raise ValueError('Upload exceeds archive budget')


def verify_zip(path, entries):
    seen, size = set(), 0
    with zipfile.ZipFile(path) as archive:
        if len(archive.infolist()) > 200000:
            raise ValueError('Assembled package exceeds entry budget')
        for item in archive.infolist():
            if item.is_dir():
                relative_path(item.filename.rstrip('/'))
                if stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFDIR):
                    raise ValueError('Unsafe assembled directory mode')
                continue
            name = relative_path(item.filename)
            if name not in entries or name in seen:
                raise ValueError('Unexpected assembled package entry')
            seen.add(name)
            expected = entries[name]
            mode = item.external_attr >> 16
            if stat.S_IFMT(mode) not in (0, stat.S_IFREG, stat.S_IFLNK):
                raise ValueError('Unsafe assembled file mode')
            if stat.S_ISLNK(mode) != (expected['link'] is not None) or mode & 0o111 != expected['mode'] & 0o111:
                raise ValueError('Assembled package mode mismatch')
            h, count = hashlib.sha256(), 0
            with archive.open(item) as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b''):
                    h.update(block); count += len(block); size += len(block)
                    if count > expected['size'] or size > MAX_BYTES:
                        raise ValueError('Assembled package exceeds byte budget')
            if count != expected['size'] or h.hexdigest() != expected['sha256']:
                raise ValueError('Assembled package SHA-256 mismatch')
    if seen != set(entries):
        raise ValueError('Assembled package is incomplete')


class CfClient:
    def token(self):
        value = subprocess.check_output(['cf', 'oauth-token'], stderr=subprocess.DEVNULL, text=True).strip()
        if not re.fullmatch(r'bearer [A-Za-z0-9_.-]+', value, re.I):
            raise ValueError('CF authorization unavailable')
        return value

    def json(self, path, method='GET', data=None):
        args = ['cf', 'curl', path, '-X', method]
        if data is not None:
            args += ['-d', json.dumps(data)]
        raw = subprocess.check_output(args, stderr=subprocess.DEVNULL)
        result = json.loads(raw)
        if isinstance(result, dict) and 'errors' in result:
            raise ValueError('CF package request failed')
        return result


def upload_multipart(package, archive, resources, token):
    boundary = 'lzc-' + uuid.uuid4().hex
    before = ('--'+boundary+'\r\nContent-Disposition: form-data; name="resources"\r\nContent-Type: application/json\r\n\r\n'+json.dumps(resources)+'\r\n--'+boundary+'\r\nContent-Disposition: form-data; name="bits"; filename="bits.zip"\r\nContent-Type: application/zip\r\n\r\n').encode()
    after = ('\r\n--'+boundary+'--\r\n').encode()
    connection = http.client.HTTPSConnection(urllib.parse.urlsplit(API).hostname, timeout=120, context=ssl.create_default_context())
    started = time.monotonic()
    try:
        connection.putrequest('POST', '/v3/packages/'+package+'/upload')
        connection.putheader('Authorization', token)
        connection.putheader('Content-Type', 'multipart/form-data; boundary='+boundary)
        connection.putheader('Content-Length', str(len(before)+Path(archive).stat().st_size+len(after)))
        connection.endheaders(); connection.send(before)
        with open(archive, 'rb') as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b''):
                if time.monotonic()-started > 600:
                    raise ValueError('CF delta upload deadline exceeded')
                connection.send(block)
        connection.send(after)
        response = connection.getresponse()
        if response.status not in (200, 201, 202):
            raise ValueError('CF delta upload failed with HTTP '+str(response.status))
        response.read(1024 * 1024)
    finally:
        connection.close()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def download_package(package, token, target):
    opener = urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(urllib.request.Request(API+'/v3/packages/'+package+'/download', headers={'Authorization': token}), timeout=30):
            raise ValueError('CF package download redirect missing')
    except urllib.error.HTTPError as error:
        code, location = error.code, error.headers.get('Location', '')
        error.close()
        if code not in (302, 303, 307):
            raise ValueError('CF package download unavailable') from None
    url = urllib.parse.urlsplit(location)
    if url.scheme != 'https' or url.username or url.password or url.port or url.fragment or not (url.hostname and (url.hostname.endswith('.cf.eu01.stackit.cloud') or url.hostname == 'object.storage.eu01.onstackit.cloud')):
        raise ValueError('Unexpected package download origin')
    # Do not forward the CF token to the signed Object Storage redirect.
    size, started = 0, time.monotonic()
    with opener.open(urllib.request.Request(location), timeout=120) as response, open(target, 'xb') as output:
        for block in iter(lambda: response.read(1024 * 1024), b''):
            size += len(block)
            if size > MAX_ZIP or time.monotonic()-started > 300:
                raise ValueError('CF package download budget exceeded')
            output.write(block)


def upload_bits(app, directory, space, client=None, upload=upload_multipart, download=download_package):
    if not UUID.fullmatch(app) or not UUID.fullmatch(space):
        raise ValueError('Invalid package scope')
    client = client or CfClient()
    selected = client.json('/v3/apps/'+app)
    if selected.get('guid') != app or selected['relationships']['space']['data']['guid'] != space:
        raise ValueError('CF package target mismatch')
    entries = inventory(directory)
    matched = match_resources(entries, client.json)
    with tempfile.TemporaryDirectory(prefix='lzc-cf-upload-') as temp:
        archive = Path(temp)/'delta.zip'
        write_zip(directory, entries, matched, archive)
        package = client.json('/v3/packages', 'POST', {'type':'bits','relationships':{'app':{'data':{'guid':app}}}})['guid']
        if not UUID.fullmatch(package):
            raise ValueError('Invalid created package')
        print(json.dumps({'event':'cf_delta_upload','files':len(entries),'cachedFiles':len(matched),'cachedBytes':sum(entries[n]['size'] for n in matched),'uploadBytes':archive.stat().st_size}), file=sys.stderr, flush=True)
        upload(package, archive, list(matched.values()), client.token())
        for _ in range(150):
            state = client.json('/v3/packages/'+package)
            if state['relationships']['app']['data']['guid'] != app:
                raise ValueError('CF package association changed')
            if state['state'] == 'READY':
                break
            if state['state'] in ('FAILED','EXPIRED'):
                raise ValueError('CF package processing failed')
            time.sleep(2)
        else:
            raise ValueError('CF package processing deadline exceeded')
        combined = Path(temp)/'assembled.zip'
        download(package, client.token(), combined)
        verify_zip(combined, entries)
        print('CF assembled package verified against complete SHA-256 inventory', file=sys.stderr)
        return package


def main():
    if os.environ.get('CF_API_URL') != API or len(sys.argv) != 3 or not re.fullmatch(r'[a-z][a-z0-9-]{0,62}', sys.argv[1]):
        raise ValueError('Invalid CF package invocation')
    app = subprocess.check_output(['cf','app',sys.argv[1],'--guid'], stderr=subprocess.DEVNULL, text=True).strip()
    print(upload_bits(app, sys.argv[2], os.environ.get('LZC_CF_SPACE_ID','')))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        # Never log HTTP headers, signed URLs, CF configuration or token values.
        print('Verified CF package upload failed; no application was activated.', file=sys.stderr)
        sys.exit(1)
