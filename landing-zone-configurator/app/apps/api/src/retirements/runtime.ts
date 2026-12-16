import {
  federatedPlatformRevisions,
  firewallStateAppliances,
  retainedOpenTofuVersionSchema,
} from "@lzc/contracts";
import {
  type RetirementInventory,
  retirementAdapterCommit,
  retirementPrivateTargets,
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
  runner: Pick<
    PlanRunner,
    "firewallAccessEnabled" | "firewallPlansEnabled" | "supportsRetirement"
  >,
  revision: string,
) {
  return (
    federatedPlatformRevisions.includes(revision) &&
    runner.firewallAccessEnabled === true &&
    runner.firewallPlansEnabled === true &&
    runner.supportsRetirement?.(revision, "private_workloads") === true
  );
}

/** Public, reviewed OPNsense peers use the existing one-job access relay.
 * Other private control planes still require customer-side execution. */
export function supportsHostedRetirementPrivateTargets(
  runner: Parameters<typeof supportsRetirementFirewallPolicy>[0],
  revision: string,
  inventory: RetirementInventory,
  state: unknown,
  application = false,
) {
  const targets = new Set(retirementPrivateTargets(inventory));
  const resources = inventory.resources.filter((r) => targets.has(r.address));
  const firewall = resources.filter(
    (r) => !/\/(?:vault|grafana)"\]/.test(r.provider),
  );
  if (!firewall.length) return true;
  if (application || !supportsRetirementFirewallPolicy(runner, revision))
    return false;
  const peers = firewallStateAppliances(state);
  if (
    !peers.some((p) => p.policy) ||
    peers.filter((p) => p.primary).length !== 1 ||
    peers.length > 2 ||
    new Set(peers.map((p) => p.endpoint)).size !== peers.length
  )
    return false;
  return firewall.every(
    (r) =>
      (r.address.startsWith("module.firewall_config[0].") &&
        r.type.startsWith("opnsense_") &&
        /^provider\["registry\.opentofu\.org\/browningluke\/opnsense"\]$/.test(
          r.provider,
        )) ||
      (r.address === "module.firewall_config[0].terraform_data.ha_sync[0]" &&
        r.type === "terraform_data" &&
        /^provider\["(?:terraform|opentofu)\.io\/builtin\/terraform"\]$/.test(
          r.provider,
        )),
  );
}

// Historical packages may prove a stop even after their execution was retired.
// Unknown packages still require the current driver's strict CF evidence.
export async function applicationWriterStopped(
  current: PlanRunner | undefined,
  retained: readonly PlanRunner[],
  jobId: string,
  appId: string,
  packageId: string,
): Promise<boolean> {
  const driver = current?.supportsArtifact?.(packageId)
    ? current
    : (retained.find((candidate) => candidate.supportsArtifact?.(packageId)) ??
      current);
  if (!driver?.isStopped) return false;
  return driver
    .isStopped(jobId, appId, packageId, "historical-writer")
    .catch(() => false);
}
