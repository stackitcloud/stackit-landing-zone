import {
  type CommonConfiguration,
  readCommonConfiguration,
  type TfvarsImportIssue,
} from "@lzc/domain";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import type { Session } from "./Account";

type Preview = {
  issues: TfvarsImportIssue[];
  draft?: CommonConfiguration;
  groups?: { key: string; title: string; inputs: string[] }[];
};
const failures: Record<string, string> = {
  configuration_import_too_large:
    "Die Datei ist größer als 256 KiB. Bitte verkleinere sie.",
  configuration_import_busy:
    "Es werden gerade andere Dateien geprüft. Bitte versuche es gleich erneut.",
  configuration_import_unavailable:
    "Der Dateiimport ist gerade nicht verfügbar. Deine Datei wurde nicht gespeichert. Bitte versuche es später erneut.",
  configuration_access_denied:
    "Du hast in diesem Arbeitsbereich keine Berechtigung, Konfigurationen zu importieren.",
};
const issueMessages: Record<string, string> = {
  syntax: "Die Datei enthält einen Syntaxfehler.",
  "attributes-only":
    "Erlaubt sind Variablenzuweisungen, keine Ressourcen-, Provider- oder Modulblöcke.",
  "constant-values-only":
    "Verwende konkrete Werte statt Variablenreferenzen oder Funktionsaufrufen.",
  "secret-requires-server-binding":
    "Zugangsdaten gehören in ein Zugangsprofil. Entferne dieses Feld aus der Datei.",
  "unknown-input":
    "Dieses Feld wird vom aktuellen Accelerator nicht unterstützt.",
  "unknown-field":
    "Dieses Feld wird vom aktuellen Accelerator nicht unterstützt.",
  empty: "Die Datei enthält keine Konfiguration.",
  "too-complex": "Die Konfiguration ist zu groß oder zu tief verschachtelt.",
  "too-large": "Die Datei ist größer als 256 KiB. Bitte verkleinere sie.",
};
export function ImportConfiguration({
  session,
  beforeSave,
  onImported,
}: {
  session: Session;
  beforeSave: () => boolean;
  onImported: (configuration: {
    id: string;
    revision: number;
    draft: CommonConfiguration;
  }) => Promise<void>;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null),
    [name, setName] = useState("");
  const [error, setError] = useState(""),
    [preview, setPreview] = useState<Preview | null>(null);
  const dialog = useRef<HTMLDialogElement>(null),
    request = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  function close() {
    request.current?.abort();
    dialog.current?.close();
    setFile(null);
    setPreview(null);
    setError("");
    setBusy(false);
    setOpen(false);
  }
  async function perform(save: boolean) {
    if (!file || !name.trim() || busy) return;
    if (save && (!preview?.draft || !beforeSave())) return;
    request.current?.abort();
    const abort = new AbortController();
    request.current = abort;
    setBusy(true);
    setError("");
    try {
      if (file.size > 256 * 1024)
        throw Error(failures.configuration_import_too_large);
      const body = save
        ? { draft: preview?.draft }
        : {
            content: await file.text(),
            name: name.trim(),
            format: file.name.toLowerCase().endsWith(".json") ? "json" : "hcl",
          };
      if (abort.signal.aborted) return;
      const response = await fetch(
        save
          ? "/api/v1/configurations"
          : "/api/v1/configurations/import/preview",
        {
          method: "POST",
          signal: abort.signal,
          credentials: "same-origin",
          headers: {
            "content-type": "application/json",
            "x-lzc-csrf": session.csrfToken,
            "x-lzc-tenant": session.tenant?.id ?? "",
          },
          body: JSON.stringify(body),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw Error(
          failures[result.error] ??
            "Der Import konnte nicht abgeschlossen werden. Prüfe deine Berechtigung und versuche es erneut.",
        );
      if (abort.signal.aborted) return;
      if (save) {
        const draft = readCommonConfiguration(result.configuration.draft);
        await onImported({ ...result.configuration, draft });
        close();
      } else
        setPreview({
          ...result,
          ...(result.draft
            ? { draft: readCommonConfiguration(result.draft) }
            : {}),
        });
    } catch (failure) {
      if (!abort.signal.aborted)
        setError(
          failure instanceof Error
            ? failure.message
            : "Der Import konnte nicht abgeschlossen werden.",
        );
    } finally {
      if (!abort.signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="button secondary"
        onClick={() => {
          setFile(null);
          setName("");
          setPreview(null);
          setError("");
          setOpen(true);
        }}
      >
        {t("Konfiguration importieren")}
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="configuration-import-dialog"
          aria-labelledby="configuration-import-title"
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void perform(Boolean(preview?.draft));
            }}
          >
            <div className="configuration-import-heading">
              <h2 id="configuration-import-title">
                {t("Konfiguration importieren")}
              </h2>
              <button
                type="button"
                className="text-button"
                aria-label={t("Schließen")}
                onClick={close}
              >
                ×
              </button>
            </div>
            <p className="muted">
              {t(
                "Importiere eine Accelerator-Konfiguration, prüfe die Vorschau und speichere sie als neue Konfiguration.",
              )}
            </p>
            <ol
              className="configuration-import-steps"
              aria-label={t("Importschritte")}
            >
              <li aria-current={!preview ? "step" : undefined}>
                {t("Datei auswählen")}
              </li>
              <li aria-current={preview ? "step" : undefined}>
                {t("Vorschau prüfen")}
              </li>
              <li>{t("Als neue Konfiguration speichern")}</li>
            </ol>
            {!preview?.draft ? (
              <>
                <label>
                  {t("Konfigurationsdatei")}
                  {/* Native file filters can hide unregistered .tfvars files.
                      The preview parser validates their contents. */}
                  <input
                    ref={fileInput}
                    className="sr-only"
                    aria-label={t("Konfigurationsdatei")}
                    type="file"
                    disabled={busy}
                    onChange={(event) => {
                      const next = event.target.files?.[0] ?? null;
                      setFile(next);
                      setPreview(null);
                      setError("");
                      if (next && !name)
                        setName(
                          next.name
                            .replace(/\.tfvars(?:\.json)?$/i, "")
                            .slice(0, 64),
                        );
                    }}
                  />
                </label>
                <div className="configuration-import-file">
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() => fileInput.current?.click()}
                  >
                    {t("Datei auswählen")}
                  </button>
                  <span>{file?.name ?? t("Keine Datei ausgewählt")}</span>
                </div>
                <p className="muted">
                  {t(
                    "Unterstützt: .tfvars und .tfvars.json · maximal 256 KiB. Zugangsdaten separat im Zugangsprofil hinterlegen.",
                  )}
                </p>
                <label>
                  {t("Name der neuen Konfiguration")}
                  <input
                    value={name}
                    maxLength={64}
                    required
                    disabled={busy}
                    onChange={(event) => {
                      setName(event.target.value);
                      setPreview(null);
                    }}
                  />
                </label>
              </>
            ) : (
              <div className="configuration-import-source">
                <strong>{name}</strong>
                <span className="muted">{file?.name}</span>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => setPreview(null)}
                >
                  {t("Datei oder Namen ändern")}
                </button>
              </div>
            )}
            {error && <p role="alert">{t(error)}</p>}
            {preview?.issues.length ? (
              <section role="alert">
                <h3>{t("Bitte korrigiere die Datei")}</h3>
                <ul>
                  {preview.issues.map((issue) => (
                    <li
                      key={`${issue.code}:${issue.path}:${issue.line}:${issue.column}`}
                    >
                      {issue.path && <code>{issue.path}: </code>}
                      {t(
                        issueMessages[issue.code] ??
                          "Der Wert entspricht nicht dem Accelerator-Schema.",
                      )}
                      {issue.line && (
                        <>
                          {" "}
                          {t("Zeile {{value0}}, Spalte {{value1}}", {
                            value0: issue.line,
                            value1: issue.column ?? 1,
                          })}
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {preview?.draft && (
              <section
                className="configuration-import-preview"
                aria-label={t("Importvorschau")}
              >
                <h3>{t("Bereit zum Import")}</h3>
                <p>
                  {t(
                    "Die Datei ist mit dem aktuellen Konfigurationsschema kompatibel. Fachliche Abhängigkeiten und Cloud-Zugänge werden beim Plan separat geprüft.",
                  )}
                </p>
                <dl className="configuration-import-summary">
                  <div>
                    <dt>{t("Unternehmen")}</dt>
                    <dd>
                      {String(
                        preview.draft.features.identity.company_name ?? "—",
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("Region")}</dt>
                    <dd>
                      {String(preview.draft.features.identity.region ?? "—")}
                    </dd>
                  </div>
                </dl>
                <h4>{t("Enthaltene Einstellungen")}</h4>
                <ul className="configuration-import-groups">
                  {preview.groups?.map((group) => (
                    <li key={group.key}>
                      <span>{t(group.title)}</span>
                      <span>{group.inputs.length}</span>
                    </li>
                  ))}
                </ul>
                <p className="muted">
                  {t(
                    "Der Import übernimmt keine bestehenden Cloud-Ressourcen, States oder Zugangsprofile. Vorhandene Konfigurationen bleiben unverändert.",
                  )}
                </p>
              </section>
            )}
            <div className="actions configuration-import-actions">
              <button
                type="button"
                className="button secondary"
                onClick={close}
              >
                {t("Abbrechen")}
              </button>
              <button
                type="submit"
                className="button primary"
                disabled={busy || !file || !name.trim()}
              >
                {t(
                  busy
                    ? "Wird verarbeitet …"
                    : preview?.draft
                      ? "Als neue Konfiguration importieren"
                      : "Vorschau erstellen",
                )}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
