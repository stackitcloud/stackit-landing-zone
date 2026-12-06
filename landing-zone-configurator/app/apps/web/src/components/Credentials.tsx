import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import type { Session } from "./Account";
import { type AccessCheck, CheckSummary, checkMessages } from "./CheckSummary";
import { Field } from "./Field";

type Profile = {
  id: string;
  name: string;
  serviceAccount: string;
  keyId: string | null;
  pendingRevocationKeyId?: string | null;
  revocationVerifiedAt?: string | null;
  federation?: { issuer: string; audience: string; subject: string };
  state: "pending" | "stored" | "federation_pending";
  firewallAdministrationConfigured?: boolean;
  firewallSecretInstance?: string | null;
  lastCheck?: AccessCheck | null;
};
const messages: Record<string, string> = {
  ...checkMessages,
  firewall_destination_unverified:
    "Der Secrets Manager konnte keinem ausgerollten Management-Projekt dieses Profils zugeordnet werden. Prüfe die Instanz-ID und die Leserechte für Object Storage und Secrets Manager.",
  federation_unverified:
    "STACKIT konnte die Föderation für dieses Profil nicht bestätigen.",
  credential_revocation_unverified:
    "Der Widerruf ist noch nicht bestätigt. Prüfe Bootstrap-Projekt, Föderation und Schlüssel-ID bei STACKIT.",
  credential_migration_required:
    "Schließe die Migration dieses Profils ab. Übertrage einen vorhandenen Firewall-Zugang zuerst in den Secrets Manager deines Management-Projekts.",
  authentication_required: "Bitte melde dich erneut an.",
  invalid_service_account_key:
    "Die Datei muss einen gültigen STACKIT-Service-Account-Schlüssel mit privatem RSA-Schlüssel enthalten. Prüfe Format und Ablaufdatum.",
  invalid_credential_request:
    "Bitte prüfe Profilname, Organisations-ID, Schlüsseldatei und gegebenenfalls den OPNsense-Administrationszugang.",
  credential_role_required:
    "Im Organisationstenant benötigst du die Rolle Platform Engineer; im persönlichen Arbeitsbereich Administrator oder Deployer.",
  credential_limit_reached:
    "Du kannst höchstens 20 persönliche Profile speichern. Entferne zuerst nicht mehr benötigte Profile.",
  credential_not_found:
    "Das Profil wurde bereits entfernt oder ist nicht zugänglich.",
  invalid_request_origin_or_csrf:
    "Deine Sitzung ist nicht mehr aktuell. Bitte lade die Seite neu.",
};
export function Credentials({
  session,
  onChanged,
  createOnly = false,
  onCreated,
  onBusyChange,
}: {
  session: Session | null;
  onChanged?: () => void;
  createOnly?: boolean;
  onCreated?: (id?: string) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [organizations, setOrganizations] = useState<Record<string, string>>(
    {},
  );
  const [registrationMode, setRegistrationMode] = useState<
    "legacy" | "federation" | null
  >(null);
  const [bootstrapProjects, setBootstrapProjects] = useState<
    Record<string, string>
  >({});
  const [serviceAccount, setServiceAccount] = useState("");
  const [newFederatedId, setNewFederatedId] = useState("");
  const [name, setName] = useState("");
  const [firewallAdministration, setFirewallAdministration] = useState(false);
  const [firewallUsername, setFirewallUsername] = useState("");
  const [firewallPassword, setFirewallPassword] = useState("");
  const [tokenProfiles, setTokenProfiles] = useState<Record<string, boolean>>(
    {},
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedbackProfile, setFeedbackProfile] = useState<string>();
  const [notice, setNotice] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const active = useRef(false);
  const lifetime = useRef<AbortController | null>(null);
  async function checked(response: Response) {
    if (!response.ok) {
      const value = await response.json().catch(() => ({}));
      throw new Error(
        messages[value.error] ??
          "Die Aktion konnte nicht bestätigt werden. Aktualisiere die Liste. Unvollständige Profile kannst du löschen und neu anlegen.",
      );
    }
    return response;
  }
  async function refresh(signal?: AbortSignal) {
    const response = await checked(
      await fetch("/api/v1/credentials", {
        credentials: "same-origin",
        ...(signal ? { signal } : {}),
      }),
    );
    const data = await response.json();
    if (signal?.aborted) return;
    setRegistrationMode(
      data.registrationMode === "federation" ? "federation" : "legacy",
    );
    setProfiles(data.profiles);
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh only uses a fixed endpoint and state setter.
  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    lifetime.current = controller;
    void refresh(controller.signal).catch(() => {
      if (!controller.signal.aborted)
        setError("Profile konnten nicht geladen werden. Bitte aktualisieren.");
    });
    return () => controller.abort();
    // The component is remounted on identity/navigation changes; no key state survives.
  }, [session]);
  async function perform(action: () => Promise<void>, profileId?: string) {
    if (active.current) return;
    active.current = true;
    setFeedbackProfile(profileId);
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    setNotice("");
    try {
      await action();
      onChanged?.();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Aktion fehlgeschlagen.",
      );
    } finally {
      active.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  async function save() {
    if (!session) return;
    if (!registrationMode) return;
    if (registrationMode === "federation") {
      await perform(async () => {
        const response = await checked(
          await fetch("/api/v1/credentials", {
            method: "POST",
            credentials: "same-origin",
            signal: lifetime.current?.signal ?? null,
            headers: {
              "Content-Type": "application/json",
              "X-LZC-CSRF": session.csrfToken,
            },
            body: JSON.stringify({
              name: name.trim(),
              serviceAccount: serviceAccount.trim(),
            }),
          }),
        );
        const { profileId } = await response.json();
        if (lifetime.current?.signal.aborted) return;
        setNewFederatedId(profileId);
        setName("");
        setServiceAccount("");
        setNotice(
          "Richte die Föderation mit den angezeigten Werten im Kundenprojekt ein.",
        );
        await refresh(lifetime.current?.signal);
      });
      return;
    }
    const selected = file.current?.files?.[0];
    if (!selected || selected.size > 24576 || !name.trim()) {
      setError(
        "Gib einen Profilnamen an und wähle eine JSON-Schlüsseldatei mit höchstens 24 KiB.",
      );
      return;
    }
    await perform(async () => {
      try {
        let key: unknown;
        try {
          key = JSON.parse(await selected.text());
        } catch {
          throw new Error("Die ausgewählte Datei enthält kein gültiges JSON.");
        }
        const saved = await checked(
          await fetch("/api/v1/credentials", {
            method: "POST",
            signal: lifetime.current?.signal ?? null,
            credentials: "same-origin",
            headers: {
              "Content-Type": "application/json",
              "X-LZC-CSRF": session.csrfToken,
            },
            body: JSON.stringify({
              name: name.trim(),
              serviceAccountKey: key,
              ...(firewallAdministration
                ? {
                    firewallAdministration: {
                      username: firewallUsername,
                      password: firewallPassword,
                    },
                  }
                : {}),
            }),
          }),
        );
        const result = await saved.json();
        if (lifetime.current?.signal.aborted) return;
        setName("");
        setFirewallAdministration(false);
        setFirewallUsername("");
        setNotice(
          "Der Zugang ist gespeichert. STACKIT-Berechtigungen wurden noch nicht geprüft.",
        );
        if (!createOnly) await refresh();
        onCreated?.(
          typeof result.profileId === "string" ? result.profileId : undefined,
        );
      } finally {
        if (file.current) file.current.value = "";
        setFirewallPassword("");
      }
    });
  }
  return (
    <section className="panel">
      {!createOnly && <h2>{t("Deployment-Zugänge")}</h2>}
      <p>
        {t(
          "Hinterlege den STACKIT-Service-Account für deine späteren Deployments. Nur du kannst diese Profile in deinem Arbeitsbereich verwalten.",
        )}
      </p>
      {!session ? (
        <div className="info-banner">
          <p>{t("Melde dich an, um eigene Zugänge zu verwalten.")}</p>
        </div>
      ) : (
        <>
          {registrationMode === "legacy" && (
            <p>
              {t(
                "Die Schlüsseldatei wird serverseitig geschützt abgelegt. Sie wird weder im Git-Repository gespeichert noch wieder angezeigt. Deine Anmeldung und technische STACKIT-Zugriffe verwenden getrennte Identitäten.",
              )}
            </p>
          )}
          {registrationMode && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <Field
                id="credential-name"
                label="Profilname"
                value={name}
                onChange={setName}
                hint="Zum Wiederfinden, z. B. Entwicklung · Team Plattform. Das Profil legt noch kein Deployment-Ziel fest."
              />
              {registrationMode === "federation" ? (
                <div className="field">
                  <label htmlFor="federation-account">
                    {t("Service-Account-E-Mail")}
                  </label>
                  <input
                    id="federation-account"
                    type="email"
                    required
                    disabled={busy}
                    value={serviceAccount}
                    onChange={(event) => setServiceAccount(event.target.value)}
                  />
                </div>
              ) : (
                <>
                  <div className="field">
                    <label htmlFor="credential-file">
                      {t("Service-Account-Schlüssel (JSON)")}
                    </label>
                    <input
                      id="credential-file"
                      type="file"
                      accept=".json,application/json"
                      ref={file}
                      required
                      disabled={busy}
                      aria-describedby="credential-file-hint"
                    />
                    <p id="credential-file-hint" className="field-hint">
                      {t(
                        "Verwende die heruntergeladene STACKIT-Schlüsseldatei mit enthaltenem privatem RSA-Schlüssel. Bestehende Projekte und Berechtigungen werden dadurch nicht verändert.",
                      )}
                    </p>
                  </div>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={firewallAdministration}
                      disabled={busy}
                      onChange={(event) => {
                        setFirewallAdministration(event.target.checked);
                        setFirewallPassword("");
                      }}
                    />
                    {t(
                      "OPNsense-Administrationszugang für Firewall-HA hinterlegen",
                    )}
                  </label>
                  {firewallAdministration && (
                    <>
                      <p className="field-hint">
                        {t(
                          "Für die HA-Einrichtung benötigt der Runner den gültigen Administrationszugang beider Appliances. Dieser Zugang wird gemeinsam mit dem Service-Account geschützt gespeichert, nie wieder angezeigt und weder an den Assistant noch in Konfigurationsexporte übergeben. Das Hinterlegen ändert kein Appliance-Passwort.",
                        )}
                      </p>
                      <div className="field">
                        <label htmlFor="credential-firewall-username">
                          {t("OPNsense-Benutzername")}
                        </label>
                        <input
                          id="credential-firewall-username"
                          autoComplete="off"
                          value={firewallUsername}
                          onChange={(event) =>
                            setFirewallUsername(event.target.value)
                          }
                          required
                          maxLength={64}
                          pattern="[a-zA-Z0-9_.@-]+"
                          disabled={busy}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="credential-firewall-password">
                          {t("OPNsense-Passwort")}
                        </label>
                        <input
                          id="credential-firewall-password"
                          type="password"
                          autoComplete="current-password"
                          value={firewallPassword}
                          onChange={(event) =>
                            setFirewallPassword(event.target.value)
                          }
                          required
                          maxLength={1024}
                          disabled={busy}
                        />
                      </div>
                    </>
                  )}
                </>
              )}
              <button
                type="submit"
                className="button primary"
                disabled={busy || !name.trim()}
              >
                {registrationMode === "federation"
                  ? t("Föderation einrichten")
                  : t("Zugang sicher speichern")}
              </button>
            </form>
          )}
          {(!createOnly || newFederatedId) && (
            <>
              <h3>{t("Deine gespeicherten Zugänge")}</h3>
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => void perform(() => refresh())}
              >
                {t("Zugänge aktualisieren")}
              </button>
              {!profiles.length && (
                <p>{t("Noch keine persönlichen Zugänge geladen.")}</p>
              )}
              {profiles
                .filter(
                  (profile) => !createOnly || profile.id === newFederatedId,
                )
                .map((profile) => (
                  <article className="project-form" key={profile.id}>
                    <h3>{profile.name}</h3>
                    <p className="credential-account">
                      {profile.serviceAccount}
                    </p>
                    {profile.federation && (
                      <details
                        open={newFederatedId === profile.id || undefined}
                      >
                        <summary>
                          {t("Föderation für dieses Profil einrichten")}
                        </summary>
                        <p>
                          {t(
                            "Trage diese Werte beim angezeigten Service Account unter Federated identity providers ein. Für aud und sub muss der Wert genau übereinstimmen.",
                          )}
                        </p>
                        <dl>
                          <dt>{t("Aussteller (iss)")}</dt>
                          <dd>
                            <code>{profile.federation.issuer}</code>
                          </dd>
                          <dt>{t("Empfänger (aud)")}</dt>
                          <dd>
                            <code>{profile.federation.audience}</code>
                          </dd>
                          <dt>{t("Identität (sub)")}</dt>
                          <dd>
                            <code>{profile.federation.subject}</code>
                          </dd>
                        </dl>
                        <button
                          type="button"
                          className="button secondary"
                          disabled={busy}
                          onClick={() =>
                            void perform(async () => {
                              const response = await fetch(
                                `/api/v1/credentials/${profile.id}/federation`,
                                {
                                  method: "POST",
                                  credentials: "same-origin",
                                  signal: lifetime.current?.signal ?? null,
                                  headers: { "X-LZC-CSRF": session.csrfToken },
                                },
                              );
                              if (
                                response.status === 409 &&
                                (await response.clone().json()).verified ===
                                  false
                              )
                                throw new Error(
                                  "STACKIT hat die Föderation abgelehnt. Prüfe Aussteller, Audience und Subject beim Service Account.",
                                );
                              await checked(response);
                              if ((await response.json()).verified !== true)
                                throw new Error(
                                  "Die Föderationsprüfung konnte nicht bestätigt werden. Bitte erneut versuchen.",
                                );
                              setNotice(
                                profile.state === "federation_pending"
                                  ? "STACKIT hat die Föderation für dieses Profil bestätigt."
                                  : "STACKIT hat die Föderation bestätigt. Prüfe vor dem Widerruf, wo der bisherige Schlüssel noch verwendet wird.",
                              );
                            }, profile.id)
                          }
                        >
                          {t(
                            busy && feedbackProfile === profile.id
                              ? "Föderation wird geprüft …"
                              : "Föderation prüfen",
                          )}
                        </button>
                        {feedbackProfile === profile.id && (
                          <>
                            <p role="status">
                              {t(busy ? "Föderation wird geprüft …" : notice)}
                            </p>
                            {error && (
                              <p className="field-error" role="alert">
                                {t(error)}
                              </p>
                            )}
                          </>
                        )}
                        {profile.firewallSecretInstance && (
                          <p>
                            {t("Firewall-Zugang im Kunden-Secrets-Manager")} ·{" "}
                            <code>{profile.firewallSecretInstance}</code> ·{" "}
                            <code>
                              {`configurator/firewalls/${profile.federation.subject.split(":")[2]}/${profile.id}`}
                            </code>
                          </p>
                        )}
                        {((profile.state === "stored" &&
                          profile.firewallAdministrationConfigured) ||
                          profile.state === "federation_pending") &&
                          !profile.firewallSecretInstance && (
                            <form
                              onSubmit={(event) => {
                                event.preventDefault();
                                const form = event.currentTarget;
                                const data = new FormData(form);
                                const instance = String(
                                  data.get("instance"),
                                ).trim();
                                const access = tokenProfiles[profile.id]
                                  ? { token: String(data.get("token")) }
                                  : {
                                      userpass: {
                                        username: String(
                                          data.get("smUsername"),
                                        ).trim(),
                                        password: String(
                                          data.get("smPassword"),
                                        ),
                                      },
                                    };
                                const applyId = String(
                                  data.get("applyId") ?? "",
                                ).trim();
                                const setup =
                                  profile.state === "federation_pending";
                                form.reset();
                                void perform(async () => {
                                  await checked(
                                    await fetch(
                                      `/api/v1/credentials/${profile.id}/${setup ? "firewall-setup" : "firewall-transfer"}`,
                                      {
                                        method: "POST",
                                        credentials: "same-origin",
                                        signal:
                                          lifetime.current?.signal ?? null,
                                        headers: {
                                          "Content-Type": "application/json",
                                          "X-LZC-CSRF": session.csrfToken,
                                        },
                                        body: JSON.stringify({
                                          instance,
                                          ...access,
                                          ...(setup ? { applyId } : {}),
                                        }),
                                      },
                                    ),
                                  );
                                  await refresh(lifetime.current?.signal);
                                });
                              }}
                            >
                              {profile.state === "federation_pending" && (
                                <label>
                                  {t("Plattform-Apply des Management-Projekts")}
                                  <input
                                    name="applyId"
                                    required
                                    disabled={busy}
                                  />
                                </label>
                              )}
                              <label>
                                {t(
                                  "Secrets-Manager-Instanz im Management-Projekt (EU01)",
                                )}
                                <input
                                  name="instance"
                                  required
                                  disabled={busy}
                                />
                              </label>
                              <label>
                                {t("Anmeldung am Secrets Manager")}
                                <select
                                  value={
                                    tokenProfiles[profile.id]
                                      ? "token"
                                      : "userpass"
                                  }
                                  disabled={busy}
                                  onChange={(event) =>
                                    setTokenProfiles({
                                      ...tokenProfiles,
                                      [profile.id]:
                                        event.target.value === "token",
                                    })
                                  }
                                >
                                  <option value="userpass">
                                    {t("Benutzername und Passwort")}
                                  </option>
                                  <option value="token">
                                    {t("Vorhandenes Vault-Token")}
                                  </option>
                                </select>
                              </label>
                              {tokenProfiles[profile.id] ? (
                                <label>
                                  {t(
                                    "Temporäres Vault-Token mit Lese- und Schreibzugriff",
                                  )}
                                  <input
                                    name="token"
                                    required
                                    type="password"
                                    autoComplete="off"
                                    disabled={busy}
                                  />
                                </label>
                              ) : (
                                <>
                                  <label>
                                    {t("Secrets-Manager-Benutzername")}
                                    <input
                                      name="smUsername"
                                      required
                                      autoComplete="off"
                                      disabled={busy}
                                    />
                                  </label>
                                  <label>
                                    {t("Secrets-Manager-Passwort")}
                                    <input
                                      type="password"
                                      name="smPassword"
                                      required
                                      autoComplete="off"
                                      disabled={busy}
                                    />
                                  </label>
                                  <p>
                                    {t(
                                      "Verwende einen Benutzer dieser Instanz mit Lese- und Schreibzugriff. Der Configurator verwendet das Passwort nur für diese Anmeldung.",
                                    )}
                                  </p>
                                </>
                              )}
                              <button
                                type="submit"
                                className="button secondary"
                                disabled={busy}
                              >
                                {t(
                                  profile.state === "stored"
                                    ? "Firewall-Zugang übertragen und prüfen"
                                    : "Firewall-Passwort im Kundenprojekt erzeugen",
                                )}
                              </button>
                            </form>
                          )}
                        {((profile.state === "stored" &&
                          (!profile.firewallAdministrationConfigured ||
                            profile.firewallSecretInstance)) ||
                          profile.pendingRevocationKeyId) && (
                          <>
                            <p>
                              {t(
                                profile.pendingRevocationKeyId
                                  ? "Prüfe, welche anderen Anwendungen diesen Schlüssel verwenden. Sobald sie umgestellt sind, widerrufe ihn bei STACKIT."
                                  : "Die Umstellung löscht alle Versionen der Schlüsselkopie dieses Profils. Der Schlüssel bleibt bei STACKIT gültig.",
                              )}{" "}
                              <code>
                                {profile.pendingRevocationKeyId ??
                                  profile.keyId}
                              </code>
                            </p>
                            {profile.pendingRevocationKeyId && (
                              <Field
                                id={`bootstrap-project-${profile.id}`}
                                label="Projekt-ID des Service Accounts"
                                value={bootstrapProjects[profile.id] ?? ""}
                                onChange={(value) =>
                                  setBootstrapProjects((previous) => ({
                                    ...previous,
                                    [profile.id]: value,
                                  }))
                                }
                              />
                            )}
                            <button
                              type="button"
                              className="button secondary"
                              disabled={
                                busy ||
                                (!!profile.pendingRevocationKeyId &&
                                  !bootstrapProjects[profile.id]?.trim())
                              }
                              onClick={() =>
                                void perform(async () => {
                                  await checked(
                                    await fetch(
                                      `/api/v1/credentials/${profile.id}/${profile.pendingRevocationKeyId ? "check-revocation" : "migrate"}`,
                                      {
                                        method: "POST",
                                        credentials: "same-origin",
                                        signal:
                                          lifetime.current?.signal ?? null,
                                        headers: {
                                          "Content-Type": "application/json",
                                          "X-LZC-CSRF": session.csrfToken,
                                        },
                                        body: JSON.stringify(
                                          profile.pendingRevocationKeyId
                                            ? {
                                                projectId:
                                                  bootstrapProjects[
                                                    profile.id
                                                  ]?.trim(),
                                              }
                                            : { confirmPurge: true },
                                        ),
                                      },
                                    ),
                                  );
                                  setNotice(
                                    profile.pendingRevocationKeyId
                                      ? "Widerruf bei STACKIT bestätigt."
                                      : "Schlüsselkopien des Profils gelöscht. Das Profil verwendet jetzt Föderation.",
                                  );
                                  await refresh(lifetime.current?.signal);
                                })
                              }
                            >
                              {t(
                                profile.pendingRevocationKeyId
                                  ? "Widerruf bei STACKIT prüfen"
                                  : "Dieses Profil auf Föderation umstellen",
                              )}
                            </button>
                          </>
                        )}
                      </details>
                    )}
                    {profile.state === "stored" &&
                      profile.firewallAdministrationConfigured && (
                        <p>
                          {t(
                            "OPNsense-Administrationszugang sicher hinterlegt",
                          )}
                        </p>
                      )}
                    <p>
                      {profile.state === "stored" && profile.federation
                        ? t(
                            "Migration erforderlich. Dieses Schlüsselprofil ist für neue Läufe gesperrt.",
                          )
                        : profile.state === "stored"
                          ? profile.lastCheck
                            ? t(
                                "Sicher gespeichert · letzte Prüfung siehe unten",
                              )
                            : t(
                                "Sicher gespeichert · Berechtigungen noch nicht geprüft",
                              )
                          : profile.state === "federation_pending"
                            ? profile.pendingRevocationKeyId
                              ? t(
                                  "Föderation aktiv · Widerruf des alten Schlüssels ausstehend",
                                )
                              : profile.revocationVerifiedAt
                                ? t(
                                    "Föderation aktiv · Widerruf bei STACKIT bestätigt",
                                  )
                                : t(
                                    "Für neue Plattform-Deployments verfügbar, sobald STACKIT die Föderation bestätigt.",
                                  )
                            : t(
                                "Speicherung unvollständig · bitte löschen und neu anlegen",
                              )}
                    </p>
                    {profile.lastCheck && (
                      <CheckSummary check={profile.lastCheck} />
                    )}
                    {(profile.state === "stored" ||
                      profile.state === "federation_pending") && (
                      <>
                        <Field
                          id={`organization-${profile.id}`}
                          label="Zielorganisation (UUID)"
                          value={
                            organizations[profile.id] ??
                            profile.lastCheck?.organizationId ??
                            ""
                          }
                          onChange={(value) =>
                            setOrganizations((previous) => ({
                              ...previous,
                              [profile.id]: value,
                            }))
                          }
                          hint="Die Organisations-ID findest du im STACKIT Portal oder in deiner Konfiguration. Diese Prüfung verändert keine Cloud-Ressourcen."
                        />
                        <button
                          type="button"
                          className="button secondary"
                          disabled={
                            busy ||
                            !(
                              organizations[profile.id] ??
                              profile.lastCheck?.organizationId
                            )
                          }
                          onClick={() =>
                            void perform(async () => {
                              const response = await checked(
                                await fetch(
                                  `/api/v1/credentials/${profile.id}/check`,
                                  {
                                    method: "POST",
                                    credentials: "same-origin",
                                    headers: {
                                      "Content-Type": "application/json",
                                      "X-LZC-CSRF": session.csrfToken,
                                    },
                                    body: JSON.stringify({
                                      organizationId:
                                        organizations[profile.id] ??
                                        profile.lastCheck?.organizationId,
                                    }),
                                  },
                                ),
                              );
                              const result = await response.json();
                              setNotice(
                                result.check.status === "passed"
                                  ? "Anmeldung und Organisationszugriff geprüft. Schreibrechte für ein Deployment sind damit noch nicht bestätigt."
                                  : "Prüfung abgeschlossen. Bitte beachte das Ergebnis am Profil.",
                              );
                              await refresh();
                            })
                          }
                        >
                          {t("Zugang prüfen")}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="text-button danger"
                      disabled={busy}
                      onClick={() => {
                        if (
                          !window.confirm(
                            t(
                              "Zugang „{{value0}}“ aus dem Configurator löschen? Der Schlüssel wird in STACKIT selbst nicht widerrufen.",
                              { value0: profile.name },
                            ),
                          )
                        )
                          return;
                        void perform(async () => {
                          await checked(
                            await fetch(`/api/v1/credentials/${profile.id}`, {
                              method: "DELETE",
                              credentials: "same-origin",
                              headers: { "X-LZC-CSRF": session.csrfToken },
                            }),
                          );
                          setNotice(
                            "Zugang aus dem Configurator entfernt. Zum Widerrufen des STACKIT-Schlüssels nutze die Service-Account-Verwaltung im Portal.",
                          );
                          await refresh();
                        });
                      }}
                    >
                      {t("Zugang löschen")}
                      <span className="sr-only">: {profile.name}</span>
                    </button>
                  </article>
                ))}
            </>
          )}
          {!feedbackProfile && (
            <>
              <p className="field-error" role="alert">
                {t(error)}
              </p>
              <p role="status">{t(notice)}</p>
            </>
          )}
        </>
      )}
    </section>
  );
}
