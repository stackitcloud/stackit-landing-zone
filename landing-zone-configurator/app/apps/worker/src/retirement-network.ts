import { z } from "zod";

const id = z.uuid();
const attachment = z.strictObject({ nic: id, server: id });
const network = z.strictObject({
  project: id,
  region: z.enum(["eu01", "eu02"]),
  network: id,
  instance: id,
});
export type ExpiryNetwork = z.infer<typeof network>;
const manifest = z.array(attachment).max(128);
type Attachments = z.infer<typeof manifest>;
const marker = Buffer.from("LZC-NIC-1\n");

/** The attachment manifest and the native binary plan share one persisted artifact digest. */
export function packNetworkPlan(plan: Buffer, reviewed: Attachments) {
  return Buffer.concat([
    marker,
    Buffer.from(JSON.stringify(manifest.parse(reviewed)) + "\n"),
    plan,
  ]);
}
export function unpackNetworkPlan(plan: Buffer) {
  if (!plan.subarray(0, marker.length).equals(marker))
    return { plan, reviewed: null };
  const end = plan.indexOf(10, marker.length);
  if (end <= marker.length || end > 32768 || end === plan.length - 1)
    throw Error("retirement_network_plan_invalid");
  return {
    plan: plan.subarray(end + 1),
    reviewed: manifest.parse(
      JSON.parse(plan.subarray(marker.length, end).toString("utf8")),
    ),
  };
}

/** Only an explicitly non-routed, individually owned application network qualifies. */
export function expiryNetwork(
  raw: unknown,
  instanceId: string,
  vars: unknown,
  protectedIds: string[],
) {
  const change = z.object({
    type: z.string(),
    change: z.object({ actions: z.array(z.string()), before: z.unknown() }),
  });
  const changes = z
    .object({ resource_changes: z.array(change) })
    .parse(raw)
    .resource_changes.filter(
      (x) => x.change.actions.length === 1 && x.change.actions[0] === "delete",
    );
  // Managed compute and NICs must follow their own OpenTofu dependency graph.
  if (
    changes.some((x) =>
      /^(stackit_server|stackit_network_interface|stackit_load_balancer|stackit_ske)/.test(
        x.type,
      ),
    )
  )
    return null;
  const networks = changes.filter((x) => x.type === "stackit_network");
  if (!networks.length) return null;
  const projects = changes.filter(
    (x) => x.type === "stackit_resourcemanager_project",
  );
  if (networks.length !== 1 || projects.length !== 1) return null;
  const data = z
    .object({
      network_id: id,
      project_id: id,
      routed: z.boolean(),
      labels: z.record(z.string(), z.string()),
    })
    .safeParse(networks[0]?.change.before);
  if (
    !data.success ||
    data.data.routed ||
    data.data.labels.application_instance !== instanceId
  )
    return null;
  const project = z
    .object({ project_id: id })
    .parse(projects[0]?.change.before).project_id;
  if (data.data.project_id !== project || protectedIds.includes(project))
    throw Error("retirement_network_scope_changed");
  const src = z
    .object({
      application: z.object({ instance_id: id, target_key: z.string() }),
      platform_contract: z.object({
        targets: z.record(
          z.string(),
          z.object({ region: z.string(), corporate: z.boolean() }),
        ),
      }),
    })
    .parse(vars);
  const target = src.platform_contract.targets[src.application.target_key];
  if (src.application.instance_id !== instanceId || target?.corporate !== false)
    throw Error("retirement_network_scope_changed");
  return network.parse({
    instance: instanceId,
    project,
    network: data.data.network_id,
    region: target.region,
  });
}

export async function inspectNetwork(
  scope: ExpiryNetwork,
  token: string,
  deadline: number,
  request: typeof fetch = fetch,
) {
  const validated = network.parse(scope);
  const base =
    "https://iaas.api.stackit.cloud/v2/projects/" +
    validated.project +
    "/regions/" +
    validated.region;
  const networkPath = "/networks/" + validated.network;
  const call = async (path: string, method = "GET") => {
    const milliseconds = deadline - Date.now();
    if (milliseconds <= 0) throw Error("retirement_network_timeout");
    const result = await request(base + path, {
      method,
      headers: { authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(Math.min(milliseconds, 15000)),
    });
    if (!result.ok) throw Error("retirement_network_api_failed");
    return result;
  };
  const get = async (path: string) => (await call(path)).json();
  const live = z
    .object({
      id,
      labels: z.record(z.string(), z.string()),
      routed: z.literal(false),
    })
    .parse(await get(networkPath));
  if (
    live.id !== validated.network ||
    live.labels.application_instance !== validated.instance
  )
    throw Error("retirement_network_scope_changed");
  const nics = z
    .object({
      items: z
        .array(
          z.object({
            id,
            networkId: id,
            type: z.string(),
            device: id.nullish(),
          }),
        )
        .max(256),
    })
    .parse(await get(networkPath + "/nics"));
  const attached: Attachments = [];
  for (const nic of nics.items) {
    if (nic.networkId !== validated.network)
      throw Error("retirement_network_scope_changed");
    if (nic.type === "metadata" || nic.type === "gateway") continue;
    if (nic.type !== "server" || !nic.device)
      throw Error("retirement_network_attachment_unverified");
    // Corroborate the device against the project-scoped server API.
    const device = z.object({ id }).parse(await get("/servers/" + nic.device));
    if (device.id !== nic.device)
      throw Error("retirement_network_attachment_unverified");
    attached.push({ nic: nic.id, server: nic.device });
  }
  manifest.parse(attached);
  if (new Set(attached.map((x) => x.nic)).size !== attached.length)
    throw Error("retirement_network_attachment_unverified");
  return {
    attached: attached.sort((a, b) => a.nic.localeCompare(b.nic)),
    remove: async (item: z.infer<typeof attachment>) => {
      if (!attached.some((x) => x.nic === item.nic && x.server === item.server))
        throw Error("retirement_network_scope_changed");
      const path = networkPath + "/nics/" + item.nic;
      const current = z
        .object({ id, networkId: id, type: z.literal("server"), device: id })
        .parse(await get(path));
      if (
        current.id !== item.nic ||
        current.networkId !== validated.network ||
        current.device !== item.server
      )
        throw Error("retirement_network_scope_changed");
      await call(path, "DELETE");
    },
  };
}
