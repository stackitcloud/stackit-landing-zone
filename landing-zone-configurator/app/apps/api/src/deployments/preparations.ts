import { createHash, randomUUID } from "node:crypto";
import {
  namespacedPlatformRevisions,
  platformUpgradeAcceleratorCommit,
  previousHaAddressPlatform,
  type S3BackendDescriptor,
} from "@lzc/contracts";
import {
  type ConfigurationRecord,
  firewallHaAreaKeys,
  initialPlanIssues,
  initialPlanRequiresFirewallAdministration,
  initialPlanRequiresFirewallImage,
  objectValue,
  observabilityRetentionFindings,
  recordName,
  recordOrganization,
  recordValues,
  saveEditorDraft,
  serializeTfvars,
  supportedAcceleratorRevision,
} from "@lzc/domain";
import type pg from "pg";
import { z } from "zod";
import type { Session } from "../auth/store.js";
import { Configurations } from "../configurations/service.js";
import type { PostgresCloudCatalogues } from "../credentials/catalogues.js";
import type { CredentialCheck } from "../credentials/check.js";
import {
  CredentialError,
  type PostgresCredentialProfiles,
} from "../credentials/profiles.js";
import {
  type Repositories,
  type RepositoryTarget,
  workBranch,
} from "../github/repositories.js";
import { withTenant } from "../storage/database.js";
import { bindStateSource, stateForSource } from "./backends.js";
import {
  type PlatformRuntime,
  platformWriterRuntime,
} from "./platform-runtime.js";

// Explicit reviewed code reference. Never take Accelerator code/version from a customer fork.
export const acceleratorCommit = supportedAcceleratorRevision;
export type PreparationInput = {
  platformUpgrade?:
    | {
        confirm: true;
        acceleratorCommit: typeof platformUpgradeAcceleratorCommit;
      }
    | undefined;
} & (
  | {
      target: RepositoryTarget;
      configurationId: string;
      head: string;
      credentialId: string;
      backendId?: string | undefined;
    }
  | {
      source: "database";
      configurationId: string;
      revision: number;
      credentialId: string;
      backendId?: string | undefined;
    }
);
export type PreparationManifest = {
  schemaVersion: 1;
  kind: "landing-zone-configurator-preparation";
  source:
    | {
        repository: RepositoryTarget;
        branch: string;
        commit: string;
        configurationId: string;
      }
    | {
        kind: "database";
        configurationId: string;
        revision: number;
        documentSha256: string;
      };
  accelerator: {
    repository: "stackitcloud/stackit-landing-zone";
    commit: string;
  };
  configuration: ConfigurationRecord;
  tfvarsSha256: string;
  exportVersion: 1;
  credential: {
    id: string;
    secretVersion: number;
    keyId: string;
    firewallAdministration?: true;
  };
  organization: { id: string; name: string };
  platformContractNamespace?: string;
  runtime?: PlatformRuntime;
  upgradeFromRuntime?: PlatformRuntime;
  check: CredentialCheck;
  limitations: readonly string[];
  backend?: {
    id: string;
    descriptor: S3BackendDescriptor;
    stateIdentity: string;
  };
};

export function preparationTfvars(
  manifest: Pick<
    PreparationManifest,
    "configuration" | "accelerator" | "platformContractNamespace"
  > &
    Partial<Pick<PreparationManifest, "credential">>,
) {
  const values = recordValues(manifest.configuration);
  if (namespacedPlatformRevisions.includes(manifest.accelerator.commit)) {
    const namespace = z.uuid().parse(manifest.platformContractNamespace);
    return serializeTfvars({
      ...values,
      platform_contract_namespace: namespace,
      ...(manifest.credential &&
      manifest.credential.keyId === `wif:${manifest.credential.id}` &&
      initialPlanRequiresFirewallImage(manifest.configuration)
        ? {
            firewall_external_carp_areas: firewallHaAreaKeys(
              manifest.configuration,
            ),
          }
        : {}),
    });
  }
  return serializeTfvars(values);
}

export function preparationManifest(
  input: PreparationInput,
  snapshot: { document: ConfigurationRecord; head: string; tfvars: string },
  checked: {
    check: CredentialCheck;
    version: number;
    keyId: string;
    firewallAdministrationConfigured?: boolean;
  },
  tenantId?: string,
): PreparationManifest {
  if (
    initialPlanIssues(
      snapshot.document,
      "plan",
      checked.keyId === `wif:${input.credentialId}`,
    ).length
  )
    throw new CredentialError(409, "configuration_execution_not_supported");
  if (
    recordValues(snapshot.document).bucket_naming !== undefined &&
    !input.platformUpgrade
  )
    throw new CredentialError(409, "configuration_execution_not_supported");
  const requiresAdministration = initialPlanRequiresFirewallAdministration(
    snapshot.document,
  );
  if (
    requiresAdministration &&
    !checked.firewallAdministrationConfigured &&
    checked.keyId !== `wif:${input.credentialId}`
  )
    throw new CredentialError(409, "firewall_administration_required");
  if (
    snapshot.head !==
      ("target" in input ? input.head : String(input.revision)) ||
    snapshot.document.id !== input.configurationId ||
    snapshot.tfvars !== serializeTfvars(recordValues(snapshot.document)) ||
    checked.check.status !== "passed" ||
    checked.check.organizationId !== recordOrganization(snapshot.document) ||
    !checked.check.organizationName ||
    checked.version < 1
  )
    throw new CredentialError(409, "preparation_not_verified");
  const manifest: PreparationManifest = {
    schemaVersion: 1,
    kind: "landing-zone-configurator-preparation",
    source:
      "target" in input
        ? {
            repository: input.target,
            branch: workBranch,
            commit: snapshot.head,
            configurationId: input.configurationId,
          }
        : {
            kind: "database",
            configurationId: input.configurationId,
            revision: input.revision,
            documentSha256: createHash("sha256")
              .update(JSON.stringify(snapshot.document))
              .digest("hex"),
          },
    accelerator: {
      repository: "stackitcloud/stackit-landing-zone",
      commit: acceleratorCommit,
    },
    configuration: snapshot.document,
    tfvarsSha256: createHash("sha256").update(snapshot.tfvars).digest("hex"),
    exportVersion: 1,
    credential: {
      id: input.credentialId,
      secretVersion: checked.version,
      keyId: checked.keyId,
      ...(requiresAdministration
        ? { firewallAdministration: true as const }
        : {}),
    },
    organization: {
      id: checked.check.organizationId,
      name: checked.check.organizationName,
    },
    check: checked.check,
    limitations: [
      "organization-read-only",
      "backend-not-configured",
      "runner-not-configured",
      "plan-not-created",
      "apply-not-approved",
    ],
  };
  const federated = checked.keyId === `wif:${input.credentialId}`;
  if (input.platformUpgrade || federated) {
    if (
      !tenantId ||
      (input.platformUpgrade &&
        (input.platformUpgrade.confirm !== true ||
          input.platformUpgrade.acceleratorCommit !==
            platformUpgradeAcceleratorCommit))
    )
      throw new CredentialError(409, "platform_upgrade_unavailable");
    manifest.accelerator.commit = platformUpgradeAcceleratorCommit;
    manifest.platformContractNamespace = z.uuid().parse(tenantId);
    manifest.tfvarsSha256 = createHash("sha256")
      .update(preparationTfvars(manifest))
      .digest("hex");
  }
  return manifest;
}
export class Preparations {
  constructor(
    private readonly pool: pg.Pool,
    private readonly repositories: Pick<Repositories, "prepareSnapshot">,
    private readonly profiles: Pick<
      PostgresCredentialProfiles,
      "verifyForPreparation"
    >,
    private readonly platformUpgradeEnabled = false,
    private readonly runnerAcceleratorCommit = acceleratorCommit,
    private readonly catalogues?: Pick<PostgresCloudCatalogues, "automatic">,
  ) {}
  capabilities() {
    return {
      platformUpgradeEnabled: this.platformUpgradeEnabled,
      runnerAcceleratorCommit: this.runnerAcceleratorCommit,
    };
  }
  async list(session: Session) {
    return withTenant(
      this.pool,
      session,
      async (c) =>
        (
          await c.query(
            'SELECT id, name, credential_id AS "credentialId", manifest, created_at AS "createdAt" FROM lzc.deployment_preparations ORDER BY created_at DESC LIMIT 100',
          )
        ).rows,
    );
  }
  async create(
    session: Session,
    token: string | null,
    input: PreparationInput,
  ) {
    // Check role/ownership before GitHub or Secret access.
    await withTenant(this.pool, session, async (c) => {
      const result = await c.query(
        "SELECT p.id FROM lzc.credential_profiles p WHERE p.id=$1 AND p.state IN ('stored','federation_pending') AND lzc.deployment_role()",
        [input.credentialId],
      );
      if (!result.rows.length)
        throw new CredentialError(404, "credential_not_found");
    });
    if (input.platformUpgrade && !this.platformUpgradeEnabled)
      throw new CredentialError(409, "platform_upgrade_unavailable");
    let snapshot: {
      document: ConfigurationRecord;
      head: string;
      tfvars: string;
    };
    if ("target" in input) {
      if (!token) throw new CredentialError(401, "github_connection_required");
      snapshot = await this.repositories.prepareSnapshot(
        token,
        input.target,
        input.configurationId,
        input.head,
      );
    } else {
      const stored = await new Configurations(this.pool).get(
        session,
        input.configurationId,
      );
      if (stored.revision !== input.revision)
        throw new CredentialError(409, "configuration_changed");
      let document: ConfigurationRecord;
      try {
        document = saveEditorDraft(stored.id, stored.draft);
      } catch {
        throw new CredentialError(409, "configuration_incomplete");
      }
      snapshot = {
        document,
        head: String(stored.revision),
        tfvars: serializeTfvars(recordValues(document)),
      };
    }
    const checked = await this.profiles.verifyForPreparation(
      session,
      input.credentialId,
      recordOrganization(snapshot.document),
    );
    if (checked.check.status !== "passed")
      throw new CredentialError(422, checked.check.code);
    const sourceValues = recordValues(snapshot.document);
    if (sourceValues.observability != null) {
      const region = sourceValues.region === "eu02" ? "eu02" : "eu01";
      const live = await this.catalogues
        ?.automatic(session, region)
        .catch(() => undefined);
      const report = observabilityRetentionFindings(
        objectValue(sourceValues.observability),
        live?.region === region ? live : undefined,
      );
      if (report.findings.length)
        throw new CredentialError(422, "observability_plan_incompatible");
    }
    const manifest = preparationManifest(
      input,
      snapshot,
      checked,
      session.tenantId,
    );
    const id = randomUUID();
    return withTenant(this.pool, session, async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
        `preparations:${session.userId}`,
      ]);
      const count = await c.query(
        "SELECT count(*)::int AS count FROM lzc.deployment_preparations p WHERE NOT EXISTS (SELECT 1 FROM lzc.plan_runs r WHERE r.preparation_id=p.id)",
      );
      if (count.rows[0].count >= 100)
        throw new CredentialError(409, "preparation_limit_reached");
      // Recheck after external requests; deletion/revocation must not create a live binding.
      const profile = await c.query(
        "SELECT CASE WHEN state='federation_pending' THEN 'wif:' || id::text ELSE key_id END AS \"keyId\" FROM lzc.credential_profiles WHERE id=$1 AND state IN ('stored','federation_pending') FOR UPDATE",
        [input.credentialId],
      );
      if (profile.rows[0]?.keyId !== checked.keyId)
        throw new CredentialError(409, "credential_changed");
      if (!("target" in input)) {
        const current = await c.query(
          "SELECT revision FROM lzc.configurations WHERE id=$1 FOR SHARE",
          [input.configurationId],
        );
        if (current.rows[0]?.revision !== input.revision)
          throw new CredentialError(409, "configuration_changed");
      }
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
        `state-source:${session.tenantId}:${input.configurationId}`,
      ]);
      const bound = await stateForSource(c, input.configurationId);
      if (input.platformUpgrade && bound) {
        const current = (
          await c.query(
            "SELECT version,backend_id,lock_run_id,pending_backend_id,migration_run_id,ciphertext IS NOT NULL AS checkpoint_present FROM lzc.platform_states WHERE state_key=$1 FOR UPDATE",
            [bound.state_key],
          )
        ).rows[0];
        if (current?.lock_run_id)
          throw new CredentialError(423, "state_locked");
        if (!current)
          throw new CredentialError(409, "platform_upgrade_state_unavailable");
        if (Number(current.version) > 0 && !current.backend_id) {
          // A CAS state version identifies the checkpoint already verified by
          // explicit reconciliation. Never make a fresh/empty bootstrap here.
          const compatibleSources = [
            previousHaAddressPlatform,
            platformUpgradeAcceleratorCommit,
            "a15aa0e94d4e0dba5e1ac1075b063240bbaafb41",
            "0158273593f9c99ec7bc34b46b85facf3e1f7f21",
            "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
            "6398834bf20a4f24ea81c1f7dd0627025b4a81ce",
            "c83f3d910ab20131d1cba898023317c0e818843b",
            "c4b43c36af198985980b17626c48d357795e3fbd",
          ];
          const reviewed =
            !current.checkpoint_present ||
            current.pending_backend_id ||
            current.migration_run_id
              ? false
              : (
                  await c.query(
                    `SELECT EXISTS(
                SELECT 1 FROM lzc.platform_reconciliations receipt
                JOIN lzc.plan_runs run ON run.id=receipt.run_id
                JOIN lzc.deployment_preparations original ON original.id=run.preparation_id
                WHERE receipt.state_key=$1 AND receipt.state_version=$2
                  AND run.state_key=receipt.state_key AND run.operation='apply'
                  AND run.status='failed' AND run.error_code='apply_failed'
                  AND run.input_claimed=true AND run.finished_at IS NOT NULL
                  AND original.manifest#>>'{source,configurationId}'=$3
                  AND original.manifest#>>'{platformContractNamespace}'=$4
                  AND original.manifest#>>'{accelerator,commit}'=ANY($5::text[])
                  AND NOT EXISTS(SELECT 1 FROM lzc.state_recoveries recovery
                    JOIN lzc.plan_runs other ON other.id=recovery.run_id WHERE other.state_key=$1)
                  AND NOT EXISTS(SELECT 1 FROM lzc.plan_runs active WHERE active.state_key=$1
                    AND active.status IN ('starting','initializing','validating','planning','applying','recovery_required'))
              ) AS allowed`,
                    [
                      bound.state_key,
                      current.version,
                      input.configurationId,
                      session.tenantId,
                      compatibleSources,
                    ],
                  )
                ).rows[0]?.allowed === true;
          if (!reviewed)
            throw new CredentialError(
              409,
              "platform_upgrade_state_unavailable",
            );
        }
      }
      if (bound) {
        const writer = await platformWriterRuntime(
          c,
          session.tenantId,
          bound.state_key,
        );
        if (writer && input.platformUpgrade) {
          manifest.upgradeFromRuntime = writer;
        } else if (writer) {
          manifest.runtime = writer;
          manifest.accelerator.commit = writer.revision;
          if (namespacedPlatformRevisions.includes(writer.revision))
            manifest.platformContractNamespace = session.tenantId;
          else delete manifest.platformContractNamespace;
          manifest.tfvarsSha256 = createHash("sha256")
            .update(preparationTfvars(manifest))
            .digest("hex");
        }
      }
      if (input.backendId && bound && input.backendId !== bound.backend_id)
        throw new CredentialError(409, "backend_binding_changed");
      const backendId = input.backendId ?? bound?.backend_id;
      if (backendId) {
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
          `state-backend:${session.tenantId}:${backendId}`,
        ]);
        const backend = (
          await c.query(
            "SELECT id,descriptor FROM lzc.state_backends WHERE id=$1",
            [backendId],
          )
        ).rows[0];
        if (!backend) throw new CredentialError(404, "backend_not_found");
        const existing = (
          await c.query<{ state_key: string }>(
            "SELECT state_key FROM lzc.platform_states WHERE backend_id=$1",
            [backendId],
          )
        ).rows[0];
        if (bound && existing && bound.state_key !== existing.state_key)
          throw new CredentialError(409, "backend_binding_changed");
        const stateIdentity =
          existing?.state_key ??
          bound?.state_key ??
          createHash("sha256")
            .update(JSON.stringify([session.tenantId, input.configurationId]))
            .digest("hex");
        if (existing)
          await bindStateSource(
            c,
            session,
            input.configurationId,
            stateIdentity,
          );
        manifest.backend = {
          ...backend,
          stateIdentity,
        };
      }
      await c.query(
        "INSERT INTO lzc.deployment_preparations(id,tenant_id,owner_user_id,credential_id,name,manifest) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
        [
          id,
          session.tenantId,
          session.userId,
          input.credentialId,
          recordName(snapshot.document),
          JSON.stringify(manifest),
        ],
      );
      return { id };
    });
  }
  async remove(session: Session, id: string) {
    return withTenant(this.pool, session, async (c) => {
      const plans = await c.query(
        "SELECT id FROM lzc.plan_runs WHERE preparation_id=$1 LIMIT 1",
        [id],
      );
      if (plans.rowCount)
        throw new CredentialError(409, "preparation_has_plans");
      const result = await c.query(
        "DELETE FROM lzc.deployment_preparations WHERE id=$1",
        [id],
      );
      if (!result.rowCount)
        throw new CredentialError(404, "preparation_not_found");
    });
  }
}
