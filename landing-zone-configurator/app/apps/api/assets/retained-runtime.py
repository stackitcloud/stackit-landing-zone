"""Deterministic public runtime archives; bounded, link-free extraction."""
import gzip
import hashlib
import io
import json
import os
import shutil
import stat
import re
import sys
import tarfile
from pathlib import Path, PurePosixPath

MAX_BYTES = 12 * 1024**3
MAX_FILES = 100000
SHARED_MANIFEST = '.__lzc_shared_runtime_v1__.json'
MAX_MANIFEST = 16 * 1024**2

def digest(path):
    value = hashlib.sha256()
    with open(path, 'rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()

def pack(root, output, encoding="gzip", donor=None):
    if encoding not in ("gzip", "xz"):
        raise ValueError("Unsupported runtime archive encoding")
    shared = []
    def metadata(item):
        if not (item.isfile() or item.isdir()) or item.islnk() or item.issym():
            raise ValueError('Runtime links and special files are forbidden')
        item.uid = item.gid = item.mtime = 0
        item.uname = item.gname = ''
        item.mode &= 0o755
        relative = PurePosixPath(item.name)
        if relative == PurePosixPath(SHARED_MANIFEST):
            raise ValueError('Reserved runtime archive entry')
        if donor is not None and item.isfile():
            with open(Path(root).joinpath(*relative.parts), 'rb') as stream:
                match = matching_donor(donor, relative, item, stream)
            if match is not None:
                candidate, _ = match
                shared.append({'path': relative.as_posix(), 'size': item.size,
                               'mode': item.mode, 'sha256': digest(candidate)})
                return None
        return item
    with open(output, 'xb') as destination:
        if encoding == 'xz':
            import lzma
            compressor = lzma.LZMAFile(destination, 'w', preset=3)
        else:
            compressor = gzip.GzipFile(filename='', mode='wb', fileobj=destination, mtime=0)
        with compressor as compressed, tarfile.open(fileobj=compressed, mode='w', format=tarfile.GNU_FORMAT, dereference=False) as archive:
            archive.add(root, arcname='.', filter=metadata)
            if shared:
                payload = json.dumps({'version': 1, 'files': shared}, sort_keys=True,
                                     separators=(',', ':')).encode()
                if len(payload) > MAX_MANIFEST or len(shared) > MAX_FILES:
                    raise ValueError('Shared runtime manifest exceeds budget')
                entry = tarfile.TarInfo(SHARED_MANIFEST)
                entry.size, entry.mode = len(payload), 0o600
                archive.addfile(entry, io.BytesIO(payload))
    return digest(output)

def donor_file(donor, relative, member):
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
    return candidate, info

def matching_donor(donor, relative, member, stream):
    match = donor_file(donor, relative, member)
    if match is None:
        return None
    candidate, info = match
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

def shared_files(source, member, donor, occupied, remaining):
    if donor is None or member.size > MAX_MANIFEST:
        raise ValueError('Shared runtime donor unavailable or manifest exceeds budget')
    value = json.load(source.extractfile(member))
    if (not isinstance(value, dict) or set(value) != {'version', 'files'}
            or type(value['version']) is not int or value['version'] != 1 or not isinstance(value['files'], list)
            or len(value['files']) > MAX_FILES):
        raise ValueError('Invalid shared runtime manifest')
    result = []
    for entry in value['files']:
        if not isinstance(entry, dict) or set(entry) != {'path', 'size', 'mode', 'sha256'}:
            raise ValueError('Invalid shared runtime entry')
        name, size, mode, sha = (entry[key] for key in ('path', 'size', 'mode', 'sha256'))
        if (not isinstance(name, str) or not name or name == '.' or '\\' in name
                or PurePosixPath(name).is_absolute() or '..' in PurePosixPath(name).parts
                or PurePosixPath(name).as_posix() != name or name in occupied
                or name == SHARED_MANIFEST or type(size) is not int or size < 0
                or type(mode) is not int or mode < 0 or mode > 0o777 or mode & 0o022
                or not isinstance(sha, str) or not re.fullmatch('[a-f0-9]{64}', sha)):
            raise ValueError('Unsafe shared runtime entry')
        occupied.add(name)
        remaining -= size
        if remaining < 0:
            raise ValueError('Runtime archive exceeds budget')
        item = tarfile.TarInfo(name)
        item.size, item.mode = size, mode
        match = donor_file(donor, PurePosixPath(name), item)
        if match is None or digest(match[0]) != sha:
            raise ValueError('Shared runtime donor mismatch')
        result.append((item, *match))
    return result

def link_donor(candidate, destination, original):
    os.link(candidate, destination, follow_symlinks=False)
    linked = destination.lstat()
    if not stat.S_ISREG(linked.st_mode) or (linked.st_dev, linked.st_ino) != (original.st_dev, original.st_ino):
        destination.unlink()
        raise ValueError('Runtime deduplication source changed')


def unpack(archive, expected, root, donor=None):
    if not re.fullmatch('[a-f0-9]{64}', expected) or digest(archive) != expected:
        raise ValueError('Runtime archive checksum mismatch')
    if not hasattr(tarfile, 'data_filter'):
        raise ValueError('Safe runtime extraction unavailable')
    selected, size, occupied, manifest = [], 0, set(), None
    with tarfile.open(archive, 'r:*') as source:
        for item in source:
            name = PurePosixPath(item.name)
            if name.is_absolute() or '..' in name.parts or '\\' in item.name or not (item.isfile() or item.isdir()) or item.islnk() or item.issym():
                raise ValueError('Unsafe runtime archive entry')
            size += item.size
            if size > MAX_BYTES or len(selected) >= MAX_FILES:
                raise ValueError('Runtime archive exceeds budget')
            if name.as_posix() in occupied:
                raise ValueError('Duplicate runtime archive entry')
            occupied.add(name.as_posix())
            if name == PurePosixPath(SHARED_MANIFEST):
                if not item.isfile():
                    raise ValueError('Invalid shared runtime manifest')
                manifest = item
                continue
            selected.append(item)
        if donor is not None:
            donor_info = Path(donor).lstat()
            if not stat.S_ISDIR(donor_info.st_mode) or donor_info.st_mode & 0o022:
                raise ValueError('Unsafe runtime deduplication root')
        shared = shared_files(source, manifest, donor, occupied, MAX_BYTES - size) if manifest else []
        if size + sum(item.size for item, _, _ in shared) > MAX_BYTES or len(selected) + len(shared) > MAX_FILES:
            raise ValueError('Runtime archive exceeds budget')
        os.umask(0o077)
        Path(root).mkdir(mode=0o700, parents=True, exist_ok=True)
        if donor is None:
            source.extractall(root, members=selected, filter='data')
            return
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
            # Delta archives already identify every shared file. Re-reading
            # changed members after comparison rewinds the entire XZ stream.
            match = None
            if manifest is None:
                with source.extractfile(item) as stream:
                    match = matching_donor(donor, relative, member, stream)
            if match is not None:
                candidate, original = match
                link_donor(candidate, destination, original)
            else:
                with source.extractfile(item) as stream, open(destination, 'xb') as output:
                    shutil.copyfileobj(stream, output, 1024 * 1024)
                os.chmod(destination, member.mode)
        for item, candidate, original in shared:
            destination = Path(root).joinpath(*PurePosixPath(item.name).parts)
            destination.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            if destination.exists() or destination.is_symlink():
                raise ValueError('Duplicate runtime archive entry')
            link_donor(candidate, destination, original)

if __name__ == '__main__':
    if sys.argv[1] == 'pack':
        print(pack(*sys.argv[2:]))
    elif sys.argv[1] == 'unpack':
        unpack(*sys.argv[2:])
    else:
        raise ValueError('Unknown runtime archive operation')
