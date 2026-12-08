import { z } from "zod";
/** Public addresses from the reviewed, project-owned connectivity module only. */
export function firewallStateAppliances(raw: unknown) {
  const state = z
    .object({
      resources: z
        .array(
          z.object({
            mode: z.string(),
            module: z.string().optional(),
            type: z.string(),
            name: z.string(),
            instances: z
              .array(
                z.object({ attributes: z.record(z.string(), z.unknown()) }),
              )
              .default([]),
          }),
        )
        .default([]),
    })
    .parse(raw);
  const policy = state.resources.some(
    (r) =>
      r.mode === "managed" &&
      r.module === "module.firewall_config[0]" &&
      r.type.startsWith("opnsense_") &&
      r.instances.length > 0,
  );
  return state.resources
    .filter(
      (r) =>
        r.mode === "managed" &&
        r.type === "stackit_public_ip" &&
        /^module\.connectivity(?:\[\d+\])?$/.test(r.module ?? "") &&
        ["wan-ip", "wan-ip_backup"].includes(r.name),
    )
    .flatMap((r) =>
      r.instances.flatMap((i) =>
        z.ipv4().safeParse(i.attributes.ip).success
          ? [
              {
                endpoint: "https://" + i.attributes.ip,
                primary: r.name === "wan-ip",
                policy,
              },
            ]
          : [],
      ),
    );
}
export const retirementFirewallAccessSchema = z.strictObject({
  version: z.literal(1),
  policyEndpoint: z.string().regex(/^https:\/\/(?:\d{1,3}\.){3}\d{1,3}$/),
  policyPeers: z
    .array(z.string().regex(/^https:\/\/(?:\d{1,3}\.){3}\d{1,3}$/))
    .max(1),
});
