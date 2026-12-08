import { verifyFederatedPlan, verifyFederatedState } from "@lzc/contracts";
import { expect, it } from "vitest";

const provider = 'provider["registry.opentofu.org/stackitcloud/stackit"]';
const builtin = 'provider["terraform.io/builtin/terraform"]';
const id = "11111111-2222-4333-a444-555555555555";
const state = (resource: unknown) => ({
  version: 4,
  outputs: {},
  resources: [resource],
});
it("admits reviewed public appliance state but rejects credentials, user data and substituted providers", () => {
  const resource = {
    module: "module.connectivity[0]",
    mode: "managed",
    type: "stackit_server",
    provider,
    instances: [
      {
        attributes: { server_id: id, user_data: null },
        sensitive_attributes: [],
      },
    ],
  };
  expect(() => verifyFederatedState(state(resource))).not.toThrow();
  for (const changed of [
    { ...resource, provider: builtin },
    { ...resource, type: "random_password" },
    {
      ...resource,
      instances: [
        {
          attributes: { user_data: "fixture-secret" },
          sensitive_attributes: [],
        },
      ],
    },
    {
      ...resource,
      instances: [
        {
          attributes: { user_data: null },
          sensitive_attributes: [["credential"]],
        },
      ],
    },
  ])
    expect(() => verifyFederatedState(state(changed))).toThrow(
      "Unsupported federated state",
    );
  expect(() => verifyFederatedState(state(resource), id)).toThrow(
    "Unsupported federated state",
  );
});
it("restricts HA state to typed public triggers and never admits terraform_data secret payloads", () => {
  const attributes = {
    id,
    input: null,
    output: null,
    triggers_replace: {
      value: [id, "10.42.0.6/27", 42],
      type: ["tuple", ["string", "string", "number"]],
    },
  };
  const resource = {
    module: "module.connectivity[0]",
    mode: "managed",
    name: "firewall_ha_primary",
    type: "terraform_data",
    provider: builtin,
    instances: [{ attributes, sensitive_attributes: [] }],
  };
  expect(() => verifyFederatedState(state(resource))).not.toThrow();
  for (const changed of [
    { ...resource, name: "firewall_api_bootstrap" },
    {
      ...resource,
      instances: [
        {
          attributes: { ...attributes, input: { password: "fixture-secret" } },
          sensitive_attributes: [],
        },
      ],
    },
    {
      ...resource,
      instances: [
        {
          attributes: {
            ...attributes,
            triggers_replace: {
              ...attributes.triggers_replace,
              value: [id, "fixture-secret", 42],
            },
          },
          sensitive_attributes: [],
        },
      ],
    },
  ])
    expect(() => verifyFederatedState(state(changed))).toThrow(
      "Unsupported federated state",
    );
});
it("admits only the pinned public policy schemas and rejects API credentials and sensitive masks", () => {
  const resource = {
    module: "module.firewall_config[0]",
    mode: "managed",
    name: "this",
    type: "opnsense_firewall_alias",
    provider: 'provider["registry.opentofu.org/browningluke/opnsense"]',
    instances: [
      {
        attributes: { id, name: "acceptance", content: ["192.0.2.1"] },
        sensitive_attributes: [],
      },
    ],
  };
  expect(() => verifyFederatedState(state(resource))).not.toThrow();
  expect(() =>
    verifyFederatedState(
      state({
        ...resource,
        instances: [
          {
            attributes: { id, api_secret: "fixture-secret" },
            sensitive_attributes: [],
          },
        ],
      }),
    ),
  ).toThrow();
  const plan = {
    module_address: resource.module,
    address: resource.module + ".opnsense_firewall_alias.this",
    mode: "managed",
    type: resource.type,
    provider_name: "registry.opentofu.org/browningluke/opnsense",
    change: {
      before: null,
      after: { id, name: "acceptance", content: ["192.0.2.1"] },
      before_sensitive: false,
      after_sensitive: {},
    },
  };
  expect(() => verifyFederatedPlan({ resource_changes: [plan] })).not.toThrow();
  expect(() =>
    verifyFederatedPlan({
      resource_changes: [
        {
          ...plan,
          change: { ...plan.change, after: { api_key: "fixture-secret" } },
        },
      ],
    }),
  ).toThrow();
  expect(() =>
    verifyFederatedPlan({
      resource_changes: [
        {
          ...plan,
          change: { ...plan.change, after_sensitive: { password: true } },
        },
      ],
    }),
  ).toThrow();
});
