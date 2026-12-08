import {
  type FirewallRunChallenge,
  firewallRunChallengeSchema,
  sealFirewallRunAccess,
} from "@lzc/contracts";
import { useEffect, useState } from "react";
import { t } from "../i18n";
import type { Session } from "./Account";

export function FirewallRunAccess({
  session,
  runId,
  basePath = `/api/v1/plans/${runId}`,
  canCancel = true,
}: {
  session: Session;
  runId: string;
  basePath?: string;
  canCancel?: boolean;
}) {
  const [challenge, setChallenge] = useState<FirewallRunChallenge | null>(null);
  const [appliances, setAppliances] = useState<string[]>([]);
  const [username, setUsername] = useState("root");
  const [password, setPassword] = useState("");
  const [certificates, setCertificates] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let ready = false;
    const poll = () => {
      void fetch(`${basePath}/firewall-access`, {
        signal: controller.signal,
        cache: "no-store",
        headers: { "X-LZC-Tenant": session.tenant?.id ?? "" },
      })
        .then(async (response) => {
          if (!response.ok) throw Error();
          const value = await response.json();
          if (controller.signal.aborted) return;
          if (value.challenge) {
            setChallenge(firewallRunChallengeSchema.parse(value.challenge));
            ready = true;
          }
          setError("");
          setAppliances(
            Array.isArray(value.appliances)
              ? value.appliances
                  .filter(
                    (item: unknown): item is { endpoint: string } =>
                      !!item &&
                      typeof item === "object" &&
                      "endpoint" in item &&
                      typeof item.endpoint === "string",
                  )
                  .map((item: { endpoint: string }) => item.endpoint)
              : [],
          );
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setError(
              "Der Zugang konnte nicht übergeben werden. Prüfe den Laufstatus und versuche es erneut.",
            );
        })
        .finally(() => {
          if (!controller.signal.aborted && !ready)
            timer = setTimeout(poll, 3000);
        });
    };
    poll();
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      controller.abort();
      clearInterval(clock);
      clearTimeout(timer);
    };
  }, [basePath, session.tenant?.id]);
  const expired = !!challenge && Date.parse(challenge.expiresAt) <= now;
  useEffect(() => {
    if (expired) {
      setPassword("");
      setCertificates({});
    }
  }, [expired]);
  async function submit() {
    if (!challenge || busy || expired || !password) return;
    setBusy(true);
    setError("");
    try {
      const sealed = await sealFirewallRunAccess(challenge, {
        administration: { username, password },
        carpPasswords: {},
        certificates: appliances
          .filter((endpoint) => certificates[endpoint]?.trim())
          .map((endpoint) => ({
            endpoint,
            pem: certificates[endpoint]!.trim(),
          })),
      });
      const response = await fetch(`${basePath}/firewall-access`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LZC-CSRF": session.csrfToken,
          "X-LZC-Tenant": session.tenant?.id ?? "",
        },
        body: JSON.stringify(sealed),
      });
      if (!response.ok) throw Error();
      setPassword("");
      setCertificates({});
      setSent(true);
    } catch {
      setError(
        "Der Zugang konnte nicht übergeben werden. Prüfe den Laufstatus und versuche es erneut.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${basePath}/firewall-access/cancel`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LZC-CSRF": session.csrfToken,
          "X-LZC-Tenant": session.tenant?.id ?? "",
        },
        body: "{}",
      });
      if (!response.ok) throw Error();
      setPassword("");
      setCertificates({});
      setCancelled(true);
    } catch {
      setError(
        "Der Zugang konnte nicht übergeben werden. Prüfe den Laufstatus und versuche es erneut.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (!challenge && !error) return null;
  return (
    <section
      className="validation-box"
      aria-label={t("Firewall-Zugang für diesen Lauf")}
    >
      <h3>{t("Firewall-Zugang für diesen Lauf")}</h3>
      <p>
        {t(
          "Der Zugang wird nur für diesen Lauf verwendet. Nach Abbruch oder Ablauf gibst du ihn erneut ein.",
        )}
      </p>
      {cancelled ? (
        <p role="status">{t("Der Lauf wurde abgebrochen.")}</p>
      ) : sent ? (
        <p role="status">{t("Zugang übergeben. Der Lauf wird fortgesetzt.")}</p>
      ) : expired ? (
        <p role="status">
          {t("Die Eingabe ist abgelaufen. Starte den Lauf erneut.")}
        </p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label htmlFor={`firewall-user-${runId}`}>
            {t("Firewall-Benutzername")}
          </label>
          <input
            id={`firewall-user-${runId}`}
            autoComplete="off"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
            disabled={busy}
          />
          <label htmlFor={`firewall-password-${runId}`}>
            {t("Firewall-Passwort")}
          </label>
          <input
            id={`firewall-password-${runId}`}
            type="password"
            autoComplete="off"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            disabled={busy}
          />
          {appliances.length > 0 && (
            <details>
              <summary>{t("Appliance-Zertifikate")}</summary>
              <p>
                {t(
                  "Verwende die über einen vertrauenswürdigen Weg geprüften Zertifikate der Firewall-Knoten.",
                )}
              </p>
              {appliances.map((endpoint) => (
                <label key={endpoint}>
                  {endpoint}
                  <textarea
                    aria-label={t("Geprüftes Zertifikat für {{endpoint}}", {
                      endpoint,
                    })}
                    value={certificates[endpoint] ?? ""}
                    onChange={(event) =>
                      setCertificates((previous) => ({
                        ...previous,
                        [endpoint]: event.target.value,
                      }))
                    }
                    disabled={busy}
                  />
                </label>
              ))}
            </details>
          )}
          <button
            className="button primary"
            disabled={!challenge || busy || !password || !username}
            type="submit"
          >
            {t("Zugang für diesen Lauf freigeben")}
          </button>
        </form>
      )}
      {canCancel && !sent && !cancelled && !expired && (
        <button
          className="button secondary"
          type="button"
          disabled={busy}
          onClick={() => void cancel()}
        >
          {t("Lauf abbrechen")}
        </button>
      )}
      {error && <p role="alert">{t(error)}</p>}
    </section>
  );
}
