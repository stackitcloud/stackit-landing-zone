import {
  type Retirement,
  retirementAutomationReviewSchema,
} from "@lzc/contracts";
import { useEffect, useState } from "react";
import type { z } from "zod";
import { t } from "../i18n";

type Review = z.infer<typeof retirementAutomationReviewSchema>;
const labels: Record<string, string> = {
  scheduled: "Automatischer Rückbau läuft",
  planning: "Rückbauplan wird erstellt",
  applying: "Rückbau wird ausgeführt",
  waiting: "Warten auf endgültige Projektlöschung",
  completed: "Automatischer Rückbau abgeschlossen",
  failed: "Automatischer Rückbau benötigt deine Prüfung",
  revoked: "Automatik beendet – manuell fortsetzen",
};
const completionReasons: Record<string, string> = {
  retirement_bucket_cleanup_access_failed:
    "Die Abschlussprüfung konnte nicht auf die zugehörige Ablage zugreifen. Prüfe den gebundenen Zugang.",
  retirement_cleanup_identity_unverified:
    "Der gebundene Rückbauzugang konnte nicht bestätigt werden. Prüfe seine Föderation und Berechtigungen.",
  application_lifetime_deletion_pending:
    "STACKIT hat die endgültige Projektlöschung noch nicht bestätigt.",
};
export function RetirementAutomationPanel({
  retirement,
  api,
  onActive,
  paused,
}: {
  retirement: Retirement;
  api: (path: string, body?: unknown, signal?: AbortSignal) => Promise<unknown>;
  onActive: (active: boolean, waitingJobId?: string | null) => void;
  paused: boolean;
}) {
  const [review, setReview] = useState<Review | null>(null);
  const [selected, setSelected] = useState(false);
  const [confirm, setConfirm] = useState([false, false, false]);
  const [confirmedSnapshot, setConfirmedSnapshot] = useState<string | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const base = `/api/v1/retirements/${retirement.id}/automation`;
  const confirmCurrent = confirmedSnapshot === review?.snapshotSha256;
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const value = retirementAutomationReviewSchema.parse(
          await api(base, undefined, controller.signal),
        );
        if (controller.signal.aborted) return;
        setReview(value);
        onActive(
          Boolean(
            value.approval &&
              ["scheduled", "planning", "applying", "waiting"].includes(
                value.approval.status,
              ),
          ),
          value.approval?.errorCode === "application_lifetime_deletion_pending"
            ? value.approval.currentJobId
            : null,
        );
        setError(false);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 15000);
      }
    };
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
      onActive(false);
    };
  }, [api, base, onActive]);
  async function action(revoke: boolean) {
    if (!review) return;
    setBusy(true);
    setError(false);
    try {
      const value = retirementAutomationReviewSchema.parse(
        await api(
          revoke ? `${base}/revoke` : base,
          revoke
            ? {}
            : {
                generation: retirement.generation,
                snapshotSha256: review.snapshotSha256,
                confirmAutomaticRetirement: true,
                confirmDestroyResources: true,
                confirmDataRetentionReviewed: true,
                confirmBucketContentsDeletion: true,
              },
        ),
      );
      setReview(value);
      onActive(
        Boolean(
          value.approval &&
            ["scheduled", "planning", "applying", "waiting"].includes(
              value.approval.status,
            ),
        ),
        value.approval?.errorCode === "application_lifetime_deletion_pending"
          ? value.approval.currentJobId
          : null,
      );
      setConfirm([false, false, false]);
      setSelected(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  async function retryCompletion() {
    setBusy(true);
    setError(false);
    try {
      const value = retirementAutomationReviewSchema.parse(
        await api(`${base}/retry-completion`, {}),
      );
      setReview(value);
      onActive(
        Boolean(
          value.approval &&
            ["scheduled", "planning", "applying", "waiting"].includes(
              value.approval.status,
            ),
        ),
        value.approval?.errorCode === "application_lifetime_deletion_pending"
          ? value.approval.currentJobId
          : null,
      );
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const approval = review?.approval;
  const active =
    approval &&
    ["scheduled", "planning", "applying", "waiting"].includes(approval.status);
  const waitingForProject = Boolean(
    active && approval?.errorCode === "application_lifetime_deletion_pending",
  );
  return (
    <section
      className="retirement-automation"
      aria-label={t("Rückbauverfahren")}
    >
      <h3>{t("Rückbauverfahren")}</h3>
      {error && (
        <p role="alert">
          {t(
            "Die Automatik konnte nicht geladen oder geändert werden. Aktualisiere den Status und prüfe die Freigabe erneut.",
          )}
        </p>
      )}
      {approval && (
        <div role="status">
          <strong>
            {t(
              waitingForProject
                ? "Projekt gelöscht – wartet auf endgültige Bestätigung"
                : labels[approval.status],
            )}
          </strong>
          {waitingForProject && (
            <>
              <p>
                {t(
                  "Die Löschung wurde ausgeführt. STACKIT führt das Projekt noch im Löschstatus. Die App prüft die endgültige Löschung automatisch. Für diese Application Landing Zone folgt kein weiterer Löschschritt.",
                )}
              </p>
              {Date.parse(approval.expiresAt) > Date.now() && (
                <p>{t("Keine Aktion erforderlich.")}</p>
              )}
            </>
          )}
          {active && (
            <>
              <p>
                {t("Nächste Prüfung")}:{" "}
                {new Date(approval.nextAttemptAt).toLocaleString()}
              </p>
              <p>
                {t("Freigabe gültig bis")}:{" "}
                {new Date(approval.expiresAt).toLocaleString()}
              </p>
              <p>
                {t(
                  "Die App erstellt vor jeder Löschphase einen neuen Plan. Ordner werden erst nach der technischen Wartezeit erneut geprüft. Bei ungeklärten Fehlern hält die Automatik an und benachrichtigt dich.",
                )}
              </p>
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => void action(true)}
              >
                {t("Automatik beenden und manuell fortsetzen")}
              </button>
              <p>
                {t(
                  "Bereits gestartete Löschungen können noch abgeschlossen werden. Ausgeführte Löschungen werden nicht rückgängig gemacht.",
                )}
              </p>
            </>
          )}
          {approval.status === "failed" && (
            <div>
              <p>
                {t(
                  "Prüfe die aktuelle Phase und OpenTofu-Ausgabe. Ein ungeklärter State benötigt eine manuelle Wiederherstellungsprüfung.",
                )}
              </p>
              {approval.errorCode && (
                <>
                  <p role="status">
                    {t(
                      completionReasons[approval.errorCode] ??
                        "Die Abschlussprüfung wurde angehalten. Prüfe die Ausführungsnachweise und den gebundenen Zugang.",
                    )}
                  </p>
                  <details>
                    <summary>{t("Technische Details")}</summary>
                    <code>{approval.errorCode}</code>
                  </details>
                </>
              )}
              {review?.canRetryCompletion && !paused && (
                <>
                  <p>
                    {t(
                      "OpenTofu hat die Löschung erfolgreich beendet. Nur die Bestätigung der Projektlöschung wird erneut geprüft; es startet kein weiterer Löschlauf.",
                    )}
                  </p>
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={() => void retryCompletion()}
                  >
                    {t("Abschlussprüfung erneut anstoßen")}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {!active && review?.snapshot && !paused && (
        <>
          <fieldset disabled={busy}>
            <legend>{t("Wie möchtest du den Rückbau fortsetzen?")}</legend>
            <label>
              <input
                type="radio"
                name={`mode-${retirement.id}`}
                checked={!selected}
                onChange={() => setSelected(false)}
              />
              {t("Manuell – jede Phase einzeln prüfen und freigeben")}
            </label>
            <label>
              <input
                type="radio"
                name={`mode-${retirement.id}`}
                checked={selected}
                onChange={() => setSelected(true)}
              />
              {t("Automatisch – alle verbleibenden Phasen einmalig freigeben")}
            </label>
          </fieldset>
          {selected && (
            <>
              <p>
                {t(
                  "Die Gesamtfreigabe umfasst nur den jetzt geprüften Bestand einschließlich abhängiger Application Landing Zones. Bei Änderungen am Umfang, Zugang oder an der Quellversion hält die App an. Die Freigabe gilt 30 Tage und kann widerrufen werden.",
                )}
              </p>
              <ul>
                {review.snapshot.scopes.map((scope) => (
                  <li key={scope.id}>
                    {scope.name}: {scope.resources.length}{" "}
                    {t("verbleibende Ressourcen")}
                  </li>
                ))}
              </ul>
              <details>
                <summary>{t("Genehmigten Löschumfang anzeigen")}</summary>
                {review.snapshot.scopes.map((scope) => (
                  <div key={scope.id}>
                    <h4>{scope.name}</h4>
                    <ul>
                      {scope.resources.map((resource) => (
                        <li key={resource.address}>
                          <code>{resource.address}</code>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </details>
              {[
                "Ich genehmige den automatischen Rückbau aller aufgeführten Ressourcen und Projekte einschließlich der abschließenden Ordnerlöschung.",
                "Erforderliche Daten wurden gesichert und Aufbewahrungsanforderungen geprüft.",
                "Ich genehmige die dauerhafte Löschung sämtlicher Inhalte und Versionen der aufgeführten Buckets. Geschützte Inhalte werden nicht entsperrt.",
              ].map((label, index) => (
                <label key={label}>
                  <input
                    type="checkbox"
                    checked={confirmCurrent && confirm[index]}
                    disabled={busy}
                    onChange={(event) => {
                      setConfirmedSnapshot(review.snapshotSha256);
                      setConfirm((values) =>
                        (confirmCurrent ? values : [false, false, false]).map(
                          (value, i) =>
                            i === index ? event.target.checked : value,
                        ),
                      );
                    }}
                  />
                  {t(label)}
                </label>
              ))}
              <button
                type="button"
                className="button danger"
                disabled={busy || !confirmCurrent || !confirm.every(Boolean)}
                onClick={() => void action(false)}
              >
                {t("Gesamten Rückbau automatisch starten")}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
