import {
  type Retirement,
  retirementCandidateSchema,
  retirementSchema,
} from "@lzc/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { currentLanguage, t } from "../i18n";
import type { Session } from "./Account";
import { PrivateClusterCheck } from "./PrivateClusterCheck";
import { RetirementExecutionPanel } from "./RetirementExecution";

const phases: Record<Retirement["phase"], string> = {
  RETIRING: "Rückbau angekündigt",
  DRAINING: "Laufende Ausführungen klären",
  PREPARED: "Rückbau vorbereitet",
  TEARING_DOWN: "Rückbau läuft",
  WAITING_FOR_PURGE: "STACKIT-Projektlöschung abwarten",
  FINALIZING: "Leere Ordner entfernen",
  COMPLETE: "Stillgelegt",
  PAUSED: "Rückbau pausiert",
  NEEDS_ATTENTION: "Prüfung erforderlich",
  CANCELLED: "Rückbau abgebrochen",
};
const messages: Record<string, string> = {
  retirement_changed:
    "Der Rückbaustand hat sich geändert. Aktualisiere den Status und prüfe die Auswahl erneut.",
  retirement_access_denied:
    "Für diese Aktion fehlen die aktuelle Plattformberechtigung oder der Organisationsnachweis.",
  retirement_dependent_applications_require_cleanup:
    "Der föderierte Plattform-Rückbau kann die zugehörigen Application Landing Zones noch nicht gemeinsam zurückbauen. Prüfe deren Rückbaustatus vor dem Start.",
  retirement_private_cleanup_required:
    "Bereinige zuerst die privaten Cluster-Ressourcen. Aktualisiere anschließend die Plattformliste.",
  retirement_transition_unavailable:
    "Diese Aktion ist im aktuellen Rückbaustand nicht verfügbar. Prüfe laufende Ausführungen und Wiederherstellungsschritte.",
  "retirement-platform-writer-unresolved":
    "Eine Plattformausführung oder Wiederherstellung ist noch ungeklärt.",
  "retirement-application-writer-unresolved":
    "Eine Application-Ausführung oder Wiederherstellung ist noch ungeklärt.",
  "retirement-preparation-window":
    "Das angekündigte Vorbereitungsfenster läuft noch.",
};
export function RetirementPanel({
  session,
  manage = false,
  standalone = false,
  stateKeys,
}: {
  session: Session;
  manage?: boolean;
  standalone?: boolean;
  stateKeys?: string[] | undefined;
}) {
  const [allRows, setRows] = useState<Retirement[]>([]);
  const [newRetirementOpen, setNewRetirementOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState<Record<string, boolean>>({});
  const [projectDeletionWaits, setProjectDeletionWaits] = useState<
    Record<string, boolean>
  >({});
  const reportProjectDeletionWait = useCallback(
    (id: string, waiting: boolean) => {
      setProjectDeletionWaits((previous) =>
        previous[id] === waiting ? previous : { ...previous, [id]: waiting },
      );
    },
    [],
  );
  const [allCandidates, setCandidates] = useState<
    z.infer<typeof retirementCandidateSchema>[]
  >([]);
  const rows = stateKeys
    ? allRows.filter((row) => stateKeys.includes(row.stateKey))
    : allRows;
  const candidates = stateKeys
    ? allCandidates.filter((row) => stateKeys.includes(row.stateKey))
    : allCandidates;
  const [available, setAvailable] = useState(false),
    [disabled, setDisabled] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const [selected, setSelected] = useState(""),
    [reason, setReason] = useState(""),
    [confirmed, setConfirmed] = useState(false);
  const [date, setDate] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16),
  );
  const tenantId = session.tenant?.id ?? "";
  const identity = `${session.user.id ?? session.user.login}:${session.tenant?.id ?? ""}`;
  const current = useRef(identity);
  current.current = identity;
  const call = useCallback(
    async (path: string, body?: unknown, signal?: AbortSignal) => {
      const response = await fetch(`/api/v1/retirements${path}`, {
        method: body === undefined ? "GET" : "POST",
        ...(signal ? { signal } : {}),
        credentials: "same-origin",
        headers:
          body === undefined
            ? { "x-lzc-tenant": tenantId }
            : {
                "content-type": "application/json",
                "x-lzc-csrf": session.csrfToken,
                "x-lzc-tenant": tenantId,
              },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(failure.error ?? "retirement_unavailable");
      }
      return response.json();
    },
    [session.csrfToken, tenantId],
  );
  useEffect(() => {
    const abort = new AbortController();
    const requestedIdentity = identity;
    setRows([]);
    setProjectDeletionWaits({});
    setHistoryOpen({});
    setNewRetirementOpen(true);
    setCandidates([]);
    setAvailable(false);
    setDisabled(false);
    setPending(false);
    setError("");
    setSelected("");
    setReason("");
    setConfirmed(false);
    void (async () => {
      try {
        const response = await fetch("/api/v1/retirements", {
          signal: abort.signal,
          credentials: "same-origin",
          headers: { "x-lzc-tenant": tenantId },
        });
        if (response.status === 404) {
          if (!abort.signal.aborted) setDisabled(true);
          return;
        }
        if (!response.ok) throw Error("retirement_unavailable");
        const result = z.array(retirementSchema).parse(await response.json());
        if (abort.signal.aborted || current.current !== requestedIdentity)
          return;
        setRows(result);
        const linkedId = /^#retirement-([a-f0-9-]{36})$/.exec(
          window.location.hash,
        )?.[1];
        if (linkedId && result.some((row) => row.id === linkedId)) {
          setHistoryOpen((previous) => ({ ...previous, [linkedId]: true }));
          requestAnimationFrame(() =>
            document
              .getElementById(`retirement-${linkedId}`)
              ?.scrollIntoView({ block: "start" }),
          );
        }
        setNewRetirementOpen(
          !result.some((row) => !stateKeys || stateKeys.includes(row.stateKey)),
        );
        setAvailable(true);
        if (manage) {
          const choices = z
            .array(retirementCandidateSchema)
            .parse(await call("/candidates", undefined, abort.signal));
          if (!abort.signal.aborted) setCandidates(choices);
        }
      } catch {
        if (!abort.signal.aborted)
          setError(
            "Der Rückbaustatus konnte nicht geladen werden. Prüfe Anmeldung und Arbeitsbereich.",
          );
      }
    })();
    return () => abort.abort();
  }, [identity, manage, call, tenantId, stateKeys]);
  async function mutate(path: string, body: unknown) {
    if (pending) return;
    const owner = identity;
    setPending(true);
    setError("");
    try {
      await call(path, body);
      const result = z.array(retirementSchema).parse(await call(""));
      const choices = manage
        ? z.array(retirementCandidateSchema).parse(await call("/candidates"))
        : [];
      if (current.current !== owner) return;
      setRows(result);
      setCandidates(choices);
      setConfirmed(false);
      if (path === "") {
        setNewRetirementOpen(false);
        setSelected("");
        setReason("");
      }
    } catch (cause) {
      if (current.current === owner)
        setError(
          messages[cause instanceof Error ? cause.message : ""] ??
            "Der Rückbau wurde nicht geändert. Aktualisiere den Status und prüfe deine Berechtigung.",
        );
    } finally {
      if (current.current === owner) setPending(false);
    }
  }
  const candidate = candidates.find((item) => item.stateKey === selected);
  const cleanupRequired = Boolean(
    candidate?.privateUnavailable || candidate?.privateCleanup?.length,
  );
  async function refreshCandidates() {
    const owner = identity;
    setPending(true);
    setConfirmed(false);
    setError("");
    try {
      const updated = z
        .array(retirementCandidateSchema)
        .parse(await call("/candidates"));
      if (current.current === owner) {
        setCandidates(updated);
        if (!updated.some((item) => item.stateKey === selected))
          setSelected("");
      }
    } catch {
      if (current.current === owner)
        setError(
          "Der Rückbaustatus konnte nicht geladen werden. Prüfe Anmeldung und Arbeitsbereich.",
        );
    } finally {
      if (current.current === owner) setPending(false);
    }
  }
  const activeRows = rows
    .filter((row) => !["CANCELLED", "COMPLETE"].includes(row.phase))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const historyRows = rows
    .filter((row) => ["CANCELLED", "COMPLETE"].includes(row.phase))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const renderRetirement = (row: Retirement, archived = false) => (
    <article
      className={archived ? "retirement-archived" : "retirement-current"}
      key={row.id}
      id={`retirement-${row.id}`}
    >
      <h3>{row.name}</h3>
      <p role="status">
        {t(
          !archived && projectDeletionWaits[row.id]
            ? "Projekt gelöscht – wartet auf endgültige Bestätigung"
            : phases[row.phase],
        )}
      </p>
      {!archived && Date.parse(row.notBefore) > Date.now() && (
        <p>
          {t("Löschung frühestens ab:")}{" "}
          {new Date(row.notBefore).toLocaleString(currentLanguage())}
        </p>
      )}
      <details className="retirement-announcement">
        <summary>{t("Ankündigung und betroffene Landing Zones")}</summary>
        <p>{row.reason}</p>
        <p>
          {t("Löschung frühestens ab:")}{" "}
          {new Date(row.notBefore).toLocaleString(currentLanguage())}
        </p>
        <ul>
          {row.applications.map((item) => (
            <li key={item.id}>{item.name}</li>
          ))}
        </ul>
      </details>
      {row.blockers.length > 0 && !archived && (
        <ul>
          {row.blockers.map((code) => (
            <li key={code}>
              {t(messages[code] ?? "Eine Rückbauvoraussetzung ist noch offen.")}
            </li>
          ))}
        </ul>
      )}
      {manage &&
        !archived &&
        row.phase !== "PAUSED" &&
        row.blockers.some(
          (code) => code !== "retirement-preparation-window",
        ) && (
          <button
            type="button"
            className="button primary"
            disabled={pending}
            onClick={() =>
              void mutate(`/${row.id}`, {
                generation: row.generation,
                action: "inspect",
              })
            }
          >
            {t("Voraussetzungen erneut prüfen")}
          </button>
        )}
      {manage && !archived && row.phase === "PAUSED" && (
        <button
          type="button"
          className="button primary"
          disabled={pending}
          onClick={() =>
            void mutate(`/${row.id}`, {
              generation: row.generation,
              action: "resume",
            })
          }
        >
          {t("Rückbau wiederaufnehmen")}
        </button>
      )}
      {manage && (
        <RetirementExecutionPanel
          readOnly={archived}
          paused={row.phase === "PAUSED"}
          key={`${identity}:${row.id}`}
          session={session}
          retirement={row}
          onProjectDeletionWait={reportProjectDeletionWait}
          onChanged={async () => {
            const owner = identity;
            const result = z.array(retirementSchema).parse(await call(""));
            if (current.current === owner) setRows(result);
          }}
        />
      )}
      {manage && !archived && (
        <details className="retirement-management">
          <summary>{t("Rückbau verwalten")}</summary>
          <div className="actions">
            <button
              type="button"
              className="button secondary"
              disabled={pending}
              onClick={() =>
                void mutate(`/${row.id}`, {
                  generation: row.generation,
                  action: "inspect",
                })
              }
            >
              {t("Status prüfen")}
            </button>
            {row.phase !== "PAUSED" && (
              <button
                type="button"
                className="button secondary"
                disabled={pending}
                onClick={() =>
                  void mutate(`/${row.id}`, {
                    generation: row.generation,
                    action: "pause",
                  })
                }
              >
                {t("Rückbau pausieren")}
              </button>
            )}
            {row.canCancel === true && (
              <button
                type="button"
                className="button secondary"
                disabled={pending}
                onClick={() => {
                  if (
                    window.confirm(
                      `${row.name}\n` +
                        t(
                          "Rückbau abbrechen und Neuanlagen nach Prüfung wieder zulassen? Bereits gelöschte Ressourcen werden nicht wiederhergestellt.",
                        ),
                    )
                  )
                    void mutate(`/${row.id}`, {
                      generation: row.generation,
                      action: "cancel",
                    });
                }}
              >
                {t("Rückbau abbrechen")}
              </button>
            )}
          </div>
        </details>
      )}
    </article>
  );
  if (standalone && disabled)
    return (
      <p role="status">
        {t("Der Rückbau ist auf dieser Instanz nicht aktiviert.")}
      </p>
    );
  if (
    (!available && !error) ||
    (!manage && !standalone && rows.length === 0 && !error)
  )
    return null;
  return (
    <section
      aria-label={t(
        manage ? "Landing Zones stilllegen" : "Angekündigter Rückbau",
      )}
      className="retirement-panel"
    >
      <h2>
        {t(manage ? "Landing Zones stilllegen" : "Angekündigter Rückbau")}
      </h2>
      {error && <p role="alert">{t(error)}</p>}
      {available && !error && !manage && rows.length === 0 && (
        <p role="status">{t("Keine angekündigten Rückbauten.")}</p>
      )}
      {available &&
        !error &&
        manage &&
        candidates.length === 0 &&
        rows.length === 0 && (
          <p role="status">
            {t("Noch keine angewendete Plattform für den Rückbau verfügbar.")}
          </p>
        )}
      {manage && candidates.length > 0 && (
        <details
          className="retirement-new"
          open={newRetirementOpen}
          onToggle={(event) => setNewRetirementOpen(event.currentTarget.open)}
        >
          <summary>{t("Neuen Rückbau ankündigen")}</summary>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (cleanupRequired || !confirmed || !candidate || !reason.trim())
                return;
              void mutate("", {
                stateKey: selected,
                reason: reason.trim(),
                notBefore: new Date(`${date}Z`).toISOString(),
                confirmRetirement: true,
              });
            }}
          >
            <p>
              {t(
                "Mit dem Rückbaustart werden neue Bestellungen und Erweiterungen gesperrt. Betroffene Besteller werden vorab informiert und können ihre Daten sichern oder selbst bereinigen.",
              )}
            </p>
            <label>
              {t("Plattform auswählen")}
              <select
                value={selected}
                onChange={(event) => {
                  setSelected(event.target.value);
                  setConfirmed(false);
                }}
                required
              >
                <option value="">{t("Bitte auswählen")}</option>
                {candidates.map((item) => (
                  <option key={item.stateKey} value={item.stateKey}>
                    {item.name} · {item.applicationCount} {t("Applications")}
                  </option>
                ))}
              </select>
            </label>
            {cleanupRequired && (
              <section>
                <h4>{t("Private Ressourcen vor dem Rückbau entfernen")}</h4>
                <p>
                  {t(
                    "Der Rückbau sperrt den privaten Runner. Prüfe die Inhalte und entferne nur freigegebene Ressourcen. Aktualisiere danach die Liste.",
                  )}
                </p>
                {candidate?.privateUnavailable && (
                  <p role="alert">
                    {t(
                      "Eine private Zuordnung ist nicht verfügbar. Lass die Bindung an den Plattform-Apply prüfen.",
                    )}
                  </p>
                )}
                {candidate?.privateCleanup?.map((check) => (
                  <PrivateClusterCheck
                    cleanupOnly
                    key={identity + check.target}
                    check={check}
                    csrf={session.csrfToken}
                  />
                ))}
                <button
                  type="button"
                  className="button secondary"
                  disabled={pending}
                  onClick={() => void refreshCandidates()}
                >
                  {t("Plattformliste aktualisieren")}
                </button>
              </section>
            )}
            <label>
              {t("Grund für den Rückbau")}
              <textarea
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  setConfirmed(false);
                }}
                maxLength={1000}
                required
              />
            </label>
            <label>
              {t("Löschung frühestens ab (UTC)")}
              <input
                type="datetime-local"
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  setConfirmed(false);
                }}
                required
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              {t(
                "Ich bestätige die Stilllegung der ausgewählten Plattform und die Information der betroffenen Besteller.",
              )}
            </label>
            <button
              type="submit"
              className="button primary"
              disabled={
                cleanupRequired ||
                pending ||
                !confirmed ||
                !candidate ||
                !reason.trim()
              }
            >
              {t("Rückbau ankündigen und Neuanlagen sperren")}
            </button>
          </form>
        </details>
      )}
      {activeRows.length > 0 && (
        <div className="retirement-current-list">
          <h3>{t("Aktueller Rückbau")}</h3>
          {activeRows.map((row) => renderRetirement(row))}
        </div>
      )}
      {rows.length > 0 && activeRows.length === 0 && (
        <p>
          {t("Kein laufender Rückbau. Frühere Versuche findest du im Verlauf.")}
        </p>
      )}
      {historyRows.length > 0 && (
        <details className="retirement-history">
          <summary>
            {t("Rückbauverlauf")} ({historyRows.length})
          </summary>
          <p>
            {t(
              "Abgebrochene und abgeschlossene Rückbauten. Diese Einträge sind nur zur Einsicht und erfordern keine Aktion.",
            )}
          </p>
          {historyRows.map((row) => (
            <details
              key={row.id}
              onToggle={(event) => {
                const open = event.currentTarget.open;
                setHistoryOpen((previous) =>
                  previous[row.id] === open
                    ? previous
                    : { ...previous, [row.id]: open },
                );
              }}
            >
              <summary>
                {row.name} · {t(phases[row.phase])} ·{" "}
                {new Date(row.createdAt).toLocaleString(currentLanguage())}
              </summary>
              {historyOpen[row.id] && renderRetirement(row, true)}
            </details>
          ))}
        </details>
      )}
    </section>
  );
}
