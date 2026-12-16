import { createPublicKey, verify } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { retainedOpenTofuVersionSchema } from "@lzc/contracts";
import { z } from "zod";
import type { PlanRunner } from "./cloud-foundry.js";
import { PlanInspectionError } from "./inspection-error.js";
import type { LocalPlanRunner } from "./local.js";

const commit = z.string().regex(/^[a-f0-9]{40}$/);
const capabilities = z.strictObject({
  packageId: z.uuid(),
  engineVersion: retainedOpenTofuVersionSchema,
  acceleratorCommit: commit,
  applicationMaintenanceEnabled: z.boolean(),
  firewallAccessEnabled: z.boolean(),
  firewallPlansEnabled: z.boolean(),
  retirementEnabled: z.boolean(),
  retirementRevision: commit.nullable(),
  retirementApplications: z.array(commit),
  accelerators: z.array(commit),
});
const indexSchema = z.strictObject({
  version: z.literal(1),
  publicKey: z.string(),
  platform: z.uuid(),
  application: z.uuid(),
  descriptions: z.record(z.uuid(), capabilities),
});
const mapping = z.record(
  z.string().regex(/^lzc-plan-template-[a-f0-9]{64}$/),
  z.strictObject({ templateId: z.uuid(), dropletId: z.uuid() }),
);
export type InspectionCatalogue = z.infer<typeof indexSchema> & {
  templates: z.infer<typeof mapping>;
};
export type Inspection = PlanRunner & { packageId: string };

// The public key travels with the staged API. The deployment signs the exact
// catalogue, retained descriptors and CF bindings after all lanes qualify.
export function verifyCatalogue(
  index: string,
  history: string,
  binding: { spaceId: string; templateId: string; dropletId: string },
  receipt: string,
): InspectionCatalogue {
  for (const id of [binding.spaceId, binding.templateId, binding.dropletId])
    z.uuid().parse(id);
  if (
    !receipt ||
    Buffer.from(receipt, "base64url").toString("base64url") !== receipt
  )
    throw new Error("Runner receipt invalid");
  const data = indexSchema.parse(JSON.parse(index));
  const key = createPublicKey(data.publicKey);
  const { templates, signature } = z
    .strictObject({
      templates: mapping,
      signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/),
    })
    .parse(JSON.parse(Buffer.from(receipt, "base64url").toString("utf8")));
  const payload = Buffer.from(
    JSON.stringify([
      index,
      history,
      binding.spaceId,
      binding.templateId,
      binding.dropletId,
      templates,
    ]),
  );
  if (
    Buffer.from(signature, "base64url").toString("base64url") !== signature ||
    key.asymmetricKeyType !== "ed25519" ||
    !verify(null, payload, key, Buffer.from(signature, "base64url"))
  )
    throw new Error("Runner catalogue signature invalid");
  if (
    !data.descriptions[data.platform] ||
    !data.descriptions[data.application] ||
    Object.entries(data.descriptions).some(
      ([id, item]) => id !== item.packageId,
    )
  )
    throw new Error("Runner catalogue incomplete");
  return { ...data, templates };
}
export async function readCatalogue(
  directory: string,
  binding: { spaceId: string; templateId: string; dropletId: string },
  receipt: string,
) {
  const index = await readFile(
    join(directory, "inspection-index.json"),
    "utf8",
  );
  const history = await readFile(
    join(directory, "retained-runners.json"),
    "utf8",
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "[]";
    throw error;
  });
  return {
    history,
    catalogue: verifyCatalogue(index, history, binding, receipt),
  };
}

// Share only preparation, never a user's plan, output or failed attempt.
export function singleLoad<T>(load: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  return () =>
    (pending ??= Promise.resolve()
      .then(load)
      .catch((error) => {
        pending = undefined;
        throw error;
      }));
}

export function deferredInspection(
  catalogue: InspectionCatalogue,
  id: string,
  open: () => Promise<LocalPlanRunner>,
): Inspection {
  const data = catalogue.descriptions[id];
  if (!data || data.packageId !== id)
    throw new Error("Runner capabilities unavailable");
  const ready = singleLoad(async () => {
    try {
      const runner = await open();
      if (
        JSON.stringify(capabilities.parse(runner.describe())) !==
        JSON.stringify(data)
      )
        throw new Error("Inspection binding changed");
      return runner;
    } catch {
      throw new PlanInspectionError("integrity");
    }
  });
  return {
    ...data,
    supportsArtifact: (identity) => identity === id,
    supportsAccelerator: (revision) => data.accelerators.includes(revision),
    supportsRetirement: (revision, phase) =>
      data.retirementEnabled &&
      (phase === "remove_application"
        ? data.retirementApplications.includes(revision)
        : phase === "private_workloads"
          ? revision === data.acceleratorCommit
          : (phase === "remove_projects" || phase === "finalize_folders") &&
            revision === data.retirementRevision),
    preview: async (saved) => (await ready()).preview(saved),
    output: async (job, app, saved) => (await ready()).output(job, app, saved),
    start: async () => {
      throw new Error("Inspection cannot dispatch jobs");
    },
    remove: async () => {
      throw new Error("Inspection cannot remove jobs");
    },
  };
}
