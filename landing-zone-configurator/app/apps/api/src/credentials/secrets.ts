import type pg from "pg";
import { z } from "zod";
import type { Session } from "../auth/store.js";
import { withTenant } from "../storage/database.js";
import type { VaultConnection } from "../storage/vault.js";
import { parseServiceAccountKey, type ServiceAccountKey } from "./key.js";

export interface CredentialSecrets {
  get(
    session: Pick<Session, "tenantId" | "userId">,
    id: string,
    client?: pg.PoolClient,
  ): Promise<{
    key: ServiceAccountKey;
    version: number;
    firewallAdministration?: FirewallAdministration;
  }>;
  put(
    session: Session,
    id: string,
    key: ServiceAccountKey,
    firewallAdministration?: FirewallAdministration,
    client?: pg.PoolClient,
  ): Promise<void>;
  remove(session: Session, id: string): Promise<void>;
}
export class VaultCredentialSecrets implements CredentialSecrets {
  constructor(private readonly vault: VaultConnection) {}
  private path(
    session: Pick<Session, "tenantId" | "userId">,
    id: string,
    metadata = false,
  ) {
    const ids = [session.tenantId, session.userId, id].map((value) =>
      z.uuid().parse(value),
    );
    return `${this.vault.config.instance}/${metadata ? "metadata" : "data"}/configurator/tenants/${ids[0]}/users/${ids[1]}/credentials/${ids[2]}`;
  }
  async put(
    session: Session,
    id: string,
    key: ServiceAccountKey,
    firewallAdministration?: FirewallAdministration,
  ) {
    const administration = firewallAdministration
      ? firewallAdministrationSchema.parse(firewallAdministration)
      : undefined;
    const path = this.path(session, id);
    await this.vault.authorized(async (headers) => {
      const response = await this.vault.call(path, {
        method: "POST",
        headers,
        body: JSON.stringify({
          options: { cas: 0 },
          data: {
            tenantId: session.tenantId,
            userId: session.userId,
            profileId: id,
            kind: "stackit-service-account",
            key,
            ...(administration
              ? { firewallAdministration: administration }
              : {}),
          },
        }),
      });
      if (!response.ok) throw new Error("Credential storage failed");
      await response.arrayBuffer();
    });
  }
  async get(session: Pick<Session, "tenantId" | "userId">, id: string) {
    const path = this.path(session, id);
    return this.vault.authorized(async (headers) => {
      const response = await this.vault.call(path, { headers });
      if (!response.ok) throw new Error("Credential read failed");
      const value = z
        .object({
          data: z.object({
            metadata: z.object({ version: z.number().int().positive() }),
            data: z.object({
              tenantId: z.literal(session.tenantId),
              userId: z.literal(session.userId),
              profileId: z.literal(id),
              kind: z.literal("stackit-service-account"),
              key: z.unknown(),
              firewallAdministration: firewallAdministrationSchema.optional(),
            }),
          }),
        })
        .parse(await response.json());
      return {
        key: parseServiceAccountKey(value.data.data.key),
        version: value.data.metadata.version,
        ...(value.data.data.firewallAdministration
          ? { firewallAdministration: value.data.data.firewallAdministration }
          : {}),
      };
    });
  }
  async remove(session: Session, id: string) {
    const path = this.path(session, id, true);
    await this.vault.authorized(async (headers) => {
      const response = await this.vault.call(path, {
        method: "DELETE",
        headers,
      });
      if (!response.ok && response.status !== 404)
        throw new Error("Credential deletion failed");
      await response.arrayBuffer();
    });
  }
}

import {
  type FirewallAdministration,
  firewallAdministrationSchema,
} from "@lzc/contracts";

// The API wires this wrapper around the hosted Vault store. Purging obsolete
// versions remains possible while reads and new writes are on hold.
export class MigrationGuardedSecrets implements CredentialSecrets {
  constructor(
    private readonly pool: pg.Pool,
    private readonly store: CredentialSecrets,
    private readonly federationOnly = false,
  ) {}

  private async allowed<T>(
    session: Pick<Session, "tenantId" | "userId">,
    existing: pg.PoolClient | undefined,
    operation: () => Promise<T>,
  ) {
    if (this.federationOnly)
      throw new Error("Legacy credential access disabled");
    const run = async (client: pg.PoolClient) => {
      await client.query(
        "SELECT lzc_auth.require_legacy_credential_access($1)",
        [session.tenantId],
      );
      return operation();
    };
    return existing ? run(existing) : withTenant(this.pool, session, run);
  }
  get(
    session: Pick<Session, "tenantId" | "userId">,
    id: string,
    client?: pg.PoolClient,
  ) {
    return this.allowed(session, client, () => this.store.get(session, id));
  }
  put(
    session: Session,
    id: string,
    key: ServiceAccountKey,
    firewall?: FirewallAdministration,
    client?: pg.PoolClient,
  ) {
    return this.allowed(session, client, () =>
      this.store.put(session, id, key, firewall),
    );
  }
  remove(session: Session, id: string) {
    return this.store.remove(session, id);
  }
}
