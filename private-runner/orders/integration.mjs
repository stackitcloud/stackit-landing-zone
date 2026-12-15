import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { client, reconcile } from "./reconcile.mjs";
const api = process.env.APP + "/apps/api/dist/";
const { NamespaceOrders } = await import(api + "applications/namespaces.js");
const { ArtifactCrypto } = await import(api + "plans/crypto.js");
const { withTenant } = await import(api + "storage/database.js");
const { default: pg } = await import(
  process.env.APP + "/node_modules/pg/lib/index.js"
);
const { default: fastify } = await import(
  process.env.APP + "/node_modules/fastify/fastify.js"
);
const common = { host: process.cwd() + "/pg", database: "cycle" };
const pool = new pg.Pool({ ...common, user: "configurator_app" });
const fixture = new pg.Pool({ ...common, user: "postgres" });
const identity = JSON.parse(readFileSync("identity", "utf8"));
const read = (n) => readFileSync(n, "utf8");
const ca = read("share/ca.pem");
const endpoint = "https://" + read("ip").trim() + ":6443";
const kube = client(endpoint, readFileSync(0, "utf8"), ca);
const digest = (s) => createHash("sha256").update(s).digest("hex");
try {
  for (const execution of ["private", "hosted"]) {
    const app = fastify();
    const token = randomBytes(32).toString("hex");
    const binding = {
      execution,
      endpoint,
      ca: digest(ca),
      id: randomUUID(),
      tokenHash: digest(token),
      idp: execution === "private",
      workspace: identity.tenantId,
      cluster: "lab",
      project: randomUUID(),
      apply: identity.apply,
      area: execution === "private" ? randomUUID() : null,
      region: "eu01",
    };
    const service = await NamespaceOrders.load(
      JSON.stringify([binding.id]),
      {
        config: { instance: "lab" },
        authorized: (f) => f({}),
        call: async () => Response.json({ data: { data: binding } }),
      },
      pool,
      new ArtifactCrypto(randomBytes(32).toString("base64")),
    );
    service.register(app);
    const params = [identity.tenantId, identity.userId];
    const version = (
      await fixture.query(
        "INSERT INTO lzc.application_template_versions(tenant_id,template_id,version,published_by,accelerator_revision,document) VALUES($1,gen_random_uuid(),1,$2,repeat('a',40),'{\"platformNamespace\":true}') RETURNING id",
        params,
      )
    ).rows[0].id;
    const instance = (
      await withTenant(pool, identity, (db) =>
        db.query(
          "INSERT INTO lzc.application_instances(tenant_id,requested_by,version_id,idempotency_key,name,parameters,resolved_settings,qualification_blockers) VALUES($1,$2,$3,gen_random_uuid(),'lab','{}','{}',jsonb_build_array('fixture')) RETURNING id",
          [...params, version],
        ),
      )
    ).rows[0].id;
    await withTenant(pool, identity, (db) =>
      service.reserve(db, binding, instance, "verified@example.com"),
    );
    const send = async (payload, status = 200, secret = token) => {
      const result = await app.inject({
        url: "/api/internal/namespaces/" + binding.id,
        method: "POST",
        payload,
        headers: { authorization: "Bearer " + secret },
      });
      assert.equal(result.statusCode, status);
      return result.json();
    };
    const claim = { claim: true, execution, endpoint, ca: digest(ca) };
    await send({ ...claim, ca: "0".repeat(64) }, 409);
    await send(claim, 403, "a".repeat(64));
    assert.equal((await send(claim)).job, null);
    for (const phase of ["pending", "removing"]) {
      await fixture.query(
        "UPDATE lzc.application_namespaces SET phase=$2 WHERE instance_id=$1",
        [instance, phase],
      );
      const { job } = await send(claim);
      assert.ok(job, execution + " " + phase);
      assert.equal(job.instance, instance);
      assert.equal(
        job.user,
        phase === "pending" && binding.idp ? "verified@example.com" : undefined,
      );
      assert.equal((await send(claim)).job, null);
      const result = await reconcile(job, kube);
      const report = { instance, lease: job.lease, ...result };
      assert.equal(
        (await send(report)).phase,
        phase === "removing" ? "removed" : binding.idp ? "ready" : "unmapped",
      );
      await send(report, 409);
    }
    await app.close();
    console.log(execution + " namespace queue, access and deletion verified");
  }
} finally {
  await pool.end();
  await fixture.end();
}
