import { z } from "zod";

/** Prove removal from the full native Plan, never from a browser preview.
 * terraform_data.contract may change its stored configuration alongside service
 * deletion; that built-in resource cannot provision or enlarge a cloud service.
 * All provider updates, replacements and unreported changes remain unqualified.
 */
export function applicationPlanOnlyReduces(raw: unknown): boolean {
  const parsed = z
    .object({
      resource_changes: z
        .array(
          z.object({
            address: z.string(),
            mode: z.enum(["managed", "data"]),
            type: z.string(),
            provider_name: z.string(),
            change: z.object({ actions: z.array(z.string()).min(1).max(2) }),
          }),
        )
        .max(10000),
    })
    .safeParse(raw);
  if (!parsed.success) return false;
  return parsed.data.resource_changes.every((resource) => {
    const actions = resource.change.actions;
    if (actions.length !== 1) return false;
    if (["no-op", "read", "delete"].includes(actions[0]!)) return true;
    return (
      actions[0] === "update" &&
      resource.mode === "managed" &&
      resource.type === "terraform_data" &&
      resource.address === "terraform_data.contract" &&
      resource.provider_name === "terraform.io/builtin/terraform"
    );
  });
}
