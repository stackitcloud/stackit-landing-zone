import {
  type ApplicationGovernanceIncrease,
  type ApplicationGovernanceState,
  applicationGovernanceStateSchema,
} from "@lzc/contracts";
import {
  applicationBudgetEuroToCents,
  evaluateApplicationGovernance,
} from "@lzc/domain";
import { useEffect, useState } from "react";
import { currentLanguage, t } from "../i18n";
import type { Session } from "./Account";

const labels = {
  monthly: "Monatsbudget",
  yearly: "Jahresbudget",
  total: "Gesamtbudget",
} as const;
const money = (cents: string | number) =>
  new Intl.NumberFormat(currentLanguage(), {
    style: "currency",
    currency: "EUR",
  }).format(Number(cents) / 100);
const date = (value: string) =>
  new Intl.DateTimeFormat(currentLanguage(), {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
const billingDate = (value: string) =>
  new Intl.DateTimeFormat(currentLanguage(), {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value));

async function governanceRequest(
  session: Session,
  instanceId: string,
  action = "",
  body?: unknown,
  signal?: AbortSignal,
) {
  const response = await fetch(
    `/api/v1/applications/instances/${instanceId}/governance${action}`,
    {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "x-lzc-tenant": session.tenant?.id ?? "",
        ...(body === undefined
          ? {}
          : {
              "content-type": "application/json",
              "x-lzc-csrf": session.csrfToken,
            }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    },
  );
  if (!response.ok)
    throw new Error(
      "Budget und Laufzeit konnten nicht aktualisiert werden. Lade den aktuellen Stand und prüfe deine Berechtigung.",
    );
  return applicationGovernanceStateSchema.parse(await response.json());
}

export function ApplicationGovernance({
  session,
  instanceId,
  compact = false,
}: {
  session: Session;
  instanceId: string;
  compact?: boolean;
}) {
  const [state, setState] = useState<ApplicationGovernanceState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const controller = new AbortController();
    setState(null);
    setError("");
    void governanceRequest(
      session,
      instanceId,
      "",
      undefined,
      controller.signal,
    )
      .then((next) => {
        setState(next);
        setClock(Date.now());
      })
      .catch((failure) => {
        if (!controller.signal.aborted)
          setError(
            failure instanceof Error
              ? failure.message
              : "Budgetdaten sind derzeit nicht verfügbar.",
          );
      });
    const timer = setInterval(() => setClock(Date.now()), 60_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [session, instanceId]);
  async function mutate(action: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      setState(await governanceRequest(session, instanceId, action, body));
      setClock(Date.now());
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Budgetdaten sind derzeit nicht verfügbar.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (!state?.policy && !error) return null;
  const evaluation = state?.policy
    ? evaluateApplicationGovernance({
        policy: state.policy,
        startedAt: state.startedAt,
        deadline: state.deadline,
        now: new Date(clock).toISOString(),
        observations: state.observations,
      })
    : null;
  if (compact) {
    return (
      <section
        className="landing-zone-limits"
        aria-label={t("Budget und Laufzeit")}
      >
        {error && <span role="alert">{t(error)}</span>}
        {evaluation?.budgets.map((budget) => (
          <div className="landing-zone-budget" key={budget.period}>
            <span>{t(labels[budget.period])}</span>
            <span>
              {budget.chargeCents === null
                ? t("Kostendaten noch nicht verfügbar")
                : money(budget.chargeCents)}{" "}
              / {money(budget.limitCents)}
            </span>
            {budget.progress !== null && (
              <progress
                aria-label={t(labels[budget.period])}
                max={1}
                value={budget.progress}
              />
            )}
          </div>
        ))}
        {evaluation?.lifetime && (
          <span>
            {evaluation.lifetime.deadline ? (
              <>
                {t(
                  evaluation.lifetime.expired
                    ? "Laufzeit abgelaufen"
                    : "Gültig bis:",
                )}{" "}
                <time dateTime={evaluation.lifetime.deadline}>
                  {date(evaluation.lifetime.deadline)}
                </time>
              </>
            ) : (
              t("Die Laufzeit beginnt mit der ersten Projektanlage.")
            )}
          </span>
        )}
      </section>
    );
  }
  return (
    <section
      className="application-governance"
      aria-label={t("Budget und Laufzeit")}
    >
      <h3>{t("Budget und Laufzeit")}</h3>
      {error && <p role="alert">{t(error)}</p>}
      {evaluation && (
        <>
          <div className="form-grid">
            {evaluation.budgets.map((budget) => (
              <div className="project-card" key={budget.period}>
                <h4>{t(labels[budget.period])}</h4>
                <p>
                  {budget.chargeCents === null
                    ? t("Kostendaten noch nicht verfügbar")
                    : money(budget.chargeCents)}{" "}
                  / {money(budget.limitCents)}
                </p>
                {budget.progress !== null && (
                  <progress
                    aria-label={t(labels[budget.period])}
                    max={1}
                    value={budget.progress}
                  />
                )}
                {budget.chargeCents !== null && (
                  <p>
                    {Math.max(
                      0,
                      (Number(budget.chargeCents) / budget.limitCents) * 100,
                    ).toLocaleString(currentLanguage(), {
                      maximumFractionDigits: 1,
                    })}
                    % ·{" "}
                    {money(
                      Math.abs(budget.limitCents - Number(budget.chargeCents)),
                    )}{" "}
                    {t(
                      Number(budget.chargeCents) > budget.limitCents
                        ? "über der Grenze"
                        : "verbleibend",
                    )}
                  </p>
                )}
                <p>
                  {t(
                    budget.action === "notify"
                      ? "Bei Erreichen: Benachrichtigung"
                      : "Bei Erreichen: keine Erweiterungen",
                  )}
                </p>
                {budget.reached && (
                  <p role="status">{t("Budgetgrenze erreicht")}</p>
                )}
                {budget.observedAt && (
                  <p className="field-hint">
                    {t("Stand:")} {date(budget.observedAt)}
                  </p>
                )}
                {budget.from && (
                  <p className="field-hint">
                    {t("Zeitraum ab:")} {billingDate(budget.from)} {t("(UTC)")}
                  </p>
                )}
                {budget.through && budget.coverage === "complete" && (
                  <p className="field-hint">
                    {t("Kosten berücksichtigt bis:")}{" "}
                    {billingDate(
                      new Date(Date.parse(budget.through) - 1).toISOString(),
                    )}{" "}
                    {t("(UTC)")}
                  </p>
                )}
              </div>
            ))}
            {evaluation.lifetime && (
              <div className="project-card">
                <h4>{t("Laufzeit")}</h4>
                {state?.retirement?.id &&
                  state.retirement.workerAvailable !== false && (
                    <a
                      className="button"
                      href={`${state.canManage ? "/deployments/retire" : "/applications?tab=retirement"}#retirement-${state.retirement.id}`}
                    >
                      {t("Rückbaudetails öffnen")}
                    </a>
                  )}
                {state?.retirement && (
                  <p role="status">
                    {t(
                      {
                        armed: "Laufzeitüberwachung aktiv",
                        preparing: "Rückbau wird vorbereitet",
                        "handed-off": "Automatischer Rückbau läuft",
                        "needs-attention": "Rückbau benötigt deine Prüfung",
                        completed: "Projektrückbau abgeschlossen",
                        paused: "Rückbau pausiert",
                      }[state.retirement.status],
                    )}
                  </p>
                )}
                {state?.retirement?.reason && (
                  <p>
                    {t(
                      {
                        "project-compliance-lock":
                          "Der Compliance Lock des Projekts blockiert die Löschung. Der Configurator prüft den Status erneut.",
                        "project-deleting":
                          "STACKIT löscht das Projekt. Der Configurator prüft den Abschluss automatisch.",
                        "writers-unresolved":
                          "Ein laufender Auftrag oder eine State-Sperre verhindert die Übernahme.",
                        "scope-changed":
                          "Der aktuelle State oder sein Speicherort weicht vom freigegebenen Rückbau ab.",
                        "credentials-unavailable":
                          "Prüfe die Berechtigungen für das Projekt und den State-Speicher.",
                        "authority-changed":
                          "Die ursprüngliche Ausführungsfreigabe gilt für diese Bestellung nicht mehr.",
                        "preparation-window-exhausted":
                          "Die Vorbereitung hat ihr Zeit- oder Versuchslimit erreicht.",
                      }[state.retirement.reason],
                    )}
                  </p>
                )}
                {state?.retirement?.workerAvailable === false &&
                  !["completed", "paused"].includes(
                    state.retirement.status,
                  ) && (
                    <p>
                      {t(
                        "Der automatische Projektrückbau ist auf dieser Instanz derzeit nicht verfügbar.",
                      )}
                    </p>
                  )}
                {state?.canManage &&
                  state.retirement?.canRetryPreparation &&
                  state.retirement.id && (
                    <button
                      type="button"
                      className="button secondary"
                      disabled={busy}
                      onClick={() =>
                        void mutate("/retry-preparation", {
                          retirementId: state.retirement?.id,
                          expectedRevision: state.revision,
                        })
                      }
                    >
                      {t("Rückbau erneut planen")}
                    </button>
                  )}
                {evaluation.lifetime.deadline ? (
                  <>
                    <p>
                      {t("Gültig bis:")} {date(evaluation.lifetime.deadline)}
                    </p>
                    <progress
                      aria-label={t("Verstrichene Laufzeit")}
                      max={1}
                      value={evaluation.lifetime.progress ?? 0}
                    />
                    <p>
                      {t(
                        evaluation.lifetime.expired
                          ? "Laufzeit abgelaufen"
                          : "Verbleibende Stunden:",
                      )}{" "}
                      {!evaluation.lifetime.expired &&
                        Math.max(
                          0,
                          (Date.parse(evaluation.lifetime.deadline) - clock) /
                            3_600_000,
                        ).toLocaleString(currentLanguage(), {
                          maximumFractionDigits: 1,
                        })}
                    </p>
                  </>
                ) : (
                  <p>
                    {t("Die Laufzeit beginnt mit der ersten Projektanlage.")}
                  </p>
                )}
                <p>
                  {t(
                    evaluation.lifetime.action === "notify"
                      ? "Nach Ablauf: Benachrichtigung"
                      : "Nach Ablauf: Projekt vollständig löschen",
                  )}
                </p>
              </div>
            )}
          </div>
          {evaluation.budgets.length > 0 && (
            <p className="field-hint">
              {t(
                "Kostendaten sind zeitverzögert. Die Budgetgrenze ist kein harter Kostenstopp; vorhandene Ressourcen können weitere Kosten verursachen.",
              )}
            </p>
          )}
          {state &&
            state.canRequest &&
            (state.canManage ||
              !state.requests.some(
                (request) =>
                  request.status === "pending" &&
                  request.requestedBy === session.user.id,
              )) && (
              <details>
                <summary>
                  {t(
                    state.canManage
                      ? "Grenzen erhöhen"
                      : "Erhöhung oder Verlängerung beantragen",
                  )}
                </summary>
                <GovernanceIncreaseForm
                  key={state.revision}
                  state={state}
                  busy={busy}
                  onSave={(request) =>
                    mutate(
                      state.canManage ? "/increase" : "/request-increase",
                      request,
                    )
                  }
                />
                <p>
                  {t(
                    "Ein offener Antrag verändert weder die Grenze noch das Ablaufdatum.",
                  )}
                </p>
              </details>
            )}
          {state && state.requests.length > 0 && (
            <div>
              <h4>{t("Anträge")}</h4>
              {state.requests.map((request) => (
                <article className="project-card" key={request.id}>
                  <strong>
                    {t(
                      {
                        pending: "Freigabe ausstehend",
                        approved: "Genehmigt",
                        rejected: "Abgelehnt",
                        withdrawn: "Zurückgezogen",
                        superseded: "Durch neue Grenzen ersetzt",
                      }[request.status],
                    )}
                  </strong>
                  <p>
                    {date(request.requestedAt)} · {request.change.reason}
                  </p>
                  {Object.entries(request.change.budgetLimits ?? {}).map(
                    ([period, amount]) =>
                      amount === undefined ? null : (
                        <p key={period}>
                          {t(labels[period as keyof typeof labels])}:{" "}
                          {money(amount)}
                        </p>
                      ),
                  )}
                  {request.change.deadline && (
                    <p>
                      {t("Neues Ablaufdatum:")} {date(request.change.deadline)}
                    </p>
                  )}
                  {request.decisionReason && <p>{request.decisionReason}</p>}
                  {request.status === "pending" &&
                    request.requestedBy === session.user.id && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void mutate(`/requests/${request.id}/withdraw`, {
                            confirm: true,
                          })
                        }
                      >
                        {t("Antrag zurückziehen")}
                      </button>
                    )}
                  {state.canManage && request.status === "pending" && (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const data = new FormData(event.currentTarget);
                        void mutate(`/requests/${request.id}/decision`, {
                          expectedRevision: state.revision,
                          decision: data.get("decision"),
                          reason: data.get("reason"),
                          confirm: true,
                        });
                      }}
                    >
                      <label>
                        {t("Begründung der Entscheidung")}
                        <input
                          name="reason"
                          required
                          maxLength={2000}
                          disabled={busy}
                        />
                      </label>
                      <label>
                        {t("Entscheidung")}
                        <select name="decision" disabled={busy}>
                          <option value="approved">{t("Genehmigen")}</option>
                          <option value="rejected">{t("Ablehnen")}</option>
                        </select>
                      </label>
                      <button type="submit" disabled={busy}>
                        {t("Entscheidung bestätigen")}
                      </button>
                    </form>
                  )}
                </article>
              ))}
            </div>
          )}
        </>
      )}
      <button type="button" disabled={busy} onClick={() => void mutate("")}>
        {t("Status aktualisieren")}
      </button>
    </section>
  );
}

function GovernanceIncreaseForm({
  state,
  busy,
  onSave,
}: {
  state: ApplicationGovernanceState;
  busy: boolean;
  onSave: (request: ApplicationGovernanceIncrease) => Promise<void>;
}) {
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const budgetLimits: ApplicationGovernanceIncrease["budgetLimits"] = {};
        for (const period of ["monthly", "yearly", "total"] as const) {
          const value = data.get(period);
          if (typeof value === "string" && value !== "") {
            try {
              budgetLimits[period] = applicationBudgetEuroToCents(value);
            } catch {
              setError(
                "Bitte gültige Euro-Beträge mit höchstens zwei Nachkommastellen eingeben.",
              );
              return;
            }
          }
        }
        const deadline = data.get("deadline");
        if (!Object.keys(budgetLimits).length && !deadline) {
          setError(
            "Bitte eine höhere Grenze oder ein späteres Ablaufdatum eingeben.",
          );
          return;
        }
        setError("");
        void onSave({
          expectedRevision: state.revision,
          ...(Object.keys(budgetLimits).length ? { budgetLimits } : {}),
          ...(typeof deadline === "string" && deadline
            ? { deadline: new Date(deadline).toISOString() }
            : {}),
          reason: String(data.get("reason") ?? ""),
        });
      }}
    >
      {(["monthly", "yearly", "total"] as const).map(
        (period) =>
          state.policy?.budgets[period] && (
            <label key={period}>
              {t(labels[period])} (€)
              <input
                name={period}
                type="number"
                step="0.01"
                min={(state.policy.budgets[period]!.limitCents + 1) / 100}
                max={10_000_000_000}
                disabled={busy}
              />
            </label>
          ),
      )}
      {state.startedAt && state.policy?.lifetime && (
        <label>
          {t("Neues Ablaufdatum")}
          <input type="datetime-local" name="deadline" disabled={busy} />
        </label>
      )}
      <label>
        {t("Begründung")}
        <textarea name="reason" required maxLength={2000} disabled={busy} />
      </label>
      {error && <p role="alert">{t(error)}</p>}
      <button type="submit" disabled={busy}>
        {t(state.canManage ? "Erhöhung bestätigen" : "Antrag senden")}
      </button>
    </form>
  );
}
