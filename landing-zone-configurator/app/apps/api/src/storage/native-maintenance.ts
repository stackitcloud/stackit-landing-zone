import type pg from "pg";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const sha = /^[a-f0-9]{64}$/;
const revision = /^[a-f0-9]{40}$/;

/** Called only by the separate migration entry point, never by HTTP routes. */
export async function installNativeRuntimeSuccessors(
  client: pg.Client,
  raw: string | undefined,
) {
  if (!raw) return;
  if (Buffer.byteLength(raw) > 1024 * 1024)
    throw Error("Invalid runtime maintenance registry");
  const entries: unknown = JSON.parse(raw);
  if (!Array.isArray(entries) || entries.length > 4096)
    throw Error("Invalid runtime maintenance registry");
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      throw Error("Invalid runtime maintenance entry");
    const e = entry as Record<string, unknown>;
    const keys = [
      "predecessor",
      "successor",
      "platformRevision",
      "applicationRevisions",
      "engineVersion",
      "providerLockSha256",
      "recipeSha256",
      "originalInspectionId",
      "correctedInspectionId",
    ];
    if (
      Object.keys(e).sort().join() !== keys.sort().join() ||
      [
        e.predecessor,
        e.successor,
        e.originalInspectionId,
        e.correctedInspectionId,
      ].some((v) => typeof v !== "string" || !uuid.test(v)) ||
      e.predecessor === e.successor ||
      typeof e.predecessor !== "string" ||
      seen.has(e.predecessor) ||
      typeof e.platformRevision !== "string" ||
      !revision.test(e.platformRevision) ||
      !Array.isArray(e.applicationRevisions) ||
      e.applicationRevisions.length > 32 ||
      e.applicationRevisions.some(
        (v) => typeof v !== "string" || !revision.test(v),
      ) ||
      !["1.12.5", "1.12.6"].includes(String(e.engineVersion)) ||
      [e.providerLockSha256, e.recipeSha256].some(
        (v) => typeof v !== "string" || !sha.test(v),
      )
    )
      throw Error("Invalid runtime maintenance entry");
    seen.add(e.predecessor);
  }
  const role = await client.query<{ current_user: string }>(
    "SELECT current_user",
  );
  if (role.rows[0]?.current_user !== "configurator_migration")
    throw Error("Runtime maintenance requires migration identity");
  await client.query("BEGIN");
  try {
    for (const e of entries as Record<string, unknown>[])
      await client.query(
        `INSERT INTO lzc.native_runtime_successors(predecessor,successor,platform_revision,application_revisions,engine_version,provider_lock_sha256,native_recipe_sha256,original_inspection_id,corrected_inspection_id)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT(predecessor) DO UPDATE SET successor=EXCLUDED.successor,platform_revision=EXCLUDED.platform_revision,
         application_revisions=EXCLUDED.application_revisions,engine_version=EXCLUDED.engine_version,
         provider_lock_sha256=EXCLUDED.provider_lock_sha256,native_recipe_sha256=EXCLUDED.native_recipe_sha256,
         original_inspection_id=EXCLUDED.original_inspection_id,corrected_inspection_id=EXCLUDED.corrected_inspection_id,installed_at=now()`,
        [
          e.predecessor,
          e.successor,
          e.platformRevision,
          e.applicationRevisions,
          e.engineVersion,
          e.providerLockSha256,
          e.recipeSha256,
          e.originalInspectionId,
          e.correctedInspectionId,
        ],
      );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
