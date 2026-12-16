// Offline verification only. The parent owns CF access, corrections and publication.
import { Worker, workerData, parentPort, isMainThread } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { restoreHistoricalArchives } from "../../deploy/cloud-foundry/retained-archives.mjs";
import { needsNativeMaintenance } from "./harden-retained.mjs";

export function retentionWidth(count) {
  // Leave one CPU for the host on larger runners. Bound concurrent native reads.
  return Math.min(count, 3, Math.max(1, availableParallelism() - 1));
}

function start(data) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: data, env: { PATH: "/usr/bin:/bin", CHECKPOINT_DISABLE: "1" },
    });
    let result, failure;
    worker.once("message", value => { result = value; });
    worker.once("error", error => { failure = error; });
    worker.once("exit", code => {
      if (failure || code !== 0 || !Array.isArray(result))
        reject(failure ?? Error("Incomplete runtime verification"));
      else resolve(result);
    });
  });
}

export async function runRetentionWorkers(job, count) {
  const width = retentionWidth(count);
  // Never start cleanup while a sibling is unpacking or inspecting a package.
  const results = await Promise.allSettled(Array.from({ length: width },
    (_, index) => start({ ...job, index, width })));
  const failed = results.find(result => result.status === "rejected");
  if (failed) throw failed.reason;
  return new Map(results.flatMap(result => result.value));
}

async function inspect({ directory, scratch, items, describe, hardened, index, width }) {
  const { LocalPlanRunner } = await import(pathToFileURL(resolve(directory, "apps/api/dist/plans/local.js")));
  const results = [];
  for (let i = index; i < items.length; i += width) {
    const { item, source } = items[i];
    const platformJobs = join(scratch, "verify", item.dropletId);
    const applicationJobs = join(scratch, "verify-app", item.dropletId);
    const platform = { inspectionId: item.platformInspectionId, engineVersion: item.engineVersion,
      ...(item.firewallImageSha256 ? { firewallImageSha256: item.firewallImageSha256 } : {}) };
    const application = { inspectionId: item.applicationInspectionId, engineVersion: item.engineVersion };
    let first, second;
    if (describe && item.applicationInspectionId) {
      ({ platform: first, application: second } = await LocalPlanRunner.openRetainedPair(
        source, platformJobs, applicationJobs, platform, application, undefined, true));
    } else {
      first = await LocalPlanRunner.open(source, platformJobs, "platform", platform);
      if (item.applicationInspectionId)
        second = await LocalPlanRunner.open(source, applicationJobs, "application", application);
    }
    const maintenance = hardened && await needsNativeMaintenance(join(directory, "inspection"), source, item.engineVersion);
    results.push([item.dropletId, {
      maintenance,
      platform: describe ? first.describe() : undefined,
      application: describe && item.applicationInspectionId ? second.describe() : undefined,
    }]);
  }
  return results;
}

if (!isMainThread && workerData?.job === "archives") {
  const { root, directory, index, width } = workerData;
  parentPort.postMessage([...await restoreHistoricalArchives(root, join(directory, "inspection"), { index, width })]);
} else if (!isMainThread && workerData?.job === "inspect") {
  parentPort.postMessage(await inspect(workerData));
}
