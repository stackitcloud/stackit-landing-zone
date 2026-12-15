import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { namespaceDestination, platformContractSchema } from "@lzc/domain";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { ArtifactCrypto } from "../plans/crypto.js";
import { withTenant } from "../storage/database.js";
import type { VaultConnection } from "../storage/vault.js";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const hash = z.string().regex(/^[0-9a-f]{64}$/);
const config = z
  .strictObject({
    id: z.uuid(),
    workspace: z.uuid(),
    apply: z.uuid(),
    project: z.uuid(),
    cluster: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
    area: z.uuid().nullable(),
    region: z.enum(["eu01", "eu02"]),
    execution: z.enum(["private", "hosted"]),
    ca: hash,
    tokenHash: hash,
    endpoint: z.url().refine((value) => {
      const url = new URL(value);
      return url.protocol === "https:" && url.origin === value;
    }),
    idp: z.boolean(),
  })
  .refine((t) => (t.execution === "private") === (t.area !== null));
type Binding = z.infer<typeof config>;
function fingerprint({ tokenHash, ...t }: Binding) {
  return digest(JSON.stringify(t, Object.keys(t).sort()));
}
const outcome = z.strictObject({
  lease: z.uuid(),
  instance: z.uuid(),
  result: z.enum(["failed", "ready", "removed"]),
  uid: z.uuid().optional(),
});
export class NamespaceOrders {
  constructor(
    private pool: pg.Pool,
    private crypto: ArtifactCrypto,
    private bindings: Binding[],
  ) {}
  static async load(
    raw: string,
    vault: VaultConnection,
    pool: pg.Pool,
    crypto: ArtifactCrypto,
  ) {
    try {
      const ids = z.array(z.uuid()).min(1).max(64).parse(JSON.parse(raw));
      const bindings = await vault.authorized(async (headers) => {
        const out: Binding[] = [];
        for (const id of ids) {
          const response = await vault.call(
            `${vault.config.instance}/data/configurator/namespaces/${id}`,
            { headers },
          );
          if (!response.ok) throw Error();
          const record = z
            .object({ data: z.object({ data: config }) })
            .parse(await response.json()).data.data;
          if (
            record.id !== id ||
            out.some((t) => t.id === id || t.tokenHash === record.tokenHash)
          )
            throw Error();
          out.push(record);
        }
        return out;
      });
      return new NamespaceOrders(pool, crypto, bindings);
    } catch {
      throw Error("Namespace bindings unavailable");
    }
  }
  async resolve(
    db: pg.PoolClient,
    workspace: string,
    revision: string,
    key: string,
  ) {
    const { rows } = await db.query(
      "SELECT c.document,s.apply_run_id FROM lzc.application_platform_contracts c JOIN lzc.application_platform_sources s USING(tenant_id,revision) WHERE c.tenant_id=$1 AND c.revision=$2 AND lzc_auth.private_cycle_admit(s.apply_run_id)",
      [workspace, revision],
    );
    if (!rows[0]) return;
    const target = platformContractSchema.parse(rows[0].document).targets[key];
    const d = target && namespaceDestination(target);
    if (!d) return;
    const matches = this.bindings.filter(
      (t) =>
        t.workspace === workspace &&
        t.apply === rows[0].apply_run_id &&
        t.project === d.project_id &&
        t.cluster === d.name &&
        t.area === d.network_area_id &&
        t.region === d.region &&
        t.execution === d.execution &&
        t.idp === (d.stackit_idp === true),
    );
    const binding = matches[0];
    if (!binding || matches.length !== 1) return;
    const live = await db.query(
      "SELECT 1 FROM lzc.namespace_workers WHERE tenant_id=$1 AND binding=$2 AND fingerprint=$3 AND checked_at>now()-interval '5 minutes'",
      [workspace, binding.id, fingerprint(binding)],
    );
    return live.rowCount === 1 ? binding : undefined;
  }
  async reserve(db: pg.PoolClient, t: Binding, id: string, email: string) {
    const principal = this.crypto.encrypt(
      Buffer.from(t.idp ? z.email().parse(email) : ""),
      t.workspace,
      id,
      "namespace-v1",
    );
    await db.query(
      "INSERT INTO lzc.application_namespaces(tenant_id,instance_id,platform_apply,binding,fingerprint,principal) VALUES ($1,$2,$3,$4,$5,$6)",
      [t.workspace, id, t.apply, t.id, fingerprint(t), principal],
    );
  }
  details(id: string, signature: string) {
    const t = this.bindings.find(
      (t) => t.id === id && fingerprint(t) === signature,
    );
    if (!t) return;
    return {
      cluster: t.cluster,
      project: t.project,
      region: t.region,
      endpoint: t.endpoint,
      execution: t.execution,
    };
  }
  register(app: FastifyInstance) {
    app.post(
      "/api/internal/namespaces/:id",
      { bodyLimit: 1024 },
      async (req, reply) => {
        reply.header("Cache-Control", "no-store");
        const { id } = req.params as { id: string };
        const t = this.bindings.find((b) => b.id === id);
        const token = req.headers.authorization?.match(
          /^Bearer ([0-9a-f]{64})$/,
        )?.[1];
        if (
          !t ||
          !token ||
          !timingSafeEqual(Buffer.from(t.tokenHash), Buffer.from(digest(token)))
        )
          return reply.code(403).send({ error: "forbidden" });
        const input = z
          .union([
            z.strictObject({
              claim: z.literal(true),
              execution: z.enum(["private", "hosted"]),
              endpoint: z.string(),
              ca: hash,
            }),
            outcome,
          ])
          .safeParse(req.body);
        if (!input.success) return reply.code(400).send({ error: "invalid" });
        try {
          const result = await withTenant(
            this.pool,
            {
              tenantId: t.workspace,
              userId: "00000000-0000-0000-0000-000000000000",
            },
            async (db) => {
              const msg = input.data;
              const args = [t.workspace, t.id, fingerprint(t)];
              if ("claim" in msg) {
                if (
                  msg.execution !== t.execution ||
                  msg.ca !== t.ca ||
                  msg.endpoint !== t.endpoint
                )
                  return null;
                await db.query(
                  "INSERT INTO lzc.namespace_workers(tenant_id,binding,fingerprint,checked_at) VALUES($1,$2,$3,now()) ON CONFLICT(tenant_id,binding) DO UPDATE SET fingerprint=excluded.fingerprint,checked_at=excluded.checked_at",
                  args,
                );
              }
              const where = "tenant_id=$1 AND binding=$2 AND fingerprint=$3";
              const { rows } = await db.query(
                "SELECT * FROM lzc.application_namespaces WHERE " +
                  where +
                  ("claim" in msg
                    ? " AND phase IN ('pending','removing') AND retry_at<=now() AND (deadline IS NULL OR deadline<now()) ORDER BY retry_at,instance_id LIMIT 1 FOR UPDATE SKIP LOCKED"
                    : " AND instance_id=$4 AND lease=$5 AND deadline>now() FOR UPDATE"),
                "claim" in msg ? args : [...args, msg.instance, msg.lease],
              );
              const row = rows[0];
              if (!row) return "claim" in msg ? { job: null } : null;
              const instance = row.instance_id;
              const principal = this.crypto
                .decrypt(row.principal, t.workspace, instance, "namespace-v1")
                .toString();
              const user = t.idp ? z.email().parse(principal) : undefined;
              if ("claim" in msg) {
                const lease = randomUUID();
                await db.query(
                  "UPDATE lzc.application_namespaces SET lease=$2,deadline=now()+interval '2 minutes',retry_at=now() WHERE instance_id=$1",
                  [instance, lease],
                );
                return {
                  job: {
                    instance,
                    lease,
                    namespace: "lza-" + instance,
                    execution: t.execution,
                    ca: t.ca,
                    endpoint: t.endpoint,
                    uid: row.namespace_uid,
                    remove: row.phase === "removing",
                    user: row.phase === "pending" ? user : undefined,
                  },
                };
              }
              if (msg.result === "removed" && row.phase !== "removing")
                return null;
              if (
                msg.result === "ready" &&
                (!msg.uid ||
                  (row.namespace_uid && row.namespace_uid !== msg.uid))
              )
                return null;
              const phase =
                msg.result === "failed"
                  ? row.phase
                  : msg.result === "removed"
                    ? "removed"
                    : row.phase === "removing"
                      ? "removing"
                      : user
                        ? "ready"
                        : "unmapped";
              await db.query(
                "UPDATE lzc.application_namespaces SET phase=$2,namespace_uid=coalesce(namespace_uid,$3),failed=$4,lease=NULL,deadline=NULL,retry_at=now()+CASE WHEN $4 THEN interval '60 seconds' ELSE interval '0 seconds' END WHERE instance_id=$1",
                [
                  instance,
                  phase,
                  msg.result !== "removed" ? msg.uid : null,
                  msg.result === "failed",
                ],
              );
              return { phase };
            },
          );
          if (!result) return reply.code(409).send({ error: "stale_lease" });
          if ("phase" in result)
            app.log.info({
              event: "namespace_result",
              binding: id,
              phase: result.phase,
              requestId: req.id,
            });
          return result;
        } catch {
          app.log.warn({ event: "namespace_failure", requestId: req.id });
          return reply
            .code(503)
            .send({ error: "namespace_unavailable", requestId: req.id });
        }
      },
    );
  }
}
