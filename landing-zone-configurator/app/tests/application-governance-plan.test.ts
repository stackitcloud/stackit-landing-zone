import { expect, it } from "vitest";
import { applicationPlanOnlyReduces } from "../apps/api/src/applications/governance-plan.js";

it("allows service removal with the accompanying built-in configuration update", () => {
  const contract = {
    address: "terraform_data.contract",
    mode: "managed",
    type: "terraform_data",
    provider_name: "terraform.io/builtin/terraform",
    change: { actions: ["update"] },
  };
  const service = {
    address: "module.application.stackit_git.this[0]",
    mode: "managed",
    type: "stackit_git",
    provider_name: "registry.opentofu.org/stackitcloud/stackit",
    change: { actions: ["delete"] },
  };
  expect(
    applicationPlanOnlyReduces({ resource_changes: [contract, service] }),
  ).toBe(true);
  for (const actions of [
    ["create"],
    ["update"],
    ["delete", "create"],
    ["create", "delete"],
    ["unknown"],
  ])
    expect(
      applicationPlanOnlyReduces({
        resource_changes: [contract, { ...service, change: { actions } }],
      }),
    ).toBe(false);
  for (const forged of [
    { ...contract, address: "module.unreviewed.terraform_data.contract" },
    { ...contract, provider_name: "registry.opentofu.org/arbitrary/provider" },
  ])
    expect(applicationPlanOnlyReduces({ resource_changes: [forged] })).toBe(
      false,
    );
  expect(applicationPlanOnlyReduces({})).toBe(false);
});
