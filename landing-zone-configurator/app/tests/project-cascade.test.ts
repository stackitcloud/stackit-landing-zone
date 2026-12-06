import { randomUUID } from "node:crypto";
import {
  retirementInventory,
  StackitRetirementCloud,
  verifyRetirementPlan,
} from "@lzc/contracts/recovery";
import { expect, it, vi } from "vitest";

const project = randomUUID(),
  other = randomUUID();
const projectResource = {
  module: "module.application",
  type: "stackit_resourcemanager_project",
  name: "this",
  attributes: { project_id: project },
};
const network = {
  module: "module.application",
  type: "stackit_network",
  name: "this",
  attributes: { project_id: project, id: randomUUID() },
};
const external = {
  type: "stackit_telemetryrouter_access_token",
  name: "audit",
  attributes: { project_id: other, id: randomUUID() },
};
function fixture(owner = project) {
  const resources = [
    projectResource,
    { ...network, attributes: { ...network.attributes, project_id: owner } },
    external,
  ];
  const inventory = retirementInventory({
    version: 4,
    lineage: randomUUID(),
    serial: 1,
    resources: resources.map((r) => ({
      ...r,
      mode: "managed",
      provider: 'provider["registry.opentofu.org/stackitcloud/stackit"]',
      instances: [{ attributes: r.attributes }],
    })),
  });
  const raw = {
    format_version: "1.2",
    resource_changes: resources.map((r) => ({
      address: ["module" in r ? r.module : null, r.type, r.name]
        .filter(Boolean)
        .join("."),
      type: r.type,
      mode: "managed",
      change: {
        actions: [r.type === "stackit_network" ? "forget" : "delete"],
        before: r.attributes,
      },
    })),
  };
  return { raw, inventory };
}
it("delegates a bound project's network and requires native deletion of the external audit token and project", () => {
  const { inventory, raw } = fixture();
  const check = () =>
    verifyRetirementPlan(
      raw,
      inventory,
      inventory,
      "remove_application",
      project,
    );
  expect([...check().cascaded]).toEqual([
    "module.application.stackit_network.this",
  ]);
  expect(() =>
    verifyRetirementPlan(raw, inventory, inventory, "remove_application"),
  ).toThrow();
  for (const r of raw.resource_changes.filter(
    (r) => r.type !== "stackit_network",
  )) {
    r.change.actions = ["forget"];
    expect(check).toThrow();
    r.change.actions = ["delete"];
  }
  raw.resource_changes[1]!.change.actions = ["delete"];
  expect(check).toThrow();
});
it("keeps the approved project identity when only an external token remains after partial deletion", () => {
  const { inventory, raw } = fixture();
  const current = {
    ...inventory,
    serial: inventory.serial + 1,
    resources: inventory.resources.filter((r) => r.type === external.type),
  };
  raw.resource_changes = raw.resource_changes.filter(
    (r) => r.type === external.type,
  );
  expect(
    verifyRetirementPlan(raw, current, inventory, "remove_application", project)
      .deletes,
  ).toEqual(current.resources);
  expect(() =>
    verifyRetirementPlan(raw, current, inventory, "remove_application", other),
  ).toThrow();
});
it("rejects a project boundary mismatch", () => {
  const { inventory, raw } = fixture(other);
  expect(() =>
    verifyRetirementPlan(
      raw,
      inventory,
      inventory,
      "remove_application",
      project,
    ),
  ).toThrow();
});
it.each([200, 404, 403, 409, 503])(
  "checks compliance protection strictly read-only (%i)",
  async (status) => {
    const request = vi.fn(
      async () => new Response(JSON.stringify({ project }), { status }),
    );
    const result = new StackitRetirementCloud(request).projectComplianceLock(
      project,
      "eu01",
      {
        profileId: randomUUID(),
        serviceAccount: "test@example.com",
        exchange: async () => "test-token",
      },
    );
    if (status === 404 || status === 200)
      expect(await result).toBe(status === 200);
    else await expect(result).rejects.toThrow();
    expect(request).toHaveBeenCalledWith(
      `https://object-storage.api.eu01.stackit.cloud/v1/project/${project}/compliance-lock`,
      expect.objectContaining({ method: "GET", redirect: "error" }),
    );
  },
);
