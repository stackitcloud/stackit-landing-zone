import fastifyStatic from "@fastify/static";
import type { HealthResponse } from "@lzc/contracts";
import { catalogue, webRoutes } from "@lzc/domain";
import Fastify, { LogController } from "fastify";
import {
  type ApplicationRunnerServices,
  registerApplicationRunner,
  registerApplications,
} from "./applications/routes.js";
import type { Applications } from "./applications/service.js";
import { registerAssistant } from "./assistant/routes.js";
import type { AssistantConversations } from "./assistant/service.js";
import {
  type DevelopmentLogin,
  registerDevelopmentLogin,
} from "./auth/development-login.js";
import { platformAccessError } from "./auth/platform-access.js";
import {
  type AuthServices,
  authenticatedSession,
  registerAuth,
} from "./auth/routes.js";
import { registerStackitLogin } from "./auth/stackit-login.js";
import {
  registerStackitIdentity,
  type StackitServices,
} from "./auth/stackit-routes.js";
import { registerConfigurations } from "./configurations/routes.js";
import type { Configurations } from "./configurations/service.js";
import { registerCloudCatalogues } from "./credentials/catalogue-routes.js";
import type { PostgresCloudCatalogues } from "./credentials/catalogues.js";
import type { CredentialProfiles } from "./credentials/profiles.js";
import { registerCredentials } from "./credentials/routes.js";
import {
  registerWorkloadDiscovery,
  type workloadDiscovery,
} from "./credentials/workload-discovery.js";
import type { WorkloadFederation } from "./credentials/workload-federation.js";
import { registerBackends } from "./deployments/backend-routes.js";
import type { Backends } from "./deployments/backends.js";
import type { Preparations } from "./deployments/preparations.js";
import { registerPreparations } from "./deployments/routes.js";
import type { Repositories } from "./github/repositories.js";
import { registerRepositories } from "./github/routes.js";
import { registerNotifications } from "./notifications/routes.js";
import type { Notifications } from "./notifications/service.js";
import {
  type Invitations,
  registerInvitations,
} from "./organisation/invitations.js";
import { registerOrganisations } from "./organisation/routes.js";
import type { OrganisationService } from "./organisation/service.js";
import { type privateCycles, registerCycles } from "./plans/private-cycle.js";
import { type privateSkeCheck, registerSkeCheck } from "./plans/private-ske.js";
import { type PlanRoutesServices, registerPlans } from "./plans/routes.js";
import type { RunnerPool } from "./plans/runner-pool.js";
import { registerRunnerPool } from "./plans/runner-pool-routes.js";

import type { RetirementAutomation } from "./retirements/automation.js";
import type { RetirementPreparation } from "./retirements/preparation.js";
import {
  type RetirementExecutionRoutes,
  registerRetirementRunner,
  registerRetirements,
} from "./retirements/routes.js";
import type { Retirements } from "./retirements/service.js";

export function buildApp(
  options: {
    workloadFederation?: Pick<
      WorkloadFederation,
      "registration" | "verifyTrust"
    >;
    workloadDiscovery?: ReturnType<typeof workloadDiscovery>;
    webRoot?: string;
    retirementExecution?: RetirementExecutionRoutes;
    retirementAutomation?: Pick<
      RetirementAutomation,
      "review" | "approve" | "revoke"
    > &
      Partial<Pick<RetirementAutomation, "retryCompletion">>;
    retirementPreparation?: Pick<
      RetirementPreparation,
      "prepare" | "homeProject"
    >;
    retirements?: Pick<Retirements, "list" | "start" | "change" | "candidates">;
    notifications?: Pick<Notifications, "list" | "read" | "preferences">;
    developmentLogin?: DevelopmentLogin;
    assistant?: Pick<
      AssistantConversations,
      "get" | "send" | "accept" | "discard" | "remove"
    > &
      Partial<
        Pick<
          AssistantConversations,
          | "prune"
          | "getWithAdvice"
          | "getTemplateAdvice"
          | "reviewTemplateDraft"
          | "sendTemplateAdvice"
          | "removeTemplateAdvice"
        >
      >;
    configurations?: Pick<
      Configurations,
      "list" | "get" | "create" | "update" | "remove"
    > &
      Partial<
        Pick<Configurations, "forgetPreview" | "forget" | "importPreview">
      >;
    applications?: Pick<
      Applications,
      | "listTemplates"
      | "publish"
      | "retire"
      | "listInstances"
      | "order"
      | "listPlatformContracts"
      | "approvePlatformContract"
      | "preparePlanInput"
    > &
      Partial<
        Pick<
          Applications,
          | "prepareJob"
          | "revokeJobGrant"
          | "approveJobBackend"
          | "dispatchJob"
          | "outputJob"
        >
      >;
    organisations?: OrganisationService;
    invitations?: Pick<Invitations, "list" | "create" | "revoke" | "use">;
    catalogues?: Pick<PostgresCloudCatalogues, "load">;
    auth?: AuthServices;
    stackit?: StackitServices;
    repositories?: Repositories;
    credentials?: CredentialProfiles;
    plans?: PlanRoutesServices;
    privateSkeCheck?: ReturnType<typeof privateSkeCheck>;
    privateCycles?: ReturnType<typeof privateCycles>;
    runnerPool?: Pick<RunnerPool, "claim">;
    applicationRunner?: {
      applications: ApplicationRunnerServices;
      binding: unknown;
    };
    backends?: Pick<
      Backends,
      "list" | "register" | "configuration" | "configurationForSource"
    >;
    preparations?: Pick<
      Preparations,
      "list" | "create" | "remove" | "capabilities"
    >;
  } = {},
) {
  if (options.developmentLogin && !options.auth)
    throw new Error("development_login_requires_authentication_services");
  const app = Fastify({
    logController: new LogController({ disableRequestLogging: true }),
    logger: {
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie"],
        censor: "[REDACTED]",
      },
    },
    bodyLimit: 1024 * 1024,
  });
  if (options.workloadDiscovery)
    registerWorkloadDiscovery(app, options.workloadDiscovery);
  if (options.runnerPool) registerRunnerPool(app, options.runnerPool);
  if (options.auth && (options.retirements || options.retirementExecution))
    registerRetirements(
      app,
      options.auth,
      options.retirements,
      options.retirementExecution,
      options.retirementPreparation,
      options.retirementAutomation,
    );
  if (options.retirementExecution)
    registerRetirementRunner(app, options.retirementExecution);

  app.addHook("onSend", async (request, reply) => {
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("X-Content-Type-Options", "nosniff");
    if (request.url.startsWith("/auth/") || request.url.startsWith("/api/"))
      reply.header("Cache-Control", "no-store");
  });
  app.addHook("preHandler", async (request, reply) => {
    const path = request.url.split("?")[0] ?? "";
    if (options.auth && path.startsWith("/api/v1/")) {
      const session = await authenticatedSession(request, options.auth);
      if (
        session?.tenantKind === "account" &&
        !(
          path === "/api/v1/session" ||
          path === "/api/v1/organisation" ||
          path === "/api/v1/organisation/switch" ||
          /^\/api\/v1\/organisation\/workspaces\/[0-9a-f-]+$/.test(path) ||
          /^\/api\/v1\/invitations\/(preview|accept)$/.test(path)
        )
      )
        return reply.code(403).send({ error: "workspace_required" });
    }
    if (
      !options.auth ||
      !/^\/api\/v1\/(github|configurations|credentials|preparations|plans|cloud-catalogues)(\/|$)/.test(
        path,
      )
    )
      return;
    const session = await authenticatedSession(request, options.auth);
    if (!session)
      return reply.code(401).send({ error: "authentication_required" });
    const error = platformAccessError(session, path);
    if (error) return reply.code(403).send({ error });
  });
  app.setErrorHandler((_error, _request, reply) => {
    app.log.error({ event: "request_failed" }, "Request failed");
    return reply.code(503).send({ error: "service_unavailable" });
  });
  app.get("/auth/status", async () => ({
    github: !!options.auth && options.auth.githubEnabled !== false,
    stackit: !!options.stackit,
    stackitFlow: options.stackit?.authFlow,
    stackitRenewal: !!options.auth?.stackitSessions,
    primary: options.developmentLogin
      ? "development"
      : options.auth?.primaryStackit
        ? "stackit"
        : "github",
    ...(options.developmentLogin ? { development: true } : {}),
  }));
  if (options.applicationRunner)
    registerApplicationRunner(
      app,
      options.applicationRunner.applications,
      options.applicationRunner.binding,
    );
  if (options.notifications && options.auth)
    registerNotifications(app, options.auth, options.notifications);
  if (options.auth) {
    registerAuth(app, options.auth);
    if (options.developmentLogin)
      registerDevelopmentLogin(app, options.auth, options.developmentLogin);
    if (options.configurations)
      registerConfigurations(app, options.auth, options.configurations);
    if (options.assistant) {
      registerAssistant(app, options.auth, options.assistant);
      if (options.assistant.prune) {
        const prune = async () => {
          await options.assistant?.prune?.();
        };
        app.addHook("onReady", prune);
        const cleanup = setInterval(() => {
          void prune().catch(() =>
            app.log.warn(
              { event: "assistant_cleanup_failed" },
              "Assistant cleanup failed",
            ),
          );
        }, 60000);
        cleanup.unref();
        app.addHook("onClose", async () => {
          clearInterval(cleanup);
        });
      }
    }
    if (options.stackit)
      registerStackitIdentity(app, options.auth, options.stackit);
    if (options.auth.primaryStackit && options.stackit)
      registerStackitLogin(
        app,
        options.auth,
        options.stackit.createFlow
          ? () => options.stackit!.createFlow!(undefined, "login")
          : undefined,
      );
    if (options.applications)
      registerApplications(
        app,
        options.auth,
        options.applications,
        Boolean(options.backends),
      );
    if (options.invitations)
      registerInvitations(app, options.auth, options.invitations);
    if (options.organisations)
      registerOrganisations(app, options.auth, options.organisations);
    if (options.catalogues)
      registerCloudCatalogues(app, options.auth, options.catalogues);
    if (options.privateCycles)
      registerCycles(app, options.auth, options.privateCycles);
    if (options.privateSkeCheck)
      registerSkeCheck(app, options.auth, options.privateSkeCheck);
    if (options.plans)
      registerPlans(app, options.auth, options.plans, options.privateCycles);
    if (options.backends) registerBackends(app, options.auth, options.backends);
    if (options.preparations)
      registerPreparations(app, options.auth, options.preparations);
    if (options.credentials)
      registerCredentials(
        app,
        options.auth,
        options.credentials,
        options.workloadFederation,
      );
    registerRepositories(
      app,
      options.auth,
      options.repositories,
      options.backends,
    );
  }
  app.get(
    "/healthz",
    async (): Promise<HealthResponse> => ({
      status: "ok",
      service: "landing-zone-configurator",
      authentication: options.auth
        ? options.developmentLogin
          ? "development"
          : options.auth.primaryStackit
            ? "stackit"
            : "github"
        : "not-configured",
    }),
  );

  app.register(
    async (protectedApi) => {
      protectedApi.get("/session", async (request, reply) => {
        const session = options.auth
          ? await authenticatedSession(request, options.auth)
          : null;
        if (!session)
          return reply.code(401).send({ error: "authentication_required" });
        return {
          user: { id: session.userId, login: session.login },
          ...(session.tenantKind === "account"
            ? { workspaceRequired: true }
            : {
                tenant: {
                  id: session.tenantId,
                  kind: session.tenantKind ?? "personal",
                  roles: session.productRoles ?? [],
                  manageMembers: session.manageMembers ?? false,
                },
              }),
          csrfToken: session.csrfToken,
          expiresAt: session.expiresAt.toISOString(),
          ...(options.developmentLogin
            ? { development: true, stackitVerified: false }
            : {}),
          ...(options.auth?.primaryStackit && options.stackit
            ? {
                stackitVerified: (
                  await options.stackit.identities.status(session)
                ).verified,
              }
            : {}),
        };
      });
    },
    { prefix: "/api/v1" },
  );

  if (options.webRoot) {
    // Explicit SPA routes only: API/auth errors and missing assets must remain errors.
    for (const path of [
      ...webRoutes,
      ...catalogue.templates.map((template) => `/templates/${template.id}`),
    ]) {
      app.get(path, async (_request, reply) =>
        reply.header("Cache-Control", "no-store").sendFile("index.html"),
      );
    }
    app.register(fastifyStatic, {
      root: options.webRoot,
      index: ["index.html"],
      dotfiles: "deny",
    });
  }

  return app;
}
