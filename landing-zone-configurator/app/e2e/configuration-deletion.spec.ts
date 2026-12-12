import { createEditorConfiguration } from "@lzc/domain";
import { expect, test } from "./fixtures";

test.use({ locale: "en-US" });
for (const outcome of ["delete", "deployed", "changed-after-read"] as const) {
  test(`saved configuration deletion handles ${outcome} without destroying the current draft`, async ({
    page,
  }) => {
    const configuration = {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Training configuration",
      revision: 3,
      updatedAt: new Date().toISOString(),
      canDelete: outcome !== "deployed",
      deletionBlocker: outcome === "deployed" ? "instance_exists" : null,
      draft: {
        ...createEditorConfiguration(
          "standalone",
          "22222222-2222-4222-8222-222222222222",
        ),
        name: "Training configuration",
      },
    };
    let deleted = false;
    let deletes = 0;
    const tenant = {
      id: "33333333-3333-4333-8333-333333333333",
      kind: "organisation",
      roles: ["platform-engineer"],
      manageMembers: true,
      organizationVerified: true,
    };
    await page.route("**/auth/status", (route) =>
      route.fulfill({
        json: { stackit: true, primary: "stackit", github: false },
      }),
    );
    await page.route("**/api/v1/session", (route) =>
      route.fulfill({
        json: {
          user: {
            id: "44444444-4444-4444-8444-444444444444",
            login: "owner@example.test",
          },
          tenant,
          csrfToken: "delete-test",
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
      }),
    );
    await page.route("**/api/v1/configurations", (route) =>
      route.fulfill({
        json: { configurations: deleted ? [] : [configuration] },
      }),
    );
    await page.route(
      `**/api/v1/configurations/${configuration.id}`,
      (route) => {
        if (route.request().method() === "GET")
          return route.fulfill({ json: { configuration } });
        expect(route.request().method()).toBe("DELETE");
        expect(route.request().postDataJSON()).toEqual({ revision: 3 });
        expect(route.request().headers()["x-lzc-csrf"]).toBe("delete-test");
        deletes++;
        if (outcome === "changed-after-read")
          return route.fulfill({
            status: 409,
            json: { error: "configuration_instance_exists" },
          });
        deleted = true;
        return route.fulfill({ status: 204 });
      },
    );
    await page.goto("/configurations");
    const remove = page.getByRole("button", {
      name: "Delete configuration: Training configuration",
      exact: true,
    });
    if (outcome === "deployed") {
      await expect(remove).toBeDisabled();
      await expect(
        page.getByText(
          "This configuration belongs to an existing Landing Zone.",
          { exact: false },
        ),
      ).toBeVisible();
    } else {
      await page
        .getByRole("button", {
          name: "Open configuration: Training configuration",
          exact: true,
        })
        .click();
      const editorDelete = page.getByRole("button", {
        name: "Delete configuration",
        exact: true,
      });
      await expect(editorDelete).toBeVisible();
      page.once("dialog", (dialog) => dialog.dismiss());
      await editorDelete.click();
      expect(deletes).toBe(0);
      page.once("dialog", (dialog) => {
        expect(dialog.message()).toContain("Training configuration");
        return dialog.accept();
      });
      await editorDelete.click();
      if (outcome === "delete") {
        await expect(
          page.locator("#configuration-save").getByRole("status"),
        ).toContainText("Saved configuration deleted");
        await expect(editorDelete).toHaveCount(0);
      } else {
        await expect(
          page.locator("#configuration-save").getByRole("alert"),
        ).toContainText("existing Landing Zone");
        await expect(editorDelete).toBeVisible();
      }
      await expect(
        page.getByRole("textbox", { name: "Configuration name", exact: true }),
      ).toHaveValue("Training configuration");
      expect(deletes).toBe(1);
    }
  });
}

for (const outcome of [
  "forgotten",
  "changed",
  "internal",
  "unavailable",
  "invalid-reference",
] as const) {
  test(`force forgetting handles ${outcome} with unavailable organization permissions and explicit local-only confirmation`, async ({
    page,
  }) => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const configuration = {
      id,
      name: "Expired training",
      revision: 2,
      updatedAt: new Date().toISOString(),
      canDelete: false,
      deletionBlocker: "execution_active",
      draft: {
        ...createEditorConfiguration(
          "standalone",
          "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        ),
        name: "Expired training",
      },
    };
    const tenant = {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      kind: "organisation",
      roles: ["platform-engineer"],
      manageMembers: true,
      organizationVerified: true,
    };
    let forgotten = false,
      submissions = 0;
    await page.route("**/auth/status", (route) =>
      route.fulfill({
        json: { stackit: true, primary: "stackit", github: false },
      }),
    );
    await page.route("**/api/v1/session", (route) =>
      route.fulfill({
        json: {
          user: {
            id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            login: "owner@example.test",
          },
          tenant,
          csrfToken: "force-test",
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          stackitVerified: true,
          stackitOrganizationProof: "unavailable",
        },
      }),
    );
    await page.route("**/api/v1/configurations", (route) =>
      route.fulfill({
        json: { configurations: forgotten ? [] : [configuration] },
      }),
    );
    await page.route(`**/api/v1/configurations/${id}`, (route) =>
      route.fulfill({ json: { configuration } }),
    );
    await page.route(
      `**/api/v1/configurations/${id}/forget**`,
      async (route) => {
        if (route.request().method() === "GET") {
          expect(
            new URL(route.request().url()).searchParams.get("revision"),
          ).toBe("2");
          return route.fulfill({
            json: {
              configurationId: id,
              revision: 2,
              sha256: "a".repeat(64),
              counts: {
                "lzc.configurations": 1,
                "lzc.platform_states": 1,
                "lzc.plan_runs": 3,
                "lzc.application_instances": 1,
              },
            },
          });
        }
        submissions++;
        expect(route.request().headers()["x-lzc-csrf"]).toBe("force-test");
        expect(route.request().postDataJSON()).toEqual({
          revision: 2,
          sha256: "a".repeat(64),
          name: configuration.name,
          confirmLocalDeletion: true,
          confirmCloudUnchanged: true,
        });
        if (outcome === "changed")
          return route.fulfill({
            status: 409,
            json: { error: "configuration_changed" },
          });
        if (
          outcome === "internal" ||
          outcome === "unavailable" ||
          outcome === "invalid-reference"
        )
          return route.fulfill({
            status: outcome === "unavailable" ? 503 : 500,
            json: {
              error:
                outcome === "unavailable"
                  ? "configuration_operation_unavailable"
                  : "configuration_operation_failed",
              diagnosticReference:
                outcome === "invalid-reference"
                  ? "PRIVATE-STATE-CONTENT"
                  : "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
              detail: "PRIVATE-STATE-CONTENT",
            },
          });
        forgotten = true;
        return route.fulfill({ status: 204 });
      },
    );
    await page.goto("/configurations");
    await expect(
      page.getByRole("button", {
        name: "Delete configuration: Expired training",
        exact: true,
      }),
    ).toBeDisabled();
    await page
      .getByRole("button", {
        name: "Permanently forget configuration",
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Permanently forget configuration",
    });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText(
        "Cloud resources and external state objects are not deleted.",
        { exact: false },
      ),
    ).toBeVisible();
    const submit = dialog.getByRole("button", {
      name: "Permanently delete local data",
      exact: true,
    });
    await expect(submit).toBeDisabled();
    await dialog
      .getByRole("textbox", { name: "Enter the configuration name to confirm" })
      .fill(configuration.name);
    await dialog
      .getByRole("checkbox", {
        name: "Permanently delete all displayed local data.",
        exact: true,
      })
      .check();
    await expect(submit).toBeDisabled();
    await dialog
      .getByRole("checkbox", {
        name: "I have cleaned up the cloud environment separately",
        exact: false,
      })
      .check();
    await submit.click();
    if (outcome === "forgotten") {
      await expect(dialog).toHaveCount(0);
      await expect(
        page.getByText(
          "Configuration and associated local data permanently deleted.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("button", {
          name: "Open configuration: Expired training",
          exact: true,
        }),
      ).toHaveCount(0);
    } else if (outcome === "changed") {
      await expect(dialog.getByRole("alert")).toContainText("data has changed");
      await expect(dialog).toBeVisible();
      expect(forgotten).toBe(false);
    } else {
      const alert = dialog.getByRole("alert");
      await expect(alert).toContainText(
        outcome === "unavailable"
          ? "temporarily unavailable"
          : "internal error",
      );
      await expect(alert).toContainText(
        `HTTP status: ${outcome === "unavailable" ? 503 : 500}`,
      );
      if (outcome !== "invalid-reference")
        await expect(alert).toContainText(
          "Diagnostic ID: eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        );
      if (outcome !== "invalid-reference")
        await expect(alert).toContainText(
          `Error code: configuration_operation_${outcome === "unavailable" ? "unavailable" : "failed"}`,
        );
      await expect(alert).not.toContainText("PRIVATE-STATE-CONTENT");
      await expect(dialog.getByRole("textbox")).toHaveValue(configuration.name);
      await expect(dialog).toBeVisible();
      expect(forgotten).toBe(false);
    }
    expect(submissions).toBe(1);
  });
}
