import {
  firewallJobChallengeSchema,
  sealFirewallJobCredentials,
} from "@lzc/contracts/firewall-job";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import type { Session } from "./Account";

export function FirewallJobAccess({
  session,
  run,
  profile,
  operation,
  digest,
}: {
  session: Session;
  run: string;
  profile: string;
  operation: "plan" | "apply";
  digest: string;
}) {
  const request = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<"ready" | "sending" | "sent" | "failed">(
    "ready",
  );
  useEffect(() => () => request.current?.abort(), []);
  if (status === "sent")
    return <p role="status">{t("Zugang für diesen Lauf übermittelt.")}</p>;
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const workspace = session.tenant?.id;
        if (!workspace || request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setStatus("sending");
        const form = event.currentTarget;
        const data = new FormData(form);
        form.reset();
        try {
          const url =
            "/api/v1/plans/" + encodeURIComponent(run) + "/firewall-handoff";
          const options = {
            signal: controller.signal,
            redirect: "error",
            cache: "no-store",
            headers: { "x-lzc-tenant": workspace },
          } as const;
          const response = await fetch(url, options);
          if (!response.ok) throw new Error();
          const { challenge, submitted } = await response.json();
          if (!submitted) {
            const sealed = await sealFirewallJobCredentials(
              firewallJobChallengeSchema.parse(challenge),
              { workspace, profile, operation, digest, run },
              {
                username: String(data.get("username")),
                password: String(data.get("password")),
              },
            );
            const receipt = await fetch(url, {
              ...options,
              method: "POST",
              headers: {
                ...options.headers,
                "content-type": "application/json",
                "x-lzc-csrf": session.csrfToken,
              },
              body: JSON.stringify({ sealed }),
            });
            if (!receipt.ok) throw new Error();
          }
          setStatus("sent");
        } catch {
          if (!controller.signal.aborted) setStatus("failed");
        } finally {
          data.delete("password");
          request.current = null;
        }
      }}
    >
      <fieldset disabled={status === "sending"}>
        <legend>{t("Firewall-Zugang für diesen Lauf")}</legend>
        <label>
          {t("OPNsense-Benutzername")}
          <input name="username" required autoComplete="off" />
        </label>
        <label>
          {t("OPNsense-Passwort")}
          <input name="password" type="password" required autoComplete="off" />
        </label>
        <button type="submit">{t("Für diesen Lauf freigeben")}</button>
      </fieldset>
      {status === "failed" && (
        <p role="alert">
          {t(
            "Prüfe den Auftragsstatus und wiederhole die Freigabe, falls der Lauf noch wartet.",
          )}
        </p>
      )}
    </form>
  );
}
