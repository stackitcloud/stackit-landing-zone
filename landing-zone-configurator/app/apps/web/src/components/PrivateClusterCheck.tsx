import { useCallback, useEffect, useRef, useState } from "react";
import { currentLanguage, t } from "../i18n";

export type PrivateCheck = { target: string; cluster: string };
type Result = {
  pool?: { region: string; online: number | null; total: number };
  status: "idle" | "queued" | "running" | "review" | "done";
  request?: string;
  operation?: "plan" | "destroy" | "apply";
  digest?: string;
  change?: "create" | "update" | "delete" | "no-op";
  deadline?: number;
  runId?: number;
};

function failure(reason: string) {
  switch (reason) {
    case "pool_unavailable":
      return "Kein passender privater Runner verfügbar. Prüfe die Registrierung und den Status in STACKIT Git.";
    case "repository_unavailable":
      return "Das private Git-Repository konnte nicht geprüft werden. Prüfe Zugriff und Workflow.";
    case "platform_unavailable":
    case "binding_changed":
      return "Der Plattformstand ist nicht mehr verfügbar oder gesperrt. Aktualisiere den Ausführungsstatus.";
    case "approval_invalid":
      return "Dieser Prüfplan kann nicht mehr freigegeben werden. Prüfe den aktuellen Status.";
    case "forbidden":
      return "Für diesen Cluster fehlt die Berechtigung. Prüfe Workspace und Rolle.";
    default:
      return "Der Prüfstatus ist unklar. Aktualisiere ihn vor einer weiteren Aktion.";
  }
}
export function PrivateClusterCheck({
  check,
  csrf,
}: {
  check: PrivateCheck;
  csrf: string;
}) {
  const [row, setRow] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const current = useRef<AbortController | null>(null);
  const send = useCallback(
    async (action?: string, plan?: Result) => {
      if (current.current) return;
      const controller = new AbortController();
      current.current = controller;
      const timer = setTimeout(() => controller.abort(), 15000);
      setBusy(true);
      try {
        const response = await fetch(
          `/api/v1/plans/private-cycle/${encodeURIComponent(check.target)}`,
          {
            cache: "no-store",
            signal: controller.signal,
            ...(action
              ? {
                  method: "POST",
                  headers: {
                    "content-type": "application/json",
                    "x-lzc-csrf": csrf,
                  },
                  body: JSON.stringify({
                    action,
                    request: plan?.request,
                    digest: action === "apply" ? plan?.digest : undefined,
                  }),
                }
              : {}),
          },
        );
        const data = await response.json();
        if (current.current !== controller) return;
        if (
          !response.ok ||
          !["idle", "queued", "running", "review", "done"].includes(data.status)
        ) {
          setError(failure(data.reason));
          return;
        }
        setRow(data);
        setExpired(data.deadline <= Date.now());
        setError("");
      } catch {
        if (current.current === controller) setError(failure(""));
      } finally {
        clearTimeout(timer);
        if (current.current === controller) {
          current.current = null;
          setBusy(false);
        }
      }
    },
    [check.target, csrf],
  );
  useEffect(() => {
    void send();
    return () => {
      current.current?.abort();
      current.current = null;
    };
  }, [send]);
  useEffect(() => {
    if (!row || error || busy) return;
    if (row.status === "queued" || row.status === "running") {
      if (row.status === "queued" && expired) return;
      const timer = setTimeout(() => void send(), 2500);
      return () => clearTimeout(timer);
    }
    if (row.status === "review" && row.deadline) {
      const timer = setTimeout(
        () => setExpired(true),
        Math.max(0, row.deadline - Date.now()),
      );
      return () => clearTimeout(timer);
    }
  }, [row, error, busy, expired, send]);
  const change = row?.change;
  const label =
    change === "create"
      ? t("Testdaten anlegen")
      : change === "update"
        ? t("Testdaten korrigieren")
        : change === "delete"
          ? t("Testdaten löschen")
          : "";
  return (
    <section className="project-form" aria-label={check.cluster}>
      <h4>
        {t("Privaten Cluster prüfen")} · {check.cluster}
      </h4>
      <p className="field-hint">
        {t(
          "Die Prüfung verwaltet nur die ConfigMap lza-runner-test/lza-check. Jeder Schreibzugriff erfordert deine Freigabe.",
        )}
      </p>
      {error ? (
        <p role="alert" className="validation-box">
          {t(error)}
        </p>
      ) : (
        row && (
          <>
            {row.pool && (
              <p className="field-hint">
                {t("Private Runner in STACKIT Git")} · {row.pool.region} ·{" "}
                {row.pool.online === null ? (
                  t("Registrierung nicht bestätigt")
                ) : (
                  <>
                    {row.pool.online}/{row.pool.total} {t("online")}
                  </>
                )}
              </p>
            )}
            <div role="status">
              {row.status === "queued" &&
                (expired
                  ? t(
                      "Die Übernahmefrist ist abgelaufen. Ziehe den Auftrag zurück und plane erneut.",
                    )
                  : t("Wartet auf Übernahme im privaten Netz."))}
              {row.status === "running" &&
                (row.operation === "apply"
                  ? t("Die freigegebene Änderung wird ausgeführt.")
                  : t("Der Plan wird erstellt."))}
              {row.status === "done" &&
                (change === "delete"
                  ? t("Testdaten erfolgreich gelöscht.")
                  : t("Testdaten erfolgreich gespeichert."))}
              {row.status === "review" &&
                (change === "no-op" ? (
                  row.operation === "destroy" ? (
                    t("Keine Testdaten zum Löschen vorhanden.")
                  ) : (
                    t("Testdaten sind unverändert.")
                  )
                ) : expired ? (
                  t(
                    "Der Plan ist abgelaufen. Verwirf ihn und erstelle einen neuen.",
                  )
                ) : (
                  <>
                    <strong>
                      {t("Änderung zur Freigabe")} · {label}
                    </strong>
                    <p>
                      {t("Freigabe bis")}{" "}
                      {new Date(row.deadline ?? 0).toLocaleString(
                        currentLanguage() === "de" ? "de-DE" : "en-GB",
                      )}
                    </p>
                  </>
                ))}
            </div>
            <div className="actions">
              {(row.status === "idle" ||
                row.status === "done" ||
                (change === "no-op" && row.status === "review")) && (
                <>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() => void send("plan")}
                  >
                    {t("Prüfung planen")}
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() => void send("destroy")}
                  >
                    {t("Entfernen der Testdaten planen")}
                  </button>
                </>
              )}
              {row.status === "review" &&
                label &&
                !expired &&
                row.digest &&
                row.request && (
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={() => void send("apply", row)}
                  >
                    {label}
                  </button>
                )}
              {(row.status === "queued" ||
                (row.status === "review" && change !== "no-op") ||
                (row.status === "running" && row.operation !== "apply")) && (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => void send("cancel", row)}
                >
                  {row.status === "queued"
                    ? t("Wartenden Auftrag zurückziehen")
                    : t("Prüfplan verwerfen")}
                </button>
              )}
            </div>
            {row.runId && (
              <details>
                <summary>{t("Prüfnachweis")}</summary>
                <p>
                  {t("Git-Auftrag")} · {row.runId}
                </p>
                {row.digest && (
                  <code style={{ overflowWrap: "anywhere" }}>
                    {t("Plan-Prüfsumme (SHA-256)")} · {row.digest}
                  </code>
                )}
              </details>
            )}
          </>
        )
      )}
      {(error || row?.status === "running" || row?.status === "review") && (
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={() => void send()}
        >
          {t("Prüfstatus aktualisieren")}
        </button>
      )}
    </section>
  );
}
