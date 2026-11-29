import { randomUUID } from "node:crypto";
import type { RetirementAutomationSnapshot } from "@lzc/contracts";
import type pg from "pg";
import { expect, it, vi } from "vitest";
import { RetirementAutomation } from "../apps/api/src/retirements/automation.js";

const ids = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
] as const;
function fixture(
  options: {
    phase?: string;
    job?: Record<string, unknown> | null;
    removedAt?: Date | null;
    attempts?: number;
    error?: Error;
  } = {},
) {
  const phase = options.phase ?? "remove_projects";
  const scope = {
    id: ids[5],
    name: "Platform",
    instanceId: null,
    stage: phase,
    stateVersion: "1",
    canPlan: true,
  };
  const snapshot: RetirementAutomationSnapshot = {
    retirementId: ids[1],
    generation: 1,
    organizationId: ids[6],
    controlGrantId: ids[7],
    scopes: [
      {
        id: ids[5],
        name: "Platform",
        instanceId: null,
        stateVersion: "1",
        stateSha256: "a".repeat(64),
        lineage: ids[8],
        resources: [],
        phases: [
          {
            phase: "remove_projects",
            sourceRevision: "a".repeat(40),
            providerLockSha256: "a".repeat(64),
            variablesSha256: "a".repeat(64),
          },
        ],
      },
    ],
  };
  const approval = {
    id: ids[0],
    retirement_id: ids[1],
    tenant_id: ids[2],
    operator_id: ids[3],
    generation: 1,
    snapshot,
    purge_attempts: options.attempts ?? 0,
    expires_at: new Date(Date.now() + 86400000),
  };
  const context = {
    approval,
    review: {
      retirementId: ids[1],
      generation: 1,
      hasHandoff: true,
      prepared: true,
      canPrepare: false,
      scopes: [scope],
      jobs: [],
    },
    lastProjectRemoval: options.removedAt ?? null,
    job: options.job ?? null,
  };
  const calls: Array<{ sql: string; args?: unknown[] | undefined }> = [];
  const query = vi.fn(async (sql: string, args?: unknown[] | undefined) => {
    calls.push({ sql, args });
    if (sql.includes("retirement_automation_claim"))
      return { rows: [{ value: approval }] };
    if (sql.includes("retirement_automation_context"))
      return { rows: [{ value: context }] };
    return { rows: [] };
  });
  const pool = {
    query,
    connect: async () => ({ query, release: vi.fn() }),
  } as unknown as pg.Pool;
  const execution = {
    automationSnapshot: vi.fn(),
    assertAutomationScope: vi.fn(async () => {
      if (options.error) throw options.error;
    }),
    review: vi.fn(),
    plan: vi.fn(async () => ({ id: randomUUID() })),
    apply: vi.fn(async () => ({ id: randomUUID() })),
    inspect: vi.fn(),
  };
  const progress = () =>
    calls
      .filter((c) => c.sql.includes("retirement_automation_progress"))
      .map((c) => c.args!);
  return {
    service: new RetirementAutomation(pool, execution),
    execution,
    context,
    progress,
  };
}
it("starts a fresh Plan through the existing broker only after scope validation", async () => {
  const f = fixture();
  await f.service.tick();
  expect(f.execution.assertAutomationScope).toHaveBeenCalledOnce();
  expect(f.execution.plan).toHaveBeenCalledWith(
    expect.objectContaining({ approvalId: ids[0] }),
    ids[1],
    { generation: 1, scopeId: ids[5] },
  );
  expect(f.execution.apply).not.toHaveBeenCalled();
});
it("waits seven days from actual project-removal completion before folder planning", async () => {
  const removedAt = new Date(Date.now() - 86400000),
    f = fixture({ phase: "finalize_folders", removedAt });
  await f.service.tick();
  expect(f.execution.plan).not.toHaveBeenCalled();
  expect(f.progress()[0]!.slice(1, 3)).toEqual([
    "waiting",
    new Date(removedAt.getTime() + 7 * 86400000),
  ]);
});
it("does not guess a missing project-removal date", async () => {
  const f = fixture({ phase: "finalize_folders" });
  await f.service.tick();
  expect(f.execution.plan).not.toHaveBeenCalled();
  expect(f.progress()[0]![3]).toBe(
    "retirement_automation_purge_date_unverified",
  );
});
it("stops on changed resource scope without starting a native job", async () => {
  const f = fixture({ error: Error("retirement_automation_scope_changed") });
  await f.service.tick();
  expect(f.execution.plan).not.toHaveBeenCalled();
  expect(f.progress()[0]![1]).toBe("failed");
});
const job = (extra: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  scope_id: ids[5],
  automation_id: ids[0],
  status: "failed",
  native_status: "failed",
  operation: "apply",
  phase: "finalize_folders",
  artifact_sha256: null,
  expires_at: new Date(),
  stopped_at: new Date(),
  result: { errorCode: "retirement_folder_purge_pending" },
  ...extra,
});
it("retries only a settled native folder-purge conflict, at most eight attempts", async () => {
  const f = fixture({ phase: "finalize_folders", job: job(), attempts: 1 });
  await f.service.tick();
  expect(f.progress()[0]![1]).toBe("waiting");
  expect((f.progress()[0]![2] as Date).getTime()).toBeGreaterThan(
    Date.now() + 86300000,
  );
  const exhausted = fixture({
    phase: "finalize_folders",
    job: job(),
    attempts: 8,
  });
  await exhausted.service.tick();
  expect(exhausted.progress()[0]![1]).toBe("failed");
  const unknown = fixture({
    job: job({ result: { errorCode: "retirement_apply_outcome_unconfirmed" } }),
  });
  await unknown.service.tick();
  expect(unknown.progress()[0]![1]).toBe("failed");
});
it("never resubmits an active Apply while its native outcome is pending", async () => {
  const f = fixture({
    job: job({
      status: "applying",
      native_status: null,
      expires_at: new Date(Date.now() + 300000),
      stopped_at: null,
    }),
  });
  await f.service.tick();
  expect(f.execution.plan).not.toHaveBeenCalled();
  expect(f.execution.apply).not.toHaveBeenCalled();
  expect(f.execution.inspect).not.toHaveBeenCalled();
});
it("automatically applies only a settled successful saved Plan with renewed scope check", async () => {
  const f = fixture({
    job: job({
      status: "succeeded",
      native_status: "succeeded",
      operation: "plan",
      artifact_sha256: "a".repeat(64),
    }),
  });
  await f.service.tick();
  expect(f.execution.apply).toHaveBeenCalledWith(
    expect.objectContaining({ approvalId: ids[0] }),
    ids[1],
    expect.any(String),
    expect.objectContaining({
      artifactSha256: "a".repeat(64),
      confirmBucketContentsDeletion: true,
    }),
  );
});
it("completes only when every scope is complete", async () => {
  const f = fixture({ phase: "complete" });
  await f.service.tick();
  expect(f.execution.plan).not.toHaveBeenCalled();
  expect(f.progress()[0]![1]).toBe("completed");
});
