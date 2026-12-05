import { randomUUID } from "node:crypto";
import type { RetirementAutomationSnapshot } from "@lzc/contracts";
import type pg from "pg";
import { describe, expect, it, vi } from "vitest";
import { ApplicationLifetimeRetirement } from "../apps/api/src/applications/lifetime-retirement.js";
import { CredentialError } from "../apps/api/src/credentials/profiles.js";

function fixture() {
  const claim = {
    id: randomUUID(),
    retirementId: randomUUID(),
    tenantId: randomUUID(),
    operatorId: randomUUID(),
    instanceId: randomUUID(),
    projectId: randomUUID(),
    revision: 0,
    credentialProfileId: randomUUID(),
  };
  const snapshot: RetirementAutomationSnapshot = {
    retirementId: claim.retirementId,
    generation: 1,
    organizationId: randomUUID(),
    controlGrantId: randomUUID(),
    scopes: [
      {
        id: randomUUID(),
        name: "Training",
        instanceId: claim.instanceId,
        stateVersion: "1",
        stateSha256: "a".repeat(64),
        lineage: randomUUID(),
        resources: [],
        phases: [
          {
            phase: "remove_application",
            sourceRevision: "b".repeat(40),
            providerLockSha256: "c".repeat(64),
            variablesSha256: "d".repeat(64),
          },
        ],
      },
    ],
  };
  const query = vi.fn().mockResolvedValue({ rows: [{ value: claim }] });
  const client = {
    query: vi.fn().mockResolvedValue({ rows: [] }),
    release: vi.fn(),
  };
  const pool = {
    query,
    connect: vi.fn().mockResolvedValue(client),
  } as unknown as pg.Pool;
  const prepare = vi.fn().mockResolvedValue({});
  const automationSnapshot = vi.fn().mockResolvedValue(snapshot);
  const worker = new ApplicationLifetimeRetirement(
    pool,
    { prepare },
    { automationSnapshot },
  );
  return {
    claim,
    snapshot,
    query,
    client,
    prepare,
    automationSnapshot,
    worker,
  };
}
describe("Scheduled application lifetime retirement", () => {
  it("prepares the exact project under a scoped lease and creates a fresh automation snapshot", async () => {
    const f = fixture();
    expect(await f.worker.tick()).toBe(true);
    expect(f.prepare).toHaveBeenCalledWith(
      expect.objectContaining({
        id: f.claim.id,
        userId: f.claim.operatorId,
        applicationExpiryLease: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      }),
      f.claim.retirementId,
      {
        generation: 1,
        credentialProfileId: f.claim.credentialProfileId,
        confirmStateHandoff: true,
        confirmCleanupPermissionsSurvive: true,
      },
    );
    expect(
      f.client.query.mock.calls.some(([sql]) =>
        String(sql).includes("application_expiry_approve_snapshot"),
      ),
    ).toBe(true);
    expect(
      f.client.query.mock.calls.some(([sql]) =>
        String(sql).includes("lzc_auth.sessions"),
      ),
    ).toBe(false);
  });
  it.each(["state_locked", "retirement_writers_unresolved"])(
    "waits for %s",
    async (code) => {
      const f = fixture();
      f.prepare.mockRejectedValue(new CredentialError(409, code));
      await f.worker.tick();
      expect(f.automationSnapshot).not.toHaveBeenCalled();
      expect(f.client.query).toHaveBeenCalledWith(
        expect.stringContaining("application_expiry_preparation_failed"),
        [f.claim.id, "writers-unresolved", true],
      );
    },
  );
  it("does not blindly retry missing permissions, unknown native outcomes or foreign scope", async () => {
    for (const [reason, result] of [
      [
        new CredentialError(403, "retirement_access_denied"),
        "credentials-unavailable",
      ],
      [new CredentialError(409, "retirement_backend_changed"), "scope-changed"],
      [new Error("unknown cloud outcome"), "preparation-failed"],
    ] as const) {
      const f = fixture();
      f.prepare.mockRejectedValue(reason);
      await f.worker.tick();
      expect(f.client.query).toHaveBeenCalledWith(
        expect.stringContaining("application_expiry_preparation_failed"),
        [f.claim.id, result, false],
      );
    }
    const f = fixture();
    f.snapshot.scopes[0]!.instanceId = randomUUID();
    await f.worker.tick();
    expect(
      f.client.query.mock.calls.some(([sql]) =>
        String(sql).includes("application_expiry_approve_snapshot"),
      ),
    ).toBe(false);
  });
  it("does nothing without a due, eligible project", async () => {
    const f = fixture();
    f.query.mockResolvedValue({ rows: [{ value: null }] });
    expect(await f.worker.tick()).toBe(false);
    expect(f.prepare).not.toHaveBeenCalled();
  });
});
