import {
  mockEmptyApplicationLists,
  openConfigurationStep,
} from "./editor-navigation";
import { expect, test } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await mockEmptyApplicationLists(page);
});

test("CI federation stays optional and creates exact GitHub trust conditions", async ({
  page,
}, testInfo) => {
  await page.route("**/auth/status", (r) =>
    r.fulfill({ json: { github: false } }),
  );
  await page.route("**/api/v1/session", (r) =>
    r.fulfill({ status: 401, json: {} }),
  );
  await page.goto("/templates/standalone");
  await page
    .getByRole("button", { name: "Konfiguration erstellen", exact: true })
    .click();
  await openConfigurationStep(page, "Betrieb");
  await expect(
    page.getByRole("region", {
      name: "Service-Account-Föderation",
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Komponente hinzufügen", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Hinzufügen: Service-Account-Föderation für CI/CD",
      exact: true,
    })
    .click();
  const editor = page.getByRole("region", {
    name: "Service-Account-Föderation",
    exact: true,
  });
  await expect(editor).toContainText("nicht die Anmeldung von Menschen");
  await expect(
    editor.getByRole("region", { name: "Vertrauensregel 1", exact: true }),
  ).toHaveCount(0);
  await editor
    .getByText("GitHub-Actions-Zugang hinzufügen", { exact: true })
    .click();
  await editor
    .getByLabel("GitHub-Repository", { exact: true })
    .fill("example/platform");
  await editor
    .getByRole("button", {
      name: "GitHub-Vertrauensregel übernehmen",
      exact: true,
    })
    .click();
  const rule = editor.getByRole("region", {
    name: "Vertrauensregel 1",
    exact: true,
  });
  await expect(rule.getByLabel("Token-Aussteller (Issuer-URL)")).toHaveValue(
    "https://token.actions.githubusercontent.com",
  );
  await expect(rule.getByLabel("Erwarteter Wert").nth(0)).toHaveValue(
    "sts.accounts.stackit.cloud",
  );
  await expect(rule.getByLabel("Erwarteter Wert").nth(1)).toHaveValue(
    "repo:example/platform:ref:refs/heads/main",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("federation.png"),
    fullPage: true,
  });
  await openConfigurationStep(page, "Grundlagen");
  await openConfigurationStep(page, "Betrieb");
  await expect(rule.getByLabel("Erwarteter Wert").nth(1)).toHaveValue(
    "repo:example/platform:ref:refs/heads/main",
  );
});

test("owner transfers firewall access before finalizing a legacy profile", async ({
  page,
}) => {
  const id = "11111111-2222-4333-8444-555555555555";
  const workspace = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const instance = "bbbbbbbb-1111-4333-8444-555555555555";
  let transferred = false;
  let migrated = false;
  let revoked = false;
  await page.route("**/auth/status", (r) =>
    r.fulfill({ json: { github: true } }),
  );
  await page.route("**/api/v1/session", (r) =>
    r.fulfill({
      json: {
        user: { id: "alice", login: "alice" },
        csrfToken: "a".repeat(43),
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      },
    }),
  );
  await page.route("**/api/v1/credentials", (r) =>
    r.fulfill({
      json: {
        registrationMode: "federation",
        profiles: [
          {
            id,
            name: "Firewall",
            serviceAccount: "test@sa.stackit.cloud",
            keyId: migrated ? null : "old",
            pendingRevocationKeyId: migrated && !revoked ? "old" : null,
            state: migrated ? "federation_pending" : "stored",
            firewallAdministrationConfigured: true,
            federation: {
              issuer: "https://example.test",
              audience: "fixture",
              subject: `lzc:workspace:${workspace}:profile:${id}`,
            },
            firewallSecretInstance: transferred ? instance : null,
          },
        ],
      },
    }),
  );
  await page.route(`**/api/v1/credentials/${id}/firewall-transfer`, (r) => {
    expect(r.request().postDataJSON()).toEqual({
      instance,
      userpass: { username: "test-user", password: "fixture-password" },
    });
    expect(r.request().headers()["x-lzc-csrf"]).toBe("a".repeat(43));
    transferred = true;
    return r.fulfill({ status: 204 });
  });
  await page.goto("/credentials");
  const finish = page.getByRole("button", {
    name: "Dieses Profil auf Föderation umstellen",
  });
  await expect(finish).toHaveCount(0);
  await page
    .getByLabel("Secrets-Manager-Instanz im Management-Projekt (EU01)")
    .fill(instance);
  await page.getByLabel("Secrets-Manager-Benutzername").fill("test-user");
  await page.getByLabel("Secrets-Manager-Passwort").fill("fixture-password");
  await page
    .getByRole("button", { name: "Firewall-Zugang übertragen und prüfen" })
    .click();
  await expect(
    page.getByText(`configurator/firewalls/${workspace}/${id}`, {
      exact: true,
    }),
  ).toBeVisible();
  await expect(finish).toBeVisible();
  await expect(
    page.getByLabel("Temporäres Vault-Token mit Lese- und Schreibzugriff"),
  ).toHaveCount(0);
  await page.route(`**/api/v1/credentials/${id}/migrate`, (r) => {
    expect(r.request().postDataJSON()).toEqual({ confirmPurge: true });
    migrated = true;
    return r.fulfill({ status: 204 });
  });
  await finish.click();
  const pending = page.getByText(
    "Föderation aktiv · Widerruf des alten Schlüssels ausstehend",
  );
  await expect(pending).toBeVisible();
  let verificationError = "credential_revocation_unverified";
  await page.route(`**/api/v1/credentials/${id}/check-revocation`, (r) => {
    expect(r.request().postDataJSON()).toEqual({ projectId: workspace });
    if (verificationError)
      return r.fulfill({
        status:
          verificationError === "credential_revocation_access_denied"
            ? 403
            : 409,
        json: { error: verificationError },
      });
    revoked = true;
    return r.fulfill({ status: 204 });
  });
  await page.getByLabel("Projekt-ID des Service Accounts").fill(workspace);
  await page
    .getByRole("button", { name: "Widerruf bei STACKIT prüfen" })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Entferne den angezeigten alten Schlüssel zuerst bei STACKIT",
  );
  await expect(pending).toBeVisible();
  await expect(page.getByLabel("Projekt-ID des Service Accounts")).toHaveValue(
    workspace,
  );
  verificationError = "credential_revocation_access_denied";
  await page
    .getByRole("button", { name: "Widerruf bei STACKIT prüfen" })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "STACKIT erlaubt diesem Zugang nicht, die Schlüsselliste zu lesen",
  );
  await expect(page.getByRole("alert")).not.toContainText("neu anlegen");
  await expect(pending).toBeVisible();
  verificationError = "";
  await page
    .getByRole("button", { name: "Widerruf bei STACKIT prüfen" })
    .click();
  await expect(pending).toHaveCount(0);
  await expect(page.getByText("Widerruf bei STACKIT bestätigt.")).toBeVisible();
});

test("revocation remains visible without opening optional firewall setup", async ({
  page,
}) => {
  const id = "11111111-2222-4333-8444-555555555555";
  await page.route("**/auth/status", (r) =>
    r.fulfill({ json: { github: true } }),
  );
  await page.route("**/api/v1/session", (r) =>
    r.fulfill({
      json: {
        user: { id: "alice", login: "alice" },
        csrfToken: "a".repeat(43),
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      },
    }),
  );
  await page.route("**/api/v1/credentials", (r) =>
    r.fulfill({
      json: {
        registrationMode: "federation",
        profiles: [
          {
            id,
            name: "Company account",
            serviceAccount: "test@sa.stackit.cloud",
            keyId: null,
            pendingRevocationKeyId: "old",
            state: "federation_pending",
            federation: {
              issuer: "https://example.test",
              audience: "fixture",
              subject: `lzc:workspace:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee:profile:${id}`,
            },
          },
        ],
      },
    }),
  );
  await page.goto("/credentials");
  await expect(
    page.getByRole("button", { name: "Widerruf bei STACKIT prüfen" }),
  ).toBeVisible();
  await expect(page.getByLabel("Secrets-Manager-Passwort")).not.toBeVisible();
  await expect(
    page.getByLabel("Plattform-Apply des Management-Projekts"),
  ).not.toBeVisible();
  await expect(
    page.getByText("Die Föderation ist aktiv.", { exact: false }),
  ).toBeVisible();
  await page
    .getByText("Optional: Zugang für eine neue Firewall vorbereiten", {
      exact: true,
    })
    .click();
  await expect(page.getByLabel("Secrets-Manager-Passwort")).toBeVisible();
  await expect(
    page.getByText(
      "Das Passwort einer bestehenden Firewall wird dadurch nicht geändert.",
      { exact: false },
    ),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
});
