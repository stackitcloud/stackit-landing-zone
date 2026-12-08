import { platformUpgradeAcceleratorCommit } from "@lzc/contracts";
import {
  retirementAdapterCommit,
  retirementProviderLockSha256,
} from "@lzc/contracts/recovery";
import { expect, it, vi } from "vitest";
import type { PlanRunner } from "../apps/api/src/plans/cloud-foundry.js";
import {
  retirementPlanRunner,
  supportsRetirementFirewallPolicy,
} from "../apps/api/src/retirements/runtime.js";

function runner(engineVersion = "1.12.6"): PlanRunner {
  return {
    engineVersion,
    retirementEnabled: true,
    firewallAccessEnabled: true,
    firewallPlansEnabled: true,
    supportsRetirement: () => true,
    start: vi.fn(),
    remove: vi.fn(),
  };
}
const fresh = {
  saved: false,
  phase: "remove_projects",
  revision: retirementAdapterCommit,
  lock: retirementProviderLockSha256,
};

it.each(["remove_projects", "finalize_folders"])(
  "uses maintained worker code for a fresh %s Plan with the exact native engine/source/lock",
  (phase) => {
    for (const engine of ["1.12.5", "1.12.6"]) {
      const current = runner(engine),
        original = runner(engine);
      expect(retirementPlanRunner(current, original, { ...fresh, phase })).toBe(
        current,
      );
    }
  },
);

it.each([
  { saved: true },
  { phase: "private_workloads" },
  { phase: "remove_application" },
  { revision: "a".repeat(40) },
  { lock: "b".repeat(64) },
])(
  "preserves the original package for an incompatible or already saved operation %j",
  (change) => {
    const current = runner(),
      original = runner();
    expect(
      retirementPlanRunner(current, original, { ...fresh, ...change }),
    ).toBe(original);
  },
);

it("keeps historical engine versions and fails closed on missing engine qualification", () => {
  const current = runner();
  const { engineVersion: _engine, ...missingEngine } = runner();
  const { supportsRetirement: _support, ...missingSupport } = current;
  for (const original of [runner("1.12.5"), missingEngine, runner("9.9.9")])
    expect(retirementPlanRunner(current, original, fresh)).toBe(original);
  const original = runner();
  for (const unavailable of [
    { ...current, retirementEnabled: false },
    { ...current, supportsRetirement: () => false },
    missingSupport,
  ])
    expect(retirementPlanRunner(unavailable, original, fresh)).toBe(original);
});

it.each([
  "03a34bc939646f4f423df1edadd116ec862918fb",
  platformUpgradeAcceleratorCommit,
])(
  "uses the selected qualified package capabilities for historical HA policy root %s",
  (revision) => {
    const selected = {
      ...runner(),
      supportsRetirement: (value: string, phase: string) =>
        value === revision && phase === "private_workloads",
    };
    expect(supportsRetirementFirewallPolicy(selected, revision)).toBe(true);
    expect(supportsRetirementFirewallPolicy(selected, "0".repeat(40))).toBe(
      false,
    );
    expect(
      supportsRetirementFirewallPolicy(
        { ...selected, firewallAccessEnabled: false },
        revision,
      ),
    ).toBe(false);
    expect(
      supportsRetirementFirewallPolicy(
        { ...selected, firewallPlansEnabled: false },
        revision,
      ),
    ).toBe(false);
    expect(
      supportsRetirementFirewallPolicy(
        { ...selected, supportsRetirement: () => false },
        revision,
      ),
    ).toBe(false);
  },
);
