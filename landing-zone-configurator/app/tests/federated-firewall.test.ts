import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

it.each(["10.98.32.6", "10.98.32.6/27"])(
  "admits only public HA VIP triggers with %s and rejects invalid addresses",
  (address) => {
    const resource = {
      module: "module.connectivity[0]",
      mode: "managed",
      name: "firewall_ha_primary",
      type: "terraform_data",
      provider: builtin,
      instances: [
        {
          attributes: {
            id,
            input: null,
            output: null,
            triggers_replace: {
              value: [id, address, 43],
              type: ["tuple", ["string", "string", "number"]],
            },
          },
          sensitive_attributes: [],
        },
      ],
    };
    expect(() => verifyFederatedState(state(resource))).not.toThrow();
    for (const unsafe of [
      "fixture-secret",
      "999.0.0.1",
      "10.98.32.6/99",
      "10.98.32.6 secret",
      "fe80::1%eth0",
    ]) {
      const bad = structuredClone(resource);
      const instance = bad.instances[0];
      if (!instance) throw new Error("Missing HA fixture instance");
      instance.attributes.triggers_replace.value[1] = unsafe;
      expect(() => verifyFederatedState(state(bad))).toThrow(
        "Unsupported federated state",
      );
    }
  },
);
it.skipIf(!process.env.LZC_TEST_TOFU_BIN)(
  "accepts the real OpenTofu HA tuple with an unknown server UUID and the native unprefixed VIP",
  () => {
    const directory = mkdtempSync(join(tmpdir(), "lzc-native-ha-plan-"));
    const source = readFileSync(
      new URL(
        "../../../src/modules/connectivity/5-firewall.tf",
        import.meta.url,
      ),
      "utf8",
    );
    // Native writes the bare local VIP into triggers; only the script environment
    // appends the prefix. This fixture exercises OpenTofu's actual unknown masks.
    expect(source).toMatch(
      /triggers_replace = \[\s*stackit_server\.firewall\[each.key\]\.server_id,\s*local\.firewall_lan_vips\[each.key\],\s*each.value.ha.vhid/,
    );
    expect(source).toContain("cidrhost(firewall.lan_network_range, 6)");
    const binary = process.env.LZC_TEST_TOFU_BIN;
    if (!binary)
      throw new Error("Native OpenTofu fixture requires the pinned binary");
    try {
      writeFileSync(
        join(directory, "main.tf"),
        'resource "terraform_data" "server" {}\nresource "terraform_data" "firewall_ha_primary" { triggers_replace = [terraform_data.server.id, cidrhost("10.98.32.0/27", 6), 43] }\n',
      );
      const options = {
        encoding: "utf8" as const,
        env: {
          PATH: process.env.PATH,
          CHECKPOINT_DISABLE: "1",
          TF_ENCRYPTION: "{}",
          TF_INPUT: "0",
        },
      };
      execFileSync(
        binary,
        [
          `-chdir=${directory}`,
          "init",
          "-backend=false",
          "-input=false",
          "-no-color",
        ],
        options,
      );
      execFileSync(
        binary,
        [
          `-chdir=${directory}`,
          "plan",
          "-input=false",
          "-no-color",
          "-out=ha.plan",
        ],
        options,
      );
      const plan = JSON.parse(
        execFileSync(
          binary,
          [`-chdir=${directory}`, "show", "-json", "ha.plan"],
          options,
        ),
      );
      const ha = plan.resource_changes.find(
        (r: { name: string }) => r.name === "firewall_ha_primary",
      );
      expect(ha.change.after.triggers_replace).toEqual([
        null,
        "10.98.32.6",
        43,
      ]);
      expect(ha.change.after_unknown.triggers_replace).toEqual([
        true,
        false,
        false,
      ]);
      ha.address =
        'module.connectivity[0].terraform_data.firewall_ha_primary["default"]';
      ha.module_address = "module.connectivity[0]";
      expect(() =>
        verifyFederatedPlan({ resource_changes: [ha] }),
      ).not.toThrow();
      execFileSync(
        binary,
        [
          `-chdir=${directory}`,
          "apply",
          "-input=false",
          "-no-color",
          "ha.plan",
        ],
        options,
      );
      const applied = JSON.parse(
        readFileSync(join(directory, "terraform.tfstate"), "utf8"),
      );
      const nativeState = applied.resources.find(
        (r: { name: string }) => r.name === "firewall_ha_primary",
      );
      if (!nativeState) throw new Error("Missing native HA state");
      nativeState.module = "module.connectivity[0]";
      expect(() => verifyFederatedState(state(nativeState))).not.toThrow();
      execFileSync(
        binary,
        [
          `-chdir=${directory}`,
          "destroy",
          "-auto-approve",
          "-input=false",
          "-no-color",
        ],
        options,
      );
      const bad = structuredClone(ha);
      bad.change.after.triggers_replace[1] = "fixture-secret";
      expect(() => verifyFederatedPlan({ resource_changes: [bad] })).toThrow(
        "Unsupported federated plan",
      );
      const sensitive = structuredClone(ha);
      sensitive.change.after_sensitive.triggers_replace[1] = true;
      expect(() =>
        verifyFederatedPlan({ resource_changes: [sensitive] }),
      ).toThrow("Unsupported federated plan");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
