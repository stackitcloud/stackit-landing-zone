import { randomBytes } from "node:crypto";
import {
  retirementAutomationApproveSchema,
  retirementAutomationReviewSchema,
  retirementAutomationSchema,
  retirementAutomationSnapshotSchema,
  retirementExecutionReviewSchema,
} from "@lzc/contracts";
import { retirementStateSha256 } from "@lzc/contracts/recovery";
import type pg from "pg";
import { z } from "zod";
import { type Session, tokenHash } from "../auth/store.js";
import { CredentialError } from "../credentials/profiles.js";
import { type RetirementActor, withRetirementActor } from "./authority.js";
import type { RetirementExecution } from "./execution.js";

const active = new Set(["scheduled", "planning", "applying", "waiting"]);
const approvalSchema = z.object({
  id: z.uuid(),
  retirement_id: z.uuid(),
  tenant_id: z.uuid(),
  operator_id: z.uuid(),
  generation: z.coerce.number().int().positive(),
  snapshot: retirementAutomationSnapshotSchema,
  purge_attempts: z.number().int().nonnegative(),
  application_deletion_checks: z.number().int().nonnegative().optional(),
  expires_at: z.coerce.date(),
});
const jobSchema = z.object({
  id: z.uuid(),
  scope_id: z.uuid(),
  automation_id: z.uuid(),
  status: z.string(),
  native_status: z.string().nullable(),
  operation: z.enum(["plan", "apply"]),
  phase: z.string(),
  artifact_sha256: z.string().nullable(),
  expires_at: z.coerce.date(),
  stopped_at: z.coerce.date().nullable(),
  result: z
    .object({ errorCode: z.string().nullish() })
    .passthrough()
    .nullable(),
});
const contextSchema = z.object({
  approval: approvalSchema,
  review: retirementExecutionReviewSchema,
  lastProjectRemoval: z.coerce.date().nullable(),
  job: jobSchema.nullable(),
});
/** A durable approval drives existing native Plan/Apply jobs, one step at a time. */
export class RetirementAutomation {
  private inspectionsRestored = false;
  constructor(
    private readonly pool: pg.Pool,
    private readonly execution: Pick<
      RetirementExecution,
      | "automationSnapshot"
      | "assertAutomationScope"
      | "review"
      | "plan"
      | "apply"
      | "inspect"
    >,
    private readonly federated = false,
  ) {}

  async review(session: Session, id: string) {
    const approval = await withRetirementActor(
      this.pool,
      session,
      async (c) =>
        (
          await c.query(
            "SELECT lzc_auth.retirement_automation_review($1,$2) AS value",
            [session.id, z.uuid().parse(id)],
          )
        ).rows[0].value,
    );
    const execution = await this.execution.review(session, id);
    // Only an idle, prepared owner can preview a new overall approval.
    const snapshot =
      (!approval || !active.has(approval.status)) &&
      execution.prepared &&
      execution.scopes.some((s) => s.canPlan)
        ? await this.execution.automationSnapshot(session, id)
        : null;
    const checkedApproval = retirementAutomationSchema
      .nullable()
      .parse(approval);
    return retirementAutomationReviewSchema.parse({
      canRetryCompletion:
        checkedApproval?.status === "failed" &&
        Date.parse(checkedApproval.expiresAt) > Date.now() &&
        execution.jobs.some(
          (job) =>
            job.id === checkedApproval.currentJobId &&
            job.operatorId === session.userId &&
            job.operation === "apply" &&
            job.phase === "remove_application" &&
            job.status === "recovery_required" &&
            job.nativeStatus === "succeeded" &&
            job.canInspect &&
            !job.recoveryAvailable &&
            !job.recoveryPending,
        ),
      approval,
      snapshot,
      snapshotSha256: snapshot ? retirementStateSha256(snapshot) : null,
    });
  }
  async approve(session: Session, id: string, raw: unknown) {
    const request = retirementAutomationApproveSchema.parse(raw);
    const snapshot = await this.execution.automationSnapshot(
      session,
      z.uuid().parse(id),
    );
    if (
      request.generation !== snapshot.generation ||
      request.snapshotSha256 !== retirementStateSha256(snapshot)
    )
      throw new CredentialError(409, "retirement_automation_scope_changed");
    await withRetirementActor(this.pool, session, (c) =>
      c.query("SELECT lzc_auth.retirement_automation_approve($1,$2,$3,$4,$5)", [
        session.id,
        id,
        snapshot.generation,
        JSON.stringify(snapshot),
        request.snapshotSha256,
      ]),
    );
    return this.review(session, id);
  }
  async revoke(session: Session, id: string) {
    await withRetirementActor(this.pool, session, (c) =>
      c.query("SELECT lzc_auth.retirement_automation_revoke($1,$2)", [
        session.id,
        z.uuid().parse(id),
      ]),
    );
    return this.review(session, id);
  }
  async retryCompletion(session: Session, id: string) {
    await withRetirementActor(this.pool, session, (c) =>
      c.query(
        "SELECT lzc_auth.retry_application_retirement_confirmation($1,$2)",
        [session.id, z.uuid().parse(id)],
      ),
    );
    return this.review(session, id);
  }
  private async context(actor: RetirementActor) {
    return withRetirementActor(this.pool, actor, async (c) =>
      contextSchema.parse(
        (
          await c.query(
            "SELECT lzc_auth.retirement_automation_context($1) AS value",
            [actor.id],
          )
        ).rows[0].value,
      ),
    );
  }
  private async progress(
    actor: RetirementActor,
    status: "scheduled" | "waiting" | "completed" | "failed",
    next = new Date(),
    error: string | null = null,
  ) {
    await withRetirementActor(this.pool, actor, (c) =>
      c.query("SELECT lzc_auth.retirement_automation_progress($1,$2,$3,$4)", [
        actor.id,
        status,
        next,
        error,
      ]),
    );
  }
  async tick() {
    if (!this.inspectionsRestored) {
      await this.pool.query(
        "SELECT lzc_auth.resume_pending_project_confirmations()",
      );
      this.inspectionsRestored = true;
    }
    const lease = tokenHash(randomBytes(32).toString("base64url"));
    const raw = (
      await this.pool.query(
        this.federated
          ? "SELECT lzc_auth.federated_retirement_automation_claim($1) AS value"
          : "SELECT lzc_auth.retirement_automation_claim($1) AS value",
        [lease],
      )
    ).rows[0].value;
    if (!raw) return;
    const approval = approvalSchema.parse(raw);
    const actor: RetirementActor = {
      id: approval.id,
      approvalId: approval.id,
      tenantId: approval.tenant_id,
      userId: approval.operator_id,
      automationLease: lease,
    };
    try {
      await this.advance(actor);
    } catch (error) {
      // Known project lifecycle conditions only schedule a new check.
      // Unknown Apply outcomes and Recovery State always require human review.
      const code =
        error instanceof CredentialError
          ? error.code
          : typeof (error as { message?: unknown }).message === "string" &&
              /^retirement_[a-z_]+$/.test((error as Error).message)
            ? (error as Error).message
            : "retirement_automation_review_required";
      if (
        (code === "retirement_project_compliance_locked" ||
          code === "application_lifetime_deletion_pending") &&
        approval.expires_at.getTime() > Date.now()
      ) {
        await this.progress(
          actor,
          "scheduled",
          new Date(
            Date.now() +
              (code === "retirement_project_compliance_locked" ? 60 : 15) *
                60_000,
          ),
          code,
        );
        return;
      }
      await this.progress(actor, "failed", new Date(), code);
    }
  }
  private async advance(actor: RetirementActor) {
    let context = await this.context(actor);
    let { job } = context;
    if (job) {
      if (!["succeeded", "failed"].includes(job.status)) {
        if (!job.native_status && job.expires_at.getTime() > Date.now()) {
          await this.progress(actor, "scheduled", new Date(Date.now() + 15000));
          return;
        }
        try {
          await this.execution.inspect(
            actor,
            context.approval.retirement_id,
            job.id,
            context.approval.generation,
          );
        } catch (error) {
          if (
            error instanceof CredentialError &&
            error.code === "application_lifetime_deletion_pending" &&
            context.approval.expires_at.getTime() > Date.now()
          ) {
            await this.progress(
              actor,
              "scheduled",
              new Date(Date.now() + 15 * 60_000),
              error.code,
            );
            return;
          }
          if (
            error instanceof CredentialError &&
            error.code === "retirement_runner_not_stopped" &&
            job.expires_at.getTime() > Date.now()
          ) {
            await this.progress(
              actor,
              "scheduled",
              new Date(Date.now() + 15000),
            );
            return;
          }
          throw error;
        }
        context = await this.context(actor);
        job = context.job;
      }
      if (!job || !["succeeded", "failed"].includes(job.status))
        throw new CredentialError(409, "retirement_reconciliation_required");
      if (job.status === "failed") {
        if (
          job.operation === "apply" &&
          job.phase === "finalize_folders" &&
          job.stopped_at &&
          job.result?.errorCode === "retirement_folder_purge_pending" &&
          context.approval.purge_attempts < 8
        ) {
          await this.progress(
            actor,
            "waiting",
            new Date(Date.now() + 86400000),
          );
          // Waiting resumes with a new Plan, never reuse a consumed artifact.
          return;
        }
        throw new CredentialError(
          409,
          job.result?.errorCode ?? "retirement_automation_review_required",
        );
      }
      if (job.operation === "plan") {
        if (!job.artifact_sha256)
          throw new CredentialError(409, "retirement_plan_unavailable");
        await this.execution.assertAutomationScope(
          actor,
          context.approval.snapshot,
          job.scope_id,
        );
        await this.execution.apply(
          actor,
          context.approval.retirement_id,
          job.id,
          {
            generation: context.approval.generation,
            artifactSha256: job.artifact_sha256,
            confirmDestroyResources: true,
            confirmDataRetentionReviewed: true,
            confirmBucketContentsDeletion: true,
          },
        );
        await this.progress(actor, "scheduled", new Date(Date.now() + 15000));
        return;
      }
    }
    const scope =
      context.review.scopes.find(
        (s) => s.instanceId && s.stage !== "complete",
      ) ?? context.review.scopes.find((s) => s.stage !== "complete");
    if (!scope) {
      await this.progress(actor, "completed");
      return;
    }
    if (!scope.canPlan)
      throw new CredentialError(409, "retirement_automation_not_ready");
    if (scope.stage === "finalize_folders") {
      if (!context.lastProjectRemoval)
        throw new CredentialError(
          409,
          "retirement_automation_purge_date_unverified",
        );
      const due = new Date(context.lastProjectRemoval.getTime() + 7 * 86400000);
      if (due.getTime() > Date.now()) {
        await this.progress(actor, "waiting", due);
        return;
      }
    }
    await this.execution.assertAutomationScope(
      actor,
      context.approval.snapshot,
      scope.id,
    );
    await this.execution.plan(actor, context.approval.retirement_id, {
      generation: context.approval.generation,
      scopeId: scope.id,
    });
    await this.progress(actor, "scheduled", new Date(Date.now() + 15000));
  }
}
