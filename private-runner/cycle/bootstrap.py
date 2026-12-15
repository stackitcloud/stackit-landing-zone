"""Install a dedicated pool from a management host with verified SSH host keys."""
import argparse
import hashlib
import io
import ipaddress
import json
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tarfile

from register import register

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ske"))
from endpoint import cluster_endpoint

BINARY = "forgejo-runner-12.13.3-linux-amd64"
PIN = "7f3cce915b922e6567272bf706d35c3b9cec6b69ed4d27340ace5cf52abdeefe"
SSH = ["ssh", "-T", "-oBatchMode=yes", "-oStrictHostKeyChecking=yes", "-oForwardAgent=no"]
FILES = ["forgejo/" + name for name in ("install.sh", "runner.yml.in", "lza-runner.service", "check-image", "maintenance.sh")]
FILES += ["cycle/" + name for name in ("main.tf","setup-host.sh","start-host.sh", "job.mjs", "issue-token", "enable-issuer.sh", "prepare.sh")]
FILES += ["namespace/main.tf","cycle/namespace-identity.mjs","ske/prepare.sh", "ske/endpoint.py", "ske/probe.tf", "ske/probe.mjs", "ske/bridge.mjs", "ske/lza-ske.socket", "ske/lza-ske.service.in",
          "standalone/prepare.sh", "standalone/standalone.mjs"]


def endpoint(values, cluster):
    address, host, cert = values
    ip = ipaddress.IPv4Address(address)
    private = any(ip in ipaddress.ip_network(cidr) for cidr in
                  ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))
    if cluster and not cluster_endpoint(address, host):
        raise ValueError("Invalid cluster endpoint")
    if not cluster and not (private or (ip.is_global and not ip.is_multicast)):
        raise ValueError("Invalid endpoint")
    if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,251}[a-z0-9]", host):
        raise ValueError("Invalid TLS hostname")
    pem = subprocess.check_output(["openssl", "x509", "-in", cert], timeout=10)
    return [address, host, "/opt/lza/" + ("cluster.pem" if cluster else "api.pem")], pem


def bundle(binary, certs):
    if hashlib.sha256(binary.read_bytes()).hexdigest() != PIN:
        raise ValueError("Runner binary mismatch")
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w") as archive:
        for name in FILES:
            source = ROOT / name
            if not source.is_file() or source.is_symlink():
                raise ValueError("Unexpected source")
            archive.add(source, arcname=name, recursive=False)
        archive.add(binary.resolve(strict=True), arcname="forgejo/" + BINARY, recursive=False)
        for name, pem in certs.items():
            entry = tarfile.TarInfo(name)
            entry.size = len(pem)
            archive.addfile(entry, io.BytesIO(pem))
    return output.getvalue()


class HostSetupError(RuntimeError):
    """Sanitized phase name only. SSH diagnostics may contain secrets."""


def prepare(addr, name, image, package, payload, mode, args, claim, run=subprocess.run, namespace=""):
    def remote(stage, command, **kwargs):
        try:
            run([*SSH, addr, command], check=True, timeout=600, stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL, **kwargs)
        except (OSError, subprocess.SubprocessError) as error:
            raise HostSetupError(f"{stage} ({type(error).__name__})") from None

    remote('host prerequisites', f'test "$(hostname)" = {name} && cloud-init status --wait && '
           'sudo -n test ! -e /etc/systemd/system/lza-runner.service && '
           'sudo -n test -s /etc/lza-issuer/config && sudo -n test -x /usr/local/bin/kubectl',
           stdin=subprocess.DEVNULL)
    with image.open("rb") as stream:
        remote("image upload", "sudo -n docker load", stdin=stream)
    remote("pool files", "sudo -n install -d -m 755 /opt/lza && sudo -n tar --no-same-owner --no-same-permissions -xf - -C /opt/lza",
           input=payload)
    remote("transport startup, check lza-prepare.service and lza-token.socket", shlex.join(["sudo", "-n", "bash", "/opt/lza/cycle/setup-host.sh",
                       mode, namespace, *args, package]), input=claim)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binding", type=Path)
    parser.add_argument("archive", type=Path, help="docker save archive")
    parser.add_argument("image", help="expected sha256: image ID")
    parser.add_argument("binary", type=Path)
    parser.add_argument("--cluster", nargs=3, required=True, metavar=("IP", "TLS", "CA"))
    parser.add_argument("--api", nargs=3, metavar=("IP", "TLS", "CA"))
    opts = parser.parse_args()
    binding = json.loads(opts.binding.read_text())
    namespace = binding.get("namespace", "")
    if namespace and (not re.fullmatch("lza-[a-z0-9][a-z0-9-]{0,57}[a-z0-9]",namespace)
                      or namespace=="lza-runner-test"):
        raise ValueError("Invalid namespace")
    mode = "cycle" if opts.api else "standalone"
    if mode == "standalone" and len(binding["pool"]["hosts"]) != 1:
        raise ValueError("Standalone state needs exactly one VM")
    args, ca = endpoint(opts.cluster, True)
    if hashlib.sha256(ca).hexdigest() != binding["ca"]:
        raise ValueError("Cluster CA mismatch")
    certs = {"cluster.pem": ca}
    if opts.api:
        api, certs["api.pem"] = endpoint(opts.api, False)
        args.extend([*api, binding["target"]])
    if sys.stdin.isatty():
        raise ValueError("Pipe Git token and, for cycle, claim secret on separate lines")
    git = sys.stdin.readline().strip()
    claim = sys.stdin.readline().strip() if opts.api else ""
    if not git or (opts.api and not re.fullmatch("[a-f0-9]{64}", claim)):
        raise ValueError("Missing or invalid credentials")
    payload = bundle(opts.binary, certs)
    register(binding, opts.image, git, mode=mode,
             provision=lambda name, addr: prepare(addr, name, opts.archive, binding["package"],
                                                  payload, mode, args, (claim+"\n").encode(), namespace=namespace))


if __name__ == "__main__":
    try:
        main()
    except HostSetupError as error:
        sys.exit(f"Pool setup stopped during {error}. Check host status before resuming.")
    except Exception as error:
        sys.exit("Pool setup stopped (" + type(error).__name__ + "). Verify the host and Git registration before resuming.")
