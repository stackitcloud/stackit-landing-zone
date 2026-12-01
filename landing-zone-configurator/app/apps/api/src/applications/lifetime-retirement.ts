import { randomBytes } from "node:crypto";
import { retirementStateSha256 } from "@lzc/contracts/recovery";
import type pg from "pg";
import { z } from "zod";
import { CredentialError } from "../credentials/profiles.js";
import {
  type RetirementActor,
  withRetirementActor,
} from "../retirements/authority.js";
import type { RetirementExecution } from "../retirements/execution.js";
import type { RetirementPreparation } from "../retirements/preparation.js";

const claimSchema = z.object({
  id: z.uuid(),
  retirementId: z.uuid(),
  tenantId: z.uuid(),
  operatorId: z.uuid(),
  instanceId: z.uuid(),
  projectId: z.uuid(),
  revision: z.number().int().nonnegative(),
  credentialProfileId: z.uuid(),
});

/** Prepare one due project, then hand the fresh scope to the existing Plan/Apply engine. */
export class ApplicationLifetimeRetirement {
  constructor(
    private readonly pool: pg.Pool,
    private readonly preparation: Pick<RetirementPreparation, "prepare">,
    private readonly execution: Pick<RetirementExecution, "automationSnapshot">,
  ) {}

  async tick() {
    const lease = randomBytes(32).toString("base64url");
    const result = await this.pool.query<{ value: unknown }>(
      "SELECT lzc_auth.application_expiry_claim($1) AS value",
      [lease],
    );
    if (!result.rows[0]?.value) return false;
    const claim = claimSchema.parse(result.rows[0].value);
    const actor: RetirementActor = {
      id: claim.id,
      approvalId: claim.id,
      tenantId: claim.tenantId,
      userId: claim.operatorId,
      applicationExpiryLease: lease,
    };
    try {
      await this.preparation.prepare(actor, claim.retirementId, {
        generation: 1,
        credentialProfileId: claim.credentialProfileId,
        confirmStateHandoff: true,
        confirmCleanupPermissionsSurvive: true,
      });
      const snapshot = await this.execution.automationSnapshot(
        actor,
        claim.retirementId,
      );
      if (
        snapshot.scopes.length !== 1 ||
        snapshot.scopes[0]?.instanceId !== claim.instanceId ||
        snapshot.scopes[0]?.resources.some(
          (resource) =>
            resource.type === "stackit_resourcemanager_folder" ||
            (resource.type === "stackit_resourcemanager_project" &&
              resource.id !== claim.projectId),
        )
      )
        throw new CredentialError(
          409,
          "retirement_shared_scope_requires_review",
        );
      await withRetirementActor(this.pool, actor, (client) =>
        client.query(
          "SELECT lzc_auth.application_expiry_approve_snapshot($1,$2::jsonb,$3)",
          [actor.id, JSON.stringify(snapshot), retirementStateSha256(snapshot)],
        ),
      );
    } catch (error) {
      // Only a confirmed, still-running writer is waited for. Unknown cloud or
      // destructive outcomes must not turn into repeated automatic deletions.
      const waiting =
        error instanceof CredentialError &&
        error.code === "retirement_writers_unresolved";
      await withRetirementActor(this.pool, actor, (client) =>
        client.query(
          "SELECT lzc_auth.application_expiry_preparation_failed($1,$2,$3)",
          [
            actor.id,
            waiting ? "writers-unresolved" : "preparation-failed",
            waiting,
          ],
        ),
      );
    }
    return true;
  }
}
