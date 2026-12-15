import {
  applicationExecutionCurrentRevision,
  applicationContractKeySchema as key,
} from "@lzc/contracts";
import { z } from "zod";
import {
  applicationAccessProfileSchema,
  resolveApplicationAccessProfile,
  validateApplicationAccessProfile,
} from "./application-access.js";
import { assertBoundedJson } from "./features.js";
import {
  projectCustomRoleSchema,
  projectRoleAssignmentSchema,
  resolveTemplateParameters,
  templateParameterPolicySchema,
} from "./template-parameters.js";

const uuid = z.uuid();
const platformCluster = z.strictObject({
  stackit_idp: z.boolean().optional(),
  project_id: uuid,
  name: z.string().min(1).max(253),
  region: z.enum(["eu01", "eu02"]),
  network_area_id: uuid.nullable(),
  access_scope: z.enum(["SNA", "PUBLIC"]),
});
const targetSchema = z
  .strictObject({
    kubernetes_clusters: z
      .record(z.string().min(1), platformCluster)
      .optional(),
    audit_router: z
      .strictObject({ project_id: uuid, instance_id: uuid })
      .optional(),
    folder_id: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[A-Za-z0-9_-]+$/),
    region: z.enum(["eu01", "eu02"]),
    corporate: z.boolean(),
    network_area_id: uuid.nullable(),
    firewall_next_hop_ip: z.string().nullable(),
    ipv4_nameservers: z.array(z.string()).nullable(),
  })
  .refine(
    (target) => !target.corporate || target.network_area_id !== null,
    "Corporate target needs SNA",
  )
  .refine(
    (target) =>
      Object.values(target.kubernetes_clusters ?? {}).every(
        (cluster) =>
          cluster.region === target.region &&
          cluster.network_area_id === target.network_area_id &&
          (target.corporate
            ? cluster.access_scope === "SNA"
            : cluster.access_scope === "PUBLIC" &&
              cluster.network_area_id === null),
      ),
    "Platform cluster does not belong to this target",
  );

export function namespaceDestination(
  target: z.infer<typeof targetSchema>,
  clusterKey?: string,
) {
  const validated = targetSchema.parse(target);
  const candidates = Object.entries(validated.kubernetes_clusters ?? {}).filter(
    ([key]) => clusterKey === undefined || key === clusterKey,
  );
  if (candidates.length !== 1) return null;
  const [key, cluster] = candidates[0]!;
  return {
    key,
    ...cluster,
    execution:
      cluster.access_scope === "SNA"
        ? ("private" as const)
        : ("hosted" as const),
  };
}

export const platformContractSchema = z.strictObject({
  schema_version: z.literal(1),
  tenant_id: uuid,
  revision: uuid,
  organization_id: uuid,
  targets: z.record(key, targetSchema),
});
const legacyApplicationTemplateSchema = z.strictObject({
  schema_version: z.literal(1),
  tenant_id: uuid,
  id: key,
  version: z.number().int().positive(),
  status: z.literal("published"),
  accelerator_revision: z.string().regex(/^[0-9a-f]{40}$/),
  platform_revision: uuid,
  target_keys: z.array(key).min(1),
  apply_policy: z.enum(["approval-required", "direct"]),
  services: z.strictObject({
    git: z
      .strictObject({
        enabled: z.boolean(),
        flavor: z.string().regex(/^git-[0-9]+$/),
        acl: z.array(z.union([z.cidrv4(), z.cidrv6()])).max(100),
      })
      .optional(),
    secretsmanager_enabled: z.boolean(),
    observability: z.strictObject({
      enabled: z.boolean(),
      plan_name: z.string().min(1),
      acl: z.array(z.string()),
    }),
  }),
});
export const applicationTemplateSchema = z.discriminatedUnion(
  "schema_version",
  [
    legacyApplicationTemplateSchema,
    legacyApplicationTemplateSchema.extend({
      schema_version: z.literal(2),
      env: z.string().regex(/^[a-z][a-z0-9-]{0,15}$/),
      network_enabled: z.boolean().default(false),
      network_prefix_length: z.number().int().nullable().default(null),
      parameter_policy: templateParameterPolicySchema,
      access_profile: applicationAccessProfileSchema.optional(),
      automation_role: z.string().min(1).max(256).optional(),
      custom_roles: z.array(projectCustomRoleSchema).max(100).default([]),
      role_assignments: z
        .array(projectRoleAssignmentSchema)
        .max(100)
        .default([]),
    }),
  ],
);
// Loaded from server-side membership, identity verification and an idempotent instance allocation.
const contextSchema = z.strictObject({
  tenant_id: uuid,
  user_id: uuid,
  instance_id: uuid,
  role: z.enum(["platform-engineer", "application-owner"]),
  verified_stackit_email: z.email(),
  stackit_organization_id: uuid,
  allowed_accelerator_revision: z.string().regex(/^[0-9a-f]{40}$/),
});
const legacyRequestSchema = z.strictObject({
  name: z.string().trim().min(1).max(40),
  target_key: key,
});

/** Pure compiler for a future server endpoint, not an authorization endpoint or runner dispatcher. */
export function compileApplicationPlan(input: {
  platform: unknown;
  template: unknown;
  context: unknown;
  request: unknown;
}) {
  assertBoundedJson(input);
  const platform = platformContractSchema.parse(input.platform);
  const template = applicationTemplateSchema.parse(input.template);
  const context = contextSchema.parse(input.context);
  const request = (
    template.schema_version === 2
      ? legacyRequestSchema.extend({
          parameters: z.record(z.string(), z.json()).default({}),
        })
      : legacyRequestSchema
  ).parse(input.request);
  if (
    platform.tenant_id !== context.tenant_id ||
    template.tenant_id !== context.tenant_id ||
    platform.organization_id !== context.stackit_organization_id ||
    platform.revision !== template.platform_revision ||
    template.accelerator_revision !== context.allowed_accelerator_revision
  )
    throw new Error("Application contract binding mismatch");
  if (
    !template.target_keys.includes(request.target_key) ||
    !Object.hasOwn(platform.targets, request.target_key)
  )
    throw new Error("Application target is not allowed");
  const target = platform.targets[request.target_key];
  if (!target) throw new Error("Application target is not allowed");
  if (
    target.audit_router &&
    template.accelerator_revision !==
      "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a" &&
    template.accelerator_revision !== applicationExecutionCurrentRevision
  )
    throw new Error(
      "Application audit routing requires the reviewed audit execution source",
    );
  if (template.schema_version === 2)
    validateApplicationAccessProfile(
      template.access_profile,
      {
        custom_roles: template.custom_roles,
        role_assignments: template.role_assignments,
      },
      template.access_profile
        ? template.parameter_policy.fields.role_assignments
        : undefined,
      true,
    );
  if (
    template.schema_version === 2 &&
    (template.access_profile || template.automation_role !== undefined) &&
    ![
      "08ac257de1548c8ec5e83dae1a79373711c3d644",
      "c83f3d910ab20131d1cba898023317c0e818843b",
      "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
      applicationExecutionCurrentRevision,
    ].includes(template.accelerator_revision)
  )
    throw new Error("Application access profile source mismatch");
  const resolution =
    template.schema_version === 2
      ? resolveTemplateParameters(
          {
            kind: target.corporate ? "corporate" : "public",
            settings: {
              env: template.env,
              network_enabled: template.network_enabled,
              network_prefix_length: template.network_prefix_length,
              secretsmanager_enabled: template.services.secretsmanager_enabled,
              observability: template.services.observability,
              ...(template.services.git ? { git: template.services.git } : {}),
              ...(template.automation_role
                ? { automation_role: template.automation_role }
                : {}),
              custom_roles: template.custom_roles,
              role_assignments: template.role_assignments,
            },
            parameterPolicy: template.parameter_policy,
          },
          "parameters" in request
            ? z.record(z.string(), z.json()).parse(request.parameters)
            : {},
          { verifiedStackitEmail: context.verified_stackit_email },
        )
      : null;
  const resolvedServices = resolution
    ? legacyApplicationTemplateSchema.shape.services
        .extend({
          env: z.string().regex(/^[a-z][a-z0-9-]{0,15}$/),
          network_enabled: z.boolean(),
          network_prefix_length: z.number().int().nullable(),
          automation_role: z.string().min(1).max(256).optional(),
          custom_roles: z.array(projectCustomRoleSchema).max(100),
          role_assignments: z.array(projectRoleAssignmentSchema).max(100),
          observability:
            legacyApplicationTemplateSchema.shape.services.shape.observability.extend(
              {
                access_source: z
                  .enum(["explicit-cidrs", "project-network"])
                  .optional(),
              },
            ),
        })
        .parse(resolution.settings)
    : template.services;
  return {
    ...(resolution ? { parameterResolution: resolution } : {}),
    entrypoint: "src/application" as const,
    acceleratorRevision: template.accelerator_revision,
    stateKey: `applications/${context.tenant_id}/${context.instance_id}/terraform.tfstate`,
    requestedBy: context.user_id,
    applyPolicy: template.apply_policy,
    // Deliberate execution gate: policy is recorded, never an Apply authorization.
    executionEnabled: false as const,
    variables: {
      platform_contract: {
        ...platform,
        targets: { [request.target_key]: platform.targets[request.target_key] },
      },
      application: {
        configurator_execution: true,
        tenant_id: context.tenant_id,
        instance_id: context.instance_id,
        platform_revision: platform.revision,
        template_id: template.id,
        template_version: template.version,
        name: request.name,
        owner_email: context.verified_stackit_email,
        target_key: request.target_key,
        ...resolvedServices,
        ...resolveApplicationAccessProfile(
          template.schema_version === 2 ? template.access_profile : undefined,
          z.record(z.string(), z.json()).parse(resolvedServices),
          context.verified_stackit_email,
        ),
      },
    },
  };
}
