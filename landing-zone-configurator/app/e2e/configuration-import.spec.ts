import { importTfvarsValues, readCommonConfiguration } from "@lzc/domain";
import {
  mockEmptyApplicationLists,
  openTemplateDrafts,
} from "./editor-navigation";
import { expect, test } from "./fixtures";

const id = "11111111-2222-4333-8444-555555555555";
for (const language of ["de", "en"] as const)
  for (const format of ["hcl", "json"] as const)
    test(`previews and imports ${format} as a new configuration in ${language}`, async ({
      page,
    }, testInfo) => {
      await page.addInitScript(
        (language) => localStorage.setItem("lzc-language", language),
        language,
      );
      await mockEmptyApplicationLists(page);
      await page.route("**/auth/status", (route) =>
        route.fulfill({
          json: { github: false, stackit: true, primary: "stackit" },
        }),
      );
      await page.route("**/api/v1/session", (route) =>
        route.fulfill({
          json: {
            user: { id: "alice", login: "alice" },
            csrfToken: "csrf-import",
            expiresAt: new Date(Date.now() + 3600000).toISOString(),
          },
        }),
      );
      const values = {
        company_name: "MCP Training",
        region: "eu01",
        labels: { external: "preserved" },
      };
      const preview = importTfvarsValues(values, id, "training");
      let saves = 0,
        checks = 0;
      await page.route(
        "**/api/v1/configurations/import/preview",
        async (route) => {
          expect(route.request().method()).toBe("POST");
          expect(route.request().headers()["x-lzc-csrf"]).toBe("csrf-import");
          expect(route.request().postDataJSON().format).toBe(format);
          checks++;
          await route.fulfill({ json: preview });
        },
      );
      await page.route("**/api/v1/configurations", async (route) => {
        if (route.request().method() === "POST") {
          saves++;
          expect(Object.keys(route.request().postDataJSON())).toEqual([
            "draft",
          ]);
          expect(
            readCommonConfiguration(route.request().postDataJSON().draft),
          ).toEqual(preview.draft);
          await route.fulfill({
            status: 201,
            json: {
              configuration: {
                id,
                revision: 1,
                name: "training",
                draft: preview.draft,
              },
            },
          });
        } else await route.fulfill({ json: { configurations: [] } });
      });
      await page.goto("/configurations");
      await page
        .getByRole("button", {
          name:
            language === "de"
              ? "Konfiguration importieren"
              : "Import configuration",
          exact: true,
        })
        .click();
      const dialog = page.getByRole("dialog");
      const fileChooserPromise = page.waitForEvent("filechooser");
      await dialog
        .getByRole("button", {
          name: language === "de" ? "Datei auswählen" : "Choose file",
          exact: true,
        })
        .click();
      const fileChooser = await fileChooserPromise;
      expect(await fileChooser.element().getAttribute("accept")).toBeNull();
      await dialog
        .getByLabel(
          language === "de" ? "Konfigurationsdatei" : "Configuration file",
          { exact: true },
        )
        .setInputFiles({
          name: format === "hcl" ? "training.tfvars" : "training.tfvars.json",
          mimeType: "application/octet-stream",
          buffer: Buffer.from(
            format === "hcl"
              ? 'company_name = "MCP Training"\nregion = "eu01"\nlabels = { external = "preserved" }'
              : JSON.stringify(values),
          ),
        });
      await expect(
        dialog.getByLabel(
          language === "de"
            ? "Name der neuen Konfiguration"
            : "New configuration name",
        ),
      ).toHaveValue("training");
      await dialog
        .getByRole("button", {
          name: language === "de" ? "Vorschau erstellen" : "Create preview",
          exact: true,
        })
        .click();
      await expect(
        dialog.getByRole("heading", {
          name: language === "de" ? "Bereit zum Import" : "Ready to import",
        }),
      ).toBeVisible();
      await expect(
        dialog.getByText("MCP Training", { exact: true }),
      ).toBeVisible();
      expect(saves).toBe(0);
      expect(checks).toBe(1);
      await page.screenshot({
        path: testInfo.outputPath(`import-${language}-${format}.png`),
        fullPage: false,
      });
      if (language === "de" && format === "hcl") {
        await dialog
          .getByRole("button", { name: "Datei oder Namen ändern", exact: true })
          .click();
        await expect(
          dialog.getByLabel("Name der neuen Konfiguration"),
        ).toHaveValue("training");
        await expect(
          dialog.getByRole("button", {
            name: "Als neue Konfiguration importieren",
            exact: true,
          }),
        ).toHaveCount(0);
        await dialog
          .getByRole("button", { name: "Vorschau erstellen", exact: true })
          .click();
        await expect(
          dialog.getByRole("heading", {
            name: "Bereit zum Import",
            exact: true,
          }),
        ).toBeVisible();
      }
      await dialog
        .getByRole("button", {
          name:
            language === "de"
              ? "Als neue Konfiguration importieren"
              : "Import as new configuration",
          exact: true,
        })
        .click();
      await expect(dialog).not.toBeVisible();
      await expect(
        page.getByRole("textbox", {
          name:
            language === "de" ? "Name der Konfiguration" : "Configuration name",
          exact: true,
        }),
      ).toHaveValue("training");
      expect(saves).toBe(1);
      if (language === "de") {
        await expect(
          page.getByText(/Erweitert · Direkt verwaltete/),
        ).toHaveCount(0);
        let updates = 0;
        await page.route(`**/api/v1/configurations/${id}`, async (route) => {
          expect(route.request().method()).toBe("PUT");
          const { revision, draft } = route.request().postDataJSON();
          expect(revision).toBe(1);
          expect(draft.id).toBe(id);
          expect(draft.projectTemplates).toMatchObject([{ name: "Training" }]);
          expect(draft.features).toEqual(preview.draft?.features);
          updates++;
          await route.fulfill({
            json: {
              configuration: { id, revision: 2, name: "training", draft },
            },
          });
        });
        await openTemplateDrafts(page);
        await page.getByLabel("Name der neuen Vorlage").fill("Training");
        await page
          .getByRole("button", { name: "Template hinzufügen", exact: true })
          .click();
        await page
          .getByRole("button", { name: "Konfiguration speichern", exact: true })
          .click();
        await expect.poll(() => updates).toBe(1);
        expect(saves).toBe(1);
      }
    });

test("reports a bad file without saving and allows cancellation", async ({
  page,
}) => {
  await mockEmptyApplicationLists(page);
  await page.route("**/auth/status", (route) =>
    route.fulfill({
      json: { github: false, stackit: true, primary: "stackit" },
    }),
  );
  await page.route("**/api/v1/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "alice", login: "alice" },
        csrfToken: "csrf-import",
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      },
    }),
  );
  await page.route("**/api/v1/configurations/import/preview", (route) =>
    route.fulfill({
      json: { issues: [{ code: "syntax", line: 2, column: 3 }] },
    }),
  );
  const writes: string[] = [];
  await page.route("**/api/v1/configurations", (route) => {
    if (route.request().method() !== "GET")
      writes.push(route.request().method());
    return route.fulfill({ json: { configurations: [] } });
  });
  await page.goto("/configurations");
  await page
    .getByRole("button", { name: "Konfiguration importieren", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Konfigurationsdatei", { exact: true })
    .setInputFiles({
      name: "broken.tfvars",
      mimeType: "text/plain",
      buffer: Buffer.from('company_name = "broken'),
    });
  await dialog
    .getByRole("button", { name: "Vorschau erstellen", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("Zeile 2, Spalte 3");
  await expect(
    dialog.getByRole("button", {
      name: "Als neue Konfiguration importieren",
      exact: true,
    }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Abbrechen", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(writes).toEqual([]);
});
