"""Deterministic public runtime archives; bounded, link-free extraction."""
import gzip
import hashlib
import os
import shutil
import stat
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

def matching_donor(donor, relative, member, stream):
    candidate = Path(donor)
    for part in relative.parts:
        candidate = candidate / part
        try:
            info = candidate.lstat()
        except FileNotFoundError:
            return None
        if stat.S_ISLNK(info.st_mode):
            raise ValueError('Unsafe runtime deduplication source')
    if not stat.S_ISREG(info.st_mode) or info.st_size != member.size or (stat.S_IMODE(info.st_mode) & ~0o200) != (member.mode & ~0o200):
        return None
    if info.st_mode & 0o022:
        raise ValueError('Writable runtime deduplication source')
    with open(candidate, 'rb') as current:
        if os.fstat(current.fileno()).st_ino != info.st_ino:
            raise ValueError('Runtime deduplication source changed')
        wanted, existing = hashlib.sha256(), hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            wanted.update(chunk)
        for chunk in iter(lambda: current.read(1024 * 1024), b''):
            existing.update(chunk)
        if wanted.digest() != existing.digest():
            return None
    return candidate, info


def unpack(archive, expected, root, donor=None):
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
        if donor is None:
            source.extractall(root, members=selected, filter='data')
            return
        donor_info = Path(donor).lstat()
        if not stat.S_ISDIR(donor_info.st_mode) or donor_info.st_mode & 0o022:
            raise ValueError('Unsafe runtime deduplication root')
        for item in selected:
            member = tarfile.data_filter(item, str(root))
            relative = PurePosixPath(member.name)
            destination = Path(root).joinpath(*relative.parts)
            if member.isdir():
                destination.mkdir(mode=0o700, parents=True, exist_ok=True)
                continue
            destination.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            if destination.exists() or destination.is_symlink():
                raise ValueError('Duplicate runtime archive entry')
            with source.extractfile(item) as stream:
                match = matching_donor(donor, relative, member, stream)
            if match is not None:
                candidate, original = match
                os.link(candidate, destination, follow_symlinks=False)
                linked = destination.lstat()
                if not stat.S_ISREG(linked.st_mode) or (linked.st_dev, linked.st_ino) != (original.st_dev, original.st_ino):
                    destination.unlink()
                    raise ValueError('Runtime deduplication source changed')
            else:
                with source.extractfile(item) as stream, open(destination, 'xb') as output:
                    shutil.copyfileobj(stream, output, 1024 * 1024)
                os.chmod(destination, member.mode)

if __name__ == '__main__':
    if sys.argv[1] == 'pack':
        print(pack(*sys.argv[2:]))
    elif sys.argv[1] == 'unpack':
        unpack(*sys.argv[2:])
    else:
        raise ValueError('Unknown runtime archive operation')
