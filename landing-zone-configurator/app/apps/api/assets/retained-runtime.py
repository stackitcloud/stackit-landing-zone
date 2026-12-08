"""Deterministic public runtime archives; bounded, link-free extraction."""
import gzip
import hashlib
import os
import re
import sys
import tarfile
from pathlib import Path, PurePosixPath

MAX_BYTES = 12 * 1024**3
MAX_FILES = 100000

def digest(path):
    value = hashlib.sha256()
    with open(path, 'rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()

def pack(root, output, encoding="gzip"):
    if encoding not in ("gzip", "xz"):
        raise ValueError("Unsupported runtime archive encoding")
    def metadata(item):
        if not (item.isfile() or item.isdir()) or item.islnk() or item.issym():
            raise ValueError('Runtime links and special files are forbidden')
        item.uid = item.gid = item.mtime = 0
        item.uname = item.gname = ''
        item.mode &= ~0o022
        return item
    with open(output, 'xb') as destination:
        if encoding == 'xz':
            import lzma
            compressor = lzma.LZMAFile(destination, 'w', preset=3)
        else:
            compressor = gzip.GzipFile(filename='', mode='wb', fileobj=destination, mtime=0)
        with compressor as compressed, tarfile.open(fileobj=compressed, mode='w', format=tarfile.GNU_FORMAT, dereference=False) as archive:
            archive.add(root, arcname='.', filter=metadata)
    return digest(output)

def unpack(archive, expected, root):
    if not re.fullmatch('[a-f0-9]{64}', expected) or digest(archive) != expected:
        raise ValueError('Runtime archive checksum mismatch')
    if not hasattr(tarfile, 'data_filter'):
        raise ValueError('Safe runtime extraction unavailable')
    selected, size = [], 0
    with tarfile.open(archive, 'r:*') as source:
        for item in source:
            name = PurePosixPath(item.name)
            if name.is_absolute() or '..' in name.parts or '\\' in item.name or not (item.isfile() or item.isdir()) or item.islnk() or item.issym():
                raise ValueError('Unsafe runtime archive entry')
            size += item.size
            if size > MAX_BYTES or len(selected) >= MAX_FILES:
                raise ValueError('Runtime archive exceeds budget')
            selected.append(item)
        os.umask(0o077)
        Path(root).mkdir(mode=0o700, parents=True, exist_ok=True)
        source.extractall(root, members=selected, filter='data')

if __name__ == '__main__':
    if sys.argv[1] == 'pack':
        print(pack(*sys.argv[2:]))
    elif sys.argv[1] == 'unpack':
        unpack(*sys.argv[2:])
    else:
        raise ValueError('Unknown runtime archive operation')
