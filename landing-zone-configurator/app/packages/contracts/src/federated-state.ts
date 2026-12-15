import { z } from "zod";
import {
  applicationAuditPlan,
  applicationAuditState,
} from "./application-audit-receipt.js";
import {
  federatedFirewallPlan,
  federatedFirewallPolicyPlan,
  federatedFirewallPolicyState,
  federatedFirewallState,
} from "./federated-firewall.js";
import {
  federatedPlatformPlan,
  federatedPlatformState,
} from "./federated-platform.js";

// Reviewed resource schemas in the pinned STACKIT provider that do not return
// credentials. New services need a schema review before using persistent state.
const resourceTypes = new Set([
  "stackit_resourcemanager_folder",
  "stackit_resourcemanager_project",
  "stackit_authorization_project_role_assignment",
  "stackit_authorization_organization_role_assignment",
  "stackit_service_account",
  "stackit_secretsmanager_instance",
  "stackit_objectstorage_bucket",
  "stackit_objectstorage_credentials_group",
  "stackit_git",
  "stackit_dns_zone",
  "stackit_network_area",
  "stackit_network_area_region",
  "stackit_routing_table",
  "stackit_routing_table_route",
  "time_sleep",
]);
const resource = z.object({
  type: z.string().refine((value) => resourceTypes.has(value)),
  mode: z.literal("managed"),
});

// The Application module's scoped IAM roles and project network contain no
// credential attributes in the pinned STACKIT provider schema.
const applicationResource = z.union([
  resource,
  z.object({
    module: z.literal("module.application").optional(),
    mode: z.literal("managed"),
    type: z.enum([
      "stackit_authorization_project_custom_role",
      "stackit_network",
    ]),
  }),
]);

// OpenTofu retains these count-zero data sources in partial and complete v4 states.
const emptyLookup = z.strictObject({
  mode: z.literal("data"),
  type: z.enum(["stackit_network_area_region", "stackit_public_ip_ranges"]),
  name: z.string(),
  module: z.string(),
  provider: z.literal('provider["registry.opentofu.org/stackitcloud/stackit"]'),
  instances: z.tuple([]),
});

// The Application root uses the builtin resource as a typed instance UUID.
// Other terraform_data resources can contain arbitrary values.
const builtinId = z
  .string()
  .regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
function contractState(instanceId: string) {
  const instance = z.literal(z.uuid().parse(instanceId));
  const typed = z.strictObject({ value: instance, type: z.literal("string") });
  return z.strictObject({
    mode: z.literal("managed"),
    type: z.literal("terraform_data"),
    name: z.literal("contract"),
    provider: z.literal('provider["terraform.io/builtin/terraform"]'),
    instances: z.tuple([
      z.strictObject({
        schema_version: z.literal(0),
        attributes: z.strictObject({
          id: builtinId,
          input: typed,
          output: typed,
          triggers_replace: z.null(),
        }),
        sensitive_attributes: z.tuple([]),
      }),
    ]),
  });
}
function contractPlan(instanceId: string) {
  const instance = z.literal(z.uuid().parse(instanceId));
  const attributes = z.strictObject({
    id: builtinId.optional(),
    input: instance,
    output: instance.optional(),
    triggers_replace: z.null(),
  });
  return z.strictObject({
    address: z.literal("terraform_data.contract"),
    mode: z.literal("managed"),
    type: z.literal("terraform_data"),
    name: z.literal("contract"),
    provider_name: z.literal("terraform.io/builtin/terraform"),
    change: z.strictObject({
      actions: z.array(z.enum(["create", "no-op", "delete"])).length(1),
      before: attributes.nullable(),
      after: attributes.nullable(),
      after_unknown: z.union([
        z.literal(false),
        z.strictObject({
          id: z.boolean().optional(),
          output: z.boolean().optional(),
        }),
      ]),
      before_sensitive: z.union([z.literal(false), z.strictObject({})]),
      after_sensitive: z.union([z.literal(false), z.strictObject({})]),
    }),
  });
}
export function verifyFederatedState(
  value: unknown,
  applicationInstanceId?: string,
): void {
  const shape = z.object({
    version: z.literal(4),
    resources: z.array(
      z.union([
        emptyLookup,
        ...(applicationInstanceId === undefined
          ? [
              federatedFirewallState,
              federatedFirewallPolicyState,
              federatedPlatformState,
            ]
          : []),
        applicationInstanceId === undefined
          ? z.never()
          : applicationAuditState(applicationInstanceId),
        applicationInstanceId === undefined
          ? z.never()
          : contractState(applicationInstanceId),
        (applicationInstanceId === undefined
          ? resource
          : applicationResource
        ).and(
          z.object({
            instances: z.array(
              z.object({
                sensitive_attributes: z.array(z.unknown()).max(0).optional(),
              }),
            ),
          }),
        ),
      ]),
    ),
    outputs: z.record(
      z.string(),
      z.object({ sensitive: z.literal(false).optional() }),
    ),
  });
  if (!shape.safeParse(value).success)
    throw new Error("Unsupported federated state");
}

function containsSensitive(value: unknown): boolean {
  if (value !== null && typeof value === "object")
    return Object.values(value).some(containsSensitive);
  return value === true;
}

export function verifyFederatedPlan(
  value: unknown,
  applicationInstanceId?: string,
): void {
  const changes = z
    .object({
      before_sensitive: z.unknown(),
      after_sensitive: z.unknown(),
    })
    .refine(
      (mask) =>
        !containsSensitive(mask.before_sensitive) &&
        !containsSensitive(mask.after_sensitive),
    );
  const result = z
    .object({
      resource_changes: z.array(
        z.union([
          ...(applicationInstanceId === undefined
            ? [
                federatedPlatformPlan.and(z.object({ change: changes })),
                federatedFirewallPlan.and(z.object({ change: changes })),
                federatedFirewallPolicyPlan.and(z.object({ change: changes })),
              ]
            : []),
          applicationInstanceId === undefined
            ? z.never()
            : applicationAuditPlan(applicationInstanceId),
          (applicationInstanceId === undefined
            ? resource
            : applicationResource
          ).and(z.object({ change: changes })),
          applicationInstanceId === undefined
            ? z.never()
            : contractPlan(applicationInstanceId),
        ]),
      ),
      output_changes: z.record(z.string(), changes).optional(),
    })
    .safeParse(value);
  if (!result.success) throw new Error("Unsupported federated plan");
}
