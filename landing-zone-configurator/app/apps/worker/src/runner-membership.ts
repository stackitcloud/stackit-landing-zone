import { z } from "zod";

// Reviewed OpenTofu preconditions in this exact root. A source change needs
// another review. The saved plan still executes all checks before the runner
// security group and VM can be created.
const source = "ed2f38d48b13bde4d5d56ed1d4b1d3c0104986fa";
const shape = z.object({
  variables: z.object({
    private_runner_pools: z.object({
      value: z.record(
        z.string().regex(/^[a-z][a-z0-9-]{0,15}$/),
        z.object({
          region: z.literal("eu01"),
          network_area_key: z
            .string()
            .regex(/^[a-zA-Z0-9_-]+$/)
            .nullish(),
          sna_network_area_id: z.null().optional(),
        }),
      ),
    }),
  }),
  checks: z.array(
    z.object({
      status: z.enum(["pass", "unknown"]),
      address: z.unknown(),
      instances: z
        .array(
          z.object({
            address: z.unknown(),
            status: z.enum(["pass", "unknown"]),
          }),
        )
        .optional(),
    }),
  ),
  resource_changes: z.array(
    z.object({
      address: z.string(),
      change: z.object({
        actions: z.tuple([z.enum(["create", "read", "no-op"])]),
        after_unknown: z.unknown(),
      }),
    }),
  ),
});
const mod = "module.private_runner_eu01";
const project = "stackit_resourcemanager_project.automation";
const group = "stackit_security_group.runner";
const area = "var.network_area_id";
const addresses = [
  z.strictObject({
    kind: z.literal("resource"),
    mode: z.literal("managed"),
    type: z.literal("stackit_resourcemanager_project"),
    name: z.literal("automation"),
    to_display: z.literal(project),
  }),
  z.strictObject({
    kind: z.literal("resource"),
    mode: z.literal("managed"),
    module: z.literal(mod),
    type: z.literal("stackit_security_group"),
    name: z.literal("runner"),
    to_display: z.literal(`${mod}.${group}`),
  }),
  z.strictObject({
    kind: z.literal("var"),
    module: z.literal(mod),
    name: z.literal("network_area_id"),
    to_display: z.literal(`${mod}.${area}`),
  }),
];
export function deferredRunnerMembership(raw: unknown, revision: string) {
  if (revision !== source) return false;
  const parsed = shape.safeParse(raw);
  if (!parsed.success) return false;
  const { variables, checks, resource_changes } = parsed.data;
  const pools = Object.entries(variables.private_runner_pools.value);
  const unknown = checks.filter((c) => c.status === "unknown");
  if (!pools.length || unknown.length !== 3) return false;
  const changes = new Map(resource_changes.map((r) => [r.address, r.change]));
  if (changes.size !== resource_changes.length) return false;
  for (const [key, pool] of pools) {
    const root = `${mod}["${key}"]`;
    const automation = changes.get(`${project}["${key}"]`);
    if (
      automation?.actions[0] !== "create" ||
      !z
        .object({ labels: z.object({ networkArea: z.literal(true) }) })
        .safeParse(automation.after_unknown).success ||
      changes.get(
        `module.connectivity[0].stackit_network_area.this["${pool.network_area_key ?? "default"}"]`,
      )?.actions[0] !== "create" ||
      changes.get(`${root}.data.${project}`)?.actions[0] !== "read" ||
      changes.get(`${root}.${group}`)?.actions[0] !== "create"
    )
      return false;
  }
  return addresses.every((schema, i) => {
    const instances = unknown.find(
      (c) => schema.safeParse(c.address).success,
    )?.instances;
    return (
      instances?.length === pools.length &&
      pools.every(([key]) => {
        const root = `${mod}["${key}"]`;
        const expected =
          i === 0
            ? z.strictObject({
                instance_key: z.literal(key),
                to_display: z.literal(`${project}["${key}"]`),
              })
            : z.strictObject({
                module: z.literal(root),
                to_display: z.literal(`${root}.${i === 1 ? group : area}`),
              });
        return instances.some(
          (c) =>
            c.status === "unknown" && expected.safeParse(c.address).success,
        );
      })
    );
  });
}
