import { randomBytes } from "node:crypto";
import type pg from "pg";
import { z } from "zod";
import type { Session } from "../auth/store.js";
import { withTenant } from "../storage/database.js";
import type { VaultConnection, VaultUserpass } from "../storage/vault.js";
import { parseServiceAccountKey, type ServiceAccountKey } from "./key.js";

export type CustomerVaultAccess = string | VaultUserpass;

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
  async transferFirewall(
    session: Session,
    id: string,
    instance: string,
    access: CustomerVaultAccess,
  ) {
    if (instance === this.vault.config.instance)
      throw new Error("Customer destination required");
    const path = this.path(session, id);
    const firewall = await this.vault.authorized(async (headers) => {
      const response = await this.vault.call(path, { headers });
      if (!response.ok)
        throw new Error("Legacy firewall credential unavailable");
      const record = z
        .object({
          data: z.object({
            data: z.object({
              tenantId: z.literal(session.tenantId),
              userId: z.literal(session.userId),
              profileId: z.literal(id),
              kind: z.literal("stackit-service-account"),
              firewallAdministration: firewallAdministrationSchema,
            }),
          }),
        })
        .parse(await response.json());
      return record.data.data.firewallAdministration;
    });
    await this.customerFirewall(session, id, instance, access, firewall);
  }

  async customerFirewall(
    session: Session,
    id: string,
    instance: string,
    access: CustomerVaultAccess,
    firewall?: FirewallAdministration,
  ) {
    if (instance === this.vault.config.instance)
      throw new Error("Customer destination required");
    const destination = `${z.uuid().parse(instance)}/data/configurator/firewalls/${session.tenantId}/${id}`;
    const copyAndVerify = async (headers: Record<string, string>) => {
      const read = async () => {
        const response = await this.vault.call(destination, { headers });
        if (response.status === 404) return null;
        if (!response.ok)
          throw new Error("Customer secret verification failed");
        return firewallAdministrationSchema.parse(
          (await response.json()).data.data,
        );
      };
      let copy = await read();
      const desired = firewall ??
        copy ?? {
          username: "root",
          password: randomBytes(32).toString("base64url"),
        };
      if (!copy) {
        // A retry after an ambiguous write reads the same fixed destination.
        const response = await this.vault.call(destination, {
          method: "POST",
          headers,
          body: JSON.stringify({ options: { cas: 0 }, data: desired }),
        });
        if (!response.ok) throw new Error("Customer secret creation failed");
        await response.body?.cancel();
        copy = await read();
      }
      if (
        !copy ||
        copy.username !== desired.username ||
        copy.password !== desired.password
      )
        throw new Error("Customer secret does not match");
    };
    if (typeof access === "string")
      return copyAndVerify({
        "X-Vault-Token": access,
        "Content-Type": "application/json",
      });
    return this.vault.authorized(copyAndVerify, access);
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
