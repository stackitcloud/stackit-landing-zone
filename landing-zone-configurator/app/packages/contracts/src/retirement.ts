import { z } from "zod";
export const retirementOutputSchema = z.strictObject({
  text: z
    .string()
    .refine(
      (text) => new TextEncoder().encode(text).byteLength <= 2 * 1024 * 1024,
    ),
  truncated: z.boolean(),
});
export const retirementPlanFailureCodeSchema = z.enum([
  "retirement_worker_configuration_invalid",
  "retirement_input_invalid",
  "retirement_network_inspection_failed",
  "retirement_backend_invalid",
  "retirement_artifact_invalid",
  "retirement_artifact_inspection_failed",
  "retirement_artifact_inspection_busy",
  "retirement_artifact_inspection_integrity_failed",
  "retirement_artifact_inspection_prepare_failed",
  "retirement_artifact_inspection_init_failed",
  "retirement_artifact_inspection_show_failed",
  "retirement_artifact_inspection_disk_failed",
  "retirement_artifact_inspection_permission_failed",
  "retirement_artifact_inspection_providers_failed",
  "retirement_artifact_inspection_schema_failed",
  "retirement_artifact_inspection_engine_failed",
  "retirement_artifact_inspection_timeout_failed",
  "retirement_artifact_inspection_output_failed",
  "retirement_artifact_inspection_json_failed",
  "retirement_artifact_inspection_terminated_failed",
  "retirement_artifact_verification_failed",
  "retirement_artifact_changed",
  "retirement_artifact_persistence_failed",
  "retirement_source_unavailable",
  "retirement_package_invalid",
  "retirement_provider_lock_changed",
  "retirement_engine_changed",
  "retirement_state_changed",
  "retirement_backend_read_failed",
  "retirement_timed_out",
  "retirement_native_start_failed",
  "retirement_version_failed",
  "retirement_init_failed",
  "retirement_before_failed",
  "retirement_validate_failed",
  "retirement_plan_failed",
  "retirement_show_failed",
  "retirement_private_cleanup_empty",
  "retirement_broker_failed",
  "retirement_native_output_invalid",
]);

export const retirementCredentialProjectRequestSchema = z.strictObject({
  generation: z.number().int().positive().refine(Number.isSafeInteger),
  credentialProfileId: z.uuid(),
});
export const retirementCredentialProjectSchema = z.strictObject({
  credentialProfileId: z.uuid(),
  projectId: z.uuid(),
  name: z.string().min(1).max(256),
});

export const retirementPhaseSchema = z.enum([
  "RETIRING",
  "DRAINING",
  "PREPARED",
  "TEARING_DOWN",
  "WAITING_FOR_PURGE",
  "FINALIZING",
  "COMPLETE",
  "PAUSED",
  "NEEDS_ATTENTION",
  "CANCELLED",
]);
export const retirementStartSchema = z.strictObject({
  stateKey: z.string().min(1).max(1024),
  reason: z.string().trim().min(1).max(1000),
  notBefore: z.iso.datetime({ offset: true }).optional(),
  confirmRetirement: z.literal(true),
});
export const retirementMutationSchema = z.strictObject({
  generation: z.number().int().positive().refine(Number.isSafeInteger),
  action: z.enum(["pause", "resume", "cancel", "inspect", "reschedule"]),
  notBefore: z.iso.datetime({ offset: true }).optional(),
});
export const retirementSchema = z.strictObject({
  id: z.uuid(),
  stateKey: z.string(),
  name: z.string().min(1).max(256),
  organizationId: z.uuid(),
  phase: retirementPhaseSchema,
  generation: z.number().int().positive().refine(Number.isSafeInteger),
  reason: z.string(),
  notBefore: z.iso.datetime({ offset: true }),
  createdAt: z.iso.datetime({ offset: true }),
  createdBy: z.uuid(),
  canCancel: z.boolean().optional(),
  applications: z.array(
    z.strictObject({
      id: z.uuid(),
      name: z.string(),
      requestedBy: z.uuid(),
    }),
  ),
  blockers: z.array(z.string()),
});
export type Retirement = z.infer<typeof retirementSchema>;

export const retirementCandidateSchema = z.strictObject({
  privateCleanup: z
    .array(
      z.strictObject({
        cluster: z.string(),
        namespace: z.string().optional(),
        target: z.uuid(),
      }),
    )
    .optional(),
  privateUnavailable: z.boolean().optional(),
  stateKey: z.string(),
  name: z.string(),
  applicationCount: z.number().int().nonnegative(),
});

export const retirementJobPhaseSchema = z.enum([
  "private_workloads",
  "remove_application",
  "remove_projects",
  "finalize_folders",
]);
export const retirementExecutionReviewSchema = z.strictObject({
  retirementId: z.uuid(),
  generation: z.number().int().positive().refine(Number.isSafeInteger),
  hasHandoff: z.boolean(),
  prepared: z.boolean(),
  canPrepare: z.boolean(),
  scopes: z.array(
    z.strictObject({
      id: z.uuid(),
      name: z.string(),
      instanceId: z.uuid().nullable(),
      stage: z.enum([...retirementJobPhaseSchema.options, "complete"]),
      stateVersion: z.string(),
      canPlan: z.boolean(),
    }),
  ),
  jobs: z.array(
    z.strictObject({
      id: z.uuid(),
      scopeId: z.uuid(),
      operatorId: z.uuid(),
      generation: z.number().int().positive(),
      operation: z.enum(["plan", "apply"]),
      phase: retirementJobPhaseSchema,
      status: z.enum([
        "starting",
        "initializing",
        "validating",
        "planning",
        "applying",
        "succeeded",
        "failed",
        "recovery_required",
      ]),
      nativeStatus: z.enum(["succeeded", "failed"]).nullable(),
      createdAt: z.iso.datetime({ offset: true }),
      sourceRevision: z.string(),
      providerLockSha256: z.string(),
      artifactSha256: z.string().nullable(),
      deleteCount: z.number().int().nonnegative(),
      canApply: z.boolean(),
      canInspect: z.boolean(),
      recoveryAvailable: z.boolean(),
      recoveryPending: z.boolean(),
      errorCode: z.string().nullable(),
    }),
  ),
});
export type RetirementExecutionReview = z.infer<
  typeof retirementExecutionReviewSchema
>;
export const retirementPlanRequestSchema = z.strictObject({
  generation: z.number().int().positive().refine(Number.isSafeInteger),
  scopeId: z.uuid(),
});
export const retirementApplyRequestSchema = z.strictObject({
  generation: z.number().int().positive().refine(Number.isSafeInteger),
  artifactSha256: z.string().regex(/^[a-f0-9]{64}$/),
  confirmDestroyResources: z.literal(true),
  confirmDataRetentionReviewed: z.literal(true),
  confirmBucketContentsDeletion: z.literal(true).optional(),
});
export const retirementInspectSchema = z.strictObject({
  generation: z.number().int().positive().refine(Number.isSafeInteger),
});
