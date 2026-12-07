import { platformRunnerSourceSchema } from "@lzc/contracts";
import type pg from "pg";
import { z } from "zod";
import { CredentialError } from "../credentials/profiles.js";

const runtime = z.object({
  revision: platformRunnerSourceSchema.shape.acceleratorCommit,
  engine: z.string().regex(/^\d+\.\d+\.\d+$/),
  lock: z.string().regex(/^[0-9a-f]{64}$/),
  droplet: z.uuid(),
});
export type PlatformRuntime = z.infer<typeof runtime>;

// The last admitted writer includes interrupted and partially successful Applies.
// Reading an old plan, changing credentials or merely running a plan cannot move the pin.
export async function platformWriterRuntime(
  client: pg.PoolClient,
  tenantId: string,
  stateKey: string,
): Promise<PlatformRuntime | undefined> {
  const { rows } = await client.query(
    `SELECT p.manifest#>>'{accelerator,commit}' AS revision,
       r.engine_version AS engine,r.provider_lock_sha256 AS lock,r.runner_droplet_id AS droplet
     FROM lzc.plan_runs r
     JOIN lzc.deployment_preparations p ON p.id=r.preparation_id AND p.tenant_id=r.tenant_id
     WHERE r.tenant_id=$1 AND r.state_key=$2 AND r.operation='apply' AND r.input_claimed
     ORDER BY r.created_at DESC,r.id DESC LIMIT 1`,
    [tenantId, stateKey],
  );
  if (!rows.length) return undefined;
  const parsed = runtime.safeParse(rows[0]);
  if (!parsed.success) throw new CredentialError(409, "runner_package_changed");
  return parsed.data;
}
