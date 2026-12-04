import { z } from "zod";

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

// OpenTofu retains these count-zero data sources in partial and complete v4 states.
const emptyLookup = z.strictObject({
  mode: z.literal("data"),
  type: z.enum(["stackit_network_area_region", "stackit_public_ip_ranges"]),
  name: z.string(),
  module: z.string(),
  provider: z.literal('provider["registry.opentofu.org/stackitcloud/stackit"]'),
  instances: z.tuple([]),
});

export function verifyFederatedState(value: unknown): void {
  const shape = z.object({
    version: z.literal(4),
    resources: z.array(
      z.union([
        emptyLookup,
        resource.extend({
          instances: z.array(
            z.object({
              sensitive_attributes: z.array(z.unknown()).max(0).optional(),
            }),
          ),
        }),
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

export function verifyFederatedPlan(value: unknown): void {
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
      resource_changes: z.array(resource.extend({ change: changes })),
      output_changes: z.record(z.string(), changes).optional(),
    })
    .safeParse(value);
  if (!result.success) throw new Error("Unsupported federated plan");
}
