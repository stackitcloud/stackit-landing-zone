"""Verify the Dev SMTP recipient policy and the reader with a synthetic message."""
import argparse
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
import json
import secrets
import smtplib
import subprocess
import time

host = "mx.auth-test.dev.landing-zone.runs.onstackit.cloud"
address = "lzc-e2e@auth-test.dev.landing-zone.runs.onstackit.cloud"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--reader-key", required=True)
parser.add_argument("--known-hosts", required=True)
args = parser.parse_args()
ssh = ["ssh", "-T", "-F", "/dev/null", "-o", "BatchMode=yes",
       "-o", "IdentitiesOnly=yes", "-o", "StrictHostKeyChecking=yes",
       "-o", f"UserKnownHostsFile={args.known_hosts}", "-i", args.reader_key,
       f"inbox-reader@{host}"]


def read(request):
    return subprocess.run(ssh, input=request.encode() + b"\n",
                          capture_output=True, check=True, timeout=15).stdout


before = {mail["id"] for mail in json.loads(read("LIST"))}
nonce = secrets.token_hex(16)
message = EmailMessage()
message["From"] = "probe@example.invalid"
message["To"] = address
message["Subject"] = "Dev inbox delivery probe"
message["Message-ID"] = f"<{nonce}@example.invalid>"
message.set_content(nonce)
with smtplib.SMTP(host, 25, timeout=15) as smtp:
    smtp.starttls()
    for recipient in ("missing@" + address.split("@")[1], "relay@example.invalid"):
        smtp.mail(message["From"])
        status, _ = smtp.rcpt(recipient)
        if not 500 <= status < 600:
            raise RuntimeError("Unexpected recipient accepted or temporary rejection")
        smtp.rset()
    smtp.send_message(message)
for _ in range(12):
    for mail in json.loads(read("LIST")):
        if mail["id"] in before:
            continue
        received = BytesParser(policy=policy.default).parsebytes(read("GET " + mail["id"]))
        if received["Message-ID"] == message["Message-ID"] and received.get_content().strip() == nonce:
            print("SMTP STARTTLS, exact recipient, relay rejection and SSH reader verified.")
            raise SystemExit(0)
    time.sleep(2)
raise SystemExit("Synthetic message did not arrive within the test window")
