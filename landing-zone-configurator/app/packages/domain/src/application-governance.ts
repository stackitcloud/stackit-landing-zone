import {
  type ApplicationBudgetPeriod,
  type ApplicationCostObservation,
  type ApplicationGovernanceIncrease,
  type ApplicationGovernancePolicy,
  applicationCostObservationSchema,
  applicationGovernanceIncreaseSchema,
  applicationGovernancePolicySchema,
} from "@lzc/contracts";

const periods = ["monthly", "yearly", "total"] as const;
const scale = 1_000_000_000_000n;
export function applicationBudgetEuroToCents(value: string): number {
  if (!/^(?:0|[1-9][0-9]{0,10})(?:\.[0-9]{1,2})?$/.test(value))
    throw new Error("invalid_application_budget_amount");
  const [whole = "0", fraction = ""] = value.split(".");
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (amount < 1n || amount > 1_000_000_000_000n)
    throw new Error("invalid_application_budget_amount");
  return Number(amount);
}
function cents(value: string): bigint {
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = (negative ? value.slice(1) : value).split(".");
  const amount = BigInt(whole!) * scale + BigInt(fraction.padEnd(12, "0"));
  return negative ? -amount : amount;
}
function timestamp(value: string): number {
  const result = Date.parse(value);
  if (!Number.isFinite(result))
    throw new Error("Invalid governance timestamp.");
  return result;
}

export function applicationBudgetWindow(
  period: ApplicationBudgetPeriod,
  startedAt: string,
  now: string,
) {
  const start = timestamp(startedAt);
  const creationDay = new Date(start);
  const billingStart = Date.UTC(
    creationDay.getUTCFullYear(),
    creationDay.getUTCMonth(),
    creationDay.getUTCDate(),
  );
  const instant = new Date(timestamp(now));
  const calendarStart =
    period === "monthly"
      ? Date.UTC(instant.getUTCFullYear(), instant.getUTCMonth(), 1)
      : period === "yearly"
        ? Date.UTC(instant.getUTCFullYear(), 0, 1)
        : start;
  return {
    from: new Date(
      Math.max(billingStart, period === "total" ? billingStart : calendarStart),
    ).toISOString(),
    to: instant.toISOString(),
  };
}

// Yesterday is reportable only after 07:30 UTC. This is a reporting boundary,
// not a claim that the current day's costs are zero.
export function applicationCostReportableThrough(now: string): string {
  const instant = new Date(timestamp(now));
  const midnight = Date.UTC(
    instant.getUTCFullYear(),
    instant.getUTCMonth(),
    instant.getUTCDate(),
  );
  const available = instant.getUTCHours() * 60 + instant.getUTCMinutes() >= 450;
  return new Date(midnight - (available ? 0 : 86_400_000)).toISOString();
}

export function evaluateApplicationGovernance(input: {
  policy: ApplicationGovernancePolicy;
  startedAt: string | null;
  deadline?: string | null;
  now: string;
  observations: ApplicationCostObservation[];
}) {
  const policy = applicationGovernancePolicySchema.parse(input.policy);
  const now = timestamp(input.now);
  const observations = input.observations.map((value) =>
    applicationCostObservationSchema.parse(value),
  );
  const reportableThrough = timestamp(
    applicationCostReportableThrough(input.now),
  );
  const budgets = periods.flatMap((period) => {
    const rule = policy.budgets[period];
    if (!rule) return [];
    const window = input.startedAt
      ? applicationBudgetWindow(period, input.startedAt, input.now)
      : null;
    const reportTo = window
      ? Math.max(timestamp(window.from), reportableThrough)
      : null;
    // Exactly one aggregate per requested window; never sum overlapping snapshots.
    const observation = window
      ? observations
          .filter(
            (item) =>
              item.period === period &&
              timestamp(item.from) === timestamp(window.from) &&
              timestamp(item.to) === reportTo &&
              timestamp(item.observedAt) <= now,
          )
          .sort((a, b) => timestamp(b.observedAt) - timestamp(a.observedAt))[0]
      : undefined;
    const pending =
      input.startedAt === null ||
      (window !== null && timestamp(window.from) >= reportableThrough);
    const complete =
      !pending &&
      observation?.coverage === "complete" &&
      now - timestamp(observation.observedAt) <= 86_400_000;
    const rawAmount = complete ? observation.chargeCents : null;
    const amount = rawAmount === null ? null : cents(rawAmount);
    const reached =
      amount !== null && amount >= BigInt(rule.limitCents) * scale;
    return [
      {
        period,
        limitCents: rule.limitCents,
        action: rule.action,
        chargeCents: complete ? observation.chargeCents : null,
        coverage: pending
          ? ("pending" as const)
          : complete
            ? ("complete" as const)
            : ("unavailable" as const),
        reached,
        growthBlocked:
          rule.action === "restrict-growth" &&
          !pending &&
          (!complete || reached),
        // Fractional, negative adjustment and overrun text remain available separately.
        progress:
          amount === null
            ? null
            : Math.max(
                0,
                Math.min(
                  1,
                  Number(amount) / Number(BigInt(rule.limitCents) * scale),
                ),
              ),
        from: window?.from ?? null,
        through: observation?.to ?? null,
        observedAt: observation?.observedAt ?? null,
      },
    ];
  });
  const deadline =
    policy.lifetime && input.startedAt
      ? (input.deadline ??
        new Date(
          timestamp(input.startedAt) +
            policy.lifetime.durationHours * 3_600_000,
        ).toISOString())
      : null;
  const expired = deadline !== null && now >= timestamp(deadline);
  const lifetime = policy.lifetime
    ? {
        startedAt: input.startedAt,
        deadline,
        action: policy.lifetime.action,
        expired,
        progress:
          deadline && input.startedAt
            ? Math.max(
                0,
                Math.min(
                  1,
                  (now - timestamp(input.startedAt)) /
                    (timestamp(deadline) - timestamp(input.startedAt)),
                ),
              )
            : null,
      }
    : null;
  return {
    budgets,
    lifetime,
    growthBlocked:
      budgets.some((value) => value.growthBlocked) ||
      (expired && policy.lifetime?.action === "retire-project"),
    retirementDue: expired && policy.lifetime?.action === "retire-project",
  };
}

export function increaseApplicationGovernance(input: {
  policy: ApplicationGovernancePolicy;
  startedAt: string | null;
  deadline: string | null;
  revision: number;
  request: ApplicationGovernanceIncrease;
}) {
  const policy = applicationGovernancePolicySchema.parse(
    structuredClone(input.policy),
  );
  const request = applicationGovernanceIncreaseSchema.parse(input.request);
  if (request.expectedRevision !== input.revision)
    throw new Error("application_governance_changed");
  for (const period of periods) {
    const limit = request.budgetLimits?.[period];
    if (limit === undefined) continue;
    const current = policy.budgets[period];
    if (!current || limit <= current.limitCents)
      throw new Error("application_governance_increase_required");
    current.limitCents = limit;
  }
  if (request.deadline !== undefined) {
    if (!policy.lifetime || !input.startedAt)
      throw new Error("application_lifetime_not_started");
    const current =
      input.deadline ??
      new Date(
        timestamp(input.startedAt) + policy.lifetime.durationHours * 3_600_000,
      ).toISOString();
    if (timestamp(request.deadline) <= timestamp(current))
      throw new Error("application_governance_increase_required");
  }
  return {
    policy,
    deadline: request.deadline ?? input.deadline,
    revision: input.revision + 1,
  };
}
