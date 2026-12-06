import { z } from "zod";

export const applicationBudgetPeriodSchema = z.enum([
  "monthly",
  "yearly",
  "total",
]);
export type ApplicationBudgetPeriod = z.infer<
  typeof applicationBudgetPeriodSchema
>;
export const applicationBudgetRuleSchema = z.strictObject({
  limitCents: z.number().int().positive().max(1_000_000_000_000),
  action: z.enum(["notify", "restrict-growth"]),
});
export const applicationGovernancePolicySchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    currency: z.literal("EUR"),
    budgets: z.strictObject({
      monthly: applicationBudgetRuleSchema.optional(),
      yearly: applicationBudgetRuleSchema.optional(),
      total: applicationBudgetRuleSchema.optional(),
    }),
    lifetime: z
      .strictObject({
        durationHours: z.number().int().positive().max(876_000),
        action: z.enum(["notify", "retire-project"]),
      })
      .optional(),
  })
  .refine(
    (value) =>
      Object.keys(value.budgets).length > 0 || value.lifetime !== undefined,
    {
      message: "Configure at least one budget or a lifetime.",
    },
  );
export type ApplicationGovernancePolicy = z.infer<
  typeof applicationGovernancePolicySchema
>;

// Decimal cents, as returned by the Cost API. Never round each individual item
// or treat missing reports as zero spend.
export const applicationCostAmountSchema = z
  .string()
  .regex(/^-?(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,12})?$/);
export const applicationCostObservationSchema = z
  .strictObject({
    period: applicationBudgetPeriodSchema,
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
    chargeCents: applicationCostAmountSchema.nullable(),
    observedAt: z.iso.datetime({ offset: true }),
    coverage: z.enum(["complete", "pending", "unavailable"]),
  })
  .refine(
    (value) => (value.coverage === "complete") === (value.chargeCents !== null),
    { message: "Only complete reports contain an observed cost." },
  );
export type ApplicationCostObservation = z.infer<
  typeof applicationCostObservationSchema
>;

export const applicationGovernanceIncreaseSchema = z
  .strictObject({
    expectedRevision: z.number().int().nonnegative().max(2147483645),
    budgetLimits: z
      .strictObject({
        monthly: applicationBudgetRuleSchema.shape.limitCents.optional(),
        yearly: applicationBudgetRuleSchema.shape.limitCents.optional(),
        total: applicationBudgetRuleSchema.shape.limitCents.optional(),
      })
      .optional(),
    deadline: z.iso.datetime({ offset: true }).optional(),
    reason: z.string().trim().min(1).max(2000),
  })
  .refine(
    (value) =>
      Object.keys(value.budgetLimits ?? {}).length > 0 ||
      value.deadline !== undefined,
    {
      message: "Specify a new budget limit or deadline.",
    },
  );
export type ApplicationGovernanceIncrease = z.infer<
  typeof applicationGovernanceIncreaseSchema
>;
export const applicationGovernanceDecisionSchema = z.strictObject({
  expectedRevision: z.number().int().nonnegative().max(2147483645),
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().min(1).max(2000),
  confirm: z.literal(true),
});

export const applicationGovernanceRequestSchema = z.strictObject({
  id: z.uuid(),
  requestedBy: z.uuid(),
  requestedAt: z.iso.datetime({ offset: true }),
  change: applicationGovernanceIncreaseSchema,
  status: z.enum([
    "pending",
    "approved",
    "rejected",
    "withdrawn",
    "superseded",
  ]),
  decidedAt: z.iso.datetime({ offset: true }).nullable(),
  decidedBy: z.uuid().nullable(),
  decisionReason: z.string().nullable(),
});
export const applicationExpiryReasonSchema = z.enum([
  "project-compliance-lock",
  "project-deleting",
  "writers-unresolved",
  "scope-changed",
  "credentials-unavailable",
  "authority-changed",
  "preparation-window-exhausted",
]);
export const applicationGovernanceStateSchema = z.strictObject({
  instanceId: z.uuid(),
  policy: applicationGovernancePolicySchema.nullable(),
  revision: z.number().int().nonnegative().max(2147483646),
  startedAt: z.iso.datetime({ offset: true }).nullable(),
  deadline: z.iso.datetime({ offset: true }).nullable(),
  observations: z.array(applicationCostObservationSchema).max(3),
  requests: z.array(applicationGovernanceRequestSchema).max(100),
  canManage: z.boolean(),
  canRequest: z.boolean(),
  retirement: z
    .strictObject({
      id: z.uuid().nullable(),
      workerAvailable: z.boolean().optional(),
      canRetryPreparation: z.boolean().optional(),
      reason: applicationExpiryReasonSchema.optional(),
      status: z.enum([
        "armed",
        "preparing",
        "handed-off",
        "needs-attention",
        "completed",
        "paused",
      ]),
    })
    .nullable()
    .optional(),
});
export type ApplicationGovernanceState = z.infer<
  typeof applicationGovernanceStateSchema
>;
