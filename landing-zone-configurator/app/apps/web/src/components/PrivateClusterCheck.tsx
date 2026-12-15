import { useCallback, useEffect, useRef, useState } from "react";
import { currentLanguage, t } from "../i18n";

export type PrivateCheck = {
  target: string;
  cluster: string;
  namespace?: string | undefined;
};
type Result = {
  pool?: {
    region: string;
    online: number | null;
    total: number;
    area?: string;
    package?: string;
    machines?: {
      name: string;
      status: "idle" | "unregistered" | "busy" | "active" | "offline";
    }[];
  };
  lastCompleted?: number;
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
  cleanupOnly = false,
  csrf,
}: {
  check: PrivateCheck;
  cleanupOnly?: boolean;
  csrf: string;
}) {
  const [row, setRow] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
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
                    namespace: action === "apply" ? check.namespace : undefined,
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
        setConfirmation("");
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
    [check.target, check.namespace, csrf],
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
      ? check.namespace
        ? t("Namespace anlegen")
        : t("Testdaten anlegen")
      : change === "update"
        ? check.namespace
          ? t("Namespace korrigieren")
          : t("Testdaten korrigieren")
        : change === "delete"
          ? check.namespace
            ? t("Namespace löschen")
            : t("Testdaten löschen")
          : "";
  return (
    <section className="project-form" aria-label={check.cluster}>
      <h4>
        {check.namespace
          ? "Namespace · " + check.namespace
          : t("Privaten Cluster prüfen")}{" "}
        · {check.cluster}
      </h4>
      <p className="field-hint">
        {check.namespace
          ? t(
              "Dieser Namespace hat einen eigenen OpenTofu-State. Jede Änderung erfordert deine Freigabe.",
            )
          : t(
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
            {row.pool?.machines && (
              <details>
                <summary>{t("Runner-Pool anzeigen")}</summary>
                <p>
                  {t("SNA")} · <code>{row.pool.area}</code>
                </p>
                <p>
                  {t("Erwartetes Paket")} ·{" "}
                  <code>{row.pool.package?.slice(0, 12)}</code>
                </p>
                <ul>
                  {row.pool.machines.map((machine) => (
                    <li key={machine.name}>
                      {machine.name} ·{" "}
                      {
                        {
                          idle: t("Verfügbar"),
                          busy: t("Beschäftigt"),
                          active: t("online"),
                          offline: t("Offline"),
                          unregistered: t("Registrierung nicht bestätigt"),
                        }[machine.status]
                      }
                    </li>
                  ))}
                </ul>
                {row.lastCompleted && (
                  <p>
                    {t("Letzte erfolgreiche Ausführung")} ·{" "}
                    {new Date(row.lastCompleted).toLocaleString(
                      currentLanguage(),
                    )}
                  </p>
                )}
                <p>
                  {t(
                    "Git meldet den Runner-Status. Der Zugriff auf den Cluster wird separat geprüft.",
                  )}
                </p>
              </details>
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
                  ? check.namespace
                    ? t("Namespace erfolgreich gelöscht.")
                    : t("Testdaten erfolgreich gelöscht.")
                  : check.namespace
                    ? t("Namespace erfolgreich gespeichert.")
                    : t("Testdaten erfolgreich gespeichert."))}
              {row.status === "review" &&
                (change === "no-op" ? (
                  row.operation === "destroy" ? (
                    check.namespace ? (
                      t("Kein Namespace zum Löschen vorhanden.")
                    ) : (
                      t("Keine Testdaten zum Löschen vorhanden.")
                    )
                  ) : check.namespace ? (
                    t("Namespace ist unverändert.")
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
            {check.namespace &&
              row.status === "review" &&
              change === "delete" &&
              !expired && (
                <label>
                  {t(
                    "Die Löschung entfernt alle Inhalte des Namespace, auch manuell angelegte Ressourcen. Gib zur Bestätigung den Namen ein.",
                  )}{" "}
                  <strong>{check.namespace}</strong>
                  <input
                    autoComplete="off"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                  />
                </label>
              )}
            <div className="actions">
              {(row.status === "idle" ||
                row.status === "done" ||
                (change === "no-op" && row.status === "review")) && (
                <>
                  {!cleanupOnly && (
                    <button
                      type="button"
                      className="button secondary"
                      disabled={busy}
                      onClick={() => void send("plan")}
                    >
                      {check.namespace
                        ? t("Namespace-Plan erstellen")
                        : t("Prüfung planen")}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() => void send("destroy")}
                  >
                    {check.namespace
                      ? t("Namespace-Löschung planen")
                      : t("Entfernen der Testdaten planen")}
                  </button>
                </>
              )}
              {row.status === "review" &&
                (!cleanupOnly || change === "delete") &&
                label &&
                !expired &&
                row.digest &&
                row.request && (
                  <button
                    type="button"
                    className="button primary"
                    disabled={
                      busy ||
                      Boolean(
                        check.namespace &&
                          change === "delete" &&
                          confirmation !== check.namespace,
                      )
                    }
                    onClick={() => void send("apply", row)}
                  >
                    {label}
                  </button>
                )}
              {(row.status === "queued" ||
                (row.status === "review" &&
                  (cleanupOnly || change !== "no-op")) ||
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
