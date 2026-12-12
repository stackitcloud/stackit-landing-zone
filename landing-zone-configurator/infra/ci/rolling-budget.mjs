// CF replaces replicas sequentially (max_in_flight: 1). API cold starts also
// verify retained runtimes/images before readiness; budget the complete rollout.
export function rollingDeploymentBudgetMs(component, replicas) {
  if (!["api", "ui"].includes(component) ||
      !Number.isSafeInteger(replicas) || replicas < 1)
    throw new Error("Invalid rolling deployment budget inputs");
  const minutesPerReplica = component === "api" ? 15 : 3;
  return Math.min(60, Math.max(20, Math.min(replicas, 20) * minutesPerReplica + 5)) * 60_000;
}
