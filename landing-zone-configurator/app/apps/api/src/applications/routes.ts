import {
  applicationInterruptedApplyRequestSchema,
  applicationInterruptedPlanRequestSchema,
  applicationOrderDecisionSchema,
  applicationPlanPurposeSchema,
  applicationRecoveryReplanRequestSchema,
  applicationRecoveryReviewRequestSchema,
  applicationRunnerStartCheckRequestSchema,
} from "@lzc/contracts";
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
import { RecoveryReplanError } from "./recovery-replan.js";
import {
  ApplicationError,
  type Applications,
  applicationRunnerPackageSchema,
} from "./service.js";
import { StateRecoveryError } from "./state-recovery.js";
import { ApplicationUpgradeError } from "./upgrades.js";

export type ApplicationRunnerServices = Pick<
  Applications,
  | "runnerInput"
  | "runnerStage"
  | "runnerArtifact"
  | "runnerOutput"
  | "runnerResult"
> &
  Partial<
    Pick<
      Applications,
      | "runnerIdentity"
      | "runnerState"
      | "resolveRunnerBinding"
      | "runnerRecovery"
      | "stateRecoveryInput"
      | "stateRecoveryFence"
      | "stateRecoveryResult"
    >
  >;

export function registerApplicationRunner(
  app: FastifyInstance,
  applications: ApplicationRunnerServices,
  input: unknown,
) {
  const binding = applicationRunnerPackageSchema.parse(input);
  const resolveBinding = async (key: string) =>
    applications.resolveRunnerBinding
      ? applications.resolveRunnerBinding(key, binding)
      : binding;
  const ticket = (authorization: string | undefined) => {
    if (!authorization || !/^Bearer [A-Za-z0-9_-]{43}$/.test(authorization))
      throw new ApplicationError(401, "invalid_application_runner_ticket");
    return authorization.slice(7);
  };
  app.register(async (routes) => {
    routes.setErrorHandler((error, _request, reply) => {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "55000" &&
        error.message === "retirement_admission_closed"
      )
        return reply.code(409).send({ error: "retirement_admission_closed" });
      if ((error as { statusCode?: number }).statusCode === 413)
        return reply.code(413).send({ error: "request_too_large" });
      if (
        error instanceof ApplicationError ||
        error instanceof StateRecoveryError ||
        error instanceof ApplicationUpgradeError
      )
        return reply.code(error.status).send({ error: error.code });
      if (error instanceof z.ZodError)
        return reply
          .code(400)
          .send({ error: "invalid_application_runner_request" });
      if (error instanceof Error && "code" in error) {
        if (error.code === "40001" || error.code === "55000")
          return reply
            .code(409)
            .send({ error: "application_runner_report_conflict" });
        if (error.code === "42501" || error.code === "P0002")
          return reply
            .code(403)
            .send({ error: "application_runner_access_denied" });
      }
      app.log.warn(
        { event: "application_runner_request_failed" },
        "Application runner request failed",
      );
      return reply
        .code(503)
        .send({ error: "application_runner_request_failed" });
    });
    routes.post(
      "/api/application-runner/input",
      { bodyLimit: 1024 },
      async (request) => {
        const key = ticket(request.headers.authorization);
        z.strictObject({}).parse(request.body);
        return applications.runnerInput(key, await resolveBinding(key));
      },
    );
    if (applications.runnerIdentity && applications.runnerState) {
      const identity = applications.runnerIdentity.bind(applications);
      const state = applications.runnerState.bind(applications);
      routes.post(
        "/api/application-runner/workload-identity",
        async (request, reply) => {
          z.strictObject({}).parse(request.body);
          const key = ticket(request.headers.authorization);
          reply.header("Cache-Control", "no-store");
          return identity(key, await resolveBinding(key));
        },
      );
      const stateTicket = (request: FastifyRequest) => {
        const h = request.headers.authorization;
        if (!h?.startsWith("Basic "))
          throw new ApplicationError(401, "invalid_application_runner_ticket");
        const encoded = h.slice(6),
          bytes = Buffer.from(encoded, "base64"),
          value = bytes.toString("utf8");
        if (
          bytes.toString("base64") !== encoded ||
          !/^runner:[A-Za-z0-9_-]{43}$/.test(value)
        )
          throw new ApplicationError(401, "invalid_application_runner_ticket");
        return value.slice(7);
      };
      routes.get("/api/application-runner/state", async (request, reply) => {
        const key = stateTicket(request);
        const current = await state(key, await resolveBinding(key), "read");
        reply.header("Cache-Control", "no-store");
        return current ?? reply.code(404).send();
      });
      routes.post(
        "/api/application-runner/state",
        { bodyLimit: 16 * 1024 * 1024 },
        async (request, reply) => {
          const key = stateTicket(request);
          const { ID } = z.object({ ID: z.guid() }).parse(request.query);
          await state(
            key,
            await resolveBinding(key),
            "write",
            ID,
            request.body,
          );
          return reply.code(200).send();
        },
      );
      for (const action of ["lock", "unlock"] as const)
        routes.post(
          "/api/application-runner/state/" + action,
          async (request, reply) => {
            const key = stateTicket(request);
            const { ID } = z.object({ ID: z.guid() }).parse(request.body);
            await state(key, await resolveBinding(key), action, ID);
            return reply.code(200).send();
          },
        );
    }
    if (
      applications.stateRecoveryInput &&
      applications.stateRecoveryFence &&
      applications.stateRecoveryResult
    ) {
      const recoveryInput = applications.stateRecoveryInput.bind(applications);
      const recoveryFence = applications.stateRecoveryFence.bind(applications);
      const recoveryResult =
        applications.stateRecoveryResult.bind(applications);
      routes.post(
        "/api/application-state-recovery/input",
        { bodyLimit: 1024 },
        async (request) => {
          z.strictObject({}).parse(request.body);
          const key = ticket(request.headers.authorization);
          return recoveryInput(key, await resolveBinding(key));
        },
      );
      for (const path of ["fence", "result"] as const)
        routes.post(
          `/api/application-state-recovery/${path}`,
          { bodyLimit: path === "fence" ? 1024 : 12 * 1024 * 1024 + 65536 },
          async (request) => {
            const key = ticket(request.headers.authorization);
            return path === "fence"
              ? recoveryFence(key, await resolveBinding(key), request.body)
              : recoveryResult(key, await resolveBinding(key), request.body);
          },
        );
    }
    for (const { path, method, limit } of [
      { path: "stage", method: "runnerStage", limit: 1024 },
      {
        path: "artifact",
        method: "runnerArtifact",
        limit: 22 * 1024 * 1024 + 65536,
      },
      {
        path: "output",
        method: "runnerOutput",
        limit: 12 * 1024 * 1024 + 1024,
      },
      { path: "result", method: "runnerResult", limit: 65536 },
    ] as const) {
      routes.post(
        `/api/application-runner/${path}`,
        { bodyLimit: limit },
        async (request, reply) => {
          const key = ticket(request.headers.authorization);
          const receipt = await applications[method](
            key,
            await resolveBinding(key),
            request.body,
          );
          return method === "runnerArtifact" ? receipt : reply.code(204).send();
        },
      );
    }
    const recovery = applications.runnerRecovery?.bind(applications);
    if (recovery)
      routes.post(
        "/api/application-runner/recovery",
        { bodyLimit: 22 * 1024 * 1024 + 65536 },
        async (request) => {
          const key = ticket(request.headers.authorization);
          return recovery(key, await resolveBinding(key), request.body);
        },
      );
  });
}

export function registerApplications(
  app: FastifyInstance,
  auth: AuthServices,
  applications: Pick<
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
        | "portalProject"
        | "orderQuota"
        | "updateOrderQuota"
        | "governance"
        | "retryLifetimePreparation"
        | "requestGovernanceIncrease"
        | "decideGovernanceIncrease"
        | "withdrawGovernanceRequest"
        | "prepareJob"
        | "decideOrder"
        | "deleteOrder"
        | "deleteTemplate"
        | "configureExecution"
        | "listExecutionBindings"
        | "executionCapabilities"
        | "executionLifecycle"
        | "upgradeExecution"
        | "upgradeContext"
        | "previewUpgrade"
        | "requestUpgrade"
        | "withdrawUpgrade"
        | "refreshUpgradePolicy"
        | "listUpgradeEdges"
        | "publishUpgradeEdge"
        | "upgradeApprovalContext"
        | "approveUpgrade"
        | "previewPlatformUpgrade"
        | "requestPlatformUpgrade"
        | "listPlatformUpgradeEdges"
        | "publishPlatformUpgradeEdge"
        | "listJobs"
        | "revokeJobGrant"
        | "approveJobBackend"
        | "dispatchJob"
        | "startPlan"
        | "retryApply"
        | "previewPlan"
        | "outputJob"
        | "waitForOutput"
        | "diagnoseRecovery"
        | "completeInterruptedPlan"
        | "inspectInterruptedApply"
        | "checkRunnerStart"
        | "recoveryReviewContext"
        | "recordRecoveryReview"
        | "checkRecoveryReplan"
        | "approveRecoveryReplan"
        | "latestStateRecovery"
        | "getStateRecovery"
        | "requestStateRecovery"
        | "assessStateRecovery"
        | "commitStateRecovery"
        | "inspectStateRecovery"
        | "startApply"
        | "listGroups"
        | "createGroup"
        | "deleteGroup"
        | "setGroupMembers"
        | "setTemplateGroups"
        | "appliedPlatformsEnabled"
        | "listAppliedPlatforms"
        | "previewAppliedPlatform"
        | "approveAppliedPlatform"
      >
    >,
  stateBackendsAvailable: boolean,
) {
  const sessions = new WeakMap<FastifyRequest, Session>();
  const outputStreams = new Map<string, number>();
  const portalProject = applications.portalProject?.bind(applications);
  if (portalProject) {
    app.get(
      "/api/v1/applications/portal/:tenantId/:id",
      async (request, reply) => {
        reply
          .header("Cache-Control", "private, no-store")
          .header("Referrer-Policy", "no-referrer");
        const session = await authenticatedSession(request, auth);
        if (!session) return reply.code(401).send();
        const params = z
          .object({ tenantId: z.uuid(), id: z.uuid() })
          .safeParse(request.params);
        if (!params.success || params.data.tenantId !== session.tenantId)
          return reply.code(404).send();
        const english = /^en/i.test(request.headers["accept-language"] ?? "");
        try {
          const project = await portalProject(session, params.data.id);
          if (!project)
            return reply
              .code(404)
              .type("text/plain")
              .send(
                english
                  ? "No project is available for this order."
                  : "Für diese Bestellung ist kein Projekt verfügbar.",
              );
          const url = new URL("https://portal.stackit.cloud/dashboard");
          url.searchParams.set("project", z.uuid().parse(project));
          return reply.redirect(url.href);
        } catch (error) {
          if (
            error instanceof Error &&
            "code" in error &&
            error.code === "42501"
          )
            return reply.code(403).send();
          return reply
            .code(503)
            .type("text/plain")
            .send(
              english
                ? "The project could not be verified. Please try again later."
                : "Das Projekt konnte nicht geprüft werden. Bitte versuche es später erneut.",
            );
        }
      },
    );
  }
  app.register(async (routes) => {
    routes.setErrorHandler((error, _request, reply) => {
      if (
        error instanceof Error &&
        "code" in error &&
        ["42501", "40001", "55000", "22023"].includes(String(error.code)) &&
        [
          "application_budget_growth_restricted",
          "application_lifetime_retirement_started",
          "application_expiry_retry_unavailable",
          "application_governance_changed",
          "application_governance_unavailable",
          "application_governance_request_unavailable",
          "application_governance_increase_required",
          "application_lifetime_not_started",
          "application_lifetime_deletion_consent_required",
          "invalid_application_governance_change",
          "invalid_application_governance_decision",
        ].includes(error.message)
      )
        return reply
          .code(
            error.code === "22023" ||
              error.message === "application_lifetime_deletion_consent_required"
              ? 400
              : 409,
          )
          .send({ error: error.message });
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "55000" &&
        error.message === "retirement_admission_closed"
      )
        return reply.code(409).send({ error: "retirement_admission_closed" });
      if (
        error instanceof ApplicationError ||
        error instanceof RecoveryReplanError ||
        error instanceof StateRecoveryError ||
        error instanceof ApplicationUpgradeError
      )
        return reply.code(error.status).send({ error: error.code });
      if (error instanceof z.ZodError)
        return reply.code(400).send({ error: "invalid_application_request" });
      if (error instanceof Error && "code" in error && error.code === "40001") {
        if (
          [
            "state_backend_already_managed",
            "state_backend_binding_invalid",
            "application_order_quota_exceeded",
            "application_order_quota_changed",
            "application_order_decision_conflict",
            "application_approval_not_required",
            "application_order_not_approved",
            "application_order_deleted",
            "application_order_execution_started",
            "application_order_archive_unavailable",
            "template_version_in_use",
            "template_version_not_retired",
            "application_execution_binding_conflict",
            "application_execution_changed",
            "application_upgrade_edge_changed",
            "application_upgrade_binding_changed",
            "application_upgrade_withdrawal_blocked",
            "application_upgrade_platform_changed",
            "application_grant_consumed",
            "application_backend_binding_conflict",
            "application_upgrade_execution_active",
            "application_upgrade_execution_unavailable",
            "application_execution_upgrade_changed",
            "application_execution_upgrade_unavailable",
            "application_execution_source_withdrawn",
            "application_execution_package_unavailable",
            "application_apply_plan_unavailable",
            "application_apply_retry_unavailable",
            "application_apply_retry_checkpoint_required",
            "application_apply_retry_state_changed",
            "application_apply_package_changed",
            "application_recovery_fresh_plan_required",
            "application_recovery_replan_changed",
            "application_recovery_replan_unavailable",
            "application_recovery_review_changed",
            "application_recovery_review_unavailable",
            "application_plan_recovery_unavailable",
            "application_plan_recovery_changed",
            "application_apply_recovery_unavailable",
            "application_apply_recovery_changed",
            "application_runner_start_changed",
            "application_runner_start_unavailable_or_claimed",
            "application_state_recovery_changed",
            "application_state_recovery_active",
          ].includes(error.message)
        )
          return reply.code(409).send({ error: error.message });
        const code =
          error.message === "application_instance_running"
            ? "application_instance_running"
            : "application_request_conflict";
        return reply.code(409).send({ error: code });
      }
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "42501" &&
        [
          "application_upgrade_source_unavailable",
          "application_recovery_source_unavailable",
          "application_execution_binding_changed",
          "application_execution_source_withdrawn",
          "application_upgrade_confirmation_required",
          "application_upgrade_edge_invalid",
          "application_platform_upgrade_edge_invalid",
        ].includes(error.message)
      )
        return reply
          .code(
            error.message === "application_upgrade_confirmation_required"
              ? 400
              : 409,
          )
          .send({ error: error.message });
      if (
        error instanceof Error &&
        "code" in error &&
        (error.code === "42501" || error.code === "P0002")
      )
        return reply.code(403).send({ error: "application_access_denied" });
      app.log.warn(
        { event: "application_request_failed" },
        "Application request failed",
      );
      return reply.code(503).send({ error: "application_request_failed" });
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
    if (applications.upgradeContext) {
      routes.get(
        "/api/v1/applications/instances/:id/upgrades",
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          reply.header("Cache-Control", "private, no-store");
          return applications.upgradeContext?.(session, id);
        },
      );
    }
    if (applications.previewUpgrade) {
      routes.post(
        "/api/v1/applications/instances/:id/upgrades/preview",
        { bodyLimit: 65536 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          return applications.previewUpgrade?.(session, id, request.body);
        },
      );
    }
    if (applications.refreshUpgradePolicy) {
      routes.post(
        "/api/v1/applications/instances/:id/upgrades/refresh-policy",
        { bodyLimit: 4096 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          return applications.refreshUpgradePolicy?.(session, id, request.body);
        },
      );
    }
    if (applications.withdrawUpgrade) {
      routes.post(
        "/api/v1/applications/instances/:id/upgrades/withdraw",
        { bodyLimit: 4096 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          return applications.withdrawUpgrade?.(session, id, request.body);
        },
      );
    }
    if (applications.requestUpgrade) {
      routes.post(
        "/api/v1/applications/instances/:id/upgrades",
        { bodyLimit: 65536 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          return applications.requestUpgrade?.(session, id, request.body);
        },
      );
    }
    if (applications.previewPlatformUpgrade)
      routes.post(
        "/api/v1/applications/instances/:id/platform-upgrades/preview",
        { bodyLimit: 4096 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          return applications.previewPlatformUpgrade?.(
            session,
            id,
            request.body,
          );
        },
      );
    if (applications.requestPlatformUpgrade)
      routes.post(
        "/api/v1/applications/instances/:id/platform-upgrades",
        { bodyLimit: 4096 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          return applications.requestPlatformUpgrade?.(
            session,
            id,
            request.body,
          );
        },
      );
    if (applications.listPlatformUpgradeEdges)
      routes.get(
        "/api/v1/applications/platform-upgrades",
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          return applications.listPlatformUpgradeEdges?.(session);
        },
      );
    if (applications.publishPlatformUpgradeEdge)
      routes.post(
        "/api/v1/applications/platform-upgrades",
        { bodyLimit: 4096 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          return applications.publishPlatformUpgradeEdge?.(
            session,
            request.body,
          );
        },
      );
    if (applications.listUpgradeEdges)
      routes.get(
        "/api/v1/applications/template-upgrades",
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          return applications.listUpgradeEdges?.(session);
        },
      );
    if (applications.publishUpgradeEdge)
      routes.post(
        "/api/v1/applications/template-upgrades",
        { bodyLimit: 4096 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          return applications.publishUpgradeEdge?.(session, request.body);
        },
      );
    if (applications.upgradeApprovalContext)
      routes.get(
        "/api/v1/applications/jobs/:id/upgrade-approval",
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          reply.header("Cache-Control", "private, no-store");
          return applications.upgradeApprovalContext?.(session, id);
        },
      );
    if (applications.approveUpgrade)
      routes.post(
        "/api/v1/applications/jobs/:id/upgrade-approval",
        { bodyLimit: 1024 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          return applications.approveUpgrade?.(session, id, request.body);
        },
      );
    routes.get(
      "/api/v1/applications/instances/:id/execution-lifecycle",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.executionLifecycle)
          return reply
            .code(503)
            .send({ error: "application_execution_lifecycle_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.executionLifecycle(session, id);
      },
    );
    routes.post(
      "/api/v1/applications/instances/:id/execution-lifecycle",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.upgradeExecution)
          return reply
            .code(503)
            .send({ error: "application_execution_lifecycle_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.upgradeExecution(session, id, request.body);
      },
    );
    routes.get(
      "/api/v1/applications/execution-bindings",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        return {
          bindings: (await applications.listExecutionBindings?.(session)) ?? [],
        };
      },
    );
    routes.post(
      "/api/v1/applications/platform-contracts/:id/execution",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.configureExecution)
          return reply
            .code(503)
            .send({ error: "application_execution_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        const input = z
          .discriminatedUnion("enabled", [
            z.strictObject({
              enabled: z.literal(true),
              stateBackendId: applications.executionCapabilities?.()
                .federatedExecutionEnabled
                ? z.never().optional()
                : z.uuid(),
              confirmExecution: z.literal(true),
            }),
            z.strictObject({
              enabled: z.literal(false),
              confirmRevocation: z.literal(true),
            }),
          ])
          .parse(request.body);
        return applications.configureExecution(session, id, input);
      },
    );
    routes.get(
      "/api/v1/applications/platform-contracts",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        return { contracts: await applications.listPlatformContracts(session) };
      },
    );
    routes.post(
      "/api/v1/applications/platform-contracts",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        return applications.approvePlatformContract(session, request.body);
      },
    );
    if (applications.appliedPlatformsEnabled?.()) {
      routes.get(
        "/api/v1/applications/applied-platforms",
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          return {
            platforms: await applications.listAppliedPlatforms?.(session),
          };
        },
      );
      routes.get(
        "/api/v1/applications/applied-platforms/:id/preview",
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.object({ id: z.uuid() }).parse(request.params);
          return applications.previewAppliedPlatform?.(session, id);
        },
      );
      routes.post(
        "/api/v1/applications/applied-platforms/approve",
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          return applications.approveAppliedPlatform?.(session, request.body);
        },
      );
    }
    if (applications.listGroups)
      routes.get("/api/v1/applications/groups", async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        return applications.listGroups?.(session);
      });
    if (applications.createGroup)
      routes.post(
        "/api/v1/applications/groups",
        { bodyLimit: 1024 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          return applications.createGroup?.(session, request.body);
        },
      );
    if (applications.deleteGroup)
      routes.delete(
        "/api/v1/applications/groups/:id",
        { bodyLimit: 1024 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.object({ id: z.uuid() }).parse(request.params);
          return applications.deleteGroup?.(session, id, request.body);
        },
      );
    if (applications.setGroupMembers)
      routes.post(
        "/api/v1/applications/groups/:id/members",
        { bodyLimit: 16384 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.object({ id: z.uuid() }).parse(request.params);
          return applications.setGroupMembers?.(session, id, request.body);
        },
      );
    if (applications.setTemplateGroups)
      routes.post(
        "/api/v1/applications/templates/:id/groups",
        { bodyLimit: 8192 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.object({ id: z.uuid() }).parse(request.params);
          return applications.setTemplateGroups?.(session, id, request.body);
        },
      );
    routes.get("/api/v1/applications/templates", async (request, reply) => {
      const session = sessions.get(request);
      if (!session) return reply.code(401).send();
      return {
        versions: await applications.listTemplates(session),
        ...(applications.orderQuota
          ? { orderQuota: await applications.orderQuota(session) }
          : {}),
        retirementEnabled: true,
        templateDeletionEnabled: Boolean(applications.deleteTemplate),
        deploymentPolicyEnabled: true,
        ...(applications.appliedPlatformsEnabled?.()
          ? { appliedPlatformsEnabled: true }
          : {}),
        ...(applications.listGroups && applications.setTemplateGroups
          ? { groupAccessEnabled: true }
          : {}),
      };
    });
    if (applications.orderQuota)
      routes.get("/api/v1/applications/order-quota", async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        return applications.orderQuota?.(session);
      });
    if (applications.governance)
      routes.get(
        "/api/v1/applications/instances/:id/governance",
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.object({ id: z.uuid() }).parse(request.params);
          return applications.governance?.(session, id);
        },
      );
    if (applications.retryLifetimePreparation)
      routes.post(
        "/api/v1/applications/instances/:id/governance/retry-preparation",
        { bodyLimit: 1024 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          return applications.retryLifetimePreparation?.(
            session,
            id,
            request.body,
          );
        },
      );
    if (applications.requestGovernanceIncrease)
      for (const action of ["request-increase", "increase"] as const)
        routes.post(
          `/api/v1/applications/instances/:id/governance/${action}`,
          { bodyLimit: 8192 },
          async (request, reply) => {
            const session = sessions.get(request);
            if (!session) return reply.code(401).send();
            const { id } = z.object({ id: z.uuid() }).parse(request.params);
            return applications.requestGovernanceIncrease?.(
              session,
              id,
              request.body,
              action === "increase",
            );
          },
        );
    if (applications.decideGovernanceIncrease)
      routes.post(
        "/api/v1/applications/instances/:id/governance/requests/:requestId/decision",
        { bodyLimit: 8192 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id, requestId } = z
            .object({ id: z.uuid(), requestId: z.uuid() })
            .parse(request.params);
          return applications.decideGovernanceIncrease?.(
            session,
            id,
            requestId,
            request.body,
          );
        },
      );
    if (applications.withdrawGovernanceRequest)
      routes.post(
        "/api/v1/applications/instances/:id/governance/requests/:requestId/withdraw",
        { bodyLimit: 1024 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          z.strictObject({ confirm: z.literal(true) }).parse(request.body);
          const { id, requestId } = z
            .object({ id: z.uuid(), requestId: z.uuid() })
            .parse(request.params);
          return applications.withdrawGovernanceRequest?.(
            session,
            id,
            requestId,
          );
        },
      );
    if (applications.updateOrderQuota)
      routes.post(
        "/api/v1/applications/order-quota",
        { bodyLimit: 1024 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          return applications.updateOrderQuota?.(session, request.body);
        },
      );
    routes.post("/api/v1/applications/templates", async (request, reply) => {
      const session = sessions.get(request);
      if (!session) return reply.code(401).send();
      return applications.publish(session, request.body);
    });
    routes.post(
      "/api/v1/applications/templates/:id/retire",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        const { id } = z.object({ id: z.uuid() }).parse(request.params);
        return applications.retire(session, id, request.body);
      },
    );
    if (applications.deleteTemplate)
      routes.post(
        "/api/v1/applications/templates/:id/delete",
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const { id } = z.object({ id: z.uuid() }).parse(request.params);
          return applications.deleteTemplate?.(session, id, request.body);
        },
      );
    routes.get("/api/v1/applications/instances", async (request, reply) => {
      const session = sessions.get(request);
      if (!session) return reply.code(401).send();
      return {
        instances: await applications.listInstances(session),
        orderDecisionEnabled: Boolean(applications.decideOrder),
        executionDelegationEnabled:
          (stateBackendsAvailable ||
            applications.executionCapabilities?.().federatedExecutionEnabled ===
              true) &&
          Boolean(applications.configureExecution),
        executionLifecycleEnabled: Boolean(
          applications.executionLifecycle && applications.upgradeExecution,
        ),
        upgradesEnabled: Boolean(
          applications.upgradeContext && applications.requestUpgrade,
        ),
        orderDeletionEnabled: Boolean(applications.deleteOrder),
        execution: applications.executionCapabilities?.() ?? {
          planEnabled: false,
          applyEnabled: false,
        },
        planJobsEnabled: Boolean(
          applications.listJobs && applications.prepareJob,
        ),
      };
    });
    routes.delete(
      "/api/v1/applications/instances/:id",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.deleteOrder)
          return reply
            .code(503)
            .send({ error: "application_deletions_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        const input = z
          .union([
            z.strictObject({ confirmDeletion: z.literal(true) }),
            z.strictObject({ confirmArchive: z.literal(true) }),
          ])
          .parse(request.body);
        return applications.deleteOrder(session, id, input);
      },
    );
    routes.post("/api/v1/applications/instances", async (request, reply) => {
      const session = sessions.get(request);
      if (!session) return reply.code(401).send();
      return applications.order(session, request.body);
    });
    routes.post(
      "/api/v1/applications/instances/:id/decision",
      { bodyLimit: 8192 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.decideOrder)
          return reply
            .code(503)
            .send({ error: "application_decisions_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        const input = applicationOrderDecisionSchema.parse(request.body);
        return applications.decideOrder(session, id, input);
      },
    );
    routes.post(
      "/api/v1/applications/instances/:id/plan-input",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        const { id } = z.object({ id: z.uuid() }).parse(request.params);
        z.strictObject({}).parse(request.body);
        return applications.preparePlanInput(session, id);
      },
    );
    routes.post(
      "/api/v1/applications/instances/:id/plan",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.startPlan)
          return reply
            .code(503)
            .send({ error: "application_dispatch_disabled" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        const input = z
          .strictObject({
            idempotencyKey: z.uuid(),
            purpose: applicationPlanPurposeSchema.optional(),
          })
          .parse(request.body);
        return reply
          .code(202)
          .send(await applications.startPlan(session, id, input));
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/retry-apply",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.retryApply)
          return reply
            .code(503)
            .send({ error: "application_dispatch_disabled" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        const input = z
          .strictObject({ idempotencyKey: z.uuid() })
          .parse(request.body);
        return reply
          .code(202)
          .send(await applications.retryApply(session, id, input));
      },
    );
    routes.get(
      "/api/v1/applications/jobs/:id/preview",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.previewPlan)
          return reply
            .code(503)
            .send({ error: "application_preview_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.previewPlan(session, id);
      },
    );
    routes.get(
      "/api/v1/applications/jobs/:id/output",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.outputJob)
          return reply
            .code(503)
            .send({ error: "application_output_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        const initial = await applications.outputJob(session, id);
        if (!request.headers.accept?.includes("application/x-ndjson"))
          return initial;
        const owner = `${session.tenantId}:${session.userId}`;
        const count = outputStreams.get(owner) ?? 0;
        if (count >= 8)
          return reply
            .code(429)
            .header("Retry-After", "2")
            .send({ error: "application_output_stream_limit" });
        outputStreams.set(owner, count + 1);
        reply.raw.once("close", () => {
          const remaining = (outputStreams.get(owner) ?? 1) - 1;
          if (remaining) outputStreams.set(owner, remaining);
          else outputStreams.delete(owner);
        });
        sendPlanOutput(
          reply,
          initial,
          async () => {
            const token = cookie(request, "__Host-lzc-session");
            const current = token
              ? await auth.store.resolveSession(token)
              : null;
            if (
              !current ||
              current.id !== session.id ||
              current.tenantId !== session.tenantId ||
              current.userId !== session.userId
            )
              throw new CredentialError(401, "authentication_required");
            try {
              return await applications.outputJob!(current, id);
            } catch (error) {
              if (
                error instanceof ApplicationError &&
                [403, 404].includes(error.status)
              )
                throw new CredentialError(403, "plan_not_found");
              throw error;
            }
          },
          applications.waitForOutput
            ? (signal) => applications.waitForOutput!(id, signal)
            : undefined,
        );
        return reply;
      },
    );
    routes.get(
      "/api/v1/applications/jobs/:id/recovery-diagnosis",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.diagnoseRecovery)
          return reply
            .code(503)
            .send({ error: "application_recovery_diagnosis_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.diagnoseRecovery(session, id);
      },
    );
    routes.get(
      "/api/v1/applications/jobs/:id/state-recovery",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.latestStateRecovery)
          return reply
            .code(503)
            .send({ error: "application_state_recovery_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.latestStateRecovery(session, id);
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/state-recovery",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.requestStateRecovery)
          return reply
            .code(503)
            .send({ error: "application_state_recovery_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.requestStateRecovery(session, id, request.body);
      },
    );
    routes.get(
      "/api/v1/applications/state-recoveries/:id",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.getStateRecovery)
          return reply
            .code(503)
            .send({ error: "application_state_recovery_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.getStateRecovery(session, id);
      },
    );
    for (const action of ["assess", "commit", "inspect"] as const)
      routes.post(
        `/api/v1/applications/state-recoveries/:id/${action}`,
        { bodyLimit: 2048 },
        async (request, reply) => {
          const session = sessions.get(request);
          if (!session) return reply.code(401).send();
          const method =
            action === "assess"
              ? applications.assessStateRecovery
              : action === "inspect"
                ? applications.inspectStateRecovery
                : applications.commitStateRecovery;
          if (!method)
            return reply
              .code(503)
              .send({ error: "application_state_recovery_unavailable" });
          const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
          if (action === "assess")
            z.strictObject({
              confirmReadOnlyAssessment: z.literal(true),
            }).parse(request.body);
          if (action === "inspect") z.strictObject({}).parse(request.body);
          return method.call(applications, session, id, request.body);
        },
      );
    routes.post(
      "/api/v1/applications/jobs/:id/complete-interrupted-plan",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.completeInterruptedPlan)
          return reply
            .code(503)
            .send({ error: "application_plan_recovery_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.completeInterruptedPlan(
          session,
          id,
          applicationInterruptedPlanRequestSchema.parse(request.body),
        );
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/check-runner-start",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.checkRunnerStart)
          return reply
            .code(503)
            .send({ error: "application_runner_start_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.checkRunnerStart(
          session,
          id,
          applicationRunnerStartCheckRequestSchema.parse(request.body),
        );
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/inspect-interrupted-apply",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.inspectInterruptedApply)
          return reply
            .code(503)
            .send({ error: "application_apply_recovery_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.inspectInterruptedApply(
          session,
          id,
          applicationInterruptedApplyRequestSchema.parse(request.body),
        );
      },
    );
    routes.get(
      "/api/v1/applications/jobs/:id/recovery-review",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.recoveryReviewContext)
          return reply
            .code(503)
            .send({ error: "application_recovery_review_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.recoveryReviewContext(session, id);
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/recovery-review",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.recordRecoveryReview)
          return reply
            .code(503)
            .send({ error: "application_recovery_review_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.recordRecoveryReview(
          session,
          id,
          applicationRecoveryReviewRequestSchema.parse(request.body),
        );
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/recovery-replan/check",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.checkRecoveryReplan)
          return reply
            .code(503)
            .send({ error: "application_recovery_replan_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        z.strictObject({}).parse(request.body);
        return applications.checkRecoveryReplan(session, id);
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/recovery-replan",
      { bodyLimit: 16384 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.approveRecoveryReplan)
          return reply
            .code(503)
            .send({ error: "application_recovery_replan_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.approveRecoveryReplan(
          session,
          id,
          applicationRecoveryReplanRequestSchema.parse(request.body),
        );
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/apply",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.startApply)
          return reply.code(503).send({ error: "application_apply_disabled" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        const input = z
          .strictObject({
            artifactSha256: z.string().regex(/^[0-9a-f]{64}$/),
            confirmDestroy: z.literal(true).optional(),
            instanceId: z.uuid().optional(),
          })
          .parse(request.body);
        return reply
          .code(202)
          .send(await applications.startApply(session, id, input));
      },
    );
    routes.post(
      "/api/v1/applications/instances/:id/jobs",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.prepareJob)
          return reply
            .code(503)
            .send({ error: "application_jobs_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.prepareJob(session, id, request.body);
      },
    );
    routes.get(
      "/api/v1/applications/instances/:id/jobs",
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.listJobs)
          return reply
            .code(503)
            .send({ error: "application_jobs_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return { jobs: await applications.listJobs(session, id) };
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/credential-grant/revoke",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.revokeJobGrant)
          return reply
            .code(503)
            .send({ error: "application_jobs_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.revokeJobGrant(session, id, request.body);
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/backend-approval",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.approveJobBackend)
          return reply
            .code(503)
            .send({ error: "application_jobs_unavailable" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        return applications.approveJobBackend(session, id, request.body);
      },
    );
    routes.post(
      "/api/v1/applications/jobs/:id/dispatch",
      { bodyLimit: 1024 },
      async (request, reply) => {
        const session = sessions.get(request);
        if (!session) return reply.code(401).send();
        if (!applications.dispatchJob)
          return reply
            .code(503)
            .send({ error: "application_dispatch_disabled" });
        const { id } = z.strictObject({ id: z.uuid() }).parse(request.params);
        const input = z
          .strictObject({ confirmPlan: z.literal(true) })
          .parse(request.body);
        return reply
          .code(202)
          .send(await applications.dispatchJob(session, id, input));
      },
    );
  });
}
