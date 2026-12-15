import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { retainedOpenTofuVersionSchema } from "@lzc/contracts";
import { z } from "zod";
import { CloudFoundryPlanRunner } from "./cloud-foundry.js";
import { LocalPlanRunner } from "./local.js";
import { restoreRetainedArchive } from "./retained-archive.js";
import { restoreRetainedImage, retainedImageUrl } from "./retained-image.js";

const digest = z.string().regex(/^[0-9a-f]{64}$/);
// Only release operators supply this catalogue. Workspace requests carry no paths or runner credentials.
const entrySchema = z
  .strictObject({
    archiveSha256: digest,
    templateId: z.uuid(),
    dropletId: z.uuid(),
    platformInspectionId: z.uuid(),
    applicationInspectionId: z.uuid().optional(),
    engineVersion: retainedOpenTofuVersionSchema,
    inspectionArchiveSha256: digest.optional(),
    inspectionArchiveKey: digest.optional(),
    inspectionArchiveFormat: z.enum(["gzip", "xz"]).optional(),
    firewallImageSha256: digest.optional(),
    firewallImageDelivery: z.literal("on-demand-v1").optional(),
    firewallImageUrl: z.string().max(2048).refine(retainedImageUrl).optional(),
    maintenance: z
      .strictObject({
        templateName: z.string().regex(/^lzc-plan-template-[a-f0-9]{64}$/),
        platformRevision: z.string().regex(/^[a-f0-9]{40}$/),
        applicationRevisions: z
          .array(z.string().regex(/^[a-f0-9]{40}$/))
          .max(32),
        providerLockSha256: digest,
        recipeSha256: digest,
        predecessors: z
          .array(
            z.strictObject({
              templateId: z.uuid(),
              dropletId: z.uuid(),
              platformInspectionId: z.uuid(),
              applicationInspectionId: z.uuid().optional(),
            }),
          )
          .min(1)
          .max(128),
      })
      .optional(),
  })
  .refine(
    (entry) => !entry.firewallImageDelivery || !!entry.firewallImageSha256,
  )
  .refine((entry) => !entry.firewallImageUrl || !!entry.firewallImageSha256)
  .refine(
    (entry) => !entry.inspectionArchiveKey || !!entry.inspectionArchiveSha256,
  )
  .refine(
    (entry) =>
      !entry.inspectionArchiveFormat || !!entry.inspectionArchiveSha256,
  );

export async function retainedRunnerPackages(
  catalogue: string | undefined,
  connection: {
    username: string;
    password: string;
    spaceId: string;
    templateId?: string;
  },
  currentDropletId?: string,
  currentInspection = "/home/vcap/app/inspection",
  currentPlatformInspectionId?: string,
) {
  const platform: CloudFoundryPlanRunner[] = [];
  const application: CloudFoundryPlanRunner[] = [];
  const retirement: CloudFoundryPlanRunner[] = [];
  catalogue ??= await readFile(
    "/home/vcap/app/retained-runners.json",
    "utf8",
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  if (!catalogue) return { platform, application, retirement };
  const entries = z.array(entrySchema).parse(JSON.parse(catalogue));
  if (new Set(entries.map((entry) => entry.dropletId)).size !== entries.length)
    throw new Error("Duplicate retained runner droplet");

  const predecessors = new Set<string>();
  for (const entry of entries)
    for (const previous of entry.maintenance?.predecessors ?? []) {
      if (predecessors.has(previous.dropletId))
        throw new Error("Ambiguous retained native predecessor");
      predecessors.add(previous.dropletId);
    }
  const storage = new Map<string, string>();
  const inspected = new Map<
    string,
    {
      descriptor: string;
      platform: LocalPlanRunner;
      application?: LocalPlanRunner;
    }
  >();
  const imageFiles = new Map<string, string>();
  const currentImage = await readFile(
    join(currentInspection, "platform-source.json"),
    "utf8",
  ).then(
    (value) =>
      JSON.parse(value) as {
        firewallImageSha256?: string;
        firewallImageDelivery?: string;
      },
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    },
  );
  if (
    typeof currentImage?.firewallImageSha256 === "string" &&
    !currentImage.firewallImageDelivery
  )
    imageFiles.set(
      currentImage.firewallImageSha256,
      join(currentInspection, "accelerator/firewall-image.qcow2"),
    );
  for (const entry of entries) {
    const storageKey = entry.inspectionArchiveKey ?? entry.archiveSha256;
    const descriptor = JSON.stringify([
      entry.platformInspectionId,
      entry.applicationInspectionId,
      entry.engineVersion,
      entry.firewallImageSha256,
      entry.firewallImageDelivery,
    ]);
    const stored = JSON.stringify([
      descriptor,
      entry.inspectionArchiveSha256,
      entry.inspectionArchiveFormat,
    ]);
    if (storage.has(storageKey) && storage.get(storageKey) !== stored)
      throw new Error("Conflicting retained runtime archive");
    storage.set(storageKey, stored);
    if (entry.dropletId === currentDropletId) {
      if (entry.templateId !== connection.templateId)
        throw new Error("Current retained runner template mismatch");
      continue;
    }
    // Equal complete native identities can share inspection bytes while every
    // job retains its original immutable CF template and droplet binding.
    const root =
      entry.platformInspectionId === currentPlatformInspectionId
        ? currentInspection
        : join("/home/vcap/app/retained-inspection", storageKey);
    let cached = inspected.get(root);
    if (cached && cached.descriptor !== descriptor)
      throw new Error("Conflicting retained inspection identity");
    if (!cached) {
      if (root !== currentInspection) {
        if (entry.inspectionArchiveSha256)
          await restoreRetainedArchive(
            root,
            entry.inspectionArchiveSha256,
            currentInspection,
            entry.inspectionArchiveFormat,
          );
        if (entry.firewallImageSha256 && !entry.firewallImageDelivery) {
          const sharedImage = imageFiles.get(entry.firewallImageSha256);
          await restoreRetainedImage(
            root,
            {
              sha256: entry.firewallImageSha256,
              url: entry.firewallImageUrl,
            },
            fetch,
            sharedImage
              ? { path: sharedImage, sha256: entry.firewallImageSha256 }
              : undefined,
          );
          imageFiles.set(
            entry.firewallImageSha256,
            join(root, "accelerator/firewall-image.qcow2"),
          );
        }
      }
      const jobs = join("/tmp/lzc-retained-inspection", entry.dropletId);
      const expected = {
        inspectionId: entry.platformInspectionId,
        engineVersion: entry.engineVersion,
        ...(entry.firewallImageSha256
          ? { firewallImageSha256: entry.firewallImageSha256 }
          : {}),
      };
      cached = {
        descriptor,
        ...(entry.applicationInspectionId
          ? await LocalPlanRunner.openRetainedPair(
              root,
              jobs,
              join("/tmp/lzc-retained-application-inspection", entry.dropletId),
              expected,
              {
                inspectionId: entry.applicationInspectionId,
                engineVersion: entry.engineVersion,
              },
            )
          : {
              platform: await LocalPlanRunner.open(
                root,
                jobs,
                "platform",
                expected,
              ),
            }),
      };
      inspected.set(root, cached);
    }
    const inspection = cached.platform;
    const baseConfig = {
      ...connection,
      templateId: entry.templateId,
      dropletId: entry.dropletId,
      inspection,
    };
    const successor = entry.maintenance
      ? await CloudFoundryPlanRunner.qualifiedTemplate(
          baseConfig,
          entry.maintenance.templateName,
        )
      : undefined;
    const config = {
      ...baseConfig,
      ...successor,
      ...(entry.maintenance
        ? {
            maintenancePredecessors: entry.maintenance.predecessors.map(
              (p) => p.dropletId,
            ),
          }
        : {}),
    };
    platform.push(new CloudFoundryPlanRunner(config));
    if (entry.maintenance)
      for (const previous of entry.maintenance.predecessors)
        platform.push(
          new CloudFoundryPlanRunner({
            ...baseConfig,
            templateId: previous.templateId,
            dropletId: previous.dropletId,
            executionRetired: true,
          }),
        );
    if (inspection.retirementEnabled)
      retirement.push(
        new CloudFoundryPlanRunner({ ...config, broker: "retirement" }),
      );
    if (entry.maintenance && inspection.retirementEnabled)
      for (const previous of entry.maintenance.predecessors)
        retirement.push(
          new CloudFoundryPlanRunner({
            ...baseConfig,
            templateId: previous.templateId,
            dropletId: previous.dropletId,
            broker: "retirement",
            executionRetired: true,
          }),
        );
    if (entry.applicationInspectionId) {
      if (!cached.application)
        throw new Error("Missing retained application inspection");
      const app = cached.application;
      application.push(
        new CloudFoundryPlanRunner({
          ...config,
          inspection: app,
          broker: "application",
        }),
      );
      if (entry.maintenance)
        for (const previous of entry.maintenance.predecessors)
          application.push(
            new CloudFoundryPlanRunner({
              ...baseConfig,
              inspection: app,
              templateId: previous.templateId,
              dropletId: previous.dropletId,
              broker: "application",
              executionRetired: true,
            }),
          );
    }
  }
  return { platform, application, retirement };
}
