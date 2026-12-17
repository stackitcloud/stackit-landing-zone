import { t } from "../i18n";

export type PlatformStep = "overview" | "editor" | "plan" | "apply" | "retire";
type Run = {
  operation?: string;
  status: string;
  preparationId: string;
  finishedAt?: string;
  createdAt?: string;
  applyAllowed?: boolean;
  expiresAt?: string;
};
type Preparation = {
  id: string;
  manifest?: { source?: { configurationId?: string; revision?: number } };
};
type Retirement = { stateKey: string; phase: string; createdAt: string };
type Activity = {
  runs: Run[];
  preparations: Preparation[];
  retirements: Retirement[];
};
export async function platformActivity(
  signal: AbortSignal,
  tenant: string,
): Promise<Activity> {
  const [prepared, planned, retirements] = await Promise.all([
    fetch("/api/v1/preparations", { signal }),
    fetch("/api/v1/plans", { signal }),
    fetch("/api/v1/retirements", {
      signal,
      headers: { "x-lzc-tenant": tenant },
    })
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
  ]);
  if (!prepared.ok || !planned.ok) throw Error("activity_unavailable");
  const { preparations } = await prepared.json(),
    { runs } = await planned.json();
  if (!Array.isArray(preparations) || !Array.isArray(runs))
    throw Error("activity_unavailable");
  return {
    runs,
    preparations,
    retirements: Array.isArray(retirements) ? retirements : [],
  };
}

export function platformStatus(
  item: { id: string; revision: number; stateKeys?: string[] },
  activity: Activity | null,
): { step: PlatformStep; label: string; appliedAt?: string | undefined } {
  if (!activity)
    return { step: "editor", label: t("Ausführungsstatus nicht verfügbar") };
  const sources = new Map(
    activity.preparations
      .filter((p) => p.manifest?.source?.configurationId === item.id)
      .map((p) => [p.id, p.manifest?.source]),
  );
  // The runs API returns the newest execution first.
  const runs = activity.runs.filter((r) => sources.has(r.preparationId));
  const appliedAt = runs.find(
    (r) => r.operation === "apply" && r.status === "succeeded",
  )?.finishedAt;
  const retirement = activity.retirements
    .filter(
      (r) => item.stateKeys?.includes(r.stateKey) && r.phase !== "CANCELLED",
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  const run = runs[0];
  if (
    retirement &&
    (retirement.phase !== "COMPLETE" ||
      !run?.createdAt ||
      Date.parse(retirement.createdAt) > Date.parse(run.createdAt))
  )
    return {
      step: "retire",
      label: t(
        retirement.phase === "COMPLETE" ? "Stillgelegt" : "Rückbau läuft",
      ),
      appliedAt,
    };
  if (!run) return { step: "editor", label: t("Noch keine eigene Ausführung") };
  const apply = run.operation === "apply";
  const labels: Record<string, string> = {
    starting: "Ausführung startet",
    initializing: "Initialisierung",
    validating: "Validierung",
    planning: "Plan läuft",
    applying: "Apply läuft",
    cancelled: "Abgebrochen",
    succeeded: apply ? "Apply abgeschlossen" : "Plan abgeschlossen",
    failed: apply ? "Apply fehlgeschlagen" : "Plan fehlgeschlagen",
    recovery_required: "Wiederherstellung erforderlich",
  };
  const revision = sources.get(run.preparationId)?.revision;
  const outdated = revision !== undefined && revision !== item.revision;
  const ready =
    run.status === "succeeded" &&
    run.applyAllowed === true &&
    (!run.expiresAt || Date.parse(run.expiresAt) > Date.now());
  const step =
    run.status === "cancelled" || (outdated && run.status === "succeeded")
      ? "editor"
      : apply
        ? run.status === "succeeded"
          ? "overview"
          : "apply"
        : ready
          ? "apply"
          : "plan";
  return {
    step,
    label: t(labels[run.status] ?? "Status unbekannt"),
    appliedAt,
  };
}
