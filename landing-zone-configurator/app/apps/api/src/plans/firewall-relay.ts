import { createPublicKey, X509Certificate } from "node:crypto";
import {
  firewallRunChallengeSchema,
  sealedFirewallRunAccessSchema,
} from "@lzc/contracts";
import type pg from "pg";
import { z } from "zod";
import { CredentialError } from "../credentials/profiles.js";
import {
  type RetirementActor,
  withRetirementActor,
} from "../retirements/authority.js";
import { withTenant } from "../storage/database.js";
import type { ArtifactCrypto } from "./crypto.js";

const unavailable = () =>
  new CredentialError(409, "firewall_access_unavailable");
export class FirewallRelay {
  constructor(
    private readonly pool: pg.Pool,
    private readonly scope: {
      purpose: "credentials" | "certificates";
      key: string;
    } = { purpose: "credentials", key: "" },
    private readonly crypto?: ArtifactCrypto,
    private readonly retirement = false,
  ) {
    if (scope.purpose === "credentials" && scope.key !== "")
      throw unavailable();
    if (scope.purpose === "certificates" && scope.key) {
      const url = new URL(scope.key);
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== "/" ||
        url.port
      )
        throw unavailable();
    }
  }
  private get table() {
    return this.retirement
      ? "lzc.retirement_ephemeral_firewall_inputs"
      : "lzc.plan_ephemeral_firewall_inputs";
  }
  private async within<T>(
    session: RetirementActor,
    work: (client: pg.PoolClient) => Promise<T>,
  ) {
    if (!this.retirement) return withTenant(this.pool, session, work);
    return withRetirementActor(this.pool, session, async (client) => {
      await client.query("SELECT set_config('lzc.firewall_actor',$1,true)", [
        session.id,
      ]);
      return work(client);
    });
  }
  private async live(client: pg.PoolClient, id: string) {
    if (this.retirement) {
      const result = await client.query(
        "SELECT lzc_auth.retirement_firewall_live(nullif(current_setting('lzc.firewall_actor',true),'')::uuid,$1) AS live",
        [id],
      );
      if (result.rows[0]?.live !== true) throw unavailable();
      return;
    }
    const result = await client.query(
      `SELECT r.id FROM lzc.plan_runs r JOIN lzc.plan_credential_grants g ON g.run_id=r.id AND g.tenant_id=r.tenant_id
      WHERE r.id=$1 AND r.owner_user_id=lzc.current_user_id() AND r.tenant_id=lzc.current_tenant_id()
      AND lzc.deployment_role() AND r.input_claimed AND r.expires_at>now() AND r.status IN (${this.scope.purpose === "certificates" ? "'initializing','validating','planning','applying'" : "'initializing','validating'"})
      AND g.consumed_at IS NOT NULL AND g.revoked_at IS NULL AND g.expires_at>now()`,
      [id],
    );
    if (result.rowCount !== 1) throw unavailable();
  }
  async register(
    session: RetirementActor,
    id: string,
    raw: unknown,
    rawHint?: unknown,
  ) {
    const challenge = firewallRunChallengeSchema.parse(raw);
    if (
      challenge.runId !== id ||
      challenge.purpose !== this.scope.purpose ||
      Date.parse(challenge.expiresAt) <= Date.now() ||
      Date.parse(challenge.expiresAt) > Date.now() + 300000
    )
      throw unavailable();
    const der = Buffer.from(challenge.publicKey, "base64");
    if (der.toString("base64") !== challenge.publicKey) throw unavailable();
    let key: ReturnType<typeof createPublicKey>;
    try {
      key = createPublicKey({ key: der, format: "der", type: "spki" });
    } catch {
      throw unavailable();
    }
    if (
      key.asymmetricKeyType !== "rsa" ||
      key.asymmetricKeyDetails?.modulusLength !== 3072 ||
      key.asymmetricKeyDetails?.publicExponent !== 65537n
    )
      throw unavailable();
    let hintCiphertext: Buffer | null = null;
    if (this.scope.purpose === "certificates") {
      if (!this.scope.key || !this.crypto) throw unavailable();
      const hint = z
        .strictObject({
          pem: z.string().max(16384),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
        })
        .parse(rawHint);
      let certificate: X509Certificate;
      try {
        certificate = new X509Certificate(hint.pem);
      } catch {
        throw unavailable();
      }
      if (
        certificate.fingerprint256.replaceAll(":", "").toLowerCase() !==
          hint.sha256 ||
        Date.parse(certificate.validTo) <= Date.now() ||
        Date.parse(certificate.validFrom) > Date.now()
      )
        throw unavailable();
      hintCiphertext = this.crypto.encrypt(
        Buffer.from(
          JSON.stringify({ pem: certificate.toString(), sha256: hint.sha256 }),
        ),
        session.tenantId,
        session.userId,
        `firewall-certificate:${id}:${this.scope.key}`,
      );
    }
    return this.within(session, async (client) => {
      await this.live(client, id);
      await client.query(
        this.retirement
          ? "SELECT pg_advisory_xact_lock(hashtextextended($1,150))"
          : "SELECT id FROM lzc.plan_runs WHERE id=$1 FOR UPDATE",
        [id],
      );
      const count = (
        await client.query(
          `SELECT count(*)::int AS count FROM ${this.table} WHERE run_id=$1`,
          [id],
        )
      ).rows[0].count;
      if (count >= 33) throw unavailable();
      await client.query(
        `INSERT INTO ${this.table}(run_id,tenant_id,owner_user_id,challenge_id,public_key,expires_at,scope_key,purpose,hint_ciphertext)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(run_id,scope_key) DO NOTHING`,
        [
          id,
          session.tenantId,
          session.userId,
          challenge.id,
          challenge.publicKey,
          challenge.expiresAt,
          this.scope.key,
          this.scope.purpose,
          hintCiphertext,
        ],
      );
      const existing = (
        await client.query(
          `SELECT challenge_id,public_key FROM ${this.table} WHERE run_id=$1 AND scope_key=$2 AND purpose=$3 AND consumed_at IS NULL`,
          [id, this.scope.key, this.scope.purpose],
        )
      ).rows[0];
      if (
        existing?.challenge_id !== challenge.id ||
        existing.public_key !== challenge.publicKey
      )
        throw unavailable();
    });
  }
  async challenge(session: RetirementActor, id: string) {
    return this.within(session, async (client) => {
      await this.live(client, id);
      const row = (
        await client.query(
          `SELECT run_id AS "runId",challenge_id AS id,public_key AS "publicKey",expires_at AS "expiresAt",purpose
        FROM ${this.table} WHERE run_id=$1 AND scope_key=$2 AND purpose=$3 AND consumed_at IS NULL AND sealed_payload IS NULL`,
          [id, this.scope.key, this.scope.purpose],
        )
      ).rows[0];
      return row
        ? firewallRunChallengeSchema.parse({
            ...row,
            expiresAt: row.expiresAt.toISOString(),
          })
        : null;
    });
  }
  async submit(
    session: RetirementActor,
    id: string,
    raw: unknown,
    confirmed?: (client: pg.PoolClient) => Promise<void>,
  ) {
    const envelope = sealedFirewallRunAccessSchema.parse(raw);
    if (envelope.runId !== id || envelope.purpose !== this.scope.purpose)
      throw unavailable();
    return this.within(session, async (client) => {
      await this.live(client, id);
      const saved = await client.query(
        `UPDATE ${this.table} SET sealed_payload=$3
        WHERE run_id=$1 AND challenge_id=$2 AND scope_key=$4 AND purpose=$5 AND consumed_at IS NULL AND sealed_payload IS NULL RETURNING run_id`,
        [
          id,
          envelope.challengeId,
          Buffer.from(JSON.stringify(envelope)),
          this.scope.key,
          this.scope.purpose,
        ],
      );
      if (saved.rowCount !== 1) throw unavailable();
      await confirmed?.(client);
    });
  }
  async pending(session: RetirementActor, id: string) {
    return this.within(session, async (client) => {
      await this.live(client, id);
      const rows = (
        await client.query(
          `SELECT scope_key AS endpoint,run_id AS "runId",challenge_id AS id,public_key AS "publicKey",expires_at AS "expiresAt",purpose,hint_ciphertext
        FROM ${this.table} WHERE run_id=$1 AND purpose='certificates' AND consumed_at IS NULL AND sealed_payload IS NULL ORDER BY scope_key`,
          [id],
        )
      ).rows;
      return rows.map(({ endpoint, hint_ciphertext, ...row }) => {
        if (!this.crypto || !hint_ciphertext) throw unavailable();
        const bytes = this.crypto.decrypt(
          hint_ciphertext,
          session.tenantId,
          session.userId,
          `firewall-certificate:${id}:${endpoint}`,
        );
        try {
          return {
            endpoint,
            hint: JSON.parse(bytes.toString("utf8")),
            challenge: firewallRunChallengeSchema.parse({
              ...row,
              expiresAt: row.expiresAt.toISOString(),
            }),
          };
        } finally {
          bytes.fill(0);
        }
      });
    });
  }
  async cancel(session: RetirementActor, id: string) {
    if (this.retirement || this.scope.purpose !== "credentials")
      throw unavailable();
    return this.within(session, async (client) => {
      await this.live(client, id);
      const run = (
        await client.query(
          "SELECT id,status FROM lzc.plan_runs WHERE id=$1 FOR UPDATE",
          [id],
        )
      ).rows[0];
      if (run?.status !== "initializing") throw unavailable();
      const pending = (
        await client.query(
          `SELECT consumed_at FROM ${this.table} WHERE run_id=$1 AND scope_key='' AND purpose='credentials' FOR UPDATE`,
          [id],
        )
      ).rows[0];
      if (!pending || pending.consumed_at) throw unavailable();
      await client.query(
        `UPDATE ${this.table} SET sealed_payload=NULL WHERE run_id=$1`,
        [id],
      );
      await client.query(
        "UPDATE lzc.plan_credential_grants SET revoked_at=coalesce(revoked_at,now()) WHERE run_id=$1",
        [id],
      );
      const stopped = await client.query(
        "UPDATE lzc.plan_runs SET status='cancelled',error_code='cancelled',finished_at=now() WHERE id=$1 AND status='initializing' RETURNING id",
        [id],
      );
      if (stopped.rowCount !== 1) throw unavailable();
    });
  }
  async consume(session: RetirementActor, id: string, challengeId: string) {
    return this.within(session, async (client) => {
      await this.live(client, id);
      const row = (
        await client.query(
          `SELECT sealed_payload FROM ${this.table}
        WHERE run_id=$1 AND challenge_id=$2 AND scope_key=$3 AND purpose=$4 AND consumed_at IS NULL FOR UPDATE`,
          [id, challengeId, this.scope.key, this.scope.purpose],
        )
      ).rows[0];
      if (!row) throw unavailable();
      if (!row.sealed_payload) return null;
      const payload = sealedFirewallRunAccessSchema.parse(
        JSON.parse(row.sealed_payload.toString("utf8")),
      );
      await client.query(
        `UPDATE ${this.table} SET sealed_payload=NULL,consumed_at=now() WHERE run_id=$1 AND scope_key=$2 AND purpose=$3`,
        [id, this.scope.key, this.scope.purpose],
      );
      return payload;
    });
  }
}
