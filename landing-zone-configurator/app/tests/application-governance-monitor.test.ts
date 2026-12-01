import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import { describe, expect, it, vi } from "vitest";
import {
  ApplicationGovernanceMonitor,
  applicationGovernanceProject,
} from "../apps/api/src/applications/governance-monitor.js";
import { ArtifactCrypto } from "../apps/api/src/plans/crypto.js";

const instanceId = randomUUID(),
  projectId = randomUUID(),
  tenantId = randomUUID(),
  operatorId = randomUUID(),
  backendId = randomUUID();
const startedAt = "2026-11-30T12:00:00.000Z",
  now = "2026-12-02T08:00:00.000Z";
const lineage = randomUUID();
function state() {
  return {
    version: 4,
    lineage,
    serial: 1,
    resources: [
      {
        mode: "managed",
        type: "terraform_data",
        name: "contract",
        instances: [{ attributes: { input: instanceId } }],
      },
      {
        module: "module.application",
        mode: "managed",
        type: "stackit_resourcemanager_project",
        name: "this",
        instances: [
          { attributes: { project_id: projectId, creation_time: startedAt } },
        ],
      },
      {
        module: "module.application",
        mode: "managed",
        type: "stackit_network",
        name: "partial",
        instances: [{ status: "tainted", attributes: {} }],
      },
    ],
  };
}
function fixture(patch: Record<string, unknown> = {}) {
  const crypto = new ArtifactCrypto(randomBytes(32).toString("base64"));
  const keyId = randomUUID(),
    profileId = randomUUID();
  const descriptor = {
    endpoint: "https://object.storage.eu01.onstackit.cloud",
    region: "eu01",
    bucket: "test-state-bucket",
    key: `applications/${tenantId}/${instanceId}/terraform.tfstate`,
    useLockfile: true,
  };
  const context = {
    instanceId,
    tenantId,
    operatorId,
    revision: 0,
    projectId: null,
    startedAt: null,
    deadline: null,
    stateLineage: null,
    stateSerial: null,
    policy: {
      schemaVersion: 1,
      currency: "EUR",
      budgets: {
        monthly: { limitCents: 5000, action: "restrict-growth" },
        total: { limitCents: 10000, action: "notify" },
      },
    },
    organizationId: randomUUID(),
    credentialProfileId: profileId,
    credentialVersion: 1,
    credentialKeyId: keyId,
    serviceAccount: "test@sa.stackit.cloud",
    backendId,
    backendDescriptor: descriptor,
    backendCiphertext: crypto
      .encrypt(
        Buffer.from(
          JSON.stringify({
            accessKeyId: "test-access",
            secretAccessKey: "test-secret",
          }),
        ),
        tenantId,
        backendId,
        `backend:${backendId}`,
      )
      .toString("hex"),
    ...patch,
  };
  const query = vi
    .fn()
    .mockResolvedValueOnce({ rows: [{ context }] })
    .mockResolvedValue({ rows: [] });
  const key = {
    active: true,
    credentials: {
      kid: keyId,
      iss: "test@sa.stackit.cloud",
      sub: randomUUID(),
      aud: "https://service-account.api.stackit.cloud",
      privateKey: "unused in mocked cost adapter",
    },
  };
  const secrets = { get: vi.fn().mockResolvedValue({ version: 1, key }) };
  const backends = {
    read: vi.fn().mockResolvedValue({
      bytes: Buffer.from(JSON.stringify(state())),
      identity: "snapshot",
    }),
  };
  const costs = {
    read: vi.fn().mockResolvedValue({
      chargeCents: "123.456",
      observedAt: now,
      lastModified: null,
    }),
  };
  const monitor = new ApplicationGovernanceMonitor(
    { query } as unknown as pg.Pool,
    { crypto, secrets, backends, costs, now: () => new Date(now) },
  );
  return { monitor, query, secrets, backends, costs, context };
}

describe("Application governance observation", () => {
  it("recognizes the created project after a partial initial Apply", () => {
    expect(
      applicationGovernanceProject(
        Buffer.from(JSON.stringify(state())),
        instanceId,
      ),
    ).toEqual({ id: projectId, startedAt, lineage, serial: 1 });
  });
  it("rejects foreign, duplicate, deposed or malformed state identities", () => {
    for (const mutate of [
      (value: ReturnType<typeof state>) => {
        Object.assign(value.resources[0]!.instances[0]!.attributes, {
          input: randomUUID(),
        });
      },
      (value: ReturnType<typeof state>) => {
        value.resources.push(value.resources[1]!);
      },
      (value: ReturnType<typeof state>) => {
        Object.assign(value, { lineage: "not-a-lineage" });
      },
    ]) {
      const value = state();
      mutate(value);
      expect(() =>
        applicationGovernanceProject(
          Buffer.from(JSON.stringify(value)),
          instanceId,
        ),
      ).toThrow();
    }
  });
  it("reads only the exact instance state and UTC cost windows then publishes under the lease", async () => {
    const { monitor, query, costs, backends } = fixture();
    await monitor.tick();
    expect(backends.read).toHaveBeenCalledOnce();
    expect(costs.read).toHaveBeenCalledTimes(2);
    expect(costs.read.mock.calls[0]?.[0]).toMatchObject({
      projectId,
      from: "2026-12-01",
      through: "2026-12-01",
    });
    expect(costs.read.mock.calls[1]?.[0]).toMatchObject({
      projectId,
      from: "2026-11-30",
      through: "2026-12-01",
    });
    const result = query.mock.calls[1]?.[1];
    expect(result?.slice(0, 7)).toEqual([
      instanceId,
      expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      0,
      projectId,
      startedAt,
      lineage,
      1,
    ]);
    expect(JSON.parse(result?.[7] as string)).toHaveLength(2);
    expect(result?.[8]).toBe("observed");
  });
  it("cannot silently adopt a replacement project or reset its origin", async () => {
    const { monitor, costs, secrets, query } = fixture({
      projectId: randomUUID(),
    });
    await monitor.tick();
    expect(costs.read).not.toHaveBeenCalled();
    expect(secrets.get).not.toHaveBeenCalled();
    expect(query.mock.calls[1]?.[1]?.[8]).toBe("project-changed");
    expect(query.mock.calls[1]?.[1]?.[3]).toBe(null);
  });
  it("does not report zero when billing fails and still records the original project start", async () => {
    const { monitor, costs, query } = fixture();
    costs.read.mockRejectedValue(new Error("unavailable"));
    await monitor.tick();
    const result = query.mock.calls[1]?.[1];
    expect(result?.[4]).toBe(startedAt);
    expect(JSON.parse(result?.[7] as string)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ coverage: "unavailable", chargeCents: null }),
      ]),
    );
    expect(result?.[8]).toBe("cost-unavailable");
  });
  it("does not release billing credentials before project creation", async () => {
    const { monitor, backends, costs, secrets, query } = fixture();
    backends.read.mockResolvedValueOnce(null);
    await monitor.tick();
    expect(secrets.get).not.toHaveBeenCalled();
    expect(costs.read).not.toHaveBeenCalled();
    expect(query.mock.calls[1]?.[1]?.[8]).toBe("state-pending");
  });
});
