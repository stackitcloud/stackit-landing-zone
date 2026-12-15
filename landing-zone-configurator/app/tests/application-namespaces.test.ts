import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import { expect, it, vi } from "vitest";
import { NamespaceOrders } from "../apps/api/src/applications/namespaces.js";
import { ArtifactCrypto } from "../apps/api/src/plans/crypto.js";

it.each(["private", "hosted"] as const)(
  "requires a current matching %s worker and stores only an encrypted identity",
  async (execution) => {
    const area = execution === "private" ? randomUUID() : null;
    const binding = {
      id: randomUUID(),
      workspace: randomUUID(),
      apply: randomUUID(),
      project: randomUUID(),
      cluster: "shared",
      area,
      region: "eu01" as const,
      execution,
      ca: "1".repeat(64),
      tokenHash: "2".repeat(64),
      endpoint: "https://kube.example.org",
      idp: true,
    };
    const crypto = new ArtifactCrypto(randomBytes(32).toString("base64"));
    const svc = new NamespaceOrders({} as pg.Pool, crypto, [binding]);
    const revision = randomUUID();
    const cluster = {
      name: binding.cluster,
      project_id: binding.project,
      network_area_id: area,
      access_scope: area ? "SNA" : "PUBLIC",
      region: "eu01",
      stackit_idp: true,
    };
    const document = {
      schema_version: 1,
      tenant_id: binding.workspace,
      revision,
      organization_id: randomUUID(),
      targets: {
        central: {
          corporate: !!area,
          network_area_id: area,
          folder_id: "folder",
          region: "eu01",
          firewall_next_hop_ip: null,
          ipv4_nameservers: null,
          kubernetes_clusters: { shared: cluster },
        },
      },
    };
    const resolve = async (patch = {}, live = 1, apply = binding.apply) => {
      const query = vi
        .fn()
        .mockResolvedValueOnce({ rows: [{ document, apply_run_id: apply }] })
        .mockResolvedValueOnce({ rowCount: live });
      return new NamespaceOrders({} as pg.Pool, crypto, [
        { ...binding, ...patch },
      ]).resolve(
        { query } as unknown as pg.PoolClient,
        binding.workspace,
        revision,
        "central",
      );
    };
    expect(await resolve()).toEqual(binding);
    expect(await resolve({}, 0)).toBeUndefined();
    expect(await resolve({}, 1, randomUUID())).toBeUndefined();
    for (const patch of [
      { workspace: randomUUID() },
      { area: randomUUID() },
      { cluster: "other" },
      { project: randomUUID() },
      { idp: false },
      { region: "eu02" },
      { execution: area ? "hosted" : "private" },
    ])
      expect(await resolve(patch)).toBeUndefined();
    const query = vi.fn();
    const id = randomUUID();
    await svc.reserve(
      { query } as unknown as pg.PoolClient,
      binding,
      id,
      "verified@example.com",
    );
    const args = query.mock.calls[0]?.[1];
    expect(args[5].includes("verified@example.com")).toBe(false);
    expect(
      crypto.decrypt(args[5], binding.workspace, id, "namespace-v1").toString(),
    ).toBe("verified@example.com");
    expect(() =>
      crypto.decrypt(args[5], randomUUID(), id, "namespace-v1"),
    ).toThrow();
    expect(svc.details(binding.id, args[4])).toEqual({
      cluster: binding.cluster,
      endpoint: binding.endpoint,
      execution,
      region: binding.region,
      project: binding.project,
    });
  },
);
