import { z } from "zod";
import { retirementJobPhaseSchema } from "./retirement.js";

export const retirementAutomationResourceSchema = z.strictObject({
  address: z.string().min(1).max(4096),
  type: z.string().min(1).max(256),
  provider: z.string().min(1).max(4096),
  id: z.string().min(1).max(4096).nullable(),
  selectors: z.record(z.string(), z.string()),
});
export const retirementAutomationSnapshotSchema = z
  .strictObject({
    retirementId: z.uuid(),
    generation: z.number().int().positive(),
    organizationId: z.uuid(),
    controlGrantId: z.uuid(),
    scopes: z
      .array(
        z.strictObject({
          id: z.uuid(),
          name: z.string(),
          instanceId: z.uuid().nullable(),
          stateVersion: z.string().regex(/^[1-9][0-9]*$/),
          stateSha256: z.string().regex(/^[a-f0-9]{64}$/),
          lineage: z.guid(),
          resources: z.array(retirementAutomationResourceSchema).max(20000),
          phases: z
            .array(
              z.strictObject({
                phase: retirementJobPhaseSchema,
                sourceRevision: z.string().regex(/^[a-f0-9]{40}$/),
                providerLockSha256: z.string().regex(/^[a-f0-9]{64}$/),
                variablesSha256: z.string().regex(/^[a-f0-9]{64}$/),
              }),
            )
            .min(1)
            .max(3),
        }),
      )
      .min(1)
      .max(2000),
  })
  .refine(
    (value) =>
      value.scopes.reduce(
        (count, scope) => count + scope.resources.length,
        0,
      ) <= 20000,
  );
export type RetirementAutomationSnapshot = z.infer<
  typeof retirementAutomationSnapshotSchema
>;
export const retirementAutomationSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum([
    "scheduled",
    "planning",
    "applying",
    "waiting",
    "completed",
    "failed",
    "revoked",
  ]),
  approvedAt: z.iso.datetime({ offset: true }),
  expiresAt: z.iso.datetime({ offset: true }),
  nextAttemptAt: z.iso.datetime({ offset: true }),
  purgeAttempts: z.number().int().nonnegative(),
  errorCode: z.string().nullable(),
  currentJobId: z.uuid().nullable(),
});
export const retirementAutomationReviewSchema = z.strictObject({
  canRetryCompletion: z.boolean().optional(),
  approval: retirementAutomationSchema.nullable(),
  snapshot: retirementAutomationSnapshotSchema.nullable(),
  snapshotSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
});
export const retirementAutomationApproveSchema = z.strictObject({
  generation: z.number().int().positive(),
  snapshotSha256: z.string().regex(/^[a-f0-9]{64}$/),
  confirmAutomaticRetirement: z.literal(true),
  confirmDestroyResources: z.literal(true),
  confirmDataRetentionReviewed: z.literal(true),
  confirmBucketContentsDeletion: z.literal(true),
});
