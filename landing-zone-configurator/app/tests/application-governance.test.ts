import {
  type ApplicationCostObservation,
  type ApplicationGovernancePolicy,
  applicationGovernancePolicySchema,
} from "@lzc/contracts";
import {
  applicationBudgetWindow,
  applicationCostReportableThrough,
  evaluateApplicationGovernance,
  increaseApplicationGovernance,
} from "@lzc/domain";
import { describe, expect, it } from "vitest";

const policy: ApplicationGovernancePolicy = {
  schemaVersion: 1,
  currency: "EUR",
  budgets: {
    monthly: { limitCents: 10000, action: "restrict-growth" },
  },
  lifetime: { durationHours: 24, action: "retire-project" },
};
const startedAt = "2026-11-30T12:00:00.000Z";
const now = "2026-12-01T08:00:00.000Z";
const observation: ApplicationCostObservation = {
  period: "monthly",
  from: "2026-12-01T00:00:00.000Z",
  to: "2026-12-02T00:00:00.000Z",
  chargeCents: "10000",
  coverage: "complete",
  observedAt: "2026-12-02T08:00:00.000Z",
};
function evaluate(
  chargeCents: string,
  extra: Partial<ApplicationCostObservation> = {},
) {
  return evaluateApplicationGovernance({
    policy: { ...policy, lifetime: undefined },
    startedAt,
    now: "2026-12-02T08:00:00.000Z",
    observations: [
      {
        ...observation,
        chargeCents:
          extra.coverage && extra.coverage !== "complete" ? null : chargeCents,
        ...extra,
      },
    ],
  });
}
describe("Application budgets and lifetime", () => {
  it("rejects floating limits, unknown enforcement actions and injected fields", () => {
    for (const limitCents of [0, -1, 0.1, Infinity, "100", 1e15]) {
      expect(
        applicationGovernancePolicySchema.safeParse({
          ...policy,
          budgets: { monthly: { limitCents, action: "notify" } },
        }).success,
      ).toBe(false);
    }
    expect(
      applicationGovernancePolicySchema.safeParse({
        ...policy,
        currency: "USD",
      }).success,
    ).toBe(false);
    expect(
      applicationGovernancePolicySchema.safeParse({
        ...policy,
        tenantId: "injected",
      }).success,
    ).toBe(false);
    expect(
      applicationGovernancePolicySchema.safeParse({
        ...policy,
        lifetime: undefined,
        budgets: {},
      }).success,
    ).toBe(false);
  });
  it("compares fractional cents exactly at the boundary without per-item rounding", () => {
    expect(evaluate("9999.999999999999").growthBlocked).toBe(false);
    expect(evaluate("10000").growthBlocked).toBe(true);
    expect(evaluate("10000.000000000001").growthBlocked).toBe(true);
    expect(evaluate("13000").budgets[0]).toMatchObject({
      chargeCents: "13000",
      progress: 1,
    });
    expect(evaluate("-1.25").budgets[0]).toMatchObject({
      progress: 0,
      reached: false,
    });
  });
  it("does not report missing, stale, future or wrong-window costs as zero", () => {
    for (const patch of [
      { coverage: "unavailable" as const },
      { observedAt: "2026-11-30T08:00:00.000Z" },
      { observedAt: "2026-12-03T08:00:00.000Z" },
      { from: "2026-11-01T00:00:00.000Z" },
    ]) {
      expect(evaluate("0", patch)).toMatchObject({
        growthBlocked: true,
        budgets: [{ chargeCents: null, coverage: "unavailable" }],
      });
    }
  });
  it("treats a new billing period as pending until the first reportable day", () => {
    expect(
      evaluateApplicationGovernance({
        policy,
        startedAt,
        now,
        observations: [],
      }).budgets[0],
    ).toMatchObject({ coverage: "pending", chargeCents: null });
    expect(applicationCostReportableThrough("2026-12-01T07:29:59.000Z")).toBe(
      "2026-11-30T00:00:00.000Z",
    );
    expect(applicationCostReportableThrough("2026-12-01T07:30:00.000Z")).toBe(
      "2026-12-01T00:00:00.000Z",
    );
  });
  it("uses UTC calendar windows, including all costs on the creation day", () => {
    expect(applicationBudgetWindow("total", startedAt, now).from).toBe(
      "2026-11-30T00:00:00.000Z",
    );
    expect(applicationBudgetWindow("monthly", startedAt, now).from).toBe(
      "2026-12-01T00:00:00.000Z",
    );
    expect(applicationBudgetWindow("yearly", startedAt, now).from).toBe(
      "2026-11-30T00:00:00.000Z",
    );
  });
  it("does not turn notify-only into an execution or deletion prohibition", () => {
    const result = evaluateApplicationGovernance({
      policy: {
        ...policy,
        budgets: { monthly: { limitCents: 1, action: "notify" } },
        lifetime: { durationHours: 1, action: "notify" },
      },
      startedAt,
      now,
      observations: [],
    });
    expect(result.growthBlocked).toBe(false);
    expect(result.retirementDue).toBe(false);
    expect(result.lifetime?.expired).toBe(true);
  });
  it("expires at equality and does not start a lifetime at order time", () => {
    expect(
      evaluateApplicationGovernance({
        policy,
        startedAt: null,
        now,
        observations: [],
      }).lifetime?.deadline,
    ).toBe(null);
    expect(
      evaluateApplicationGovernance({
        policy,
        startedAt,
        now: "2026-12-01T12:00:00.000Z",
        observations: [],
      }).retirementDue,
    ).toBe(true);
  });
  it("extends one instance without resetting its origin or weakening another budget", () => {
    const result = increaseApplicationGovernance({
      policy,
      startedAt,
      deadline: null,
      revision: 3,
      request: {
        expectedRevision: 3,
        budgetLimits: { monthly: 20000 },
        deadline: "2026-12-03T12:00:00.000Z",
        reason: "Training continues",
      },
    });
    expect(result.policy.budgets.monthly?.limitCents).toBe(20000);
    expect(policy.budgets.monthly?.limitCents).toBe(10000);
    expect(result.revision).toBe(4);
    expect(
      evaluateApplicationGovernance({
        policy: result.policy,
        startedAt,
        deadline: result.deadline,
        now,
        observations: [],
      }).lifetime?.startedAt,
    ).toBe(startedAt);
    expect(() =>
      increaseApplicationGovernance({
        policy,
        startedAt,
        deadline: null,
        revision: 4,
        request: {
          expectedRevision: 3,
          budgetLimits: { monthly: 20000 },
          reason: "Stale",
        },
      }),
    ).toThrow("application_governance_changed");
    expect(() =>
      increaseApplicationGovernance({
        policy,
        startedAt,
        deadline: null,
        revision: 3,
        request: {
          expectedRevision: 3,
          budgetLimits: { total: 20000 },
          reason: "Not configured",
        },
      }),
    ).toThrow("application_governance_increase_required");
  });
});
