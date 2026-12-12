import { UnsupportedTemplateRevisionError } from "@lzc/domain";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  type AuthServices,
  authenticatedSession,
  validMutation,
} from "../auth/routes.js";
import { reportOperationFailure } from "../storage/operation-failure.js";
import { ConfigurationError, type Configurations } from "./service.js";

export function registerConfigurations(
  app: FastifyInstance,
  auth: AuthServices,
  configurations: Pick<
    Configurations,
    "list" | "get" | "create" | "update" | "remove"
  > &
    Partial<Pick<Configurations, "forgetPreview" | "forget" | "importPreview">>,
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
    routes.setErrorHandler((error, request, reply) => {
      if (error instanceof UnsupportedTemplateRevisionError)
        return reply
          .code(409)
          .send({ error: "configuration_template_revision_unsupported" });
      if (error instanceof ConfigurationError)
        return reply.code(error.status).send({ error: error.code });
      if (error instanceof z.ZodError)
        return reply.code(400).send({ error: "invalid_configuration_request" });
      if ((error as { code?: string }).code === "55000") {
        const code = (error as Error).message;
        if (
          [
            "configuration_execution_active",
            "configuration_instance_exists",
            "configuration_forget_shared_state",
            "configuration_forget_scope_unsupported",
            "configuration_not_found",
          ].includes(code)
        )
          return reply.code(409).send({ error: code });
      }
      if ((error as { code?: string }).code === "40001")
        return reply.code(409).send({ error: "configuration_changed" });
      if ((error as { code?: string }).code === "42501")
        return reply.code(403).send({ error: "configuration_access_denied" });
      if ((error as { statusCode?: number }).statusCode === 413)
        return reply
          .code(413)
          .send({ error: "configuration_document_too_large" });
      const route = request.routeOptions.url ?? "";
      const operation = route.endsWith("/forget")
        ? request.method === "POST"
          ? "configuration.forget"
          : "configuration.forget_preview"
        : `configuration.${request.method.toLowerCase()}`;
      return reportOperationFailure(
        request,
        reply,
        "configuration",
        operation,
        error,
      );
    });
    if (configurations.importPreview) {
      routes.post(
        "/api/v1/configurations/import/preview",
        async (request, reply) => {
          const session = await authenticatedSession(request, auth);
          if (!session)
            return reply.code(401).send({ error: "authentication_required" });
          const input = z
            .strictObject({
              content: z
                .string()
                .min(1)
                .max(256 * 1024),
              format: z.enum(["hcl", "json"]),
              name: z.string().trim().min(1).max(64),
            })
            .parse(request.body);
          reply.header("Cache-Control", "private, no-store");
          return configurations.importPreview!(session, input);
        },
      );
    }
    if (configurations.forgetPreview && configurations.forget) {
      routes.get(
        "/api/v1/configurations/:id/forget",
        async (request, reply) => {
          const session = await authenticatedSession(request, auth);
          if (!session)
            return reply.code(401).send({ error: "authentication_required" });
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          const { revision } = z
            .object({ revision: z.coerce.number().int().positive() })
            .strict()
            .parse(request.query);
          reply.header("Cache-Control", "private, no-store");
          return configurations.forgetPreview!(session, id, revision);
        },
      );
      routes.post(
        "/api/v1/configurations/:id/forget",
        async (request, reply) => {
          const session = await authenticatedSession(request, auth);
          if (!session)
            return reply.code(401).send({ error: "authentication_required" });
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          const body = z
            .strictObject({
              revision: z.number().int().positive(),
              sha256: z.string().regex(/^[a-f0-9]{64}$/),
              name: z.string().min(1).max(64),
              confirmLocalDeletion: z.literal(true),
              confirmCloudUnchanged: z.literal(true),
            })
            .parse(request.body);
          await configurations.forget!(
            session,
            id,
            body.revision,
            body.sha256,
            body.name,
          );
          return reply.code(204).send();
        },
      );
    }
    routes.get("/api/v1/configurations", async (request, reply) => {
      const session = await authenticatedSession(request, auth);
      if (!session)
        return reply.code(401).send({ error: "authentication_required" });
      return { configurations: await configurations.list(session) };
    });
    routes.get("/api/v1/configurations/:id", async (request, reply) => {
      const session = await authenticatedSession(request, auth);
      if (!session)
        return reply.code(401).send({ error: "authentication_required" });
      const { id } = z.object({ id: z.uuid() }).strict().parse(request.params);
      return { configuration: await configurations.get(session, id) };
    });
    routes.post("/api/v1/configurations", async (request, reply) => {
      const session = await authenticatedSession(request, auth);
      if (!session)
        return reply.code(401).send({ error: "authentication_required" });
      const { draft, templateAdvice } = z
        .object({
          draft: z.unknown(),
          templateAdvice: z
            .object({ id: z.uuid(), revision: z.number().int().positive() })
            .strict()
            .optional(),
        })
        .strict()
        .parse(request.body);
      return reply.code(201).send({
        configuration: templateAdvice
          ? await configurations.create(session, draft, templateAdvice)
          : await configurations.create(session, draft),
      });
    });
    routes.put("/api/v1/configurations/:id", async (request, reply) => {
      const session = await authenticatedSession(request, auth);
      if (!session)
        return reply.code(401).send({ error: "authentication_required" });
      const { id } = z.object({ id: z.uuid() }).strict().parse(request.params);
      const { draft, revision } = z
        .object({ draft: z.unknown(), revision: z.number().int().positive() })
        .strict()
        .parse(request.body);
      return {
        configuration: await configurations.update(
          session,
          id,
          revision,
          draft,
        ),
      };
    });
    routes.delete("/api/v1/configurations/:id", async (request, reply) => {
      const session = await authenticatedSession(request, auth);
      if (!session)
        return reply.code(401).send({ error: "authentication_required" });
      const { id } = z.object({ id: z.uuid() }).strict().parse(request.params);
      const { revision } = z
        .object({ revision: z.number().int().positive() })
        .strict()
        .parse(request.body);
      await configurations.remove(session, id, revision);
      return reply.code(204).send();
    });
  });
}
