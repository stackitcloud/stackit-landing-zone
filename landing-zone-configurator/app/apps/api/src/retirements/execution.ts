import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  firewallRunChallengeSchema,
  firewallStateAppliances,
  type RetirementAutomationSnapshot,
  retirementApplyRequestSchema,
  retirementAutomationSnapshotSchema,
  retirementExecutionReviewSchema,
  retirementOutputSchema,
  retirementPlanFailureCodeSchema,
  retirementPlanRequestSchema,
  sealedFirewallRunAccessSchema,
  verifyFederatedState,
} from "@lzc/contracts";
import {
  assertRetirementProtectedResources,
  bucketCleanupErrors,
  retirementBuckets,
  retirementInventory,
  retirementInventorySchema,
  retirementPlanProjection,
  retirementPrivateTargets,
  retirementStateSha256,
  retirementWorkerInputSchema,
  type StackitRetirementCloud,
  verifyRetirementApply,
  verifyRetirementPlan,
  verifyRetirementState,
} from "@lzc/contracts/recovery";
import type pg from "pg";
import { z } from "zod";
import { type Session, tokenHash } from "../auth/store.js";
import {
  CredentialError,
  type PostgresCredentialProfiles,
} from "../credentials/profiles.js";
import type { CredentialSecrets } from "../credentials/secrets.js";
import type { PlanRunner } from "../plans/cloud-foundry.js";
import { type ArtifactCrypto, canonicalBase64 } from "../plans/crypto.js";
import { FirewallRelay } from "../plans/firewall-relay.js";
import { PlanInspectionError } from "../plans/inspection-error.js";
import { type RetirementActor, withRetirementActor } from "./authority.js";
import type { ApplicationRetirementCustody } from "./customer-state.js";
import {
  retirementPlanRunner,
  supportsRetirementFirewallPolicy,
} from "./runtime.js";
import { retirementSourceInputs } from "./source-inputs.js";

const fail = (code: string, status = 409) => new CredentialError(status, code);
const bytes = z.preprocess(
  (value) =>
    typeof value === "string" && /^\\x[0-9a-f]+$/i.test(value)
      ? Buffer.from(value.slice(2), "hex")
      : value,
  z.instanceof(Buffer),
);
const sha = (value: Buffer) => createHash("sha256").update(value).digest("hex");
const json = z.record(z.string(), z.json());
const templateSchema = retirementWorkerInputSchema.omit({
  key: true,
  workloadIdentity: true,
  backend: true,
  plan: true,
});
const scopeSchema = z.object({
  id: z.uuid(),
  retirement_id: z.uuid(),
  instance_id: z.uuid().nullable(),
  application_expiry_authority_id: z.uuid().nullable().optional(),
  stage: z.enum([
    "private_workloads",
    "remove_application",
    "remove_projects",
    "finalize_folders",
    "complete",
  ]),
  current_state_ciphertext: bytes,
  current_state_sha256: z.string(),
  state_version: z.coerce.number().int().positive(),
});
const inventorySchema = z.object({
  id: z.uuid(),
  generation: z.coerce.number().int().positive(),
  scope_key: z.string(),
  inventory_ciphertext: bytes,
  source_ciphertext: bytes,
});
const grantSchema = z.object({
  id: z.uuid(),
  operator_id: z.uuid(),
  credential_profile_id: z.uuid(),
  credential_version: z.coerce.number().int().positive(),
  credential_key_id: z.string(),
  cleanup_project_id: z.uuid(),
  witness_ciphertext: bytes,
});
const contextSchema = z.object({
  retirementId: z.uuid(),
  generation: z.coerce.number().int().positive(),
  organizationId: z.uuid(),
  notBefore: z.string(),
  scope: scopeSchema,
  inventory: inventorySchema,
  grant: grantSchema,
});
const jobSchema = z.object({
  id: z.uuid(),
  retirement_id: z.uuid(),
  scope_id: z.uuid(),
  generation: z.coerce.number().int().positive(),
  operator_id: z.uuid(),
  issuer_session_id: z.uuid(),
  automation_id: z.uuid().nullable().optional(),
  operation: z.enum(["plan", "apply"]),
  phase: z.enum([
    "private_workloads",
    "remove_application",
    "remove_projects",
    "finalize_folders",
  ]),
  source_revision: z.string(),
  provider_lock_sha256: z.string(),
  variables_sha256: z.string(),
  binding_sha256: z.string(),
  input_ciphertext: bytes,
  before_state_ciphertext: bytes,
  state_version: z.coerce.number().int().positive(),
  status: z.string(),
  native_status: z.enum(["succeeded", "failed"]).nullable(),
  runner_app_id: z.uuid().nullable(),
  runner_package_id: z.uuid().nullable(),
  artifact_ciphertext: bytes.nullable(),
  artifact_sha256: z.string().nullable(),
  plan_id: z.uuid().nullable(),
  projection: z.unknown().nullable(),
  recovery_ciphertext: bytes.nullable(),
  result: z.unknown().nullable(),
  expires_at: z.coerce.date(),
  stopped_at: z.coerce.date().nullable(),
});
const runnerContextSchema = z.object({
  job: jobSchema,
  scope: scopeSchema,
  inventory: inventorySchema,
  grant: grantSchema,
  organizationId: z.uuid(),
  plan: jobSchema.nullable(),
});
const resultSchema = z.strictObject({
  status: z.enum(["succeeded", "failed"]),
  stateSha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  removed: z.array(z.unknown()).optional(),
  completedDeletes: z.array(z.string()).max(20000).optional(),
  recoveryRequired: z.literal(true).optional(),
  errorCode: z
    .enum([
      "retirement_folder_purge_pending",
      "retirement_native_apply_failed",
      "retirement_network_cleanup_failed",
      "retirement_apply_outcome_unconfirmed",
      "retirement_native_plan_failed",
      "retirement_plan_outcome_unconfirmed",
      "retirement_runner_stopped_before_apply",
    ])
    .or(retirementPlanFailureCodeSchema)
    .or(z.enum(bucketCleanupErrors))
    .nullable()
    .optional(),
});
/** Separate, source-bound destruction capability. No requester identity is borrowed. */
export class RetirementExecution {
  constructor(
    private readonly pool: pg.Pool,
    private readonly crypto: ArtifactCrypto,
    private readonly profiles: Pick<
      PostgresCredentialProfiles,
      "verifyForPreparation"
    > &
      Partial<
        Pick<
          PostgresCredentialProfiles,
          "verifyDelegated" | "retirementIdentity"
        >
      >,
    private readonly secrets: CredentialSecrets,
    private readonly cloud: Pick<
      StackitRetirementCloud,
      "control" | "targets" | "folderChildren"
    > &
      Partial<
        Pick<
          StackitRetirementCloud,
          "projectDeletion" | "projectComplianceLock"
        >
      >,
    private readonly controlProjectIds: readonly string[],
    private readonly runner: PlanRunner,
    private readonly origin: string,
    private readonly applicationExpiryEnabled = false,
    private readonly issueAssertion?: (
      workspaceId: string,
      profileId: string,
    ) => Promise<string>,
    private readonly custody?: ApplicationRetirementCustody,
    private readonly customerCipher = false,
    private readonly retained: readonly PlanRunner[] = [],
    private readonly federatedPlatform = false,
  ) {
    z.array(z.uuid()).min(1).max(32).parse(controlProjectIds);
    if (
      !runner.retirementEnabled ||
      !runner.preview ||
      !runner.supportsRetirement ||
      !runner.supportsArtifact ||
      !runner.isStopped
    )
      throw Error("Qualified retirement runner required");
  }
  private jobRunner(identity?: string | null) {
    const runner = this.historicalRunner(identity);
    if (runner.executionRetired) throw fail("retirement_source_unavailable");
    return runner;
  }
  private planningRunner(identity?: string | null) {
    const successor =
      identity &&
      this.retained.find(
        (runner) =>
          !runner.executionRetired &&
          runner.maintenancePredecessors?.includes(identity),
      );
    return successor || this.jobRunner(identity);
  }
  private historicalRunner(identity?: string | null) {
    if (!identity || this.runner.supportsArtifact?.(identity))
      return this.runner;
    const retained = this.retained.find((runner) =>
      runner.supportsArtifact?.(identity),
    );
    if (!retained) throw fail("retirement_source_unavailable");
    return retained;
  }
  private async forScope(
    actor: Pick<RetirementActor, "tenantId" | "userId"> & {
      id?: string;
      runnerTicket?: string;
    },
    id: string,
    jobId?: string,
  ) {
    if (!this.custody) return this;
    const access = await this.custody.open(actor, id, jobId);
    return new RetirementExecution(
      this.pool,
      access.crypto,
      this.profiles,
      this.secrets,
      this.cloud,
      this.controlProjectIds,
      this.runner,
      this.origin,
      this.applicationExpiryEnabled,
      this.issueAssertion,
      undefined,
      true,
      this.retained,
      "platformProfileId" in access,
    );
  }
  // Share one customer key read across progress updates for an active ticket.
  // Authorization is checked on every call, including hits. Keys never leave memory.
  private readonly ticketCiphers = new Map<
    string,
    { until: number; scope: Promise<RetirementExecution> }
  >();
  private async forTicket(ticket: string, recovery = false) {
    if (!this.custody) return this;
    const { identity, context } = await this.resolve(ticket, recovery);
    const now = Date.now();
    for (const [id, entry] of this.ticketCiphers)
      if (entry.until <= now) this.ticketCiphers.delete(id);
    const id = context.job.id;
    const cached = this.ticketCiphers.get(id);
    if (cached) return cached.scope;
    const scope = this.forScope(identity, context.job.retirement_id, id);
    if (this.ticketCiphers.size >= 32) return scope;
    const entry = { until: now + 60000, scope };
    this.ticketCiphers.set(id, entry);
    const timer = setTimeout(() => {
      if (this.ticketCiphers.get(id) === entry) this.ticketCiphers.delete(id);
    }, 60000);
    timer.unref();
    try {
      return await scope;
    } catch (error) {
      if (this.ticketCiphers.get(id) === entry) this.ticketCiphers.delete(id);
      throw error;
    }
  }
  private decrypt(
    identity: Pick<Session, "tenantId">,
    retirementId: string,
    cipher: Buffer,
    aad: string,
  ) {
    return this.crypto.decrypt(cipher, identity.tenantId, retirementId, aad);
  }
  private opened(
    identity: Pick<Session, "tenantId">,
    context: z.infer<typeof contextSchema>,
  ) {
    const { scope, inventory, retirementId } = context;
    const aad = `retirement:${retirementId}:${inventory.generation}:${inventory.scope_key}`;
    const baseline = retirementInventorySchema.parse(
      JSON.parse(
        this.decrypt(
          identity,
          retirementId,
          inventory.inventory_ciphertext,
          `${aad}:inventory`,
        ).toString("utf8"),
      ),
    );
    const source = json.parse(
      JSON.parse(
        this.decrypt(
          identity,
          retirementId,
          inventory.source_ciphertext,
          `${aad}:source`,
        ).toString("utf8"),
      ),
    );
    const state = JSON.parse(
      this.decrypt(
        identity,
        retirementId,
        scope.current_state_ciphertext,
        `retirement-state:${scope.id}`,
      ).toString("utf8"),
    );
    if (retirementStateSha256(state) !== scope.current_state_sha256)
      throw fail("retirement_state_changed");
    const before = retirementInventory(state, { includePrivate: true });
    verifyRetirementState(before, baseline);
    return { baseline, source, before, state };
  }
  private template(
    identity: Pick<Session, "tenantId">,
    job: z.infer<typeof jobSchema>,
  ) {
    return templateSchema.parse(
      JSON.parse(
        this.decrypt(
          identity,
          job.retirement_id,
          job.input_ciphertext,
          `retirement-job:${job.id}:input`,
        ).toString("utf8"),
      ),
    );
  }
  private async context(
    session: RetirementActor,
    id: string,
    generation: number,
    scope: string,
  ) {
    return withRetirementActor(this.pool, session, async (c) =>
      contextSchema.parse(
        (
          await c.query(
            "SELECT lzc_auth.retirement_scope_context($1,$2,$3,$4) AS value",
            [session.id, id, generation, scope],
          )
        ).rows[0].value,
      ),
    );
  }
  private async grantIdentity(
    session: RetirementActor,
    context: Pick<z.infer<typeof contextSchema>, "grant" | "organizationId">,
  ) {
    const grant = context.grant;
    if (grant.credential_key_id === "wif:" + grant.credential_profile_id) {
      if (
        !this.issueAssertion ||
        !this.profiles.retirementIdentity ||
        grant.credential_version !== 1
      )
        throw fail("retirement_cleanup_identity_unverified");
      const checked = await this.profiles.verifyForPreparation(
        session,
        grant.credential_profile_id,
        context.organizationId,
      );
      if (
        checked.keyId !== grant.credential_key_id ||
        checked.version !== grant.credential_version ||
        checked.check.status !== "passed" ||
        checked.check.organizationId !== context.organizationId
      )
        throw fail("retirement_cleanup_identity_unverified");
      return this.profiles.retirementIdentity(
        session,
        grant.credential_profile_id,
      );
    }
    if (this.issueAssertion)
      throw fail("retirement_cleanup_identity_unverified");
    const secret = await this.secrets.get(session, grant.credential_profile_id);
    const check =
      "approvalId" in session
        ? {
            check: await this.profiles.verifyDelegated?.(
              secret.key,
              context.organizationId,
            ),
            version: secret.version,
            keyId: secret.key.credentials.kid,
          }
        : await this.profiles.verifyForPreparation(
            session,
            grant.credential_profile_id,
            context.organizationId,
          );
    if (
      check.check?.status !== "passed" ||
      check.check.organizationId !== context.organizationId ||
      check.version !== grant.credential_version ||
      check.keyId !== grant.credential_key_id ||
      secret.version !== grant.credential_version ||
      secret.key.credentials.kid !== grant.credential_key_id
    )
      throw fail("retirement_cleanup_identity_unverified");
    return secret.key;
  }
  private async credential(
    session: RetirementActor,
    context: z.infer<typeof contextSchema>,
  ) {
    if (
      context.scope.application_expiry_authority_id &&
      "approvalId" in session &&
      !this.applicationExpiryEnabled
    )
      throw fail("application_lifetime_retirement_disabled");
    const identity = await this.grantIdentity(session, context);
    const { baseline, before } = this.opened(session, context);
    const witness = z
      .object({
        projectIds: z.array(z.uuid()),
        folderIds: z.array(z.uuid()),
        destroyedParents: z.record(z.uuid(), z.string()).optional(),
        pendingChildren: z.record(z.uuid(), z.uuid()).optional(),
        retainedParents: z.record(z.uuid(), z.string()).optional(),
      })
      .parse(
        JSON.parse(
          this.decrypt(
            session,
            context.retirementId,
            context.grant.witness_ciphertext,
            `retirement-control:${context.generation}`,
          ).toString("utf8"),
        ),
      );
    if (
      baseline.resources.some(
        (r) =>
          (r.type === "stackit_resourcemanager_project" &&
            !witness.projectIds.includes(String(r.id))) ||
          (r.type === "stackit_resourcemanager_folder" &&
            !witness.folderIds.includes(String(r.id))),
      )
    )
      throw fail("retirement_inventory_changed");

    await this.cloud.control(
      {
        organizationId: context.organizationId,
        cleanupProjectId: context.grant.cleanup_project_id,
        controlProjectIds: [...this.controlProjectIds],
        targetProjectIds: witness.projectIds,
        targetFolderIds: witness.folderIds,
      },
      identity,
    );
    const currentFolders = context.scope.instance_id
      ? witness.folderIds
      : before.resources
          .filter((r) => r.type === "stackit_resourcemanager_folder")
          .map((r) => z.uuid().parse(r.id));
    await this.cloud.targets(
      {
        organizationId: context.organizationId,
        projectIds: before.resources
          .filter((r) => r.type === "stackit_resourcemanager_project")
          .map((r) => z.uuid().parse(r.id)),
        folderIds: currentFolders,
        ...(witness.retainedParents
          ? { retainedParents: witness.retainedParents }
          : {}),
      },
      identity,
    );
    for (const folderId of currentFolders)
      await this.cloud.folderChildren(
        {
          organizationId: context.organizationId,
          folderId,
          projectIds: witness.projectIds,
          destroyedParents: witness.destroyedParents ?? {},
          pendingChildren: witness.pendingChildren ?? {},
        },
        identity,
      );
    return identity;
  }
  async automationSnapshot(session: RetirementActor, id: string) {
    const scoped = await this.forScope(session, id);
    return scoped.automationSnapshotScoped(session, id);
  }
  private async automationSnapshotScoped(session: RetirementActor, id: string) {
    const review = await this.review(session, id);
    if (!review.prepared || review.scopes.every((s) => s.stage === "complete"))
      throw fail("retirement_automation_not_ready");
    const scopes = [];
    let controlGrantId = "",
      organizationId = "";
    for (const scope of review.scopes.filter((s) => s.stage !== "complete")) {
      const context = await this.context(
        session,
        id,
        review.generation,
        scope.id,
      );
      if (!("approvalId" in session)) await this.credential(session, context);
      const { before, source } = this.opened(session, context);
      controlGrantId = context.grant.id;
      organizationId = context.organizationId;
      const phases = scope.instanceId
        ? ["remove_application" as const]
        : (
            [
              "private_workloads",
              "remove_projects",
              "finalize_folders",
            ] as const
          ).slice(
            [
              "private_workloads",
              "remove_projects",
              "finalize_folders",
            ].indexOf(scope.stage),
          );
      scopes.push({
        id: scope.id,
        name: scope.name,
        instanceId: scope.instanceId,
        stateVersion: scope.stateVersion,
        stateSha256: context.scope.current_state_sha256,
        lineage: before.lineage,
        resources: before.resources,
        phases: phases.map((phase) => {
          const inputs = retirementSourceInputs(
            source,
            Boolean(scope.instanceId),
            phase,
          );
          if (
            !this.planningRunner(inputs.packageId).supportsRetirement?.(
              inputs.revision,
              phase,
            )
          )
            throw fail("retirement_source_unavailable");
          return {
            phase,
            sourceRevision: inputs.revision,
            providerLockSha256: inputs.lock,
            variablesSha256: retirementStateSha256(inputs.variables),
          };
        }),
      });
    }
    return retirementAutomationSnapshotSchema.parse({
      retirementId: id,
      generation: review.generation,
      organizationId,
      controlGrantId,
      scopes,
    });
  }
  async assertAutomationScope(
    session: RetirementActor,
    snapshot: RetirementAutomationSnapshot,
    scopeId: string,
  ) {
    const scoped = await this.forScope(session, snapshot.retirementId);
    return scoped.assertAutomationScopeScoped(session, snapshot, scopeId);
  }
  private async assertAutomationScopeScoped(
    session: RetirementActor,
    snapshot: RetirementAutomationSnapshot,
    scopeId: string,
  ) {
    const context = await this.context(
      session,
      snapshot.retirementId,
      snapshot.generation,
      scopeId,
    );
    const current = this.opened(session, context);
    const approved = snapshot.scopes.find((s) => s.id === scopeId);
    const phase = approved?.phases.find((p) => p.phase === context.scope.stage);
    const inputs =
      context.scope.stage === "complete"
        ? null
        : retirementSourceInputs(
            current.source,
            Boolean(context.scope.instance_id),
            context.scope.stage,
          );
    if (
      !approved ||
      !phase ||
      !inputs ||
      context.grant.id !== snapshot.controlGrantId ||
      context.organizationId !== snapshot.organizationId ||
      current.before.lineage !== approved.lineage ||
      inputs.revision !== phase.sourceRevision ||
      inputs.lock !== phase.providerLockSha256 ||
      retirementStateSha256(inputs.variables) !== phase.variablesSha256 ||
      current.before.resources.some(
        (resource) =>
          !approved.resources.some(
            (r) => retirementStateSha256(r) === retirementStateSha256(resource),
          ),
      )
    )
      throw fail("retirement_automation_scope_changed");
  }
  async review(session: RetirementActor, id: string) {
    return withRetirementActor(this.pool, session, async (c) =>
      retirementExecutionReviewSchema.parse(
        (
          await c.query(
            "SELECT lzc_auth.retirement_execution_review($1,$2) AS value",
            [session.id, z.uuid().parse(id)],
          )
        ).rows[0].value,
      ),
    );
  }
  private async job(session: RetirementActor, id: string, jobId: string) {
    return withRetirementActor(this.pool, session, async (c) =>
      jobSchema.parse(
        (
          await c.query(
            "SELECT * FROM lzc_auth.retirement_job_for_review($1,$2,$3)",
            [session.id, z.uuid().parse(id), z.uuid().parse(jobId)],
          )
        ).rows[0],
      ),
    );
  }
  async plan(session: RetirementActor, id: string, raw: unknown) {
    const scoped = await this.forScope(session, id);
    return scoped.planScoped(session, id, raw);
  }
  private async planScoped(session: RetirementActor, id: string, raw: unknown) {
    const request = retirementPlanRequestSchema.parse(raw);
    return this.start(
      session,
      await this.context(session, id, request.generation, request.scopeId),
    );
  }
  async apply(
    session: RetirementActor,
    id: string,
    jobId: string,
    raw: unknown,
  ) {
    const scoped = await this.forScope(session, id);
    return scoped.applyScoped(session, id, jobId, raw);
  }
  private async applyScoped(
    session: RetirementActor,
    id: string,
    jobId: string,
    raw: unknown,
  ) {
    const request = retirementApplyRequestSchema.parse(raw),
      saved = await this.job(session, id, jobId);
    if (
      saved.artifact_sha256 !== request.artifactSha256 ||
      !saved.runner_package_id ||
      !this.jobRunner(saved.runner_package_id).supportsArtifact?.(
        saved.runner_package_id,
      )
    )
      throw fail("retirement_artifact_changed");
    if (!saved.projection) throw fail("retirement_plan_unavailable");
    const savedInput = this.template(session, saved);
    const checked = verifyRetirementPlan(
      saved.projection,
      savedInput.before,
      savedInput.baseline,
      savedInput.phase,
      savedInput.cascadeProjectId,
    );
    const buckets = retirementBuckets(
      checked.deletes.filter((r) => !checked.cascaded.has(r.address)),
      savedInput.protectedProjectIds,
    );
    if (
      buckets.length &&
      (savedInput.bucketCleanupPolicy !== 1 ||
        request.confirmBucketContentsDeletion !== true)
    )
      throw fail("retirement_bucket_cleanup_confirmation_required");
    return this.start(
      session,
      await this.context(session, id, request.generation, saved.scope_id),
      saved,
    );
  }
  private async start(
    session: RetirementActor,
    context: z.infer<typeof contextSchema>,
    saved?: z.infer<typeof jobSchema>,
  ) {
    const { scope } = context;
    if (scope.stage === "complete") throw fail("retirement_changed");
    const opened = this.opened(session, context),
      secret = await this.credential(session, context);
    const { variables, revision, lock, packageId } = retirementSourceInputs(
      opened.source,
      Boolean(scope.instance_id),
      scope.stage,
    );
    const runner = retirementPlanRunner(
      this.runner,
      saved
        ? this.jobRunner(saved.runner_package_id)
        : this.planningRunner(packageId),
      { saved: saved !== undefined, phase: scope.stage, revision, lock },
    );
    if (!runner.supportsRetirement?.(revision, scope.stage))
      throw fail("retirement_source_unavailable");
    const id = randomUUID(),
      ticket = randomBytes(32).toString("base64url");
    // A saved plan retains its exact strategy across a release.
    const previous = saved ? this.template(session, saved) : undefined;
    const project = opened.baseline.resources.find(
      (r) => r.type === "stackit_resourcemanager_project",
    );
    const strategy = previous?.expiryNetworkInstance
      ? { expiryNetworkInstance: previous.expiryNetworkInstance }
      : previous?.cascadeProjectId
        ? { cascadeProjectId: previous.cascadeProjectId }
        : !saved &&
            scope.instance_id &&
            scope.stage === "remove_application" &&
            project?.id
          ? { cascadeProjectId: z.uuid().parse(project.id) }
          : {};
    if (strategy.cascadeProjectId) {
      const vars = z
        .object({
          application: z.object({
            instance_id: z.uuid(),
            target_key: z.string(),
          }),
          platform_contract: z.object({
            organization_id: z.uuid(),
            targets: z.record(
              z.string(),
              z.object({ region: z.string(), folder_id: z.string().min(1) }),
            ),
          }),
        })
        .parse(variables);
      const target =
        vars.platform_contract.targets[vars.application.target_key];
      if (
        !target ||
        vars.application.instance_id !== scope.instance_id ||
        vars.platform_contract.organization_id !== context.organizationId ||
        this.controlProjectIds.includes(strategy.cascadeProjectId) ||
        context.grant.cleanup_project_id === strategy.cascadeProjectId
      )
        throw fail("retirement_application_scope_required");
      if (
        !opened.before.resources.some(
          (r) => r.type === "stackit_resourcemanager_project",
        )
      ) {
        if (!this.cloud.projectDeletion)
          throw fail("application_lifetime_deletion_unverified");
        const receipt = await this.cloud.projectDeletion(
          {
            organizationId: context.organizationId,
            projectId: strategy.cascadeProjectId,
            retainedParent: target.folder_id,
          },
          secret,
        );
        if (receipt.lifecycleState !== "DELETED")
          throw fail("application_lifetime_deletion_pending");
      } else {
        await this.cloud.targets(
          {
            organizationId: context.organizationId,
            projectIds: [strategy.cascadeProjectId],
            folderIds: [],
            retainedParents: { [strategy.cascadeProjectId]: target.folder_id },
          },
          secret,
        );
        if (!this.cloud.projectComplianceLock)
          throw fail("retirement_cloud_access_unverified");
        if (
          await this.cloud.projectComplianceLock(
            strategy.cascadeProjectId,
            target.region,
            secret,
          )
        )
          throw fail("retirement_project_compliance_locked");
      }
    }
    const appliances = firewallStateAppliances(opened.state);
    const policy =
      scope.stage === "private_workloads" &&
      appliances.some((item) => item.policy);
    const primary = appliances.filter((item) => item.primary);
    if (
      policy &&
      (!supportsRetirementFirewallPolicy(runner, revision) ||
        primary.length !== 1 ||
        appliances.length > 2)
    )
      throw fail("retirement_source_unavailable");
    const input = templateSchema.parse({
      ...(policy
        ? {
            firewallAccess: {
              version: 1,
              policyEndpoint: primary[0]!.endpoint,
              policyPeers: appliances
                .filter((item) => !item.primary)
                .map((item) => item.endpoint),
            },
          }
        : {}),
      id,
      bucketCleanupPolicy: 1,
      ...strategy,
      operation: saved ? "apply" : "plan",
      retirementId: context.retirementId,
      generation: context.generation,
      scopeId: scope.id,
      phase: scope.stage,
      sourceRevision: revision,
      providerLockSha256: lock,
      variables,
      variablesSha256: retirementStateSha256(variables),
      baseline: opened.baseline,
      before: opened.before,
      beforeStateSha256: retirementStateSha256(opened.state),
      protectedServiceAccount:
        "exchange" in secret ? secret.serviceAccount : secret.credentials.iss,
      protectedProjectIds: [
        ...new Set([
          ...this.controlProjectIds,
          context.grant.cleanup_project_id,
        ]),
      ],
    });
    const binding = retirementStateSha256({
      ...input,
      id: undefined,
      operation: undefined,
      grantId: context.grant.id,
      stateVersion: scope.state_version,
      ...("approvalId" in session ? { automationId: session.approvalId } : {}),
    });
    const cipher = this.crypto.encrypt(
      Buffer.from(JSON.stringify(input)),
      session.tenantId,
      context.retirementId,
      `retirement-job:${id}:input`,
    );
    await withRetirementActor(this.pool, session, (c) =>
      c.query(
        "SELECT lzc_auth.retirement_start_job($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)",
        [
          session.id,
          context.retirementId,
          context.generation,
          scope.id,
          id,
          tokenHash(ticket),
          scope.stage,
          revision,
          lock,
          input.variablesSha256,
          binding,
          cipher,
          scope.state_version,
          saved?.id ?? null,
          saved?.artifact_sha256 ?? null,
        ],
      ),
    );
    void runner
      .start(id, ticket, this.origin, async (app, pack) => {
        await withRetirementActor(
          this.pool,
          { ...session, runnerTicket: tokenHash(ticket) },
          (c) =>
            c.query("SELECT lzc_auth.retirement_record_dispatch($1,$2,$3,$4)", [
              session.id,
              id,
              app,
              pack,
            ]),
        );
      })
      .catch(async () => {
        await withRetirementActor(this.pool, session, (c) =>
          c.query("SELECT lzc_auth.retirement_dispatch_failed($1)", [id]),
        );
      })
      .catch(() => {});
    return { id };
  }
  private async ticketIdentity(ticket: string, recovery = false) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticket))
      throw fail("invalid_runner_ticket", 401);
    const row = (
      await this.pool.query(
        "SELECT * FROM lzc_auth.resolve_retirement_ticket($1,$2)",
        [tokenHash(ticket), recovery],
      )
    ).rows[0];
    if (!row) throw fail("invalid_runner_ticket", 401);
    const identity = {
      tenantId: z.uuid().parse(row.tenant_id),
      userId: z.uuid().parse(row.operator_id),
      runnerTicket: tokenHash(ticket),
    };
    return { identity, id: z.uuid().parse(row.id) };
  }
  private async resolve(ticket: string, recovery = false) {
    const { identity, id } = await this.ticketIdentity(ticket, recovery);
    const context = await withRetirementActor(this.pool, identity, async (c) =>
      runnerContextSchema.parse(
        (
          await c.query(
            "SELECT lzc_auth.retirement_runner_context($1) AS value",
            [id],
          )
        ).rows[0].value,
      ),
    );
    return { identity, context };
  }
  private firewallRelay(key = "", certificates = false) {
    return new FirewallRelay(
      this.pool,
      { purpose: certificates ? "certificates" : "credentials", key },
      this.crypto,
      true,
    );
  }
  async firewallReview(
    session: Session,
    id: string,
    jobId: string,
    certificates = false,
  ) {
    // Browser custody uses the authenticated session; the job is checked below.
    const scoped = await this.forScope(session, id);
    const job = await scoped.job(session, id, jobId);
    const binding = scoped.template(session, job).firewallAccess;
    if (!binding)
      return certificates
        ? { requests: [] }
        : { challenge: null, appliances: [] };
    if (certificates)
      return {
        requests: await scoped.firewallRelay("", true).pending(session, jobId),
      };
    return {
      challenge: await scoped.firewallRelay().challenge(session, jobId),
      appliances: [binding.policyEndpoint, ...binding.policyPeers].map(
        (endpoint) => ({ endpoint }),
      ),
    };
  }
  async provideFirewallInput(
    session: Session,
    id: string,
    jobId: string,
    raw: unknown,
    certificates = false,
  ) {
    const scoped = await this.forScope(session, id);
    const job = await scoped.job(session, id, jobId);
    const binding = scoped.template(session, job).firewallAccess;
    if (!binding) throw fail("firewall_access_unavailable");
    if (!certificates)
      return scoped.firewallRelay().submit(session, jobId, raw);
    const request = z
      .strictObject({
        endpoint: z.string().max(512),
        sealed: sealedFirewallRunAccessSchema,
        confirmFingerprint: z.literal(true),
      })
      .parse(raw);
    if (
      ![binding.policyEndpoint, ...binding.policyPeers].includes(
        request.endpoint,
      )
    )
      throw fail("firewall_access_unavailable");
    const relay = scoped.firewallRelay(request.endpoint, true);
    const pending = await relay.pending(session, jobId);
    if (
      !pending.some(
        (item) =>
          item.endpoint === request.endpoint &&
          item.challenge.id === request.sealed.challengeId,
      )
    )
      throw fail("firewall_access_unavailable");
    await relay.submit(session, jobId, request.sealed);
  }
  async runnerFirewallInput(
    ticket: string,
    raw: unknown,
    certificates = false,
  ) {
    const scoped = await this.forTicket(ticket);
    const { identity, context } = await this.resolve(ticket);
    const job = context.job;
    const binding = scoped.template(identity, job).firewallAccess;
    if (!binding) throw fail("firewall_access_unavailable");
    const actor = {
      ...identity,
      id: job.issuer_session_id,
      approvalId: job.issuer_session_id,
    };
    const request = z
      .discriminatedUnion("action", [
        z.strictObject({
          action: z.literal("register"),
          challenge: firewallRunChallengeSchema,
          ...(certificates
            ? { endpoint: z.string().max(512), hint: z.unknown() }
            : {}),
        }),
        z.strictObject({
          action: z.literal("consume"),
          challengeId: z.uuid(),
          ...(certificates ? { endpoint: z.string().max(512) } : {}),
        }),
      ])
      .parse(raw);
    const endpoint = "endpoint" in request ? String(request.endpoint) : "";
    if (
      certificates &&
      ![binding.policyEndpoint, ...binding.policyPeers].includes(endpoint)
    )
      throw fail("firewall_access_unavailable");
    const relay = scoped.firewallRelay(endpoint, certificates);
    if (request.action === "register") {
      await relay.register(
        actor,
        job.id,
        request.challenge,
        "hint" in request ? request.hint : undefined,
      );
      return {};
    }
    return { sealed: await relay.consume(actor, job.id, request.challengeId) };
  }
  async input(ticket: string) {
    const scoped = await this.forTicket(ticket);
    return scoped.inputScoped(ticket);
  }
  private async inputScoped(ticket: string) {
    const { identity, context } = await this.resolve(ticket),
      { job } = context;
    await withRetirementActor(this.pool, identity, (c) =>
      c.query("SELECT lzc_auth.retirement_claim_input($1)", [job.id]),
    );
    // Capability resolves the real approving operator and stored issuer session; it creates no user session or organization proof.
    const session: RetirementActor = job.automation_id
      ? {
          ...identity,
          id: job.automation_id,
          approvalId: job.automation_id,
        }
      : {
          ...identity,
          id: job.issuer_session_id,
          githubId: "",
          login: "",
          csrfToken: "",
          expiresAt: job.expires_at,
        };
    const secret = await this.credential(session, {
      retirementId: job.retirement_id,
      generation: job.generation,
      organizationId: context.organizationId,
      notBefore: "",
      scope: context.scope,
      inventory: context.inventory,
      grant: context.grant,
    });
    const input = this.template(identity, job);
    if (
      input.beforeStateSha256 !== context.scope.current_state_sha256 ||
      !job.runner_package_id ||
      !this.jobRunner(job.runner_package_id).supportsArtifact?.(
        job.runner_package_id,
      ) ||
      !this.jobRunner(job.runner_package_id).supportsRetirement?.(
        job.source_revision,
        job.phase,
      )
    )
      throw fail("retirement_state_changed");
    let plan: { data: string; sha256: string } | undefined;
    if (job.operation === "apply") {
      const saved = context.plan;
      if (
        !saved?.artifact_ciphertext ||
        !saved.artifact_sha256 ||
        saved.runner_package_id !== job.runner_package_id
      )
        throw fail("retirement_artifact_changed");
      const artifact = this.decrypt(
        identity,
        job.retirement_id,
        saved.artifact_ciphertext,
        `retirement-job:${saved.id}:artifact`,
      );
      if (sha(artifact) !== saved.artifact_sha256)
        throw fail("retirement_artifact_changed");
      plan = {
        data: artifact.toString("base64"),
        sha256: saved.artifact_sha256,
      };
    }
    return withRetirementActor(this.pool, identity, async (c) => {
      await c.query("SELECT lzc_auth.retirement_assert_release($1)", [job.id]);
      return retirementWorkerInputSchema.parse({
        ...input,
        ...("exchange" in secret
          ? {
              workloadIdentity: await this.signJobAssertion(
                c,
                identity.tenantId,
                job.id,
                secret.serviceAccount,
              ),
            }
          : { key: secret }),
        backend: {
          address: `${this.origin}/api/retirement-runner/state`,
          lockAddress: `${this.origin}/api/retirement-runner/state/lock`,
          unlockAddress: `${this.origin}/api/retirement-runner/state/unlock`,
          username: "runner",
          password: ticket,
        },
        ...(plan ? { plan } : {}),
      });
    });
  }
  private async signJobAssertion(
    c: pg.PoolClient,
    tenant: string,
    jobId: string,
    expectedAccount?: string,
  ) {
    if (!this.issueAssertion)
      throw fail("retirement_cleanup_identity_unverified");
    const { rows } = await c.query(
      "SELECT * FROM lzc_auth.retirement_workload_identity($1)",
      [jobId],
    );
    const row = z
      .object({
        profile_id: z.uuid(),
        service_account: z.email().regex(/@sa\.stackit\.cloud$/),
      })
      .parse(rows[0]);
    if (expectedAccount && row.service_account !== expectedAccount)
      throw fail("retirement_cleanup_identity_unverified");
    return {
      serviceAccount: row.service_account,
      assertion: await this.issueAssertion(tenant, row.profile_id),
    };
  }
  async workloadIdentity(ticket: string) {
    const { identity, id } = await this.ticketIdentity(ticket);
    return withRetirementActor(this.pool, identity, (c) =>
      this.signJobAssertion(c, identity.tenantId, id),
    );
  }
  async stage(ticket: string, stage: string) {
    const { identity, context } = await this.resolve(ticket);
    await withRetirementActor(this.pool, identity, (c) =>
      c.query("SELECT lzc_auth.retirement_stage($1,$2)", [
        context.job.id,
        z
          .enum(["initializing", "validating", "planning", "applying"])
          .parse(stage),
      ]),
    );
  }
  async output(ticket: string, raw: unknown) {
    const scoped = await this.forTicket(ticket);
    return scoped.outputScoped(ticket, raw);
  }
  private async outputScoped(ticket: string, raw: unknown) {
    const { identity, id } = await this.ticketIdentity(ticket);
    const output = retirementOutputSchema.parse(raw);
    await withRetirementActor(this.pool, identity, (c) =>
      c.query(
        this.customerCipher
          ? "SELECT lzc_auth.retirement_store_customer_output($1,$2,$3)"
          : "SELECT lzc_auth.retirement_store_output($1,$2,$3)",
        [
          id,
          this.customerCipher
            ? this.crypto.encrypt(
                Buffer.from(output.text),
                identity.tenantId,
                id,
                "retirement-output",
              )
            : output.text,
          output.truncated,
        ],
      ),
    );
  }
  private async readJobOutput(session: Session, id: string, jobId: string) {
    const output = await withRetirementActor(
      this.pool,
      session,
      async (c) =>
        (
          await c.query(
            "SELECT output_ciphertext,output_text AS text,output_truncated AS truncated,native_status,status,stopped_at FROM lzc_auth.retirement_job_for_review($1,$2,$3)",
            [session.id, z.uuid().parse(id), z.uuid().parse(jobId)],
          )
        ).rows[0],
    );
    if (output?.output_ciphertext) {
      if (!this.customerCipher)
        throw fail("retirement_output_unavailable", 409);
      output.text = this.crypto
        .decrypt(
          output.output_ciphertext,
          session.tenantId,
          jobId,
          "retirement-output",
        )
        .toString("utf8");
    }
    return z
      .object({
        text: z.string(),
        truncated: z.boolean(),
        native_status: z.string().nullable(),
        status: z.string(),
        stopped_at: z.date().nullable(),
      })
      .parse(output);
  }
  async jobOutput(session: Session, id: string, jobId: string) {
    const scoped = await this.forScope(session, id);
    return scoped.jobOutputScoped(session, id, jobId);
  }
  private async jobOutputScoped(session: Session, id: string, jobId: string) {
    const output = await this.readJobOutput(session, id, jobId);
    return retirementOutputSchema.parse({
      text: output.text,
      truncated: output.truncated,
    });
  }
  async jobOutputStream(session: Session, id: string, jobId: string) {
    const scoped = await this.forScope(session, id);
    return scoped.jobOutputStreamScoped(session, id, jobId);
  }
  private async jobOutputStreamScoped(
    session: Session,
    id: string,
    jobId: string,
  ) {
    const output = await this.readJobOutput(session, id, jobId);
    const live =
      output.native_status === null &&
      output.stopped_at === null &&
      !["succeeded", "failed"].includes(output.status);
    return {
      ...retirementOutputSchema.parse({
        text: output.text,
        truncated: output.truncated,
      }),
      kind: live ? ("live" as const) : ("execution" as const),
    };
  }
  async artifact(ticket: string, raw: unknown) {
    const scoped = await this.forTicket(ticket);
    return scoped.artifactScoped(ticket, raw);
  }
  private async artifactScoped(ticket: string, raw: unknown) {
    const { identity, context } = await this.resolve(ticket),
      { job } = context;
    const request = z
      .strictObject({
        data: z.string(),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        projection: z.unknown(),
        planSha256: z.string().regex(/^[0-9a-f]{64}$/),
      })
      .parse(raw);
    const artifact = canonicalBase64(request.data, 16 * 1024 * 1024);
    if (sha(artifact) !== request.sha256 || !job.runner_package_id)
      throw fail("retirement_artifact_changed");
    const input = this.template(identity, job);
    // Keep diagnostics bounded: native inspector/provider errors may contain
    // configuration or State. Return only the failed verification boundary.
    let preview: unknown;
    try {
      preview = await this.jobRunner(job.runner_package_id).preview?.({
        bytes: artifact,
        sha256: request.sha256,
        identity: job.runner_package_id,
        retirement: {
          phase: input.phase,
          sourceRevision: input.sourceRevision,
          providerLockSha256: input.providerLockSha256,
        },
      });
    } catch (error) {
      if (
        error instanceof CredentialError &&
        error.code === "retirement_source_unavailable"
      )
        throw error;
      if (error instanceof PlanInspectionError) {
        const codes = {
          busy: "retirement_artifact_inspection_busy",
          integrity: "retirement_artifact_inspection_integrity_failed",
          prepare: "retirement_artifact_inspection_prepare_failed",
          initialize: "retirement_artifact_inspection_init_failed",
          render: "retirement_artifact_inspection_show_failed",
          disk: "retirement_artifact_inspection_disk_failed",
          permission: "retirement_artifact_inspection_permission_failed",
          providers: "retirement_artifact_inspection_providers_failed",
          schema: "retirement_artifact_inspection_schema_failed",
          engine: "retirement_artifact_inspection_engine_failed",
          timeout: "retirement_artifact_inspection_timeout_failed",
          output: "retirement_artifact_inspection_output_failed",
          json: "retirement_artifact_inspection_json_failed",
          terminated: "retirement_artifact_inspection_terminated_failed",
        } as const;
        throw fail(codes[error.reason], 503);
      }
      throw fail("retirement_artifact_inspection_failed", 503);
    }
    let checked: ReturnType<typeof verifyRetirementPlan>;
    let projection: ReturnType<typeof retirementPlanProjection>;
    try {
      assertRetirementProtectedResources(preview, input);
      checked = verifyRetirementPlan(
        preview,
        input.before,
        input.baseline,
        input.phase,
        input.cascadeProjectId,
      );
      projection = retirementPlanProjection(preview);
    } catch {
      throw fail("retirement_artifact_verification_failed");
    }
    if (
      checked.planSha256 !== request.planSha256 ||
      retirementStateSha256(projection) !==
        retirementStateSha256(request.projection)
    )
      throw fail("retirement_artifact_changed");
    await withRetirementActor(this.pool, identity, (c) =>
      c.query("SELECT lzc_auth.retirement_save_artifact($1,$2,$3,$4,$5)", [
        job.id,
        this.crypto.encrypt(
          artifact,
          identity.tenantId,
          job.retirement_id,
          `retirement-job:${job.id}:artifact`,
        ),
        request.sha256,
        JSON.stringify(projection),
        request.planSha256,
      ]),
    ).catch(() => {
      throw fail("retirement_artifact_persistence_failed");
    });
  }
  async state(
    ticket: string,
    action: "read" | "write" | "lock" | "unlock",
    raw?: unknown,
    lock?: string,
  ) {
    const scoped = await this.forTicket(ticket);
    return scoped.stateScoped(ticket, action, raw, lock);
  }
  private async stateScoped(
    ticket: string,
    action: "read" | "write" | "lock" | "unlock",
    raw?: unknown,
    lock?: string,
  ) {
    const { identity, context } = await this.resolve(ticket),
      { job } = context;
    let ciphertext: Buffer | null = null,
      stateHash: string | null = null;
    if (action === "write") {
      if (this.federatedPlatform) verifyFederatedState(raw);
      const input = this.template(identity, job),
        after = retirementInventory(raw, { includePrivate: true });
      verifyRetirementState(after, input.before);
      if (job.operation !== "apply" || !context.plan?.projection)
        throw fail("retirement_state_changed");
      const checked = verifyRetirementPlan(
        context.plan.projection,
        input.before,
        input.baseline,
        input.phase,
        input.cascadeProjectId,
      );
      verifyRetirementApply(input.before, after, checked.deletes, false);
      const old = retirementInventory(
        JSON.parse(
          this.decrypt(
            identity,
            job.retirement_id,
            context.scope.current_state_ciphertext,
            `retirement-state:${job.scope_id}`,
          ).toString("utf8"),
        ),
        { includePrivate: true },
      );
      verifyRetirementState(after, old);
      stateHash = retirementStateSha256(raw);
      if (
        after.serial <= old.serial &&
        stateHash !== context.scope.current_state_sha256
      )
        throw fail("retirement_state_changed");
      ciphertext = this.crypto.encrypt(
        Buffer.from(JSON.stringify(raw)),
        identity.tenantId,
        job.retirement_id,
        `retirement-state:${job.scope_id}`,
      );
    }
    const state = await withRetirementActor(
      this.pool,
      identity,
      async (c) =>
        (
          await c.query(
            "SELECT lzc_auth.retirement_state_action($1,$2,$3,$4,$5,$6) AS value",
            [
              job.id,
              action,
              lock ?? null,
              ciphertext,
              stateHash,
              context.scope.current_state_sha256,
            ],
          )
        ).rows[0].value,
    );
    return action === "read"
      ? JSON.parse(
          this.decrypt(
            identity,
            job.retirement_id,
            bytes.parse(state),
            `retirement-state:${job.scope_id}`,
          ).toString("utf8"),
        )
      : null;
  }
  async result(ticket: string, raw: unknown) {
    const scoped = await this.forTicket(ticket, true);
    return scoped.resultScoped(ticket, raw);
  }
  private async resultScoped(ticket: string, raw: unknown) {
    const { identity, context } = await this.resolve(ticket, true),
      { job } = context,
      request = resultSchema.parse(raw);
    if (job.native_status !== null) {
      if (retirementStateSha256(job.result) === retirementStateSha256(request))
        return;
      throw fail("retirement_runner_transition_invalid");
    }
    if (job.operation === "apply" && request.stateSha256) {
      const input = this.template(identity, job),
        state = JSON.parse(
          this.decrypt(
            identity,
            job.retirement_id,
            context.scope.current_state_ciphertext,
            `retirement-state:${job.scope_id}`,
          ).toString("utf8"),
        );
      if (
        retirementStateSha256(state) !== request.stateSha256 ||
        !context.plan?.projection
      )
        throw fail("retirement_state_changed");
      const checked = verifyRetirementPlan(
          context.plan.projection,
          input.before,
          input.baseline,
          input.phase,
          input.cascadeProjectId,
        ),
        receipt = verifyRetirementApply(
          input.before,
          retirementInventory(state, { includePrivate: true }),
          checked.deletes,
          request.status === "succeeded",
        );
      if (
        retirementStateSha256(receipt.removed) !==
          retirementStateSha256(request.removed) ||
        retirementStateSha256(
          receipt.removed
            .filter((r) => !checked.cascaded.has(r.address))
            .map((r) => r.address)
            .sort(),
        ) !==
          retirementStateSha256([...(request.completedDeletes ?? [])].sort())
      )
        throw fail("retirement_apply_receipt_incomplete");
    } else if (job.operation === "apply" && request.status === "succeeded")
      throw fail("retirement_apply_receipt_incomplete");
    await withRetirementActor(this.pool, identity, (c) =>
      c.query("SELECT lzc_auth.retirement_store_result($1,$2,$3)", [
        job.id,
        request.status,
        JSON.stringify(request),
      ]),
    );
  }
  async recovery(ticket: string, raw: unknown) {
    const scoped = await this.forTicket(ticket, true);
    return scoped.recoveryScoped(ticket, raw);
  }
  private async recoveryScoped(ticket: string, raw: unknown) {
    const { identity, context } = await this.resolve(ticket, true),
      { job } = context,
      request = z
        .strictObject({
          data: z.string(),
          sha256: z.string().regex(/^[0-9a-f]{64}$/),
        })
        .parse(raw),
      state = canonicalBase64(request.data, 16 * 1024 * 1024);
    if (sha(state) !== request.sha256) throw fail("retirement_state_changed");
    const document = JSON.parse(state.toString("utf8"));
    if (this.federatedPlatform) verifyFederatedState(document);
    const after = retirementInventory(document, { includePrivate: true }),
      input = this.template(identity, job);
    if (!context.plan?.projection) throw fail("retirement_artifact_changed");
    verifyRetirementApply(
      input.before,
      after,
      verifyRetirementPlan(
        context.plan.projection,
        input.before,
        input.baseline,
        input.phase,
        input.cascadeProjectId,
      ).deletes,
      false,
    );
    if (job.recovery_ciphertext) {
      if (
        sha(
          this.decrypt(
            identity,
            job.retirement_id,
            job.recovery_ciphertext,
            `retirement-job:${job.id}:recovery`,
          ),
        ) !== request.sha256
      )
        throw fail("retirement_state_changed");
      return { accepted: true };
    }
    await withRetirementActor(this.pool, identity, (c) =>
      c.query("SELECT lzc_auth.retirement_store_recovery($1,$2)", [
        job.id,
        this.crypto.encrypt(
          state,
          identity.tenantId,
          job.retirement_id,
          `retirement-job:${job.id}:recovery`,
        ),
      ]),
    );
    return { accepted: true };
  }
  async recoveryReview(session: Session, id: string, jobId: string) {
    const scoped = await this.forScope(session, id);
    return scoped.recoveryReviewScoped(session, id, jobId);
  }
  private async recoveryReviewScoped(
    session: Session,
    id: string,
    jobId: string,
  ) {
    const job = await this.job(session, id, jobId);
    if (!job.recovery_ciphertext)
      throw fail("retirement_reconciliation_required");
    const stateBytes = this.decrypt(
        session,
        id,
        job.recovery_ciphertext,
        `retirement-job:${job.id}:recovery`,
      ),
      state = JSON.parse(stateBytes.toString("utf8")),
      input = this.template(session, job);
    const inventory = retirementInventory(state, { includePrivate: true });
    verifyRetirementState(inventory, input.before);
    return {
      jobId: job.id,
      sha256: sha(stateBytes),
      lineage: inventory.lineage,
      serial: inventory.serial,
      removed: input.before.resources
        .filter(
          (r) =>
            !inventory.resources.some((after) => after.address === r.address),
        )
        .map(({ address, type, id }) => ({ address, type, id })),
      remainingCount: inventory.resources.length,
    };
  }
  async adoptRecovery(
    session: Session,
    id: string,
    jobId: string,
    raw: unknown,
  ) {
    const scoped = await this.forScope(session, id);
    return scoped.adoptRecoveryScoped(session, id, jobId, raw);
  }
  private async adoptRecoveryScoped(
    session: Session,
    id: string,
    jobId: string,
    raw: unknown,
  ) {
    const input = z
        .strictObject({
          generation: z.number().int().positive(),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
          confirmStoppedStateRecovery: z.literal(true),
          confirmFreshPlanRequired: z.literal(true),
        })
        .parse(raw),
      job = await this.job(session, id, jobId);
    const review = await this.review(session, id);
    if (review.generation !== input.generation)
      throw fail("retirement_changed");
    if (!job.recovery_ciphertext || !job.stopped_at)
      throw fail("retirement_reconciliation_required");
    const data = this.decrypt(
      session,
      id,
      job.recovery_ciphertext,
      `retirement-job:${job.id}:recovery`,
    );
    if (sha(data) !== input.sha256) throw fail("retirement_state_changed");
    const context = await withRetirementActor(this.pool, session, async (c) =>
      runnerContextSchema.parse(
        (
          await c.query(
            "SELECT lzc_auth.retirement_runner_context($1) AS value",
            [job.id],
          )
        ).rows[0].value,
      ),
    );
    const template = this.template(session, job),
      state = JSON.parse(data.toString("utf8")),
      after = retirementInventory(state, { includePrivate: true });
    if (!context.plan?.projection) throw fail("retirement_artifact_changed");
    verifyRetirementApply(
      template.before,
      after,
      verifyRetirementPlan(
        context.plan.projection,
        template.before,
        template.baseline,
        template.phase,
        template.cascadeProjectId,
      ).deletes,
      false,
    );
    const current = JSON.parse(
      this.decrypt(
        session,
        id,
        context.scope.current_state_ciphertext,
        `retirement-state:${job.scope_id}`,
      ).toString("utf8"),
    );
    verifyRetirementState(
      after,
      retirementInventory(current, { includePrivate: true }),
    );
    if (
      after.serial ===
        retirementInventory(current, { includePrivate: true }).serial &&
      retirementStateSha256(state) !== retirementStateSha256(current)
    )
      throw fail("retirement_state_changed");
    await withRetirementActor(this.pool, session, (c) =>
      c.query(
        "SELECT lzc_auth.retirement_adopt_recovery($1,$2,$3,$4,$5,$6,$7)",
        [
          session.id,
          job.id,
          input.generation,
          context.scope.state_version,
          input.sha256,
          this.crypto.encrypt(
            data,
            session.tenantId,
            id,
            `retirement-state:${job.scope_id}`,
          ),
          retirementStateSha256(state),
        ],
      ),
    );
    return this.review(session, id);
  }
  async preview(session: RetirementActor, id: string, jobId: string) {
    const scoped = await this.forScope(session, id);
    return scoped.previewScoped(session, id, jobId);
  }
  private async previewScoped(
    session: RetirementActor,
    id: string,
    jobId: string,
  ) {
    const job = await this.job(session, id, jobId);
    if (!job.projection) throw fail("retirement_plan_unavailable");
    const input = this.template(session, job);
    const checked = verifyRetirementPlan(
      job.projection,
      input.before,
      input.baseline,
      input.phase,
      input.cascadeProjectId,
    );
    return {
      id: job.id,
      phase: job.phase,
      artifactSha256: job.artifact_sha256,
      cascadeProjectId: input.cascadeProjectId,
      deletes: checked.deletes.map(({ address, type, id }) => ({
        address,
        type,
        id,
        ...(input.cascadeProjectId
          ? { viaProject: checked.cascaded.has(address) }
          : {}),
      })),
    };
  }
  async inspect(
    session: RetirementActor,
    id: string,
    jobId: string,
    generation: number,
  ) {
    const scoped = await this.forScope(session, id);
    return scoped.inspectScoped(session, id, jobId, generation);
  }
  private async inspectScoped(
    session: RetirementActor,
    id: string,
    jobId: string,
    generation: number,
  ) {
    const review = await this.review(session, id);
    if (review.generation !== generation) throw fail("retirement_changed");
    const job = await this.job(session, id, jobId);
    if (job.stopped_at && ["succeeded", "failed"].includes(job.status))
      return review;
    if (!job.runner_app_id || !job.runner_package_id)
      throw fail("retirement_runner_not_stopped");
    const result = job.result === null ? null : resultSchema.parse(job.result);
    if (result?.recoveryRequired && !job.recovery_ciphertext)
      throw fail("retirement_recovery_upload_pending");
    // A confirmed stop fences this ticket's state writes in the database.
    // Cloud Foundry can garbage collect the one-shot app during a long deletion.
    if (!job.stopped_at) {
      const runner = this.historicalRunner(job.runner_package_id);
      let stopped = await runner.isStopped?.(
        job.id,
        job.runner_app_id,
        job.runner_package_id,
      );
      if (!stopped && job.native_status && runner.stopReportedFailure) {
        await runner.stopReportedFailure(
          job.id,
          job.runner_app_id,
          job.runner_package_id,
        );
        stopped = await runner.isStopped?.(
          job.id,
          job.runner_app_id,
          job.runner_package_id,
        );
      }
      if (!stopped) throw fail("retirement_runner_not_stopped");
      await withRetirementActor(this.pool, session, (c) =>
        c.query("SELECT lzc_auth.retirement_confirm_stopped($1,$2,$3,$4)", [
          session.id,
          job.id,
          job.runner_app_id,
          job.runner_package_id,
        ]),
      );
    }
    if (!job.native_status) {
      await withRetirementActor(this.pool, session, (c) =>
        c.query("SELECT lzc_auth.retirement_close_inert_job($1,$2)", [
          session.id,
          job.id,
        ]),
      );
      return this.review(session, id);
    }
    if (!result || !job.native_status || job.recovery_ciphertext)
      throw fail("retirement_reconciliation_required");
    let next: string | null = null,
      waiting = false;
    if (job.operation === "apply") {
      if (!result.stateSha256) throw fail("retirement_reconciliation_required");
      // Re-read authoritative State after the actual process has stopped, not only its callback.
      const context = await withRetirementActor(this.pool, session, async (c) =>
        runnerContextSchema.parse(
          (
            await c.query(
              "SELECT lzc_auth.retirement_runner_context($1) AS value",
              [job.id],
            )
          ).rows[0].value,
        ),
      );
      const input = this.template(session, job),
        state = JSON.parse(
          this.decrypt(
            session,
            id,
            context.scope.current_state_ciphertext,
            `retirement-state:${job.scope_id}`,
          ).toString("utf8"),
        );
      if (
        retirementStateSha256(state) !== result.stateSha256 ||
        !context.plan?.projection
      )
        throw fail("retirement_reconciliation_required");
      const after = retirementInventory(state, { includePrivate: true });
      verifyRetirementApply(
        input.before,
        after,
        verifyRetirementPlan(
          context.plan.projection,
          input.before,
          input.baseline,
          input.phase,
          input.cascadeProjectId,
        ).deletes,
        job.native_status === "succeeded",
      );
      if (job.native_status === "succeeded") {
        if (job.phase === "private_workloads") {
          if (retirementPrivateTargets(after).length)
            throw fail("retirement_reconciliation_required");
          next = "remove_projects";
        } else if (job.phase === "remove_projects") {
          if (
            after.resources.some(
              (r) => !r.address.startsWith("module.governance."),
            )
          )
            throw fail("retirement_reconciliation_required");
          next = "finalize_folders";
        } else if (job.phase === "remove_application") {
          if (after.resources.length)
            throw fail("retirement_reconciliation_required");
          if (
            context.scope.application_expiry_authority_id ||
            input.cascadeProjectId
          ) {
            if (!this.cloud.projectDeletion)
              throw fail("application_lifetime_deletion_unverified");
            const projects = input.baseline.resources.filter(
              (resource) => resource.type === "stackit_resourcemanager_project",
            );
            const projectId =
              projects.length === 1 ? z.uuid().parse(projects[0]?.id) : null;
            const witness = z
              .object({
                retainedParents: z.record(z.uuid(), z.string()).optional(),
              })
              .parse(
                JSON.parse(
                  this.decrypt(
                    session,
                    id,
                    context.grant.witness_ciphertext,
                    `retirement-control:${job.generation}`,
                  ).toString("utf8"),
                ),
              );
            const retainedParentFromSource = () => {
              const vars = z
                .object({
                  application: z.object({ target_key: z.string() }),
                  platform_contract: z.object({
                    targets: z.record(
                      z.string(),
                      z.object({ folder_id: z.string() }),
                    ),
                  }),
                })
                .parse(input.variables);
              return vars.platform_contract.targets[vars.application.target_key]
                ?.folder_id;
            };
            const retainedParent = projectId
              ? (witness.retainedParents?.[projectId] ??
                (input.cascadeProjectId
                  ? retainedParentFromSource()
                  : undefined))
              : null;
            if (!projectId || !retainedParent)
              throw fail("application_lifetime_deletion_unverified");
            const secret = await this.grantIdentity(session, context);
            const receipt = await this.cloud.projectDeletion(
              {
                organizationId: context.organizationId,
                projectId,
                retainedParent,
              },
              secret,
            );
            if (receipt.lifecycleState === "DELETING")
              throw fail("application_lifetime_deletion_pending");
            if (context.scope.application_expiry_authority_id)
              await withRetirementActor(this.pool, session, (client) =>
                client.query(
                  "SELECT lzc_auth.application_expiry_record_deletion($1,$2,$3,$4,$5,$6,$7)",
                  [
                    session.id,
                    job.id,
                    receipt.projectId,
                    receipt.organizationId,
                    receipt.parentFolderId,
                    receipt.checkedAt,
                    receipt.proofKind,
                  ],
                ),
              );
          }
          next = "complete";
        } else {
          if (
            after.resources.some(
              (r) =>
                r.type === "stackit_resourcemanager_folder" ||
                r.type === "stackit_authorization_folder_role_assignment",
            )
          )
            throw fail("retirement_reconciliation_required");
          next = "complete";
        }
      } else
        waiting =
          job.phase === "finalize_folders" &&
          result.errorCode === "retirement_folder_purge_pending";
    }
    await withRetirementActor(this.pool, session, (c) =>
      c.query("SELECT lzc_auth.retirement_close_job($1,$2,$3,$4)", [
        session.id,
        job.id,
        next,
        waiting,
      ]),
    );
    return this.review(session, id);
  }
}
