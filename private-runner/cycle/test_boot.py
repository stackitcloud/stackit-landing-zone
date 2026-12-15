"""Simulate the systemd start command without installing anything on the host."""
import subprocess
import tempfile
import unittest
from pathlib import Path


class Boot(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        source = Path(__file__).with_name("start-host.sh").read_text()
        self.script = source.replace("/etc/lza-pool/", "./").replace("/opt/lza/", "./")
        for mode in ("standalone", "cycle"):
            (self.root / mode).mkdir()
            (self.root / mode / "prepare.sh").write_text("""
set -eu
test "$LZA_ISSUER" = socket
test "$LZA_NAMESPACE" = lza-training
if [[ $0 == ./cycle/* ]]; then
    test "$#" = 8
    IFS= read -r value
    test "$value" = fixture
else
    test "$#" = 4
    if IFS= read -r value; then exit 1; fi
fi
printf '%s' "$0" > prepared
""")

    def start(self, mode, count):
        (self.root / "settings").write_text(mode + "\nlza-training\n" + "setting\n" * count)
        return subprocess.run(
            ["bash", "-c", self.script], cwd=self.root, input=b"unexpected\n",
            capture_output=True, env={"PATH": "/usr/bin:/bin", "CREDENTIALS_DIRECTORY": "."},
        ).returncode

    def test_cycle_requires_mounted_claim_on_each_boot(self):
        self.assertNotEqual(self.start("cycle", 8), 0)
        self.assertFalse((self.root / "prepared").exists())
        (self.root / "claim").write_text("fixture\n")
        for _ in range(2):
            self.assertEqual(self.start("cycle", 8), 0)
            self.assertEqual((self.root / "prepared").read_text(), "./cycle/prepare.sh")

    def test_standalone_has_no_credential_input(self):
        self.assertEqual(self.start("standalone", 4), 0)
        self.assertEqual((self.root / "prepared").read_text(), "./standalone/prepare.sh")

    def test_unknown_mode_is_never_dispatched(self):
        self.assertNotEqual(self.start("invalid", 4), 0)
        self.assertFalse((self.root / "prepared").exists())
