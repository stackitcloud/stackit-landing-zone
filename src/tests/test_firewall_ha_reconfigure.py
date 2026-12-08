"""Exercise live CARP-key reactivation through the native HA bootstrap API."""

import json
import os
from pathlib import Path
import subprocess
import tempfile
import sys
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "modules/connectivity/scripts/configure-ha.sh"
MOCK = r'''#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
args = sys.argv[1:]
assert "OPNSENSE_PASSWORD" not in os.environ and "CARP_PASSWORD" not in os.environ
assert not any("private-fixture" in arg for arg in args)
url=args[-1]
path=Path(os.environ["EVENTS"])
events=json.loads(path.read_text()) if path.exists() else []
def event(value):
 events.append(value);path.write_text(json.dumps(events))
if url.endswith("/ui/auth/user/"):
 print('X-CSRFToken", "fixture-token"')
elif url.endswith("/index.php"):
 assert "passwordfld@-" in args; assert sys.stdin.read()=="private-fixture-admin"
elif url.endswith("/get_item"):
 print(json.dumps({"vip":{"peer":""}}))
elif url.endswith("/search_item"):
 print(json.dumps({"rows":[{"vhid":"42","uuid":"11111111-1111-4111-a111-111111111111"}] if os.environ['EXISTING']=="1" else []}))
elif "/set_item/" in url or url.endswith("/add_item"):
 data=json.load(sys.stdin)["vip"]
 assert data["password"]=="private-fixture-carp"
 event({"kind":"save","skew":data["advskew"],"peer":data["peer"]})
 print(json.dumps({"result":"saved"}))
elif url.endswith("/vip_settings/reconfigure"):
 event({"kind":"activate"})
 count=sum(e['kind']=='activate' for e in events)
 print(json.dumps({"status":"failed" if str(count)==os.environ.get('FAIL_ACTIVATION') else "ok"}))
elif url.endswith("/hasync/get"):
 print(json.dumps({"hasync":{"pfsyncinterface":"","pfsyncpeerip":"","disablepreempt":"0","synchronizetoip":"","username":"","password":"","syncitems":""}}))
elif url.endswith("/hasync/set"):
 data=json.load(sys.stdin);event({"kind":"hasync"});print(json.dumps({"result":"saved"}))
elif url.endswith("/hasync/reconfigure"):
 print(json.dumps({"status":"ok"}))
elif url.endswith("/get_vip_status"):
 print(json.dumps({"rows":[{"vhid":"42","status":os.environ['ROLE_STATUS']}]}))
else:
 print('<input type="hidden" name="csrf" value="test">')
'''


class CarpReactivationTest(unittest.TestCase):
    def run_bootstrap(self, role, existing, failure=""):
        with tempfile.TemporaryDirectory() as temp:
            for name, body in [("curl", MOCK), ("sleep", "#!/bin/sh\nexit 0\n")]:
                path = Path(temp) / name
                path.write_text(body)
                path.chmod(0o700)
            python = Path(temp) / "python3"
            python.write_text("#!" + sys.executable + "\n" + r"""import os,sys,json
from pathlib import Path
if len(sys.argv)>2 and sys.argv[2]=='prepare-ha-network':
 assert os.environ['OPNSENSE_PASSWORD']=='private-fixture-admin'
 assert 'CARP_PASSWORD' not in os.environ
 path=Path(os.environ['EVENTS']);events=json.loads(path.read_text()) if path.exists() else []
 events.append({'kind':'ha-network'});path.write_text(json.dumps(events))
 sys.exit(0)
os.execv(sys.executable,[sys.executable,*sys.argv[1:]])
""")
            python.chmod(0o700)
            events = Path(temp) / "events.json"
            result = subprocess.run(
                ["bash", str(SCRIPT), "https://firewall.invalid", role],
                env={**os.environ, "PATH": temp + os.pathsep + os.environ["PATH"],
                     "STACKIT_USE_OIDC": "true", "OPNSENSE_PASSWORD": "private-fixture-admin",
                     "CARP_PASSWORD": "private-fixture-carp", "LAN_VIP_CIDR": "10.0.0.6/27",
                     "PEER_LAN_IP": "10.0.0.5", "VHID": "42", "SYNC_TO_ENDPOINT": "https://10.0.0.5",
                     "EVENTS": str(events), "EXISTING": str(int(existing)),
                     "ROLE_STATUS": "MASTER" if role == "primary" else "BACKUP", "FAIL_ACTIVATION": failure},
                capture_output=True, text=True, timeout=20,
            )
            self.assertNotIn("private-fixture", result.stdout + result.stderr)
            return result, json.loads(events.read_text())

    def test_existing_vip_refreshes_live_key_before_restoring_final_skew(self):
        for role, final in [("primary", 0), ("backup", 100)]:
            with self.subTest(role=role):
                result, events = self.run_bootstrap(role, True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual([e["skew"] for e in events if e["kind"] == "save"], [str(final + 1), str(final)])
                self.assertEqual([e["kind"] for e in events[:5]], ["ha-network", "save", "activate", "save", "activate"])

    def test_new_vip_is_activated_once_without_temporary_skew(self):
        result, events = self.run_bootstrap("primary", False)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual([e["kind"] for e in events], ["ha-network", "save", "activate", "hasync"])
        self.assertEqual(events[1]["skew"], "0")

    def test_activation_failure_stops_before_sync_or_success(self):
        for activation in ("1", "2"):
            with self.subTest(activation=activation):
                result, events = self.run_bootstrap("primary", True, activation)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("FATAL: VIP activation failed", result.stderr)
                self.assertNotIn("hasync", [e["kind"] for e in events])


if __name__ == "__main__":
    unittest.main()
