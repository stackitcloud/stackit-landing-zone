import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import {
  expiryNetwork,
  inspectNetwork,
  packNetworkPlan,
  unpackNetworkPlan,
} from "../apps/worker/src/retirement-network.js";

const project = randomUUID(),
  network = randomUUID(),
  instance = randomUUID(),
  nic = randomUUID(),
  server = randomUUID();
const scope = { project, network, instance, region: "eu01" as const };
const state = (type: string, before: unknown) => ({
  type,
  change: { actions: ["delete"], before },
});
const net = {
  network_id: network,
  project_id: project,
  routed: false,
  labels: { application_instance: instance },
};
const vars = {
  application: { instance_id: instance, target_key: "public" },
  platform_contract: {
    targets: { public: { region: "eu01", corporate: false } },
  },
};
const plan = (before: unknown) => ({
  resource_changes: [
    state("stackit_network", before),
    state("stackit_resourcemanager_project", { project_id: project }),
  ],
});
it("binds local attachment cleanup to the reviewed project, instance and topology", () => {
  expect(expiryNetwork(plan(net), instance, vars, [])).toEqual(scope);
  expect(
    expiryNetwork(plan({ ...net, routed: true }), instance, vars, []),
  ).toBeNull();
  expect(expiryNetwork(plan(net), randomUUID(), vars, [])).toBeNull();
  expect(() => expiryNetwork(plan(net), instance, vars, [project])).toThrow();
  expect(() =>
    expiryNetwork(
      plan({ ...net, project_id: randomUUID() }),
      instance,
      vars,
      [],
    ),
  ).toThrow();
  expect(
    expiryNetwork(
      {
        resource_changes: [
          ...plan(net).resource_changes,
          state("stackit_server", {}),
        ],
      },
      instance,
      vars,
      [],
    ),
  ).toBeNull();
});
it("retains the native plan bytes and distinguishes legacy artifacts", () => {
  const native = Buffer.from("PK synthetic");
  expect(unpackNetworkPlan(native)).toEqual({ plan: native, reviewed: null });
  expect(unpackNetworkPlan(packNetworkPlan(native, [{ server, nic }]))).toEqual(
    { plan: native, reviewed: [{ server, nic }] },
  );
  expect(() =>
    unpackNetworkPlan(Buffer.from("LZC-NIC-1\n{}\nbytes")),
  ).toThrow();
});
it.each([true, false])(
  "verifies the device again before issuing the scoped delete (changed=%s)",
  async (changed) => {
    const base =
      "https://iaas.api.stackit.cloud/v2/projects/" + project + "/regions/eu01";
    const prefix = base + "/networks/" + network;
    const iface = {
      id: nic,
      type: "server",
      device: server,
      networkId: network,
    };
    const request = vi.fn<typeof fetch>(async (url, options) => {
      expect(options?.redirect).toBe("error");
      if (url === prefix)
        return Response.json({
          id: network,
          routed: false,
          labels: { application_instance: instance },
        });
      if (url === prefix + "/nics")
        return Response.json({
          items: [
            iface,
            { id: randomUUID(), type: "gateway", networkId: network },
          ],
        });
      if (url === base + "/servers/" + server)
        return Response.json({ id: server });
      if (url === prefix + "/nics/" + nic)
        return options?.method === "DELETE"
          ? new Response(null, { status: 204 })
          : Response.json({
              ...iface,
              device: changed ? randomUUID() : server,
            });
      throw Error("unexpected request");
    });
    const inventory = await inspectNetwork(
      scope,
      "synthetic",
      Date.now() + 10000,
      request,
    );
    expect(inventory.attached).toEqual([{ server, nic }]);
    if (changed)
      await expect(inventory.remove({ server, nic })).rejects.toThrow();
    else await inventory.remove({ server, nic });
    expect(
      request.mock.calls.filter(([, opt]) => opt?.method === "DELETE"),
    ).toHaveLength(changed ? 0 : 1);
  },
);
