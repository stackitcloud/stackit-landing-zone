import {
  platformProviderLock,
  platformUpgradeAcceleratorCommit,
} from "@lzc/contracts";
import { firewallJobChallengeSchema } from "@lzc/contracts/firewall-job";
import {
  initialPlanRequiresFirewallImage,
  readConfigurationRecord,
} from "@lzc/domain";
import { decodeProtectedHeader } from "jose";
import type pg from "pg";
import { z } from "zod";
import type { Session } from "../auth/store.js";
import { CredentialError } from "../credentials/profiles.js";
import { withTenant } from "../storage/database.js";

import { manifestBinding } from "./execution.js";

const unavailable = () => new CredentialError(409, "firewall_job_unavailable");
const envelopeSchema = z
  .string()
  .max(16384)
  .regex(
    /^[A-Za-z0-9_-]+\.\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$/,
  );
type Action =
  | { kind: "publish"; value: unknown }
  | { kind: "inspect" }
  | { kind: "submit"; value: unknown }
  | { kind: "claim" };

export async function firewallHandoff(
  pool: pg.Pool,
  session: Session,
  runId: string,
  action: Action,
) {
  return withTenant(pool, session, async (client) => {
    const row = (
      await client.query(
        `
      SELECT r.operation,r.artifact_sha256,r.expires_at,r.firewall_challenge,r.firewall_envelope,
        p.manifest,g.binding_sha256,g.credential_profile_id,least(r.expires_at,g.expires_at) AS deadline
      FROM lzc.plan_runs r
      JOIN lzc.deployment_preparations p ON p.tenant_id=r.tenant_id AND p.id=r.preparation_id
      JOIN lzc.plan_credential_grants g ON g.run_id=r.id AND g.preparation_id=p.id
        AND g.tenant_id=r.tenant_id AND g.owner_user_id=r.owner_user_id AND g.operation=r.operation
      JOIN lzc.credential_profiles cred ON cred.id=p.credential_id AND cred.id=g.credential_profile_id
        AND cred.tenant_id=r.tenant_id AND cred.owner_user_id=r.owner_user_id
      JOIN lzc.platform_states s ON s.tenant_id=r.tenant_id AND s.state_key=r.state_key AND s.federated_http
      WHERE r.id=$1 AND r.tenant_id=$2 AND r.owner_user_id=$3 AND lzc.deployment_role()
        AND r.provider_lock_sha256=$4 AND r.state_version=s.version
        AND lzc_auth.require_legacy_credential_access(r.tenant_id)
        AND r.input_claimed AND r.status='initializing' AND r.expires_at>now() AND NOT r.firewall_handoff_consumed
        AND ((r.mode='platform-plan' AND r.operation='plan') OR (r.mode='platform-apply' AND r.operation='apply' AND r.artifact_sha256 IS NOT NULL))
        AND cred.key_id IS NULL AND cred.state='federation_pending' AND cred.firewall_secret_instance IS NOT NULL
        AND g.credential_key_id=('wif:' || cred.id::text) AND g.credential_version=1
        AND g.revoked_at IS NULL AND g.consumed_at IS NOT NULL AND g.expires_at>now()
      FOR UPDATE OF r FOR SHARE OF g,cred`,
        [
          runId,
          session.tenantId,
          session.userId,
          platformProviderLock(platformUpgradeAcceleratorCommit),
        ],
      )
    ).rows[0];
    if (
      !row ||
      row.binding_sha256 !== manifestBinding(row.manifest) ||
      row.manifest.accelerator.commit !== platformUpgradeAcceleratorCommit ||
      !initialPlanRequiresFirewallImage(
        readConfigurationRecord(row.manifest.configuration),
      )
    )
      throw unavailable();
    await client.query(
      "SELECT lzc_auth.assert_retirement_platform_release($1)",
      [runId],
    );
    const now = Date.now();
    const binding = {
      workspace: session.tenantId,
      profile: row.credential_profile_id,
      run: runId,
      operation: row.operation,
      digest:
        row.operation === "apply"
          ? row.artifact_sha256
          : row.manifest.tfvarsSha256,
    };
    const challenge =
      action.kind === "publish"
        ? firewallJobChallengeSchema.parse(action.value)
        : row.firewall_challenge
          ? firewallJobChallengeSchema.parse(row.firewall_challenge)
          : null;
    if (
      !challenge ||
      challenge.expiresAt <= now ||
      challenge.expiresAt > Math.min(now + 300_000, row.deadline.getTime()) ||
      Object.entries(binding).some(
        ([k, v]) => challenge.binding[k as keyof typeof binding] !== v,
      )
    )
      throw unavailable();
    if (action.kind === "publish") {
      if (row.firewall_challenge) throw unavailable();
      await client.query(
        "UPDATE lzc.plan_runs SET firewall_challenge=$2 WHERE id=$1",
        [runId, challenge],
      );
      return {};
    }
    if (action.kind === "inspect")
      return { challenge, submitted: row.firewall_envelope !== null };
    if (action.kind === "submit") {
      if (row.firewall_envelope !== null) throw unavailable();
      const sealed = envelopeSchema.parse(action.value);
      let decoded: unknown;
      try {
        decoded = decodeProtectedHeader(sealed);
      } catch {
        throw new CredentialError(400, "invalid_firewall_envelope");
      }
      z.strictObject({
        alg: z.literal("ECDH-ES"),
        enc: z.literal("A256GCM"),
        typ: z.literal("lzc-firewall-job+jwe"),
        kid: z.literal(runId),
        epk: firewallJobChallengeSchema.shape.key,
      }).parse(decoded);
      await client.query(
        "UPDATE lzc.plan_runs SET firewall_envelope=$2 WHERE id=$1",
        [runId, sealed],
      );
      return {};
    }
    if (row.firewall_envelope === null) return { sealed: null };
    await client.query(
      "UPDATE lzc.plan_runs SET firewall_envelope=NULL,firewall_challenge=NULL,firewall_handoff_consumed=true WHERE id=$1",
      [runId],
    );
    return { sealed: row.firewall_envelope as string };
  });
}
