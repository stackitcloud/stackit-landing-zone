import io
import json
import unittest
from unittest.mock import Mock
from register import register


class Registration(unittest.TestCase):
    def setUp(self):
        self.ssh = Mock()
        self.image = "sha256:" + "a"*64
        self.binding = dict(host="test.git.onstackit.cloud", repository="org/test",
                            target="a"*36, package="b"*64, repositoryId=17, area="test",
                            pool=dict(network_area_id="test", hosts={"runner": "10.1.1.5"}))
        self.info = dict(id=17, full_name="org/test", private=True, has_actions=True)
        self.client = Mock()

    def install(self):
        self.client.open.side_effect = [io.StringIO(json.dumps(v))
                                        for v in (self.info, [], dict(token="registration"))]
        register(self.binding, self.image, "api-token", self.ssh, self.client)

    def test_registration(self):
        self.install()
        args, kwargs = self.ssh.call_args
        self.assertIn("-oStrictHostKeyChecking=yes", args[0])
        self.assertNotIn("api-token", str(self.ssh.call_args))
        self.assertNotIn("registration", str(args))
        self.assertEqual(kwargs["input"], b"registration\n")

    def test_wrong_repository(self):
        self.info["private"] = False
        with self.assertRaises(ValueError):
            self.install()
        self.ssh.assert_not_called()

    def test_public_host(self):
        self.binding["pool"]["hosts"]["runner"] = "203.0.113.1"
        with self.assertRaises(ValueError):
            self.install()
        self.client.open.assert_not_called()

    def test_setup_after_repository_verification(self):
        import base64
        from pathlib import Path
        self.binding["commit"] = "a"*40
        for mode in ("cycle", "standalone"):
            workflow = Path(__file__).resolve().parents[1]/mode/(mode+".yml")
            info = dict(type="file", encoding="base64",
                        content=base64.b64encode(workflow.read_bytes()).decode())
            self.client.open.side_effect = [io.StringIO(json.dumps(v))
                 for v in (self.info, info, [], dict(token="registration"))]
            prepare = Mock()
            register(self.binding, self.image, "api-token", self.ssh, self.client,
                     mode=mode, provision=prepare)
            prepare.assert_called_once_with("runner","10.1.1.5")
            self.assertTrue(self.ssh.call_args.args[0][-1].endswith(" "+mode))

    def test_reject_foreign_runner(self):
        runner = dict(repo_id=9,name="runner",labels=["lza-private-cycle"])
        self.client.open.side_effect = [io.StringIO(json.dumps(v)) for v in (self.info,[runner])]
        with self.assertRaises(ValueError):
            register(self.binding,self.image,"git",self.ssh,self.client)
        self.ssh.assert_not_called()

    def test_workflow_mismatch_stops_before_provision(self):
        self.binding["commit"] = "a"*40
        prepare = Mock()
        self.client.open.side_effect = [io.StringIO(json.dumps(v)) for v in (
            self.info,dict(type="file",encoding="base64",content=""))]
        with self.assertRaises(ValueError):
            register(self.binding,self.image,"git",self.ssh,self.client,provision=prepare)
        prepare.assert_not_called()

    def test_bootstrap_transport(self):
        import bootstrap
        from pathlib import Path
        run=Mock()
        bootstrap.prepare("10.1.1.5","runner",Path(__file__),self.binding["package"],
                          b"archive","cycle",["api.test"],b"claim-secret",run)
        self.assertEqual(len(run.call_args_list),4)
        self.assertEqual(run.call_args.kwargs["input"],b"claim-secret")
        for call in run.call_args_list:
            self.assertNotIn("claim-secret",str(call.args))
            self.assertIn("-oStrictHostKeyChecking=yes",call.args[0])
        with self.assertRaises(ValueError):
            bootstrap.endpoint(["8.8.8.8","api.test","unused"],True)

    def test_bootstrap_files(self):
        import bootstrap
        for name in bootstrap.FILES:
            self.assertTrue((bootstrap.ROOT / name).is_file(), name)
        for name in ("ske/probe.tf", "ske/probe.mjs", "ske/bridge.mjs", "ske/endpoint.py", "cycle/issue-token",
                     "namespace/main.tf", "cycle/namespace-identity.mjs"):
            self.assertIn(name, bootstrap.FILES)

    def test_maintenance(self):
        import bootstrap
        import socket
        import subprocess
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as work, socket.socket(socket.AF_UNIX) as sock:
            gate = Path(work) / "drained"
            sock.bind(work + "/token.sock")
            script = (bootstrap.ROOT / "forgejo/maintenance.sh").read_text()
            script = script.replace("$EUID", "0").replace("/etc/lza-runner/", work + "/")
            script = script.replace("/run/lza-cycle/", work + "/").replace("/run/", work + "/")
            script = script.replace("/var/lib/lza-private-state/", work + "/")
            script = script.replace("/usr/local/lib/lza-runner/check-image", "true")
            mocks = """
docker(){ echo "${CONTAINERS:-}"; }
systemctl(){ [[ "$1" != is-active || -z ${FAIL:-} ]]; }
"""
            def run(action, **env):
                return subprocess.run(["bash", "-c", mocks + script, "test", action],
                                      env={"PATH": "/usr/bin:/bin", **env}, capture_output=True).returncode
            self.assertNotEqual(run("drain", CONTAINERS="active"), 0)
            self.assertFalse(gate.exists())
            self.assertEqual(run("drain"), 0)
            self.assertTrue(gate.exists())
            self.assertNotEqual(run("resume", FAIL="yes"), 0)
            self.assertTrue(gate.exists())
            self.assertEqual(run("resume"), 0)
            self.assertFalse(gate.exists())

    def test_ske_shared_endpoint_is_not_a_management_network(self):
        from bootstrap import cluster_endpoint
        from register import validate_hosts
        host = "api.runner-test.0123456789.s.ske.eu01.onstackit.cloud"
        self.assertTrue(cluster_endpoint("100.83.0.1", host))
        self.assertTrue(cluster_endpoint("10.0.0.2", "api.test.internal"))
        for ip, name in (("100.83.0.1", "api.example.org"), ("100.83.0.1", host+".example.org"),
                         ("100.128.0.1", host), ("8.8.8.8", host)):
            self.assertFalse(cluster_endpoint(ip, name))
        with self.assertRaises(ValueError):
            validate_hosts({"runner": "100.83.0.1"})

    def test_bootstrap_failure_reports_stage_without_ssh_details(self):
        import bootstrap
        import subprocess
        from pathlib import Path
        failure = subprocess.CalledProcessError(1, "hidden", stderr=b"secret")
        run = Mock(side_effect=[None, None, None, failure])
        with self.assertRaises(bootstrap.HostSetupError) as caught:
            bootstrap.prepare("10.1.1.5", "runner", Path(__file__), self.binding["package"],
                              b"archive", "cycle", ["api.test"], b"claim-secret", run)
        self.assertIn("lza-prepare.service", str(caught.exception))
        self.assertNotIn("hidden", str(caught.exception))
        self.assertNotIn("secret", str(caught.exception))
