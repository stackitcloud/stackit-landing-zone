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
