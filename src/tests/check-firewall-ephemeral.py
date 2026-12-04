"""Probe saved-plan replay using the firewall password declarations from the Accelerator."""
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import zipfile


src = Path(__file__).resolve().parents[1]
tofu = os.environ.get("LZC_TEST_TOFU_BIN", "tofu")
inputs = ("firewall_admin_password", "firewall_bootstrap_password", "firewall_carp_passwords")


def declarations(path):
    source = path.read_text()
    return "\n".join(
        re.search(r'^variable "' + name + r'" \{.*?^\}', source, re.M | re.S)[0]
        for name in inputs
    )


with tempfile.TemporaryDirectory() as directory:
    work = Path(directory)
    (work / "node").mkdir()
    (work / "main.tf").write_text(declarations(src / "variables.tf") + """
module "node" {
  source = "./node"
  firewall_admin_password = var.firewall_admin_password
  firewall_bootstrap_password = var.firewall_bootstrap_password
  firewall_carp_passwords = var.firewall_carp_passwords
}
""")
    (work / "node/main.tf").write_text(declarations(src / "modules/connectivity/variables.tf") + """
resource "terraform_data" "node" {
  provisioner "local-exec" {
    command = "python3 verify.py"
    environment = {
      ADMIN = var.firewall_admin_password
      BOOT = var.firewall_bootstrap_password
      CARP = var.firewall_carp_passwords["test"]
    }
  }
}
""")
    (work / "verify.py").write_text('''import os
for name in ("ADMIN","BOOT","CARP"):
    assert os.environ[name] == os.environ["EXPECTED_"+name]
''')
    env = dict(os.environ)
    canaries = []

    def run(*args):
        result = subprocess.run([tofu, *args], cwd=work, env=env, capture_output=True)
        for marker in canaries:
            assert marker.encode() not in result.stdout + result.stderr
        if result.returncode:
            raise RuntimeError(f"OpenTofu {args[0]} failed")
        return result.stdout

    def supply():
        import json
        for key, name in zip(inputs, ("ADMIN", "BOOT", "CARP"), strict=True):
            marker = secrets.token_hex(24)
            canaries.append(marker)
            env["EXPECTED_" + name] = marker
            env["TF_VAR_" + key] = json.dumps({"test": marker}) if name == "CARP" else marker

    run("init", "-backend=false", "-input=false")
    supply()
    run("plan", "-out=reviewed.plan", "-input=false")
    supply()
    run("apply", "-input=false", "reviewed.plan")
    artifacts = [(work / "terraform.tfstate").read_bytes(), run("show", "-json", "reviewed.plan")]
    with zipfile.ZipFile(work / "reviewed.plan") as archive:
        artifacts.extend(archive.read(entry) for entry in archive.namelist())
    for marker in canaries:
        assert all(marker.encode() not in artifact for artifact in artifacts)
    print("Saved-plan apply received the apply-time passwords. No fixture password in plan, state or output.")
