import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { platformUpgradeAcceleratorCommit } from "@lzc/contracts";

// A job-local TLS proxy verifies the appliance's explicitly approved certificate
// before forwarding API authentication. Only the new key is revoked on close.
export const firewallPolicyProxy = String.raw`import base64, hashlib, hmac, http.client, http.server, json, os, runpy, ssl, sys, threading, urllib.parse
from pathlib import Path
fw=runpy.run_path(os.environ["LZC_FIREWALL_SESSION_SOURCE"])
endpoint=os.environ["LZC_FIREWALL_POLICY_ENDPOINT"]
url=urllib.parse.urlsplit(endpoint)
if url.scheme!="https" or url.username or url.password or url.path or url.query or url.fragment or url.port not in (None,443):
    raise SystemExit("Invalid policy endpoint")
expected=ssl.PEM_cert_to_DER_cert((Path(os.environ["OPNSENSE_PIN_DIRECTORY"])/(hashlib.sha256(endpoint.encode()).hexdigest()+".pem")).read_text())
client=fw["Session"](endpoint)
if not client.login(os.environ["TF_VAR_firewall_admin_username"],os.environ["TF_VAR_firewall_admin_password"]):
    raise SystemExit("Firewall policy authentication failed")
created=None
server=None
try:
    created=client.api("addApiKey/"+urllib.parse.quote(os.environ["TF_VAR_firewall_admin_username"],safe=""),{})
    if not isinstance(created,dict) or not created.get("key") or not created.get("secret"):
        raise RuntimeError("Firewall policy key unavailable")
    key=created["key"]
    secret=created["secret"]
    class Proxy(http.server.BaseHTTPRequestHandler):
        protocol_version="HTTP/1.0"
        def log_message(self,*args): pass
        def forward(self):
            connection=None
            try:
                if not self.path.startswith("/api/") or self.path.startswith("/api/auth/") or ".." in self.path or "%2e" in self.path.lower():
                    self.send_error(403);return
                authorization="Basic "+base64.b64encode((key+":"+secret).encode()).decode()
                if not hmac.compare_digest(self.headers.get("Authorization",""),authorization):
                    self.send_error(401);return
                count=int(self.headers.get("Content-Length","0"))
                if count<0 or count>2*1024*1024 or self.headers.get("Transfer-Encoding"):
                    self.send_error(413);return
                connection=http.client.HTTPSConnection(url.hostname,443,context=ssl._create_unverified_context(),timeout=60)
                connection.connect()
                if connection.sock.getpeercert(binary_form=True)!=expected:
                    raise RuntimeError("Firewall certificate changed")
                headers={k:v for k,v in self.headers.items() if k.lower() not in ("host","connection","accept-encoding","proxy-authorization")}
                connection.request(self.command,self.path,body=self.rfile.read(count) if count else None,headers=headers)
                response=connection.getresponse();data=response.read(4*1024*1024+1)
                if len(data)>4*1024*1024 or response.status in (301,302,303,307,308):
                    raise RuntimeError("Firewall response rejected")
                self.send_response(response.status)
                self.send_header("Content-Type",response.getheader("Content-Type","application/json"))
                self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
            except Exception:
                self.send_error(502)
            finally:
                if connection: connection.close()
        do_GET=do_POST=do_PUT=do_DELETE=do_PATCH=forward
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),Proxy)
    server.daemon_threads=True
    context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(os.environ["LZC_FIREWALL_PROXY_CERT"],os.environ["LZC_FIREWALL_PROXY_KEY"])
    server.socket=context.wrap_socket(server.socket,server_side=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    print(json.dumps({"endpoint":"https://127.0.0.1:"+str(server.server_port),"api_key":key,"api_secret":secret}),flush=True)
    sys.stdin.buffer.read(1)
finally:
    if server: server.shutdown();server.server_close()
    if created and created.get("key"):
        # The GUI id is base64(key), with padding stripped, not another user's key.
        identifier=base64.b64encode(created["key"].encode()).decode().rstrip("=")
        # HA synchronization can copy API keys to the peer. Revoke this exact
        # key there too, using the same explicitly pinned administrator session.
        clients=[client]
        for peer in json.loads(os.environ.get("LZC_FIREWALL_POLICY_PEERS","[]")):
            if peer==endpoint: continue
            remote=fw["Session"](peer)
            if not remote.login(os.environ["TF_VAR_firewall_admin_username"],os.environ["TF_VAR_firewall_admin_password"]):
                raise RuntimeError("Temporary firewall key cleanup failed")
            clients.append(remote)
        for current in clients:
            rows=current.api("search_api_key",{"current":1,"rowCount":-1,"searchPhrase":""}).get("rows")
            if not isinstance(rows,list): raise RuntimeError("Temporary firewall key cleanup failed")
            if any(str(row.get("id","")).rstrip("=")==identifier for row in rows):
                current.api("del_api_key/"+urllib.parse.quote(identifier,safe=""),{})
            rows=current.api("search_api_key",{"current":1,"rowCount":-1,"searchPhrase":""}).get("rows")
            if not isinstance(rows,list) or any(str(row.get("id","")).rstrip("=")==identifier for row in rows):
                raise RuntimeError("Temporary firewall key cleanup failed")
`;

export const firewallPolicyVariables = `variable "lzc_runtime_firewall_api_credentials" {
  type = object({ api_key = string, api_secret = string })
  ephemeral = true
  sensitive = true
}
variable "lzc_runtime_firewall_provider_endpoint" {
  type = string
  ephemeral = true
}
`;
export const firewallPolicyOverride = `locals {
  firewall_config_enabled = var.firewall_config != null
}
provider "opnsense" {
  uri = var.lzc_runtime_firewall_provider_endpoint
  api_key = var.lzc_runtime_firewall_api_credentials.api_key
  api_secret = var.lzc_runtime_firewall_api_credentials.api_secret
  allow_insecure = false
}
resource "terraform_data" "firewall_api_bootstrap" { count = 0 }
resource "vault_kv_secret_v2" "firewall_api_credentials" { count = 0 }
ephemeral "vault_kv_secret_v2" "firewall_api" { count = 0 }
`;

export function assertFirewallPolicyPlan(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    !("resource_changes" in value) ||
    !Array.isArray(value.resource_changes)
  )
    throw Error("firewall_policy_plan_invalid");
  for (const resource of value.resource_changes) {
    if (
      resource &&
      typeof resource === "object" &&
      /^module\.connectivity(?:\[\d+\])?\./.test(String(resource.address)) &&
      ["stackit_server", "stackit_public_ip"].includes(String(resource.type)) &&
      Array.isArray(resource.change?.actions) &&
      resource.change.actions.some(
        (action: string) => action === "create" || action === "delete",
      )
    )
      throw Error("firewall_policy_infrastructure_change");
  }
}

export async function materializeFirewallPolicySync(
  work: string,
  revision: string,
) {
  if (revision !== platformUpgradeAcceleratorCommit)
    throw Error("Unqualified firewall policy adapter");
  const syncFile = join(work, "modules/firewall-config/5-ha-sync.tf");
  const sync = await readFile(syncFile, "utf8");
  const trigger = `triggers_replace = [
    var.aliases,
    var.rules,
    var.outbound_nat,
    var.port_forwards,
    var.routes,
  ]`;
  if (sync.split(trigger).length !== 2)
    throw Error("Firewall policy adapter source mismatch");
  await writeFile(
    syncFile,
    sync.replace(
      trigger,
      `triggers_replace = [sha256(jsonencode([var.aliases, var.rules, var.outbound_nat, var.port_forwards, var.routes]))]`,
    ),
    { mode: 0o600 },
  );
}

export async function materializeFirewallPolicy(
  work: string,
  revision: string,
  endpoint: string,
) {
  if (revision !== platformUpgradeAcceleratorCommit)
    throw Error("Unqualified firewall policy adapter");
  if (!/^https:\/\/(?:\d{1,3}\.){3}\d{1,3}$/.test(endpoint))
    throw Error("Invalid policy endpoint");
  await materializeFirewallPolicySync(work, revision);
  const publicOverride = `\nlocals { firewall_endpoint = ${JSON.stringify(endpoint)} }\nmodule "connectivity" { firewall_admin_endpoint = ${JSON.stringify(endpoint)} }\n`;
  await writeFile(
    join(work, "lzc_firewall_inputs.tf"),
    firewallPolicyVariables,
    { mode: 0o600, flag: "wx" },
  );
  await writeFile(
    join(work, "lzc_firewall_policy_override.tf"),
    firewallPolicyOverride + publicOverride,
    { mode: 0o600, flag: "wx" },
  );
  await writeFile(join(work, "lzc-firewall-policy.py"), firewallPolicyProxy, {
    mode: 0o600,
    flag: "wx",
  });
}

export async function openFirewallPolicy(
  work: string,
  endpoint: string,
  environment: NodeJS.ProcessEnv,
  peers: readonly string[] = [],
) {
  const certificate = join(work, "firewall-proxy.crt");
  const privateKey = join(work, "firewall-proxy.key");
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      "/usr/bin/openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-sha256",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
        "-addext",
        "subjectAltName=IP:127.0.0.1",
        "-keyout",
        privateKey,
        "-out",
        certificate,
      ],
      { stdio: "ignore", env: { PATH: "/usr/bin:/bin" } },
    );
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolve() : reject(Error("Firewall TLS setup failed")),
    );
  });
  const bundle = join(work, "firewall-proxy-ca.pem");
  await writeFile(
    bundle,
    Buffer.concat([
      await readFile("/etc/ssl/certs/ca-certificates.crt"),
      await readFile(certificate),
    ]),
    { mode: 0o600, flag: "wx" },
  );
  const child = spawn("python3", [join(work, "lzc-firewall-policy.py")], {
    env: {
      ...environment,
      LZC_FIREWALL_SESSION_SOURCE: join(
        work,
        "modules/connectivity/scripts/initialize-admin.py",
      ),
      LZC_FIREWALL_POLICY_ENDPOINT: endpoint,
      LZC_FIREWALL_POLICY_PEERS: JSON.stringify(peers),
      LZC_FIREWALL_PROXY_CERT: certificate,
      LZC_FIREWALL_PROXY_KEY: privateKey,
    },
    stdio: ["pipe", "pipe", "ignore"],
  });
  child.stdin.on("error", () => {});
  const exited = new Promise<number | null>((resolve, reject) => {
    child.once("exit", resolve);
    child.once("error", reject);
  });
  // Attach before awaiting the ready line so early process errors are handled.
  void exited.catch(() => {});
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    if (!child.stdin.destroyed) child.stdin.end("x");
    const code = await exited;
    if (code !== 0) throw Error("Temporary firewall key cleanup failed");
  }
  try {
    const ready = await new Promise<{
      endpoint: string;
      api_key: string;
      api_secret: string;
    }>((resolve, reject) => {
      let bytes = Buffer.alloc(0);
      const timer = setTimeout(
        () => reject(Error("Firewall policy authentication timed out")),
        45000,
      );
      void exited.then(
        () => reject(Error("Firewall policy authentication failed")),
        reject,
      );
      child.stdout.on("data", (chunk) => {
        bytes = Buffer.concat([bytes, chunk]);
        if (bytes.length > 8192) {
          clearTimeout(timer);
          reject(Error("Firewall policy response rejected"));
          return;
        }
        if (!bytes.includes(10)) return;
        clearTimeout(timer);
        try {
          const parsed = JSON.parse(bytes.toString("utf8"));
          if (
            !/^https:\/\/127\.0\.0\.1:\d+$/.test(parsed.endpoint) ||
            typeof parsed.api_key !== "string" ||
            typeof parsed.api_secret !== "string" ||
            !parsed.api_key ||
            !parsed.api_secret
          )
            throw Error();
          resolve(parsed);
        } catch {
          reject(Error("Firewall policy response rejected"));
        } finally {
          bytes.fill(0);
          bytes = Buffer.alloc(0);
        }
      });
    });
    return {
      environment: {
        TF_VAR_lzc_runtime_firewall_api_credentials: JSON.stringify({
          api_key: ready.api_key,
          api_secret: ready.api_secret,
        }),
        TF_VAR_lzc_runtime_firewall_provider_endpoint: ready.endpoint,
        SSL_CERT_FILE: bundle,
      },
      secrets: [ready.api_key, ready.api_secret],
      close,
    };
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
}
