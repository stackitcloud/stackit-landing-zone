import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { expect, it } from "vitest";
import {
  deferredInspection,
  verifyCatalogue,
} from "../apps/api/src/plans/inspection-catalogue.js";
import type { LocalPlanRunner } from "../apps/api/src/plans/local.js";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const platform = randomUUID(),
  application = randomUUID();
const binding = {
  spaceId: randomUUID(),
  templateId: randomUUID(),
  dropletId: randomUUID(),
};
const template = "lzc-plan-template-" + "d".repeat(64);
const templates = {
  [template]: { templateId: randomUUID(), dropletId: randomUUID() },
};
const describe = (packageId: string) => ({
  packageId,
  engineVersion: "1.12.6",
  acceleratorCommit: "a".repeat(40),
  applicationMaintenanceEnabled: true,
  firewallAccessEnabled: false,
  firewallPlansEnabled: false,
  retirementEnabled: true,
  retirementRevision: null,
  retirementApplications: [],
  accelerators: ["a".repeat(40)],
});
const index = JSON.stringify({
  version: 1,
  publicKey: publicKey.export({ format: "pem", type: "spki" }),
  platform,
  application,
  descriptions: {
    [platform]: describe(platform),
    [application]: describe(application),
  },
});
const history = "[]";
const signature = sign(
  null,
  Buffer.from(
    JSON.stringify([
      index,
      history,
      binding.spaceId,
      binding.templateId,
      binding.dropletId,
      templates,
    ]),
  ),
  privateKey,
).toString("base64url");
const receipt = Buffer.from(JSON.stringify({ templates, signature })).toString(
  "base64url",
);
it("binds the deployment to the staged key, history, capabilities, CF space and qualified templates", () => {
  expect(verifyCatalogue(index, history, binding, receipt).templates).toEqual(
    templates,
  );
  for (const field of Object.keys(binding))
    expect(() =>
      verifyCatalogue(
        index,
        history,
        { ...binding, [field]: randomUUID() },
        receipt,
      ),
    ).toThrow();
  expect(() =>
    verifyCatalogue(index.replace("false", "true"), history, binding, receipt),
  ).toThrow();
  expect(() => verifyCatalogue(index, "[{}]", binding, receipt)).toThrow();
  for (const bad of [
    "",
    receipt + "!",
    Buffer.from(JSON.stringify({ templates: {}, signature })).toString(
      "base64url",
    ),
  ])
    expect(() => verifyCatalogue(index, history, binding, bad)).toThrow();
});
it("fails before inspection when runtime capabilities differ", async () => {
  const catalogue = verifyCatalogue(index, history, binding, receipt);
  const inspection = deferredInspection(
    catalogue,
    platform,
    async () =>
      ({ describe: () => describe(application) }) as unknown as LocalPlanRunner,
  );
  await expect(
    inspection.preview?.({
      bytes: Buffer.from("x"),
      sha256: "e".repeat(64),
      identity: platform,
    }),
  ).rejects.toMatchObject({ reason: "integrity" });
});
