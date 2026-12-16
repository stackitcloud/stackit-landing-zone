import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const read = (directory, name) => readFile(join(directory, name), "utf8");
const privateFile = { mode: 0o600, flag: "wx" };

export async function buildCapabilities(directory) {
  const { LocalPlanRunner } = await import(
    pathToFileURL(resolve(directory, "apps/api/dist/plans/local.js"))
  );
  const work = await mkdtemp(join(tmpdir(), "inspection-build-"));
  try {
    const root = join(directory, "inspection");
    const platform = (
      await LocalPlanRunner.open(root, join(work, "platform"), "platform")
    ).describe();
    const application = (
      await LocalPlanRunner.open(root, join(work, "application"), "application")
    ).describe();
    await writeFile(
      join(directory, "inspection-build.json"),
      JSON.stringify({ platform, application }),
      privateFile,
    );
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export async function stageCatalogue(
  directory,
  privateDirectory,
  descriptions,
) {
  const { platform, application } = JSON.parse(
    await read(directory, "inspection-build.json"),
  );
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const index = {
    version: 1,
    publicKey: publicKey.export({ format: "pem", type: "spki" }),
    platform: platform.packageId,
    application: application.packageId,
    descriptions: {
      ...descriptions,
      [platform.packageId]: platform,
      [application.packageId]: application,
    },
  };
  await writeFile(
    join(privateDirectory, "inspection-signing.pem"),
    privateKey.export({ format: "pem", type: "pkcs8" }),
    privateFile,
  );
  await writeFile(
    join(directory, "inspection-index.json"),
    JSON.stringify(index),
    privateFile,
  );
}

export async function bindCatalogue(directory, privateDirectory) {
  const vars = JSON.parse(await read(privateDirectory, "app-vars.json"));
  if (
    vars.LZC_EXECUTION_ENABLED !== "true" &&
    vars.LZC_APPLICATION_EXECUTION_ENABLED !== "true"
  )
    return;
  const binding = {
    spaceId: vars.LZC_RUNNER_SPACE_ID,
    templateId: vars.LZC_RUNNER_TEMPLATE_ID,
    dropletId: vars.LZC_RUNNER_DROPLET_ID,
  };
  const index = await read(directory, "inspection-index.json");
  const history = await read(directory, "retained-runners.json").catch(
    (error) => {
      if (error.code === "ENOENT") return "[]";
      throw error;
    },
  );
  const templates = JSON.parse(
    await read(privateDirectory, "inspection-templates.json"),
  );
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
  const signature = sign(
    null,
    payload,
    await read(privateDirectory, "inspection-signing.pem"),
  ).toString("base64url");
  const receipt = Buffer.from(
    JSON.stringify({ templates, signature }),
  ).toString("base64url");
  const { verifyCatalogue } = await import(
    pathToFileURL(
      resolve(directory, "apps/api/dist/plans/inspection-catalogue.js"),
    )
  );
  const catalogue = verifyCatalogue(index, history, binding, receipt);
  // Exercise the same metadata-only registration as each replica, before
  // changing the live environment. No CF login or native tools are needed.
  const { retainedRunnerPackages } = await import(
    pathToFileURL(resolve(directory, "apps/api/dist/plans/retained-runners.js"))
  );
  await retainedRunnerPackages(
    history,
    { spaceId: binding.spaceId, templateId: binding.templateId },
    binding.dropletId,
    join(directory, "inspection"),
    catalogue.platform,
    catalogue,
  );
  vars.LZC_INSPECTION_RECEIPT = receipt;
  await writeFile(
    join(privateDirectory, "app-vars.json"),
    JSON.stringify(vars),
    { mode: 0o600 },
  );
  await rm(join(privateDirectory, "inspection-signing.pem"));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await buildCapabilities(resolve(process.argv[2]));
