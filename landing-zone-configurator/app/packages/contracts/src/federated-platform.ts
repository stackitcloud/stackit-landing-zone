import { z } from "zod";

// Only the reviewed modules under the pinned root may add these resources.
// In particular, a generic server or a managed SKE kubeconfig is never allowed.
const runner = /^module\.private_runner_eu0[12]\["[a-z][a-z0-9-]*"\]$/;
const ske = /^module\.platform_kubernetes(?:_eu0[12])?\["[A-Za-z0-9_-]+"\]$/;
const bootstrap = `#cloud-config
ssh_pwauth: false
disable_root: true
package_update: true
packages: [ca-certificates, docker.io]
runcmd:
  - [systemctl, enable, --now, docker.service]
`;
const provider = "registry.opentofu.org/stackitcloud/stackit";
const location = z.object({
  mode: z.enum(["managed", "data"]),
  type: z.string(),
  name: z.string(),
});
type Resource = z.infer<typeof location>;
function allowed(module: string, r: Resource) {
  if (ske.test(module))
    return (
      r.mode === "managed" &&
      ((r.type === "stackit_ske_cluster" && r.name === "this") ||
        (r.type === "stackit_network" && r.name === "sna"))
    );
  if (!runner.test(module)) return false;
  if (r.mode === "data")
    return (
      r.type === "stackit_resourcemanager_project" && r.name === "automation"
    );
  return new Set([
    "stackit_server.runner",
    "stackit_key_pair.management",
    "stackit_network.pool",
    "stackit_network_interface.runner",
    "stackit_security_group.runner",
    "stackit_security_group_rule.management",
  ]).has(r.type + "." + r.name);
}
const attributes = z.record(z.string(), z.unknown());
function reviewed(r: Resource, a: z.infer<typeof attributes>) {
  if (
    Object.keys(a).some((k) =>
      /kube_?config|password|private_key|secret|token/i.test(k),
    )
  )
    return false;
  if (r.type === "stackit_server") return a.user_data === bootstrap;
  if (r.type === "stackit_key_pair")
    return (
      typeof a.public_key === "string" &&
      /^ssh-ed25519 [A-Za-z0-9+/=]+( [^\r\n]+)?$/.test(a.public_key)
    );
  return a.user_data == null;
}
export const federatedPlatformPlan = location
  .extend({
    module_address: z.string(),
    provider_name: z.literal(provider),
    change: z.object({
      before: attributes.nullable(),
      after: attributes.nullable(),
    }),
  })
  .refine(
    (r) =>
      allowed(r.module_address, r) &&
      [r.change.before, r.change.after].every(
        (a) => a === null || reviewed(r, a),
      ),
  );
export const federatedPlatformState = location
  .extend({
    module: z.string(),
    provider: z
      .string()
      .regex(
        /^provider\["registry\.opentofu\.org\/stackitcloud\/stackit"\](?:\.eu0[12])?$/,
      ),
    instances: z.array(
      z.object({ attributes, sensitive_attributes: z.tuple([]).optional() }),
    ),
  })
  .refine((r) => {
    if (r.mode === "data" && r.instances.length === 0)
      return (
        (ske.test(r.module) &&
          r.type === "stackit_service_accounts" &&
          r.name === "ske_internal") ||
        (runner.test(r.module) &&
          r.type === "stackit_network" &&
          r.name === "runner")
      );
    return (
      allowed(r.module, r) &&
      r.instances.every((i) => reviewed(r, i.attributes))
    );
  });
