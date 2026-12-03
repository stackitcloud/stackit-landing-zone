"""One read-only request on stdin per SSH connection. Only the test Maildir is served."""
import hashlib
import json
from pathlib import Path
import re
import sys
import time

root = Path("/var/lib/inbox-mail/Maildir/new")
request = sys.stdin.buffer.readline(80).rstrip(b"\r\n")
if request != b"LIST" and not re.fullmatch(rb"GET [0-9a-f]{64}", request):
    sys.exit(2)

messages = {}
for path in root.iterdir():
    if path.is_symlink() or not path.is_file():
        continue
    created = int(path.stat().st_mtime)
    if created >= time.time() - 3600:
        messages[hashlib.sha256(path.name.encode()).hexdigest()] = (created, path)
if request == b"LIST":
    print(json.dumps([{"id": key, "received": created}
                      for key, (created, _) in messages.items()]))
else:
    entry = messages.get(request[4:].decode())
    if entry is None:
        sys.exit(1)
    with entry[1].open("rb") as message:
        sys.stdout.buffer.write(message.read(1048576))
