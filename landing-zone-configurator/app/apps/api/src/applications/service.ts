import { createHash, randomBytes, randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import {
  type ApplicationInstance,
  type AppliedPlatformSource,
  applicationExecutionCurrentRevision,
  applicationExecutionNativeOverrides,
  applicationExecutionProfiles,
  applicationExecutionRevisionSchema,
  applicationExpiryReasonSchema,
  applicationGovernanceDecisionSchema,
  applicationGovernanceIncreaseSchema,
  applicationGovernanceStateSchema,
  applicationInstanceSchema,
  applicationOrderDecisionSchema,
  applicationOrderQuotaSchema,
  applicationOrderQuotaUpdateSchema,
  applicationPlanJobSchema,
  applicationPlanPreview,
  applicationPlanPurposeSchema,
  applicationRecoveryDiagnosisSchema,
  applicationRecoveryReviewContextSchema,
  applicationRecoveryReviewRequestSchema,
  applicationRecoveryReviewSchema,
  applicationTemplateUpgradeRequestSchema,
  applicationUpgradePolicyRefreshRequestSchema,
  applicationUpgradeWithdrawalRequestSchema,
  appliedPlatformSourceSchema,
  classifyApplicationUpgradePlan,
  planResultSchema,
  runnerArtifactSchema,
  s3BackendDescriptorSchema,
  s3RunnerBackendSchema,
  summarizePlan,
  verifyFederatedState,
} from "@lzc/contracts";
import {
  applicationAcceleratorRevisionSchema,
  applicationOrderSchema,
  applicationPlanScopeIssues,
  applicationPublicationSchema,
  assertBoundedJson,
  compileApplicationPlan,
  objectValue,
  type PublishedProjectTemplate,
  platformContractSchema,
  publishedProjectTemplateSchema,
  resolveApplicationOrder,
  serializeTfvars,
  unknownApplicationPermissions,
  validateApplicationPublication,
} from "@lzc/domain";
import type pg from "pg";
import { z } from "zod";
import type { Session } from "../auth/store.js";
import { tokenHash } from "../auth/store.js";
import type { PostgresCredentialProfiles } from "../credentials/profiles.js";
import type { CredentialSecrets } from "../credentials/secrets.js";
import type { PlanRunner } from "../plans/cloud-foundry.js";
import { type ArtifactCrypto, canonicalBase64 } from "../plans/crypto.js";
import { canonicalJson, sha256 } from "../plans/execution.js";
import type { Plans } from "../plans/service.js";
import { withTenant } from "../storage/database.js";
import {
  applicationExecutionUpgradeSchema,
  availableApplicationExecutionContext,
  readApplicationExecutionContext,
  supportsApplicationExecution,
} from "./execution-lifecycle.js";
import {
  type FederatedApplicationState,
  federatedApplicationContext,
} from "./federated-state.js";
import { applicationGovernanceProject } from "./governance-monitor.js";
import { applicationPlanOnlyReduces } from "./governance-plan.js";
import { inspectInterruptedApply } from "./interrupted-apply.js";
import { completeInterruptedPlan } from "./interrupted-plan.js";
import {
  approveRecoveryReplan,
  checkRecoveryReplan,
  type RecoveryReplanBackends,
} from "./recovery-replan.js";
import { prepareApplyRetryRecovery } from "./retry-apply.js";
import { checkRunnerStart } from "./runner-start.js";
import {
  ApplicationStateRecoveries,
  StateRecoveryError,
} from "./state-recovery.js";
import {
  ApplicationUpgradeError,
  applicationPlatformUpgradeEdgeSchema,
  applicationPlatformUpgradeRequestSchema,
  applicationUpgradeApprovalRequestSchema,
  applicationUpgradeContextSchema,
  applicationUpgradeEdgeSchema,
  enrichApplicationUpgradeContext,
  previewApplicationPlatformUpgrade,
  previewApplicationUpgrade,
  publishApplicationPlatformUpgradeEdgeSchema,
  publishApplicationUpgradeEdgeSchema,
  readApplicationUpgradeContext,
} from "./upgrades.js";

export class ApplicationError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

function requireSeparateInitialOwner(
  template: PublishedProjectTemplate["template"],
  email?: string,
) {
  if (
    email &&
    template.accessProfile?.mode === "granular" &&
    template.accessProfile.initialOwnerEmail.toLowerCase() ===
      email.toLowerCase()
  )
    throw new ApplicationError(409, "application_initial_owner_conflict");
}

export const applicationRunnerPackageSchema = z.strictObject({
  runnerPackageId: z.uuid(),
  acceleratorRevision: applicationExecutionRevisionSchema,
  providerLockSha256: z.literal(
    "d40debbff204aee590c2a76d09f6ad3234643329b438fd5c6497de60687f6fa5",
  ),
});

type VersionRow = {
  id: string;
  tenant_id: string;
  template_id: string;
  version: number;
  published_by: string;
  published_at: Date;
  retired_at?: Date | null;
  can_delete?: boolean;
  platform_retiring?: boolean;
  deployment_policy: NonNullable<ApplicationInstance["deploymentPolicy"]>;
  accelerator_revision: string;
  document: unknown;
  platform_revision: string | null;
  target_key: string | null;
  allowed_group_ids?: string[];
};

type ContractRow = {
  document: unknown;
  approved_by: string;
  approved_at: Date;
  source?: unknown;
  presentation?: unknown;
};

const contractPresentationSchema = z.object({
  configurationName: z.string().min(1).max(256),
  configurationRevision: z.string().max(128).nullable(),
  appliedAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value).toISOString()),
});

const contractSelection = `SELECT contracts.*,CASE WHEN source.revision IS NULL THEN NULL ELSE jsonb_build_object(
 'applyRunId',source.apply_run_id,'stateKey',source.state_key,'stateVersion',source.state_version::text,
 'contractRevision',source.source_contract_revision,'documentSha256',source.document_sha256) END AS source
 FROM lzc.application_platform_contracts contracts LEFT JOIN lzc.application_platform_sources source
 ON source.tenant_id=contracts.tenant_id AND source.revision=contracts.revision`;

function contract(row: ContractRow) {
  return {
    document: platformContractSchema.parse(row.document),
    approvedBy: row.approved_by,
    approvedAt: row.approved_at.toISOString(),
    ...(row.presentation
      ? { presentation: contractPresentationSchema.parse(row.presentation) }
      : {}),
    ...(row.source
      ? { source: appliedPlatformSourceSchema.parse(row.source) }
      : {}),
  };
}

type InstanceRow = {
  namespaceAccess?: ApplicationInstance["namespaceAccess"];
  namespace_ref?: [string, string];
  namespace_phase?: ApplicationInstance["namespacePhase"];
  lifetime_deletion_accepted: boolean;
  id: string;
  tenant_id: string;
  version_id: string;
  deployment_policy: NonNullable<ApplicationInstance["deploymentPolicy"]>;
  requested_by: string;
  idempotency_key: string;
  name: string;
  parameters: Record<string, unknown>;
  resolved_settings: Record<string, unknown>;
  qualification_blockers: string[];
  created_at: Date;
  matches?: boolean;
  decision?: "approved" | "rejected" | null;
  decided_by?: string;
  decided_at?: Date;
  reason?: string;
  can_delete?: boolean;
  can_archive?: boolean;
  execution_configured?: boolean;
  governance_configured?: boolean;
  portal_available?: boolean;
  deployed?: boolean;
  deleted_at?: Date | null;
};

function version(row: VersionRow): PublishedProjectTemplate {
  return publishedProjectTemplateSchema.parse({
    id: row.id,
    tenantId: row.tenant_id,
    templateId: row.template_id,
    version: row.version,
    publishedBy: row.published_by,
    publishedAt: row.published_at.toISOString(),
    deploymentPolicy: row.deployment_policy,
    ...(row.allowed_group_ids
      ? { allowedGroupIds: row.allowed_group_ids }
      : {}),
    ...(row.retired_at ? { retiredAt: row.retired_at.toISOString() } : {}),
    ...(row.can_delete !== undefined ? { canDelete: row.can_delete } : {}),
    ...(row.platform_retiring ? { platformRetiring: true } : {}),
    acceleratorRevision: row.accelerator_revision,
    platformRevision: row.platform_revision,
    targetKey: row.target_key,
    template: row.document,
  });
}

function instance(row: InstanceRow): ApplicationInstance {
  return applicationInstanceSchema.parse({
    id: row.id,
    versionId: row.version_id,
    deploymentPolicy: row.deployment_policy,
    requestedBy: row.requested_by,
    ...(row.namespaceAccess ? { namespaceAccess: row.namespaceAccess } : {}),
    ...(row.namespace_phase ? { namespacePhase: row.namespace_phase } : {}),
    ...(row.deployed ? { deployed: true } : {}),
    ...(row.portal_available ? { portalAvailable: true } : {}),
    ...(row.governance_configured ? { governanceConfigured: true } : {}),
    ...(row.can_delete !== undefined ? { canDelete: row.can_delete } : {}),
    ...(row.can_archive !== undefined ? { canArchive: row.can_archive } : {}),
    ...(row.execution_configured !== undefined
      ? { executionConfigured: row.execution_configured }
      : {}),
    approval: row.decision
      ? {
          status: row.decision,
          decidedBy: row.decided_by,
          decidedAt: row.decided_at?.toISOString(),
          reason: row.reason,
        }
      : {
          status:
            row.deployment_policy === "direct" ? "not-required" : "pending",
        },
    name: row.name,
    parameters: row.parameters,
    settings: row.resolved_settings,
    createdAt: row.created_at.toISOString(),
    stateKey: `applications/${row.tenant_id}/${row.id}/terraform.tfstate`,
    planStatus: "blocked",
    executionEnabled: false,
    blockers: row.qualification_blockers,
  });
}

export class Applications {
  private readonly outputUpdates = new EventEmitter();
  async waitForOutput(id: string, signal: AbortSignal) {
    try {
      await once(this.outputUpdates, id, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(1000)]),
      });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) throw error;
    }
  }

  constructor(
    private readonly pool: pg.Pool,
    private readonly profiles?: Pick<
      PostgresCredentialProfiles,
      "list" | "verifyForPreparation"
    > &
      Partial<Pick<PostgresCredentialProfiles, "verifyDelegated">>,
    private readonly secrets?: Pick<CredentialSecrets, "get">,
    private readonly backends?: RecoveryReplanBackends,
    private readonly dispatch?: {
      runner: PlanRunner;
      retained?: readonly PlanRunner[];
      origin: string;
    },
    private readonly artifactCrypto?: ArtifactCrypto,
    private readonly platforms?: Pick<Plans, "outputs">,
    private readonly options: {
      recoveryReviewsEnabled: boolean;
      federation?: {
        state: Pick<FederatedApplicationState, "transfer">;
        issueAssertion: (tenant: string, profile: string) => Promise<string>;
      };
      namespaces?: import("./namespaces.js").NamespaceOrders;
      governanceEnabled?: boolean;
      lifetimeRetirementEnabled?: boolean;
      projectPermissions?: (
        session: Session,
        region: "eu01" | "eu02",
      ) => Promise<string[]>;
    } = {
      recoveryReviewsEnabled: false,
    },
  ) {}

  private jobRunner(identity: string | null) {
    if (!this.dispatch)
      throw new ApplicationError(503, "application_dispatch_disabled");
    if (!identity || this.dispatch.runner.supportsArtifact?.(identity))
      return this.dispatch.runner;
    const retained = this.dispatch.retained?.find((runner) =>
      runner.supportsArtifact?.(identity),
    );
    if (!retained || retained.executionRetired)
      throw new ApplicationError(409, "application_apply_package_changed");
    return retained;
  }
  private planningRunner(identity: string | null) {
    const successor =
      identity &&
      this.dispatch?.retained?.find(
        (runner) =>
          !runner.executionRetired &&
          runner.maintenancePredecessors?.includes(identity),
      );
    return successor || this.jobRunner(identity);
  }
  executionCapabilities() {
    return {
      recoveryReviewsEnabled: this.options.recoveryReviewsEnabled,
      stateRecoveryEnabled: Boolean(
        this.dispatch?.runner.startRecovery &&
          this.dispatch.runner.isStopped &&
          this.dispatch.runner.isRecoveryStopped &&
          this.dispatch.runner.supportsAccelerator &&
          this.backends?.read &&
          this.secrets &&
          this.profiles &&
          this.artifactCrypto,
      ),
      planEnabled: Boolean(
        this.dispatch &&
          (this.options.federation || (this.backends && this.secrets)) &&
          this.profiles &&
          this.artifactCrypto,
      ),
      applyEnabled: Boolean(
        this.dispatch?.runner.preview &&
          this.dispatch.runner.supportsArtifact &&
          (this.options.federation || (this.backends && this.secrets)) &&
          this.profiles &&
          this.artifactCrypto,
      ),
      federatedExecutionEnabled: Boolean(
        this.options.federation && this.dispatch,
      ),
      delegatedExecutionEnabled: Boolean(this.dispatch),
      maintenanceEnabled: Boolean(
        this.dispatch?.runner.applicationMaintenanceEnabled &&
          this.dispatch.runner.preview &&
          this.dispatch.runner.supportsArtifact &&
          (this.options.federation || (this.backends && this.secrets)) &&
          this.profiles &&
          this.artifactCrypto,
      ),
      acceleratorRevision: this.dispatch
        ? (this.dispatch.runner.acceleratorCommit ??
          "c4b43c36af198985980b17626c48d357795e3fbd")
        : null,
    };
  }

  private stateRecoveries() {
    if (
      !this.dispatch?.runner.startRecovery ||
      !this.backends?.read ||
      !this.profiles ||
      !this.secrets ||
      !this.artifactCrypto
    )
      throw new StateRecoveryError(
        503,
        "application_state_recovery_unavailable",
      );
    return new ApplicationStateRecoveries({
      pool: this.pool,
      profiles: this.profiles,
      secrets: this.secrets,
      backends: { read: this.backends.read },
      runner: this.dispatch.runner,
      crypto: this.artifactCrypto,
      origin: this.dispatch.origin,
    });
  }
  latestStateRecovery(session: Session, jobId: string) {
    return this.stateRecoveries().latest(session, jobId);
  }
  getStateRecovery(session: Session, id: string) {
    return this.stateRecoveries().get(session, id);
  }
  requestStateRecovery(session: Session, jobId: string, input: unknown) {
    return this.stateRecoveries().request(session, jobId, input);
  }
  assessStateRecovery(session: Session, id: string) {
    return this.stateRecoveries().assess(session, id);
  }
  inspectStateRecovery(session: Session, id: string) {
    return this.stateRecoveries().inspect(session, id);
  }
  commitStateRecovery(session: Session, id: string, input: unknown) {
    return this.stateRecoveries().commit(session, id, input);
  }
  stateRecoveryInput(ticket: string, binding: unknown) {
    return this.stateRecoveries().input(ticket, binding);
  }
  stateRecoveryFence(ticket: string, binding: unknown, input: unknown) {
    return this.stateRecoveries().fence(ticket, binding, input);
  }
  stateRecoveryResult(ticket: string, binding: unknown, input: unknown) {
    return this.stateRecoveries().result(ticket, binding, input);
  }

  listExecutionBindings(session: Session) {
    return this.work(session, "read", async (client) => {
      const rows = await client.query<{
        id: string;
        platform_revision: string;
        backend_id: string;
        delegated_by: string;
      }>(
        "SELECT id,platform_revision,backend_id,delegated_by FROM lzc.application_execution_delegations WHERE revoked_at IS NULL ORDER BY created_at DESC",
      );
      return rows.rows.map((row) => ({
        id: row.id,
        platformRevision: row.platform_revision,
        backendId: row.backend_id,
        configuredBy: row.delegated_by,
      }));
    });
  }

  async configureExecution(session: Session, revision: string, input: unknown) {
    z.uuid().parse(revision);
    if (
      this.options.federation &&
      z.object({ enabled: z.literal(true) }).safeParse(input).success
    ) {
      z.strictObject({
        enabled: z.literal(true),
        confirmExecution: z.literal(true),
      }).parse(input);
      if (!this.platforms || !this.profiles)
        throw new ApplicationError(503, "application_execution_unavailable");
      const source = await this.work(
        session,
        "publish",
        async (client) =>
          (
            await client.query<{
              apply_run_id: string;
              credential_profile_id: string;
              organization_id: string;
            }>(
              "SELECT s.apply_run_id,c.credential_profile_id,c.organization_id FROM lzc.application_platform_sources s JOIN lzc.application_platform_contracts c USING(tenant_id,revision) WHERE c.revision=$1 AND c.approved_by=$2 AND c.tenant_id=$3",
              [revision, session.userId, session.tenantId],
            )
          ).rows[0],
      );
      if (!source) throw new ApplicationError(403, "application_access_denied");
      const verified = await this.profiles.verifyForPreparation(
        session,
        source.credential_profile_id,
        source.organization_id,
      );
      if (
        verified.check.status !== "passed" ||
        verified.check.organizationId !== source.organization_id ||
        verified.keyId !== "wif:" + source.credential_profile_id ||
        verified.version !== 1
      )
        throw new ApplicationError(409, "application_credential_changed");
      const { managementBucket } = await this.platforms.outputs(
        session,
        source.apply_run_id,
        true,
      );
      if (!managementBucket)
        throw new ApplicationError(409, "application_execution_unavailable");
      const descriptor = s3BackendDescriptorSchema.parse({
        bucket: managementBucket,
        endpoint: "https://object.storage.eu01.onstackit.cloud",
        region: "eu01",
        key: "terraform.tfstate",
        useLockfile: true,
      });
      return this.work(session, "publish", async (client) => {
        const { rows } = await client.query<{ id: string }>(
          "SELECT lzc_auth.configure_native_application($1,$2,$3) AS id",
          [session.id, revision, JSON.stringify(descriptor)],
        );
        return {
          id: rows[0]?.id ?? null,
          platformRevision: revision,
          enabled: true,
        };
      });
    }
    const request = z
      .discriminatedUnion("enabled", [
        z.strictObject({
          enabled: z.literal(true),
          stateBackendId: z.uuid(),
          confirmExecution: z.literal(true),
        }),
        z.strictObject({
          enabled: z.literal(false),
          confirmRevocation: z.literal(true),
        }),
      ])
      .parse(input);
    if (request.enabled)
      await this.verifyExecutionSetup(
        session,
        revision,
        request.stateBackendId,
      );
    return this.work(session, "publish", async (client) => {
      const row = (
        await client.query<{ id: string | null }>(
          "SELECT lzc_auth.configure_application_execution($1,$2,$3,$4) AS id",
          [
            session.id,
            revision,
            request.enabled ? request.stateBackendId : null,
            !request.enabled,
          ],
        )
      ).rows[0];
      return {
        id: row?.id ?? null,
        platformRevision: revision,
        enabled: request.enabled,
      };
    });
  }

  private async verifyExecutionSetup(
    session: Session,
    revision: string,
    stateBackendId: string,
  ) {
    const backends = this.backends;
    if (!this.profiles || !backends)
      throw new ApplicationError(503, "application_execution_unavailable");
    const contract = await this.work(session, "publish", async (client) => {
      const contract = (
        await client.query<{
          credential_profile_id: string;
          credential_version: number;
          credential_key_id: string;
          organization_id: string;
        }>(
          "SELECT credential_profile_id,credential_version,credential_key_id,organization_id FROM lzc.application_platform_contracts WHERE revision=$1 AND approved_by=$2",
          [revision, session.userId],
        )
      ).rows[0];
      if (!contract)
        throw new ApplicationError(403, "application_access_denied");
      await backends.runner(client, session, stateBackendId);
      return contract;
    });
    const verified = await this.profiles.verifyForPreparation(
      session,
      contract.credential_profile_id,
      contract.organization_id,
    );
    if (
      verified.check.status !== "passed" ||
      verified.check.organizationId !== contract.organization_id ||
      verified.version !== contract.credential_version ||
      verified.keyId !== contract.credential_key_id
    )
      throw new ApplicationError(409, "application_credential_changed");
  }

  private async jobQuery<Row extends pg.QueryResultRow>(
    client: pg.PoolClient,
    session: Session,
    jobId: string,
    sql: string,
    values: unknown[],
    operation: string,
    payload: Record<string, unknown> = {},
  ) {
    const delegated = (
      await client.query(
        "SELECT 1 FROM lzc.application_job_delegations WHERE job_id=$1 AND tenant_id=$2",
        [jobId, session.tenantId],
      )
    ).rowCount;
    if (!delegated) return client.query<Row>(sql, values);
    const response = await client.query<{ result: Record<string, unknown> }>(
      "SELECT lzc_auth.delegated_application_operation($1,$2,$3,$4::jsonb) AS result",
      [session.id, jobId, operation, JSON.stringify(payload)],
    );
    return {
      ...response,
      rows: response.rows.map(({ result }) => {
        for (const field of ["claimed_at", "expires_at"])
          if (typeof result[field] === "string")
            result[field] = new Date(result[field]);
        return result as Row;
      }),
    };
  }

  private work<T>(
    session: Session,
    action: "read" | "publish" | "order",
    task: (client: pg.PoolClient) => Promise<T>,
  ) {
    return withTenant(this.pool, session, async (client) => {
      await client.query("SELECT lzc_auth.authorize_application($1,$2,$3)", [
        session.id,
        session.tenantId,
        action,
      ]);
      return task(client);
    });
  }

  listTemplates(session: Session) {
    return this.work(session, "read", async (client) => {
      const result = await client.query<VersionRow>(
        "SELECT v.*,r.retired_at,lzc.application_template_deletable(v.id) AS can_delete,lzc_auth.application_platform_retiring(v.platform_revision) AS platform_retiring,ARRAY(SELECT access.group_id FROM lzc.application_template_groups access WHERE access.tenant_id=v.tenant_id AND access.version_id=v.id ORDER BY access.group_id) AS allowed_group_ids FROM lzc.application_template_versions v LEFT JOIN lzc.application_template_retirements r ON r.tenant_id=v.tenant_id AND r.version_id=v.id WHERE NOT EXISTS(SELECT 1 FROM lzc.application_template_deletions d WHERE d.tenant_id=v.tenant_id AND d.version_id=v.id) AND (r.version_id IS NULL OR lzc.application_role('platform-engineer')) ORDER BY v.published_at DESC,v.id DESC LIMIT 200",
      );
      return result.rows.map(version);
    });
  }

  private async lockVersion(
    client: pg.PoolClient,
    session: Session,
    versionId: string,
  ) {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      `application-availability:${session.tenantId}:${versionId}`,
    ]);
    const deleted = await client.query(
      "SELECT 1 FROM lzc.application_template_deletions WHERE tenant_id=$1 AND version_id=$2",
      [session.tenantId, versionId],
    );
    if (deleted.rowCount)
      throw new ApplicationError(404, "template_version_not_found");
  }

  deleteTemplate(session: Session, versionId: string, input: unknown) {
    z.uuid().parse(versionId);
    assertBoundedJson(input);
    z.strictObject({ confirmDeletion: z.literal(true) }).parse(input);
    return this.work(session, "publish", async (client) => {
      const result = await client.query<{ deleted_at: Date }>(
        "SELECT (lzc_auth.delete_application_template($1,$2)).deleted_at",
        [session.id, versionId],
      );
      const receipt = result.rows[0];
      if (!receipt) throw new ApplicationError(503, "template_deletion_failed");
      return { versionId, deletedAt: receipt.deleted_at.toISOString() };
    });
  }

  listGroups(session: Session) {
    return this.work(session, "read", async (client) => {
      const groups = await client.query<{
        id: string;
        name: string;
        is_default: boolean;
        member_ids: string[];
      }>(
        "SELECT groups.id,groups.name,groups.is_default,ARRAY(SELECT member.user_id FROM lzc.application_group_members member WHERE member.tenant_id=groups.tenant_id AND member.group_id=groups.id ORDER BY member.user_id) AS member_ids FROM lzc.application_groups groups ORDER BY groups.is_default DESC,groups.name,groups.id LIMIT 100",
      );
      const overview = (
        await client.query<{
          overview: {
            members: {
              userId: string;
              login: string | null;
              roles: string[];
            }[];
          };
        }>("SELECT lzc_auth.organisation_overview($1) AS overview", [
          session.id,
        ])
      ).rows[0]?.overview;
      const emails = await client.query<{ user_id: string; email: string }>(
        "SELECT user_id,email FROM lzc_auth.application_group_member_emails($1,$2)",
        [session.id, session.tenantId],
      );
      const memberEmails = new Map(
        emails.rows.map((row) => [row.user_id, row.email]),
      );
      return {
        groups: groups.rows.map((row) => ({
          id: row.id,
          name: row.name,
          isDefault: row.is_default,
          memberIds: row.member_ids,
        })),
        members: (overview?.members ?? []).map((member) => ({
          ...member,
          email: memberEmails.get(member.userId) ?? null,
        })),
      };
    });
  }

  createGroup(session: Session, input: unknown) {
    const request = z
      .strictObject({ name: z.string().trim().min(1).max(80) })
      .parse(input);
    return this.work(session, "publish", async (client) => {
      const row = (
        await client.query<{ id: string }>(
          "SELECT lzc_auth.create_application_group($1,$2,$3) AS id",
          [session.id, session.tenantId, request.name],
        )
      ).rows[0];
      if (!row)
        throw new ApplicationError(503, "application_group_creation_failed");
      return { id: row.id };
    });
  }

  deleteGroup(session: Session, groupId: string, input: unknown) {
    z.uuid().parse(groupId);
    z.strictObject({ confirmDeletion: z.literal(true) }).parse(input);
    return this.work(session, "publish", async (client) => {
      try {
        await client.query(
          "SELECT lzc_auth.delete_application_group($1,$2,$3)",
          [session.id, session.tenantId, groupId],
        );
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          (error.code === "55000" || error.code === "23503")
        )
          throw new ApplicationError(409, "application_group_in_use");
        throw error;
      }
      return { id: groupId };
    });
  }

  setGroupMembers(session: Session, groupId: string, input: unknown) {
    z.uuid().parse(groupId);
    const request = z
      .strictObject({
        memberIds: z.array(z.uuid()).max(200),
        confirmMembershipChange: z.literal(true),
      })
      .parse(input);
    return this.work(session, "publish", async (client) => {
      await client.query(
        "SELECT lzc_auth.set_application_group_members($1,$2,$3,$4)",
        [session.id, session.tenantId, groupId, request.memberIds],
      );
      return { id: groupId };
    });
  }

  setTemplateGroups(session: Session, versionId: string, input: unknown) {
    z.uuid().parse(versionId);
    const request = z
      .strictObject({
        groupIds: z.array(z.uuid()).max(100),
        confirmAccessChange: z.literal(true),
      })
      .parse(input);
    return this.work(session, "publish", async (client) => {
      await client.query(
        "SELECT lzc_auth.set_application_template_groups($1,$2,$3,$4)",
        [session.id, session.tenantId, versionId, request.groupIds],
      );
      return { id: versionId };
    });
  }

  private async publicationAccess(
    client: pg.PoolClient,
    session: Session,
    row: VersionRow,
    groupIds?: string[],
  ) {
    if (groupIds !== undefined)
      await client.query(
        "SELECT lzc_auth.set_application_template_groups($1,$2,$3,$4)",
        [session.id, session.tenantId, row.id, groupIds],
      );
    const access = await client.query<{ group_id: string }>(
      "SELECT group_id FROM lzc.application_template_groups WHERE version_id=$1 ORDER BY group_id",
      [row.id],
    );
    return version({
      ...row,
      allowed_group_ids: access.rows.map((item) => item.group_id),
    });
  }

  retire(session: Session, versionId: string, input: unknown) {
    z.uuid().parse(versionId);
    assertBoundedJson(input);
    z.strictObject({ confirmRetirement: z.literal(true) }).parse(input);
    return this.work(session, "publish", async (client) => {
      await this.lockVersion(client, session, versionId);
      const published = await client.query(
        "SELECT id FROM lzc.application_template_versions WHERE id=$1",
        [versionId],
      );
      if (published.rowCount !== 1)
        throw new ApplicationError(404, "template_version_not_found");
      await client.query(
        "INSERT INTO lzc.application_template_retirements(tenant_id,version_id,retired_by) VALUES($1,$2,$3) ON CONFLICT(tenant_id,version_id) DO NOTHING",
        [session.tenantId, versionId, session.userId],
      );
      const result = await client.query<{
        retired_at: Date;
        retired_by: string;
      }>(
        "SELECT retired_at,retired_by FROM lzc.application_template_retirements WHERE tenant_id=$1 AND version_id=$2",
        [session.tenantId, versionId],
      );
      const receipt = result.rows[0];
      if (!receipt)
        throw new ApplicationError(503, "template_retirement_failed");
      return {
        versionId,
        retiredAt: receipt.retired_at.toISOString(),
        retiredBy: receipt.retired_by,
      };
    });
  }

  listPlatformContracts(session: Session) {
    return this.work(session, "read", async (client) => {
      const result = await client.query<ContractRow>(
        `SELECT listed.*,CASE WHEN lzc.application_role('platform-engineer') AND run.finished_at IS NOT NULL
         THEN jsonb_build_object('configurationName',coalesce(nullif(preparation.manifest#>>'{configuration,name}',''),nullif(preparation.manifest#>>'{configuration,draft,name}',''),'Plattform'),
          'configurationRevision',preparation.manifest#>>'{source,revision}','appliedAt',run.finished_at) ELSE NULL END AS presentation
         FROM (${contractSelection}) listed
         LEFT JOIN lzc.plan_runs run ON run.id=(listed.source->>'applyRunId')::uuid AND run.tenant_id=listed.tenant_id
         LEFT JOIN lzc.deployment_preparations preparation ON preparation.id=run.preparation_id AND preparation.tenant_id=listed.tenant_id
         ORDER BY listed.approved_at DESC,listed.revision DESC LIMIT 200`,
      );
      return result.rows.map(contract);
    });
  }

  appliedPlatformsEnabled() {
    return Boolean(this.platforms);
  }

  listAppliedPlatforms(session: Session, applyRunId?: string) {
    if (!this.platforms)
      throw new ApplicationError(
        503,
        "application_applied_platforms_unavailable",
      );
    if (applyRunId) z.uuid().parse(applyRunId);
    return this.work(session, "publish", async (client) => {
      const result = await client.query<{
        id: string;
        state_key: string;
        state_version: string;
        organization_id: string;
        finished_at: Date;
        configuration_name: string;
        configuration_id: string | null;
        configuration_revision: string | null;
      }>(
        "SELECT run.id,run.state_key,state.version::text AS state_version,preparation.manifest->'organization'->>'id' AS organization_id,run.finished_at,coalesce(nullif(preparation.manifest#>>'{configuration,name}',''),nullif(preparation.manifest#>>'{configuration,draft,name}',''),'Plattform') AS configuration_name,preparation.manifest#>>'{source,configurationId}' AS configuration_id,preparation.manifest#>>'{source,revision}' AS configuration_revision FROM lzc.plan_runs run JOIN lzc.platform_states state ON state.state_key=run.state_key JOIN lzc.deployment_preparations preparation ON preparation.id=run.preparation_id JOIN lzc.tenants tenant ON tenant.id=run.tenant_id WHERE run.operation='apply' AND run.status='succeeded' AND run.finished_at IS NOT NULL AND run.applied_state_version=state.version AND state.lock_run_id IS NULL AND tenant.organization_verified AND tenant.archived_at IS NULL AND tenant.organization_id::text=preparation.manifest->'organization'->>'id' AND EXISTS(SELECT 1 FROM lzc.stackit_organization_access access JOIN lzc.stackit_identities identity ON identity.user_id=access.user_id WHERE access.tenant_id=run.tenant_id AND access.user_id=lzc.current_user_id() AND access.organization_id=tenant.organization_id AND access.valid_until>now() AND identity.revoked_at IS NULL AND identity.valid_until>now() AND access.verified_at>=identity.verified_at) AND ($1::uuid IS NULL OR run.id=$1) ORDER BY run.finished_at DESC,run.id DESC LIMIT 100",
        [applyRunId ?? null],
      );
      return result.rows.map((row) => ({
        id: row.id,
        stateKey: row.state_key,
        stateVersion: row.state_version,
        organizationId: row.organization_id,
        finishedAt: row.finished_at.toISOString(),
        configurationName: row.configuration_name,
        configurationId: row.configuration_id,
        configurationRevision: row.configuration_revision,
      }));
    });
  }

  async previewAppliedPlatform(session: Session, applyRunId: string) {
    const candidate = (
      await this.listAppliedPlatforms(session, z.uuid().parse(applyRunId))
    )[0];
    if (!candidate || !this.platforms)
      throw new ApplicationError(
        404,
        "application_platform_source_unavailable",
      );
    await this.work(session, "publish", (client) =>
      this.publisherProof(client, session, candidate.organizationId),
    );
    let exported: Awaited<ReturnType<Plans["outputs"]>>;
    try {
      exported = await this.platforms.outputs(session, applyRunId, true);
    } catch {
      throw new ApplicationError(
        409,
        "application_platform_source_unavailable",
      );
    }
    const document = platformContractSchema.parse(
      exported.applicationPlatformContract,
    );
    const source = appliedPlatformSourceSchema.parse(exported.source);
    if (
      document.tenant_id !== session.tenantId ||
      document.organization_id !== candidate.organizationId ||
      source.applyRunId !== candidate.id ||
      source.stateKey !== candidate.stateKey ||
      source.stateVersion !== candidate.stateVersion ||
      source.contractRevision !== document.revision ||
      source.documentSha256 !== sha256(canonicalJson(document))
    )
      throw new ApplicationError(409, "application_platform_source_changed");
    return { document, source };
  }

  async approveAppliedPlatform(session: Session, input: unknown) {
    const request = z
      .strictObject({
        source: appliedPlatformSourceSchema,
        confirmApproval: z.literal(true),
        credentialProfileId: z.uuid().optional(),
      })
      .parse(input);
    const current = await this.previewAppliedPlatform(
      session,
      request.source.applyRunId,
    );
    if (canonicalJson(current.source) !== canonicalJson(request.source))
      throw new ApplicationError(409, "application_platform_source_changed");
    return this.approvePlatformContract(
      session,
      {
        schema_version: current.document.schema_version,
        organization_id: current.document.organization_id,
        targets: current.document.targets,
        confirmApproval: true,
        ...(request.credentialProfileId
          ? { credentialProfileId: request.credentialProfileId }
          : {}),
      },
      current.source,
    );
  }

  private async publisherProof(
    client: pg.PoolClient,
    session: Session,
    organizationId: string,
  ) {
    const proof = await client.query(
      "SELECT 1 FROM lzc.stackit_identities i JOIN lzc.tenants t ON t.id=$2 WHERE i.user_id=$1 AND i.issuer='https://accounts.stackit.cloud' AND i.revoked_at IS NULL AND i.valid_until>now() AND t.organization_id=$3 AND t.archived_at IS NULL",
      [session.userId, session.tenantId, organizationId],
    );
    if (proof.rowCount !== 1)
      throw new ApplicationError(
        403,
        "verified_platform_organization_required",
      );
  }

  async approvePlatformContract(
    session: Session,
    input: unknown,
    source?: AppliedPlatformSource,
  ) {
    assertBoundedJson(input);
    const request = platformContractSchema
      .omit({ tenant_id: true, revision: true })
      .extend({
        confirmApproval: z.literal(true),
        credentialProfileId: z.uuid().optional(),
      })
      .parse(input);
    await this.work(session, "publish", (client) =>
      this.publisherProof(client, session, request.organization_id),
    );
    if (!this.profiles)
      throw new ApplicationError(
        503,
        "application_technical_access_unavailable",
      );
    const stored = (await this.profiles.list(session)).filter((profile) =>
      this.options.federation
        ? Boolean(source) &&
          profile.state === "federation_pending" &&
          profile.keyId === null
        : profile.state === "stored",
    );
    const profile = request.credentialProfileId
      ? stored.find((item) => item.id === request.credentialProfileId)
      : stored.length === 1
        ? stored[0]
        : undefined;
    if (!profile)
      throw new ApplicationError(409, "application_credential_required");
    const checked = await this.profiles.verifyForPreparation(
      session,
      profile.id,
      request.organization_id,
    );
    if (
      checked.check.status !== "passed" ||
      checked.check.organizationId !== request.organization_id
    )
      throw new ApplicationError(422, "application_technical_access_failed");
    if (source) {
      const current = await this.previewAppliedPlatform(
        session,
        source.applyRunId,
      );
      if (
        canonicalJson(current.source) !== canonicalJson(source) ||
        sha256(
          canonicalJson({
            schema_version: request.schema_version,
            tenant_id: session.tenantId,
            revision: source.contractRevision,
            organization_id: request.organization_id,
            targets: request.targets,
          }),
        ) !== source.documentSha256
      )
        throw new ApplicationError(409, "application_platform_source_changed");
    }
    return this.work(session, "publish", async (client) => {
      await this.publisherProof(client, session, request.organization_id);
      if (source) {
        await client
          .query(
            "SELECT 1 FROM lzc.plan_runs run JOIN lzc.platform_states state ON state.state_key=run.state_key WHERE run.id=$1 AND run.operation='apply' AND run.status='succeeded' AND run.applied_state_version=$2::bigint AND state.version=$2::bigint AND state.state_key=$3 AND state.lock_run_id IS NULL FOR SHARE OF run,state",
            [source.applyRunId, source.stateVersion, source.stateKey],
          )
          .then((result) => {
            if (result.rowCount !== 1)
              throw new ApplicationError(
                409,
                "application_platform_source_changed",
              );
          });
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
          [
            `application-platform-source:${session.tenantId}:${source.applyRunId}:${source.documentSha256}:${profile.id}:${checked.version}:${checked.keyId}`,
          ],
        );
        const existing = await client.query<ContractRow>(
          `${contractSelection} WHERE contracts.tenant_id=$1 AND source.apply_run_id=$2 AND source.document_sha256=$3 AND contracts.credential_profile_id=$4 AND contracts.credential_version=$5 AND contracts.credential_key_id=$6`,
          [
            session.tenantId,
            source.applyRunId,
            source.documentSha256,
            profile.id,
            checked.version,
            checked.keyId,
          ],
        );
        if (existing.rows[0]) return contract(existing.rows[0]);
      }
      const document = platformContractSchema.parse({
        schema_version: request.schema_version,
        tenant_id: session.tenantId,
        revision: randomUUID(),
        organization_id: request.organization_id,
        targets: request.targets,
      });
      const result = await client.query<ContractRow>(
        "INSERT INTO lzc.application_platform_contracts(revision,tenant_id,organization_id,approved_by,document,credential_profile_id,credential_version,credential_key_id,credential_checked_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",
        [
          document.revision,
          session.tenantId,
          document.organization_id,
          session.userId,
          JSON.stringify(document),
          profile.id,
          checked.version,
          checked.keyId,
          checked.check.checkedAt,
        ],
      );
      const row = result.rows[0];
      if (!row)
        throw new ApplicationError(503, "platform_contract_approval_failed");
      if (source)
        await client.query(
          "INSERT INTO lzc.application_platform_sources(revision,tenant_id,apply_run_id,state_key,state_version,source_contract_revision,document_sha256,approval_session_id,credential_profile_id,credential_version,credential_key_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
          [
            document.revision,
            session.tenantId,
            source.applyRunId,
            source.stateKey,
            source.stateVersion,
            source.contractRevision,
            source.documentSha256,
            session.id,
            profile.id,
            checked.version,
            checked.keyId,
          ],
        );
      return contract({ ...row, ...(source ? { source } : {}) });
    });
  }

  publish(session: Session, input: unknown) {
    let template: ReturnType<typeof validateApplicationPublication>;
    let binding: ReturnType<typeof applicationPublicationSchema.parse>;
    try {
      template = validateApplicationPublication(input);
      binding = applicationPublicationSchema.parse(input);
    } catch {
      throw new ApplicationError(400, "invalid_application_request");
    }
    if (template.governancePolicy && !this.options.governanceEnabled)
      throw new ApplicationError(503, "application_governance_unavailable");
    if (
      template.governancePolicy?.lifetime?.action === "retire-project" &&
      !this.options.lifetimeRetirementEnabled
    )
      throw new ApplicationError(
        503,
        "application_lifetime_automation_not_configured",
      );
    const verifyPermissions = async () => {
      if (
        template.accessProfile &&
        unknownApplicationPermissions(template.accessProfile).length
      ) {
        // Catalogue lookup may open another pool connection; authorize and release first.
        await this.work(session, "publish", async () => undefined);
        let live: string[] = [];
        try {
          live =
            (await this.options.projectPermissions?.(
              session,
              template.region,
            )) ?? [];
        } catch {
          /* Snapshot fallback remains available. */
        }
        if (unknownApplicationPermissions(template.accessProfile, live).length)
          throw new ApplicationError(400, "unknown_application_permissions");
      }
    };
    return verifyPermissions().then(() =>
      this.work(session, "publish", async (client) => {
        if (
          template.platformNamespace &&
          !(
            binding.platformRevision &&
            binding.targetKey &&
            (await this.options.namespaces?.resolve(
              client,
              session.tenantId,
              binding.platformRevision,
              binding.targetKey,
            ))
          )
        )
          throw new ApplicationError(409, "namespace_target_unavailable");
        if (binding.platformRevision && binding.targetKey) {
          const contracts = await client.query<ContractRow>(
            "SELECT * FROM lzc.application_platform_contracts WHERE revision=$1",
            [binding.platformRevision],
          );
          const row = contracts.rows[0];
          if (!row)
            throw new ApplicationError(404, "platform_contract_not_found");
          const target = contract(row).document.targets[binding.targetKey];
          if (
            !target ||
            target.region !== template.region ||
            target.corporate !== (template.kind === "corporate")
          )
            throw new ApplicationError(400, "invalid_application_target");
        }
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
          [`application-version:${session.tenantId}:${template.id}`],
        );
        const latest = await client.query<VersionRow & { matches: boolean }>(
          "SELECT *,document=$2::jsonb AND accelerator_revision=$3 AND platform_revision IS NOT DISTINCT FROM $4::uuid AND target_key IS NOT DISTINCT FROM $5::text AND deployment_policy=$6 AS matches FROM lzc.application_template_versions WHERE template_id=$1 ORDER BY version DESC LIMIT 1",
          [
            template.id,
            JSON.stringify(template),
            binding.acceleratorRevision,
            binding.platformRevision ?? null,
            binding.targetKey ?? null,
            binding.deploymentPolicy,
          ],
        );
        if (latest.rows[0]?.matches) {
          await this.lockVersion(client, session, latest.rows[0].id);
          const retired = await client.query(
            "SELECT 1 FROM lzc.application_template_retirements WHERE tenant_id=$1 AND version_id=$2",
            [session.tenantId, latest.rows[0].id],
          );
          if (retired.rowCount === 0)
            return this.publicationAccess(
              client,
              session,
              latest.rows[0],
              binding.allowedGroupIds,
            );
        }
        const result = await client.query<VersionRow>(
          "INSERT INTO lzc.application_template_versions(tenant_id,template_id,version,published_by,accelerator_revision,document,platform_revision,target_key,deployment_policy) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",
          [
            session.tenantId,
            template.id,
            (latest.rows[0]?.version ?? 0) + 1,
            session.userId,
            binding.acceleratorRevision,
            JSON.stringify(template),
            binding.platformRevision ?? null,
            binding.targetKey ?? null,
            binding.deploymentPolicy,
          ],
        );
        const row = result.rows[0];
        if (!row) throw new ApplicationError(503, "publication_failed");
        return this.publicationAccess(
          client,
          session,
          row,
          binding.allowedGroupIds,
        );
      }),
    );
  }

  private async instanceWithExecution(client: pg.PoolClient, row: InstanceRow) {
    const result = await client.query<{
      namespace_ref?: [string, string];
      namespace_phase?: ApplicationInstance["namespacePhase"];
      execution_configured: boolean;
      governance_configured: boolean;
      portal_available: boolean;
      deployed: boolean;
      can_delete: boolean;
      can_archive: boolean;
    }>(
      "SELECT (SELECT CASE WHEN n.failed THEN 'failed' ELSE n.phase END FROM lzc.application_namespaces n WHERE n.instance_id=$3) AS namespace_phase,(SELECT json_build_array(n.binding,n.fingerprint) FROM lzc.application_namespaces n WHERE n.instance_id=$3) AS namespace_ref,lzc.application_deployed($3) AS deployed,lzc.application_portal_job($3) IS NOT NULL AS portal_available,lzc.application_order_deletable($3) AS can_delete,lzc.application_order_archivable($3) AS can_archive,EXISTS(SELECT 1 FROM lzc.application_template_versions v WHERE v.id=$1 AND v.tenant_id=$2 AND v.document?'governancePolicy') AS governance_configured,EXISTS(SELECT 1 FROM lzc.application_template_versions v JOIN lzc.application_execution_delegations binding ON binding.platform_revision=v.platform_revision AND binding.tenant_id=v.tenant_id AND binding.revoked_at IS NULL WHERE v.id=$1 AND v.tenant_id=$2) AS execution_configured",
      [row.version_id, row.tenant_id, row.id],
    );
    return instance({
      ...row,
      ...(result.rows[0]?.namespace_ref
        ? {
            namespaceAccess: this.options.namespaces?.details(
              ...result.rows[0].namespace_ref,
            ),
          }
        : {}),
      namespace_phase: result.rows[0]?.namespace_phase,
      can_delete: result.rows[0]?.can_delete ?? false,
      can_archive: result.rows[0]?.can_archive ?? false,
      execution_configured: result.rows[0]?.execution_configured ?? false,
      portal_available: result.rows[0]?.portal_available ?? false,
      deployed: result.rows[0]?.deployed ?? false,
      governance_configured: result.rows[0]?.governance_configured ?? false,
    });
  }

  executionLifecycle(session: Session, instanceId: string) {
    const id = z.uuid().parse(instanceId);
    return this.work(session, "read", async (client) =>
      availableApplicationExecutionContext(
        await readApplicationExecutionContext(client, session, id),
        this.dispatch?.runner,
      ),
    );
  }

  async upgradeExecution(session: Session, instanceId: string, input: unknown) {
    const id = z.uuid().parse(instanceId);
    const request = applicationExecutionUpgradeSchema.parse(input);
    if (
      !applicationExecutionProfiles.some(
        (profile) =>
          profile.revision === request.targetRevision &&
          profile.status === "supported",
      ) ||
      !supportsApplicationExecution(
        this.dispatch?.runner,
        request.targetRevision,
      )
    )
      throw new ApplicationError(
        409,
        "application_execution_package_unavailable",
      );
    return this.work(session, "order", async (client) => {
      const result = await client.query<{ context: unknown }>(
        "SELECT lzc_auth.upgrade_application_execution($1,$2,$3,$4,$5) AS context",
        [
          session.id,
          id,
          request.targetRevision,
          request.expectedRevision,
          request.confirmUpgrade,
        ],
      );
      return availableApplicationExecutionContext(
        result.rows[0]?.context,
        this.dispatch?.runner,
      );
    });
  }

  upgradeContext(session: Session, instanceId: string) {
    const id = z.uuid().parse(instanceId);
    return this.work(session, "read", async (client) =>
      enrichApplicationUpgradeContext(
        client,
        await readApplicationUpgradeContext(client, session, id),
        session,
        id,
      ),
    );
  }

  listUpgradeEdges(session: Session) {
    return this.work(session, "read", async (client) => {
      const result = await client.query<{ edge: unknown }>(
        "SELECT jsonb_build_object('id',e.id,'fromVersionId',e.from_version_id,'toVersionId',e.to_version_id,'policy',e.policy,'publishedBy',e.published_by,'createdAt',e.created_at) AS edge FROM lzc.application_upgrade_edges e WHERE NOT EXISTS(SELECT 1 FROM lzc.application_upgrade_edges newer WHERE newer.tenant_id=e.tenant_id AND newer.from_version_id=e.from_version_id AND newer.to_version_id=e.to_version_id AND (newer.created_at,newer.id)>(e.created_at,e.id)) ORDER BY e.created_at DESC LIMIT 500",
      );
      return {
        edges: result.rows.map((row) =>
          applicationUpgradeEdgeSchema.parse(row.edge),
        ),
      };
    });
  }

  publishUpgradeEdge(session: Session, input: unknown) {
    const request = publishApplicationUpgradeEdgeSchema.parse(input);
    return this.work(session, "publish", async (client) => {
      const result = await client.query<{ edge: unknown }>(
        "SELECT lzc_auth.publish_application_upgrade_edge($1,$2,$3,$4,$5) AS edge",
        [
          session.id,
          request.fromVersionId,
          request.toVersionId,
          request.policy,
          request.confirmPublication,
        ],
      );
      return applicationUpgradeEdgeSchema.parse(result.rows[0]?.edge);
    });
  }

  previewUpgrade(session: Session, instanceId: string, input: unknown) {
    const id = z.uuid().parse(instanceId);
    return this.work(session, "order", async (client) => {
      const preview = await previewApplicationUpgrade(
        client,
        session,
        id,
        input,
      );
      await this.upgradeExecutionSource(
        client,
        session,
        id,
        preview.target.acceleratorRevision,
      );
      return {
        kind: "application-upgrade-preview" as const,
        cloudPlanExecuted: false as const,
        ...preview,
      };
    });
  }

  private async upgradeExecutionSource(
    client: pg.PoolClient,
    session: Session,
    instanceId: string,
    templateRevision: string,
  ) {
    const execution = await readApplicationExecutionContext(
      client,
      session,
      instanceId,
    );
    const result = await client.query<{ revision: string }>(
      "SELECT lzc_auth.application_upgrade_execution_source($1,$2) AS revision",
      [execution.revision, templateRevision],
    );
    const selected = z
      .string()
      .regex(/^[a-f0-9]{40}$/)
      .parse(result.rows[0]?.revision);
    if (
      this.dispatch &&
      !supportsApplicationExecution(this.dispatch.runner, selected)
    )
      throw new ApplicationUpgradeError(
        409,
        "application_execution_package_unavailable",
      );
    return selected;
  }

  async withdrawUpgrade(session: Session, instanceId: string, input: unknown) {
    const id = z.uuid().parse(instanceId);
    const request = applicationUpgradeWithdrawalRequestSchema.parse(input);
    return this.work(session, "order", async (client) => {
      const result = await client.query<{ context: unknown }>(
        "SELECT lzc_auth.withdraw_application_upgrade($1,$2,$3,$4,$5,$6) AS context",
        [
          session.id,
          id,
          request.expectedBindingId,
          request.expectedVersionId,
          request.lastAppliedJobId,
          request.confirmWithdrawal,
        ],
      );
      return enrichApplicationUpgradeContext(
        client,
        applicationUpgradeContextSchema.parse(result.rows[0]?.context),
        session,
        id,
      );
    });
  }

  async refreshUpgradePolicy(
    session: Session,
    instanceId: string,
    input: unknown,
  ) {
    const id = z.uuid().parse(instanceId);
    const request = applicationUpgradePolicyRefreshRequestSchema.parse(input);
    return this.work(session, "order", async (client) => {
      const result = await client.query<{ context: unknown }>(
        "SELECT lzc_auth.refresh_application_upgrade_policy($1,$2,$3,$4,$5,$6,$7) AS context",
        [
          session.id,
          id,
          request.expectedBindingId,
          request.expectedVersionId,
          request.lastAppliedJobId,
          request.edgeId,
          request.confirmPolicyRefresh,
        ],
      );
      return enrichApplicationUpgradeContext(
        client,
        applicationUpgradeContextSchema.parse(result.rows[0]?.context),
        session,
        id,
      );
    });
  }

  async requestUpgrade(session: Session, instanceId: string, input: unknown) {
    const id = z.uuid().parse(instanceId);
    const confirmed = applicationTemplateUpgradeRequestSchema.parse(input);
    return this.work(session, "order", async (client) => {
      const preview = await previewApplicationUpgrade(
        client,
        session,
        id,
        confirmed,
      );
      await this.upgradeExecutionSource(
        client,
        session,
        id,
        preview.target.acceleratorRevision,
      );
      if (preview.assessment.classification === "blocked")
        throw new ApplicationUpgradeError(
          409,
          "application_upgrade_target_blocked",
        );
      if (preview.context.blockers.length)
        throw new ApplicationUpgradeError(
          409,
          "application_upgrade_execution_active",
        );
      const request = preview.request;
      const result = await client.query<{ context: unknown }>(
        "SELECT lzc_auth.request_application_upgrade($1,$2,$3,$4,$5,$6,$7) AS context",
        [
          session.id,
          id,
          request.edgeId,
          request.expectedBindingId,
          request.expectedVersionId,
          request.parameters ?? {},
          request.confirmUpgrade,
        ],
      );
      return enrichApplicationUpgradeContext(
        client,
        applicationUpgradeContextSchema.parse(result.rows[0]?.context),
        session,
        id,
      );
    });
  }

  listPlatformUpgradeEdges(session: Session) {
    return this.work(session, "read", async (client) => ({
      edges: (
        await client.query<{ edge: unknown }>(
          "SELECT jsonb_build_object('id',e.id,'fromPlatformRevision',e.from_revision,'toPlatformRevision',e.to_revision,'policy',e.policy,'publishedBy',e.published_by,'createdAt',e.created_at) AS edge FROM lzc.application_platform_upgrade_edges e WHERE NOT EXISTS(SELECT 1 FROM lzc.application_platform_upgrade_edges newer WHERE newer.tenant_id=e.tenant_id AND newer.from_revision=e.from_revision AND newer.to_revision=e.to_revision AND (newer.created_at,newer.id)>(e.created_at,e.id)) ORDER BY created_at DESC LIMIT 500",
        )
      ).rows.map((row) => applicationPlatformUpgradeEdgeSchema.parse(row.edge)),
    }));
  }
  async publishPlatformUpgradeEdge(session: Session, input: unknown) {
    const request = publishApplicationPlatformUpgradeEdgeSchema.parse(input);
    // Publishing a usable path includes the target's execution setup. Resolve
    // only the explicitly chosen predecessor; never choose a backend by recency.
    const predecessor = await this.work(session, "publish", async (client) => {
      const binding = (
        await client.query<{ id: string; backend_id: string }>(
          "SELECT d.id,d.backend_id FROM lzc.application_execution_delegations d JOIN lzc.application_platform_contracts c ON c.revision=$2 AND c.tenant_id=d.tenant_id AND c.approved_by=$3 WHERE d.platform_revision=$1 AND d.revoked_at IS NULL",
          [
            request.fromPlatformRevision,
            request.toPlatformRevision,
            session.userId,
          ],
        )
      ).rows[0];
      if (!binding)
        throw new ApplicationError(
          409,
          "application_upgrade_execution_unavailable",
        );
      return binding;
    });
    await this.verifyExecutionSetup(
      session,
      request.toPlatformRevision,
      predecessor.backend_id,
    );
    return this.work(session, "publish", async (client) => {
      await client.query(
        "SELECT lzc_auth.prepare_application_platform_upgrade_execution($1,$2,$3,$4)",
        [
          session.id,
          request.fromPlatformRevision,
          request.toPlatformRevision,
          predecessor.id,
        ],
      );
      return applicationPlatformUpgradeEdgeSchema.parse(
        (
          await client.query<{ edge: unknown }>(
            "SELECT lzc_auth.publish_application_platform_upgrade_edge($1,$2,$3,$4,$5) AS edge",
            [
              session.id,
              request.fromPlatformRevision,
              request.toPlatformRevision,
              request.policy,
              request.confirmPublication,
            ],
          )
        ).rows[0]?.edge,
      );
    });
  }
  previewPlatformUpgrade(session: Session, instanceId: string, input: unknown) {
    const id = z.uuid().parse(instanceId);
    return this.work(session, "order", async (client) => ({
      kind: "application-platform-upgrade-preview" as const,
      cloudPlanExecuted: false as const,
      ...(await previewApplicationPlatformUpgrade(client, session, id, input)),
    }));
  }
  async requestPlatformUpgrade(
    session: Session,
    instanceId: string,
    input: unknown,
  ) {
    const id = z.uuid().parse(instanceId);
    const request = applicationPlatformUpgradeRequestSchema.parse(input);
    return this.work(session, "order", async (client) => {
      const preview = await previewApplicationPlatformUpgrade(
        client,
        session,
        id,
        request,
      );
      if (preview.assessment.classification === "blocked")
        throw new ApplicationUpgradeError(
          409,
          "application_upgrade_target_blocked",
        );
      if (preview.context.blockers.length)
        throw new ApplicationUpgradeError(
          409,
          "application_upgrade_execution_active",
        );
      const result = await client.query<{ context: unknown }>(
        "SELECT lzc_auth.request_application_platform_upgrade($1,$2,$3,$4,$5,$6) AS context",
        [
          session.id,
          id,
          request.edgeId,
          request.expectedBindingId,
          preview.context.effectivePlatformRevision,
          request.confirmUpgrade,
        ],
      );
      return enrichApplicationUpgradeContext(
        client,
        applicationUpgradeContextSchema.parse(result.rows[0]?.context),
        session,
        id,
      );
    });
  }

  upgradeApprovalContext(session: Session, planId: string) {
    const id = z.uuid().parse(planId);
    return this.work(
      session,
      "read",
      async (client) =>
        (
          await client.query<{ context: unknown }>(
            "SELECT lzc_auth.application_upgrade_approval_context($1,$2) AS context",
            [session.id, id],
          )
        ).rows[0]?.context,
    );
  }

  approveUpgrade(session: Session, planId: string, input: unknown) {
    const id = z.uuid().parse(planId);
    const request = applicationUpgradeApprovalRequestSchema.parse(input);
    return this.work(session, "publish", async (client) => {
      const context = z
        .object({
          upgradeId: z.uuid(),
          candidateHash: z.string().regex(/^[a-f0-9]{64}$/),
          artifactSha256: z.string().regex(/^[a-f0-9]{64}$/),
          canApprove: z.boolean(),
          blocked: z.boolean(),
        })
        .parse(
          (
            await client.query<{ context: unknown }>(
              "SELECT lzc_auth.application_upgrade_approval_context($1,$2) AS context",
              [session.id, id],
            )
          ).rows[0]?.context,
        );
      if (
        context.blocked ||
        !context.canApprove ||
        context.artifactSha256 !== request.artifactSha256
      )
        throw new ApplicationUpgradeError(
          409,
          "application_upgrade_approval_invalid",
        );
      return (
        await client.query<{ receipt: unknown }>(
          "SELECT lzc_auth.approve_application_upgrade($1,$2,$3,$4,$5,$6) AS receipt",
          [
            session.id,
            context.upgradeId,
            context.candidateHash,
            id,
            request.artifactSha256,
            request.confirmApproval,
          ],
        )
      ).rows[0]?.receipt;
    });
  }

  async portalProject(session: Session, instanceId: string) {
    const id = z.uuid().parse(instanceId);
    if (this.options.federation) {
      const row = await this.work(
        session,
        "read",
        async (client) =>
          (
            await client.query<{ context: unknown }>(
              "SELECT lzc_auth.federated_application_portal_state($1,$2) AS context",
              [session.id, id],
            )
          ).rows[0],
      );
      if (!row?.context) return null;
      const binding = federatedApplicationContext.parse(row.context);
      const state = await this.options.federation.state.transfer(
        binding,
        randomUUID(),
        "read",
      );
      return state
        ? (applicationGovernanceProject(Buffer.from(JSON.stringify(state)), id)
            ?.id ?? null)
        : null;
    }
    if (!this.backends?.read || !this.artifactCrypto)
      throw new ApplicationError(503, "application_project_lookup_unavailable");
    const raw = await this.work(
      session,
      "read",
      async (client) =>
        (
          await client.query<{ context: unknown }>(
            "SELECT lzc_auth.application_portal_state($1,$2) AS context",
            [session.id, id],
          )
        ).rows[0]?.context,
    );
    if (!raw) return null;
    const context = z
      .object({
        backendId: z.uuid(),
        descriptor: s3BackendDescriptorSchema,
        ciphertext: z.string().regex(/^[a-f0-9]+$/),
      })
      .parse(raw);
    const key = `applications/${session.tenantId}/${id}/terraform.tfstate`;
    if (context.descriptor.key !== key)
      throw new ApplicationError(409, "application_state_binding_invalid");
    const credentials = this.artifactCrypto.decrypt(
      Buffer.from(context.ciphertext, "hex"),
      session.tenantId,
      context.backendId,
      `backend:${context.backendId}`,
    );
    const backend = s3RunnerBackendSchema.parse({
      kind: "s3",
      descriptor: context.descriptor,
      credentials: JSON.parse(credentials.toString("utf8")),
    });
    const snapshot = await this.backends.read(backend, key);
    return snapshot
      ? (applicationGovernanceProject(snapshot.bytes, id)?.id ?? null)
      : null;
  }

  listInstances(session: Session) {
    return this.work(session, "read", async (client) => {
      const result = await client.query<InstanceRow>(
        "SELECT i.*,(SELECT CASE WHEN n.failed THEN 'failed' ELSE n.phase END FROM lzc.application_namespaces n WHERE n.instance_id=i.id) AS namespace_phase,(SELECT json_build_array(n.binding,n.fingerprint) FROM lzc.application_namespaces n WHERE n.instance_id=i.id) AS namespace_ref,d.decision,d.decided_by,d.decided_at,d.reason,lzc.application_deployed(i.id) AS deployed,lzc.application_portal_job(i.id) IS NOT NULL AS portal_available,lzc.application_order_deletable(i.id) AS can_delete,lzc.application_order_archivable(i.id) AS can_archive,EXISTS(SELECT 1 FROM lzc.application_template_versions v WHERE v.id=i.version_id AND v.tenant_id=i.tenant_id AND v.document?'governancePolicy') AS governance_configured,EXISTS(SELECT 1 FROM lzc.application_template_versions v JOIN lzc.application_execution_delegations binding ON binding.platform_revision=v.platform_revision AND binding.tenant_id=v.tenant_id AND binding.revoked_at IS NULL WHERE v.id=i.version_id AND v.tenant_id=i.tenant_id) AS execution_configured FROM lzc.application_instances i LEFT JOIN lzc.application_order_decisions d ON d.instance_id=i.id AND d.tenant_id=i.tenant_id WHERE NOT EXISTS(SELECT 1 FROM lzc.application_order_deletions deleted WHERE deleted.instance_id=i.id AND deleted.tenant_id=i.tenant_id) ORDER BY i.created_at DESC,i.id DESC LIMIT 200",
      );
      return result.rows.map((row) =>
        instance({
          ...row,
          ...(row.namespace_ref
            ? {
                namespaceAccess: this.options.namespaces?.details(
                  ...row.namespace_ref,
                ),
              }
            : {}),
        }),
      );
    });
  }

  decideOrder(session: Session, instanceId: string, input: unknown) {
    const id = z.uuid().parse(instanceId);
    const request = applicationOrderDecisionSchema.parse(input);
    return this.work(session, "publish", async (client) => {
      await this.requireActiveOrder(client, session, id);
      await client.query(
        "SELECT lzc_auth.decide_application_order($1,$2,$3,$4)",
        [session.id, id, request.decision, request.reason],
      );
      const result = await client.query<InstanceRow>(
        "SELECT i.*,d.decision,d.decided_by,d.decided_at,d.reason FROM lzc.application_instances i JOIN lzc.application_order_decisions d ON d.instance_id=i.id AND d.tenant_id=i.tenant_id WHERE i.id=$1",
        [id],
      );
      if (!result.rows[0])
        throw new ApplicationError(503, "application_decision_failed");
      return this.instanceWithExecution(client, result.rows[0]);
    });
  }

  deleteOrder(session: Session, instanceId: string, input: unknown) {
    const id = z.uuid().parse(instanceId);
    const request = z
      .union([
        z.strictObject({ confirmDeletion: z.literal(true) }),
        z.strictObject({ confirmArchive: z.literal(true) }),
      ])
      .parse(input);
    return this.work(session, "read", async (client) => {
      const deleted = (
        await client.query<{
          instance_id: string;
          deleted_by: string;
          deleted_at: Date;
        }>(
          "confirmArchive" in request
            ? "SELECT * FROM lzc_auth.archive_application_order($1,$2)"
            : "SELECT * FROM lzc_auth.delete_application_order($1,$2)",
          [session.id, id],
        )
      ).rows[0];
      if (!deleted)
        throw new ApplicationError(503, "application_deletion_failed");
      return {
        instanceId: deleted.instance_id,
        deletedBy: deleted.deleted_by,
        deletedAt: deleted.deleted_at.toISOString(),
      };
    });
  }

  private async requireActiveOrder(
    client: pg.PoolClient,
    session: Session,
    instanceId: string,
  ) {
    await client.query(
      "SELECT lzc_auth.require_active_application_order($1,$2)",
      [session.id, instanceId],
    );
  }

  orderQuota(session: Session) {
    return this.work(session, "read", async (client) => {
      const result = await client.query<{ quota: unknown }>(
        "SELECT lzc_auth.application_order_quota($1) AS quota",
        [session.id],
      );
      return applicationOrderQuotaSchema.parse(result.rows[0]?.quota);
    });
  }

  async retryLifetimePreparation(
    session: Session,
    instanceId: string,
    input: unknown,
  ) {
    const id = z.uuid().parse(instanceId);
    const request = z
      .strictObject({
        retirementId: z.uuid(),
        expectedRevision: z.number().int().nonnegative(),
      })
      .parse(input);
    if (!this.options.lifetimeRetirementEnabled)
      throw new ApplicationError(409, "application_expiry_retry_unavailable");
    await this.work(session, "publish", (client) =>
      client.query("SELECT lzc_auth.retry_application_expiry($1,$2,$3,$4)", [
        session.id,
        id,
        request.retirementId,
        request.expectedRevision,
      ]),
    );
    return this.governance(session, id);
  }

  governance(session: Session, instanceId: string) {
    const id = z.uuid().parse(instanceId);
    return this.work(session, "read", async (client) => {
      const result = await client.query<{
        state: unknown;
        retryable: boolean;
        reason: string | null;
      }>(
        "SELECT lzc_auth.application_governance($1,$2) AS state, lzc_auth.application_expiry_retryable($1,$2) AS retryable, lzc_auth.application_expiry_reason($1,$2) AS reason",
        [session.id, id],
      );
      const state = applicationGovernanceStateSchema.parse(
        result.rows[0]?.state,
      );
      if (state.retirement) {
        if (result.rows[0]?.reason)
          state.retirement.reason = applicationExpiryReasonSchema.parse(
            result.rows[0].reason,
          );
        state.retirement.workerAvailable = Boolean(
          this.options.lifetimeRetirementEnabled,
        );
        state.retirement.canRetryPreparation =
          state.retirement.workerAvailable &&
          result.rows[0]?.retryable === true;
      }
      return state;
    });
  }

  requestGovernanceIncrease(
    session: Session,
    instanceId: string,
    input: unknown,
    direct = false,
  ) {
    const id = z.uuid().parse(instanceId);
    const request = applicationGovernanceIncreaseSchema.parse(input);
    return this.work(session, direct ? "publish" : "order", async (client) => {
      const result = await client.query<{ state: unknown }>(
        "SELECT lzc_auth.request_application_governance_increase($1,$2,$3::jsonb,$4) AS state",
        [session.id, id, JSON.stringify(request), direct],
      );
      return applicationGovernanceStateSchema.parse(result.rows[0]?.state);
    });
  }

  decideGovernanceIncrease(
    session: Session,
    instanceId: string,
    requestId: string,
    input: unknown,
  ) {
    const id = z.uuid().parse(instanceId);
    const requested = z.uuid().parse(requestId);
    const request = applicationGovernanceDecisionSchema.parse(input);
    return this.work(session, "publish", async (client) => {
      const result = await client.query<{ state: unknown }>(
        "SELECT lzc_auth.decide_application_governance_increase($1,$2,$3,$4,$5,$6,$7) AS state",
        [
          session.id,
          id,
          requested,
          request.expectedRevision,
          request.decision,
          request.reason,
          request.confirm,
        ],
      );
      return applicationGovernanceStateSchema.parse(result.rows[0]?.state);
    });
  }

  withdrawGovernanceRequest(
    session: Session,
    instanceId: string,
    requestId: string,
  ) {
    const id = z.uuid().parse(instanceId);
    const requested = z.uuid().parse(requestId);
    return this.work(session, "order", async (client) => {
      const result = await client.query<{ state: unknown }>(
        "SELECT lzc_auth.withdraw_application_governance_request($1,$2,$3) AS state",
        [session.id, id, requested],
      );
      return applicationGovernanceStateSchema.parse(result.rows[0]?.state);
    });
  }

  updateOrderQuota(session: Session, input: unknown) {
    const request = applicationOrderQuotaUpdateSchema.parse(input);
    return this.work(session, "publish", async (client) => {
      const result = await client.query<{ quota: unknown }>(
        "SELECT lzc_auth.set_application_order_quota($1,$2,$3) AS quota",
        [session.id, request.maxReservedOrders, request.expectedRevision],
      );
      return applicationOrderQuotaSchema.parse(result.rows[0]?.quota);
    });
  }

  order(session: Session, input: unknown) {
    let request: ReturnType<typeof applicationOrderSchema.parse>;
    try {
      assertBoundedJson(input);
      request = applicationOrderSchema.parse(input);
    } catch {
      throw new ApplicationError(400, "invalid_application_request");
    }
    return this.work(session, "order", async (client) => {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        [
          `application-order:${session.tenantId}:${session.userId}:${request.idempotencyKey}`,
        ],
      );
      const existing = await client.query<InstanceRow>(
        "SELECT i.*,d.decision,d.decided_by,d.decided_at,d.reason,i.version_id=$3 AND i.name=$4 AND i.parameters=$5::jsonb AND i.lifetime_deletion_accepted=$6 AS matches FROM lzc.application_instances i LEFT JOIN lzc.application_order_decisions d ON d.instance_id=i.id AND d.tenant_id=i.tenant_id WHERE i.requested_by=$1 AND i.idempotency_key=$2",
        [
          session.userId,
          request.idempotencyKey,
          request.versionId,
          request.name,
          JSON.stringify(request.parameters),
          request.acceptLifetimeDeletion === true,
        ],
      );
      if (existing.rows[0]) {
        const deleted = await client.query(
          "SELECT 1 FROM lzc.application_order_deletions WHERE instance_id=$1",
          [existing.rows[0].id],
        );
        if (deleted.rowCount)
          throw new ApplicationError(409, "application_order_deleted");
        if (!existing.rows[0].matches)
          throw new ApplicationError(409, "idempotency_conflict");
        return this.instanceWithExecution(client, existing.rows[0]);
      }
      const published = await client.query<VersionRow>(
        "SELECT * FROM lzc.application_template_versions WHERE id=$1",
        [request.versionId],
      );
      if (!published.rows[0])
        throw new ApplicationError(404, "template_version_not_found");
      await this.lockVersion(client, session, request.versionId);
      const retired = await client.query(
        "SELECT 1 FROM lzc.application_template_retirements WHERE tenant_id=$1 AND version_id=$2",
        [session.tenantId, request.versionId],
      );
      if (retired.rowCount !== 0)
        throw new ApplicationError(409, "template_version_retired");
      const identity = (
        await client.query<{
          email: string;
          organization_id: string | null;
        }>(
          "SELECT i.email,a.organization_id FROM lzc.stackit_identities i LEFT JOIN lzc.stackit_organization_access a ON a.user_id=i.user_id AND a.tenant_id=$2 AND a.verified_at>=i.verified_at AND a.valid_until>now() WHERE i.user_id=$1 AND i.issuer='https://accounts.stackit.cloud' AND i.revoked_at IS NULL AND i.valid_until>now()",
          [session.userId, session.tenantId],
        )
      ).rows[0];
      requireSeparateInitialOwner(
        version(published.rows[0]).template,
        identity?.email,
      );
      let resolved: ReturnType<typeof resolveApplicationOrder>;
      try {
        resolved = resolveApplicationOrder(
          version(published.rows[0]),
          request,
          identity ? { verifiedStackitEmail: identity.email } : undefined,
        );
      } catch {
        throw new ApplicationError(400, "invalid_application_request");
      }
      const blockers = [
        ...(!identity
          ? [
              "Verifizierte STACKIT-Benutzeridentität für diese Bestellung fehlt.",
            ]
          : []),
        ...(!published.rows[0].platform_revision && !identity?.organization_id
          ? [
              "Verifizierter STACKIT-Organisationskontext für diese Bestellung fehlt.",
            ]
          : []),
        ...(!published.rows[0].platform_revision
          ? [
              "Ein freigegebener versionierter Plattformvertrag ist noch nicht angebunden.",
            ]
          : []),
        "Der isolierte Application-Plan-Runner ist noch nicht freigegeben. Es wurde kein Cloud-Plan ausgeführt.",
        ...resolved.resolution.qualificationBlockers,
      ];
      const result = await client.query<InstanceRow>(
        "INSERT INTO lzc.application_instances(id,tenant_id,version_id,requested_by,idempotency_key,name,parameters,resolved_settings,qualification_blockers,deployment_policy,lifetime_deletion_accepted) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
        [
          randomUUID(),
          session.tenantId,
          request.versionId,
          session.userId,
          request.idempotencyKey,
          request.name,
          JSON.stringify(request.parameters),
          JSON.stringify({
            ...resolved.resolution.settings,
            ...(identity ? { owner_email: identity.email } : {}),
          }),
          JSON.stringify(blockers),
          published.rows[0].deployment_policy,
          request.acceptLifetimeDeletion === true,
        ],
      );
      const row = result.rows[0];
      if (!row) throw new ApplicationError(503, "application_order_failed");
      const v = published.rows[0];
      if (version(v).template.platformNamespace) {
        const service = this.options.namespaces;
        const target =
          v.platform_revision &&
          v.target_key &&
          (await service?.resolve(
            client,
            session.tenantId,
            v.platform_revision,
            v.target_key,
          ));
        if (!target || !service || !identity?.email)
          throw new ApplicationError(409, "namespace_target_unavailable");
        await service.reserve(client, target, row.id, identity.email);
      }
      return this.instanceWithExecution(client, row);
    });
  }

  preparePlanInput(session: Session, instanceId: string) {
    const id = z.uuid().parse(instanceId);
    return this.work(session, "order", (client) =>
      this.planInput(client, session, id),
    );
  }

  listJobs(session: Session, instanceId: string) {
    const id = z.uuid().parse(instanceId);
    return this.work(session, "read", async (client) => {
      const result = await client.query<{
        id: string;
        instance_id: string;
        owner_user_id: string;
        approved_by: string;
        created_at: Date;
        expires_at: Date;
        status: string;
        grant_active: boolean;
        backend_id: string | null;
        can_approve_backend: boolean;
        can_dispatch: boolean;
        delegated_execution: boolean;
        summary: unknown;
        error_code: string | null;
        operation: "plan" | "apply";
        purpose: "standard" | "destroy" | "drift";
        plan_id: string | null;
        artifact_sha256: string | null;
        can_apply: boolean;
        recovery_replan_approved: boolean;
      }>(
        `SELECT j.id,j.instance_id,j.owner_user_id,g.approved_by,j.created_at,j.expires_at,
         coalesce(d.status,j.status) AS status,g.revoked_at IS NULL AND g.expires_at>now() AS grant_active,
         b.backend_id,g.approved_by=$3 AND g.revoked_at IS NULL AND g.expires_at>now()
          AND b.job_id IS NULL AND d.job_id IS NULL AND c.job_id IS NULL AS can_approve_backend,
         CASE WHEN jd.job_id IS NOT NULL THEN lzc_auth.delegated_application_ready($4,j.id) ELSE g.approved_by=$3 AND g.revoked_at IS NULL AND g.expires_at>now()
          AND b.approval_session_id=$4 AND b.expires_at>now() AND d.job_id IS NULL AND c.job_id IS NULL END AS can_dispatch,
         jd.job_id IS NOT NULL AS delegated_execution,
         j.operation,coalesce(j.inputs->>'purpose','standard') AS purpose,j.plan_id,a.sha256 AS artifact_sha256,
         CASE WHEN j.operation='plan' AND a.sha256 IS NOT NULL AND j.owner_user_id=$3 THEN lzc_auth.application_apply_available($4,j.id,a.sha256) ELSE false END AS can_apply,
         lzc_auth.application_recovery_replan_approved(j.id) AS recovery_replan_approved,
         d.summary,d.error_code FROM lzc.application_jobs j
         JOIN lzc.application_job_grants g ON g.job_id=j.id AND g.tenant_id=j.tenant_id
         LEFT JOIN lzc.application_job_backends b ON b.job_id=j.id AND b.tenant_id=j.tenant_id
         LEFT JOIN lzc.application_dispatches d ON d.job_id=j.id AND d.tenant_id=j.tenant_id
         LEFT JOIN lzc.application_job_claims c ON c.job_id=j.id AND c.tenant_id=j.tenant_id
         LEFT JOIN lzc.application_job_delegations jd ON jd.job_id=j.id AND jd.tenant_id=j.tenant_id
         LEFT JOIN lzc.application_runner_records a ON a.job_id=j.id AND a.kind='artifact'
         WHERE j.instance_id=$1 AND j.tenant_id=$2 AND NOT EXISTS(SELECT 1 FROM lzc.application_order_deletions deleted WHERE deleted.instance_id=j.instance_id AND deleted.tenant_id=j.tenant_id) ORDER BY j.created_at DESC,j.id DESC LIMIT 50`,
        [id, session.tenantId, session.userId, session.id],
      );
      return result.rows.map((row) =>
        applicationPlanJobSchema.parse({
          id: row.id,
          instanceId: row.instance_id,
          requestedBy: row.owner_user_id,
          approvedBy: row.approved_by,
          createdAt: row.created_at.toISOString(),
          expiresAt: row.expires_at.toISOString(),
          operation: row.operation,
          purpose: row.purpose,
          planId: row.plan_id,
          artifactSha256: row.artifact_sha256,
          canApply: this.executionCapabilities().applyEnabled && row.can_apply,
          canCompleteInterruptedPlan: Boolean(
            this.dispatch?.runner.isStopped &&
              this.backends?.read &&
              this.artifactCrypto &&
              row.owner_user_id === session.userId &&
              row.operation === "plan" &&
              ["initializing", "validating", "planning"].includes(row.status) &&
              !row.artifact_sha256,
          ),
          canCheckRunnerStart: Boolean(
            this.dispatch?.runner.isStopped &&
              row.owner_user_id === session.userId &&
              row.status === "starting",
          ),
          canInspectInterruptedApply: Boolean(
            this.dispatch?.runner.isStopped &&
              row.owner_user_id === session.userId &&
              row.operation === "apply" &&
              row.purpose === "standard" &&
              ["initializing", "validating", "applying"].includes(row.status),
          ),
          recoveryReplanApproved: row.recovery_replan_approved ?? false,
          status: row.status,
          grantActive: row.grant_active,
          backendId: row.backend_id,
          canApproveBackend: row.can_approve_backend,
          canDispatch: row.can_dispatch ?? false,
          ...(row.delegated_execution ? { delegatedExecution: true } : {}),
          summary: row.summary,
          errorCode: row.error_code,
        }),
      );
    });
  }

  private async savedPlan(session: Session, jobId: string) {
    const crypto = this.artifactCrypto;
    const runner = this.dispatch?.runner;
    if (!crypto || !runner?.preview)
      throw new ApplicationError(503, "application_preview_unavailable");
    return this.work(session, "read", async (client) => {
      const row = (
        await client.query<{
          instance_id: string;
          ciphertext: Buffer;
          sha256: string;
          runner_package_id: string;
          summary: unknown;
          purpose: unknown;
          application_upgrade_id?: unknown;
        }>(
          "SELECT j.instance_id,a.ciphertext,a.sha256,a.runner_package_id,a.summary,coalesce(j.inputs->>'purpose','standard') AS purpose,j.inputs->>'applicationUpgradeId' AS application_upgrade_id FROM lzc.application_jobs j JOIN lzc.application_runner_records a ON a.job_id=j.id AND a.kind='artifact' JOIN lzc.application_dispatches d ON d.job_id=j.id AND d.status='succeeded' AND d.summary=a.summary WHERE j.id=$1 AND j.operation='plan' AND j.owner_user_id=$2 AND j.tenant_id=$3",
          [jobId, session.userId, session.tenantId],
        )
      ).rows[0];
      if (!row) throw new ApplicationError(404, "application_plan_not_found");
      await this.requireActiveOrder(client, session, row.instance_id);
      const bytes = crypto.decrypt(
        row.ciphertext,
        session.tenantId,
        session.userId,
        `application-artifact:${jobId}`,
      );
      if (
        createHash("sha256").update(bytes).digest("hex") !== row.sha256 ||
        !this.jobRunner(row.runner_package_id).supportsArtifact?.(
          row.runner_package_id,
        )
      )
        throw new ApplicationError(409, "application_apply_package_changed");
      return {
        bytes,
        sha256: row.sha256,
        identity: row.runner_package_id,
        summary: row.summary,
        purpose: applicationPlanPurposeSchema.parse(row.purpose),
        ...(row.application_upgrade_id
          ? { applicationUpgradeId: z.uuid().parse(row.application_upgrade_id) }
          : {}),
      };
    });
  }

  async diagnoseRecovery(session: Session, jobId: string) {
    const id = z.uuid().parse(jobId);
    return this.work(session, "read", async (client) => {
      const row = (
        await client.query<{
          instance_id: string;
          operation: string;
          purpose: string;
          status: string;
          error_code: string | null;
          plan_id: string | null;
          runner_package_id: string | null;
          accelerator_revision: string;
          binding_sha256: string;
          state_key: string;
          finished_at: Date | null;
          dispatched: boolean;
        }>(
          `SELECT j.instance_id,j.operation,coalesce(j.inputs->>'purpose','standard') AS purpose,
         coalesce(d.status,j.status) AS status,d.error_code,j.plan_id,d.runner_package_id,
         g.accelerator_revision,j.binding_sha256,g.state_key,d.finished_at,d.job_id IS NOT NULL AS dispatched
         FROM lzc.application_jobs j JOIN lzc.application_job_grants g ON g.job_id=j.id AND g.tenant_id=j.tenant_id
         LEFT JOIN lzc.application_dispatches d ON d.job_id=j.id AND d.tenant_id=j.tenant_id
         WHERE j.id=$1 AND j.tenant_id=$2 AND j.owner_user_id=$3`,
          [id, session.tenantId, session.userId],
        )
      ).rows[0];
      if (!row) throw new ApplicationError(404, "application_plan_not_found");
      await this.requireActiveOrder(client, session, row.instance_id);
      const records = await client.query<{
        kind: string;
        sha256: string;
        created_at: Date;
        runner_package_id: string;
      }>(
        "SELECT kind,sha256,created_at,runner_package_id FROM lzc.application_runner_records WHERE job_id=$1 AND tenant_id=$2 AND owner_user_id=$3 ORDER BY kind",
        [id, session.tenantId, session.userId],
      );
      const assessment = records.rows.some(
        (record) => record.kind === "recovery",
      )
        ? "state-recovery-required"
        : row.status === "reconciliation_required" ||
            (row.status === "failed" && row.operation === "apply")
          ? "operator-review-required"
          : row.status === "succeeded" || row.status === "failed"
            ? "completed"
            : row.dispatched
              ? "in-progress"
              : "not-dispatched";
      return applicationRecoveryDiagnosisSchema.parse({
        jobId: id,
        instanceId: row.instance_id,
        operation: row.operation,
        purpose: row.purpose,
        status: row.status,
        errorCode: row.error_code,
        planId: row.plan_id,
        runnerPackageId: row.runner_package_id,
        acceleratorRevision: row.accelerator_revision,
        bindingSha256: row.binding_sha256,
        stateKey: row.state_key,
        finishedAt: row.finished_at?.toISOString() ?? null,
        assessment,
        evidence: records.rows.map((record) => ({
          kind: record.kind,
          sha256: record.sha256,
          createdAt: record.created_at.toISOString(),
          runnerPackageId: record.runner_package_id,
        })),
      });
    });
  }

  async completeInterruptedPlan(
    session: Session,
    jobId: string,
    input: unknown,
  ) {
    const id = z.uuid().parse(jobId);
    if (
      !this.backends ||
      !this.artifactCrypto ||
      !this.dispatch?.runner.isStopped
    )
      throw new ApplicationError(503, "application_plan_recovery_unavailable");
    const deps = {
      backends: this.backends,
      crypto: this.artifactCrypto,
      runner: this.dispatch.runner,
    };
    return completeInterruptedPlan(
      (task) => this.work(session, "order", task),
      session,
      id,
      input,
      deps,
    );
  }

  async checkRunnerStart(session: Session, jobId: string, input: unknown) {
    if (!this.dispatch?.runner.isStopped)
      throw new ApplicationError(503, "application_runner_start_unavailable");
    return checkRunnerStart(
      (task) => this.work(session, "order", task),
      session,
      z.uuid().parse(jobId),
      input,
      this.dispatch.runner,
    );
  }

  async inspectInterruptedApply(
    session: Session,
    jobId: string,
    input: unknown,
  ) {
    if (!this.dispatch?.runner.isStopped)
      throw new ApplicationError(503, "application_apply_recovery_unavailable");
    return inspectInterruptedApply(
      (task) => this.work(session, "order", task),
      session,
      z.uuid().parse(jobId),
      input,
      this.dispatch.runner,
    );
  }

  async checkRecoveryReplan(session: Session, jobId: string) {
    const id = z.uuid().parse(jobId);
    const backends = this.backends;
    const crypto = this.artifactCrypto;
    if (!backends?.current || !crypto)
      throw new ApplicationError(
        503,
        "application_recovery_replan_unavailable",
      );
    return this.work(session, "read", (client) =>
      checkRecoveryReplan(client, session, id, { backends, crypto }),
    );
  }

  async approveRecoveryReplan(session: Session, jobId: string, input: unknown) {
    const id = z.uuid().parse(jobId);
    const backends = this.backends;
    const crypto = this.artifactCrypto;
    if (!backends?.current || !crypto)
      throw new ApplicationError(
        503,
        "application_recovery_replan_unavailable",
      );
    return this.work(session, "read", (client) =>
      approveRecoveryReplan(client, session, id, input, { backends, crypto }),
    );
  }

  async recoveryReviewContext(session: Session, jobId: string) {
    const id = z.uuid().parse(jobId);
    if (!this.options.recoveryReviewsEnabled)
      throw new ApplicationError(
        503,
        "application_recovery_review_unavailable",
      );
    return this.work(session, "publish", async (client) => {
      const row = (
        await client.query<{ context: unknown }>(
          "SELECT lzc_auth.application_recovery_reconciliation_context($1,$2) AS context",
          [session.id, id],
        )
      ).rows[0];
      const review = (
        await client.query<{
          job_id: string;
          reviewed_by: string;
          reviewed_at: Date;
          binding_sha256: string;
          recovery_sha256: string | null;
          finding: string;
        }>(
          "SELECT * FROM lzc.application_recovery_reviews WHERE job_id=$1 AND tenant_id=$2",
          [id, session.tenantId],
        )
      ).rows[0];
      return {
        ...applicationRecoveryReviewContextSchema.parse(row?.context),
        review: review
          ? applicationRecoveryReviewSchema.parse({
              jobId: review.job_id,
              reviewedBy: review.reviewed_by,
              reviewedAt: review.reviewed_at.toISOString(),
              bindingSha256: review.binding_sha256,
              recoverySha256: review.recovery_sha256,
              finding: review.finding,
            })
          : null,
      };
    });
  }

  async recordRecoveryReview(session: Session, jobId: string, input: unknown) {
    const id = z.uuid().parse(jobId);
    const request = applicationRecoveryReviewRequestSchema.parse(input);
    if (!this.options.recoveryReviewsEnabled)
      throw new ApplicationError(
        503,
        "application_recovery_review_unavailable",
      );
    return this.work(session, "publish", async (client) => {
      const context = applicationRecoveryReviewContextSchema.parse(
        (
          await client.query<{ context: unknown }>(
            "SELECT lzc_auth.application_recovery_reconciliation_context($1,$2) AS context",
            [session.id, id],
          )
        ).rows[0]?.context,
      );
      if (context.instanceId !== request.instanceId)
        throw new ApplicationError(409, "application_recovery_review_changed");
      const row = (
        await client.query<{
          job_id: string;
          reviewed_by: string;
          reviewed_at: Date;
          binding_sha256: string;
          recovery_sha256: string | null;
          finding: string;
        }>(
          "SELECT * FROM lzc_auth.record_application_recovery_review($1,$2,$3,$4)",
          [session.id, id, request.bindingSha256, request.recoverySha256],
        )
      ).rows[0];
      if (!row)
        throw new ApplicationError(
          503,
          "application_recovery_review_unavailable",
        );
      return applicationRecoveryReviewSchema.parse({
        jobId: row.job_id,
        reviewedBy: row.reviewed_by,
        reviewedAt: row.reviewed_at.toISOString(),
        bindingSha256: row.binding_sha256,
        recoverySha256: row.recovery_sha256,
        finding: row.finding,
      });
    });
  }

  async outputJob(session: Session, jobId: string) {
    const id = z.uuid().parse(jobId);
    const recorded = await this.work(session, "read", async (client) => {
      const row = (
        await client.query<{
          instance_id: string;
          status: string;
          ciphertext: Buffer | null;
          truncated: boolean | null;
        }>(
          "SELECT j.instance_id,coalesce(d.status,j.status) AS status,r.ciphertext,r.truncated FROM lzc.application_jobs j LEFT JOIN lzc.application_dispatches d ON d.job_id=j.id AND d.tenant_id=j.tenant_id LEFT JOIN lzc.application_runner_records r ON r.job_id=j.id AND r.kind='output' WHERE j.id=$1 AND j.tenant_id=$2 AND j.owner_user_id=$3",
          [id, session.tenantId, session.userId],
        )
      ).rows[0];
      if (!row) throw new ApplicationError(404, "application_plan_not_found");
      await this.requireActiveOrder(client, session, row.instance_id);
      if (!row.ciphertext) return null;
      if (!this.artifactCrypto)
        throw new ApplicationError(503, "application_output_unavailable");
      const bytes = this.artifactCrypto.decrypt(
        row.ciphertext,
        session.tenantId,
        session.userId,
        `application-output:${id}`,
      );
      try {
        return {
          text: bytes.toString("utf8"),
          truncated: Boolean(row.truncated),
          kind: ["succeeded", "failed", "reconciliation_required"].includes(
            row.status,
          )
            ? ("execution" as const)
            : ("live" as const),
        };
      } finally {
        bytes.fill(0);
      }
    });
    if (recorded) return recorded;
    if (!this.dispatch?.runner.output)
      return { text: "", truncated: false, kind: "live" as const };
    try {
      const output = await this.dispatch.runner.output(id, id);
      return {
        text: output.text,
        truncated: output.truncated,
        kind: "live" as const,
      };
    } catch {
      throw new ApplicationError(503, "application_output_unavailable");
    }
  }

  async previewPlan(session: Session, jobId: string) {
    const id = z.uuid().parse(jobId);
    const saved = await this.savedPlan(session, id);
    const runner = this.jobRunner(saved.identity);
    if (!runner.preview)
      throw new ApplicationError(503, "application_preview_unavailable");
    const raw = await runner.preview(saved);
    const summary = {
      ...summarizePlan(
        raw,
        (saved.summary as { result: string }).result === "changes" ? 2 : 0,
        "opentofu-1.12.6",
      ),
      ...("applicationUpgradeId" in saved && saved.purpose === "standard"
        ? { upgradeSafety: classifyApplicationUpgradePlan(raw) }
        : {}),
    };
    if (canonicalJson(summary) !== canonicalJson(saved.summary))
      throw new ApplicationError(409, "application_plan_artifact_invalid");
    if (this.options.governanceEnabled && applicationPlanOnlyReduces(raw))
      await this.work(session, "read", (client) =>
        client.query(
          "SELECT lzc_auth.application_governance_record_reduction($1,$2,$3)",
          [session.id, id, saved.sha256],
        ),
      );
    if (
      saved.purpose === "destroy" &&
      (summary.resources.create ||
        summary.resources.update ||
        summary.resources.replace)
    )
      throw new ApplicationError(409, "application_destroy_plan_invalid");
    return {
      jobId: id,
      artifactSha256: saved.sha256,
      ...applicationPlanPreview(raw),
    };
  }

  async startApply(session: Session, planId: string, input: unknown) {
    const id = z.uuid().parse(planId);
    const request = z
      .strictObject({
        artifactSha256: z.string().regex(/^[0-9a-f]{64}$/),
        confirmDestroy: z.literal(true).optional(),
        instanceId: z.uuid().optional(),
      })
      .parse(input);
    if (!this.executionCapabilities().applyEnabled)
      throw new ApplicationError(503, "application_apply_disabled");
    await this.previewPlan(session, id);
    const job = await this.work(session, "order", async (client) => {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        [`application-apply:${session.tenantId}:${id}`],
      );
      const parent = (
        await client.query<{
          instance_id: string;
          inputs: unknown;
          binding_sha256: string;
        }>(
          "SELECT instance_id,inputs,binding_sha256 FROM lzc.application_jobs WHERE id=$1 AND tenant_id=$2 AND owner_user_id=$3 AND operation='plan'",
          [id, session.tenantId, session.userId],
        )
      ).rows[0];
      if (!parent)
        throw new ApplicationError(404, "application_plan_not_found");
      const purpose = applicationPlanPurposeSchema.parse(
        z.record(z.string(), z.unknown()).parse(parent.inputs).purpose ??
          "standard",
      );
      if (purpose === "drift")
        throw new ApplicationError(409, "application_drift_read_only");
      if (
        purpose === "destroy" &&
        (request.confirmDestroy !== true ||
          request.instanceId !== parent.instance_id)
      )
        throw new ApplicationError(
          400,
          "application_destroy_confirmation_required",
        );
      if (
        purpose !== "destroy" &&
        (request.confirmDestroy || request.instanceId)
      )
        throw new ApplicationError(
          400,
          "application_destroy_confirmation_invalid",
        );
      await this.requireActiveOrder(client, session, parent.instance_id);
      const existing = (
        await client.query<{
          id: string;
          artifact_sha256: string;
          status: string | null;
        }>(
          "SELECT j.id,j.artifact_sha256,d.status FROM lzc.application_jobs j LEFT JOIN lzc.application_dispatches d ON d.job_id=j.id WHERE j.plan_id=$1 AND j.tenant_id=$2 AND j.owner_user_id=$3 AND j.operation='apply'",
          [id, session.tenantId, session.userId],
        )
      ).rows[0];
      if (existing) {
        if (existing.artifact_sha256 !== request.artifactSha256)
          throw new ApplicationError(409, "idempotency_conflict");
        return { id: existing.id, dispatched: existing.status !== null };
      }
      const prepared = await this.planInput(
        client,
        session,
        parent.instance_id,
      );
      const expected =
        purpose === "standard" ? prepared.plan : { ...prepared.plan, purpose };
      if (canonicalJson(expected) !== canonicalJson(parent.inputs))
        throw new ApplicationError(409, "application_plan_artifact_invalid");
      const created = (
        await client.query<{ id: string }>(
          "INSERT INTO lzc.application_jobs(id,tenant_id,instance_id,owner_user_id,issuer_session_id,idempotency_key,operation,inputs,binding_sha256,expires_at,plan_id,artifact_sha256) SELECT $1,$2,$3,$4,$5,$6,'apply',$7::jsonb,$8,lzc_auth.application_job_expiry($5,$3,$9::timestamptz),$6,$10 FROM lzc.stackit_identities i WHERE i.user_id=$4 AND i.issuer='https://accounts.stackit.cloud' AND i.revoked_at IS NULL AND i.valid_until>now() RETURNING id",
          [
            randomUUID(),
            session.tenantId,
            parent.instance_id,
            session.userId,
            session.id,
            id,
            JSON.stringify(parent.inputs),
            parent.binding_sha256,
            session.expiresAt,
            request.artifactSha256,
          ],
        )
      ).rows[0];
      if (!created)
        throw new ApplicationError(403, "application_job_identity_unavailable");
      await client.query(
        "SELECT lzc_auth.bind_application_job_execution($1,$2)",
        [session.id, created.id],
      );
      return { id: created.id, dispatched: false };
    });
    if (job.dispatched) return { jobId: job.id, dispatched: false };
    return this.dispatchJob(session, job.id, { confirmPlan: true });
  }

  async retryApply(session: Session, applyId: string, input: unknown) {
    const sourceId = z.uuid().parse(applyId);
    const request = z.strictObject({ idempotencyKey: z.uuid() }).parse(input);
    const source = await this.work(
      session,
      "order",
      async (client) =>
        (
          await client.query<{
            instance_id: string;
            status: string;
            reviewed: boolean;
          }>(
            "SELECT j.instance_id,d.status,lzc_auth.application_recovery_replan_approved(j.id) AS reviewed FROM lzc.application_jobs j JOIN lzc.application_dispatches d ON d.job_id=j.id WHERE j.id=$1 AND j.tenant_id=$2 AND j.owner_user_id=$3 AND j.operation='apply'",
            [sourceId, session.tenantId, session.userId],
          )
        ).rows[0],
    );
    if (!source)
      throw new ApplicationError(404, "application_apply_retry_unavailable");
    if (source.status === "reconciliation_required" && !source.reviewed) {
      await prepareApplyRetryRecovery({
        check: () => this.checkRecoveryReplan(session, sourceId),
        approve: (input) =>
          this.approveRecoveryReplan(session, sourceId, input),
      });
    }
    return this.startPlanFor(session, source.instance_id, request, sourceId);
  }

  async startPlan(session: Session, instanceId: string, input: unknown) {
    return this.startPlanFor(session, instanceId, input);
  }

  private async startPlanFor(
    session: Session,
    instanceId: string,
    input: unknown,
    retrySource?: string,
  ) {
    const id = z.uuid().parse(instanceId);
    const request = z
      .strictObject({
        idempotencyKey: z.uuid(),
        purpose: applicationPlanPurposeSchema.default("standard"),
      })
      .parse(input);
    if (!this.executionCapabilities().planEnabled)
      throw new ApplicationError(503, "application_dispatch_disabled");
    const existing = await this.work(session, "order", async (client) => {
      await this.requireActiveOrder(client, session, id);
      return (
        await client.query<{
          id: string;
          purpose: string;
          retry_source: string | null;
        }>(
          "SELECT j.id,coalesce(j.inputs->>'purpose','standard') AS purpose,retry.source_apply_id AS retry_source FROM lzc.application_jobs j JOIN lzc.application_dispatches d ON d.job_id=j.id LEFT JOIN lzc.application_apply_retries retry ON retry.plan_job_id=j.id WHERE j.instance_id=$1 AND j.owner_user_id=$2 AND j.idempotency_key=$3 AND j.operation='plan'",
          [id, session.userId, request.idempotencyKey],
        )
      ).rows[0];
    });
    if (
      existing &&
      (existing.purpose !== request.purpose ||
        (existing.retry_source ?? null) !== (retrySource ?? null))
    )
      throw new ApplicationError(409, "idempotency_conflict");
    if (existing) return { jobId: existing.id, dispatched: false };
    const job = await this.prepareJob(
      session,
      id,
      {
        ...request,
        confirmPlan: true,
      },
      retrySource,
    );
    return this.dispatchJob(session, job.id, { confirmPlan: true });
  }

  prepareJob(
    session: Session,
    instanceId: string,
    input: unknown,
    retrySource?: string,
  ) {
    const id = z.uuid().parse(instanceId);
    const request = z
      .strictObject({
        idempotencyKey: z.uuid(),
        confirmPlan: z.literal(true),
        purpose: applicationPlanPurposeSchema.default("standard"),
      })
      .parse(input);
    if (
      request.purpose !== "standard" &&
      !this.executionCapabilities().maintenanceEnabled
    )
      throw new ApplicationError(503, "application_maintenance_disabled");
    return this.work(session, "order", async (client) => {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        [
          `application-job:${session.tenantId}:${session.userId}:${request.idempotencyKey}`,
        ],
      );
      const prepared = await this.planInput(client, session, id);
      const plan =
        request.purpose === "standard"
          ? prepared.plan
          : { ...prepared.plan, purpose: request.purpose };
      if (
        !applicationExecutionRevisionSchema.safeParse(
          prepared.plan.acceleratorRevision,
        ).success ||
        this.dispatch?.runner.supportsAccelerator?.(
          prepared.plan.acceleratorRevision,
        ) === false
      )
        throw new ApplicationError(
          409,
          "application_execution_package_unavailable",
        );
      const bindingHash = createHash("sha256")
        .update(JSON.stringify(plan))
        .digest("hex");
      type JobRow = {
        id: string;
        instance_id: string;
        binding_sha256: string;
        expires_at: Date;
        revoked_at: Date | null;
        claimed_at: Date | null;
        retry_source: string | null;
      };
      const existing = (
        await client.query<JobRow>(
          "SELECT j.*,g.revoked_at,c.claimed_at,retry.source_apply_id AS retry_source FROM lzc.application_jobs j JOIN lzc.application_job_grants g ON g.job_id=j.id LEFT JOIN lzc.application_job_claims c ON c.job_id=j.id LEFT JOIN lzc.application_apply_retries retry ON retry.plan_job_id=j.id WHERE j.tenant_id=$1 AND j.owner_user_id=$2 AND j.idempotency_key=$3",
          [session.tenantId, session.userId, request.idempotencyKey],
        )
      ).rows[0];
      if (
        existing &&
        (existing.instance_id !== id ||
          existing.binding_sha256 !== bindingHash ||
          (existing.retry_source ?? null) !== (retrySource ?? null))
      )
        throw new ApplicationError(409, "idempotency_conflict");
      if (
        existing &&
        (existing.revoked_at ||
          existing.claimed_at ||
          existing.expires_at.getTime() <= Date.now())
      )
        throw new ApplicationError(409, "application_job_grant_unavailable");
      const job =
        existing ??
        (
          await client.query<JobRow>(
            "INSERT INTO lzc.application_jobs(id,tenant_id,instance_id,owner_user_id,issuer_session_id,idempotency_key,operation,inputs,binding_sha256,expires_at) SELECT $1,$2,$3,$4,$5,$6,'plan',$7::jsonb,$8,lzc_auth.application_job_expiry($5,$3,$9::timestamptz) FROM lzc.stackit_identities i WHERE i.user_id=$4 AND i.issuer='https://accounts.stackit.cloud' AND i.revoked_at IS NULL AND i.valid_until>now() RETURNING *",
            [
              randomUUID(),
              session.tenantId,
              id,
              session.userId,
              session.id,
              request.idempotencyKey,
              JSON.stringify(plan),
              bindingHash,
              session.expiresAt,
            ],
          )
        ).rows[0];
      if (!job)
        throw new ApplicationError(403, "application_job_identity_unavailable");
      if (retrySource)
        await client.query(
          "SELECT lzc_auth.bind_application_apply_retry($1,$2,$3)",
          [session.id, retrySource, job.id],
        );
      if (!existing)
        await client.query(
          "SELECT lzc_auth.bind_application_job_execution($1,$2)",
          [session.id, job.id],
        );
      return {
        id: job.id,
        instanceId: id,
        status: "prepared" as const,
        expiresAt: job.expires_at.toISOString(),
        executionEnabled: false as const,
        cloudPlanExecuted: false as const,
      };
    });
  }

  revokeJobGrant(session: Session, jobId: string, input: unknown) {
    const id = z.uuid().parse(jobId);
    z.strictObject({ confirmCredentialGrantRevocation: z.literal(true) }).parse(
      input,
    );
    return this.work(session, "order", async (client) => {
      const grant = (
        await client.query<{ job_id: string; revoked_at: Date }>(
          "UPDATE lzc.application_job_grants SET revoked_at=coalesce(revoked_at,now()) WHERE job_id=$1 RETURNING job_id,revoked_at",
          [id],
        )
      ).rows[0];
      if (!grant)
        throw new ApplicationError(404, "application_job_grant_not_found");
      return { jobId: grant.job_id, revokedAt: grant.revoked_at.toISOString() };
    }).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "40001")
        throw new ApplicationError(
          409,
          "application_credential_grant_consumed",
        );
      throw error;
    });
  }

  approveJobBackend(session: Session, jobId: string, input: unknown) {
    const id = z.uuid().parse(jobId);
    const request = z
      .strictObject({
        stateBackendId: z.uuid(),
        confirmBackendApproval: z.literal(true),
      })
      .parse(input);
    return this.work(session, "publish", async (client) => {
      const job = (
        await client.query<{ instance_id: string }>(
          "SELECT instance_id FROM lzc.application_jobs WHERE id=$1",
          [id],
        )
      ).rows[0];
      if (job) await this.requireActiveOrder(client, session, job.instance_id);
      const approved = (
        await client.query<{
          job_id: string;
          backend_id: string;
          descriptor: unknown;
          expires_at: Date;
        }>("SELECT * FROM lzc_auth.approve_application_job_backend($1,$2,$3)", [
          session.id,
          id,
          request.stateBackendId,
        ])
      ).rows[0];
      if (!approved)
        throw new ApplicationError(
          403,
          "application_backend_approval_unavailable",
        );
      const descriptor = s3BackendDescriptorSchema.parse(approved.descriptor);
      return {
        jobId: approved.job_id,
        backendId: approved.backend_id,
        stateKey: descriptor.key,
        expiresAt: approved.expires_at.toISOString(),
        executionEnabled: false as const,
      };
    });
  }

  claimJobGrant(session: Session, jobId: string) {
    const id = z.uuid().parse(jobId);
    return this.work(session, "order", async (client) => {
      const claimed = (
        await this.jobQuery<{
          job_id: string;
          claimed_at: Date;
          expires_at: Date;
        }>(
          client,
          session,
          id,
          "SELECT * FROM lzc_auth.claim_application_job_grant($1,$2)",
          [session.id, id],
          "claim",
        )
      ).rows[0];
      if (!claimed)
        throw new ApplicationError(
          403,
          "application_credential_grant_unavailable",
        );
      return {
        jobId: claimed.job_id,
        claimedAt: claimed.claimed_at.toISOString(),
        expiresAt: claimed.expires_at.toISOString(),
      };
    });
  }

  private async persistRunnerTicket(
    session: Session,
    jobId: string,
    input: unknown,
    ticket: string,
  ) {
    z.uuid().parse(jobId);
    const binding = applicationRunnerPackageSchema.parse(input);
    const expiresAt = await this.work(session, "order", async (client) => {
      const row = (
        await this.jobQuery<{ expires_at: Date }>(
          client,
          session,
          jobId,
          "SELECT lzc_auth.issue_application_runner_ticket($1,$2,$3,$4,$5,$6) AS expires_at",
          [
            session.id,
            jobId,
            tokenHash(ticket),
            binding.runnerPackageId,
            binding.acceleratorRevision,
            binding.providerLockSha256,
          ],
          "ticket",
          {
            hash: tokenHash(ticket),
            package: binding.runnerPackageId,
            source: binding.acceleratorRevision,
            lock: binding.providerLockSha256,
          },
        )
      ).rows[0];
      if (!row)
        throw new ApplicationError(
          403,
          "application_runner_ticket_unavailable",
        );
      return row.expires_at.toISOString();
    });
    return { ticket, jobId, expiresAt };
  }

  issueRunnerTicket(session: Session, jobId: string, input: unknown) {
    return this.persistRunnerTicket(
      session,
      jobId,
      input,
      randomBytes(32).toString("base64url"),
    );
  }

  async dispatchJob(session: Session, jobId: string, input: unknown) {
    z.uuid().parse(jobId);
    z.strictObject({ confirmPlan: z.literal(true) }).parse(input);
    if (!this.dispatch || !this.executionCapabilities().planEnabled)
      throw new ApplicationError(503, "application_dispatch_disabled");
    const { revision: jobSource, runner } = await this.work(
      session,
      "order",
      async (client) => {
        const result = await client.query<{
          accelerator_revision: string;
          required_package: string | null;
          operation: string;
        }>(
          "SELECT accelerator_revision,operation,lzc_auth.application_dispatch_runtime($3,job_id) AS required_package FROM lzc.application_job_grants WHERE job_id=$1 AND tenant_id=$2",
          [jobId, session.tenantId, session.id],
        );
        const revision =
          applicationRunnerPackageSchema.shape.acceleratorRevision.parse(
            result.rows[0]?.accelerator_revision,
          );
        const runner =
          result.rows[0]?.operation === "plan"
            ? this.planningRunner(result.rows[0]?.required_package ?? null)
            : this.jobRunner(result.rows[0]?.required_package ?? null);
        if (runner.supportsAccelerator?.(revision) === false)
          throw new ApplicationError(
            409,
            "application_execution_package_unavailable",
          );
        return { revision, runner };
      },
    );
    const created = await this.work(session, "order", async (client) => {
      const row = (
        await this.jobQuery<{ created: boolean }>(
          client,
          session,
          jobId,
          "SELECT lzc_auth.reserve_application_dispatch($1,$2) AS created",
          [session.id, jobId],
          "reserve",
        )
      ).rows[0];
      return row?.created === true;
    });
    if (!created) return { jobId, dispatched: false };
    const ticket = randomBytes(32).toString("base64url");
    let recorded = false;
    try {
      await runner.start(
        jobId,
        ticket,
        this.dispatch.origin,
        async (appId, runnerPackageId) => {
          z.uuid().parse(appId);
          await this.persistRunnerTicket(
            session,
            jobId,
            {
              runnerPackageId,
              acceleratorRevision: jobSource,
              providerLockSha256:
                "d40debbff204aee590c2a76d09f6ad3234643329b438fd5c6497de60687f6fa5",
            },
            ticket,
          );
          await this.work(session, "order", async (client) => {
            await this.jobQuery(
              client,
              session,
              jobId,
              "SELECT lzc_auth.bind_application_dispatch($1,$2,$3,$4)",
              [session.id, jobId, appId, runnerPackageId],
              "bind",
              { app: appId, package: runnerPackageId },
            );
          });
          recorded = true;
        },
      );
      if (!recorded)
        throw new ApplicationError(503, "application_dispatch_binding_missing");
      return { jobId, dispatched: true };
    } catch {
      await this.work(session, "order", async (client) => {
        await this.jobQuery(
          client,
          session,
          jobId,
          "SELECT lzc_auth.fail_application_dispatch($1,$2)",
          [session.id, jobId],
          "fail",
        );
      });
      throw new ApplicationError(503, "application_dispatch_failed");
    }
  }

  async resolveRunnerBinding(ticket: string, input: unknown) {
    const binding = applicationRunnerPackageSchema.parse(input);
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticket))
      throw new ApplicationError(401, "invalid_application_runner_ticket");
    const result = await this.pool.query<{ binding: unknown }>(
      "SELECT lzc_auth.application_runner_binding($1,$2) AS binding",
      [tokenHash(ticket), binding.providerLockSha256],
    );
    const resolved = applicationRunnerPackageSchema.safeParse(
      result.rows[0]?.binding,
    );
    if (!resolved.success)
      throw new ApplicationError(401, "invalid_application_runner_ticket");
    return resolved.data;
  }

  private async consumeRunnerTicket(
    ticket: string,
    binding: z.infer<typeof applicationRunnerPackageSchema>,
  ) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticket))
      throw new ApplicationError(401, "invalid_application_runner_ticket");
    const hash = tokenHash(ticket);
    const row = (
      await this.pool.query<{
        job_id: string;
        session_id: string;
        user_id: string;
        tenant_id: string;
        expires_at: Date;
      }>(
        "SELECT * FROM lzc_auth.resolve_delegated_application_runner($1,$2,$3,$4,false) UNION ALL SELECT * FROM lzc_auth.resolve_application_runner_ticket($1,$2,$3,$4)",
        [
          hash,
          binding.runnerPackageId,
          binding.acceleratorRevision,
          binding.providerLockSha256,
        ],
      )
    ).rows[0];
    if (!row)
      throw new ApplicationError(401, "invalid_application_runner_ticket");
    const session: Session = {
      id: row.session_id,
      userId: row.user_id,
      tenantId: row.tenant_id,
      expiresAt: row.expires_at,
      githubId: "",
      login: "",
      csrfToken: "",
    };
    await this.work(session, "order", async (client) => {
      await this.jobQuery(
        client,
        session,
        row.job_id,
        "SELECT lzc_auth.consume_application_runner_ticket($1,$2,$3,$4,$5,$6)",
        [
          session.id,
          row.job_id,
          hash,
          binding.runnerPackageId,
          binding.acceleratorRevision,
          binding.providerLockSha256,
        ],
        "consume",
        {
          hash,
          package: binding.runnerPackageId,
          source: binding.acceleratorRevision,
          lock: binding.providerLockSha256,
        },
      );
    });
    return { session, jobId: row.job_id };
  }

  async releaseRunnerCredential(ticket: string, input: unknown) {
    const binding = applicationRunnerPackageSchema.parse(input);
    const { session, jobId } = await this.consumeRunnerTicket(ticket, binding);
    const credential = await this.releaseJobCredential(
      session,
      jobId,
      binding.acceleratorRevision,
    );
    await this.work(session, "order", async (client) => {
      await client.query("SELECT lzc_auth.assert_retirement_job_release($1)", [
        jobId,
      ]);
      await this.jobQuery(
        client,
        session,
        jobId,
        "SELECT lzc_auth.assert_application_runner_ticket_current($1,$2)",
        [session.id, jobId],
        "assert",
      );
    });
    return credential;
  }

  async runnerInput(ticket: string, input: unknown) {
    const binding = applicationRunnerPackageSchema.parse(input);
    if (!this.backends && !this.options.federation)
      throw new ApplicationError(503, "application_backend_broker_unavailable");
    const { session, jobId } = await this.consumeRunnerTicket(ticket, binding);
    if (this.options.federation) await this.claimJobGrant(session, jobId);
    const credential = this.options.federation
      ? undefined
      : await this.releaseJobCredential(
          session,
          jobId,
          binding.acceleratorRevision,
        );
    const schema = z.object({
      tenantId: z.literal(session.tenantId),
      instanceId: z.uuid(),
      backendId: z.uuid(),
      operation: z.literal("apply").optional(),
      planId: z.uuid().optional(),
      artifactSha256: z.string().optional(),
      runnerPackageId: z.uuid().optional(),
      descriptor: s3BackendDescriptorSchema,
      backendCiphertext: z
        .string()
        .regex(/^[0-9a-f]+$/)
        .nullish(),
      variables: z.strictObject({
        platform_contract: platformContractSchema,
        application: z.record(z.string(), z.json()),
        bucket_naming: z.enum(["legacy", "project-id"]).optional(),
      }),
    });
    const current = () =>
      this.work(session, "order", async (client) => {
        await client.query(
          "SELECT lzc_auth.assert_retirement_job_release($1)",
          [jobId],
        );
        await client.query("SELECT lzc_auth.assert_application_job_group($1)", [
          jobId,
        ]);
        const row = (
          await this.jobQuery<{ context: unknown }>(
            client,
            session,
            jobId,
            "SELECT lzc_auth.application_runner_input_context($1,$2) AS context",
            [session.id, jobId],
            "input",
          )
        ).rows[0];
        const planned = (
          await client.query<{
            purpose: unknown;
            application_upgrade_id?: unknown;
          }>(
            "SELECT coalesce(inputs->>'purpose','standard') AS purpose, inputs->>'applicationUpgradeId' AS application_upgrade_id FROM lzc.application_jobs WHERE id=$1 AND tenant_id=$2",
            [jobId, session.tenantId],
          )
        ).rows[0];
        if (!planned)
          throw new ApplicationError(404, "application_plan_not_found");
        return {
          ...schema.parse(row?.context),
          purpose: applicationPlanPurposeSchema.parse(planned.purpose),
          ...(planned.application_upgrade_id
            ? {
                applicationUpgradeId: z
                  .uuid()
                  .parse(planned.application_upgrade_id),
              }
            : {}),
        };
      });
    const context = await current();
    if (
      context.variables.application.tenant_id !== context.tenantId ||
      context.variables.application.instance_id !== context.instanceId ||
      context.variables.application.configurator_execution !== true ||
      context.descriptor.key !==
        `applications/${context.tenantId}/${context.instanceId}/terraform.tfstate`
    )
      throw new ApplicationError(409, "application_runner_inputs_invalid");
    const backend = this.options.federation
      ? {
          kind: "federated-http" as const,
          address: this.dispatch!.origin + "/api/application-runner/state",
          lockAddress:
            this.dispatch!.origin + "/api/application-runner/state/lock",
          unlockAddress:
            this.dispatch!.origin + "/api/application-runner/state/unlock",
          username: "runner",
          password: ticket,
        }
      : await (async () => {
          const encryptedBackend = context.backendCiphertext
            ? this.artifactCrypto?.decrypt(
                Buffer.from(context.backendCiphertext, "hex"),
                session.tenantId,
                context.backendId,
                `backend:${context.backendId}`,
              )
            : undefined;
          if (context.backendCiphertext && !encryptedBackend)
            throw new ApplicationError(
              503,
              "application_backend_broker_unavailable",
            );
          const backend = s3RunnerBackendSchema.parse(
            encryptedBackend
              ? {
                  kind: "s3",
                  descriptor: context.descriptor,
                  credentials: JSON.parse(encryptedBackend.toString("utf8")),
                }
              : await this.work(session, "order", (client) =>
                  this.backends!.runner(client, session, context.backendId),
                ),
          );
          const descriptor = s3BackendDescriptorSchema.parse({
            ...backend.descriptor,
            key: context.descriptor.key,
            useLockfile: true,
          });
          if (JSON.stringify(descriptor) !== JSON.stringify(context.descriptor))
            throw new ApplicationError(409, "application_backend_changed");
          return { ...backend, descriptor };
        })();
    const variables = z.record(z.string(), z.json()).parse(context.variables);
    const tfvars = serializeTfvars(variables);
    if (Buffer.byteLength(tfvars) > 1024 * 1024)
      throw new ApplicationError(409, "application_runner_inputs_invalid");
    await current();
    await this.work(session, "order", async (client) => {
      await client.query("SELECT lzc_auth.assert_retirement_job_release($1)", [
        jobId,
      ]);
      await this.jobQuery(
        client,
        session,
        jobId,
        "SELECT lzc_auth.assert_application_runner_ticket_current($1,$2)",
        [session.id, jobId],
        "assert",
      );
    });
    const saved =
      context.operation === "apply"
        ? await this.savedPlan(session, z.uuid().parse(context.planId))
        : undefined;
    if (
      saved &&
      (saved.sha256 !== context.artifactSha256 ||
        saved.identity !== binding.runnerPackageId)
    )
      throw new ApplicationError(409, "application_plan_artifact_invalid");
    await current();
    return {
      id: jobId,
      mode:
        context.operation === "apply"
          ? ("application-apply" as const)
          : ("application-plan" as const),
      ...(saved
        ? {
            plan: {
              data: saved.bytes.toString("base64"),
              sha256: saved.sha256,
            },
          }
        : {}),
      acceleratorCommit: binding.acceleratorRevision,
      lockHash: binding.providerLockSha256,
      tfvars,
      variables,
      tfvarsSha256: createHash("sha256").update(tfvars).digest("hex"),
      ...(credential
        ? { key: credential.key }
        : { workloadIdentity: await this.runnerIdentity(ticket, binding) }),
      backend,
      application: {
        tenantId: context.tenantId,
        instanceId: context.instanceId,
        ...("applicationUpgradeId" in context
          ? { applicationUpgradeId: context.applicationUpgradeId as string }
          : {}),
        ...(context.purpose !== "standard" ? { purpose: context.purpose } : {}),
      },
    };
  }

  private async reportWork<T>(
    ticket: string,
    input: unknown,
    task: (
      client: pg.PoolClient,
      session: Session,
      jobId: string,
    ) => Promise<T>,
  ) {
    const binding = applicationRunnerPackageSchema.parse(input);
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticket))
      throw new ApplicationError(401, "invalid_application_runner_ticket");
    const row = (
      await this.pool.query<{
        job_id: string;
        session_id: string;
        user_id: string;
        tenant_id: string;
        expires_at: Date;
      }>(
        "SELECT * FROM lzc_auth.resolve_delegated_application_runner($1,$2,$3,$4,true) UNION ALL SELECT * FROM lzc_auth.resolve_application_runner_report($1,$2,$3,$4)",
        [
          tokenHash(ticket),
          binding.runnerPackageId,
          binding.acceleratorRevision,
          binding.providerLockSha256,
        ],
      )
    ).rows[0];
    if (!row)
      throw new ApplicationError(401, "invalid_application_runner_ticket");
    const session: Session = {
      id: row.session_id,
      userId: row.user_id,
      tenantId: row.tenant_id,
      expiresAt: row.expires_at,
      githubId: "",
      login: "",
      csrfToken: "",
    };
    return withTenant(this.pool, session, async (client) => {
      await client.query(
        "SELECT lzc_auth.authorize_application_execution($1,$2)",
        [session.id, row.job_id],
      );
      return task(client, session, row.job_id);
    });
  }

  async runnerIdentity(ticket: string, binding: unknown) {
    const federation = this.options.federation;
    if (!federation)
      throw new ApplicationError(409, "application_federation_unavailable");
    return this.reportWork(ticket, binding, async (client, session, id) => {
      const row = await client.query(
        "SELECT lzc_auth.federated_application_runner_context($1,$2,$3) AS context",
        [session.id, id, tokenHash(ticket)],
      );
      const context = federatedApplicationContext.parse(row.rows[0]?.context);
      return {
        serviceAccount: context.serviceAccount,
        assertion: await federation.issueAssertion(
          context.tenantId,
          context.profileId,
        ),
      };
    });
  }

  async runnerState(
    ticket: string,
    binding: unknown,
    action: "read" | "write" | "lock" | "unlock",
    lock?: string,
    raw?: unknown,
  ) {
    const federation = this.options.federation;
    if (!federation)
      throw new ApplicationError(409, "application_federation_unavailable");
    return this.reportWork(ticket, binding, async (client, session, id) => {
      const row = await client.query(
        "SELECT lzc_auth.federated_application_state_action($1,$2,$3,$4,$5) AS context",
        [session.id, id, tokenHash(ticket), action, lock ?? null],
      );
      const context = federatedApplicationContext.parse(row.rows[0]?.context);
      if (action === "write" || action === "read")
        return federation.state.transfer(context, id, action, raw);
    });
  }

  runnerStage(ticket: string, binding: unknown, input: unknown) {
    const { stage } = z
      .strictObject({
        stage: z.enum(["initializing", "validating", "planning", "applying"]),
      })
      .parse(input);
    return this.reportWork(ticket, binding, async (client, session, jobId) => {
      await this.jobQuery(
        client,
        session,
        jobId,
        "SELECT lzc_auth.application_report_stage($1,$2,$3)",
        [session.id, jobId, stage],
        "stage",
        { stage },
      );
    });
  }

  async runnerArtifact(ticket: string, binding: unknown, input: unknown) {
    const request = runnerArtifactSchema.parse(input);
    const crypto = this.artifactCrypto;
    if (!crypto)
      throw new ApplicationError(
        503,
        "application_artifact_storage_unavailable",
      );
    const bytes = canonicalBase64(request.data, 16 * 1024 * 1024);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    return this.reportWork(ticket, binding, async (client, session, jobId) => {
      const grant = (
        await client.query<{ owner_user_id: string }>(
          "SELECT owner_user_id FROM lzc.application_job_grants WHERE job_id=$1",
          [jobId],
        )
      ).rows[0];
      if (!grant)
        throw new ApplicationError(403, "application_artifact_unavailable");
      const ciphertext = crypto.encrypt(
        bytes,
        session.tenantId,
        grant.owner_user_id,
        `application-artifact:${jobId}`,
      );
      await this.jobQuery(
        client,
        session,
        jobId,
        "SELECT lzc_auth.application_report_record($1,$2,'artifact',$3,$4,$5,false)",
        [
          session.id,
          jobId,
          ciphertext,
          sha256,
          JSON.stringify(request.summary),
        ],
        "record",
        {
          kind: "artifact",
          cipher: ciphertext.toString("hex"),
          sha: sha256,
          summary: request.summary,
          truncated: false,
        },
      );
      return { sha256 };
    });
  }

  async runnerOutput(ticket: string, binding: unknown, input: unknown) {
    const output = z
      .strictObject({
        text: z.string().max(2 * 1024 * 1024),
        truncated: z.boolean(),
      })
      .parse(input);
    const crypto = this.artifactCrypto;
    if (!crypto)
      throw new ApplicationError(
        503,
        "application_artifact_storage_unavailable",
      );
    const bytes = Buffer.from(output.text);
    if (!bytes.length || bytes.length > 2 * 1024 * 1024)
      throw new ApplicationError(400, "application_output_invalid");
    let reportedJob: string | undefined;
    await this.reportWork(ticket, binding, async (client, session, jobId) => {
      reportedJob = jobId;
      const grant = (
        await client.query<{ owner_user_id: string }>(
          "SELECT owner_user_id FROM lzc.application_job_grants WHERE job_id=$1",
          [jobId],
        )
      ).rows[0];
      if (!grant)
        throw new ApplicationError(403, "application_output_unavailable");
      const ciphertext = crypto.encrypt(
        bytes,
        session.tenantId,
        grant.owner_user_id,
        `application-output:${jobId}`,
      );
      await this.jobQuery(
        client,
        session,
        jobId,
        "SELECT lzc_auth.application_report_record($1,$2,'output',$3,$4,NULL,$5)",
        [
          session.id,
          jobId,
          ciphertext,
          createHash("sha256").update(bytes).digest("hex"),
          output.truncated,
        ],
        "record",
        {
          kind: "output",
          cipher: ciphertext.toString("hex"),
          sha: createHash("sha256").update(bytes).digest("hex"),
          summary: null,
          truncated: output.truncated,
        },
      );
    });
    if (reportedJob) this.outputUpdates.emit(reportedJob);
  }

  async runnerRecovery(ticket: string, binding: unknown, input: unknown) {
    const request = z
      .strictObject({
        data: z.string(),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .parse(input);
    const crypto = this.artifactCrypto;
    if (!crypto)
      throw new ApplicationError(
        503,
        "application_artifact_storage_unavailable",
      );
    const bytes = canonicalBase64(request.data, 16 * 1024 * 1024);
    const hash = createHash("sha256").update(bytes).digest("hex");
    const state = z
      .object({
        version: z.literal(4),
        lineage: z.guid(),
        serial: z.number().int().nonnegative(),
        resources: z.array(z.unknown()),
      })
      .safeParse(JSON.parse(bytes.toString("utf8")));
    if (hash !== request.sha256 || !state.success)
      throw new ApplicationError(400, "application_recovery_invalid");
    return this.reportWork(ticket, binding, async (client, session, jobId) => {
      if (this.options.federation) {
        const row = await client.query(
          "SELECT lzc_auth.federated_application_runner_context($1,$2,$3) AS context",
          [session.id, jobId, tokenHash(ticket)],
        );
        const context = federatedApplicationContext.parse(row.rows[0]?.context);
        verifyFederatedState(
          JSON.parse(bytes.toString("utf8")),
          context.instanceId,
        );
      }
      const ciphertext = crypto.encrypt(
        bytes,
        session.tenantId,
        session.userId,
        `application-recovery:${jobId}`,
      );
      await this.jobQuery(
        client,
        session,
        jobId,
        "SELECT false",
        [],
        "record",
        {
          kind: "recovery",
          cipher: ciphertext.toString("hex"),
          sha: hash,
          summary: null,
          truncated: false,
        },
      );
      return { sha256: hash };
    });
  }

  runnerResult(ticket: string, binding: unknown, input: unknown) {
    const result = planResultSchema.parse(input);
    return this.reportWork(ticket, binding, async (client, session, jobId) => {
      await this.jobQuery(
        client,
        session,
        jobId,
        "SELECT lzc_auth.application_report_result($1,$2,$3,$4,$5,$6)",
        [
          session.id,
          jobId,
          result.status,
          result.status === "succeeded"
            ? (result.artifactSha256 ?? null)
            : null,
          result.status === "succeeded"
            ? JSON.stringify(result.summary ?? null)
            : null,
          result.status === "failed" ? result.errorCode : null,
        ],
        "result",
        {
          status: result.status,
          sha: result.status === "succeeded" ? result.artifactSha256 : null,
          summary: result.status === "succeeded" ? result.summary : null,
          error: result.status === "failed" ? result.errorCode : null,
        },
      );
    });
  }

  async releaseJobCredential(
    session: Session,
    jobId: string,
    acceleratorRevision: string,
  ) {
    z.uuid().parse(jobId);
    applicationExecutionRevisionSchema.parse(acceleratorRevision);
    if (!this.profiles || !this.secrets)
      throw new ApplicationError(
        503,
        "application_credential_broker_unavailable",
      );
    await this.claimJobGrant(session, jobId);
    const contextSchema = z.strictObject({
      jobId: z.literal(jobId),
      acceleratorRevision: z.literal(acceleratorRevision),
      organizationId: z.uuid(),
      credentialProfileId: z.uuid(),
      credentialVersion: z.number().int().positive(),
      credentialKeyId: z.string().min(1),
      expiresAt: z.iso.datetime({ offset: true }),
      credentialOwnerId: z.uuid().optional(),
      serviceAccount: z.string().min(1).optional(),
    });
    const current = () =>
      this.work(session, "order", async (client) => {
        await client.query("SELECT lzc_auth.assert_application_job_group($1)", [
          jobId,
        ]);
        const row = (
          await this.jobQuery<{ context: unknown }>(
            client,
            session,
            jobId,
            "SELECT lzc_auth.application_job_credential_context($1,$2) AS context",
            [session.id, jobId],
            "credential",
          )
        ).rows[0];
        return contextSchema.parse(row?.context);
      });
    const context = await current();
    if (context.credentialOwnerId) {
      if (!this.profiles.verifyDelegated)
        throw new ApplicationError(
          503,
          "application_credential_broker_unavailable",
        );
      const secret = await this.secrets.get(
        { tenantId: session.tenantId, userId: context.credentialOwnerId },
        context.credentialProfileId,
      );
      if (
        secret.version !== context.credentialVersion ||
        secret.key.credentials.kid !== context.credentialKeyId ||
        secret.key.credentials.iss !== context.serviceAccount
      )
        throw new ApplicationError(409, "application_credential_changed");
      const check = await this.profiles.verifyDelegated(
        secret.key,
        context.organizationId,
      );
      if (
        check.status !== "passed" ||
        check.organizationId !== context.organizationId
      )
        throw new ApplicationError(403, "application_execution_unavailable");
      const finalContext = await current();
      if (Date.parse(finalContext.expiresAt) <= Date.now())
        throw new ApplicationError(403, "application_credential_grant_expired");
      return { ...finalContext, key: secret.key };
    }
    const verified = await this.profiles.verifyForPreparation(
      session,
      context.credentialProfileId,
      context.organizationId,
    );
    if (
      verified.check.status !== "passed" ||
      verified.check.organizationId !== context.organizationId ||
      verified.version !== context.credentialVersion ||
      verified.keyId !== context.credentialKeyId
    )
      throw new ApplicationError(409, "application_credential_changed");
    const secret = await this.secrets.get(session, context.credentialProfileId);
    if (
      secret.version !== context.credentialVersion ||
      secret.key.credentials.kid !== context.credentialKeyId
    )
      throw new ApplicationError(409, "application_credential_changed");
    const profile = (await this.profiles.list(session)).find(
      (item) => item.id === context.credentialProfileId,
    );
    if (
      profile?.state !== "stored" ||
      profile.keyId !== context.credentialKeyId ||
      profile.serviceAccount !== secret.key.credentials.iss
    )
      throw new ApplicationError(409, "application_credential_changed");
    const finalContext = await current();
    if (Date.parse(finalContext.expiresAt) <= Date.now())
      throw new ApplicationError(403, "application_credential_grant_expired");
    return { ...finalContext, key: secret.key };
  }

  private async planInput(client: pg.PoolClient, session: Session, id: string) {
    const instances = await client.query<InstanceRow>(
      "SELECT i.* FROM lzc.application_instances i WHERE i.id=$1 AND i.requested_by=$2 AND NOT EXISTS(SELECT 1 FROM lzc.application_order_deletions deleted WHERE deleted.instance_id=i.id AND deleted.tenant_id=i.tenant_id)",
      [id, session.userId],
    );
    let row = instances.rows[0];
    if (!row) throw new ApplicationError(404, "application_instance_not_found");
    const upgrade = await readApplicationUpgradeContext(
      client,
      session,
      row.id,
    );
    if (upgrade.bindingId)
      row = {
        ...row,
        version_id: upgrade.effectiveVersionId,
        deployment_policy: upgrade.effectiveDeploymentPolicy,
        parameters: upgrade.effectiveParameters,
        resolved_settings: upgrade.effectiveSettings,
      };
    const versions = await client.query<VersionRow>(
      "SELECT * FROM lzc.application_template_versions WHERE id=$1",
      [row.version_id],
    );
    const storedVersion = versions.rows[0];
    const published =
      storedVersion && upgrade.bindingId
        ? {
            ...storedVersion,
            platform_revision: upgrade.effectivePlatformRevision,
            deployment_policy: upgrade.effectiveDeploymentPolicy,
          }
        : storedVersion;
    if (!published?.platform_revision || !published.target_key)
      throw new ApplicationError(409, "application_platform_contract_required");
    if (row.deployment_policy !== published.deployment_policy)
      throw new ApplicationError(409, "application_policy_mismatch");
    const identity = (
      await client.query<{
        email: string;
        organization_id: string;
        role: "platform-engineer" | "application-owner";
      }>(
        "SELECT i.email,t.organization_id,CASE WHEN 'platform-engineer'=ANY(m.product_roles) THEN 'platform-engineer' ELSE 'application-owner' END AS role FROM lzc.stackit_identities i JOIN lzc.memberships m ON m.user_id=i.user_id AND m.tenant_id=$2 JOIN lzc.tenants t ON t.id=m.tenant_id AND t.organization_id IS NOT NULL AND t.archived_at IS NULL WHERE i.user_id=$1 AND i.issuer='https://accounts.stackit.cloud' AND i.revoked_at IS NULL AND i.valid_until>now()",
        [session.userId, session.tenantId],
      )
    ).rows[0];
    if (!identity)
      throw new ApplicationError(403, "verified_application_identity_required");
    if (
      row.resolved_settings.owner_email != null &&
      row.resolved_settings.owner_email !== identity.email
    )
      throw new ApplicationError(409, "application_owner_identity_changed");
    const contracts = await client.query<ContractRow>(
      "SELECT * FROM lzc.application_platform_contracts WHERE revision=$1",
      [published.platform_revision],
    );
    const approved = contracts.rows[0];
    if (!approved)
      throw new ApplicationError(409, "application_platform_contract_required");
    const template = version(published).template;
    requireSeparateInitialOwner(template, identity.email);
    const resolved = resolveApplicationOrder(
      version(published),
      {
        versionId: published.id,
        idempotencyKey: row.idempotency_key,
        name: row.name,
        ...(row.lifetime_deletion_accepted
          ? { acceptLifetimeDeletion: true }
          : {}),
        parameters: row.parameters,
      },
      { verifiedStackitEmail: identity.email },
    );
    if (row.resolved_settings.owner_email == null) {
      try {
        const completed = await client.query<InstanceRow>(
          "SELECT completed.* FROM lzc_auth.complete_application_order_identity($1,$2,$3::jsonb) completed",
          [
            session.id,
            row.id,
            JSON.stringify({
              ...resolved.resolution.settings,
              owner_email: identity.email,
            }),
          ],
        );
        const completedRow = completed.rows[0];
        if (!completedRow)
          throw new ApplicationError(
            409,
            "application_order_identity_completion_unavailable",
          );
        row = completedRow;
      } catch (cause) {
        if (
          cause instanceof Error &&
          "code" in cause &&
          cause.code === "40001" &&
          [
            "application_owner_identity_changed",
            "application_order_identity_completion_unavailable",
          ].includes(cause.message)
        )
          throw new ApplicationError(409, cause.message);
        throw cause;
      }
    }
    if (resolved.resolution.qualificationBlockers.length)
      throw new ApplicationError(409, "application_parameters_not_qualified");
    const execution = availableApplicationExecutionContext(
      await readApplicationExecutionContext(client, session, row.id),
      this.dispatch?.runner,
    );
    if (this.dispatch && execution.sourceStatus === "withdrawn")
      throw new ApplicationError(409, "application_execution_source_withdrawn");
    if (this.dispatch && execution.sourceStatus === "unavailable")
      throw new ApplicationError(
        409,
        "application_execution_package_unavailable",
      );
    const settings = resolved.resolution.settings;
    const observability = objectValue(settings.observability);
    if (
      applicationPlanScopeIssues(template, settings, execution.revision).length
    )
      throw new ApplicationError(409, "application_plan_scope_not_supported");
    const platform = contract(approved).document;
    if (
      platform.targets[published.target_key]?.audit_router &&
      ![
        "c83f3d910ab20131d1cba898023317c0e818843b",
        "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
        applicationExecutionCurrentRevision,
      ].includes(execution.revision)
    )
      throw new ApplicationError(
        409,
        "application_audit_execution_upgrade_required",
      );
    const plan = compileApplicationPlan({
      platform,
      template: {
        schema_version: 2,
        tenant_id: session.tenantId,
        id: `template-${template.id}`,
        version: published.version,
        status: "published",
        accelerator_revision: execution.revision,
        platform_revision: published.platform_revision,
        target_keys: [published.target_key],
        apply_policy: published.deployment_policy,
        env: settings.env ?? "dev",
        network_enabled: settings.network_enabled,
        network_prefix_length: settings.network_prefix_length ?? null,
        parameter_policy: template.parameterPolicy ?? {
          schema_version: 1,
          fields: {},
        },
        ...(template.accessProfile
          ? { access_profile: template.accessProfile }
          : {}),
        ...(!template.accessProfile &&
        typeof settings.automation_role === "string"
          ? { automation_role: settings.automation_role }
          : {}),
        custom_roles: template.accessProfile
          ? []
          : (settings.custom_roles ?? []),
        role_assignments: template.accessProfile
          ? []
          : (settings.role_assignments ?? []),
        services: {
          ...(settings.git !== undefined ? { git: settings.git } : {}),
          secretsmanager_enabled: settings.secretsmanager_enabled === true,
          observability: {
            enabled: observability.enabled === true,
            plan_name:
              observability.plan_name ??
              `Observability-Starter-${template.region.toUpperCase()}`,
            acl: observability.acl ?? [],
          },
        },
      },
      context: {
        tenant_id: session.tenantId,
        user_id: session.userId,
        instance_id: row.id,
        role: identity.role,
        verified_stackit_email: identity.email,
        stackit_organization_id: identity.organization_id,
        allowed_accelerator_revision:
          applicationAcceleratorRevisionSchema.parse(execution.revision),
      },
      request: {
        name: row.name,
        target_key: published.target_key,
        parameters: row.parameters,
      },
    });
    return {
      kind: "application-plan-input" as const,
      cloudPlanExecuted: false as const,
      requiresExplicitApplyApproval: true as const,
      plan: {
        ...plan,
        variables: {
          ...plan.variables,
          ...applicationExecutionNativeOverrides(
            execution.originRevision,
            execution.revision,
          ),
        },
        ...(execution.bindingId
          ? { executionBindingId: execution.bindingId }
          : {}),
        ...(upgrade.bindingId
          ? { applicationUpgradeId: upgrade.bindingId }
          : {}),
      },
      blockers: this.executionCapabilities().planEnabled
        ? []
        : [
            "Der isolierte Application-Plan-Runner ist noch nicht freigegeben. Es wurde kein Cloud-Plan ausgeführt.",
          ],
    };
  }
}
