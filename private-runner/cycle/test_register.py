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
