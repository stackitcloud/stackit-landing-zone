import { z } from "zod";
import {
  applicationExecutionCurrentRevision,
  applicationExecutionRevisions,
} from "./application-execution.js";
import type {
  applicationPlatformImpactSchema,
  applicationUpgradeSafetySchema,
} from "./application-upgrades.js";
import {
  type RetainedOpenTofuVersion,
  retainedOpenTofuVersionSchema,
} from "./engine.js";
import {
  type ProjectIamMigrationSummary,
  projectIamMigrationSummarySchema,
} from "./project-iam.js";

export const applicationMvpAcceleratorCommit =
  applicationExecutionCurrentRevision;
export const applicationRunnerSourceSchema = z.strictObject({
  schemaVersion: z.literal(1),
  acceleratorCommit: z.enum(applicationExecutionRevisions),
  maintenanceEnabled: z.literal(true).optional(),
});
const previousPlatformUpgrade = "a15aa0e94d4e0dba5e1ac1075b063240bbaafb41";
const previousFederatedPlatform = "aad5071ef50309735e7e133dded8da9b8ae8e163";
const previousFirewallPlatform = "28762d435a4b1dd12124d3ef3761f2a01c0d40fc";
const previousVaultPlatform = "da973687eb8966e407e575b1531e0c23a27a1737";
const previousRuntimePlatform = "fa55fd4772e21c7bb57ad5a09ac14d1cd6fe4f02";
const previousHaPlatform = "50addb748f0623f69d501b2c7912da0a64d3c083";
const previousHaControlPlatform = "03a34bc939646f4f423df1edadd116ec862918fb";
export const previousHaAddressPlatform =
  "76aa91ef7e63db08f6fa33cafae4682a293ed027";
export const platformUpgradeAcceleratorCommit =
  "ed2f38d48b13bde4d5d56ed1d4b1d3c0104986fa";

// These qualified roots support service-account federation without a stored key.
export const federatedPlatformRevisions: readonly string[] = [
  previousFederatedPlatform,
  previousFirewallPlatform,
  previousVaultPlatform,
  previousRuntimePlatform,
  previousHaPlatform,
  previousHaControlPlatform,
  previousHaAddressPlatform,
  platformUpgradeAcceleratorCommit,
];

// These roots serialize the workspace namespace into the approved OpenTofu inputs.
export const namespacedPlatformRevisions: readonly string[] = [
  "6398834bf20a4f24ea81c1f7dd0627025b4a81ce",
  "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
  "0158273593f9c99ec7bc34b46b85facf3e1f7f21",
  previousPlatformUpgrade,
  previousFederatedPlatform,
  previousFirewallPlatform,
  previousVaultPlatform,
  previousRuntimePlatform,
  previousHaPlatform,
  previousHaControlPlatform,
  previousHaAddressPlatform,
  platformUpgradeAcceleratorCommit,
];

export function platformProviderLock(revision: string) {
  if (
    revision === platformUpgradeAcceleratorCommit ||
    revision === previousRuntimePlatform ||
    revision === previousHaPlatform ||
    revision === previousHaControlPlatform ||
    revision === previousHaAddressPlatform
  ) {
    return "52e4fbeca79a85db53d4f6dc3151f92abefdaa213a6dc62b3fd74c7e2f948117";
  }
  if (revision === previousVaultPlatform) {
    return "6af07fa4dceae91e58a40ed1657044093859d21b316b8491b702432357a64e1b";
  }
  return [
    previousFirewallPlatform,
    previousFederatedPlatform,
    previousPlatformUpgrade,
  ].includes(revision)
    ? "22fb4acfd73c0c80fd8733467fafe42a945c98763ca6475518f37d681614ce0f"
    : "a52433c424472d6e618caa3a94579bbcd19b60b759d053cf0d5caf9ac6872888";
}
export const platformFirewallImage = {
  url: "https://opnsense.object.storage.eu01.onstackit.cloud/opnsense-26.7.11-amd64-20261211.qcow2",
  sha256: "8f2c27875a40f4ba33ef4b03eabf75c200935990da4122c69faab5dea0aae577",
} as const;
export const platformRunnerSourceSchema = z.strictObject({
  schemaVersion: z.literal(1),
  acceleratorCommit: z.enum([
    "a256f6896d11134fdc351786f1be5eba4e56b2e2",
    "9e7fb46c329aca32e878ce1f0ea3b944ea240354",
    "08ac257de1548c8ec5e83dae1a79373711c3d644",
    "c83f3d910ab20131d1cba898023317c0e818843b",
    "6f5c4c981f8820c826476c5a85ca4c23dc3948a9",
    "6398834bf20a4f24ea81c1f7dd0627025b4a81ce",
    "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
    "0158273593f9c99ec7bc34b46b85facf3e1f7f21",
    previousPlatformUpgrade,
    previousFederatedPlatform,
    previousFirewallPlatform,
    previousVaultPlatform,
    previousRuntimePlatform,
    previousHaPlatform,
    previousHaControlPlatform,
    previousHaAddressPlatform,
    platformUpgradeAcceleratorCommit,
  ]),
  firewallImageSha256: z.literal(platformFirewallImage.sha256).optional(),
  firewallImageDelivery: z.literal("on-demand-v1").optional(),
  ephemeralFirewallAccess: z.literal(1).optional(),
});
/** Deliberately projects counts only: even addresses and diagnostics can contain secrets. */
export type PlanAction =
  | "unchanged"
  | "create"
  | "update"
  | "delete"
  | "replace"
  | "read";
export type ActionCounts = Record<PlanAction, number>;
export interface PlanSummary {
  schemaVersion: 1;
  execution: "plan-only";
  applyAllowed: false;
  result: "changes" | "no-changes";
  resources: ActionCounts;
  drift: ActionCounts;
  changedOutputs: number;
  deferredRunnerMembership?: true;
  checks: { pass: number; fail: number; error: number; unknown: number };
  destructive: boolean;
  completeness: "complete" | "incomplete" | "not-reported";
  upgradeSafety?: z.infer<typeof applicationUpgradeSafetySchema>;
  iamMigration?: ProjectIamMigrationSummary;
  platformImpact?: z.infer<typeof applicationPlatformImpactSchema>;
}

export interface PlatformApplyBlocker {
  code: string;
  issues?: { field: string; message: string }[];
}

export class InvalidPlan extends Error {
  constructor() {
    super(
      "Der Plan ist unvollständig, fehlgeschlagen oder hat ein nicht unterstütztes Format.",
    );
  }
}

const applicationResourceChangesSchema = z
  .array(
    z.strictObject({
      type: z.string().regex(/^[a-z][a-z0-9_]*$/),
      name: z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/),
      action: z.enum([
        "create",
        "update",
        "delete",
        "replace",
        "read",
        "unchanged",
      ]),
      attributes: z
        .array(
          z.strictObject({
            name: z.string(),
            before: z.union([
              z.string().max(1024),
              z.number(),
              z.boolean(),
              z.null(),
            ]),
            after: z.union([
              z.string().max(1024),
              z.number(),
              z.boolean(),
              z.null(),
            ]),
            sensitive: z.boolean(),
            unknown: z.boolean(),
          }),
        )
        .max(30),
    }),
  )
  .max(10000);

export const applicationPlanPreviewSchema = z.strictObject({
  resources: applicationResourceChangesSchema,
  drift: applicationResourceChangesSchema.default([]),
});

export function applicationPlanPreview(raw: unknown) {
  const plan = object(raw);
  const allowed = new Set([
    "name",
    "description",
    "region",
    "organization_id",
    "parent_id",
    "project_id",
    "network_id",
    "network_area_id",
    "ipv4_cidr",
    "ipv4_prefix",
    "ipv4_prefix_length",
    "ipv6_cidr",
    "prefix_length",
    "cidr",
    "gateway",
    "role",
    "role_id",
    "public_ip",
    "availability_zone",
    "machine_type",
    "disk_size",
    "volume_size",
    "type",
    "enabled",
  ]);
  const scalar = (value: unknown) => {
    if (typeof value === "string") return value.slice(0, 1024);
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "boolean") return value;
    return null;
  };
  const values = (value: unknown) => (value == null ? {} : object(value));
  const marked = (value: unknown, key: string) =>
    value === true ||
    (value != null &&
      typeof value === "object" &&
      (value as Record<string, unknown>)[key] !== undefined &&
      (value as Record<string, unknown>)[key] !== false);
  const changes = (input: unknown) =>
    array(input ?? []).map((item) => {
      const resource = object(item);
      const change = object(resource.change);
      const before = values(change.before);
      const after = values(change.after);
      const unknown = values(change.after_unknown);
      return {
        type: resource.type,
        name: resource.name,
        action: action(change.actions),
        attributes: [
          ...new Set([
            ...Object.keys(before),
            ...Object.keys(after),
            ...Object.keys(unknown),
          ]),
        ]
          .filter((key) => allowed.has(key))
          .map((key) => {
            const sensitive =
              marked(change.before_sensitive, key) ||
              marked(change.after_sensitive, key);
            const pending = marked(change.after_unknown, key);
            return {
              name: key,
              before: sensitive ? null : scalar(before[key]),
              after: sensitive || pending ? null : scalar(after[key]),
              sensitive,
              unknown: pending,
            };
          }),
      };
    });
  return applicationPlanPreviewSchema.parse({
    resources: changes(plan.resource_changes),
    drift: changes(plan.resource_drift),
  });
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new InvalidPlan();
  return value as Record<string, unknown>;
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 100_000) throw new InvalidPlan();
  return value;
}
function action(value: unknown): PlanAction {
  const actions = array(value);
  if (actions.length === 1) {
    switch (actions[0]) {
      case "no-op":
        return "unchanged";
      case "create":
        return "create";
      case "update":
        return "update";
      case "delete":
        return "delete";
      case "read":
        return "read";
    }
  }
  if (
    actions.length === 2 &&
    ((actions[0] === "delete" && actions[1] === "create") ||
      (actions[0] === "create" && actions[1] === "delete"))
  )
    return "replace";
  throw new InvalidPlan();
}
function counts(value: unknown): ActionCounts {
  const result: ActionCounts = {
    unchanged: 0,
    create: 0,
    update: 0,
    delete: 0,
    replace: 0,
    read: 0,
  };
  for (const item of array(value ?? [])) {
    const resource = object(item);
    if (resource.mode !== "managed" && resource.mode !== "data")
      throw new InvalidPlan();
    const operation = action(object(resource.change).actions);
    if (
      resource.mode === "data" &&
      operation !== "read" &&
      operation !== "unchanged"
    )
      throw new InvalidPlan();
    result[operation]++;
  }
  return result;
}

/** Call only with the JSON of a saved plan and the exit code from that exact plan command. */
export function summarizePlan(
  raw: unknown,
  exitCode: number,
  fullPlanEngine?: `opentofu-${RetainedOpenTofuVersion}`,
): PlanSummary {
  if (exitCode !== 0 && exitCode !== 2) throw new InvalidPlan();
  const plan = object(raw);
  if (
    typeof plan.format_version !== "string" ||
    !/^1\.\d+$/.test(plan.format_version) ||
    plan.errored !== false ||
    !plan.configuration ||
    !plan.planned_values ||
    (plan.complete !== undefined && typeof plan.complete !== "boolean")
  )
    throw new InvalidPlan();
  // A state JSON is not a plan. Unknown major formats and partial failures fail closed.
  object(plan.configuration);
  object(plan.planned_values);
  for (const value of array(plan.resource_changes ?? [])) {
    const change = object(value);
    if (
      change.mode === "managed" &&
      change.type === "stackit_resourcemanager_folder" &&
      ["delete", "replace"].includes(action(object(change.change).actions))
    )
      throw new InvalidPlan();
  }
  const resources = counts(plan.resource_changes);
  const drift = counts(plan.resource_drift);
  let changedOutputs = 0;
  for (const output of Object.values(object(plan.output_changes ?? {}))) {
    const operation = action(object(output).actions);
    if (operation !== "unchanged") changedOutputs++;
    if (operation === "replace" || operation === "read")
      throw new InvalidPlan();
  }
  const checks = { pass: 0, fail: 0, error: 0, unknown: 0 };
  for (const check of array(plan.checks ?? [])) {
    const status = object(check).status;
    if (
      status !== "pass" &&
      status !== "fail" &&
      status !== "error" &&
      status !== "unknown"
    )
      throw new InvalidPlan();
    checks[status]++;
  }
  const pending =
    resources.create +
    resources.update +
    resources.delete +
    resources.replace +
    resources.read +
    changedOutputs;
  if (exitCode === 0 && pending > 0) throw new InvalidPlan();
  const fullOpenTofuPlan =
    retainedOpenTofuVersionSchema.safeParse(plan.terraform_version).success &&
    fullPlanEngine === `opentofu-${plan.terraform_version}` &&
    plan.format_version === "1.2" &&
    plan.deferred_changes === undefined;
  const iam =
    plan.variables && typeof plan.variables === "object"
      ? object(plan.variables).lzc_project_iam
      : undefined;
  const migration =
    iam && object(iam).value ? object(object(iam).value) : undefined;
  const iamSummary = migration
    ? projectIamMigrationSummarySchema.parse({
        version: migration.version,
        phase: migration.phase,
        imports: Object.keys(object(migration.imports)).length,
        pendingRemovals: array(migration.oldBindings).length,
      })
    : undefined;
  return {
    ...(iamSummary ? { iamMigration: iamSummary } : {}),
    schemaVersion: 1,
    execution: "plan-only",
    applyAllowed: false,
    result: exitCode === 2 ? "changes" : "no-changes",
    resources,
    drift,
    changedOutputs,
    checks,
    destructive: resources.delete > 0 || resources.replace > 0,
    completeness:
      plan.complete === undefined
        ? fullOpenTofuPlan
          ? "complete"
          : "not-reported"
        : plan.complete
          ? "complete"
          : "incomplete",
  };
}
