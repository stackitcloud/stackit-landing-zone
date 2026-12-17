import { assistantValuesEqual } from "@lzc/contracts";
import {
  compileCommonConfiguration,
  type EditorDraft,
  editorIssues,
  initialPlanIssues,
  isCommonDraft,
  objectValue,
  readEditorDraft,
  recordOrganization,
  saveEditorDraft,
  textValue,
} from "@lzc/domain";
import { useEffect, useRef, useState } from "react";
import { currentLanguage, t } from "../i18n";
import type { Session } from "./Account";
import { AdviceBasics, applyBasics, type Basics } from "./AdviceBasics";
import type { DeploymentSelection } from "./Deployments";
import { ForgetConfiguration } from "./ForgetConfiguration";
import { ImportConfiguration } from "./ImportConfiguration";
import {
  type PlatformStep,
  platformActivity,
  platformStatus,
} from "./platform-activity";
import { RetirementPanel } from "./Retirements";
import { Topology } from "./Topology";

export type ConfigurationBinding = { id: string; revision: number };
type Summary = ConfigurationBinding & {
  name: string;
  updatedAt: string;
  stateKeys?: string[];
  canDelete?: boolean;
  deletionBlocker?: string | null;
};
type StoredConfiguration = Summary & { draft: EditorDraft };

export function configurationDeploymentSelection(
  configuration: Pick<
    StoredConfiguration,
    "id" | "revision" | "draft" | "name"
  >,
): DeploymentSelection {
  const draft = readEditorDraft(configuration.draft);
  const validationIssues = editorIssues(draft);
  if (validationIssues.length)
    throw new Error(
      validationIssues
        .map((issue) => `${issue.field}: ${issue.message}`)
        .join(" "),
    );
  const record = saveEditorDraft(configuration.id, draft);
  const issues = initialPlanIssues(record, "plan", true);
  if (issues.length)
    throw new Error(issues.map((issue) => issue.message).join(" "));
  return {
    source: "database",
    configurationId: configuration.id,
    revision: configuration.revision,
    name: configuration.name,
    organizationId: recordOrganization(record),
  };
}

const messages: Record<string, string> = {
  authentication_required: "Bitte melde dich erneut an.",
  invalid_request_origin_or_csrf:
    "Deine Sitzung ist nicht mehr aktuell. Bitte lade die Seite neu.",
  configuration_instance_exists:
    "Diese Konfiguration gehört zu einer noch bestehenden Landing Zone. Baue die Instanz zuerst vollständig zurück.",
  configuration_execution_active:
    "Für diese Konfiguration läuft noch eine Ausführung oder eine Wiederherstellung ist offen. Schließe diese zuerst ab.",
  configuration_changed:
    "Die gespeicherte Konfiguration wurde inzwischen geändert. Öffne den aktuellen Stand oder speichere deinen Entwurf als neue Kopie.",
  configuration_template_revision_unsupported:
    "Die gespeicherte Vorlagenrevision wird von dieser Instanz noch nicht unterstützt. Die Konfiguration bleibt erhalten. Wende dich an den Betreiber, damit diese Revision geprüft und unterstützt wird.",
  configuration_not_found:
    "Die Konfiguration wurde entfernt oder ist nicht zugänglich.",
  configuration_access_denied:
    "Du hast in diesem Arbeitsbereich keinen Zugriff auf diese Konfiguration.",
  platform_engineer_required:
    "Für Plattformkonfigurationen benötigst du die Rolle Platform Engineer.",
  invalid_configuration_document:
    "Bitte gib einen Namen mit höchstens 64 Zeichen an und prüfe den Entwurf.",
  configuration_document_too_large:
    "Die Konfiguration ist größer als 1 MiB und kann nicht gespeichert werden.",
  template_advice_changed:
    "Die Template-Beratung wurde geändert, ist abgelaufen oder nicht mehr aktuell. Bitte neu laden oder ohne Übernahme speichern.",
};

async function checked(response: Response) {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      messages[body.error] ??
        "Die Aktion konnte nicht abgeschlossen werden. Dein Entwurf bleibt erhalten.",
    );
  }
  return response;
}

export function Configurations({
  session,
  draft,
  binding,
  onSaved,
  onLoad,
  onPrepare,
  onPlanCurrent,
  onAdviceChange,
  onBasics,
  compact = false,
  display = "list",
  onNavigate,
  dirty = true,
  onForgot,
}: {
  session: Session | null;
  draft: EditorDraft | null;
  binding: ConfigurationBinding | null;
  onSaved: (binding: ConfigurationBinding | null) => void;
  onLoad: (
    draft: EditorDraft,
    binding: ConfigurationBinding,
    step?: PlatformStep,
  ) => void;
  onPrepare: (selection: DeploymentSelection) => void;
  onPlanCurrent?: () => void;
  onBasics?: (draft: EditorDraft) => void;
  onAdviceChange?:
    | ((advice: { id: string; revision: number } | null) => void)
    | undefined;
  compact?: boolean;
  display?: "list" | "overview" | "platformRetire" | "hidden";
  onNavigate?: (step: PlatformStep) => void;
  dirty?: boolean;
  onForgot?: (id: string) => void;
}) {
  const [configurations, setConfigurations] = useState<Summary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [templateAdvice, setTemplateAdvice] = useState<{
    id: string;
    revision: number;
  } | null>(null);
  const [advicePreview, setAdvicePreview] = useState<{
    messages: { id: string; role: string; content: string }[];
    recommendation?: { basics?: Basics; templateId: string };
  } | null>(null);
  const [includeAdvice, setIncludeAdvice] = useState(true);
  const [activity, setActivity] = useState<Awaited<
    ReturnType<typeof platformActivity>
  > | null>(null);
  const currentActivity = useRef<ReturnType<typeof platformActivity> | null>(
    null,
  );
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [listReady, setListReady] = useState(false);
  useEffect(() => {
    onAdviceChange?.(!binding && includeAdvice ? templateAdvice : null);
  }, [binding, includeAdvice, templateAdvice, onAdviceChange]);
  const currentDraft = useRef({ draft, dirty });
  currentDraft.current = { draft, dirty };
  const active = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const listRequest = useRef(0);

  useEffect(() => {
    if (!session || display === "hidden") return;
    const lifetime = new AbortController();
    controller.current = lifetime;
    setTemplateAdvice(null);
    setAdvicePreview(null);
    void fetch("/api/v1/configurations/template-advice", {
      signal: lifetime.signal,
    })
      .then(checked)
      .then((response) => response.json())
      .then((body) => {
        if (lifetime.signal.aborted) return;
        if (body.advice && !body.advice.stale) setAdvicePreview(body.advice);
        setTemplateAdvice(
          body.advice && !body.advice.stale
            ? { id: body.advice.id, revision: body.advice.revision }
            : null,
        );
      })
      .catch(() => {});
    return () => lifetime.abort();
  }, [session, display]);
  useEffect(() => {
    if (!session || display === "hidden") return;
    const lifetime = new AbortController();
    const request = ++listRequest.current;
    setListReady(false);
    void fetch("/api/v1/configurations", { signal: lifetime.signal })
      .then(checked)
      .then((r) => r.json())
      .then((body) => {
        if (!lifetime.signal.aborted && request === listRequest.current) {
          setConfigurations(body.configurations);
          setListReady(true);
        }
      })
      .catch(() => {
        if (!lifetime.signal.aborted && request === listRequest.current)
          setError(
            "Konfigurationen konnten nicht geladen werden. Bitte aktualisieren.",
          );
      });
    return () => lifetime.abort();
  }, [session, display]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: explicit refresh also reloads the latest execution and retirement status.
  useEffect(() => {
    if (
      !session ||
      compact ||
      display === "hidden" ||
      display === "platformRetire"
    )
      return;
    const lifetime = new AbortController();
    setActivity(null);
    const pending = platformActivity(
      AbortSignal.any([lifetime.signal, AbortSignal.timeout(8000)]),
      session.tenant?.id ?? "",
    );
    currentActivity.current = pending;
    void pending
      .then((next) => {
        if (!lifetime.signal.aborted) setActivity(next);
      })
      .catch(() => {});
    return () => {
      lifetime.abort();
      currentActivity.current = null;
    };
  }, [session, compact, display, refreshVersion]);

  async function refresh() {
    setRefreshVersion((v) => v + 1);
    const request = ++listRequest.current;
    const signal = controller.current?.signal ?? null;
    const response = await checked(
      await fetch("/api/v1/configurations", {
        signal,
      }),
    );
    const body = await response.json();
    if (!signal?.aborted && request === listRequest.current)
      setConfigurations(body.configurations);
  }

  async function perform(action: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      if (!controller.current?.signal.aborted)
        setError(
          failure instanceof Error ? failure.message : "Aktion fehlgeschlagen.",
        );
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  async function save(copy = false, prepare = false) {
    if (!session || !draft) return;
    await perform(async () => {
      const current = copy ? null : binding;
      const response = await checked(
        await fetch(
          current
            ? `/api/v1/configurations/${current.id}`
            : "/api/v1/configurations",
          {
            method: current ? "PUT" : "POST",
            signal: controller.current?.signal ?? null,
            headers: {
              "Content-Type": "application/json",
              "X-LZC-CSRF": session.csrfToken,
            },
            body: JSON.stringify({
              draft,
              ...(current ? { revision: current.revision } : {}),
              ...(!current && includeAdvice && templateAdvice
                ? { templateAdvice }
                : {}),
            }),
          },
        ),
      );
      const { configuration } = (await response.json()) as {
        configuration: StoredConfiguration;
      };
      if (controller.current?.signal.aborted) return;
      onSaved({ id: configuration.id, revision: configuration.revision });
      setNotice("Konfiguration in der Datenbank gespeichert.");
      await refresh();
      if (prepare && !controller.current?.signal.aborted)
        onPrepare(configurationDeploymentSelection(configuration));
    });
  }

  function remove(item: Summary) {
    if (
      !session ||
      !window.confirm(
        t(
          "Konfiguration „{{value0}}“ endgültig löschen? Der gespeicherte Stand und der zugehörige Chat werden entfernt. Der aktuelle Entwurf bleibt erhalten.",
          { value0: item.name },
        ),
      )
    )
      return;
    void perform(async () => {
      await checked(
        await fetch(`/api/v1/configurations/${item.id}`, {
          method: "DELETE",
          signal: controller.current?.signal ?? null,
          headers: {
            "Content-Type": "application/json",
            "X-LZC-CSRF": session.csrfToken,
          },
          body: JSON.stringify({ revision: item.revision }),
        }),
      );
      if (controller.current?.signal.aborted) return;
      if (binding?.id === item.id) onSaved(null);
      setNotice(
        "Gespeicherte Konfiguration gelöscht. Der aktuelle Entwurf bleibt erhalten.",
      );
      await refresh();
    });
  }
  const selected = configurations.find((item) => item.id === binding?.id);
  async function forgotten(item: Summary) {
    if (binding?.id === item.id) {
      onSaved(null);
      onForgot?.(item.id);
    }
    setNotice("Konfiguration und zugehörige lokale Daten endgültig gelöscht.");
    await refresh();
  }

  if (display === "platformRetire") {
    if (!session || !binding) return <p>{t("Konfiguration auswählen")}</p>;
    if (!listReady) return <p role="status">{t(error || "Wird geladen…")}</p>;
    if (!selected?.stateKeys)
      return (
        <p role="alert">
          {t("Die State-Zuordnung konnte nicht geladen werden.")}
        </p>
      );
    return (
      <RetirementPanel
        key={binding.id}
        session={session}
        manage
        standalone
        stateKeys={selected.stateKeys}
      />
    );
  }
  if (display === "overview") {
    if (!draft)
      return (
        <button
          type="button"
          className="button secondary"
          onClick={() => onNavigate?.("editor")}
        >
          {t("Konfiguration auswählen")}
        </button>
      );
    const status = selected ? platformStatus(selected, activity) : null;
    const values = isCommonDraft(draft)
      ? compileCommonConfiguration(draft)
      : null;
    return (
      <div className="platform-overview">
        <section className="panel">
          <h2>{draft.name}</h2>
          <dl className="summary-list">
            <div>
              <dt>{t("Status")}</dt>
              <dd>
                {status?.label ??
                  t(
                    binding
                      ? "Ausführungsstatus nicht verfügbar"
                      : "Lokaler Entwurf",
                  )}
              </dd>
            </div>
            {values && (
              <>
                <div>
                  <dt>{t("Zielorganisation")}</dt>
                  <dd>{textValue(values.organization_id) || "—"}</dd>
                </div>
                <div>
                  <dt>{t("Region")}</dt>
                  <dd>
                    {Object.keys(objectValue(values.connectivity_regions)).join(
                      ", ",
                    ) ||
                      textValue(values.region) ||
                      "—"}
                  </dd>
                </div>
              </>
            )}
            {selected && (
              <div>
                <dt>{t("Zuletzt geändert")}</dt>
                <dd>
                  {new Date(selected.updatedAt).toLocaleString(
                    currentLanguage(),
                  )}
                </dd>
              </div>
            )}
            {status?.appliedAt && (
              <div>
                <dt>{t("Letzter erfolgreicher Apply")}</dt>
                <dd>
                  {new Date(status.appliedAt).toLocaleString(currentLanguage())}
                </dd>
              </div>
            )}
          </dl>
          {error && <p role="alert">{t(error)}</p>}
          {status?.step === "overview" && session ? (
            <button
              type="button"
              className="button primary"
              onClick={onPlanCurrent}
            >
              {t(dirty ? "Speichern und Plan erstellen" : "Plan erstellen")}
            </button>
          ) : (
            <button
              type="button"
              className="button primary"
              onClick={() => onNavigate?.(status?.step ?? "editor")}
            >
              {t(
                status?.step === "retire"
                  ? "Rückbau"
                  : status?.step === "apply"
                    ? "Apply"
                    : status?.step === "plan"
                      ? "Plan"
                      : "Konfiguration bearbeiten",
              )}
            </button>
          )}
        </section>
        {values && isCommonDraft(draft) && (
          <Topology values={values} projectTemplates={draft.projectTemplates} />
        )}
      </div>
    );
  }
  const basics = advicePreview?.recommendation?.basics;
  if (compact)
    return (
      <section
        id="configuration-save"
        tabIndex={-1}
        className="configuration-save"
        aria-label={t("Konfiguration speichern")}
      >
        {!binding && templateAdvice && advicePreview && (
          <>
            {draft &&
              isCommonDraft(draft) &&
              onBasics &&
              basics &&
              advicePreview.recommendation?.templateId ===
                draft.origin.templateId &&
              (Object.entries(basics).some(
                ([key, value]) => draft.features.identity[key] !== value,
              ) ? (
                <>
                  <AdviceBasics values={basics} />
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() => onBasics(applyBasics(draft, basics))}
                  >
                    {t("Gezeigte Grundlagen im Entwurf ersetzen")}
                  </button>
                </>
              ) : (
                <p role="status">
                  {t(
                    "Grundlagen aus der Beratung übernommen. Prüfe sie vor dem Speichern.",
                  )}
                </p>
              ))}
            <details>
              <summary>{t("Template-Beratung")}</summary>
              {advicePreview.messages?.map((entry) => (
                <p key={entry.id}>
                  <strong>
                    {t(entry.role === "user" ? "Du" : "Assistent")}
                  </strong>{" "}
                  · {entry.content}
                </p>
              ))}
            </details>
          </>
        )}
        {!binding && templateAdvice && (
          <label>
            <input
              type="checkbox"
              checked={includeAdvice}
              onChange={(event) => setIncludeAdvice(event.target.checked)}
            />{" "}
            {t("Template-Beratung übernehmen")}
          </label>
        )}
        <div className="actions">
          <button
            type="button"
            className="button secondary"
            disabled={busy || !session || !draft}
            onClick={() => void save()}
          >
            {t("Konfiguration speichern")}
          </button>
          <button
            type="button"
            className="button primary"
            disabled={busy || !session || !draft}
            onClick={() =>
              onPlanCurrent ? onPlanCurrent() : void save(false, true)
            }
          >
            {t(dirty ? "Speichern und Plan erstellen" : "Plan erstellen")}
          </button>
          <button
            type="button"
            className="text-button"
            disabled={busy || !session || !draft}
            onClick={() => void save(true)}
          >
            {t("Als neue Kopie speichern")}
          </button>
          {selected && (
            <button
              type="button"
              className="text-button"
              disabled={busy || selected.canDelete === false}
              title={
                selected.deletionBlocker
                  ? t(
                      messages[`configuration_${selected.deletionBlocker}`] ??
                        "Löschen derzeit nicht möglich.",
                    )
                  : undefined
              }
              onClick={() => remove(selected)}
            >
              {t("Konfiguration löschen")}
            </button>
          )}
        </div>
        {selected?.deletionBlocker && (
          <p className="muted">
            {t(
              messages[`configuration_${selected.deletionBlocker}`] ??
                "Löschen derzeit nicht möglich.",
            )}
          </p>
        )}
        {session?.tenant?.manageMembers && selected && (
          <ForgetConfiguration
            key={`${session.tenant.id}:${selected.id}:${selected.revision}`}
            session={session}
            configuration={selected}
            onForgot={() => forgotten(selected)}
          />
        )}
        {error && <p role="alert">{t(error)}</p>}
        {notice && <p role="status">{t(notice)}</p>}
      </section>
    );

  return (
    <section className="panel" aria-label={t("Gespeicherte Konfigurationen")}>
      <h2>{t("Gespeicherte Konfigurationen")}</h2>
      {!binding && templateAdvice && (
        <label>
          <input
            type="checkbox"
            checked={includeAdvice}
            onChange={(event) => setIncludeAdvice(event.target.checked)}
          />{" "}
          {t("Template-Beratung übernehmen")}
        </label>
      )}
      <p className="muted">
        {t(
          "Gespeicherte Konfigurationen können von Plattform-Nutzern dieses Arbeitsbereichs gemeinsam bearbeitet werden.",
        )}
      </p>
      {!session ? (
        <p>
          {t(
            "Bitte melde dich an, um Konfigurationen zu speichern und zu öffnen. GitHub ist dafür nicht erforderlich.",
          )}
        </p>
      ) : (
        <>
          <div className="actions">
            <ImportConfiguration
              key={session.tenant?.id}
              session={session}
              beforeSave={() =>
                !currentDraft.current.draft ||
                !currentDraft.current.dirty ||
                window.confirm(
                  t(
                    "Aktuellen Entwurf durch die importierte Konfiguration ersetzen?",
                  ),
                )
              }
              onImported={async (configuration) => {
                void refresh().catch(() => {});
                onLoad(configuration.draft, {
                  id: configuration.id,
                  revision: configuration.revision,
                });
              }}
            />
            <button
              type="button"
              className="button primary"
              disabled={busy || !draft}
              onClick={() => void save()}
            >
              {t("Konfiguration speichern")}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy || !draft}
              onClick={() => void save(true)}
            >
              {t("Als neue Kopie speichern")}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => void perform(refresh)}
            >
              {t("Aktualisieren")}
            </button>
          </div>
          {error && <p role="alert">{t(error)}</p>}
          {notice && <p role="status">{t(notice)}</p>}
          {!configurations.length && (
            <p>{t("Keine Konfigurationen gespeichert.")}</p>
          )}
          {configurations.map((item) => (
            <div className="platform-row" key={item.id}>
              <strong>{item.name}</strong>
              <span
                className="platform-status"
                data-phase={platformStatus(item, activity).step}
              >
                {platformStatus(item, activity).label}
              </span>
              <span className="muted">
                {t("Revision")} {item.revision} ·{" "}
                {new Date(item.updatedAt).toLocaleString(currentLanguage())}
              </span>
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                aria-label={t("Konfiguration öffnen: {{value0}}", {
                  value0: item.name,
                })}
                onClick={() => {
                  void perform(async () => {
                    const response = await checked(
                      await fetch(`/api/v1/configurations/${item.id}`, {
                        signal: controller.current?.signal ?? null,
                      }),
                    );
                    const { configuration } = (await response.json()) as {
                      configuration: StoredConfiguration;
                    };
                    const loaded = readEditorDraft(configuration.draft);
                    const latest = await currentActivity.current?.catch(
                      () => null,
                    );
                    if (controller.current?.signal.aborted) return;
                    const current = currentDraft.current;
                    if (
                      current.draft &&
                      current.dirty &&
                      !assistantValuesEqual(current.draft, loaded) &&
                      !window.confirm(
                        t(
                          "Aktuellen Entwurf durch die gespeicherte Konfiguration ersetzen?",
                        ),
                      )
                    )
                      return;
                    onLoad(
                      loaded,
                      {
                        id: configuration.id,
                        revision: configuration.revision,
                      },
                      platformStatus(
                        { ...item, revision: configuration.revision },
                        latest ?? activity,
                      ).step,
                    );
                  });
                }}
              >
                {t("Öffnen")}
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                aria-label={t("Plan erstellen: {{value0}}", {
                  value0: item.name,
                })}
                onClick={() =>
                  void perform(async () => {
                    const response = await checked(
                      await fetch(`/api/v1/configurations/${item.id}`, {
                        signal: controller.current?.signal ?? null,
                      }),
                    );
                    const { configuration } = (await response.json()) as {
                      configuration: StoredConfiguration;
                    };
                    if (controller.current?.signal.aborted) return;
                    const current = currentDraft.current;
                    if (
                      binding?.id === configuration.id &&
                      current.dirty &&
                      current.draft &&
                      !assistantValuesEqual(
                        current.draft,
                        readEditorDraft(configuration.draft),
                      ) &&
                      !window.confirm(
                        t(
                          "Der aktuelle Entwurf enthält nicht gespeicherte Änderungen. Der Plan verwendet den gespeicherten Stand ohne diese Änderungen. Trotzdem fortfahren?",
                        ),
                      )
                    )
                      return;
                    onPrepare(configurationDeploymentSelection(configuration));
                  })
                }
              >
                {t("Plan erstellen")}
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={busy || item.canDelete === false}
                aria-label={t("Konfiguration löschen: {{value0}}", {
                  value0: item.name,
                })}
                title={
                  item.deletionBlocker
                    ? t(
                        messages[`configuration_${item.deletionBlocker}`] ??
                          "Löschen derzeit nicht möglich.",
                      )
                    : undefined
                }
                onClick={() => remove(item)}
              >
                {t("Löschen")}
              </button>
              {item.deletionBlocker && (
                <p className="muted">
                  {t(
                    messages[`configuration_${item.deletionBlocker}`] ??
                      "Löschen derzeit nicht möglich.",
                  )}
                </p>
              )}
              {session?.tenant?.manageMembers && (
                <ForgetConfiguration
                  key={`${session.tenant.id}:${item.id}:${item.revision}`}
                  session={session}
                  configuration={item}
                  onForgot={() => forgotten(item)}
                />
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
