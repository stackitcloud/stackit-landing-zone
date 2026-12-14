import {
  assessCommonConfiguration,
  createEditorConfiguration,
  editCommonInput,
  exportCommonTfvars,
  initialPlanIssues,
} from "@lzc/domain";
import { expect, it } from "vitest";
import { assistantPublicValues } from "../apps/api/src/assistant/service.js";
import { platformProjectComponents } from "../apps/web/src/components/platform-components.js";

const id = "11111111-2222-4333-8444-555555555555";
const pool = {
  pool_size: 2,
  management_ip: "10.10.1.2",
  image_id: id,
  ssh_public_key:
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIG9mZmxpbmUtZml4dHVyZQ==",
  sna_network_area_id: id,
};
function native(draft = platform()) {
  delete draft.projectTemplates;
  return draft;
}
function platform() {
  return editCommonInput(
    createEditorConfiguration("hub-and-spoke", id),
    "platform_kubernetes",
    {
      central: {
        region: "eu01",
        network: { sna_enabled: true, sna_network_area_id: id },
        cluster: { name: "private" },
      },
    },
  );
}
it("keeps the cluster independent of its private Kubernetes consumers", () => {
  const draft = platform();
  expect(assessCommonConfiguration(draft).privateExecution[0]?.status).toBe(
    "cluster-only",
  );
  expect(
    initialPlanIssues(draft).filter((i) => i.field === "platform_kubernetes"),
  ).toEqual([]);
  const template = draft.projectTemplates?.[0];
  if (!template) throw Error("missing template");
  template.namespaceServices = {};
  const report = assessCommonConfiguration(draft);
  expect(report.findings).toContainEqual(
    expect.objectContaining({
      path: "projectTemplates." + template.key + ".namespaceServices",
      code: "private-kubernetes-unreachable",
      severity: "error",
    }),
  );
  expect(
    assistantPublicValues(draft)["assistant.private_execution"],
  ).toMatchObject({ requirements: report.privateExecution });
});
it.each([
  { region: "eu02" },
  { sna_network_area_id: "22222222-2222-4333-8444-555555555555" },
  { pool_size: 0 },
])("does not accept unrelated or invalid pools %j", (override) => {
  const base = editCommonInput(
    editCommonInput(native(), "private_runner_pools", {
      ops: { ...pool, ...override },
    }),
    "landing_zone_namespace_services",
    { training: {} },
  );
  expect(assessCommonConfiguration(base).privateExecution[0]?.status).toBe(
    "missing-pool",
  );
});
it("previews real hosts and exports the pool without promising API access", () => {
  const draft = editCommonInput(platform(), "private_runner_pools", {
    ops: pool,
  });
  expect(exportCommonTfvars(draft)).toContain("private_runner_pools");
  expect(
    platformProjectComponents({
      company_code: "abc",
      private_runner_pools: { ops: pool },
    })
      ["runner-ops"]?.map((c) => c.name)
      .slice(0, 2),
  ).toEqual(["abc-runner-ops", "abc-runner-ops-02"]);
  const service = editCommonInput(
    native(draft),
    "landing_zone_namespace_services",
    {
      training: {},
    },
  );
  expect(assessCommonConfiguration(service).privateExecution[0]).toMatchObject({
    matchingPools: ["ops"],
    status: "verification-required",
  });
  expect(
    initialPlanIssues(service).some(
      (i) => i.field === "landing_zone_namespace_services",
    ),
  ).toBe(true);
});
