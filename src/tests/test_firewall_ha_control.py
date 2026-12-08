"""Check peer-scoped, stateless HA bootstrap and exact stale-state cleanup."""
import importlib.util
import json
from pathlib import Path
import unittest
from unittest.mock import patch

source = Path(__file__).parents[1] / "modules/connectivity/scripts/initialize-admin.py"
spec = importlib.util.spec_from_file_location("initializer", source)
initializer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(initializer)


class Appliance:
    def __init__(self):
        self.rules = {}
        self.events = []
        self.states = [
            {"proto": "carp", "src_addr": "10.0.0.5", "dst_addr": "10.0.0.4", "id": "1" * 16 + "/" + "2" * 8},
            {"proto": "pfsync", "src_addr": "10.0.0.4", "dst_addr": "10.0.0.5", "id": "3" * 16 + "/" + "4" * 8},
            {"proto": "tcp", "src_addr": "10.0.0.5", "dst_addr": "10.0.0.4", "id": "5" * 16 + "/" + "6" * 8},
            {"proto": "carp", "src_addr": "10.0.0.9", "dst_addr": "10.0.0.4", "id": "7" * 16 + "/" + "8" * 8},
        ]
        self.incomplete = False
        self.fail_apply = False

    def request(self, path, data=None):
        if path == "/api/interfaces/overview/interfaces_info":
            result = {"rows": [{"identifier": "lan", "device": "vtnet1", "ipv4": [{"ipaddr": "10.0.0.4/27"}, {"ipaddr": "10.0.0.6/27", "vhid": "42"}]}]}
        elif path == "/api/firewall/filter/searchRule":
            result = {"rows": [{"uuid": key, **rule} for key, rule in self.rules.items()]}
        elif path == "/api/firewall/filter/addRule":
            key = "%08d-1111-4111-a111-111111111111" % (len(self.rules) + 1)
            self.rules[key] = data["rule"]
            self.events.append("add")
            result = {"result": "saved"}
        elif path.startswith("/api/firewall/filter/setRule/"):
            self.rules[path.rsplit("/", 1)[1]] = data["rule"]
            self.events.append("set")
            result = {"result": "saved"}
        elif path == "/api/firewall/filter/apply":
            self.events.append("apply")
            result = {"status": "failed" if self.fail_apply else "ok"}
        elif path == "/api/diagnostics/firewall/query_states":
            result = {"rows": self.states, "total": len(self.states) + int(self.incomplete)}
        elif path.startswith("/api/diagnostics/firewall/del_state/"):
            identifier = path.removeprefix("/api/diagnostics/firewall/del_state/")
            self.events.append("delete-state")
            self.states = [row for row in self.states if row["id"] != identifier]
            result = {"result": "killed 1 states"}
        else:
            raise AssertionError("Unexpected operation")
        return json.dumps(result)


class ControlTrafficTest(unittest.TestCase):
    def setUp(self):
        self.appliance = Appliance()
        self.env = {"OPNSENSE_ENDPOINT": "https://firewall.invalid", "OPNSENSE_USERNAME": "fixture", "OPNSENSE_PASSWORD": "private-fixture", "LAN_VIP_CIDR": "10.0.0.6/27", "PEER_LAN_IP": "10.0.0.5", "VHID": "42"}

    def run_prepare(self):
        with patch.object(initializer, "authenticated", return_value=self.appliance), patch.object(initializer.time, "sleep"):
            initializer.prepare_ha_network(self.env)

    def test_scoped_rules_precede_cleanup_and_retry_preserves_other_states(self):
        self.run_prepare()
        self.assertEqual(len(self.appliance.rules), 4)
        self.assertEqual(self.appliance.events[:5], ["add"] * 4 + ["apply"])
        self.assertEqual(self.appliance.events[5:], ["delete-state"] * 2)
        self.assertEqual([row["src_addr"] for row in self.appliance.states], ["10.0.0.5", "10.0.0.9"])
        for rule in self.appliance.rules.values():
            self.assertEqual(rule["source_net"], "10.0.0.5/32" if rule["direction"] == "in" else "10.0.0.4/32")
            self.assertEqual(rule["destination_net"], "10.0.0.4/32" if rule["direction"] == "in" else "10.0.0.5/32")
            self.assertEqual((rule["statetype"], rule["disablereplyto"], rule["nosync"]), ("none", "1", "1"))
        self.run_prepare()
        self.assertEqual(len(self.appliance.rules), 4)
        self.assertEqual(self.appliance.events[-5:], ["set"] * 4 + ["apply"])

    def test_invalid_peer_stops_before_authentication(self):
        self.env["PEER_LAN_IP"] = "192.0.2.1"
        with patch.object(initializer, "authenticated") as auth:
            with self.assertRaisesRegex(initializer.InitializationError, "invalid-ha-control-scope"):
                initializer.prepare_ha_network(self.env)
            auth.assert_not_called()

    def test_incomplete_or_unaddressable_inventory_never_triggers_broad_cleanup(self):
        for incomplete in (True, False):
            with self.subTest(incomplete=incomplete):
                self.appliance = Appliance()
                self.appliance.incomplete = incomplete
                if not incomplete:
                    self.appliance.states[0]["id"] = "../../unreviewed"
                with self.assertRaises(initializer.InitializationError):
                    self.run_prepare()
                self.assertNotIn("delete-state", self.appliance.events)

    def test_failed_rule_activation_stops_before_state_cleanup(self):
        self.appliance.fail_apply = True
        with self.assertRaisesRegex(initializer.InitializationError, "ha-control-rule-not-applied"):
            self.run_prepare()
        self.assertNotIn("delete-state", self.appliance.events)


if __name__ == "__main__":
    unittest.main()
