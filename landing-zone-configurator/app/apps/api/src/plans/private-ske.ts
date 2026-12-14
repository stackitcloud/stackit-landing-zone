import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  type AuthServices,
  authenticatedSession,
  validMutation,
} from "../auth/routes.js";

export const bindingSchema = z
  .object({
    workspace: z.uuid(),
    host: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}\.git\.onstackit\.cloud$/),
    repository: z
      .string()
      .regex(/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*\/[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/),
    repositoryId: z.number().int().positive(),
    commit: z.string().regex(/^[0-9a-f]{40}$/),
  })
  .strict();
const workflow = "qualification.yml";
const digest =
  "439a700e1242f773ca4738e155717886ad1eee337cb6f102762ad797944a1937";
const job = z.object({
  name: z.literal("read"),
  status: z.literal("success"),
  runs_on: z.tuple([z.literal("lza-private-ske")]),
  run_id: z.number(),
});
export const runs = z.object({
  workflow_runs: z.array(
    z.object({
      id: z.number().int().positive(),
      repository: z.object({ id: z.number() }),
      workflow_id: z.string(),
      commit_sha: z.string(),
      trigger_event: z.string(),
      status: z.string(),
      event_payload: z.string(),
    }),
  ),
});

export function privateSkeCheck(
  raw: unknown,
  credential: () => Promise<string>,
  request: typeof fetch = fetch,
) {
  const b = bindingSchema.parse(raw);

  let active = false;
  return {
    workspace: b.workspace,
    async execute() {
      if (active) throw Error("busy");
      active = true;
      try {
        const api = await verifiedRepository(
          b,
          credential,
          workflow,
          digest,
          request,
        );
        const correlation = randomUUID();
        await api(`/actions/workflows/${workflow}/dispatches`, {
          ref: b.commit,
          inputs: { request: correlation },
        });
        const deadline = Date.now() + 45000;
        do {
          const list = runs.parse(await api("/actions/runs"));
          const matches = list.workflow_runs.filter(
            (r) =>
              r.repository.id === b.repositoryId &&
              r.workflow_id === workflow &&
              r.commit_sha === b.commit &&
              r.trigger_event === "workflow_dispatch" &&
              JSON.parse(r.event_payload)?.inputs?.request === correlation,
          );
          if (matches.length > 1) throw Error("duplicate");
          const run = matches[0];
          if (run?.status === "success") {
            const [result] = z
              .tuple([job])
              .parse(await api(`/actions/runs/${run.id}/jobs`));
            if (result.run_id !== run.id) throw Error("job");
            return {
              status: "success",
              commit: b.commit,
              runId: run.id,
              request: correlation,
            };
          }
          if (
            run &&
            !["waiting", "running", "blocked", "pending", "queued"].includes(
              run.status,
            )
          )
            throw Error("job");
          await delay(1500);
        } while (Date.now() < deadline);
        throw Error("timeout");
      } finally {
        active = false;
      }
    },
  };
}

export function configuredSkeCheck() {
  const config = process.env.LZC_PRIVATE_SKE_CHECK;
  if (!config) return;
  return privateSkeCheck(JSON.parse(config), () =>
    readFile("/run/secrets/lzc-private-ske-git", "utf8"),
  );
}
export function registerSkeCheck(
  app: FastifyInstance,
  auth: AuthServices,
  check: ReturnType<typeof privateSkeCheck>,
) {
  app.post("/api/v1/plans/private-ske-check", async (req, reply) => {
    const s = await authenticatedSession(req, auth);
    if (!s) return reply.code(401).send({ error: "authentication_required" });
    if (
      s.tenantKind !== "organisation" ||
      s.tenantId !== check.workspace ||
      !s.productRoles?.includes("platform-engineer") ||
      !validMutation(req, s, auth.origin)
    )
      return reply.code(403).send({ error: "private_check_forbidden" });
    if (req.body !== undefined || Object.keys(req.query as object).length)
      return reply.code(400).send({ error: "unexpected_input" });
    try {
      const result = await check.execute();
      app.log.info({
        event: "private_ske_checked",
        requestId: req.id,
        runId: result.runId,
        userId: s.userId,
        tenantId: s.tenantId,
      });
      return result;
    } catch (error) {
      const reason =
        error instanceof Error &&
        [
          "busy",
          "git",
          "repository",
          "workflow",
          "duplicate",
          "job",
          "timeout",
        ].includes(error.message)
          ? error.message
          : "unavailable";
      app.log.warn({
        event: "private_ske_check_failed",
        reason,
        requestId: req.id,
        userId: s.userId,
        tenantId: s.tenantId,
      });
      return reply
        .code(reason === "busy" ? 409 : 503)
        .send({ error: "private_ske_check_failed", reason, requestId: req.id });
    }
  });
}

export async function verifiedRepository(
  b: z.infer<typeof bindingSchema>,
  credential: () => Promise<string>,
  workflow: string,
  digest: string,
  request: typeof fetch = fetch,
) {
  const base = `https://${b.host}/api/v1/repos/${b.repository}`;
  const token = (await credential()).trim();
  if (!token || /\s/.test(token)) throw Error("credential");
  const api = async (path: string, body?: object) => {
    const response = await request(base + path, {
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      headers: {
        Authorization: `token ${token}`,
        "Content-Type": "application/json",
      },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw Error("git");
    if (body) return;
    return response.json();
  };
  const repo = await api("");
  if (
    repo.id !== b.repositoryId ||
    repo.private !== true ||
    repo.full_name !== b.repository ||
    repo.has_actions !== true
  )
    throw Error("repository");
  const source = await api(
    `/contents/.forgejo/workflows/${workflow}?ref=${b.commit}`,
  );
  if (
    source.type !== "file" ||
    source.encoding !== "base64" ||
    createHash("sha256")
      .update(Buffer.from(source.content, "base64"))
      .digest("hex") !== digest
  )
    throw Error("workflow");

  return api;
}
