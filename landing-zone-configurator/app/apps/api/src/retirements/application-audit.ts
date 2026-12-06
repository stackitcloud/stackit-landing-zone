import { applicationAuditReceipt } from "@lzc/contracts";
import { z } from "zod";

const input = z.object({
  variables: z.object({
    application: z.object({ instance_id: z.uuid(), target_key: z.string() }),
    platform_contract: z.object({
      tenant_id: z.uuid(),
      targets: z.record(
        z.string(),
        z.object({
          region: z.enum(["eu01", "eu02"]),
          audit_router: z
            .object({ project_id: z.uuid(), instance_id: z.uuid() })
            .nullable()
            .optional(),
        }),
      ),
    }),
  }),
});
const stateResource = z.object({
  mode: z.literal("managed"),
  module: z.undefined().optional(),
  type: z.string(),
  name: z.literal("audit"),
  instances: z.tuple([
    z.object({
      index_key: z.literal(0),
      attributes: z.record(z.string(), z.unknown()),
    }),
  ]),
});

// The Accelerator provisions one ingestion token per order on the selected
// central router. The link lives in the application project. Only recognize
// this exact pair, bound to the target in the successfully applied inputs.
export function applicationAuditTokenBinding(
  state: unknown,
  inputs: unknown,
  workspace: string,
  instance: string,
  project: string,
) {
  const applied = input.safeParse(inputs);
  if (!applied.success) return undefined;
  const { application, platform_contract } = applied.data.variables;
  const target = platform_contract.targets[application.target_key];
  const router = target?.audit_router;
  if (
    !router ||
    application.instance_id !== instance ||
    platform_contract.tenant_id !== workspace
  )
    return undefined;
  const snapshot = z
    .object({ resources: z.array(z.unknown()) })
    .safeParse(state);
  if (!snapshot.success) return undefined;
  const rows = snapshot.data.resources.flatMap((resource) => {
    const row = stateResource.safeParse(resource);
    return row.success ? [row.data] : [];
  });
  const attributes = (type: string) => {
    const matches = rows.filter((row) => row.type === type);
    return matches.length === 1
      ? matches[0]?.instances[0].attributes
      : undefined;
  };
  const token = attributes("stackit_telemetryrouter_access_token");
  const link = attributes("stackit_telemetrylink");
  const name = instance.replaceAll("-", "");
  const matches =
    !!token &&
    !!link &&
    z.uuid().safeParse(token.access_token_id).success &&
    token.display_name === name &&
    link.display_name === name &&
    token.project_id === router.project_id &&
    token.instance_id === router.instance_id &&
    token.region === target.region &&
    link.region === target.region &&
    token.id ===
      [
        router.project_id,
        target.region,
        router.instance_id,
        token.access_token_id,
      ].join(",") &&
    link.id === ["project", project, target.region].join(",") &&
    link.resource_type === "project" &&
    link.resource_id === project &&
    link.telemetry_router_id === router.instance_id &&
    typeof token.access_token === "string" &&
    token.access_token.length > 0 &&
    (token.access_token ===
    applicationAuditReceipt(instance, String(token.access_token_id))
      ? link.access_token == null &&
        link.access_token_wo == null &&
        link.access_token_wo_version === 1
      : token.access_token === link.access_token);
  if (!matches) return undefined;
  return {
    projectId: project,
    region: target.region,
    routerId: router.instance_id,
    routerProjectId: router.project_id,
    tokenId: z.uuid().parse(token.access_token_id),
    name,
  };
}
