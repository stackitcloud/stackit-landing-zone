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

it("accepts only the native contract marker for the bound Application instance", () => {
  const instance = "11111111-2222-4333-8444-555555555555";
  const foreign = "22222222-2222-4333-8444-555555555555";
  const typed = { value: instance, type: "string" };
  const attributes = {
    id: foreign,
    input: typed,
    output: typed,
    triggers_replace: null,
  };
  const marker = {
    mode: "managed",
    type: "terraform_data",
    name: "contract",
    provider: 'provider["terraform.io/builtin/terraform"]',
    instances: [{ schema_version: 0, attributes, sensitive_attributes: [] }],
  };
  const check = (resource: unknown, id?: string) =>
    verifyFederatedState(
      { version: 4, outputs: {}, resources: [resource] },
      id,
    );
  expect(() => check(marker, instance)).not.toThrow();
  for (const id of [undefined, foreign])
    expect(() => check(marker, id)).toThrow();
  for (const changed of [
    { module: "module.other" },
    { name: "other" },
    {
      instances: [
        {
          ...marker.instances[0],
          attributes: { ...attributes, output: { ...typed, value: "private" } },
        },
      ],
    },
  ])
    expect(() => check({ ...marker, ...changed }, instance)).toThrow();
  const change = {
    actions: ["create"],
    before: null,
    after: { input: instance, triggers_replace: null },
    after_unknown: { id: true, output: true },
    before_sensitive: false,
    after_sensitive: {},
  };
  const plan = (patch: object, id?: string) =>
    verifyFederatedPlan(
      {
        resource_changes: [
          {
            address: "terraform_data.contract",
            mode: "managed",
            name: "contract",
            type: "terraform_data",
            provider_name: "terraform.io/builtin/terraform",
            change: { ...change, ...patch },
          },
        ],
      },
      id,
    );
  expect(() => plan({}, instance)).not.toThrow();
  for (const id of [undefined, foreign]) expect(() => plan({}, id)).toThrow();
  expect(() =>
    plan({ before: { input: foreign, triggers_replace: null } }, instance),
  ).toThrow();
  expect(() => plan({ after_sensitive: { input: true } }, instance)).toThrow();
});

it("limits federated SKE and private hosts to their reviewed platform modules", async () => {
  const provider = "registry.opentofu.org/stackitcloud/stackit";
  const runner = 'module.private_runner_eu01["orders"]';
  const cluster = 'module.platform_kubernetes["private"]';
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(
    new URL("../../../src/modules/private-runner/main.tf", import.meta.url),
    "utf8",
  );
  const user_data = source
    .split("<<-CLOUD\n")[1]
    ?.split("  CLOUD")[0]
    ?.replace(/^    /gm, "");
  expect(user_data).toContain("#cloud-config");
  for (const [module, type, name, attributes, allowed] of [
    [runner, "stackit_server", "runner", { user_data }, true],
    [runner, "stackit_server", "runner", { user_data: "custom" }, false],
    [
      runner,
      "stackit_key_pair",
      "management",
      { public_key: "ssh-ed25519 AAAA" },
      true,
    ],
    [
      runner,
      "stackit_key_pair",
      "management",
      { private_key: "forbidden" },
      false,
    ],
    [cluster, "stackit_ske_cluster", "this", { name: "demo" }, true],
    [cluster, "stackit_ske_kubeconfig", "this", {}, false],
    [cluster, "stackit_server", "runner", { user_data }, false],
    [runner, "stackit_ske_cluster", "this", {}, false],
  ] as const) {
    const target = { mode: "managed", type, name };
    const change = {
      before: null,
      after: attributes,
      before_sensitive: false,
      after_sensitive: false,
    };
    const plan = {
      resource_changes: [
        { ...target, module_address: module, provider_name: provider, change },
      ],
    };
    const state = {
      version: 4,
      outputs: {},
      resources: [
        {
          ...target,
          module,
          provider: 'provider["' + provider + '"].eu01',
          instances: [{ attributes, sensitive_attributes: [] }],
        },
      ],
    };
    if (allowed) {
      verifyFederatedPlan(plan);
      verifyFederatedState(state);
      expect(() =>
        verifyFederatedPlan(plan, "00000000-0000-4000-8000-000000000001"),
      ).toThrow();
      expect(() =>
        verifyFederatedPlan({
          ...plan,
          resource_changes: [
            {
              ...plan.resource_changes[0],
              change: { ...change, after_sensitive: { secret: true } },
            },
          ],
        }),
      ).toThrow();
    } else {
      expect(() => verifyFederatedPlan(plan)).toThrow();
      expect(() => verifyFederatedState(state)).toThrow();
    }
  }
});
