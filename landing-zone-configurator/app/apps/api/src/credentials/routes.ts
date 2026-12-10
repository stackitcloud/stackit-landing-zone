import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  type AuthServices,
  authenticatedSession,
  validMutation,
} from "../auth/routes.js";
import { parseServiceAccountKey } from "./key.js";
import { CredentialError, type CredentialProfiles } from "./profiles.js";
import {
  KeyInventoryError,
  type WorkloadFederation,
} from "./workload-federation.js";

const customerVaultToken = z
  .string()
  .min(1)
  .max(4096)
  .regex(/^[!-~]+$/);
const customerVaultUserpass = z.strictObject({
  username: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  password: z.string().min(1).max(4096),
});
const destination = z.strictObject({ instance: z.uuid() });
const setup = destination.extend({ applyId: z.uuid() });
const transferBody = z.union([
  destination.extend({ token: customerVaultToken }),
  destination.extend({ userpass: customerVaultUserpass }),
]);
const setupBody = z.union([
  setup.extend({ token: customerVaultToken }),
  setup.extend({ userpass: customerVaultUserpass }),
]);

export function registerCredentials(
  app: FastifyInstance,
  auth: AuthServices,
  profiles: CredentialProfiles,
  federation?: Pick<WorkloadFederation, "registration" | "verifyTrust">,
) {
  app.register(async (routes) => {
    routes.addHook("preHandler", async (request, reply) => {
      const session = await authenticatedSession(request, auth);
      if (!session)
        return reply.code(401).send({ error: "authentication_required" });
      if (
        request.method !== "GET" &&
        !validMutation(request, session, auth.origin)
      )
        return reply
          .code(403)
          .send({ error: "invalid_request_origin_or_csrf" });
    });
    routes.setErrorHandler((error, _request, reply) => {
      if (
        error instanceof CredentialError ||
        error instanceof KeyInventoryError
      )
        return reply.code(error.status).send({ error: error.code });
      if (error instanceof z.ZodError)
        return reply.code(400).send({ error: "invalid_credential_request" });
      // Neither request bodies, key parser errors nor secret-store responses are logged.
      app.log.warn(
        { event: "credential_operation_failed" },
        "Credential operation failed",
      );
      return reply.code(503).send({ error: "credential_operation_failed" });
    });
    routes.get("/api/v1/credentials", async (request, reply) => {
      const session = await authenticatedSession(request, auth);
      if (!session)
        return reply.code(401).send({ error: "authentication_required" });
      const visible = await profiles.list(session);
      return {
        ...(federation && profiles.createFederated
          ? { registrationMode: "federation" }
          : {}),
        profiles: federation
          ? visible.map((profile) => ({
              ...profile,
              federation: federation.registration(session.tenantId, profile.id),
            }))
          : visible,
      };
    });
    if (federation) {
      await routes.register(rateLimit, {
        global: false,
        hook: "preHandler",
        keyGenerator: async (request) =>
          (await authenticatedSession(request, auth))?.userId ?? request.ip,
        errorResponseBuilder: () =>
          new CredentialError(429, "federation_check_rate_limited"),
      });
      routes.post(
        "/api/v1/credentials/:id/firewall-transfer",
        {
          bodyLimit: 8192,
          config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
        },
        async (request, reply) => {
          const session = await authenticatedSession(request, auth);
          if (!session)
            return reply.code(401).send({ error: "authentication_required" });
          const { id } = z.object({ id: z.uuid() }).parse(request.params);
          const body = transferBody.parse(request.body);
          const access = "token" in body ? body.token : body.userpass;
          if (!profiles.transferFirewall)
            throw new CredentialError(503, "federation_unavailable");
          await profiles.transferFirewall(session, id, body.instance, access);
          return reply.code(204).send();
        },
      );
      routes.post(
        "/api/v1/credentials/:id/firewall-setup",
        {
          bodyLimit: 8192,
          config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
        },
        async (request, reply) => {
          const session = await authenticatedSession(request, auth);
          if (!session)
            return reply.code(401).send({ error: "authentication_required" });
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          const body = setupBody.parse(request.body);
          const access = "token" in body ? body.token : body.userpass;
          if (!profiles.setupFirewall)
            throw new CredentialError(503, "federation_unavailable");
          await profiles.setupFirewall(
            session,
            id,
            body.instance,
            access,
            body.applyId,
          );
          return reply.code(204).send();
        },
      );
      routes.post(
        "/api/v1/credentials/:id/migrate",
        { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
        async (request, reply) => {
          const session = await authenticatedSession(request, auth);
          if (!session)
            return reply.code(401).send({ error: "authentication_required" });
          if (!profiles.migrateFederated)
            throw new CredentialError(503, "federation_unavailable");
          const { id } = z.object({ id: z.uuid() }).parse(request.params);
          const { projectId } = z
            .strictObject({
              projectId: z.uuid().optional(),
              confirmPurge: z.literal(true),
            })
            .parse(request.body);
          await profiles.migrateFederated(session, id, projectId);
          return reply.code(204).send();
        },
      );
      routes.post(
        "/api/v1/credentials/:id/check-revocation",
        { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
        async (request, reply) => {
          const session = await authenticatedSession(request, auth);
          if (!session)
            return reply.code(401).send({ error: "authentication_required" });
          if (!profiles.checkRevocation)
            throw new CredentialError(503, "federation_unavailable");
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          const { projectId } = z
            .strictObject({ projectId: z.uuid() })
            .parse(request.body);
          await profiles.checkRevocation(session, id, projectId);
          return reply.code(204).send();
        },
      );
      routes.route({
        config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
        method: "POST",
        url: "/api/v1/credentials/:id/federation",
        handler: async (request, reply) => {
          const session = await authenticatedSession(request, auth);
          if (!session)
            return reply.code(401).send({ error: "authentication_required" });
          if (request.body !== undefined)
            z.strictObject({}).parse(request.body);
          const { id } = z.object({ id: z.uuid() }).parse(request.params);
          const profile = (await profiles.list(session)).find(
            (profile) => profile.id === id,
          );
          if (!profile) throw new CredentialError(404, "credential_not_found");
          const verified = await federation.verifyTrust(
            session.tenantId,
            profile,
          );
          return reply.code(verified ? 200 : 409).send({ verified });
        },
      });
    }
    routes.post(
      "/api/v1/credentials",
      { bodyLimit: 32768 },
      async (request, reply) => {
        const session = await authenticatedSession(request, auth);
        if (!session)
          return reply.code(401).send({ error: "authentication_required" });
        if (federation) {
          if (!profiles.createFederated)
            throw new CredentialError(503, "federation_unavailable");
          const input = z
            .strictObject({
              name: z.string().trim().min(1).max(64),
              serviceAccount: z
                .email()
                .max(254)
                .regex(/@sa\.stackit\.cloud$/),
            })
            .parse(request.body);
          const profileId = await profiles.createFederated(
            session,
            input.name,
            input.serviceAccount,
          );
          return reply.code(201).send({
            profileId,
            federation: federation.registration(session.tenantId, profileId),
          });
        }
        const input = z
          .object({
            name: z.string().trim().min(1).max(64),
            serviceAccountKey: z.unknown(),
            firewallAdministration: firewallAdministrationSchema.optional(),
          })
          .strict()
          .parse(request.body);
        let key: ReturnType<typeof parseServiceAccountKey>;
        try {
          key = parseServiceAccountKey(input.serviceAccountKey);
        } catch {
          return reply.code(400).send({ error: "invalid_service_account_key" });
        }
        const profileId = input.firewallAdministration
          ? await profiles.create(
              session,
              input.name,
              key,
              input.firewallAdministration,
            )
          : await profiles.create(session, input.name, key);
        return reply.code(201).send({
          stored: true,
          ...(typeof profileId === "string" ? { profileId } : {}),
        });
      },
    );
    routes.post("/api/v1/credentials/:id/check", async (request, reply) => {
      const session = await authenticatedSession(request, auth);
      if (!session)
        return reply.code(401).send({ error: "authentication_required" });
      const { id } = z.object({ id: z.uuid() }).strict().parse(request.params);
      const { organizationId } = z
        .object({ organizationId: z.uuid() })
        .strict()
        .parse(request.body);
      return { check: await profiles.check(session, id, organizationId) };
    });
    routes.delete("/api/v1/credentials/:id", async (request, reply) => {
      const session = await authenticatedSession(request, auth);
      if (!session)
        return reply.code(401).send({ error: "authentication_required" });
      const { id } = z.object({ id: z.uuid() }).strict().parse(request.params);
      await profiles.remove(session, id);
      return reply.code(204).send();
    });
  });
}

import { firewallAdministrationSchema } from "@lzc/contracts";
