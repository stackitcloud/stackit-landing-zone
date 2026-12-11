"""Normalize verified transport payloads with the release's sealed gzip runtime."""
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile

HEX = re.compile(r'^[a-f0-9]{64}$')
PROVIDER = re.compile(r'^registry\.opentofu\.org/[a-z0-9-]+/[a-z0-9-]+/\d+\.\d+\.\d+/linux_amd64/terraform-provider-[a-zA-Z0-9._-]+$')


def sha(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(chunk)
    return value.hexdigest()


def normalize(root):
    root = Path(root)
    manifest = root / 'dev-provider-transport.json'
    blobs = root / 'dev-provider-payloads'
    if not stat.S_ISDIR(blobs.lstat().st_mode) or not stat.S_ISREG(manifest.lstat().st_mode):
        raise ValueError('Unsafe provider transport')
    data = json.loads(manifest.read_text())
    if set(data) != {'version', 'entries'} or data['version'] != 2 or not isinstance(data['entries'], list) or not 1 <= len(data['entries']) <= 256:
        raise ValueError('Invalid provider transport')
    total, paths, unique = 0, set(), {}
    for entry in data['entries']:
        if not isinstance(entry, dict) or set(entry) != {'path', 'sha256', 'size', 'mode', 'compressedSha256'}:
            raise ValueError('Invalid provider entry')
        if not isinstance(entry['path'], str) or not PROVIDER.fullmatch(entry['path']) or entry['path'] in paths:
            raise ValueError('Invalid provider path')
        if any(not isinstance(entry[k], str) or not HEX.fullmatch(entry[k]) for k in ['sha256', 'compressedSha256']):
            raise ValueError('Invalid provider digest')
        if type(entry['size']) is not int or entry['size'] < 1 or type(entry['mode']) is not int or not 0 <= entry['mode'] <= 0o777 or not entry['mode'] & 0o111:
            raise ValueError('Invalid provider size or mode')
        paths.add(entry['path'])
        total += entry['size']
        if total > 8 * 1024 ** 3:
            raise ValueError('Provider transport exceeds budget')
        previous = unique.get(entry['sha256'])
        if previous is not None and (previous['size'], previous['compressedSha256']) != (entry['size'], entry['compressedSha256']):
            raise ValueError('Conflicting provider payload')
        unique[entry['sha256']] = entry
    prepared = []
    try:
        digests = {}
        for key, entry in unique.items():
            source = blobs / (key + '.gz')
            if not stat.S_ISREG(source.lstat().st_mode) or sha(source) != entry['compressedSha256']:
                raise ValueError('Changed provider payload')
            fd, name = tempfile.mkstemp(prefix='.portable-', dir=blobs)
            temporary = Path(name)
            prepared.append((temporary, source))
            raw, count = hashlib.sha256(), 0
            with os.fdopen(fd, 'wb') as output, gzip.GzipFile(filename='', mode='wb', fileobj=output, compresslevel=6, mtime=0) as encoded:
                with gzip.open(source, 'rb') as decoded:
                    for chunk in iter(lambda: decoded.read(1024 * 1024), b''):
                        count += len(chunk)
                        if count > entry['size']:
                            raise ValueError('Provider output exceeds qualified size')
                        raw.update(chunk)
                        encoded.write(chunk)
            if count != entry['size'] or raw.hexdigest() != key:
                raise ValueError('Restored provider differs from qualified bytes')
            digests[key] = sha(temporary)
        for temporary, source in prepared:
            os.replace(temporary, source)
        for entry in data['entries']:
            entry['compressedSha256'] = digests[entry['sha256']]
        encoded = json.dumps(data, separators=(',', ':')).encode()
        fd, name = tempfile.mkstemp(prefix='.portable-manifest-', dir=root)
        temporary = Path(name)
        prepared.append((temporary, manifest))
        with os.fdopen(fd, 'wb') as output:
            output.write(encoded)
        os.replace(temporary, manifest)
        print(json.dumps({'event': 'portable_provider_transport', 'entries': len(data['entries']), 'manifestSha256': hashlib.sha256(encoded).hexdigest()}), flush=True)
    finally:
        for temporary, _ in prepared:
            temporary.unlink(missing_ok=True)


if __name__ == '__main__':
    try:
        normalize(sys.argv[1])
    except Exception:
        raise SystemExit('Portable provider transport validation failed; no application was activated.')
