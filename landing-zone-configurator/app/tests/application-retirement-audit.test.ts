import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { applicationAuditTokenBinding } from "../apps/api/src/retirements/application-audit.js";

function fixture() {
  const instance = randomUUID(),
    workspace = randomUUID(),
    project = randomUUID();
  const router = { project_id: randomUUID(), instance_id: randomUUID() };
  const target = { region: "eu01", audit_router: router };
  const inputs = {
    variables: {
      application: { instance_id: instance, target_key: "public" },
      platform_contract: { tenant_id: workspace, targets: { public: target } },
    },
  };
  const common = {
    display_name: instance.replaceAll("-", ""),
    region: target.region,
    access_token: "fixture",
  };
  const tokenId = randomUUID();
  const token = {
    ...common,
    ...router,
    access_token_id: tokenId,
    id: [router.project_id, target.region, router.instance_id, tokenId].join(
      ",",
    ),
  };
  const link = {
    ...common,
    resource_id: project,
    resource_type: "project",
    telemetry_router_id: router.instance_id,
    id: ["project", project, target.region].join(","),
  };
  const resource = (type: string, attributes: Record<string, unknown>) => ({
    type,
    mode: "managed",
    name: "audit",
    instances: [{ index_key: 0, attributes }],
  });
  const state = {
    resources: [
      resource("stackit_telemetryrouter_access_token", token),
      resource("stackit_telemetrylink", link),
    ],
  };
  return {
    state,
    token,
    link,
    router,
    inputs,
    check: () =>
      !!applicationAuditTokenBinding(
        state,
        inputs,
        workspace,
        instance,
        project,
      ),
  };
}

it("recognizes the paired ingestion token for the applied order on the selected central router", () =>
  expect(fixture().check()).toBe(true));
it.each([
  "project_id",
  "id",
  "access_token_id",
  "instance_id",
  "display_name",
  "region",
  "access_token",
] as const)("rejects a token with substituted %s", (key) => {
  const f = fixture();
  f.token[key] = randomUUID();
  expect(f.check()).toBe(false);
});
it.each([
  "resource_type",
  "resource_id",
  "id",
  "telemetry_router_id",
  "region",
  "display_name",
  "access_token",
] as const)("rejects a link with substituted %s", (key) => {
  const f = fixture();
  f.link[key] = randomUUID();
  expect(f.check()).toBe(false);
});
it("requires a unique pair and the applied workspace, instance and target", () => {
  const f = fixture();
  f.state.resources.push(...f.state.resources);
  expect(f.check()).toBe(false);
  const a = fixture();
  a.inputs.variables.application.target_key = "other";
  expect(a.check()).toBe(false);
  const b = fixture();
  b.inputs.variables.platform_contract.tenant_id = randomUUID();
  expect(b.check()).toBe(false);
  const c = fixture();
  c.inputs.variables.application.instance_id = randomUUID();
  expect(c.check()).toBe(false);
});
