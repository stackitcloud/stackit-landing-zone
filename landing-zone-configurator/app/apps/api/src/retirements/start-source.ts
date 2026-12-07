import { createHash } from "node:crypto";
import { verifyFederatedState } from "@lzc/contracts";
import { retirementInventory } from "@lzc/contracts/recovery";
import type pg from "pg";
import { z } from "zod";
import type { Session } from "../auth/store.js";
import { CredentialError } from "../credentials/profiles.js";
import type { Backends } from "../deployments/backends.js";
import type { ArtifactCrypto } from "../plans/crypto.js";
import { stateLimit } from "../plans/execution.js";
import { withTenant } from "../storage/database.js";

const sourceSchema = z.object({
  stateKey: z.string(),
  stateVersion: z.string().regex(/^[1-9][0-9]*$/),
  applyRunId: z.uuid(),
  backendId: z.uuid().nullable(),
  stateCiphertext: z.string().nullable(),
});

/** Read only: native folder scope is independent of Application publication. */
export class RetirementStartSource {
  constructor(
    private readonly pool: pg.Pool,
    private readonly crypto: ArtifactCrypto,
    private readonly backends: Backends | undefined,
  ) {}

  async read(session: Session, stateKey: string) {
    const context = async () =>
      withTenant(this.pool, session, async (client) => {
        const { rows } = await client.query(
          "SELECT lzc_auth.retirement_start_context($1,$2) AS value",
          [session.id, stateKey],
        );
        const source = sourceSchema.parse(rows[0].value);
        if (!this.backends) {
          const binding = await client.query(
            `SELECT 1 FROM lzc.platform_states s
             JOIN lzc.plan_runs r ON r.id=$3 AND r.tenant_id=s.tenant_id AND r.state_key=s.state_key
             JOIN lzc.deployment_preparations p ON p.id=r.preparation_id AND p.tenant_id=s.tenant_id
             WHERE s.tenant_id=$1 AND s.state_key=$2 AND s.federated_http AND s.stable_aad
               AND s.backend_id IS NULL AND s.pending_backend_id IS NULL AND s.migration_run_id IS NULL
               AND s.runner_key_ciphertext IS NULL
               AND p.manifest#>>'{credential,keyId}' = 'wif:' || (p.manifest#>>'{credential,id}')`,
            [session.tenantId, stateKey, source.applyRunId],
          );
          if (!binding.rowCount || source.backendId)
            throw new CredentialError(409, "legacy_state_migration_required");
        }
        return source;
      });
    const source = await context();
    const backendId = source.backendId;
    const backends = this.backends;
    const backend =
      backendId && backends
        ? await withTenant(this.pool, session, (client) =>
            backends.runner(client, session, backendId),
          )
        : undefined;
    const read = async () => {
      if (backend && backends) {
        const remote = await backends.current(backend, true);
        return { bytes: remote.bytes, identity: remote.identity };
      }
      if (!source.stateCiphertext)
        throw new CredentialError(409, "retirement_state_unavailable");
      return {
        bytes: this.crypto.decrypt(
          Buffer.from(source.stateCiphertext, "base64"),
          session.tenantId,
          source.stateKey,
          `state:${source.stateKey}`,
        ),
        identity: source.stateVersion,
      };
    };
    const first = await read();
    if (first.bytes.length > stateLimit)
      throw new CredentialError(409, "retirement_state_too_large");
    const state = JSON.parse(first.bytes.toString("utf8"));
    if (!backends) verifyFederatedState(state);
    const inventory = retirementInventory(state, { includePrivate: true });
    const repeated = await read();
    const hash = (bytes: Buffer) =>
      createHash("sha256").update(bytes).digest("hex");
    if (
      first.identity !== repeated.identity ||
      hash(first.bytes) !== hash(repeated.bytes) ||
      JSON.stringify(source) !== JSON.stringify(await context())
    )
      throw new CredentialError(409, "retirement_state_changed");
    const folders = z
      .array(z.uuid())
      .max(1000)
      .parse(
        inventory.resources
          .filter(
            (resource) => resource.type === "stackit_resourcemanager_folder",
          )
          .map((resource) => resource.id),
      );
    return { applyRunId: source.applyRunId, folders: [...new Set(folders)] };
  }
}
