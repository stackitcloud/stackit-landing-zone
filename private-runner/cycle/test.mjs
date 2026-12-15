import {
  readFileSync as file,
  writeFileSync,
  chmodSync,
  unlinkSync,
  existsSync,
} from "node:fs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer as tls } from "node:https";
import { createServer, connect } from "node:net";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const api = process.env.APP + "/apps/api/dist/";
const { privateCycles } = await import(api + "plans/private-cycle.js");
const { ArtifactCrypto } = await import(api + "plans/crypto.js");
const { buildApp } = await import(api + "app.js");
const { default: pg } = await import(
  process.env.APP + "/node_modules/pg/lib/index.js"
);
const read = (n) => file(n, "utf8").trim();
const git = JSON.parse(read("git.json"));
const identity = JSON.parse(read("identity"));
const origin = "https://configurator.test.internal",
  csrfToken = "y".repeat(43);
const session = {
  ...identity,
  csrfToken,
  tenantKind: "organisation",
  productRoles: ["platform-engineer"],
};
const pool = new pg.Pool({
  host: process.cwd() + "/pg",
  database: "cycle",
  user: "configurator_app",
});
const target = read("share/target");
const scope=process.env.NAMESPACE_TEST==="1"?{namespace:"lza-private-demo"}:{};
const ha = process.env.HANDOVER_TEST==="1";
const binding = {
  ...scope,
  platform: { apply: identity.apply, cluster: "private-k3s" },
  workspace: session.tenantId,
  organization: identity.organization,
  area: read("area"),
  pool: {
    network_area_id: read("area"),
    project_id: read("target-project"),
    region: "eu01",
    hosts: { fixture: "10.1.1.1", ...(ha?{standby:"10.1.1.2"}:{}) },
  },
  target,
  package: read("share/package"),
  ca: createHash("sha256").update(file("share/ca.pem")).digest("hex"),
  host: "fixture.git.onstackit.cloud",
  repository: "fixture/qualification",
  repositoryId: 1,
  commit: git.commit,
};
let offline = true;
const transport = async (url, o) =>
  offline && url.endsWith("/actions/runners")
    ? Response.json([])
    : fetch(url.replace("https://fixture.git.onstackit.cloud", git.host), o);
assert.throws(
  () =>
    privateCycles(
      [{ ...binding, area: randomUUID() }],
      pool,
      new ArtifactCrypto(read("dbkey")),
      async () => "",
    ),
  /Invalid private pool/,
);
const service = privateCycles(
  [binding],
  pool,
  new ArtifactCrypto(read("dbkey")),
  async (id, k) => (k === "git" ? git.token : read("share/claim-token")),
  transport,
);
const { Retirements } = await import(api + "retirements/service.js");
const retirements = new Retirements(pool, undefined, service);
async function checkRetirement(blocked) {
  const [candidate] = await retirements.candidates(session);
  assert.ok(candidate);
  assert.equal(candidate.privateCleanup?.length ?? 0, blocked ? 1 : 0);
  if (blocked) {
    assert.equal(candidate.privateCleanup[0].target, target);
    assert.equal(candidate.privateCleanup[0].namespace, scope.namespace);
    const [missing] = await new Retirements(pool).candidates(session);
    assert.equal(missing.privateUnavailable, true);
  }
  const fixture = new pg.Client({
    host: process.cwd() + "/pg", database: "cycle", user: "postgres",
  });
  await fixture.connect();
  try {
    await fixture.query("BEGIN");
    await fixture.query("SELECT set_config('lzc.tenant_id',$1,true)", [identity.tenantId]);
    const start = () => fixture.query(
      "INSERT INTO lzc.platform_retirements(tenant_id,state_key,organization_id,created_by,name,reason,not_before,applications) VALUES($1,$2,$3,$4,'cycle','fixture',now(),'[]')",
      [identity.tenantId,candidate.stateKey,identity.organization,identity.userId]);
    if (blocked) await assert.rejects(start, /retirement_private_cleanup_required/);
    else await start();
  } finally {
    await fixture.query("ROLLBACK");
    await fixture.end();
  }
  console.log("Platform retirement", blocked ? "blocked" : "allowed");
}
const app = buildApp({
  privateCycles: service,
  retirements,
  plans: {
    list: async () => [
      { id: identity.apply, status: "succeeded", operation: "apply" },
    ],
  },
  auth: {
    origin,
    githubEnabled: false,
    store: { resolveSession: async () => session },
  },
});
const server = tls(
  { key: file("api.key"), cert: file("share/api-ca.pem") },
  async (req, res) => {
    const parts = [];
    for await (const chunk of req) parts.push(chunk);
    const r = await app.inject({
      method: "POST",
      url: req.url,
      headers: req.headers,
      payload: Buffer.concat(parts),
    });
    console.log("callback", req.url.split("/").pop(), r.statusCode);
    res.writeHead(r.statusCode);
    res.end(r.payload);
  },
);
import {testIssuer} from "../cycle/test-issuer.mjs";
const ip = read("ip");
const finishIssuer=await testIssuer(ip);
const kube = createServer((s) => {
  const dest = connect(6443, ip);
  dest.on("error", () => s.destroy());
  s.on("error", () => dest.destroy());
  s.pipe(dest).pipe(s);
});
for (const [sock, s] of [
  ["api", kube],
  ["configurator", server],
]) {
  const path = "share/" + sock + ".sock";
  if (existsSync(path)) unlinkSync(path);
  s.listen(path);
  await once(s, "listening");
  chmodSync(path, 0o666);
}
const call = async (payload, status = 200) => {
  const r = await app.inject({
    method: payload ? "POST" : "GET",
    url: "/api/v1/plans/private-cycle/" + target,
    headers: {
      origin,
      "x-lzc-csrf": csrfToken,
      cookie: "__Host-lzc-session=" + "x".repeat(43),
    },
    ...(payload ? { payload } : {}),
  });
  if (r.statusCode !== status)
    throw Error("Unexpected response " + r.statusCode + " " + r.json().reason);
  return r.json();
};
const wait = async (status) => {
  for (let i = 0; i < 35; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const row = await call();
    if (row.status === status) return row;
  }
  throw Error("timeout " + status);
};
let verified = false;
try {
  const list = async () =>
    (
      await app.inject({
        method: "GET",
        url: "/api/v1/plans",
        headers: { cookie: "__Host-lzc-session=" + "x".repeat(43) },
      })
    ).json().runs[0];
  assert.deepEqual((await list()).privateChecks, [
    { target, cluster: "private-k3s",...scope },
  ]);
  assert.deepEqual(await service.forApplies(session, [randomUUID()]), []);
  session.productRoles = [];
  assert.deepEqual(await service.forApplies(session, [identity.apply]), []);
  await call({ action: "plan" }, 403);
  session.productRoles = ["platform-engineer"];
  await call({ action: "plan", area: randomUUID() }, 400);
  assert.equal(
    (await call({ action: "plan" }, 409)).reason,
    "pool_unavailable",
  );
  const offlinePool=(await call()).pool;
  assert.equal(offlinePool.online,0);
  assert.deepEqual(offlinePool.machines[0],{name:"fixture",status:"unregistered"});
  offline = false;
  const poolView=(await call()).pool;
  assert.equal(poolView.online,1);
  assert.equal(poolView.total,ha?2:1);
  assert.equal(poolView.machines[0].name,"fixture");
  assert.equal(poolView.area,binding.area);
  assert.equal(poolView.package,binding.package);
  const browser = process.env.CYCLE_BROWSER === "1";
  if (browser)
    await (await import("./browser.mjs")).checkBrowser(app, origin, csrfToken);
  for (const change of ["create", "no-op", "update", "delete"]) {
    if (browser && change === "create") continue;
    if (browser && change === "delete") {
      await (await import("./browser.mjs")).checkBrowser(
        app,
        origin,
        csrfToken,
        identity.tenantId,
      );
      assert.equal((await call()).change, "delete");
      continue;
    }
    if (change === "update") await checkRetirement(true);
    if (change === "update")
      execFileSync("docker", [
        "exec",
        process.env.KUBE_NAME,
        "/k3s",
        "kubectl",
        "--kubeconfig=/etc/rancher/k3s/k3s.yaml",
        "--server=https://" + ip + ":6443",
        ...(scope.namespace?["patch","namespace",scope.namespace,"--type=merge","-p",'{"metadata":{"labels":{"stackit.cloud/landing-zone":"drift"}}}']:[
        "-n",
        "lza-runner-test",
        "patch",
        "configmap",
        "lza-check",
        "--type=merge",
        "-p",
        '{"data":{"managed_by":"drift"}}']),
      ]);
    await call({ action: change === "delete" ? "destroy" : "plan" });
    await call({ action: "plan" }, 409);
    const { request, digest, change: actual } = await wait("review");
    assert.ok((await call()).runId);
    assert.equal(change, actual);
    console.log("PLAN", change);
    if(ha && change==="create"){
      writeFileSync("handover","");
      for(let attempt=0;attempt<30;attempt++){
        await new Promise(resolve=>setTimeout(resolve,1000));
        if(existsSync("ready") && ["active","idle"].includes((await call()).pool?.machines?.find(m=>m.name==="standby")?.status)) break;
        if(attempt===29)throw Error("Standby unavailable");
      }
      console.log("Plan retained across registration handover");
    }
    if (change === "no-op") {
      await call({ action: "apply", request, digest }, 409);
      await call({ action: "cancel", request });
      continue;
    }
    await call({ action: "apply", request, digest: "0".repeat(64) }, 409);
    if(scope.namespace)await call({action:"apply",request,digest},409);
    await call({ action: "apply", request, digest,...scope });
    await wait("done");
    console.log("APPLIED", change);
    await call({ action: "apply", request, digest }, 409);
  }
  await checkRetirement(false);
  // Only the isolated PostgreSQL socket created by test.sh contains this synthetic Apply.
  const fixture = new pg.Client({
    host: process.cwd() + "/pg",
    database: "cycle",
    user: "postgres",
  });
  await fixture.connect();
  try {
    const changed = await fixture.query(
      "UPDATE lzc.platform_states s SET version=s.version+1 FROM lzc.plan_runs r WHERE s.state_key=r.state_key AND r.id=$1 AND s.tenant_id=$2",
      [identity.apply, identity.tenantId],
    );
    assert.equal(changed.rowCount, 1);
    assert.equal((await list()).privateChecks, undefined);
    assert.equal(
      (await call({ action: "plan" }, 409)).reason,
      "platform_unavailable",
    );
    console.log("Stale platform rejected");
  } finally {
    await fixture.end();
  }
  verified = true;
} finally {
  server.close();
  kube.close();
  await app.close();
  await pool.end();
  finishIssuer(verified ? 7 : undefined);
}
