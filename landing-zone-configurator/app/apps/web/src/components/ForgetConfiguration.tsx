import { operationFailureSchema } from "@lzc/contracts";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { t } from "../i18n";
import type { Session } from "./Account";

const previewSchema = z.strictObject({
  configurationId: z.uuid(),
  revision: z.number().int().positive(),
  counts: z.record(z.string(), z.number().int().nonnegative()),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
const failures: Record<string, string> = {
  configuration_operation_failed:
    "Beim Löschen ist ein interner Fehler aufgetreten. Gib die Diagnose-ID an den Betreiber weiter.",
  configuration_operation_timeout:
    "Der Vorgang hat das Zeitlimit erreicht. Aktualisiere die Konfigurationsliste und prüfe das Ergebnis vor einem neuen Versuch.",
  configuration_operation_unavailable:
    "Der Konfigurationsdienst ist vorübergehend nicht erreichbar. Versuche es später erneut.",
  authentication_required:
    "Deine Sitzung ist abgelaufen. Melde dich erneut an und lade die Löschvorschau neu.",
  invalid_request_origin_or_csrf:
    "Deine Anmeldung konnte für diesen Vorgang nicht bestätigt werden. Lade die Seite neu und versuche es erneut.",
  invalid_configuration_request:
    "Die Bestätigung ist unvollständig oder ungültig. Lade die Löschvorschau erneut.",
  configuration_forget_shared_state:
    "Diese Konfiguration teilt Daten mit einer anderen Konfiguration. Gemeinsam genutzte Daten können hier nicht gelöscht werden.",
  configuration_forget_scope_unsupported:
    "Die zugehörigen Daten können nicht vollständig und sicher zugeordnet werden. Es wurde nichts gelöscht.",
  configuration_changed:
    "Der Datenbestand hat sich geändert. Lade die Löschvorschau erneut und prüfe sie.",
  configuration_access_denied:
    "Nur Workspace-Verantwortliche mit Plattformberechtigung dürfen eine Konfiguration endgültig vergessen.",
};
function category(table: string) {
  if (table === "lzc.configurations") return "Konfigurationen";
  if (table.includes("assistant")) return "Chat-Daten";
  if (table.includes("notifications")) return "Benachrichtigungen";
  if (table.includes("retirement") || table.includes("expiry"))
    return "Rückbau-Daten";
  if (table.includes("application")) return "Application-Landing-Zone-Daten";
  if (table.includes("state")) return "States und Zuordnungen";
  return "Plan-, Apply- und Ausführungsdaten";
}
export function ForgetConfiguration({
  session,
  configuration,
  onForgot,
}: {
  session: Session;
  configuration: { id: string; name: string; revision: number };
  onForgot: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [preview, setPreview] = useState<z.infer<typeof previewSchema> | null>(
    null,
  );
  const [failure, setFailure] = useState<{
    status: number;
    code?: string | undefined;
    reference?: string | undefined;
  } | null>(null);
  const [name, setName] = useState(""),
    [local, setLocal] = useState(false),
    [cloud, setCloud] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    request = useRef<AbortController | null>(null);
  const identity = `${session.tenant?.id}:${configuration.id}:${configuration.revision}`;
  const current = useRef(identity);
  current.current = identity;
  // The parent keys this component by workspace, configuration and revision.
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  async function perform(remove: boolean) {
    const owner = identity;
    request.current?.abort();
    const abort = new AbortController();
    request.current = abort;
    setOpen(true);
    setBusy(true);
    setError("");
    setFailure(null);
    if (!remove) {
      setPreview(null);
      setName("");
      setLocal(false);
      setCloud(false);
    }
    try {
      const base = `/api/v1/configurations/${configuration.id}/forget`;
      const response = await fetch(
        remove ? base : `${base}?revision=${configuration.revision}`,
        {
          method: remove ? "POST" : "GET",
          signal: abort.signal,
          credentials: "same-origin",
          headers: {
            "x-lzc-tenant": session.tenant?.id ?? "",
            ...(remove
              ? {
                  "content-type": "application/json",
                  "x-lzc-csrf": session.csrfToken,
                }
              : {}),
          },
          ...(remove
            ? {
                body: JSON.stringify({
                  revision: configuration.revision,
                  sha256: preview?.sha256,
                  name,
                  confirmLocalDeletion: true,
                  confirmCloudUnchanged: true,
                }),
              }
            : {}),
        },
      );
      if (!response.ok) {
        const parsed = operationFailureSchema.safeParse(
          await response.json().catch(() => ({})),
        );
        const body = parsed.success ? parsed.data : undefined;
        if (current.current !== owner || abort.signal.aborted) return;
        setFailure({
          status: response.status,
          code: body?.error,
          reference: body?.diagnosticReference,
        });
        throw Error(
          (body && failures[body.error]) ??
            (response.status >= 500
              ? failures.configuration_operation_failed
              : undefined) ??
            "Das Ergebnis konnte nicht bestätigt werden. Aktualisiere die Konfigurationsliste, bevor du es erneut versuchst.",
        );
      }
      if (current.current !== owner || abort.signal.aborted) return;
      if (remove) {
        setOpen(false);
        await onForgot();
      } else {
        const value = previewSchema.parse(await response.json());
        if (
          value.configurationId !== configuration.id ||
          value.revision !== configuration.revision
        )
          throw Error();
        setPreview(value);
      }
    } catch (cause) {
      if (!abort.signal.aborted && current.current === owner)
        setError(
          cause instanceof Error &&
            Object.values(failures).includes(cause.message)
            ? cause.message
            : "Das Ergebnis konnte nicht bestätigt werden. Aktualisiere die Konfigurationsliste, bevor du es erneut versuchst.",
        );
    } finally {
      if (current.current === owner) setBusy(false);
    }
  }
  const counts: Record<string, number> = {};
  for (const [table, count] of Object.entries(preview?.counts ?? {})) {
    const group = category(table);
    counts[group] = (counts[group] ?? 0) + count;
  }
  return (
    <>
      <button
        type="button"
        className="text-button"
        onClick={() => void perform(false)}
      >
        {t("Konfiguration endgültig vergessen")}
      </button>
      {open && (
        <dialog
          className="configuration-forget-dialog"
          ref={dialog}
          onCancel={(event) => {
            if (busy) event.preventDefault();
          }}
          onClose={() => {
            request.current?.abort();
            setOpen(false);
          }}
          aria-label={t("Konfiguration endgültig vergessen")}
        >
          <h3>
            {t("Konfiguration endgültig vergessen")}: {configuration.name}
          </h3>
          <p>
            {t(
              "Dies entfernt die Konfiguration und alle eindeutig zugehörigen lokalen Daten einschließlich Chat, States, Plänen, Applies, Application-Bestellungen und Rückbauversuchen. Der Vorgang kann nicht rückgängig gemacht werden.",
            )}
          </p>
          <p>
            {t(
              "Ein technischer Löschvermerk ohne Konfigurationsinhalte bleibt erhalten.",
            )}
          </p>
          <p>
            {t(
              "Offene Ausführungsfreigaben und automatische Aufträge werden entfernt. Eigene Runner werden im Hintergrund beendet. Bereits erfolgte Cloud-Änderungen werden nicht rückgängig gemacht.",
            )}
          </p>
          <p>
            {t(
              "Es werden keine Cloud-Ressourcen oder externen State-Objekte gelöscht. Workspace, Benutzer und gemeinsam genutzte Zugangsprofile bleiben erhalten.",
            )}
          </p>
          {busy && <p role="status">{t("Datenbestand wird geprüft …")}</p>}
          {error && (
            <div role="alert">
              <p>{t(error)}</p>
              {failure && (
                <p>
                  {t("HTTP-Status")}: {failure.status}
                </p>
              )}
              {failure?.code && (
                <p>
                  {t("Fehlercode")}: <code>{failure.code}</code>
                </p>
              )}
              {failure?.reference && (
                <p>
                  {t("Diagnose-ID")}: <code>{failure.reference}</code>
                </p>
              )}
            </div>
          )}
          {preview && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void perform(true);
              }}
            >
              <h4>{t("Zu löschende lokale Datensätze")}</h4>
              <ul>
                {Object.entries(counts).map(([label, count]) => (
                  <li key={label}>
                    {t(label)}: {count}
                  </li>
                ))}
              </ul>
              <label>
                {t("Konfigurationsnamen zur Bestätigung eingeben")}
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="off"
                  required
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={local}
                  onChange={(event) => setLocal(event.target.checked)}
                />
                {t("Alle angezeigten lokalen Daten unwiederbringlich löschen.")}
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={cloud}
                  onChange={(event) => setCloud(event.target.checked)}
                />
                {t(
                  "Ich habe die Cloud-Umgebung separat bereinigt oder übernehme ihre weitere Bereinigung unabhängig vom Configurator.",
                )}
              </label>
              <button
                type="submit"
                className="button primary"
                disabled={
                  busy || !local || !cloud || name !== configuration.name
                }
              >
                {t("Lokale Daten endgültig löschen")}
              </button>
            </form>
          )}
          {
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => void perform(false)}
            >
              {t("Löschvorschau erneut laden")}
            </button>
          }
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => setOpen(false)}
          >
            {t("Abbrechen")}
          </button>
        </dialog>
      )}
    </>
  );
}
