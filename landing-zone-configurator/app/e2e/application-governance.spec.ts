import { expect, test } from "./fixtures";

for (const language of ["de", "en"] as const)
  for (const manage of [false, true]) {
    test(`budget and lifetime ${language} ${manage ? "owner increase" : "request and withdrawal"}`, async ({
      page,
    }) => {
      const userId = "11111111-1111-4111-8111-111111111111",
        tenantId = "22222222-2222-4222-8222-222222222222",
        instanceId = "33333333-3333-4333-8333-333333333333";
      const requestId = "55555555-5555-4555-8555-555555555555";
      const tenant = {
        id: tenantId,
        kind: "organisation",
        name: "Training",
        organizationId: "44444444-4444-4444-8444-444444444444",
        organizationVerified: true,
        roles: [manage ? "platform-engineer" : "application-owner"],
        manageMembers: manage,
      };
      const state = {
        instanceId,
        policy: {
          schemaVersion: 1,
          currency: "EUR",
          budgets: { monthly: { limitCents: 5000, action: "restrict-growth" } },
          lifetime: { durationHours: 96, action: "notify" },
        },
        revision: 0,
        startedAt: "2026-11-30T08:00:00.000Z",
        deadline: "2026-12-04T08:00:00.000Z",
        observations: [
          {
            period: "monthly",
            from: "2026-12-01T00:00:00.000Z",
            to: "2026-12-02T00:00:00.000Z",
            chargeCents: "4000",
            coverage: "complete",
            observedAt: "2026-12-02T07:45:00.000Z",
          },
        ],
        requests: [] as {
          id: string;
          requestedBy: string;
          requestedAt: string;
          change: unknown;
          status: string;
          decidedAt: string | null;
          decidedBy: string | null;
          decisionReason: string | null;
        }[],
        canManage: manage,
        canRequest: true,
        retirement: null,
      };
      const mutations: string[] = [];
      await page.clock.setFixedTime(new Date("2026-12-02T08:00:00.000Z"));
      await page.addInitScript(
        (value) => localStorage.setItem("lzc-language", value),
        language,
      );
      await page.route("**/auth/status", (route) =>
        route.fulfill({
          json: { stackit: true, github: false, primary: "stackit" },
        }),
      );
      await page.route("**/auth/stackit/status", (route) =>
        route.fulfill({ json: { identity: null } }),
      );
      await page.route("**/api/v1/session", (route) =>
        route.fulfill({
          json: {
            user: { id: userId, login: "training@example.test" },
            tenant,
            csrfToken: "governance-csrf",
            expiresAt: "2026-12-02T09:00:00.000Z",
          },
        }),
      );
      await page.route("**/api/v1/organisation", (route) =>
        route.fulfill({
          json: {
            userId,
            activeTenantId: tenantId,
            tenants: [tenant],
            members: [],
          },
        }),
      );
      await page.route("**/api/v1/applications/**", async (route) => {
        const request = route.request(),
          path = new URL(request.url()).pathname.replace(
            "/api/v1/applications/",
            "",
          );
        if (request.method() === "GET") {
          if (path === "templates")
            return route.fulfill({ json: { versions: [] } });
          if (path === "platform-contracts")
            return route.fulfill({ json: { contracts: [] } });
          if (path === "instances")
            return route.fulfill({
              json: {
                instances: [
                  {
                    id: instanceId,
                    versionId: "66666666-6666-4666-8666-666666666666",
                    requestedBy: userId,
                    name: "Training budget",
                    parameters: {},
                    settings: {},
                    createdAt: "2026-11-30T08:00:00.000Z",
                    stateKey: `applications/${tenantId}/${instanceId}/terraform.tfstate`,
                    planStatus: "blocked",
                    executionEnabled: false,
                    governanceConfigured: true,
                    blockers: ["Synthetic test"],
                  },
                ],
              },
            });
          if (path === `instances/${instanceId}/governance`)
            return route.fulfill({ json: state });
          if (path === `instances/${instanceId}/jobs`)
            return route.fulfill({ json: { jobs: [] } });
          throw new Error(`Unexpected request ${path}`);
        }
        expect(request.headers()["x-lzc-tenant"]).toBe(tenantId);
        expect(request.headers()["x-lzc-csrf"]).toBe("governance-csrf");
        mutations.push(path);
        if (path.endsWith("/withdraw")) {
          state.requests[0]!.status = "withdrawn";
          state.requests[0]!.decidedAt = "2026-12-02T08:00:00.000Z";
          state.requests[0]!.decidedBy = userId;
        } else {
          const change = request.postDataJSON();
          expect(change).toEqual({
            expectedRevision: 0,
            budgetLimits: { monthly: 7500 },
            reason: "More exercises",
          });
          if (manage) {
            expect(path).toBe(`instances/${instanceId}/governance/increase`);
            state.policy.budgets.monthly.limitCents = 7500;
            state.revision = 1;
          } else {
            expect(path).toBe(
              `instances/${instanceId}/governance/request-increase`,
            );
            state.requests.push({
              id: requestId,
              requestedBy: userId,
              requestedAt: "2026-12-02T08:00:00.000Z",
              change,
              status: "pending",
              decidedAt: null,
              decidedBy: null,
              decisionReason: null,
            });
          }
        }
        return route.fulfill({ json: state });
      });
      await page.goto(`/applications?resource=${instanceId}&section=overview`);
      await page
        .getByRole("tab", {
          name: language === "de" ? "Bestellungen" : "Orders",
          exact: true,
        })
        .click();
      const card = page.getByRole("region", {
        name: language === "de" ? "Budget und Laufzeit" : "Budget and lifetime",
        exact: true,
      });
      await expect(card).toBeVisible();
      await expect(
        card.getByRole("progressbar", {
          name: language === "de" ? "Monatsbudget" : "Monthly budget",
          exact: true,
        }),
      ).toHaveAttribute("value", "0.8");
      await expect(
        card.getByRole("progressbar", {
          name:
            language === "de" ? "Verstrichene Laufzeit" : "Elapsed lifetime",
          exact: true,
        }),
      ).toHaveAttribute("value", "0.5");
      await card.locator("summary").click();
      await card.getByRole("spinbutton").fill("75.00");
      await card
        .getByRole("textbox", {
          name: language === "de" ? "Begründung" : "Reason",
          exact: true,
        })
        .fill("More exercises");
      await card
        .getByRole("button", {
          name:
            language === "de"
              ? manage
                ? "Erhöhung bestätigen"
                : "Antrag senden"
              : manage
                ? "Confirm increase"
                : "Submit request",
          exact: true,
        })
        .click();
      if (manage)
        await expect(
          card.getByRole("progressbar", {
            name: language === "de" ? "Monatsbudget" : "Monthly budget",
            exact: true,
          }),
        ).toHaveAttribute("value", String(4000 / 7500));
      else {
        await expect(card).toContainText(
          language === "de" ? "Freigabe ausstehend" : "Awaiting approval",
        );
        await expect(
          card.getByRole("progressbar", {
            name: language === "de" ? "Monatsbudget" : "Monthly budget",
            exact: true,
          }),
        ).toHaveAttribute("value", "0.8");
        await card
          .getByRole("button", {
            name:
              language === "de" ? "Antrag zurückziehen" : "Withdraw request",
            exact: true,
          })
          .click();
        await expect(card).toContainText(
          language === "de" ? "Zurückgezogen" : "Withdrawn",
        );
      }
      expect(mutations).toHaveLength(manage ? 1 : 2);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    });
  }
