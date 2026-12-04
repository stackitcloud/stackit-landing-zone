import { verifyFederatedPlan, verifyFederatedState } from "@lzc/contracts";
import { expect, it } from "vitest";

const project = { mode: "managed", type: "stackit_resourcemanager_project" };

it("accepts a project with unmarked attributes in the plan and state", () => {
  expect(() =>
    verifyFederatedPlan({
      resource_changes: [
        {
          ...project,
          change: { after_sensitive: { labels: {} }, before_sensitive: false },
        },
      ],
    }),
  ).not.toThrow();
  expect(() =>
    verifyFederatedState({
      version: 4,
      resources: [{ ...project, instances: [{ sensitive_attributes: [] }] }],
      outputs: { project_id: { value: "project" } },
    }),
  ).not.toThrow();
});

it.each([
  "stackit_service_account_key",
  "stackit_objectstorage_credential",
  "stackit_secretsmanager_user",
  "stackit_ske_kubeconfig",
  "unknown_type",
])("rejects %s even without provider sensitivity annotations", (type) => {
  expect(() =>
    verifyFederatedPlan({
      resource_changes: [{ ...project, type, change: {} }],
    }),
  ).toThrow();
  expect(() =>
    verifyFederatedState({
      version: 4,
      resources: [{ ...project, type, instances: [] }],
      outputs: {},
    }),
  ).toThrow();
});

it("rejects sensitive paths and outputs including those removed by a plan", () => {
  expect(() =>
    verifyFederatedPlan({
      resource_changes: [
        { ...project, change: { before_sensitive: { nested: [true] } } },
      ],
    }),
  ).toThrow();
  expect(() =>
    verifyFederatedPlan({
      resource_changes: [],
      output_changes: { old: { before_sensitive: true } },
    }),
  ).toThrow();
  expect(() =>
    verifyFederatedState({
      version: 4,
      resources: [{ ...project, instances: [{ sensitive_attributes: [{}] }] }],
      outputs: {},
    }),
  ).toThrow();
  expect(() =>
    verifyFederatedState({
      version: 4,
      resources: [],
      outputs: { token: { sensitive: true } },
    }),
  ).toThrow();
});

it.each(["stackit_public_ip_ranges", "stackit_network_area_region"])(
  "accepts the native empty %s lookup and rejects populated or extended records",
  (type) => {
    const lookup = {
      module: "module.management",
      mode: "data",
      type,
      name: "audit",
      provider: 'provider["registry.opentofu.org/stackitcloud/stackit"]',
      instances: [],
    };
    const check = (row: typeof lookup | object) =>
      verifyFederatedState({ version: 4, outputs: {}, resources: [row] });
    expect(() => check(lookup)).not.toThrow();
    for (const change of [
      { instances: [{ attributes: {} }] },
      { type: "stackit_service_account_key" },
      { provider: "unreviewed" },
      { extra: "unexpected" },
    ])
      expect(() => check({ ...lookup, ...change })).toThrow();
  },
);
