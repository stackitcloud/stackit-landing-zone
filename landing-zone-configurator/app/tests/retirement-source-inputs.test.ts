import { randomUUID } from "node:crypto";
import {
  federatedPlatformRevisions,
  namespacedPlatformRevisions,
  platformProviderLock,
  platformRunnerSourceSchema,
  platformUpgradeAcceleratorCommit,
} from "@lzc/contracts";
import { retirementAdapterCommit } from "@lzc/contracts/recovery";
import { createEditorConfiguration, editCommonInput } from "@lzc/domain";
import { expect, it } from "vitest";
import { retirementSourceInputs } from "../apps/api/src/retirements/source-inputs.js";

it.each([
  "fa55fd4772e21c7bb57ad5a09ac14d1cd6fe4f02",
  "03a34bc939646f4f423df1edadd116ec862918fb",
  platformUpgradeAcceleratorCommit,
])(
  "keeps original runtime %s through every platform retirement phase",
  (previous) => {
    const originalPackage = randomUUID();
    expect(federatedPlatformRevisions).toContain(previous);
    expect(namespacedPlatformRevisions).toContain(previous);
    expect(
      platformRunnerSourceSchema.safeParse({
        schemaVersion: 1,
        acceleratorCommit: previous,
      }).success,
    ).toBe(true);
    let configuration = createEditorConfiguration("standalone", randomUUID());
    configuration = editCommonInput(
      configuration,
      "organization_id",
      randomUUID(),
    );
    configuration = editCommonInput(
      configuration,
      "owner_email",
      "owner@example.com",
    );
    const captured = {
      runnerPackageId: originalPackage,
      manifest: {
        configuration,
        accelerator: { commit: previous },
        platformContractNamespace: randomUUID(),
      },
    };
    for (const phase of [
      "private_workloads",
      "remove_projects",
      "finalize_folders",
    ] as const) {
      const inputs = retirementSourceInputs(captured, false, phase);
      expect(inputs.packageId).toBe(originalPackage);
      expect(inputs.revision).toBe(
        phase === "private_workloads" ? previous : retirementAdapterCommit,
      );
    }
    expect(platformProviderLock(previous)).toBe(
      "52e4fbeca79a85db53d4f6dc3151f92abefdaa213a6dc62b3fd74c7e2f948117",
    );
  },
);
