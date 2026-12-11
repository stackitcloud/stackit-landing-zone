import { mockEmptyApplicationLists } from "./editor-navigation";
import { expect, test } from "./fixtures";

for (const language of ["de", "en"] as const)
  for (const role of ["platform-engineer", "application-owner"])
    test(`keeps retirement notices in their own tab for ${role} in ${language}`, async ({
      page,
    }) => {
      await page.addInitScript(
        (value) => localStorage.setItem("lzc-language", value),
        language,
      );
      await mockEmptyApplicationLists(page);
      await page.route("**/auth/status", (route) =>
        route.fulfill({
          json: { stackit: true, github: false, primary: "stackit" },
        }),
      );
      await page.route("**/api/v1/session", (route) =>
        route.fulfill({
          json: {
            user: {
              id: "11111111-1111-4111-8111-111111111111",
              login: "member@example.test",
            },
            tenant: {
              id: "22222222-2222-4222-8222-222222222222",
              name: "Team",
              kind: "organisation",
              roles: [role],
            },
            csrfToken: "fixture",
            expiresAt: new Date(Date.now() + 3600000).toISOString(),
            stackitVerified: true,
          },
        }),
      );
      const id = "33333333-3333-4333-8333-333333333333";
      let empty = false;
      await page.route("**/api/v1/retirements", (route) => {
        expect(route.request().method()).toBe("GET");
        return route.fulfill({
          json: empty
            ? []
            : [
                {
                  id,
                  name: "Training retirement",
                  stateKey: "platform/fixture/terraform.tfstate",
                  organizationId: "44444444-4444-4444-8444-444444444444",
                  createdBy: "11111111-1111-4111-8111-111111111111",
                  reason: "Training complete",
                  notBefore: new Date(Date.now() + 86400000).toISOString(),
                  createdAt: new Date().toISOString(),
                  phase: "RETIRING",
                  generation: 1,
                  applications: [],
                  blockers: [],
                },
              ],
        });
      });
      await page.goto("/applications");
      const tab = page.getByRole("tab", {
        name: language === "de" ? "Rückbau" : "Retirement",
        exact: true,
      });
      const panel = page.locator("#application-panel-retirement");
      await expect(tab).toBeVisible();
      await expect(panel).toBeHidden();
      await expect(
        page.getByRole("heading", { name: "Training retirement", exact: true }),
      ).toBeHidden();
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      await expect(page).toHaveURL(/tab=retirement/);
      await expect(
        panel.getByRole("heading", {
          name: "Training retirement",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        panel.getByRole("button", { name: /Apply|anwenden/ }),
      ).toHaveCount(0);
      await page
        .getByRole("tab", {
          name: language === "de" ? "Katalog" : "Catalogue",
          exact: true,
        })
        .click();
      await expect(panel).toBeHidden();
      await page.goBack();
      await expect(panel).toBeVisible();
      await page.goto(`/applications#retirement-${id}`);
      await expect(panel).toBeVisible();
      await expect(
        panel.getByRole("heading", {
          name: "Training retirement",
          exact: true,
        }),
      ).toBeVisible();
      empty = true;
      await page.goto("/applications?tab=retirement");
      await expect(
        panel.getByText(
          language === "de"
            ? "Keine angekündigten Rückbauten."
            : "No retirement notices.",
          { exact: true },
        ),
      ).toBeVisible();
    });
