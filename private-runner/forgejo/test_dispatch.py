"""Run only on a dedicated Docker test host. No remote Git account is used."""
import base64
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import getpass

HERE = Path(__file__).resolve().parent


def checked(path, expected):
    binary = Path(path).resolve()
    with binary.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
            raise ValueError(f"Unexpected binary: {binary.name}")
    return str(binary)


def stop(process):
    process.terminate()
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()


def qualify(root, forgejo, runner, package, cycle=None):
    if len(package) != 64 or any(c not in "0123456789abcdef" for c in package):
        raise ValueError("Expected runner package SHA-256")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    env = {"HOME": str(root), "PATH": "/usr/local/bin:/usr/bin:/bin", "USER": getpass.getuser()}
    ini = root / "app.ini"
    ini.write_text(f"""RUN_USER = {env['USER']}
WORK_PATH = {root}
[database]
DB_TYPE = sqlite3
PATH = {root}/db.sqlite
[server]
HTTP_ADDR = 127.0.0.1
HTTP_PORT = {port}
ROOT_URL = {url}/
DISABLE_SSH = true
OFFLINE_MODE = true
[security]
INSTALL_LOCK = true
[service]
DISABLE_REGISTRATION = true
[actions]
ENABLED = true
[log]
LEVEL = Error
""")
    args = [forgejo, "-w", str(root), "-c", str(ini)]
    opts = dict(cwd=root, env=env, stderr=subprocess.DEVNULL)
    server = subprocess.Popen([*args, "web"], stdout=subprocess.DEVNULL, **opts)
    try:
        # Refuse to send any test token to a redirect or proxy.
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *args):
                return None

        client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
        for _ in range(100):
            if server.poll() is not None:
                raise RuntimeError("Local Forgejo failed to start")
            try:
                client.open(url + "/api/v1/version", timeout=1).close()
                break
            except OSError:
                time.sleep(0.2)
        else:
            raise TimeoutError("Local Forgejo startup")
        admin = args + ["admin", "user"]
        subprocess.run([*admin, "create", "--username", "fixture", "--email",
                        "fixture@example.org", "--random-password", "--must-change-password=false"],
                       check=True, stdout=subprocess.DEVNULL, **opts)
        token = subprocess.check_output([*admin, "generate-access-token", "-u", "fixture",
                                         "--raw", "--scopes", "write:repository,write:user"],
                                        **opts).decode().strip()

        def api(path, body=None, method=None):
            data = None if body is None else json.dumps(body).encode()
            req = urllib.request.Request(url + "/api/v1/" + path, data=data, method=method,
                                         headers={"Authorization": "token " + token,
                                                  "Content-Type": "application/json"})
            with client.open(req, timeout=10) as response:
                return json.loads(response.read() or b"null")

        api("user/repos", {"name": "qualification", "private": True,
                           "auto_init": True, "default_branch": "main"})
        repo = "repos/fixture/qualification/"
        path = HERE.parent / "cycle/cycle.yml" if cycle else HERE / "qualification.yml"
        standalone = cycle and (cycle / "share/standalone.mjs").exists()
        if standalone:
            path = HERE.parent / "standalone/standalone.yml"
        content = base64.b64encode(path.read_bytes()).decode()
        commit = api(repo + "contents/.forgejo/workflows/" + path.name,
            {"branch": "main", "content": content, "message": "Qualification"})
        reg = api(repo + "actions/runners/registration-token")["token"]
        cfg = (HERE / "runner.yml.in").read_text().replace("@PACKAGE@", package)
        cfg = cfg.replace("/var/lib/lza-runner/", str(root) + "/")
        if cycle:
            mount = str(cycle / "share")
            cfg = cfg.replace("lza-private-test:", "lza-private-cycle:").replace(
                "valid_volumes: []", f'valid_volumes: ["{mount}"]').replace(
                "options: ", f"options: --volume {mount}:/run/lza-cycle:ro ")
            if standalone:
                cfg = cfg.replace(f'["{mount}"]', f'["{mount}", "{cycle}/state"]').replace("lza-private-cycle:", "lza-private-standalone:").replace(
                    "options: ", f"options: --volume {cycle}/state:/var/lib/lza-private-state:rw ")
        (root / "runner.yml").write_text(cfg)
        command = [runner, "--config", "runner.yml"]
        subprocess.run([*command, "register"], input=f"{url}\n{reg}\nfixture\n".encode(),
                       check=True, stdout=subprocess.DEVNULL, timeout=30, **opts)
        daemon = subprocess.Popen([*command, "daemon"], stdout=subprocess.DEVNULL, **opts)
        try:
            if cycle:
                with (cycle / "git.json").open("x") as stream:
                    json.dump(dict(host=url, commit=commit["commit"]["sha"], token=token), stream)
                try:
                    for _ in range(600):
                        if (cycle / "stop").exists():
                            return
                        if (cycle / "handover").exists() and not (cycle / "ready").exists():
                            runs = api(repo + "actions/runs")["workflow_runs"]
                            if not runs or runs[0]["status"] != "success":
                                time.sleep(0.5)
                                continue
                            # The second daemon has a separate registration and working directory.
                            standby = root / "standby"
                            standby.mkdir()
                            (standby / "runner.yml").write_text(cfg.replace(str(root)+"/.runner",
                                                                          str(standby)+"/.runner"))
                            opts2 = dict(opts, cwd=standby)
                            reg2 = api(repo + "actions/runners/registration-token")["token"]
                            subprocess.run([*command, "register"], input=f"{url}\n{reg2}\nstandby\n".encode(),
                                           check=True, stdout=subprocess.DEVNULL, timeout=30, **opts2)
                            stop(daemon)
                            daemon = subprocess.Popen([*command, "daemon"],stdout=subprocess.DEVNULL,**opts2)
                            (cycle / "ready").touch()
                        if daemon.poll() is not None:
                            raise RuntimeError("Runner exited")
                        time.sleep(1)
                    raise TimeoutError("Cycle not finished")
                finally:
                    (cycle / "git.json").unlink(missing_ok=True)
            api(repo + "actions/workflows/qualification.yml/dispatches", {"ref": "main"})
            for _ in range(90):
                if daemon.poll() is not None:
                    raise RuntimeError("Runner exited")
                runs = api(repo + "actions/runs")["workflow_runs"]
                status = runs[0]["status"] if runs else "waiting"
                if status in ("failure", "cancelled", "skipped"):
                    raise RuntimeError("Qualification " + status)
                if status == "success":
                    jobs = api(repo + f"actions/runs/{runs[0]['id']}/jobs")
                    if len(jobs) != 2 or any(j["status"] != "success" for j in jobs):
                        raise RuntimeError("Expected two successful jobs")
                    print("Private repository, registration, dispatch and both jobs passed")
                    return
                time.sleep(2)
            raise TimeoutError("No completed workflow")
        finally:
            stop(daemon)
    finally:
        stop(server)


if __name__ == "__main__":
    os.umask(0o077)
    with tempfile.TemporaryDirectory() as work:
        qualify(
            Path(work),
            checked(sys.argv[1], "f9188d197d6ec5100165100a12ba71612e86f3dba772ad99eebc897c439fe79a"),
            checked(sys.argv[2], "7f3cce915b922e6567272bf706d35c3b9cec6b69ed4d27340ace5cf52abdeefe"),
            sys.argv[3],
            Path(sys.argv[4]).resolve() if len(sys.argv) == 5 else None,
        )
