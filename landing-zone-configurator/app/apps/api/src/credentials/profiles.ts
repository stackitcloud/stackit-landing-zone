import { randomUUID } from "node:crypto";
import {
  type FirewallAdministration,
  firewallAdministrationSchema,
} from "@lzc/contracts";
import type pg from "pg";
import type { Session } from "../auth/store.js";
import { stateDocument } from "../deployments/backends.js";
import type { ArtifactCrypto } from "../plans/crypto.js";
import { withTenant } from "../storage/database.js";
import { type CredentialCheck, StackitAccessCheck } from "./check.js";
import type { ServiceAccountKey } from "./key.js";
import type {
  CredentialSecrets,
  CustomerVaultAccess,
  VaultCredentialSecrets,
} from "./secrets.js";

import type { FederatedRetirementIdentity } from "@lzc/contracts/recovery";
import type { WorkloadFederation } from "./workload-federation.js";

export type Profile = {
  id: string;
  name: string;
  serviceAccount: string;
  keyId: string | null;
  pendingRevocationKeyId?: string | null;
  revocationVerifiedAt?: Date | null;
  state: "pending" | "stored" | "federation_pending";
  createdAt: Date;
  firewallAdministrationConfigured?: boolean;
  firewallSecretInstance?: string | null;
  lastCheck?: CredentialCheck | null;
};
const columns =
  'id, name, service_account AS "serviceAccount", key_id AS "keyId", pending_revocation_key_id AS "pendingRevocationKeyId", revocation_verified_at AS "revocationVerifiedAt", state, created_at AS "createdAt", last_check AS "lastCheck", firewall_administration_configured AS "firewallAdministrationConfigured", firewall_secret_instance AS "firewallSecretInstance"';
export class CredentialError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(code);
  }
}
export interface CredentialProfiles {
  list(session: Session): Promise<Profile[]>;
  setupFirewall?(
    session: Session,
    id: string,
    instance: string,
    access: CustomerVaultAccess,
    applyId: string,
  ): Promise<void>;
  transferFirewall?(
    session: Session,
    id: string,
    instance: string,
    access: CustomerVaultAccess,
  ): Promise<void>;
  migrateFederated?(
    session: Session,
    id: string,
    projectId?: string,
  ): Promise<void>;
  checkRevocation?(
    session: Session,
    id: string,
    projectId: string,
  ): Promise<void>;
  createFederated?(
    session: Session,
    name: string,
    serviceAccount: string,
  ): Promise<string>;
  check(
    session: Session,
    id: string,
    organizationId: string,
  ): Promise<CredentialCheck>;
  create(
    session: Session,
    name: string,
    key: ServiceAccountKey,
    firewallAdministration?: FirewallAdministration,
  ): Promise<void | string>;
  remove(session: Session, id: string): Promise<void>;
}
export class PostgresCredentialProfiles implements CredentialProfiles {
  constructor(
    private readonly pool: pg.Pool,
    private readonly secrets: CredentialSecrets,
    private readonly cloud: Pick<
      StackitAccessCheck,
      "check"
    > = new StackitAccessCheck(),
    private readonly federation?: Pick<
      WorkloadFederation,
      "checkOrganization"
    > &
      Partial<
        Pick<
          WorkloadFederation,
          | "exchange"
          | "verifyTrust"
          | "verifyKeyRemoval"
          | "verifyFirewallDestination"
          | "verifyFirewallInstance"
        >
      >,
    private readonly transferStore?: Pick<
      VaultCredentialSecrets,
      "transferFirewall"
    > &
      Partial<Pick<VaultCredentialSecrets, "customerFirewall">>,
    private readonly stateCrypto?: ArtifactCrypto,
  ) {}
  async list(session: Session) {
    return withTenant(
      this.pool,
      session,
      async (c) =>
        (
          await c.query<Profile>(
            `SELECT ${columns} FROM lzc.credential_profiles ORDER BY created_at DESC LIMIT 20`,
          )
        ).rows,
    );
  }
  async create(
    session: Session,
    name: string,
    key: ServiceAccountKey,
    firewallAdministration?: FirewallAdministration,
  ) {
    const administration = firewallAdministration
      ? firewallAdministrationSchema.parse(firewallAdministration)
      : undefined;
    const id = await this.insertProfile(
      session,
      name,
      key.credentials.iss,
      key.credentials.kid,
      administration !== undefined,
    );
    // Row lock serializes deletion with the write to the external secret store.
    await withTenant(this.pool, session, async (c) => {
      const row = await c.query(
        "SELECT state FROM lzc.credential_profiles WHERE id=$1 FOR UPDATE",
        [id],
      );
      if (row.rows[0]?.state !== "pending")
        throw new CredentialError(409, "credential_changed");
      await this.secrets.put(session, id, key, administration, c);
      await c.query(
        "UPDATE lzc.credential_profiles SET state='stored' WHERE id=$1",
        [id],
      );
    });
    return id;
  }
  async setupFirewall(
    session: Session,
    id: string,
    instance: string,
    access: CustomerVaultAccess,
    applyId: string,
  ) {
    const store = this.transferStore;
    const federation = this.federation;
    const crypto = this.stateCrypto;
    if (
      !store?.customerFirewall ||
      !federation?.verifyFirewallInstance ||
      !crypto
    )
      throw new CredentialError(409, "firewall_destination_unverified");
    await withTenant(this.pool, session, async (c) => {
      const profile = await this.lockProfile(c, session, id);
      if (
        profile.state !== "federation_pending" ||
        profile.keyId !== null ||
        (profile.firewallSecretInstance &&
          profile.firewallSecretInstance !== instance)
      )
        throw new CredentialError(409, "credential_changed");
      const state = (
        await c.query<{ state_key: string; ciphertext: Buffer }>(
          `
        SELECT s.state_key,s.ciphertext FROM lzc.platform_states s
        JOIN lzc.plan_runs r ON r.state_key=s.state_key AND r.tenant_id=s.tenant_id
        JOIN lzc.deployment_preparations p ON p.id=r.preparation_id AND p.tenant_id=r.tenant_id
        JOIN lzc.tenants t ON t.id=r.tenant_id
        WHERE r.id=$1 AND p.credential_id=$2 AND r.tenant_id=$3
          AND r.operation='apply' AND r.status='succeeded' AND r.applied_state_version=s.version
          AND s.federated_http AND s.stable_aad AND s.ciphertext IS NOT NULL AND s.lock_run_id IS NULL
          AND t.organization_verified AND t.archived_at IS NULL
          AND t.organization_id::text=p.manifest->'organization'->>'id'
        FOR SHARE OF s`,
          [applyId, id, session.tenantId],
        )
      ).rows[0];
      if (!state)
        throw new CredentialError(409, "firewall_destination_unverified");
      const bytes = crypto.decrypt(
        state.ciphertext,
        session.tenantId,
        state.state_key,
        `state:${state.state_key}`,
      );
      let project: unknown;
      try {
        const document = stateDocument(bytes);
        const instances = document.resources
          .filter(
            (r) =>
              r.mode === "managed" &&
              r.module === "module.management" &&
              r.type === "stackit_secretsmanager_instance" &&
              r.name === "this",
          )
          .flatMap((r) => r.instances ?? []);
        const match =
          instances.length === 1 && !instances[0]?.deposed
            ? instances[0]?.attributes
            : undefined;
        if (
          match?.instance_id === instance &&
          match?.project_id === document.outputs?.management_project_id?.value
        )
          project = match?.project_id;
      } finally {
        bytes.fill(0);
      }
      if (
        typeof project !== "string" ||
        !(await federation.verifyFirewallInstance!(
          session.tenantId,
          profile,
          project,
          instance,
        ))
      )
        throw new CredentialError(409, "firewall_destination_unverified");
      await store.customerFirewall!(session, id, instance, access);
      await c.query(
        "UPDATE lzc.credential_profiles SET firewall_secret_instance=$2 WHERE id=$1",
        [id, instance],
      );
    });
  }

  async transferFirewall(
    session: Session,
    id: string,
    instance: string,
    access: CustomerVaultAccess,
  ) {
    const store = this.transferStore;
    const federation = this.federation;
    if (!store || !federation?.verifyFirewallDestination)
      throw new CredentialError(409, "credential_migration_required");
    await withTenant(this.pool, session, async (c) => {
      const profile = await this.lockProfile(c, session, id);
      if (
        profile.state !== "stored" ||
        !profile.firewallAdministrationConfigured ||
        (profile.firewallSecretInstance &&
          profile.firewallSecretInstance !== instance)
      )
        throw new CredentialError(409, "credential_migration_required");
      const { rows } = await c.query<{ bucket: string }>(
        "SELECT bucket FROM lzc_auth.firewall_management_buckets($1)",
        [id],
      );
      if (
        !(await federation.verifyFirewallDestination!(
          session.tenantId,
          profile,
          rows.map((r) => r.bucket),
          instance,
        ))
      )
        throw new CredentialError(409, "firewall_destination_unverified");
      await store.transferFirewall(session, id, instance, access);
      await c.query(
        "UPDATE lzc.credential_profiles SET firewall_secret_instance=$2 WHERE id=$1",
        [id, instance],
      );
    });
  }
  async migrateFederated(session: Session, id: string, projectId?: string) {
    const federation = this.federation;
    if (
      !federation ||
      (projectId ? !federation.verifyKeyRemoval : !federation.verifyTrust)
    )
      throw new CredentialError(409, "credential_migration_required");
    await withTenant(this.pool, session, async (c) => {
      const profile = await this.lockProfile(c, session, id);
      if (profile.state === "federation_pending" && profile.keyId === null) {
        if (projectId && profile.pendingRevocationKeyId)
          throw new CredentialError(409, "credential_revocation_unverified");
        return;
      }
      if (
        profile.state !== "stored" ||
        !profile.keyId ||
        (profile.firewallAdministrationConfigured &&
          !profile.firewallSecretInstance)
      )
        throw new CredentialError(409, "credential_migration_required");
      if (projectId) {
        // Older clients explicitly ask for verified revocation before purging.
        if (
          !(await federation.verifyKeyRemoval!(
            session.tenantId,
            profile,
            projectId,
            profile.keyId,
          ))
        )
          throw new CredentialError(409, "credential_revocation_unverified");
      } else if (!(await federation.verifyTrust!(session.tenantId, profile))) {
        throw new CredentialError(409, "federation_unverified");
      }
      // Delete all Vault versions without reading the key. An ambiguous DB commit
      // is retryable because the external metadata delete also accepts absence.
      await this.secrets.remove(session, id);
      const result = await c.query(
        projectId
          ? "SELECT lzc_auth.finish_federated_profile($1,$2) AS done"
          : "SELECT lzc_auth.switch_profile_to_federation($1,$2) AS done",
        [id, profile.keyId],
      );
      if (result.rows[0]?.done !== true)
        throw new CredentialError(409, "credential_changed");
    });
  }

  async checkRevocation(session: Session, id: string, projectId: string) {
    const federation = this.federation;
    if (!federation?.verifyKeyRemoval)
      throw new CredentialError(503, "federation_unavailable");
    await withTenant(this.pool, session, async (c) => {
      const profile = await this.lockProfile(c, session, id);
      if (profile.state !== "federation_pending" || profile.keyId !== null)
        throw new CredentialError(409, "credential_migration_required");
      const key = profile.pendingRevocationKeyId;
      if (!key) return;
      if (
        !(await federation.verifyKeyRemoval!(
          session.tenantId,
          profile,
          projectId,
          key,
        ))
      )
        throw new CredentialError(409, "credential_revocation_unverified");
      const result = await c.query(
        "SELECT lzc_auth.confirm_profile_key_revocation($1,$2) AS done",
        [id, key],
      );
      if (result.rows[0]?.done !== true)
        throw new CredentialError(409, "credential_changed");
    });
  }

  async createFederated(
    session: Session,
    name: string,
    serviceAccount: string,
  ) {
    return this.insertProfile(session, name, serviceAccount, null, false);
  }
  private async insertProfile(
    session: Session,
    name: string,
    serviceAccount: string,
    keyId: string | null,
    hasFirewall: boolean,
  ) {
    const id = randomUUID();
    // Persist recovery metadata first: a crash can never leave an untracked secret.
    await withTenant(this.pool, session, async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
        `credential-profile:${session.userId}`,
      ]);
      const role = await c.query(
        "SELECT (t.kind='personal' AND m.role IN ('admin','deployer')) OR (t.kind='organisation' AND 'platform-engineer'=ANY(m.product_roles)) AS allowed FROM lzc.memberships m JOIN lzc.tenants t ON t.id=m.tenant_id WHERE m.tenant_id=$1 AND m.user_id=$2",
        [session.tenantId, session.userId],
      );
      if (role.rows[0]?.allowed !== true)
        throw new CredentialError(403, "credential_role_required");
      const count = await c.query(
        "SELECT count(*)::int AS count FROM lzc.credential_profiles",
      );
      if (count.rows[0].count >= 20)
        throw new CredentialError(409, "credential_limit_reached");
      await c.query(
        "INSERT INTO lzc.credential_profiles(id, tenant_id, owner_user_id, name, service_account, key_id, firewall_administration_configured,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          id,
          session.tenantId,
          session.userId,
          name,
          serviceAccount,
          keyId,
          hasFirewall,
          keyId === null ? "federation_pending" : "pending",
        ],
      );
    });
    return id;
  }
  async check(session: Session, id: string, organizationId: string) {
    if (!this.federation)
      return (await this.verifyForPreparation(session, id, organizationId))
        .check;
    const federation = this.federation;
    return withTenant(this.pool, session, async (c) => {
      const profile = await this.lockProfile(c, session, id);
      const check = await federation.checkOrganization(
        session.tenantId,
        profile,
        organizationId,
      );
      await c.query(
        "UPDATE lzc.credential_profiles SET last_check=$2::jsonb WHERE id=$1",
        [id, JSON.stringify(check)],
      );
      return check;
    });
  }
  private async lockProfile(
    c: pg.PoolClient,
    session: Pick<Session, "tenantId" | "userId">,
    id: string,
  ) {
    const role = await c.query(
      "SELECT (t.kind='personal' AND m.role IN ('admin','deployer')) OR (t.kind='organisation' AND 'platform-engineer'=ANY(m.product_roles)) AS allowed FROM lzc.memberships m JOIN lzc.tenants t ON t.id=m.tenant_id WHERE m.tenant_id=$1 AND m.user_id=$2",
      [session.tenantId, session.userId],
    );
    if (role.rows[0]?.allowed !== true)
      throw new CredentialError(403, "credential_role_required");
    const row = await c.query<Profile>(
      `SELECT ${columns} FROM lzc.credential_profiles WHERE id=$1 FOR UPDATE`,
      [id],
    );
    const profile = row.rows[0];
    if (!profile) throw new CredentialError(404, "credential_not_found");
    return profile;
  }
  async retirementIdentity(
    session: Pick<Session, "tenantId" | "userId">,
    id: string,
  ): Promise<FederatedRetirementIdentity> {
    const federation = this.federation;
    if (!federation?.exchange)
      throw new CredentialError(409, "credential_migration_required");
    const account = async (c: pg.PoolClient) => {
      const row = await this.lockProfile(c, session, id);
      if (row.state !== "federation_pending" || row.keyId !== null)
        throw new CredentialError(409, "credential_migration_required");
      return row.serviceAccount;
    };
    const serviceAccount = await withTenant(this.pool, session, account);
    return {
      profileId: id,
      serviceAccount,
      exchange: () =>
        withTenant(this.pool, session, async (c) => {
          if ((await account(c)) !== serviceAccount)
            throw new CredentialError(409, "credential_migration_required");
          return federation.exchange!(session.tenantId, { id, serviceAccount });
        }),
    };
  }
  async verifyForPreparation(
    session: Pick<Session, "tenantId" | "userId">,
    id: string,
    organizationId: string,
  ): Promise<{
    check: CredentialCheck;
    version: number;
    keyId: string;
    firewallAdministrationConfigured?: boolean;
  }> {
    return withTenant(this.pool, session, async (c) => {
      const profile = await this.lockProfile(c, session, id);
      if (this.federation) {
        if (profile.keyId !== null || profile.state !== "federation_pending")
          throw new CredentialError(409, "credential_migration_required");
        const check = await this.federation.checkOrganization(
          session.tenantId,
          profile,
          organizationId,
        );
        return { check, version: 1, keyId: "wif:" + profile.id };
      }
      if (profile.state !== "stored" || profile.keyId === null)
        throw new CredentialError(409, "credential_not_stored");
      let check: CredentialCheck;
      let version = 0;
      let firewallAdministrationConfigured = false;
      try {
        const secret = await this.secrets.get(session, id, c);
        if (
          secret.key.credentials.kid !== profile.keyId ||
          secret.key.credentials.iss !== profile.serviceAccount
        )
          throw new Error("Credential identity mismatch");
        version = secret.version;
        firewallAdministrationConfigured =
          secret.firewallAdministration !== undefined;
        if (
          firewallAdministrationConfigured !==
          (profile.firewallAdministrationConfigured === true)
        )
          throw new Error("Credential capability mismatch");
        check = await this.cloud.check(secret.key, organizationId);
      } catch {
        check = {
          status: "failed",
          code: "secret_unavailable",
          organizationId,
          organizationName: null,
          checkedAt: new Date().toISOString(),
        };
      }
      await c.query(
        "UPDATE lzc.credential_profiles SET last_check=$2::jsonb WHERE id=$1",
        [id, JSON.stringify(check)],
      );
      return {
        check,
        version,
        keyId: profile.keyId,
        ...(firewallAdministrationConfigured
          ? { firewallAdministrationConfigured }
          : {}),
      };
    });
  }

  verifyDelegated(key: ServiceAccountKey, organizationId: string) {
    return this.cloud.check(key, organizationId);
  }
  async remove(session: Session, id: string) {
    await withTenant(this.pool, session, async (c) => {
      const row = await c.query(
        "SELECT id,key_id FROM lzc.credential_profiles WHERE id=$1 FOR UPDATE",
        [id],
      );
      if (!row.rows.length)
        throw new CredentialError(404, "credential_not_found");
      // Delete all Vault versions before the metadata. Failed/ambiguous deletes are retryable.
      if (row.rows[0].key_id !== null) await this.secrets.remove(session, id);
      await c.query("DELETE FROM lzc.credential_profiles WHERE id=$1", [id]);
    });
  }
}
