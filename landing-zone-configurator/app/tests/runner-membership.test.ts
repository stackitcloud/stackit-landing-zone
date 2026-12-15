import {
  platformUpgradeAcceleratorCommit as revision,
  summarizePlan,
} from "@lzc/contracts";
import { expect, it } from "vitest";
import { approvableSummary } from "../apps/api/src/plans/execution.js";
import { deferredRunnerMembership } from "../apps/worker/src/runner-membership.js";

const moduleName = "module.private_runner_eu01";
const root = moduleName + '["orders"]';
const project = "stackit_resourcemanager_project.automation";
const group = "stackit_security_group.runner";
const check = (address: object, instance: object) => ({
  address,
  instances: [{ address: instance, status: "unknown" }],
  status: "unknown",
});
const change = (
  address: string,
  action = "create",
  after_unknown: unknown = {},
) => ({ address, change: { actions: [action], after_unknown } });
function native() {
  return {
    format_version: "1.2",
    errored: false,
    terraform_version: "1.12.6",
    configuration: {},
    planned_values: {},
    complete: true,
    variables: {
      private_runner_pools: { value: { orders: { region: "eu01" } } },
    },
    checks: [
      check(
        {
          kind: "resource",
          mode: "managed",
          type: "stackit_resourcemanager_project",
          name: "automation",
          to_display: project,
        },
        { instance_key: "orders", to_display: project + '["orders"]' },
      ),
      check(
        {
          kind: "resource",
          mode: "managed",
          module: moduleName,
          type: "stackit_security_group",
          name: "runner",
          to_display: moduleName + "." + group,
        },
        { module: root, to_display: root + "." + group },
      ),
      check(
        {
          kind: "var",
          module: moduleName,
          name: "network_area_id",
          to_display: moduleName + ".var.network_area_id",
        },
        { module: root, to_display: root + ".var.network_area_id" },
      ),
    ],
    resource_changes: [
      change(project + '["orders"]', "create", {
        labels: { networkArea: true },
      }),
      change('module.connectivity[0].stackit_network_area.this["default"]'),
      change(root + ".data." + project, "read"),
      change(root + "." + group),
    ].map((r) => ({
      ...r,
      mode: r.change.actions[0] === "read" ? "data" : "managed",
    })),
  };
}
it("keeps all unknowns visible and requires a pinned federated bootstrap", () => {
  const p = native();
  expect(deferredRunnerMembership(p, revision)).toBe(true);
  const summary = summarizePlan(p, 2);
  const manifest = {
    accelerator: { commit: revision },
    credential: { id: "test", keyId: "wif:test" },
  } as Parameters<typeof approvableSummary>[1];
  expect(summary.checks.unknown).toBe(3);
  expect(approvableSummary(summary, manifest)).toBe(false);
  summary.deferredRunnerMembership = true;
  expect(approvableSummary(summary, manifest)).toBe(true);
  expect(approvableSummary(summary)).toBe(false);
  for (const key of ["fail", "error", "unknown"])
    expect(
      approvableSummary(
        { ...summary, checks: { ...summary.checks, [key]: 1 } },
        manifest,
      ),
    ).toBe(false);
  expect(
    approvableSummary({ ...summary, completeness: "incomplete" }, manifest),
  ).toBe(false);
  expect(approvableSummary({ ...summary, destructive: true }, manifest)).toBe(
    false,
  );
});
it("blocks unexpected checks, instances, sources and non-bootstrap plans", () => {
  expect(deferredRunnerMembership(native(), "a".repeat(40))).toBe(false);
  const p = native();
  p.checks.push(p.checks[0]!);
  expect(deferredRunnerMembership(p, revision)).toBe(false);
  p.checks.pop();
  p.checks[0]!.instances[0]!.address = { instance_key: "other" };
  expect(deferredRunnerMembership(p, revision)).toBe(false);
  for (const item of native().resource_changes) {
    const q = native();
    q.resource_changes = q.resource_changes.filter(
      (r) => r.address !== item.address,
    );
    expect(deferredRunnerMembership(q, revision)).toBe(false);
  }
  const q = native();
  q.resource_changes[0]!.change.actions = ["delete"];
  expect(deferredRunnerMembership(q, revision)).toBe(false);
});
