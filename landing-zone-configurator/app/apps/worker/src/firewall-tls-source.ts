import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { platformUpgradeAcceleratorCommit } from "@lzc/contracts";
// Materialized only into the private per-job copy of the exact reviewed native
// module. The independently consumable Accelerator and immutable package stay intact.
export const awaitFirewallCertificate = String.raw`import hashlib, hmac, ipaddress, json, os, socket, ssl, sys, time, urllib.parse
from pathlib import Path

def approve(endpoint):
    url=urllib.parse.urlsplit(endpoint)
    if url.scheme!="https" or url.username or url.password or url.path or url.query or url.fragment or url.port not in (None,443):
        raise SystemExit("Invalid appliance certificate endpoint")
    try:
        if not ipaddress.ip_address(url.hostname).is_global:
            raise ValueError()
    except ValueError:
        raise SystemExit("Invalid appliance certificate endpoint")
    root=Path(os.environ["OPNSENSE_PIN_DIRECTORY"])
    name=hashlib.sha256(endpoint.encode()).hexdigest()
    approved=root/(name+".pem")
    request=root/(name+".request.json")
    context=ssl._create_unverified_context()
    deadline=time.monotonic()+300
    while time.monotonic()<deadline:
        try:
            with socket.create_connection((url.hostname,443),timeout=5) as raw:
                with context.wrap_socket(raw,server_hostname=url.hostname) as peer:
                    observed=peer.getpeercert(binary_form=True)
            if approved.is_file():
                expected=ssl.PEM_cert_to_DER_cert(approved.read_text())
                if hmac.compare_digest(observed,expected):
                    return
            if not request.is_file():
                temporary=root/(name+".request.tmp")
                temporary.write_text(json.dumps({"endpoint":endpoint,"pem":ssl.DER_cert_to_PEM_cert(observed),"sha256":hashlib.sha256(observed).hexdigest()}))
                temporary.chmod(0o600)
                temporary.replace(request)
        except (OSError,ValueError,ssl.SSLError):
            pass
        if (root/(name+".failed")).exists():
            raise SystemExit("Appliance certificate approval failed")
        time.sleep(1)
    raise SystemExit("Appliance certificate approval expired")

argument=sys.argv[1] if len(sys.argv)>1 else ""
if argument=="pair":
    approve(os.environ["OPNSENSE_ENDPOINT"])
    approve(os.environ["OPNSENSE_BACKUP_ENDPOINT"])
else:
    approve(argument or os.environ.get("OPNSENSE_ENDPOINT", ""))
`;

export async function materializeFirewallTls(work: string, revision: string) {
  if (revision !== platformUpgradeAcceleratorCommit)
    throw Error("Unqualified firewall TLS adapter");
  const directory = join(work, "modules/connectivity/scripts");
  const file = join(work, "modules/connectivity/5-firewall.tf");
  let native = await readFile(file, "utf8");
  function replace(before: string, after: string, count: number) {
    if (native.split(before).length - 1 !== count)
      throw Error("Firewall TLS adapter source mismatch");
    native = native.replaceAll(before, after);
  }
  const initialize =
    "command = \"python3 '${path.module}/scripts/initialize-admin.py'\"";
  replace(
    initialize,
    "command = \"python3 '${path.module}/scripts/lzc-await-certificate.py' && python3 '${path.module}/scripts/initialize-admin.py'\"",
    2,
  );
  const prefix = "python3 '${path.module}/scripts/lzc-await-certificate.py'";
  for (const endpoint of [
    "https://${local.network_area_firewall[each.key].wan_backup_ip}",
    '${coalesce(var.firewall_admin_endpoint, "https://${local.network_area_firewall[each.key].wan_ip}")}',
  ]) {
    const command =
      "bash '${path.module}/scripts/configure-ha.sh' '" + endpoint + "'";
    replace(command, prefix + " '" + endpoint + "' && " + command, 1);
  }
  const verify =
    "python3 '${path.module}/scripts/initialize-admin.py' verify-carp-pair";
  replace(verify, prefix + " pair && " + verify, 1);
  await writeFile(
    join(directory, "lzc-await-certificate.py"),
    awaitFirewallCertificate,
    { mode: 0o600, flag: "wx" },
  );
  await writeFile(file, native, { mode: 0o600 });
}
