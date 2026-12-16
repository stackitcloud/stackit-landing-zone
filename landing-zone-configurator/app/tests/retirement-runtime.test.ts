import { platformUpgradeAcceleratorCommit } from "@lzc/contracts";
import {
  retirementAdapterCommit,
  retirementProviderLockSha256,
} from "@lzc/contracts/recovery";
import { expect, it, vi } from "vitest";
import type { PlanRunner } from "../apps/api/src/plans/cloud-foundry.js";
import {
  applicationWriterStopped,
  retirementPlanRunner,
  supportsHostedRetirementPrivateTargets,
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

const policyProvider =
  'provider["registry.opentofu.org/browningluke/opnsense"]';
const policyInventory = {
  schemaVersion: 1 as const,
  lineage: "00000000-0000-4000-8000-000000000001",
  serial: 1,
  resources: [
    {
      address: 'module.firewall_config[0].opnsense_firewall_alias.this["test"]',
      type: "opnsense_firewall_alias",
      provider: policyProvider,
      id: "test",
      selectors: {},
    },
    {
      address: "module.firewall_config[0].terraform_data.ha_sync[0]",
      type: "terraform_data",
      provider: 'provider["terraform.io/builtin/terraform"]',
      id: "sync",
      selectors: {},
    },
  ],
};
function policyState(names = ["wan-ip", "wan-ip_backup"]) {
  return {
    resources: [
      ...names.map((name, n) => ({
        mode: "managed",
        module: "module.connectivity[0]",
        type: "stackit_public_ip",
        name,
        instances: [{ attributes: { ip: `198.51.100.${n + 10}` } }],
      })),
      {
        mode: "managed",
        module: "module.firewall_config[0]",
        type: "opnsense_firewall_alias",
        name: "this",
        instances: [{ attributes: { id: "test" } }],
      },
    ],
  };
}
it.each([
  "03a34bc939646f4f423df1edadd116ec862918fb",
  platformUpgradeAcceleratorCommit,
])(
  "admits preparation for qualified public HA policy source %s",
  (revision) => {
    expect(
      supportsHostedRetirementPrivateTargets(
        runner(),
        revision,
        policyInventory,
        policyState(),
      ),
    ).toBe(true);
    expect(
      supportsHostedRetirementPrivateTargets(
        runner(),
        revision,
        policyInventory,
        policyState(["wan-ip"]),
      ),
    ).toBe(true);
  },
);
it("refuses unavailable relay capabilities and unqualified sources before custody", () => {
  for (const selected of [
    { ...runner(), firewallAccessEnabled: false },
    { ...runner(), firewallPlansEnabled: false },
    { ...runner(), supportsRetirement: () => false },
  ])
    expect(
      supportsHostedRetirementPrivateTargets(
        selected,
        platformUpgradeAcceleratorCommit,
        policyInventory,
        policyState(),
      ),
    ).toBe(false);
  expect(
    supportsHostedRetirementPrivateTargets(
      runner(),
      "0".repeat(40),
      policyInventory,
      policyState(),
    ),
  ).toBe(false);
});
it("refuses Application policy, missing/duplicate primaries, too many peers and absent native policy", () => {
  expect(
    supportsHostedRetirementPrivateTargets(
      runner(),
      platformUpgradeAcceleratorCommit,
      policyInventory,
      policyState(),
      true,
    ),
  ).toBe(false);
  for (const state of [
    policyState([]),
    policyState(["wan-ip_backup"]),
    policyState(["wan-ip", "wan-ip"]),
    policyState(["wan-ip", "wan-ip_backup", "wan-ip_backup"]),
    { resources: policyState().resources.slice(0, 2) },
  ])
    expect(
      supportsHostedRetirementPrivateTargets(
        runner(),
        platformUpgradeAcceleratorCommit,
        policyInventory,
        state,
      ),
    ).toBe(false);
  const duplicate = policyState();
  const attributes = duplicate.resources[1]?.instances[0]?.attributes;
  if (!attributes || !("ip" in attributes)) throw Error("Missing test peer");
  attributes.ip = "198.51.100.10";
  expect(
    supportsHostedRetirementPrivateTargets(
      runner(),
      platformUpgradeAcceleratorCommit,
      policyInventory,
      duplicate,
    ),
  ).toBe(false);
});
it.each([
  { address: 'module.other.opnsense_firewall_alias.this["test"]' },
  { provider: policyProvider + ".unreviewed" },
  {
    address: "module.platform_kubernetes.kubernetes_namespace.test",
    type: "kubernetes_namespace",
    provider: 'provider["registry.opentofu.org/hashicorp/kubernetes"]',
  },
  {
    address: "module.platform_kubernetes.helm_release.test",
    type: "helm_release",
    provider: 'provider["registry.opentofu.org/hashicorp/helm"]',
  },
])("keeps unrelated private control planes blocked %j", (change) => {
  const inventory = {
    ...policyInventory,
    resources: [{ ...policyInventory.resources[0]!, ...change }],
  };
  expect(
    supportsHostedRetirementPrivateTargets(
      runner(),
      platformUpgradeAcceleratorCommit,
      inventory,
      policyState(),
    ),
  ).toBe(false);
});
it("preserves existing Vault/Grafana cleanup and infrastructure-only preparation", () => {
  expect(
    supportsHostedRetirementPrivateTargets(
      runner(),
      "unknown",
      { ...policyInventory, resources: [] },
      { resources: [] },
    ),
  ).toBe(true);
  for (const [type, provider] of [
    ["vault_kv_secret_v2", "hashicorp/vault"],
    ["grafana_folder", "grafana/grafana"],
  ]) {
    const inventory = {
      ...policyInventory,
      resources: [
        {
          ...policyInventory.resources[0]!,
          address: "module.management." + type + ".this",
          type: type!,
          provider: `provider["registry.opentofu.org/${provider}"]`,
        },
      ],
    };
    expect(
      supportsHostedRetirementPrivateTargets(runner(), "unknown", inventory, {
        resources: [],
      }),
    ).toBe(true);
  }
});

it("checks earlier application writers against their original template without launching a retired package", async () => {
  const current = {
    ...runner(),
    supportsArtifact: (id: string) => id === "current",
    isStopped: vi.fn(async () => false),
  };
  const original = {
    ...runner(),
    executionRetired: true,
    supportsArtifact: (id: string) => id === "old",
    isStopped: vi.fn(async () => true),
  };
  const stopped = (pkg: string) =>
    applicationWriterStopped(current, [original], "job", "app", pkg);
  expect(await stopped("old")).toBe(true);
  expect(original.isStopped).toHaveBeenCalledWith(
    "job",
    "app",
    "old",
    "historical-writer",
  );
  original.isStopped.mockRejectedValueOnce(new Error("Missing CF evidence"));
  expect(await stopped("old")).toBe(false);
  expect(current.isStopped).not.toHaveBeenCalled();
  expect(await stopped("current")).toBe(false);
  expect(await stopped("unknown")).toBe(false);
  expect(current.isStopped).toHaveBeenCalledTimes(2);
  expect(original.start).not.toHaveBeenCalled();
});
