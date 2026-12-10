import rateLimit from "@fastify/rate-limit";
import { RetirementCloudError } from "@lzc/contracts/recovery";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  type AuthServices,
  authenticatedSession,
  cookie,
  validMutation,
} from "../auth/routes.js";
import type { Session } from "../auth/store.js";
import { CredentialError } from "../credentials/profiles.js";
import { sendPlanOutput } from "../plans/output-stream.js";
import type { RetirementAutomation } from "./automation.js";
import type { RetirementExecution } from "./execution.js";
import type { RetirementPreparation } from "./preparation.js";
import type { Retirements } from "./service.js";

export type RetirementExecutionRoutes = Pick<
  RetirementExecution,
  | "review"
  | "plan"
  | "apply"
  | "preview"
  | "inspect"
  | "recoveryReview"
  | "adoptRecovery"
  | "workloadIdentity"
  | "input"
  | "stage"
  | "output"
  | "jobOutput"
  | "jobOutputStream"
  | "artifact"
  | "state"
  | "result"
  | "recovery"
> &
  Partial<
    Pick<
      RetirementExecution,
      "firewallReview" | "provideFirewallInput" | "runnerFirewallInput"
    >
  >;
export function registerRetirements(
  app: FastifyInstance,
  auth: AuthServices,
  retirements:
    | Pick<Retirements, "list" | "start" | "change" | "candidates">
    | undefined,
  execution?: RetirementExecutionRoutes,
  preparation?: Pick<RetirementPreparation, "prepare" | "homeProject">,
  automation?: Pick<RetirementAutomation, "review" | "approve" | "revoke"> &
    Partial<Pick<RetirementAutomation, "retryCompletion">>,
) {
  const sessions = new WeakMap<FastifyRequest, Session>();
  const outputStreams = new Map<string, number>();
  app.register(async (routes) => {
    await routes.register(rateLimit, {
      global: false,
      hook: "preHandler",
      errorResponseBuilder: () =>
        new CredentialError(429, "firewall_access_rate_limited"),
      keyGenerator: (request) => sessions.get(request)?.userId ?? request.ip,
    });
    routes.setErrorHandler((error, _request, reply) => {
      if ((error as { statusCode?: number }).statusCode === 413)
        return reply.code(413).send({ error: "request_too_large" });
      if (error instanceof CredentialError)
        return reply.code(error.status).send({ error: error.code });
      if (error instanceof RetirementCloudError)
        return reply
          .code(error.code === "retirement_cloud_unavailable" ? 503 : 409)
          .send({ error: error.code });
      if (error instanceof z.ZodError)
        return reply.code(400).send({ error: "invalid_retirement_request" });
      const e = error as { code?: string; message?: string };
      if (e.code === "42501")
        return reply.code(403).send({ error: "retirement_access_denied" });
      if (e.code === "40001" || e.code === "55000")
        return reply.code(409).send({
          error: /^retirement_[a-z_]+$/.test(e.message ?? "")
            ? e.message
            : "retirement_changed",
        });
      app.log.warn(
        { event: "retirement_request_failed" },
        "Retirement request failed",
      );
      return reply.code(503).send({ error: "retirement_unavailable" });
    });
    routes.addHook("preHandler", async (request, reply) => {
      const session = await authenticatedSession(request, auth);
      if (!session)
        return reply.code(401).send({ error: "authentication_required" });
      if (
        request.headers["x-lzc-tenant"] !== session.tenantId ||
        (request.method !== "GET" &&
          !validMutation(request, session, auth.origin))
      )
        return reply
          .code(403)
          .send({ error: "invalid_request_origin_or_csrf" });
      sessions.set(request, session);
    });
    if (execution) {
      const params = (request: FastifyRequest) =>
        z
          .object({ id: z.uuid(), jobId: z.uuid().optional() })
          .parse(request.params);
      if (execution.firewallReview && execution.provideFirewallInput)
        for (const certificates of [false, true]) {
          const path = `/api/v1/retirements/:id/jobs/:jobId/${certificates ? "firewall-certificates" : "firewall-access"}`;
          routes.get(
            path,
            { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
            async (request, reply) => {
              const { id, jobId } = params(request);
              reply.header("Cache-Control", "private, no-store");
              return execution.firewallReview!(
                sessions.get(request)!,
                id,
                jobId!,
                certificates,
              );
            },
          );
          routes.post(
            path,
            {
              bodyLimit: 850000,
              config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
            },
            async (request, reply) => {
              const { id, jobId } = params(request);
              await execution.provideFirewallInput!(
                sessions.get(request)!,
                id,
                jobId!,
                request.body,
                certificates,
              );
              return reply.code(204).send();
            },
          );
        }
      routes.get("/api/v1/retirements/:id/execution", async (request) =>
        execution.review(sessions.get(request)!, params(request).id),
      );
      routes.get(
        "/api/v1/retirements/:id/jobs/:jobId/output",
        async (request, reply) => {
          const { id, jobId } = params(request);
          const session = sessions.get(request)!;
          if (!request.headers.accept?.includes("application/x-ndjson"))
            return execution.jobOutput(session, id, jobId!);
          const initial = await execution.jobOutputStream(session, id, jobId!);
          const owner = `${session.tenantId}:${session.userId}`;
          const count = outputStreams.get(owner) ?? 0;
          if (count >= 8)
            return reply
              .code(429)
              .header("Retry-After", "2")
              .send({ error: "retirement_output_stream_limit" });
          outputStreams.set(owner, count + 1);
          reply.raw.once("close", () => {
            const remaining = (outputStreams.get(owner) ?? 1) - 1;
            if (remaining) outputStreams.set(owner, remaining);
            else outputStreams.delete(owner);
          });
          sendPlanOutput(reply, initial, async () => {
            const token = cookie(request, "__Host-lzc-session");
            const current = token
              ? await auth.store.resolveSession(token)
              : null;
            if (
              !current ||
              current.id !== session.id ||
              current.userId !== session.userId ||
              current.tenantId !== session.tenantId
            )
              throw new CredentialError(401, "authentication_required");
            try {
              return await execution.jobOutputStream(current, id, jobId!);
            } catch (error) {
              if ((error as { code?: string }).code === "42501")
                throw new CredentialError(403, "credential_role_required");
              throw error;
            }
          });
          return reply;
        },
      );
      if (!retirements) return;
      if (automation) {
        if (automation.retryCompletion)
          routes.post(
            "/api/v1/retirements/:id/automation/retry-completion",
            async (request) => {
              z.strictObject({}).parse(request.body);
              return automation.retryCompletion!(
                sessions.get(request)!,
                params(request).id,
              );
            },
          );
        routes.get("/api/v1/retirements/:id/automation", (request) =>
          automation.review(sessions.get(request)!, params(request).id),
        );
        routes.post(
          "/api/v1/retirements/:id/automation",
          { bodyLimit: 4096 },
          (request) =>
            automation.approve(
              sessions.get(request)!,
              params(request).id,
              request.body,
            ),
        );
        routes.post(
          "/api/v1/retirements/:id/automation/revoke",
          { bodyLimit: 4096 },
          (request) =>
            automation.revoke(sessions.get(request)!, params(request).id),
        );
      }
      if (preparation)
        routes.post(
          "/api/v1/retirements/:id/credential-project",
          { bodyLimit: 4096 },
          async (request) =>
            preparation.homeProject(
              sessions.get(request)!,
              params(request).id,
              request.body,
            ),
        );
      if (preparation)
        routes.post(
          "/api/v1/retirements/:id/prepare",
          { bodyLimit: 4096 },
          async (request) =>
            preparation.prepare(
              sessions.get(request)!,
              params(request).id,
              request.body,
            ),
        );
      routes.get(
        "/api/v1/retirements/:id/jobs/:jobId/recovery",
        async (request) => {
          const { id, jobId } = params(request);
          return execution.recoveryReview(sessions.get(request)!, id, jobId!);
        },
      );
      routes.post(
        "/api/v1/retirements/:id/jobs/:jobId/recovery",
        { bodyLimit: 4096 },
        async (request) => {
          const { id, jobId } = params(request);
          return execution.adoptRecovery(
            sessions.get(request)!,
            id,
            jobId!,
            request.body,
          );
        },
      );
      routes.post(
        "/api/v1/retirements/:id/plans",
        { bodyLimit: 4096 },
        async (request, reply) =>
          reply
            .code(202)
            .send(
              await execution.plan(
                sessions.get(request)!,
                params(request).id,
                request.body,
              ),
            ),
      );
      routes.get(
        "/api/v1/retirements/:id/jobs/:jobId/preview",
        async (request) => {
          const { id, jobId } = params(request);
          return execution.preview(sessions.get(request)!, id, jobId!);
        },
      );
      routes.post(
        "/api/v1/retirements/:id/jobs/:jobId/apply",
        { bodyLimit: 4096 },
        async (request, reply) => {
          const { id, jobId } = params(request);
          return reply
            .code(202)
            .send(
              await execution.apply(
                sessions.get(request)!,
                id,
                jobId!,
                request.body,
              ),
            );
        },
      );
      routes.post(
        "/api/v1/retirements/:id/jobs/:jobId/inspect",
        { bodyLimit: 4096 },
        async (request) => {
          const { id, jobId } = params(request);
          const input = z
            .strictObject({ generation: z.number().int().positive() })
            .parse(request.body);
          return execution.inspect(
            sessions.get(request)!,
            id,
            jobId!,
            input.generation,
          );
        },
      );
    }
    if (!retirements) return;
    routes.get("/api/v1/retirements/candidates", async (request, reply) => {
      const session = sessions.get(request);
      if (!session) return reply.code(401).send();
      return retirements.candidates(session);
    });
    routes.get("/api/v1/retirements", async (request, reply) => {
      const session = sessions.get(request);
      if (!session) return reply.code(401).send();
      return retirements.list(session);
    });
    routes.post(
      "/api/v1/retirements",
      { bodyLimit: 4096 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        return retirements.start(session, request.body);
      },
    );
    routes.post(
      "/api/v1/retirements/:id",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        return retirements.change(
          session,
          z.object({ id: z.uuid() }).parse(request.params).id,
          request.body,
        );
      },
    );
  });
}

/** Browser cookies never authorize runner callbacks or HTTP-State access. */
export function registerRetirementRunner(
  app: FastifyInstance,
  execution: RetirementExecutionRoutes,
) {
  app.register(async (routes) => {
    routes.addHook("onSend", async (_request, reply, payload) => {
      reply.header("Cache-Control", "no-store");
      return payload;
    });
    routes.setErrorHandler((error, _request, reply) => {
      if (error instanceof CredentialError)
        return reply.code(error.status).send({ error: error.code });
      if (error instanceof z.ZodError)
        return reply
          .code(400)
          .send({ error: "invalid_retirement_runner_request" });
      const e = error as { code?: string };
      return reply
        .code(
          e.code === "42501"
            ? 403
            : e.code === "40001" || e.code === "55000"
              ? 409
              : 503,
        )
        .send({ error: "retirement_runner_request_failed" });
    });
    const ticket = (request: FastifyRequest, backend = false) => {
      const header = request.headers.authorization;
      if (!backend && header?.startsWith("Bearer "))
        return z
          .string()
          .regex(/^[A-Za-z0-9_-]{43}$/)
          .parse(header.slice(7));
      if (backend && header?.startsWith("Basic ")) {
        const encoded = header.slice(6),
          decoded = Buffer.from(encoded, "base64");
        if (
          decoded.toString("base64") === encoded &&
          /^runner:[A-Za-z0-9_-]{43}$/.test(decoded.toString("utf8"))
        )
          return decoded.toString("utf8").slice(7);
      }
      throw new CredentialError(401, "invalid_runner_ticket");
    };
    if (execution.runnerFirewallInput)
      for (const certificates of [false, true])
        routes.post(
          `/api/retirement-runner/${certificates ? "firewall-certificate" : "firewall-access"}`,
          { bodyLimit: 32768 },
          async (request, reply) => {
            reply.header("Cache-Control", "no-store");
            return execution.runnerFirewallInput!(
              ticket(request),
              request.body,
              certificates,
            );
          },
        );
    routes.post("/api/retirement-runner/input", async (request) =>
      execution.input(ticket(request)),
    );
    routes.post(
      "/api/retirement-runner/workload-identity",
      async (request, reply) => {
        z.strictObject({}).parse(request.body);
        reply.header("Cache-Control", "no-store");
        return execution.workloadIdentity(ticket(request));
      },
    );
    routes.post("/api/retirement-runner/stage", async (request, reply) => {
      const body = z.strictObject({ stage: z.string() }).parse(request.body);
      await execution.stage(ticket(request), body.stage);
      return reply.code(204).send();
    });
    routes.post(
      "/api/retirement-runner/output",
      { bodyLimit: 13 * 1024 * 1024 },
      async (request, reply) => {
        await execution.output(ticket(request), request.body);
        return reply.code(204).send();
      },
    );
    for (const action of ["artifact", "recovery"] as const)
      routes.post(
        `/api/retirement-runner/${action}`,
        { bodyLimit: 23 * 1024 * 1024 },
        async (request, reply) => {
          const result = await execution[action](ticket(request), request.body);
          return result ?? reply.code(204).send();
        },
      );
    routes.post(
      "/api/retirement-runner/result",
      { bodyLimit: 4 * 1024 * 1024 },
      async (request, reply) => {
        await execution.result(ticket(request), request.body);
        return reply.code(204).send();
      },
    );
    routes.get("/api/retirement-runner/state", async (request) =>
      execution.state(ticket(request, true), "read"),
    );
    routes.post(
      "/api/retirement-runner/state",
      { bodyLimit: 16 * 1024 * 1024 },
      async (request, reply) => {
        const query = z
          .object({ ID: z.string().min(1).max(128) })
          .parse(request.query);
        await execution.state(
          ticket(request, true),
          "write",
          request.body,
          query.ID,
        );
        return reply.code(200).send();
      },
    );
    for (const action of ["lock", "unlock"] as const)
      routes.post(
        `/api/retirement-runner/state/${action}`,
        async (request, reply) => {
          const body = z
            .object({ ID: z.string().min(1).max(128) })
            .parse(request.body);
          await execution.state(
            ticket(request, true),
            action,
            undefined,
            body.ID,
          );
          return reply.code(200).send();
        },
      );
  });
}
