import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { materializePythonRuntime } from "./materialize-python-runtime.mjs";
import { downloadUbuntuPackage } from "./download-ubuntu-package.mjs";

// cflinuxfs4 is Ubuntu 22.04. Carry the matching interpreter and standard
// library instead of relying on a Python executable in the CF stack.
// Ubuntu USN-9531-1; hashes verified against the signed jammy-security index.
const packages = [
  ["python3.10-minimal", "15449f2fcfc4f051c0f30f25856878df4c3e1c6dbbdc6d7d249da2f57ad92bd2"],
  ["libpython3.10-minimal", "598ef8783e9923172f702ecc1ebe01500e210019f7256490e1f245f3dc3be0e7"],
  ["libpython3.10-stdlib", "1bcd40f2884d10edec8e077bdc2d3c77cc3269c7a8dcfbe195832f6bc11aca0c"],
];
const root = resolve(process.argv[2]);
const work = await mkdtemp(resolve(tmpdir(), "lzc-runner-python-"));
try {
  const runtime = resolve(root, "runtime/python");
  await mkdir(runtime, { recursive: true });
  for (const [name, sha256] of packages) {
    const filename = `${name}_3.10.12-1~22.04.19_amd64.deb`;
    const bytes = downloadUbuntuPackage(filename, sha256);
    const path = resolve(work, filename);
    await writeFile(path, bytes, { mode: 0o600, flag: "wx" });
    execFileSync("dpkg-deb", ["--extract", path, runtime], { stdio: "pipe" });
  }
  await materializePythonRuntime(runtime);
  await mkdir(resolve(root, "tools"), { recursive: true });
  await writeFile(resolve(root, "tools/python3"), `#!/usr/bin/env bash
set -euo pipefail
runtime_root=$(cd -- "$(dirname -- "$0")/../runtime/python/usr" && pwd)
export PYTHONHOME="$runtime_root"
export PYTHONNOUSERSITE=1
export PYTHONDONTWRITEBYTECODE=1
unset PYTHONPATH
exec "$runtime_root/bin/python3.10" "$@"
`, { mode: 0o755, flag: "wx" });
  // Fail packaging before upload if the modules used by the native initializer
  // cannot load. No package installation or network access is needed in CF.
  execFileSync(resolve(root, "tools/python3"), ["-c",
    "import base64, hashlib, html.parser, http.client, http.cookiejar, json, socket, ssl, urllib.request, xml.etree.ElementTree; assert ssl.OPENSSL_VERSION_INFO >= (3,0)"],
    { stdio: "pipe" });
} finally {
  await rm(work, { recursive: true, force: true });
}
