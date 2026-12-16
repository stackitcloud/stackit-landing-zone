#!/usr/bin/env python3
"""Upload immutable API bits with CF resource matching; never stage or activate."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import http.client
import json
import math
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


class UploadError(ValueError):
    pass


def relative_path(value):
    if not value or value.startswith('/') or '\\' in value or any(ord(c) < 32 for c in value) or any(p in ('', '.', '..') for p in value.split('/')):
        raise UploadError('Unsafe package path')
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
                raise UploadError('Package link escapes root')
            data = target.encode()
            if len(data) > 4096:
                raise UploadError('Package link too large')
            result[name] = dict(size=len(data), sha256=hashlib.sha256(data).hexdigest(), sha1=hashlib.sha1(data, usedforsecurity=False).hexdigest(), mode=mode, link=target)
        elif stat.S_ISREG(info.st_mode):
            a, b = hashlib.sha1(usedforsecurity=False), hashlib.sha256()
            with path.open('rb') as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b''):
                    a.update(block); b.update(block)
            result[name] = dict(size=info.st_size, sha1=a.hexdigest(), sha256=b.hexdigest(), mode=mode, link=None)
        else:
            raise UploadError('Unsupported package entry')
        total += result[name]['size']
        if len(result) > 100000 or total > MAX_BYTES:
            raise UploadError('Package exceeds budget')
    for directory, dirs, files in os.walk(root, followlinks=False):
        for name in list(dirs):
            path = Path(directory) / name
            if path.is_symlink():
                add(path); dirs.remove(name)
        for name in files:
            add(Path(directory) / name)
    if not result:
        raise UploadError('Empty package')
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
            raise UploadError('Invalid CF cache response')
        for item in response['resources']:
            name = item.get('path')
            if name not in expected or name in matched or item != expected[name]:
                raise UploadError('CF cache fingerprint mismatch')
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
                raise UploadError('Package changed during compression')
    if Path(target).stat().st_size > MAX_ZIP:
        raise UploadError('Upload exceeds archive budget')


def verify_zip(path, entries):
    seen, size = set(), 0
    with zipfile.ZipFile(path) as archive:
        if len(archive.infolist()) > 200000:
            raise UploadError('Assembled package exceeds entry budget')
        for item in archive.infolist():
            if item.is_dir():
                relative_path(item.filename.rstrip('/'))
                if stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFDIR):
                    raise UploadError('Unsafe assembled directory mode')
                continue
            name = relative_path(item.filename)
            if name not in entries or name in seen:
                raise UploadError('Unexpected assembled package entry')
            seen.add(name)
            expected = entries[name]
            mode = item.external_attr >> 16
            if stat.S_IFMT(mode) not in (0, stat.S_IFREG, stat.S_IFLNK):
                raise UploadError('Unsafe assembled file mode')
            if stat.S_ISLNK(mode) != (expected['link'] is not None) or mode & 0o111 != expected['mode'] & 0o111:
                raise UploadError('Assembled package mode mismatch')
            h, count = hashlib.sha256(), 0
            with archive.open(item) as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b''):
                    h.update(block); count += len(block); size += len(block)
                    if count > expected['size'] or size > MAX_BYTES:
                        raise UploadError('Assembled package exceeds byte budget')
            if count != expected['size'] or h.hexdigest() != expected['sha256']:
                raise UploadError('Assembled package SHA-256 mismatch')
    if seen != set(entries):
        raise UploadError('Assembled package is incomplete')


class CfClient:
    def token(self):
        value = subprocess.check_output(['cf', 'oauth-token'], stderr=subprocess.DEVNULL, text=True).strip()
        if not re.fullmatch(r'bearer [A-Za-z0-9_.-]+', value, re.I):
            raise UploadError('CF authorization unavailable')
        return value

    def json(self, path, method='GET', data=None):
        args = ['cf', 'curl', path, '-X', method]
        if data is not None:
            args += ['-d', json.dumps(data)]
        raw = subprocess.check_output(args, stderr=subprocess.DEVNULL)
        result = json.loads(raw)
        if isinstance(result, dict) and 'errors' in result:
            raise UploadError('CF package request failed')
        return result


def upload_deadline(size):
    if type(size) is not int or size <= 0 or size > MAX_ZIP:
        raise UploadError('Invalid upload size')
    # Parallel CF uploads have measured about 80 KiB/s. Budget 64 KiB/s with a fifteen-minute
    # floor plus size-based headroom, retaining the existing thirty-minute cap.
    return min(1800, max(900, 120 + math.ceil(size / (64 * 1024))))


def upload_multipart(package, archive, resources, token):
    size = Path(archive).stat().st_size
    deadline = upload_deadline(size)
    boundary = 'lzc-' + uuid.uuid4().hex
    before = ('--'+boundary+'\r\nContent-Disposition: form-data; name="resources"\r\nContent-Type: application/json\r\n\r\n'+json.dumps(resources)+'\r\n--'+boundary+'\r\nContent-Disposition: form-data; name="bits"; filename="bits.zip"\r\nContent-Type: application/zip\r\n\r\n').encode()
    after = ('\r\n--'+boundary+'--\r\n').encode()
    connection = http.client.HTTPSConnection(urllib.parse.urlsplit(API).hostname, timeout=120, context=ssl.create_default_context())
    started = time.monotonic()
    sent, last_progress = 0, 0
    try:
        connection.putrequest('POST', '/v3/packages/'+package+'/upload')
        connection.putheader('Authorization', token)
        connection.putheader('Content-Type', 'multipart/form-data; boundary='+boundary)
        connection.putheader('Content-Length', str(len(before)+size+len(after)))
        connection.endheaders(); connection.send(before)
        with open(archive, 'rb') as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b''):
                elapsed = time.monotonic()-started
                if elapsed > deadline:
                    print(json.dumps({'event':'cf_delta_upload_expired','bytesSent':sent,'uploadBytes':size,'elapsedSeconds':int(elapsed),'deadlineSeconds':deadline}), file=sys.stderr, flush=True)
                    raise UploadError('CF delta upload deadline exceeded')
                connection.send(block)
                sent += len(block)
                if elapsed-last_progress >= 60:
                    print(json.dumps({'event':'cf_delta_upload_progress','bytesSent':sent,'uploadBytes':size,'elapsedSeconds':int(elapsed),'deadlineSeconds':deadline}), file=sys.stderr, flush=True)
                    last_progress = elapsed
        connection.send(after)
        response = connection.getresponse()
        if response.status not in (200, 201, 202):
            raise UploadError('CF delta upload failed with HTTP '+str(response.status))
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
            raise UploadError('CF package download redirect missing')
    except urllib.error.HTTPError as error:
        code, location = error.code, error.headers.get('Location', '')
        error.close()
        if code not in (302, 303, 307):
            raise UploadError('CF package download unavailable') from None
    url = urllib.parse.urlsplit(location)
    if url.scheme != 'https' or url.username or url.password or url.port or url.fragment or not (url.hostname and (url.hostname.endswith('.cf.eu01.stackit.cloud') or url.hostname == 'object.storage.eu01.onstackit.cloud')):
        raise UploadError('Unexpected package download origin')
    # Do not forward the CF token to the signed Object Storage redirect.
    download_verified_source(opener, location, target)


def download_verified_source(opener, location, target, chunk=32 * 1024**2):
    # The assembled ZIP may include gigabytes of matched CF resources. Bound
    # aggregate bytes and wall time, then verify every file against inventory.
    started = time.monotonic()
    deadline = started + 1200

    def request(start, end):
        if time.monotonic() >= deadline:
            raise UploadError('CF package download budget exceeded')
        headers = {'Range': f'bytes={start}-{end}', 'Accept-Encoding': 'identity'}
        return opener.open(urllib.request.Request(location, headers=headers), timeout=120)

    def transfer(response, output, limit):
        size = 0
        for block in iter(lambda: response.read(1024 * 1024), b''):
            size += len(block)
            if size > limit or time.monotonic() >= deadline:
                raise UploadError('CF package download budget exceeded')
            output.write(block)
        return size

    def part(response, output, start, end, total):
        if response.status != 206 or response.headers.get('Content-Range') != f'bytes {start}-{end}/{total}':
            raise UploadError('Unexpected CF package range')
        output.seek(start)
        if transfer(response, output, end-start+1) != end-start+1:
            raise UploadError('Truncated CF package range')

    with request(0, chunk-1) as first, open(target, 'xb') as output:
        if getattr(first, 'status', 200) == 200:
            # Some storage gateways ignore Range and deliver the complete file.
            return transfer(first, output, MAX_ZIP)
        header = first.headers.get('Content-Range', '')
        match = re.fullmatch(r'bytes 0-[0-9]+/([0-9]{1,10})', header)
        if not match or not 0 < (total := int(match[1])) <= MAX_ZIP:
            raise UploadError('Invalid CF package size')
        part(first, output, 0, min(total, chunk)-1, total)

    def fetch(start):
        end = min(start + chunk, total) - 1
        with request(start, end) as response, open(target, 'r+b') as output:
            part(response, output, start, end, total)

    with ThreadPoolExecutor(max_workers=4) as pool:
        for index, _ in enumerate(pool.map(fetch, range(chunk, total, chunk)), start=2):
            print(json.dumps({'event': 'cf_package_download', 'bytesVerifiedForRange': min(index*chunk, total),
                              'totalBytes': total, 'elapsedSeconds': int(time.monotonic()-started)}), file=sys.stderr)
    return total


def upload_bits(app, directory, space, client=None, upload=upload_multipart, download=download_package):
    if not UUID.fullmatch(app) or not UUID.fullmatch(space):
        raise UploadError('Invalid package scope')
    client = client or CfClient()
    selected = client.json('/v3/apps/'+app)
    if selected.get('guid') != app or selected['relationships']['space']['data']['guid'] != space:
        raise UploadError('CF package target mismatch')
    entries = inventory(directory)
    matched = match_resources(entries, client.json)
    with tempfile.TemporaryDirectory(prefix='lzc-cf-upload-') as temp:
        archive = Path(temp)/'delta.zip'
        write_zip(directory, entries, matched, archive)
        package = client.json('/v3/packages', 'POST', {'type':'bits','relationships':{'app':{'data':{'guid':app}}}})['guid']
        if not UUID.fullmatch(package):
            raise UploadError('Invalid created package')
        print(json.dumps({'event':'cf_delta_upload','files':len(entries),'sourceBytes':sum(e['size'] for e in entries.values()),'retainedArchiveBytes':sum(e['size'] for n,e in entries.items() if n.startswith('retained-inspection/') and n.endswith(('.tar.xz','.tar.gz'))),'cachedFiles':len(matched),'cachedBytes':sum(entries[n]['size'] for n in matched),'uploadBytes':archive.stat().st_size}), file=sys.stderr, flush=True)
        upload(package, archive, list(matched.values()), client.token())
        for _ in range(150):
            state = client.json('/v3/packages/'+package)
            if state['relationships']['app']['data']['guid'] != app:
                raise UploadError('CF package association changed')
            if state['state'] == 'READY':
                break
            if state['state'] in ('FAILED','EXPIRED'):
                raise UploadError('CF package processing failed')
            time.sleep(2)
        else:
            raise UploadError('CF package processing deadline exceeded')
        combined = Path(temp)/'assembled.zip'
        download(package, client.token(), combined)
        verify_zip(combined, entries)
        print('CF assembled package verified against complete SHA-256 inventory', file=sys.stderr)
        return package


def main():
    if os.environ.get('CF_API_URL') != API or len(sys.argv) != 3 or not re.fullmatch(r'[a-z][a-z0-9-]{0,62}', sys.argv[1]):
        raise UploadError('Invalid CF package invocation')
    app = subprocess.check_output(['cf','app',sys.argv[1],'--guid'], stderr=subprocess.DEVNULL, text=True).strip()
    print(upload_bits(app, sys.argv[2], os.environ.get('LZC_CF_SPACE_ID','')))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # Only our fixed diagnostic messages are loggable. Library errors may
        # contain signed URLs, CF configuration or authorization values.
        reason = str(error) if isinstance(error, UploadError) else type(error).__name__
        print('Verified CF package upload failed ('+reason+'); no application was activated.', file=sys.stderr)
        sys.exit(1)
