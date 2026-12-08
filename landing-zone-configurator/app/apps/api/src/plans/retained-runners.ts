import { readFile } from "node:fs/promises";
import { join } from "node:path";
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
    engineVersion: z.literal("1.12.6"),
    inspectionArchiveSha256: digest.optional(),
    firewallImageSha256: digest.optional(),
    firewallImageUrl: z.string().max(2048).refine(retainedImageUrl).optional(),
  })
  .refine((entry) => !entry.firewallImageUrl || !!entry.firewallImageSha256);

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

  for (const entry of entries) {
    if (entry.dropletId === currentDropletId) {
      if (entry.templateId !== connection.templateId)
        throw new Error("Current retained runner template mismatch");
      continue;
    }
    if (entry.inspectionArchiveSha256)
      await restoreRetainedArchive(
        join("/home/vcap/app/retained-inspection", entry.archiveSha256),
        entry.inspectionArchiveSha256,
        currentInspection,
      );
    if (entry.firewallImageSha256)
      await restoreRetainedImage(
        join("/home/vcap/app/retained-inspection", entry.archiveSha256),
        { sha256: entry.firewallImageSha256, url: entry.firewallImageUrl },
      );
    const inspection = await LocalPlanRunner.open(
      join("/home/vcap/app/retained-inspection", entry.archiveSha256),
      join("/tmp/lzc-retained-inspection", entry.dropletId),
      "platform",
      {
        inspectionId: entry.platformInspectionId,
        engineVersion: entry.engineVersion,
        ...(entry.firewallImageSha256
          ? { firewallImageSha256: entry.firewallImageSha256 }
          : {}),
      },
    );
    const config = {
      ...connection,
      templateId: entry.templateId,
      dropletId: entry.dropletId,
      inspection,
    };
    platform.push(new CloudFoundryPlanRunner(config));
    if (inspection.retirementEnabled)
      retirement.push(
        new CloudFoundryPlanRunner({ ...config, broker: "retirement" }),
      );
    if (entry.applicationInspectionId) {
      const app = await LocalPlanRunner.open(
        join("/home/vcap/app/retained-inspection", entry.archiveSha256),
        join("/tmp/lzc-retained-application-inspection", entry.dropletId),
        "application",
        {
          inspectionId: entry.applicationInspectionId,
          engineVersion: entry.engineVersion,
        },
      );
      application.push(
        new CloudFoundryPlanRunner({
          ...config,
          inspection: app,
          broker: "application",
        }),
      );
    }
  }
  return { platform, application, retirement };
}
