"""Exercise the HA login without contacting a firewall."""

import os
from pathlib import Path
import subprocess
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "modules/firewall-config/scripts/sync-ha-peer.sh"
PASSWORD = "fixture& space+%!"
MOCK_CURL = """#!/usr/bin/env python3
import json
import os
import sys
from pathlib import Path

args = sys.argv[1:]
assert "--insecure" not in args
assert "--proto" in args and "=https" in args
assert "OPNSENSE_PASSWORD" not in os.environ
assert all("fixture" not in argument for argument in args)
url = args[-1]
if url.endswith("/index.php"):
    assert "passwordfld@-" in args
    Path(os.environ["LOGIN_INPUT"]).write_bytes(sys.stdin.buffer.read())
elif url.endswith("/system_usermanager.php"):
    print('X-CSRFToken", "test-token"')
elif url.endswith("/restart_all"):
    print(json.dumps({"status": os.environ["SYNC_STATUS"], "detail": "private-response-marker"}))
else:
    print('<input type="hidden" name="csrf" value="test">')
"""


class FirewallSyncTest(unittest.TestCase):
    def test_password_transport_and_sync_response(self):
        for status, expected_code in [("ok", 0), ("failed", 1)]:
            with self.subTest(status=status), tempfile.TemporaryDirectory() as temp:
                curl = Path(temp) / "curl"
                curl.write_text(MOCK_CURL)
                curl.chmod(0o700)
                login_input = Path(temp) / "stdin"
                result = subprocess.run(
                    ["bash", str(SCRIPT), "https://firewall.invalid"],
                    env={
                        **os.environ,
                        "PATH": temp + os.pathsep + os.environ["PATH"],
                        "OPNSENSE_PASSWORD": PASSWORD,
                        "LOGIN_INPUT": str(login_input),
                        "SYNC_STATUS": status,
                        "STACKIT_USE_OIDC": "true",
                    },
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(result.returncode, expected_code, result.stderr)
                self.assertEqual(login_input.read_bytes(), PASSWORD.encode())
                for marker in (PASSWORD, "private-response-marker"):
                    self.assertNotIn(marker, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
