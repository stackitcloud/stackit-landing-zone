import {
  type FirewallRunChallenge,
  firewallRunChallengeSchema,
  sealFirewallCertificates,
} from "@lzc/contracts";
import { useEffect, useState } from "react";
import { t } from "../i18n";
import type { Session } from "./Account";

type Request = {
  endpoint: string;
  challenge: FirewallRunChallenge;
  hint: { pem: string; sha256: string };
};
const fingerprintCommand =
  "openssl x509 -in /usr/local/etc/lighttpd_webgui/cert.pem -noout -fingerprint -sha256";
export function FirewallCertificates({
  session,
  runId,
  basePath = `/api/v1/plans/${runId}`,
}: {
  session: Session;
  runId: string;
  basePath?: string;
}) {
  const [requests, setRequests] = useState<Request[]>([]);
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch(`${basePath}/firewall-certificates`, {
          signal: controller.signal,
          cache: "no-store",
          headers: { "X-LZC-Tenant": session.tenant?.id ?? "" },
        });
        if (!response.ok) throw Error();
        const value = await response.json();
        if (!Array.isArray(value.requests)) throw Error();
        const parsed = value.requests.map((request: Request) => {
          if (
            !/^https:\/\/(?:\d{1,3}\.){3}\d{1,3}$/.test(request.endpoint) ||
            !request.hint ||
            !/^([a-f0-9]{64})$/.test(request.hint.sha256) ||
            typeof request.hint.pem !== "string"
          )
            throw Error();
          return {
            ...request,
            challenge: firewallRunChallengeSchema.parse(request.challenge),
          };
        });
        if (!controller.signal.aborted) setRequests(parsed);
      } catch {
        if (!controller.signal.aborted)
          setError(
            "Zertifikatsanfragen konnten nicht geladen werden. Prüfe den Laufstatus.",
          );
      }
      if (!controller.signal.aborted)
        timer = setTimeout(() => void poll(), 3000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [basePath, session.tenant?.id]);
  async function confirm(request: Request) {
    if (busy || !reviewed[request.challenge.id]) return;
    setBusy(request.challenge.id);
    setError("");
    try {
      const sealed = await sealFirewallCertificates(request.challenge, {
        certificates: [{ endpoint: request.endpoint, pem: request.hint.pem }],
      });
      const response = await fetch(`${basePath}/firewall-certificates`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LZC-CSRF": session.csrfToken,
          "X-LZC-Tenant": session.tenant?.id ?? "",
        },
        body: JSON.stringify({
          endpoint: request.endpoint,
          sealed,
          confirmFingerprint: true,
        }),
      });
      if (!response.ok) throw Error();
      setSent((previous) => [...previous, request.challenge.id]);
    } catch {
      setError(
        "Das Zertifikat konnte nicht freigegeben werden. Prüfe den Laufstatus.",
      );
    } finally {
      setBusy(null);
    }
  }
  if (!requests.length && !sent.length && !error) return null;
  return (
    <section
      className="validation-box firewall-certificates"
      aria-label={t("Firewall-Zertifikate prüfen")}
    >
      <h3>{t("Firewall-Zertifikate prüfen")}</h3>
      <p>
        {t(
          "Vergleiche den SHA-256-Fingerabdruck mit dem Zertifikat in der STACKIT-Serverkonsole. Der Lauf wartet auf deine Bestätigung und sendet vorher kein Firewall-Passwort an diesen Knoten.",
        )}
      </p>
      <details>
        <summary>{t("Fingerabdruck in der Serverkonsole anzeigen")}</summary>
        <code>{fingerprintCommand}</code>
      </details>
      {requests
        .filter((request) => !sent.includes(request.challenge.id))
        .map((request) => (
          <article key={request.challenge.id}>
            <strong>{request.endpoint}</strong>
            <p>
              <code>
                {request.hint.sha256.toUpperCase().match(/.{2}/g)?.join(":")}
              </code>
            </p>
            <label>
              <input
                type="checkbox"
                checked={reviewed[request.challenge.id] ?? false}
                onChange={(event) =>
                  setReviewed((previous) => ({
                    ...previous,
                    [request.challenge.id]: event.target.checked,
                  }))
                }
                disabled={!!busy}
              />
              {t(
                "Der Fingerabdruck stimmt mit der STACKIT-Serverkonsole überein.",
              )}
            </label>
            <button
              className="button primary"
              type="button"
              disabled={!!busy || !reviewed[request.challenge.id]}
              onClick={() => void confirm(request)}
            >
              {t("Zertifikat für diesen Lauf bestätigen")}
            </button>
          </article>
        ))}
      {error && <p role="alert">{t(error)}</p>}
    </section>
  );
}
