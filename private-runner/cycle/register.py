"""Register prepared VMs using one reviewed binding and a Git API token on stdin."""
import base64
from pathlib import Path
import ipaddress
import json
import re
import subprocess
import sys
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def validate_hosts(hosts):
    if not isinstance(hosts, dict) or not 1 <= len(hosts) <= 16:
        raise ValueError("Invalid host inventory")
    if len(set(hosts.values())) != len(hosts):
        raise ValueError("Duplicate address")
    for name, addr in hosts.items():
        if not re.fullmatch(r"[a-z][a-z0-9-]+", name) or not any(
            ipaddress.IPv4Address(addr) in ipaddress.ip_network(cidr)
            for cidr in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
        ):
            raise ValueError("Invalid private host")


def register(binding, image, token, ssh=subprocess.run, client=None, *, mode="cycle", provision=None):
    host, repo = binding["host"], binding["repository"]
    pool, package = binding["pool"], binding["package"]
    if not (re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}\.git\.onstackit\.cloud", host)
            and re.fullmatch(r"[\w-][\w.-]*/[\w-][\w.-]*", repo, re.ASCII)
            and re.fullmatch(r"[0-9a-f]{64}", package)
            and re.fullmatch(r"sha256:[0-9a-f]{64}", image)
            and re.fullmatch(r"[0-9a-f-]{36}", binding["target"])
            and pool["network_area_id"] == binding["area"]):
        raise ValueError("Invalid binding")
    if mode not in ("cycle", "standalone") or (mode=="standalone" and len(pool["hosts"]) != 1):
        raise ValueError("Invalid mode or pool size")
    hosts = pool["hosts"]
    validate_hosts(hosts)
    client = client or urllib.request.build_opener(NoRedirect())
    base = f"https://{host}/api/v1/repos/{repo}"

    def get(path):
        req = urllib.request.Request(base + path, headers={"Authorization": "token " + token})
        with client.open(req, timeout=10) as response:
            return json.load(response)

    info = get("")
    if (info["id"] != binding["repositoryId"] or info["full_name"] != repo
            or info["private"] is not True or info["has_actions"] is not True):
        raise ValueError("Wrong repository")
    if provision:
        commit = binding["commit"]
        if not re.fullmatch("[0-9a-f]{40}", commit):
            raise ValueError("Invalid commit")
        path = f".forgejo/workflows/{mode}.yml"
        content = get(f"/contents/{path}?ref={commit}")
        expected = Path(__file__).resolve().parents[1] / mode / (mode + ".yml")
        if (content["type"] != "file" or content["encoding"] != "base64"
                or base64.b64decode(content["content"]) != expected.read_bytes()):
            raise ValueError("Workflow mismatch")
    runners = get("/actions/runners")
    existing = {r["name"] for r in runners}
    if len(existing)!=len(runners) or any(r["repo_id"] != binding["repositoryId"]
            or r["name"] not in hosts or "lza-private-"+mode not in r["labels"] for r in runners):
        raise ValueError("Unexpected runner in dedicated repository")
    for name, addr in hosts.items():
        if name in existing:
            print(name, "already registered, verify status in Git")
            continue
        if provision:
            provision(name, addr)
        registration = get("/actions/runners/registration-token")["token"]
        if not re.fullmatch(r"[A-Za-z0-9_-]+", registration):
            raise ValueError("Invalid registration")
        check = (f'test "$(cat /run/lza-cycle/target)" = {binding["target"]}' if mode == "cycle"
                 else f'test "$(cat /run/lza-ske/package)" = {package}')
        command = (f'test "$(hostname)" = {name} && {check} && '
                   f'sudo -n /opt/lza/forgejo/install.sh https://{host} {package} {image} {mode}')
        ssh(["ssh", "-T", "-oBatchMode=yes", "-oStrictHostKeyChecking=yes",
             "-oForwardAgent=no", addr, command], input=(registration + "\n").encode(),
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=90)
        print(name, "installed")


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.stdin.isatty():
        sys.exit("Supply a binding JSON file and image ID, pipe Git API token on stdin")
    with open(sys.argv[1], encoding="utf-8") as source:
        register(json.load(source), sys.argv[2], sys.stdin.readline().strip())
