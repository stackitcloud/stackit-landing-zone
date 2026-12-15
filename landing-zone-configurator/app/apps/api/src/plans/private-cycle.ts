import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import {
  type AuthServices,
  authenticatedSession,
  validMutation,
} from "../auth/routes.js";
import type { Session } from "../auth/store.js";
import { withTenant } from "../storage/database.js";
import type { VaultConnection } from "../storage/vault.js";
import { type ArtifactCrypto, canonicalBase64 } from "./crypto.js";
import { bindingSchema, runs, verifiedRepository } from "./private-ske.js";

const sha = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
const hash = z.string().regex(/^[0-9a-f]{64}$/);
export const source =
  "db58ea8a06259202bba7562ca0fec117e2f1e26903640e5034d900d2ba9c32f5";
export const workflow =
  "6e60d6cb6be4538cdc30d0e1e49da928c06b3bfd943951f2b4bd446a9e5b9ec5";
export const namespaceSource =
  "8e1dff4149be86bc24d21d06dae8d3ed7cd73286c0cd08cc28ed8dfb0cc9503d";
const namespaceName = z
  .string()
  .regex(/^lza-[a-z0-9][a-z0-9-]{0,57}[a-z0-9]$/)
  .refine((n) => n !== "lza-runner-test");
const targetSchema = bindingSchema.extend({
  namespace: namespaceName.optional(),
  platform: z
    .object({
      apply: z.uuid(),
      cluster: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,62}$/),
    })
    .strict()
    .optional(),
  target: z.uuid(),
  organization: z.uuid(),
  area: z.uuid(),
  pool: z
    .object({
      network_area_id: z.uuid(),
      project_id: z.uuid(),
      region: z.string().min(1),
      hosts: z.record(
        z.string().regex(/^[a-z0-9-]+$/),
        z.ipv4().regex(/^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)/),
      ),
    })
    .strict(),
  package: hash,
  ca: hash,
});
type Target = z.infer<typeof targetSchema>;
export function privateClaimSchema(
  t: Pick<Target, "namespace" | "ca" | "package">,
) {
  return z.strictObject({
    source: z.literal(t.namespace ? namespaceSource : source),
    ...(t.namespace ? { namespace: z.literal(t.namespace) } : {}),
    ca: z.literal(t.ca),
    package: z.literal(t.package),
  });
}
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("plan") }).strict(),
  z.object({ action: z.literal("destroy") }).strict(),
  z.object({ action: z.literal("cancel"), request: z.uuid() }).strict(),
  z
    .object({
      action: z.literal("apply"),
      request: z.uuid(),
      digest: hash,
      namespace: namespaceName.optional(),
    })
    .strict(),
]);
const change = z.enum(["create", "update", "delete", "no-op"]);
type Entry = {
  binding: string;
  state?: string;
  plan?: string;
  deadline?: number;
  status: "idle" | "queued" | "running" | "review" | "done";
  request?: string;
  actor?: string;
  session?: string;
  operation?: "plan" | "destroy" | "apply";
  digest?: string;
  change?: z.infer<typeof change>;
  approved?: string;
  runId?: number;
  lastCompleted?: number;
};
class Rejected extends Error {}
function requireCheck(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Rejected(reason);
}
function visible(row: Entry) {
  const {
    status,
    request,
    operation,
    digest,
    change,
    deadline,
    approved,
    runId,
    lastCompleted,
  } = row;
  return {
    status,
    request,
    operation,
    digest,
    change,
    deadline,
    approved,
    runId,
    lastCompleted,
  };
}
export function privateCycles(
  raw: unknown,
  pool: pg.Pool,
  crypto: ArtifactCrypto,
  secret: (target: string, type: "git" | "claim") => Promise<string>,
  transport: typeof fetch = fetch,
) {
  const targets = z.array(targetSchema).min(1).parse(raw);
  for (const t of targets) {
    const hosts = Object.values(t.pool.hosts);
    if (
      t.area !== t.pool.network_area_id ||
      !hosts.length ||
      hosts.length > 16 ||
      new Set(hosts).size !== hosts.length
    )
      throw Error("Invalid private pool");
  }
  async function inspectPool(t: Target) {
    const api = await verifiedRepository(
      t,
      () => secret(t.target, "git"),
      "cycle.yml",
      workflow,
      transport,
    );
    const registered = z
      .array(
        z.object({
          repo_id: z.number(),
          name: z.string(),
          labels: z.array(z.string()),
          status: z.string(),
        }),
      )
      .parse(await api("/actions/runners"));
    const eligible = registered.filter((r) =>
      r.labels.includes("lza-private-cycle"),
    );
    requireCheck(
      eligible.every(
        (r) =>
          r.repo_id === t.repositoryId && Object.hasOwn(t.pool.hosts, r.name),
      ) && new Set(eligible.map((r) => r.name)).size === eligible.length,
      "pool_unavailable",
    );
    const machines = Object.keys(t.pool.hosts)
      .sort()
      .map((name) => {
        const runner = eligible.find((r) => r.name === name);
        const status = !runner
          ? "unregistered"
          : runner.status === "idle"
            ? "idle"
            : ["running", "busy"].includes(runner.status)
              ? "busy"
              : runner.status === "active"
                ? "active"
                : "offline";
        return { name, status };
      });
    const online = machines.filter((m) =>
      ["idle", "active", "busy"].includes(m.status),
    ).length;
    return { api, online, total: machines.length, machines };
  }
  async function repository(t: Target) {
    const { api, online } = await inspectPool(t);
    requireCheck(online > 0, "pool_unavailable");
    return api;
  }
  async function activeRun(t: Target, request: string) {
    const api = await repository(t);
    const matches = runs
      .parse(await api("/actions/runs"))
      .workflow_runs.filter(
        (r) =>
          r.repository.id === t.repositoryId &&
          r.commit_sha === t.commit &&
          r.workflow_id === "cycle.yml" &&
          r.trigger_event === "workflow_dispatch" &&
          JSON.parse(r.event_payload)?.inputs?.request === request,
      );
    const run = matches[0];
    requireCheck(
      matches.length === 1 && run?.status === "running",
      "unconfirmed_run",
    );
    z.tuple([
      z.object({
        name: z.literal("execute"),
        run_id: z.literal(run.id),
        status: z.literal("running"),
        runs_on: z.tuple([z.literal("lza-private-cycle")]),
      }),
    ]).parse(await api(`/actions/runs/${run.id}/jobs`));
    return run.id;
  }
  for (const key of ["target", "ca", "hostRepo"] as const) {
    const values = targets.map((t) =>
      key === "hostRepo" ? `${t.host}/${t.repository.toLowerCase()}` : t[key],
    );
    if (new Set(values).size !== values.length)
      throw Error("Duplicate private target");
  }
  const find = (id: string) => {
    const t = targets.find((t) => t.target === id);
    requireCheck(t, "unbound");
    return t;
  };
  async function update<T>(
    t: Target,
    fn: (
      row: Entry,
      authorize: (
        session: string,
        user: string,
        admission?: boolean,
      ) => Promise<void>,
    ) => Promise<T>,
  ) {
    const binding = sha(
      JSON.stringify({ ...t, pool: { ...t.pool, hosts: undefined } }),
    );
    return withTenant(
      pool,
      { tenantId: t.workspace, userId: "00000000-0000-0000-0000-000000000000" },
      async (db) => {
        const args = [t.workspace, t.target];
        const seal = (row: Entry) =>
          crypto.encrypt(
            Buffer.from(JSON.stringify(row)),
            ...([t.workspace, t.target, "cycle-v1"] as const),
          );
        await db.query(
          "INSERT INTO lzc.private_cycles (tenant_id,target,payload) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
          [...args, seal({ binding, status: "idle" })],
        );
        const result = await db.query(
          "SELECT payload FROM lzc.private_cycles WHERE tenant_id=$1 AND target=$2 FOR UPDATE",
          args,
        );
        const row: Entry = JSON.parse(
          crypto
            .decrypt(result.rows[0].payload, t.workspace, t.target, "cycle-v1")
            .toString(),
        );
        requireCheck(row.binding === binding, "binding_changed");
        const before = JSON.stringify(row);
        const value = await fn(row, async (session, user, admission = true) => {
          const allowed = await db.query(
            "SELECT lzc_auth.private_cycle_allowed($1,$2,$3) AS ok",
            [session, user, t.organization],
          );
          requireCheck(allowed.rows[0]?.ok, "forbidden");
          if (admission && t.platform) {
            const result = await db.query(
              "SELECT lzc_auth.private_cycle_admit($1) AS ok",
              [t.platform.apply],
            );
            requireCheck(result.rows[0]?.ok, "platform_unavailable");
          }
        });
        if (JSON.stringify(row) !== before) {
          const pending =
            row.status === "queued" ||
            row.status === "running" ||
            (row.state !== undefined &&
              JSON.parse(Buffer.from(row.state, "base64").toString()).resources
                .length > 0);
          await db.query(
            "UPDATE lzc.private_cycles SET payload=$3, platform_apply=$4, cleanup_required=$5 WHERE tenant_id=$1 AND target=$2",
            [...args, seal(row), t.platform?.apply ?? null, pending],
          );
        }
        return value;
      },
    );
  }
  return {
    async forApplies(session: Session, ids: string[]) {
      if (
        session.tenantKind !== "organisation" ||
        !session.productRoles?.includes("platform-engineer")
      )
        return [];
      const candidates = targets.flatMap((t) =>
        t.workspace === session.tenantId &&
        t.platform &&
        ids.includes(t.platform.apply)
          ? [
              {
                apply: t.platform.apply,
                cluster: t.platform.cluster,
                namespace: t.namespace,
                target: t.target,
                organization: t.organization,
              },
            ]
          : [],
      );
      if (!candidates.length) return [];
      return withTenant(pool, session, async (db) => {
        const result = await db.query(
          `SELECT b.target FROM jsonb_to_recordset($1::jsonb) AS b(target uuid,apply uuid,organization uuid)
          WHERE lzc_auth.private_cycle_allowed($2,$3,b.organization) AND lzc_auth.private_cycle_current(b.apply)`,
          [JSON.stringify(candidates), session.id, session.userId],
        );
        const allowed = new Set(result.rows.map((r) => r.target));
        return candidates
          .filter((c) => allowed.has(c.target))
          .map(({ apply, cluster, target, namespace }) => ({
            apply,
            cluster,
            target,
            ...(namespace ? { namespace } : {}),
          }));
      });
    },
    async user(id: string, session: Session, body?: unknown) {
      const t = find(id);
      requireCheck(
        session.tenantId === t.workspace &&
          session.tenantKind === "organisation" &&
          session.productRoles?.includes("platform-engineer"),
        "forbidden",
      );
      const input = body === undefined ? undefined : action.parse(body);
      const view = await update(t, async (row, authorize) => {
        await authorize(
          session.id,
          session.userId,
          !!input && input.action !== "cancel",
        );
        if (!input) return visible(row);
        if (input.action === "cancel") {
          requireCheck(
            (row.status === "queued" ||
              row.status === "review" ||
              (row.status === "running" && row.operation !== "apply")) &&
              row.request === input.request,
            "not_cancellable",
          );
          row.status = "idle";
          delete row.plan;
          delete row.digest;
          delete row.change;
          delete row.deadline;
          return visible(row);
        }
        requireCheck(
          row.status !== "running" && row.status !== "queued",
          "locked",
        );
        if (input.action === "apply") {
          requireCheck(
            row.status === "review" &&
              row.request === input.request &&
              row.plan &&
              row.digest === input.digest &&
              input.namespace === t.namespace &&
              row.change !== "no-op" &&
              (row.deadline ?? 0) > Date.now(),
            "approval_invalid",
          );
          row.approved = input.request;
        } else {
          delete row.approved;
          delete row.plan;
          delete row.digest;
          delete row.change;
        }
        delete row.runId;
        row.operation = input.action;
        row.status = "queued";
        row.request = randomUUID();
        row.actor = session.userId;
        row.session = session.id;
        row.deadline = Date.now() + 300000;
        return visible(row);
      });
      if (view.status === "queued" && input && input.action !== "cancel") {
        let submitted = false;
        try {
          const api = await repository(t);
          submitted = true;
          await api("/actions/workflows/cycle.yml/dispatches", {
            ref: t.commit,
            inputs: { request: view.request },
          });
        } catch (e) {
          if (!submitted) {
            await update(t, async (row) => {
              if (row.request !== view.request || row.status !== "queued")
                return;
              row.status = "idle";
              delete row.plan;
              delete row.digest;
              delete row.deadline;
              delete row.change;
              delete row.approved;
            });
            throw new Rejected(
              e instanceof Rejected ? e.message : "repository_unavailable",
            );
          }
          throw new Rejected("dispatch_unconfirmed");
        }
      }
      if (!input && view.status !== "queued" && view.status !== "running") {
        try {
          const { online, total, machines } = await inspectPool(t);
          return {
            ...view,
            pool: {
              region: t.pool.region,
              online,
              total,
              machines,
              area: t.area,
              package: t.package,
            },
          };
        } catch {
          return {
            ...view,
            pool: {
              region: t.pool.region,
              online: null,
              total: Object.keys(t.pool.hosts).length,
            },
          };
        }
      }
      return view;
    },
    async runner(
      id: string,
      req: string,
      phase: "claim" | "result",
      auth: string,
      body: unknown,
    ) {
      const t = find(id);
      const expected = (await secret(id, "claim")).trim();
      requireCheck(
        expected.length >= 32 &&
          timingSafeEqual(
            Buffer.from(sha(auth)),
            Buffer.from(sha(`Bearer ${expected}`)),
          ),
        "forbidden",
      );
      const runId = phase === "claim" ? await activeRun(t, req) : undefined;
      return update(t, async (row, authorize) => {
        requireCheck(
          row.request === req && row.actor && row.session,
          "unknown_request",
        );
        if (phase === "claim") {
          requireCheck(
            row.status === "queued" && (row.deadline ?? 0) > Date.now(),
            "not_claimable",
          );
          await authorize(row.session, row.actor);
          privateClaimSchema(t).parse(body);
          requireCheck(runId, "unconfirmed_run");
          row.runId = runId;
          row.status = "running";
          return {
            action: row.operation,
            state: row.state,
            plan: row.plan,
            digest: row.digest,
          };
        }
        requireCheck(row.status === "running", "not_running");
        if (row.operation === "apply") {
          const state = canonicalBase64(
            z.object({ state: z.string() }).strict().parse(body).state,
            1000000,
          );
          const parsed = JSON.parse(state.toString());
          requireCheck(
            parsed.version === 4 &&
              z.guid().safeParse(parsed.lineage).success &&
              Number.isSafeInteger(parsed.serial) &&
              Array.isArray(parsed.resources) &&
              parsed.resources.length === (row.change === "delete" ? 0 : 1) &&
              parsed.resources.every(
                (r: {
                  type: string;
                  name: string;
                  instances: { attributes: { id: string } }[];
                }) =>
                  r.type ===
                    (t.namespace
                      ? "kubernetes_namespace_v1"
                      : "kubernetes_config_map_v1") &&
                  r.name === (t.namespace ? "landing_zone" : "qualification") &&
                  r.instances.length === 1 &&
                  r.instances[0]?.attributes.id ===
                    (t.namespace ?? "lza-runner-test/lza-check"),
              ),
            "invalid_state",
          );
          if (row.state) {
            const prior = JSON.parse(
              Buffer.from(row.state, "base64").toString(),
            );
            requireCheck(
              parsed.lineage === prior.lineage && parsed.serial > prior.serial,
              "stale_state",
            );
          }
          row.state = state.toString("base64");
          delete row.plan;
          delete row.deadline;
          row.lastCompleted = Date.now();
          row.status = "done";
        } else {
          const report = z
            .object({ plan: z.string(), change })
            .strict()
            .parse(body);
          requireCheck(
            row.operation === "destroy"
              ? ["delete", "no-op"].includes(report.change)
              : report.change !== "delete",
            "wrong_scope",
          );
          const plan = canonicalBase64(report.plan, 1000000);
          row.plan = plan.toString("base64");
          row.digest = sha(plan);
          row.change = report.change;
          row.status = "review";
          row.deadline = Date.now() + 900000;
        }
        return { ok: true };
      });
    },
  };
}
// Cloud Foundry injects identifiers only. Each secret is a complete, operator-
// controlled binding so changing an environment variable cannot redirect a PAT.
export async function hostedCycles(
  rawIds: string,
  vault: VaultConnection,
  pool: pg.Pool,
  crypto: ArtifactCrypto,
) {
  try {
    const ids = z.array(z.uuid()).min(1).max(64).parse(JSON.parse(rawIds));
    if (new Set(ids).size !== ids.length) throw Error();
    const secrets = new Map<string, { claim: string; git: string }>();
    const targets = await vault.authorized(async (headers) => {
      const result: Target[] = [];
      for (const id of ids) {
        const response = await vault.call(
          `${vault.config.instance}/data/configurator/private-runners/${id}`,
          { headers },
        );
        if (!response.ok) throw Error();
        const {
          data: { data: record },
        } = z
          .object({
            data: z.object({
              data: z.strictObject({
                binding: targetSchema,
                claim: z.string().regex(/^[0-9a-f]{64}$/),
                git: z.string().regex(/^\S{1,512}$/),
              }),
            }),
          })
          .parse(await response.json());
        if (record.binding.target !== id || !record.binding.platform)
          throw Error();
        result.push(record.binding);
        secrets.set(id, { claim: record.claim, git: record.git });
      }
      return result;
    });
    if (new Set([...secrets.values()].map((s) => s.claim)).size !== ids.length)
      throw Error();
    return privateCycles(targets, pool, crypto, async (id, kind) => {
      const value = secrets.get(id)?.[kind];
      if (!value) throw Error("Missing runner binding");
      return value;
    });
  } catch {
    // Do not surface Vault responses, validation values or authentication data.
    throw Error("Private runner binding unavailable");
  }
}

export function configuredCycles(
  pool: pg.Pool | undefined,
  crypto: ArtifactCrypto | undefined,
) {
  const raw = process.env.LZC_PRIVATE_CYCLE_TARGETS;
  if (!raw) return;
  if (!pool || !crypto) throw Error("Private cycle storage unavailable");
  return privateCycles(JSON.parse(raw), pool, crypto, (id, kind) =>
    readFile(`/run/secrets/lzc-cycle-${id}-${kind}`, "utf8"),
  );
}
export function registerCycles(
  app: FastifyInstance,
  auth: AuthServices,
  service: ReturnType<typeof privateCycles>,
) {
  app.register(async (routes) => {
    routes.setErrorHandler((e, req, reply) => {
      const reason =
        e instanceof Rejected
          ? e.message
          : e instanceof z.ZodError
            ? "invalid"
            : "unavailable";
      const status =
        reason === "forbidden"
          ? 403
          : reason === "invalid"
            ? 400
            : reason === "unavailable" || reason === "dispatch_unconfirmed"
              ? 503
              : 409;
      app.log.warn({
        event: "private_cycle_failed",
        reason,
        requestId: req.id,
      });
      return reply
        .code(status)
        .send({ error: "private_cycle_failed", reason, requestId: req.id });
    });
    routes.route({
      method: ["GET", "POST"],
      url: "/api/v1/plans/private-cycle/:target",
      handler: async (req, reply) => {
        const s = await authenticatedSession(req, auth);
        if (!s)
          return reply.code(401).send({ error: "authentication_required" });
        const { target } = z.object({ target: z.uuid() }).parse(req.params);
        if (req.method === "POST")
          requireCheck(
            validMutation(req, s, auth.origin) && req.body !== undefined,
            "forbidden",
          );
        reply.header("Cache-Control", "no-store");
        const view = await service.user(
          target,
          s,
          req.method === "POST" ? req.body : undefined,
        );
        if (req.method === "POST")
          app.log.info({
            event: "private_cycle",
            tenantId: s.tenantId,
            userId: s.userId,
            target,
            status: view.status,
            request: view.request,
            operation: view.operation,
            approved: view.approved,
            digest: view.digest,
          });
        return view;
      },
    });
    for (const prefix of [
      "/internal/private-cycle",
      "/api/internal/private-cycle",
    ])
      routes.post(
        prefix + "/:target/:request/:phase",
        { bodyLimit: 1600000 },
        async (req, reply) => {
          reply.header("Cache-Control", "no-store");
          const { target, request, phase } = z
            .object({
              target: z.uuid(),
              request: z.uuid(),
              phase: z.enum(["claim", "result"]),
            })
            .parse(req.params);
          return service.runner(
            target,
            request,
            phase,
            req.headers.authorization ?? "",
            req.body,
          );
        },
      );
  });
}
