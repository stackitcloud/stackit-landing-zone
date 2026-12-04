import {
  firewallJobChallengeSchema,
  sealFirewallJobCredentials,
} from "@lzc/contracts/firewall-job";
import { useEffect, useRef, useState } from "react";
import { currentLanguage } from "../i18n";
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
  const de = currentLanguage() === "de";
  if (status === "sent")
    return (
      <p role="status">
        {de
          ? "Zugang für diesen Lauf übermittelt."
          : "Credentials submitted for this run."}
      </p>
    );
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
        <legend>
          {de
            ? "Firewall-Zugang für diesen Lauf"
            : "Firewall credentials for this run"}
        </legend>
        <label>
          {de ? "OPNsense-Benutzername" : "OPNsense username"}
          <input name="username" required autoComplete="off" />
        </label>
        <label>
          {de ? "OPNsense-Passwort" : "OPNsense password"}
          <input name="password" type="password" required autoComplete="off" />
        </label>
        <button type="submit">
          {de ? "Für diesen Lauf freigeben" : "Authorize for this run"}
        </button>
      </fieldset>
      {status === "failed" && (
        <p role="alert">
          {de
            ? "Prüfe den Auftragsstatus und wiederhole die Freigabe, falls der Lauf noch wartet."
            : "Check the job status and retry authorization if the run is still waiting."}
        </p>
      )}
    </form>
  );
}
