import { z } from "zod";

// Only the reviewed connectivity resources and HA trigger data are admitted.
// Credential resources, random passwords and arbitrary terraform_data stay out.
const kinds = z.enum([
  "stackit_image",
  "stackit_volume",
  "stackit_server",
  "stackit_network",
  "stackit_network_interface",
  "stackit_public_ip",
  "stackit_security_group",
  "stackit_security_group_rule",
]);
const connectivity = /^module\.connectivity(?:\[\d+\])?$/;
const uuid = z.string().regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
// Native HA triggers store the VIP address; scripts add the interface prefix.
// Retain the reviewed address/prefix form for compatible historical receipts.
const vip = z.union([z.ipv4(), z.cidrv4()]);
const triggers = z.tuple([uuid, vip, z.number().int().min(1).max(255)]);
const haName = z.enum(["firewall_ha_backup", "firewall_ha_primary"]);
const publicServer = (value: {
  type: string;
  instances?: { attributes?: Record<string, unknown> }[];
}) =>
  value.type !== "stackit_server" ||
  (value.instances ?? []).every(
    (instance) => instance.attributes?.user_data == null,
  );
export const federatedFirewallState = z.union([
  z
    .object({
      module: z.string().regex(connectivity),
      mode: z.literal("managed"),
      type: kinds,
      provider: z.literal(
        'provider["registry.opentofu.org/stackitcloud/stackit"]',
      ),
      instances: z.array(
        z.object({
          attributes: z.record(z.string(), z.unknown()),
          sensitive_attributes: z.array(z.unknown()).max(0).optional(),
        }),
      ),
    })
    .refine(publicServer),
  z.object({
    module: z.string().regex(connectivity),
    mode: z.literal("managed"),
    type: z.literal("terraform_data"),
    provider: z.literal('provider["terraform.io/builtin/terraform"]'),
    name: haName,
    instances: z.array(
      z.object({
        attributes: z.strictObject({
          id: uuid,
          input: z.null(),
          output: z.null(),
          triggers_replace: z.strictObject({
            value: triggers,
            type: z.tuple([
              z.literal("tuple"),
              z.tuple([
                z.literal("string"),
                z.literal("string"),
                z.literal("number"),
              ]),
            ]),
          }),
        }),
        sensitive_attributes: z.array(z.unknown()).max(0).optional(),
      }),
    ),
  }),
]);
const publicHaValues = z.strictObject({
  id: uuid.nullable().optional(),
  input: z.null(),
  output: z.null(),
  triggers_replace: z
    .tuple([uuid.nullable(), vip, z.number().int().min(1).max(255)])
    .nullable(),
});
export const federatedFirewallPlan = z.union([
  z
    .object({
      address: z.string().regex(/^module\.connectivity(?:\[\d+\])?\./),
      mode: z.literal("managed"),
      type: kinds,
      provider_name: z.literal("registry.opentofu.org/stackitcloud/stackit"),
      change: z.object({
        before: z.record(z.string(), z.unknown()).nullable(),
        after: z.record(z.string(), z.unknown()).nullable(),
      }),
    })
    .refine(
      (value) =>
        value.type !== "stackit_server" ||
        (value.change.before?.user_data == null &&
          value.change.after?.user_data == null),
    ),
  z.object({
    module_address: z.string().regex(connectivity),
    mode: z.literal("managed"),
    type: z.literal("terraform_data"),
    provider_name: z.literal("terraform.io/builtin/terraform"),
    name: haName,
    change: z.object({
      before: publicHaValues.nullable(),
      after: publicHaValues.nullable(),
    }),
  }),
]);

const policyModule = /^module\.firewall_config\[0\]$/;
const policyFields: Record<string, readonly string[]> = {
  opnsense_firewall_category: ["auto", "color", "id", "name"],
  opnsense_firewall_alias: [
    "categories",
    "content",
    "description",
    "enabled",
    "id",
    "interface",
    "ip_protocol",
    "name",
    "path_expression",
    "stats",
    "type",
    "update_freq",
  ],
  opnsense_firewall_filter: [
    "categories",
    "description",
    "enabled",
    "filter",
    "id",
    "interface",
    "internal_tagging",
    "no_xmlrpc_sync",
    "priority",
    "sequence",
    "source_routing",
    "stateful_firewall",
    "traffic_shaping",
  ],
  opnsense_firewall_nat: [
    "description",
    "destination",
    "disable_nat",
    "enabled",
    "id",
    "interface",
    "ip_protocol",
    "log",
    "protocol",
    "sequence",
    "source",
    "target",
  ],
  opnsense_firewall_nat_port_forward: [
    "description",
    "destination",
    "enabled",
    "id",
    "interface",
    "ip_protocol",
    "log",
    "nat_reflection",
    "protocol",
    "sequence",
    "source",
    "target",
  ],
  opnsense_route: ["description", "enabled", "gateway", "id", "network"],
};
function publicPolicy(type: string, value: Record<string, unknown> | null) {
  return (
    value == null ||
    Object.keys(value).every((key) => policyFields[type]?.includes(key))
  );
}
const policyKind = z
  .string()
  .refine((type) => Object.hasOwn(policyFields, type));
const policyValues = z.record(z.string(), z.unknown());
export const federatedFirewallPolicyState = z.union([
  z
    .object({
      module: z.string().regex(policyModule),
      mode: z.literal("managed"),
      type: policyKind,
      provider: z.literal(
        'provider["registry.opentofu.org/browningluke/opnsense"]',
      ),
      instances: z.array(
        z.object({
          attributes: policyValues,
          sensitive_attributes: z.array(z.unknown()).max(0).optional(),
        }),
      ),
    })
    .refine((resource) =>
      resource.instances.every((instance) =>
        publicPolicy(resource.type, instance.attributes),
      ),
    ),
  z.object({
    module: z.string().regex(policyModule),
    mode: z.literal("managed"),
    type: z.literal("terraform_data"),
    name: z.literal("ha_sync"),
    provider: z.literal('provider["terraform.io/builtin/terraform"]'),
    instances: z.array(
      z.object({
        attributes: z.strictObject({
          id: uuid,
          input: z.null(),
          output: z.null(),
          triggers_replace: z.strictObject({
            value: z.tuple([z.string().regex(/^[a-f0-9]{64}$/)]),
            type: z.tuple([z.literal("tuple"), z.tuple([z.literal("string")])]),
          }),
        }),
        sensitive_attributes: z.array(z.unknown()).max(0).optional(),
      }),
    ),
  }),
]);
export const federatedFirewallPolicyPlan = z.union([
  z
    .object({
      module_address: z.string().regex(policyModule),
      mode: z.literal("managed"),
      type: policyKind,
      provider_name: z.literal("registry.opentofu.org/browningluke/opnsense"),
      change: z.object({
        before: policyValues.nullable(),
        after: policyValues.nullable(),
      }),
    })
    .refine(
      (resource) =>
        publicPolicy(resource.type, resource.change.before) &&
        publicPolicy(resource.type, resource.change.after),
    ),
  z.object({
    module_address: z.string().regex(policyModule),
    mode: z.literal("managed"),
    type: z.literal("terraform_data"),
    name: z.literal("ha_sync"),
    provider_name: z.literal("terraform.io/builtin/terraform"),
    change: z.object({
      before: z
        .strictObject({
          id: uuid.nullable().optional(),
          input: z.null(),
          output: z.null(),
          triggers_replace: z.tuple([z.string().regex(/^[a-f0-9]{64}$/)]),
        })
        .nullable(),
      after: z
        .strictObject({
          id: uuid.nullable().optional(),
          input: z.null(),
          output: z.null(),
          triggers_replace: z.tuple([z.string().regex(/^[a-f0-9]{64}$/)]),
        })
        .nullable(),
    }),
  }),
]);
