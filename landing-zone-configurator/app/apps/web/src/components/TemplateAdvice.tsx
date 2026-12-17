import { type CommonConfiguration, readCommonConfiguration } from "@lzc/domain";
import { MessageSquare, Send, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AssistantFailureError } from "../assistant-errors";
import { readAssistantResponse } from "../assistant-stream";
import { currentLanguage, t } from "../i18n";
import { describe, templates } from "../templates";
import type { Session } from "./Account";
import { AdviceBasics, type Basics } from "./AdviceBasics";
import {
  type AssistantQuestion,
  AssistantQuestions,
} from "./AssistantQuestions";
import { labelFor } from "./feature-labels";
import { proposalValue } from "./proposal-value";

export type AdviceSelection = {
  id: string;
  revision: number;
  includeBasics: boolean;
};
type Advice = {
  revision: number;
  id: string;
  expiresAt: string;
  stale: boolean;
  messages: { id: string; role: string; content: string }[];
  recommendation: {
    basics?: Basics;
    templateId: string | null;
    explanation: string;
    questions: (AssistantQuestion | string)[];
  } | null;
};
const endpoint = "/api/v1/configurations/template-advice";
async function checked(response: Response) {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const messages: Record<string, string> = {
      assistant_invalid_request:
        "Bitte keine Zugangsdaten senden. Die Nachricht darf höchstens 4000 Zeichen enthalten.",
      assistant_busy:
        "Die Beratung ist ausgelastet. Bitte später erneut versuchen.",
      assistant_inference_failed:
        "Die Modellantwort konnte nicht sicher verarbeitet werden. Bitte versuche die Anfrage erneut; es wurde keine Empfehlung übernommen.",
      authentication_required:
        "Die Anmeldung ist abgelaufen. Bitte erneut mit STACKIT anmelden.",
      configuration_access_denied:
        "Für die Template-Beratung sind aktuelle Plattformrechte erforderlich.",
      assistant_conversation_full:
        "Das Gespräch ist voll. Bitte löschen und neu beginnen.",
      assistant_conversation_changed:
        "Das Gespräch wurde geändert. Bitte die Seite neu laden.",
      invalid_request_origin_or_csrf:
        "Bitte über den lokalen Login-Zugang erneut anmelden.",
    };
    const failure = AssistantFailureError.from(body);
    if (failure) throw failure;
    throw new Error(
      messages[body.error] ??
        "Die Template-Beratung ist derzeit nicht verfügbar. Du kannst weiterhin eine Vorlage aus der Liste wählen.",
    );
  }
  return response;
}

export function TemplateAdvice({
  session,
  onChoose,
  onStart,
}: {
  session: Session;
  onStart: (id: string, selection: AdviceSelection, basics?: Basics) => void;
  onChoose: (id: string, selection: AdviceSelection, basics?: Basics) => void;
}) {
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [useBasics, setUseBasics] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | AssistantFailureError>("");
  const errorText =
    error instanceof AssistantFailureError ? error.localize() : t(error);
  const [busy, setBusy] = useState(false);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewMessage, setPreviewMessage] = useState("");
  const lifetime = useRef<AbortController | null>(null);
  const active = useRef(false);
  const messages = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    void fetch(endpoint, {
      signal: controller.signal,
      cache: "no-store",
      headers: { "x-lzc-tenant": session.tenant?.id ?? "" },
    })
      .then(checked)
      .then((response) => response.json())
      .then((body) => {
        if (!controller.signal.aborted) setAdvice(body.advice);
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setError(
            reason instanceof AssistantFailureError ? reason : reason.message,
          );
      });
    return () => controller.abort();
  }, [session.tenant?.id]);
  useEffect(() => {
    if ((advice || previewText !== null) && messages.current)
      messages.current.scrollTop = messages.current.scrollHeight;
  }, [advice, previewText]);

  async function act(remove: boolean, outgoingMessage = message) {
    const controller = lifetime.current;
    if (!controller || controller.signal.aborted || active.current) return;
    if (
      remove &&
      !window.confirm(t("Template-Beratung und Empfehlung endgültig löschen?"))
    )
      return;
    active.current = true;
    setBusy(true);
    setError("");
    if (!remove) {
      setPreviewMessage(outgoingMessage);
      setPreviewText("");
    }
    try {
      const response = await checked(
        await fetch(endpoint, {
          method: remove ? "DELETE" : "POST",
          signal: controller.signal,
          headers: {
            "x-lzc-csrf": session.csrfToken,
            "x-lzc-tenant": session.tenant?.id ?? "",
            ...(!remove ? { "Content-Type": "application/json" } : {}),
            ...(!remove ? { Accept: "application/x-ndjson" } : {}),
          },
          ...(!remove
            ? {
                body: JSON.stringify({
                  message: outgoingMessage,
                  language: currentLanguage(),
                }),
              }
            : {}),
        }),
      );
      const body = remove
        ? null
        : await readAssistantResponse<{ advice: Advice }>(
            response,
            (text) => {
              if (!controller.signal.aborted) setPreviewText(text);
            },
            checked,
          );
      if (controller.signal.aborted) return;
      setAdvice(body?.advice ?? null);
      if (!remove) setMessage("");
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(
          reason instanceof AssistantFailureError
            ? reason
            : reason instanceof Error
              ? reason.message
              : "Beratung fehlgeschlagen.",
        );
    } finally {
      active.current = false;
      if (!controller.signal.aborted) {
        setBusy(false);
        setPreviewText(null);
      }
    }
  }
  const recommended = templates.find(
    (template) => template.id === advice?.recommendation?.templateId,
  );
  function sendReply(reply: string) {
    const next = [message.trim(), reply].filter(Boolean).join("\n\n");
    if (next.length > 4000) {
      setError(
        "Die Antwort ist zu lang. Bitte kürze deine Nachricht oder beantworte weniger Fragen gemeinsam.",
      );
      return;
    }
    void act(false, next);
  }
  return (
    <section className="assistant-chat" aria-label={t("Template-Beratung")}>
      <div className="assistant-heading">
        <h2>
          <MessageSquare size={18} aria-hidden="true" />{" "}
          {t("Template-Beratung")}
        </h2>
        {advice && (
          <button
            type="button"
            className="button secondary"
            aria-label={t("Template-Beratung löschen")}
            title={t("Template-Beratung löschen")}
            disabled={busy}
            onClick={() => void act(true)}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="assistant-body">
        <div
          ref={messages}
          className="assistant-messages"
          role="log"
          aria-live="polite"
          aria-label={t("Template-Gespräch")}
        >
          {advice?.messages.map((entry) => (
            <div className={`assistant-message ${entry.role}`} key={entry.id}>
              <strong>{t(entry.role === "user" ? "Du" : "Assistent")}</strong>
              <p>{entry.content}</p>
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
        {advice?.recommendation && !advice.stale && (
          <AssistantQuestions
            key={`${advice.id}-${advice.messages.length}`}
            questions={advice.recommendation.questions ?? []}
            disabled={busy}
            onReply={sendReply}
          />
        )}
        {recommended && advice && (
          <div className="assistant-proposal">
            <h3>
              {t("Empfehlung:")} {describe(recommended).title}
            </h3>
            <p>{describe(recommended).description}</p>
            {advice?.recommendation?.basics && (
              <>
                <AdviceBasics values={advice.recommendation.basics} />
                <label>
                  <input
                    type="checkbox"
                    checked={useBasics}
                    onChange={(event) => setUseBasics(event.target.checked)}
                  />{" "}
                  {t("Diese Angaben im neuen Entwurf verwenden")}
                </label>
              </>
            )}
            <p>
              {t(
                "Beim Start prüft der Assistent automatisch deine Anforderungen. Bestätige gewünschte Änderungen direkt im Entwurf. Mit „Template-Beratung übernehmen“ teilst du das Gespräch beim Speichern im Arbeitsbereich.",
              )}
            </p>
            <button
              type="button"
              className="button primary"
              disabled={busy || advice?.stale}
              onClick={() =>
                onStart(
                  recommended.id,
                  {
                    id: advice.id,
                    revision: advice.revision,
                    includeBasics: useBasics,
                  },
                  useBasics ? advice?.recommendation?.basics : undefined,
                )
              }
            >
              {t("Entwurf mit dieser Vorlage starten")}
            </button>{" "}
            <button
              type="button"
              className="button secondary"
              disabled={busy || advice?.stale}
              onClick={() =>
                onChoose(
                  recommended.id,
                  {
                    id: advice.id,
                    revision: advice.revision,
                    includeBasics: useBasics,
                  },
                  useBasics ? advice?.recommendation?.basics : undefined,
                )
              }
            >
              {t("Vorlage ansehen")}
            </button>
          </div>
        )}
        {advice?.stale && (
          <p role="alert">
            {t(
              "Der Vorlagenstand wurde geändert. Bitte die Empfehlung erneut prüfen lassen.",
            )}
          </p>
        )}
        {error && <p role="alert">{errorText}</p>}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void act(false);
          }}
        >
          <label htmlFor="template-advice-message">
            {t("Welche Umgebung brauchst du?")}
          </label>
          <div className="assistant-compose">
            <textarea
              id="template-advice-message"
              rows={3}
              maxLength={4000}
              placeholder={t(
                "Zum Beispiel: Zwei Teams, öffentliche APIs und eine gemeinsame Verbindung ins Unternehmensnetz.",
              )}
              value={message}
              disabled={busy}
              onChange={(event) => setMessage(event.target.value)}
            />
            <button
              type="submit"
              className="button primary"
              title={t("Anfrage senden")}
              aria-label={t("Template-Anfrage senden")}
              disabled={busy || !message.trim()}
            >
              <Send size={18} aria-hidden="true" />
            </button>
          </div>
          {busy && <p role="status">{t("Beratung läuft…")}</p>}
        </form>
      </div>
    </section>
  );
}

type Review = {
  explanation: string;
  questions: AssistantQuestion[];
  fields: { path: string; before: unknown; value: unknown }[];
  candidate?: CommonConfiguration;
};

export function TemplateReview({
  session,
  draft,
  selection,
  onClose,
  onApply,
}: {
  session: Session;
  draft: CommonConfiguration;
  selection: AdviceSelection;
  onClose: () => void;
  onApply: (next: CommonConfiguration) => void;
}) {
  const [request, setRequest] = useState({ draft, answers: [] as string[] });
  const [result, setResult] = useState<Review | null>(null);
  const [error, setError] = useState("");
  const changed = request.draft !== draft;
  const tenant = session.tenant?.id;
  const csrf = session.csrfToken;
  useEffect(() => {
    if (changed) return;
    const controller = new AbortController();
    const signal = controller.signal;
    async function run() {
      try {
        const response = await checked(
          await fetch(endpoint + "/review", {
            method: "POST",
            signal,
            cache: "no-store",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/x-ndjson",
              "x-lzc-tenant": tenant ?? "",
              "x-lzc-csrf": csrf,
            },
            body: JSON.stringify({
              ...selection,
              ...request,
              language: currentLanguage(),
            }),
          }),
        );
        const review = await readAssistantResponse<Review>(
          response,
          () => {},
          checked,
        );
        if (!signal.aborted) setResult(review);
      } catch (reason) {
        if (!signal.aborted)
          setError(
            reason instanceof AssistantFailureError
              ? reason.localize()
              : t(
                  reason instanceof Error
                    ? reason.message
                    : "Beratung fehlgeschlagen.",
                ),
          );
      }
    }
    // Schedule only the committed mount, including in React StrictMode.
    const timer = window.setTimeout(() => void run(), 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [request, selection, changed, tenant, csrf]);
  function retry(reply?: string) {
    setError("");
    setResult(null);
    setRequest({
      draft,
      answers: reply ? [...request.answers, reply] : request.answers,
    });
  }
  return (
    <section className="panel" aria-label={t("Anforderungen aus der Beratung")}>
      <h2>{t("Anforderungen aus der Beratung")}</h2>
      {changed || error ? (
        <>
          <p role="alert">
            {changed
              ? t(
                  "Du hast den Entwurf geändert. Prüfe deine Anforderungen erneut, um die Änderungen zu berücksichtigen.",
                )
              : error}
          </p>
          <button
            type="button"
            className="button secondary"
            onClick={() => retry()}
          >
            {t("Erneut prüfen")}
          </button>
        </>
      ) : !result ? (
        <p role="status">
          {t(
            "Der Assistent prüft, welche Anforderungen die Vorlage bereits erfüllt …",
          )}
        </p>
      ) : (
        <>
          <p role="status">{result.explanation}</p>
          {result.fields.length > 0 && result.candidate && (
            <>
              <div className="assistant-diff">
                <table>
                  <thead>
                    <tr>
                      <th>{t("Feld")}</th>
                      <th>{t("Ausgangswert")}</th>
                      <th>{t("Vorschlag")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.fields.map((field) => (
                      <tr key={field.path}>
                        <td>
                          <span className="assistant-diff-label">
                            {t("Feld")}
                          </span>
                          <strong>
                            {labelFor(
                              field.path.split(".").at(-1) ?? field.path,
                            )}
                          </strong>
                          <code>{field.path}</code>
                        </td>
                        <td>
                          <span className="assistant-diff-label">
                            {t("Ausgangswert")}
                          </span>
                          {proposalValue(field.before)}
                        </td>
                        <td>
                          <span className="assistant-diff-label">
                            {t("Vorschlag")}
                          </span>
                          {proposalValue(field.value)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  if (result.candidate)
                    onApply(readCommonConfiguration(result.candidate));
                }}
              >
                {t("Änderungen in den Entwurf übernehmen")}
              </button>
            </>
          )}
          {result.questions.length > 0 && (
            <AssistantQuestions
              questions={result.questions}
              disabled={false}
              onReply={(reply) => retry(reply)}
            />
          )}
        </>
      )}{" "}
      <button type="button" className="button secondary" onClick={onClose}>
        {t(result || error || changed ? "Schließen" : "Prüfung abbrechen")}
      </button>
    </section>
  );
}
