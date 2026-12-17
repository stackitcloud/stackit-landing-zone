import {
  type AssistantDefaultNotice,
  type AssistantMergeConflict,
  type AssistantProgressPhase,
  type AssistantRecommendation,
  assistantAdditiveField,
  assistantMergeConfirmationSchema,
  assistantProposalFields,
  assistantProposalValue,
  assistantValuesEqual,
} from "@lzc/contracts";
import {
  compileCommonConfiguration,
  type EditorDraft,
  effectiveInput,
  isCommonDraft,
  projectTemplateValues,
  readEditorDraft,
} from "@lzc/domain";
import { Check, MessageSquare, Send, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AssistantFailureError } from "../assistant-errors";
import { readAssistantResponse } from "../assistant-stream";
import { currentLanguage, t } from "../i18n";
import type { Session } from "./Account";
import { AssistantDefaults } from "./AssistantDefaults";
import {
  type AssistantQuestion,
  AssistantQuestions,
} from "./AssistantQuestions";
import { AssistantRecommendations } from "./AssistantRecommendations";
import type { ConfigurationBinding } from "./Configurations";
import { labelFor } from "./feature-labels";

type Conversation = {
  id: string;
  revision: number;
  baseRevision: number;
  expiresAt: string;
  stale: boolean;
  messages: {
    id: string;
    role: "user" | "assistant";
    content: string;
    proposalDiscarded?: boolean;
    authorId?: string;
    authorName?: string;
    recommendations?: AssistantRecommendation[];
  }[];
  proposal: {
    defaults?: AssistantDefaultNotice[];
    explanation: string;
    references: string[];
    questions?: (AssistantQuestion & { path: string })[];
    changes: {
      path: string;
      before: unknown;
      value: unknown;
      operation?: "merge" | "replace" | "default" | undefined;
      baselineAvailable?: boolean;
    }[];
  } | null;
};

type Acceptance = {
  revision: number;
  baseRevision: number;
  selectedFields: string[];
  draft: EditorDraft;
  savedDraft: EditorDraft;
};

class MergeConfirmation extends Error {
  constructor(
    readonly conflicts: AssistantMergeConflict[],
    readonly configurationRevision: number,
  ) {
    super("assistant_merge_confirmation_required");
  }
}

const errors: Record<string, string> = {
  assistant_private_conversation_unavailable:
    "Der private Verlauf ist nicht mehr verfügbar. Bitte neu laden.",
  assistant_shared_conversation_exists:
    "Für diese Konfiguration gibt es bereits einen gemeinsamen Verlauf. Lade ihn, um daran weiterzuarbeiten.",
  stale_tenant_context:
    "Der Arbeitsbereich wurde geändert. Lade die Seite neu.",
  assistant_inference_failed:
    "Die Modellantwort konnte nicht sicher verarbeitet werden. Bitte erneut versuchen; deine Anfrage bleibt erhalten und es wurde nichts geändert.",
  assistant_observability_plan_incompatible:
    "Der Observability-Vorschlag passt nicht zu den geprüften Tariffähigkeiten. Tarif und Aufbewahrung prüfen; vorhandene Werte bleiben erhalten.",
  assistant_invalid_request:
    "Bitte keine Zugangsdaten senden. Nachricht und Vorschlag müssen innerhalb der erlaubten Grenzen bleiben.",
  assistant_invalid_selection:
    "Diese Feldauswahl passt nicht zur aktuellen Konfiguration. Wähle zusammengehörige Pflichtfelder gemeinsam oder fordere einen zum aktuellen Entwurf passenden Vorschlag an; es wurde nichts geändert.",
  assistant_busy:
    "Alle Chat-Plätze sind belegt. Bitte später erneut versuchen.",
  configuration_changed:
    "Die Konfiguration wurde geändert. Bitte den aktuellen Stand öffnen.",
  assistant_proposal_changed:
    "Der Vorschlag ist nicht mehr aktuell. Bitte das Gespräch neu laden.",
  assistant_proposal_unsupported:
    "Der gespeicherte Vorschlag passt nicht mehr zum aktuellen Konfigurationsvertrag. Bitte stelle deine Frage erneut; Entwurf und Konfiguration bleiben unverändert.",
  assistant_editor_changed:
    "Der Entwurf wurde während der Übernahme geändert. Bitte prüfe die Auswahl und übernimm sie erneut; deine Editoränderungen bleiben erhalten.",
  assistant_conversation_changed:
    "Das Gespräch wurde geändert oder gelöscht. Bitte neu laden.",
  assistant_conversation_full:
    "Dieses Gespräch ist voll. Bitte löschen und ein neues Gespräch beginnen.",
  assistant_knowledge_changed:
    "Der Wissensstand hat sich während der Antwort geändert. Bitte die Nachricht erneut senden; das Gespräch bleibt erhalten.",
  assistant_common_configuration_required:
    "Bitte die Konfiguration zuerst in das aktuelle Editorformat übernehmen.",
  invalid_request_origin_or_csrf:
    "Die Sitzung oder Browser-Adresse passt nicht. Bitte über den lokalen Login-Zugang erneut anmelden.",
};

async function checked(response: Response) {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const confirmation = assistantMergeConfirmationSchema.safeParse(body);
    if (confirmation.success)
      throw new MergeConfirmation(
        confirmation.data.conflicts,
        confirmation.data.configurationRevision,
      );
    const failure = AssistantFailureError.from(body);
    if (failure) throw failure;
    throw new Error(
      errors[body.error] ??
        (response.status === 404
          ? "Chat ist in dieser Umgebung noch nicht aktiviert."
          : "Die Anfrage konnte nicht abgeschlossen werden. Konfiguration und Entwurf bleiben unverändert."),
    );
  }
  return response;
}

export function AssistantChat(
  props: Parameters<typeof ScopedAssistantChat>[0],
) {
  const scope = `${props.session.tenant?.id ?? ""}:${props.session.user.id ?? ""}:${props.binding?.id ?? (isCommonDraft(props.draft) ? props.draft.id : "unsaved-legacy")}`;
  return <ScopedAssistantChat key={scope} {...props} />;
}

function ScopedAssistantChat({
  session,
  binding,
  dirty,
  draft,
  savedDraft,
  onAccepted,
}: {
  session: Session;
  binding: ConfigurationBinding | null;
  dirty: boolean;
  draft: EditorDraft;
  savedDraft: EditorDraft | null;
  onAccepted: (
    draft: EditorDraft,
    binding: ConfigurationBinding,
    savedDraft: EditorDraft,
  ) => void;
}) {
  const [open, setOpen] = useState(true);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [templateMessages, setTemplateMessages] = useState<
    Conversation["messages"]
  >([]);
  const [privateConversation, setPrivateConversation] =
    useState<Conversation | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<AssistantProgressPhase | null>(null);
  const [error, setError] = useState<string | AssistantFailureError>("");
  const errorText =
    error instanceof AssistantFailureError ? error.localize() : t(error);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewMessage, setPreviewMessage] = useState("");
  const [selectedPaths, setSelectedPaths] = useState<string[] | null>(null);
  const [confirmation, setConfirmation] = useState<{
    request: Acceptance;
    conflicts: AssistantMergeConflict[];
    configurationRevision: number;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement | null>(null);
  const currentDraft = useRef(draft);
  currentDraft.current = draft;
  const lifetime = useRef<AbortController | null>(null);
  const active = useRef(false);
  const messages = useRef<HTMLDivElement | null>(null);
  const endpoint = binding
    ? `/api/v1/configurations/${binding.id}/assistant`
    : null;

  const refreshGeneration = useRef(0);
  const latestConversation = useRef(conversation);
  latestConversation.current = conversation;
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    async function refresh() {
      if (!endpoint || !binding?.revision || active.current) return;
      const generation = ++refreshGeneration.current;
      try {
        const response = await checked(
          await fetch(endpoint, {
            signal: controller.signal,
            cache: "no-store",
            headers: { "x-lzc-tenant": session.tenant?.id ?? "" },
          }),
        );
        const body = await response.json();
        if (
          controller.signal.aborted ||
          active.current ||
          generation !== refreshGeneration.current
        )
          return;
        const current = latestConversation.current;
        const next: Conversation | null = body.conversation ?? null;
        if (
          current?.id !== next?.id ||
          current?.revision !== next?.revision ||
          current?.stale !== next?.stale
        ) {
          setConversation(next);
          setSelectedPaths(null);
          setConfirmation(null);
          if (current)
            setNotice(
              "Der gemeinsame Chat wurde aktualisiert. Deine Nachricht bleibt erhalten.",
            );
        }
        setTemplateMessages(body.templateMessages ?? []);
        setPrivateConversation(body.privateConversation ?? null);
      } catch (reason) {
        if (
          !controller.signal.aborted &&
          generation === refreshGeneration.current
        )
          setError(
            reason instanceof AssistantFailureError
              ? reason
              : reason instanceof Error
                ? reason.message
                : "Anfrage fehlgeschlagen.",
          );
      }
    }
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 4000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [endpoint, binding?.revision, session.tenant?.id]);

  useEffect(() => {
    if (open && (conversation || previewText !== null) && messages.current)
      messages.current.scrollTop = messages.current.scrollHeight;
  }, [conversation, open, previewText]);

  useEffect(() => {
    if (confirmation && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [confirmation]);

  function sendReply(reply: string) {
    const next = [message.trim(), reply].filter(Boolean).join("\n\n");
    if (next.length > 4000) {
      setError(
        "Die Antwort ist zu lang. Bitte kürze deine Nachricht oder beantworte weniger Fragen gemeinsam.",
      );
      return;
    }
    void act("send", undefined, next);
  }

  const changes = conversation?.proposal?.changes ?? [];
  const values = isCommonDraft(draft) ? compileCommonConfiguration(draft) : {};
  const templates = isCommonDraft(draft) ? projectTemplateValues(draft) : {};
  const fields = assistantProposalFields(changes).filter((field) => {
    const [root, ...keys] = field.changePath.split(".");
    const value = [...keys, ...field.keys].reduce<unknown>(
      (current, key) =>
        assistantProposalValue(
          current && typeof current === "object"
            ? Object.fromEntries(Object.entries(current))
            : null,
          key,
        ),
      root === "projectTemplates"
        ? templates
        : effectiveInput(values, root ?? field.changePath),
    );
    if (
      assistantAdditiveField(field) &&
      Array.isArray(field.value) &&
      Array.isArray(value)
    ) {
      const before = Array.isArray(field.before) ? field.before : [];
      return field.value.some(
        (email) => !before.includes(email) && !value.includes(email),
      );
    }
    return !assistantValuesEqual(value ?? null, field.value ?? null);
  });
  const selected = (selectedPaths ?? fields.map((field) => field.id)).filter(
    (id) => fields.some((field) => field.id === id),
  );

  async function act(
    action: "send" | "accept" | "discard" | "remove" | "share",
    approved?: NonNullable<typeof confirmation>,
    outgoingMessage = message,
  ) {
    if (
      !endpoint ||
      !binding ||
      active.current ||
      lifetime.current?.signal.aborted
    )
      return;
    if (
      action === "accept" &&
      (!conversation || !savedDraft || selected.length === 0)
    )
      return;
    if (action === "discard" && !conversation?.proposal) return;
    if (
      action === "remove" &&
      !window.confirm(
        t(
          "Gemeinsames Gespräch und Vorschlag für diese Konfiguration endgültig löschen?",
        ),
      )
    )
      return;
    active.current = true;
    refreshGeneration.current++;
    setBusy(true);
    setProgress(null);
    setError("");
    setNotice("");
    const signal = lifetime.current?.signal;
    const acceptance: Acceptance | null =
      approved?.request ??
      (action === "accept" && conversation && savedDraft
        ? {
            revision: conversation.revision,
            baseRevision: conversation.baseRevision,
            selectedFields: selected,
            draft,
            savedDraft,
          }
        : null);
    if (action === "send") {
      setPreviewMessage(outgoingMessage);
      setPreviewText("");
    }
    try {
      if (
        acceptance &&
        !assistantValuesEqual(currentDraft.current, acceptance.draft)
      )
        throw new Error(errors.assistant_editor_changed);
      const response = await checked(
        await fetch(
          action === "accept" || action === "discard" || action === "share"
            ? `${endpoint}/${action === "share" ? "share-private" : action}`
            : endpoint,
          {
            method: action === "remove" ? "DELETE" : "POST",
            signal: signal ?? null,
            headers: {
              ...(action !== "remove"
                ? { "Content-Type": "application/json" }
                : {}),
              ...(action === "send"
                ? {
                    Accept: "application/x-ndjson",
                    "X-LZC-Assistant-Progress": "1",
                  }
                : {}),
              ...(action === "remove" && conversation
                ? {
                    "If-Match": `"${conversation.id}:${conversation.revision}"`,
                  }
                : {}),
              "x-lzc-csrf": session.csrfToken,
              "x-lzc-tenant": session.tenant?.id ?? "",
            },
            ...(action === "send"
              ? {
                  body: JSON.stringify({
                    revision: binding.revision,
                    message: outgoingMessage,
                    language: currentLanguage(),
                    conversation: conversation
                      ? { id: conversation.id, revision: conversation.revision }
                      : { id: null, revision: null },
                    draft,
                  }),
                }
              : action === "share"
                ? {
                    body: JSON.stringify({
                      conversationId: privateConversation?.id,
                      revision: privateConversation?.revision,
                    }),
                  }
                : action === "discard"
                  ? {
                      body: JSON.stringify({
                        conversationId: conversation?.id,
                        revision: conversation?.revision,
                      }),
                    }
                  : action === "accept"
                    ? {
                        body: JSON.stringify({
                          ...acceptance,
                          ...(approved
                            ? {
                                confirmedRevision:
                                  approved.configurationRevision,
                              }
                            : {}),
                        }),
                      }
                    : {}),
          },
        ),
      );
      if (signal?.aborted) return;
      if (action === "remove") {
        setConversation(null);
        return;
      }
      if (action === "share") {
        const body = await response.json();
        if (signal?.aborted) return;
        setConversation(body.conversation);
        setSelectedPaths(null);
        setNotice(
          "Dein Verlauf ist jetzt für berechtigte Mitglieder dieses Arbeitsbereichs sichtbar.",
        );
        return;
      }
      if (action === "discard") {
        const body = await response.json();
        if (signal?.aborted) return;
        setConversation(body.conversation);
        setSelectedPaths(null);
        setConfirmation(null);
        setNotice(
          "Vorschlag verworfen. Gespräch und Konfigurationsentwurf bleiben erhalten.",
        );
        return;
      }
      if (action === "send") {
        const body = await readAssistantResponse<{
          conversation: Conversation;
        }>(
          response,
          (text) => {
            if (!signal?.aborted) setPreviewText(text);
          },
          checked,
          (phase) => {
            if (!signal?.aborted) setProgress(phase);
          },
        );
        if (signal?.aborted) return;
        setConversation(body.conversation);
        setSelectedPaths(null);
        setMessage("");
      } else {
        const body = await response.json();
        const configuration = body.configuration;
        if (
          !acceptance ||
          !assistantValuesEqual(currentDraft.current, acceptance.draft)
        )
          throw new Error(errors.assistant_editor_changed);
        const candidate = readEditorDraft(configuration.draft);
        const persisted = readEditorDraft(body.savedConfiguration);
        setConversation(body.conversation);
        setSelectedPaths(null);
        setConfirmation(null);
        onAccepted(
          candidate,
          {
            id: configuration.id,
            revision: configuration.revision,
          },
          persisted,
        );
        setNotice(
          "Ausgewählte Vorschläge sind im lokalen Entwurf übernommen. Noch nicht gespeichert.",
        );
      }
    } catch (reason) {
      if (!signal?.aborted && reason instanceof MergeConfirmation && acceptance)
        setConfirmation({
          request: acceptance,
          conflicts: reason.conflicts,
          configurationRevision: reason.configurationRevision,
        });
      else if (!signal?.aborted)
        setError(
          reason instanceof AssistantFailureError
            ? reason
            : reason instanceof Error
              ? reason.message
              : "Anfrage fehlgeschlagen.",
        );
    } finally {
      active.current = false;
      if (!signal?.aborted) {
        setBusy(false);
        setProgress(null);
        setPreviewText(null);
      }
    }
  }

  const handover = templateMessages
    .filter((entry) => entry.role === "user")
    .map((entry) => entry.content)
    .join("\n\n");
  const review =
    t(
      "Gleiche die folgenden Anforderungen mit dem aktuellen Entwurf ab. Schlage nur noch fehlende Konfiguration vor. Berücksichtige spätere Korrekturen und frage nur bei offenen Entscheidungen nach.",
    ) +
    "\n\n" +
    handover;
  const canReview =
    binding &&
    !busy &&
    !confirmation &&
    !message &&
    !fields.length &&
    !conversation?.proposal?.questions?.length;
  function prepareReview(text: string) {
    setMessage(text);
    document.getElementById("assistant-message")?.focus();
  }
  return (
    <section className="assistant-chat" aria-label={t("Konfigurations-Chat")}>
      <div className="assistant-heading">
        <button
          type="button"
          className="button secondary"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <MessageSquare size={18} aria-hidden="true" />{" "}
          {t("Konfigurations-Chat")}
        </button>
        {conversation && (
          <button
            type="button"
            className="button secondary"
            title={t("Gespräch löschen")}
            aria-label={t("Gespräch löschen")}
            disabled={busy}
            onClick={() => void act("remove")}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {open && (
        <div className="assistant-body">
          <p className="field-hint">
            {t(
              "Berechtigte Teammitglieder können den Chat dieser Konfiguration lesen und fortsetzen.",
            )}
          </p>
          {templateMessages.length > 0 && (
            <details className="assistant-private-history">
              <summary>{t("Template-Beratung")}</summary>
              {templateMessages.map((entry) => (
                <p key={entry.id}>
                  <strong>
                    {t(entry.role === "user" ? "Du" : "Assistent")}
                  </strong>{" "}
                  · {entry.content}{" "}
                  {entry.role === "user" && (
                    <button
                      type="button"
                      className="text-button"
                      disabled={!canReview}
                      onClick={() => prepareReview(entry.content)}
                    >
                      {t("Im Chat bearbeiten")}
                    </button>
                  )}
                </p>
              ))}
            </details>
          )}
          {handover && canReview && (
            <div className="assistant-proposal">
              {review.length <= 4000 ? (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => prepareReview(review)}
                >
                  {t("Anforderungen mit Entwurf abgleichen")}
                </button>
              ) : (
                <strong>
                  {t(
                    "Für eine einzelne Nachricht ist die Beratung zu lang. Wähle oben eine Nachricht aus.",
                  )}
                </strong>
              )}
              <p className="field-hint">
                {t(
                  "Prüfe die vorbereitete Nachricht und sende sie ab. Du entscheidest, welche Änderungen du übernimmst.",
                )}
              </p>
            </div>
          )}
          {privateConversation && (
            <details className="assistant-private-history">
              <summary>{t("Bisheriger privater Verlauf")}</summary>
              <p>
                {t(
                  "Dieser ältere Verlauf ist nur für dich sichtbar. Du kannst ihn für diese Konfiguration teilen, solange noch kein gemeinsamer Verlauf besteht.",
                )}
              </p>
              {privateConversation.messages.map((entry) => (
                <div
                  className={`assistant-message ${entry.role}`}
                  key={entry.id}
                >
                  <strong>
                    {t(entry.role === "user" ? "Du" : "Assistent")}
                  </strong>
                  <p>{entry.content}</p>
                </div>
              ))}
              {!conversation && (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => void act("share")}
                >
                  {t("Privaten Verlauf für diese Konfiguration teilen")}
                </button>
              )}
            </details>
          )}
          {conversation && (
            <p className="muted">
              {t("Gespräch gültig bis")}{" "}
              {new Date(conversation.expiresAt).toLocaleDateString(
                currentLanguage() === "de" ? "de-DE" : "en-GB",
              )}
            </p>
          )}
          <div
            ref={messages}
            className="assistant-messages"
            role="log"
            aria-live="polite"
            aria-label={t("Gespräch")}
          >
            {conversation?.messages.map((entry) => (
              <div className={`assistant-message ${entry.role}`} key={entry.id}>
                <strong>
                  {entry.role === "user"
                    ? entry.authorId && entry.authorId !== session.user.id
                      ? (entry.authorName ?? t("Teammitglied"))
                      : t("Du")
                    : t("Assistent")}
                </strong>
                <p>{entry.content}</p>
                {entry.role === "assistant" && entry.recommendations && (
                  <AssistantRecommendations items={entry.recommendations} />
                )}
                {entry.proposalDiscarded && (
                  <small>{t("Vorschlag verworfen.")}</small>
                )}
              </div>
            ))}
            {previewText !== null && (
              <>
                <div className="assistant-message user">
                  <strong>{t("Du")}</strong>
                  <p>{previewMessage}</p>
                </div>
                <div className="assistant-message assistant">
                  <strong>{t("Assistent")}</strong>
                  <p>{previewText || t("Antwort wird vorbereitet…")}</p>
                  <small>{t("Vorläufig · Antwort wird geprüft")}</small>
                </div>
              </>
            )}
          </div>
          {(!binding || dirty) && (
            <div role="status">
              <p>
                {t(
                  binding
                    ? "Du hast ungespeicherte Editoränderungen. Chat und Vorschläge arbeiten mit deinem lokalen Entwurf. Speichern bleibt ein separater Schritt."
                    : "Speichere den Entwurf zuerst, damit der Chat mit einer gespeicherten Konfigurationsrevision arbeiten kann.",
                )}
              </p>
              <a className="text-button" href="#configuration-save">
                {t("Zum Speichern")}
              </a>
            </div>
          )}
          {conversation?.proposal && (
            <AssistantQuestions
              key={`${conversation.id}-${conversation.revision}`}
              questions={conversation.proposal.questions ?? []}
              disabled={!binding || busy}
              onReply={sendReply}
            />
          )}
          {conversation?.proposal && fields.length > 0 && (
            <div className="assistant-proposal">
              <h2>{t("Änderungsvorschlag")}</h2>
              <AssistantDefaults
                items={(conversation.proposal.defaults ?? []).filter((item) =>
                  fields.some(
                    (field) =>
                      field.path === item.path &&
                      (field.operation === "default" ||
                        assistantValuesEqual(field.value, item.value)),
                  ),
                )}
              />
              <div className="assistant-diff">
                <table>
                  <thead>
                    <tr>
                      <th>{t("Auswahl")}</th>
                      <th>{t("Feld")}</th>
                      <th>{t("Ausgangswert")}</th>
                      <th>{t("Vorschlag")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fields.map((field) => (
                      <tr key={field.id}>
                        <td>
                          <span className="assistant-diff-label">
                            {t("Auswahl")}
                          </span>
                          <input
                            type="checkbox"
                            aria-label={t("{{value0}} auswählen", {
                              value0: field.path,
                            })}
                            checked={selected.includes(field.id)}
                            disabled={busy || !!confirmation}
                            onChange={(event) =>
                              setSelectedPaths(
                                event.target.checked
                                  ? [...selected, field.id]
                                  : selected.filter(
                                      (path) => path !== field.id,
                                    ),
                              )
                            }
                          />
                        </td>
                        <td>
                          <span className="assistant-diff-label">
                            {t("Feld")}
                          </span>
                          <strong>
                            {labelFor(field.keys.at(-1) ?? field.changePath)}
                          </strong>
                          <code>{field.path}</code>
                        </td>
                        <td>
                          <span className="assistant-diff-label">
                            {t("Ausgangswert")}
                          </span>
                          <span>
                            {field.baselineAvailable !== false
                              ? proposalValue(field.before)
                              : t("Nicht mehr verfügbar")}
                          </span>
                        </td>
                        <td>
                          <span className="assistant-diff-label">
                            {t("Vorschlag")}
                          </span>
                          <span>
                            {field.removesEntry
                              ? t("Eintrag entfernen")
                              : proposalValue(field.value)}
                          </span>
                          {field.operation === "default" && (
                            <small>
                              {t("Zurück auf den nativen Standard.")}
                            </small>
                          )}
                          {field.operation === "replace" &&
                            !field.removesEntry && (
                              <small>
                                {t(
                                  "Vollständiger Ersatz; ausgelassene Einträge werden entfernt.",
                                )}
                              </small>
                            )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {conversation.stale && (
                <p role="alert">
                  {t(
                    "Der Vorschlag basiert auf einem älteren Stand. Bei der Übernahme werden die aktuellen Werte geprüft; nur tatsächliche Konflikte benötigen deine Bestätigung.",
                  )}
                </p>
              )}
              <p role="status">
                {t("{{selected}} von {{total}} Feldern ausgewählt.", {
                  selected: selected.length,
                  total: fields.length,
                })}{" "}
                {t("Nicht ausgewählte Vorschläge bleiben für später erhalten.")}
              </p>
              <button
                type="button"
                className="button secondary"
                disabled={
                  busy || !!confirmation || !savedDraft || selected.length === 0
                }
                onClick={() => void act("accept")}
              >
                <Check size={18} aria-hidden="true" />{" "}
                {t(
                  selected.length === fields.length
                    ? "Gesamten Vorschlag übernehmen"
                    : "Ausgewählte Felder übernehmen",
                )}
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => void act("discard")}
              >
                <Trash2 size={18} aria-hidden="true" />{" "}
                {t("Vorschlag verwerfen")}
              </button>
            </div>
          )}
          {conversation?.proposal && fields.length === 0 && (
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => void act("discard")}
            >
              <Trash2 size={18} aria-hidden="true" /> {t("Vorschlag verwerfen")}
            </button>
          )}
          <p className="muted">
            {t(
              "Vorschläge werden nur in den lokalen Entwurf übernommen. Erst „Konfiguration speichern“ speichert die Änderungen. Keine Cloud-Ausführung.",
            )}
          </p>
          {notice && <p role="status">{t(notice)}</p>}
          {error && <p role="alert">{errorText}</p>}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void act("send");
            }}
          >
            <label htmlFor="assistant-message">{t("Deine Nachricht")}</label>
            <div className="assistant-compose">
              <textarea
                id="assistant-message"
                rows={3}
                maxLength={4000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder={t("Was soll diese Umgebung leisten?")}
                disabled={!binding || busy || !!confirmation}
              />
              <button
                type="submit"
                className="button primary"
                aria-label={t("Nachricht senden")}
                title={t("Nachricht senden")}
                disabled={!binding || busy || !!confirmation || !message.trim()}
              >
                <Send size={18} aria-hidden="true" />
              </button>
            </div>
            {busy && (
              <p role="status">
                {t(
                  progress
                    ? {
                        preparing: "Anfrage wird vorbereitet …",
                        catalogues:
                          "Aktuelle Service-Angebote werden abgerufen …",
                        consulting: "Deine Anfrage wird bearbeitet …",
                        checking:
                          "Antwort und Vorschlag werden fachlich geprüft …",
                        finishing: "Antwort wird bereitgestellt …",
                      }[progress]
                    : "Anfrage läuft…",
                )}
              </p>
            )}
          </form>
        </div>
      )}
      {confirmation && (
        <dialog
          ref={dialog}
          className="assistant-conflicts"
          aria-labelledby="assistant-conflicts-title"
          onCancel={(event) => {
            event.preventDefault();
            setConfirmation(null);
          }}
        >
          <h2 id="assistant-conflicts-title">
            {t("Zwischenzeitliche Änderungen prüfen")}
          </h2>
          <p>
            {t(
              "Einige Ausgangswerte wurden inzwischen geändert. Möchtest du die folgenden Werte trotzdem in deinen lokalen Entwurf übernehmen? Es wird noch nichts gespeichert.",
            )}
          </p>
          {confirmation.conflicts.length === 0 && (
            <p>
              {t(
                "Die gespeicherte Revision hat sich erneut geändert. Bitte prüfe den aktuellen Abgleich und bestätige nochmals.",
              )}
            </p>
          )}
          <ul>
            {confirmation.conflicts.map((conflict) => (
              <li key={`${conflict.kind}:${conflict.path}`}>
                <code>{conflict.path}</code>
                {conflict.kind === "editor" ? (
                  <p>
                    {t(
                      "Deine manuelle Editoränderung überschreibt eine zwischenzeitlich gespeicherte Änderung. Inhalte geschützter Felder werden hier nicht angezeigt.",
                    )}
                  </p>
                ) : (
                  <>
                    <p>
                      {t("Aktuell: {{value0}}", {
                        value0: proposalValue(conflict.current),
                      })}
                    </p>
                    <p>
                      {t("Vorschlag: {{value0}}", {
                        value0: proposalValue(conflict.value),
                      })}
                    </p>
                    {!conflict.baselineAvailable && (
                      <p>
                        {t(
                          "Der ursprüngliche Ausgangswert dieses älteren Vorschlags ist nicht mehr verfügbar. Bitte prüfe die Werte ausdrücklich.",
                        )}
                      </p>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          <div className="button-row">
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => setConfirmation(null)}
            >
              {t("Abbrechen")}
            </button>
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() => void act("accept", confirmation)}
            >
              {t("Trotzdem in Entwurf übernehmen")}
            </button>
          </div>
          {error && <p role="alert">{errorText}</p>}
        </dialog>
      )}
    </section>
  );
}

function proposalValue(value: unknown): string {
  if (value == null) return t("Nicht gesetzt");
  if (Array.isArray(value))
    return value.length ? value.map(proposalValue).join(", ") : "[]";
  if (typeof value === "object") {
    const entries = Object.entries(value);
    return entries.length
      ? `{ ${entries.map(([key, entry]) => `${labelFor(key)}: ${proposalValue(entry)}`).join("; ")} }`
      : "{}";
  }
  if (typeof value === "boolean") return t(value ? "Ja" : "Nein");
  return String(value);
}
