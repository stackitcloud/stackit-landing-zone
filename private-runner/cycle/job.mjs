import { createHash } from "node:crypto";
import { request } from "node:https";
import { readFile, writeFile, copyFile } from "node:fs/promises";
import { createServer, connect } from "node:net";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { once } from "node:events";
import { prepareNativeProviderLock } from "/home/vcap/app/tools/native-runtime.mjs";

const app = "/home/vcap/app";
const dir = "/run/lza-cycle";
const read = async (name) => (await readFile(dir + "/" + name, "utf8")).trim();
const local = existsSync(dir + "/standalone.mjs")
  ? await import(dir + "/standalone.mjs")
  : null;
const id = process.env.REQUEST;
const digest = (data) => createHash("sha256").update(data).digest("hex");
if (process.getuid() !== 10001 || (!local && !/^[0-9a-f-]{36}$/.test(id)))
  throw Error("Invalid job");
process.umask(0o077);
const namespace = existsSync(dir + "/namespace") ? await read("namespace") : undefined;
if(namespace==="lza-runner-test")throw Error("Reserved target");
if(namespace && !/^lza-[a-z0-9][a-z0-9-]{0,57}[a-z0-9]$/.test(namespace))throw Error("Invalid namespace");
const target = local ? null : await read("target");
const host = local ? null : await read("api-host");
const token = local ? null : await read("claim-token");
const ca = local ? null : await readFile(dir + "/api-ca.pem");
const post = local
  ? local.post
  : (phase, payload) =>
      new Promise((resolve, reject) => {
        const req = request(
          {
            socketPath: dir + "/configurator.sock",
            servername: host,
            host,
            ca,
            path: "/internal/private-cycle/" + target + "/" + id + "/" + phase,
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: "Bearer " + token,
            },
            timeout: 20000,
          },
          (res) => {
            let body = "";
            res.on("data", (chunk) => {
              body += chunk;
              if (body.length > 4000000) req.destroy(Error("Oversize"));
            });
            res.on("error", reject);
            res.on("end", () => {
              try {
                if (res.statusCode !== 200) throw Error("Rejected");
                resolve(JSON.parse(body));
              } catch (e) {
                reject(e);
              }
            });
          },
        );
        req.on("timeout", () => req.destroy(Error("Timeout")));
        req.on("error", reject);
        req.end(JSON.stringify(payload));
      });
const bridge = createServer((client) => {
  const upstream = connect(dir + "/api.sock");
  client.on("error", () => upstream.destroy());
  upstream.on("error", () => client.destroy());
  client.on("close", () => upstream.destroy());
  upstream.on("close", () => client.destroy());
  client.pipe(upstream).pipe(client);
});
async function jobToken() {
  // A configured issuer never falls back to a file on failure.
  if (!existsSync(dir + "/token.sock")) return read("token");
  const socket = connect(dir + "/token.sock");
  socket.setTimeout(15000, () => socket.destroy(Error("Issuer timeout")));
  let token = "";
  try {
    for await (const chunk of socket) {
      token += chunk;
      if (token.length > 16384) throw Error("Oversized token");
    }
  } finally { socket.destroy(); }
  const jwt = token.trim();
  if (!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(jwt)) throw Error("Missing token");
  const claims=JSON.parse(Buffer.from(jwt.split(".")[1],"base64url").toString());
  const ttl=claims.exp-Date.now()/1000;
  if(claims.sub!=="system:serviceaccount:lza-runner-test:cycle" || !(ttl>180 && ttl<=1000)) throw Error("Wrong identity or lifetime");
  return jwt;
}
let phase = "prepare";
let locked = false;
try {
  if (local) {
    await local.begin();
    locked = true;
    await writeFile(
      "/tmp/backend.tf",
      'terraform {\n backend "local" {\n path = "/var/lib/lza-private-state/terraform.tfstate"\n }\n}\n',
    );
  }
  bridge.listen(18443, "127.0.0.1");
  await once(bridge, "listening");
  const env = {
    HOME: "/tmp",
    TF_CLI_CONFIG_FILE: app + "/runner.tfrc",
    CHECKPOINT_DISABLE: "1",

  };
  const tofu = async (...args) =>
    (
      await promisify(execFile)(app + "/tools/tofu", args, {
        env,
        cwd: "/tmp",
        timeout: 120000,
        maxBuffer: 4000000,
      })
    ).stdout;
  const lock = "/tmp/.terraform.lock.hcl";
  await copyFile(dir + "/main.tf", "/tmp/main.tf");
  await copyFile(app + "/accelerator/.terraform.lock.hcl", lock);
  await prepareNativeProviderLock(app, "/tmp");
  const block = (await readFile(lock, "utf8")).match(
    /^provider "[^"]+\/hashicorp\/kubernetes" \{[^}]+\}/m,
  );
  if (!block) throw Error("Missing Kubernetes lock");
  await writeFile(lock, block[0] + "\n");
  phase = "init";
  await tofu("init", "-lockfile=readonly", "-input=false");
  phase = "claim";
  const command = await post("claim", {
    namespace,
    source: digest(await readFile("/tmp/main.tf")),
    ca: digest(await readFile(dir + "/ca.pem")),
    package: await read("package"),
  });
  if(namespace) env.TF_VAR_namespace=namespace;
  phase = "credential";
  env.KUBE_TOKEN = await jobToken();
  if (command.state)
    await writeFile(
      "/tmp/terraform.tfstate",
      Buffer.from(command.state, "base64"),
    );
  if(namespace){
    phase="identity";
    const {verifyNamespace}=await import(dir+"/namespace-identity.mjs");
    const path=local?"/var/lib/lza-private-state/terraform.tfstate":"/tmp/terraform.tfstate";
    const state=existsSync(path)?JSON.parse(await readFile(path,"utf8")):undefined;
    const host=await read("hostname");
    await verifyNamespace(state,namespace,{socketPath:dir+"/api.sock",host,servername:host,ca:await readFile(dir+"/ca.pem"),headers:{Authorization:"Bearer "+env.KUBE_TOKEN}});
  }
  if (command.action === "apply") {
    phase = "approval";
    const bytes = Buffer.from(command.plan, "base64");
    if (digest(bytes) !== command.digest) throw Error("Mismatch");
    await writeFile("/tmp/saved", bytes);
    phase = "apply";
    await tofu("apply", "-input=false", "saved");
    phase = "save";
    if (!local)
      await post("result", {
        state: (await readFile("/tmp/terraform.tfstate")).toString("base64"),
      });
  } else {
    phase = "plan";
    await tofu(
      "plan",
      "-input=false",
      "-out=saved",
      ...(command.action === "destroy" ? ["-destroy"] : []),
    );
    const show = JSON.parse(await tofu("show", "-json", "saved"));
    const changes = show.resource_changes ?? [];
    if (
      changes.length > 1 ||
      changes.some(
        (c) => namespace ?
          c.address !== "kubernetes_namespace_v1.landing_zone" ||
          [c.change.before,c.change.after].some(v=>v && v.metadata?.[0]?.name!==namespace)
          : c.address !== "kubernetes_config_map_v1.qualification",
      )
    )
      throw Error("Unexpected scope");
    const change = changes[0]?.change.actions.join(",") ?? "no-op";
    if(!["create","delete","update","no-op"].includes(change) ||
       (change!=="no-op" && (command.action==="destroy")!==(change==="delete"))) throw Error("Unexpected operation");
    phase = "report";
    await post("result", {
      plan: (await readFile("/tmp/saved")).toString("base64"),
      change,
    });
  }
  console.log("Private service operation completed");
} catch {
  // Native errors may contain sensitive inputs. Never log the exception.
  console.error("Private service operation failed during " + phase);
  process.exitCode = 1;
} finally {
  bridge.close();
  if (locked) await local.end();
}
