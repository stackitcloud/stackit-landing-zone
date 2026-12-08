import {
  federatedPlatformRevisions,
  retainedOpenTofuVersionSchema,
} from "@lzc/contracts";
import {
  retirementAdapterCommit,
  retirementProviderLockSha256,
} from "@lzc/contracts/recovery";
import type { PlanRunner } from "../plans/cloud-foundry.js";

/** Fresh infrastructure teardown plans can receive worker fixes without changing
 * their native engine, source or provider lock. Saved artifacts remain immutable. */
export function retirementPlanRunner(
  current: PlanRunner,
  original: PlanRunner,
  input: { saved: boolean; phase: string; revision: string; lock: string },
) {
  if (
    !input.saved &&
    ["remove_projects", "finalize_folders"].includes(input.phase) &&
    input.revision === retirementAdapterCommit &&
    input.lock === retirementProviderLockSha256 &&
    retainedOpenTofuVersionSchema.safeParse(original.engineVersion).success &&
    current.engineVersion === original.engineVersion &&
    current.retirementEnabled === true &&
    current.supportsRetirement?.(input.revision, input.phase) === true
  )
    return current;
  return original;
}

export function supportsRetirementFirewallPolicy(
  runner: PlanRunner,
  revision: string,
) {
  return (
    federatedPlatformRevisions.includes(revision) &&
    runner.firewallAccessEnabled === true &&
    runner.firewallPlansEnabled === true &&
    runner.supportsRetirement?.(revision, "private_workloads") === true
  );
}
