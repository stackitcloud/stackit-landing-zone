import {
  compileCommonConfiguration,
  createEditorConfiguration,
  editCommonInput,
  objectValue,
} from "@lzc/domain";
import { mockEmptyApplicationLists } from "./editor-navigation";
import { expect, test } from "./fixtures";

for (const supported of [true, false])
  test(`opens a retained firewall configuration or clearly explains an unsupported revision: ${supported}`, async ({
    page,
  }) => {
    await mockEmptyApplicationLists(page);
    const id = "11111111-2222-4333-8444-555555555555";
    const base = createEditorConfiguration("hub-and-spoke-firewall", id);
    const connectivity = objectValue(
      compileCommonConfiguration(base).connectivity,
    );
    const draft = editCommonInput(base, "connectivity", {
      ...connectivity,
      firewall: {
        ...objectValue(connectivity.firewall),
        name: "opnsense-26.1",
      },
    });
    draft.name = "Vorhandene Firewall";
    draft.origin.sha256 =
      "79352e9384ddf09a38c6742a3be08c4030d57b047daafd62c883361cb3bf91f5";
    const record = {
      id,
      name: draft.name,
      revision: 19,
      updatedAt: "2026-12-01T18:26:24.000Z",
      canDelete: false,
      deletionBlocker: "execution_active",
      draft,
    };
    await page.route("**/auth/status", (r) =>
      r.fulfill({ json: { github: false, stackit: true, primary: "stackit" } }),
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
    const writes: string[] = [];
    await page.route("**/api/v1/configurations", (r) => {
      expect(r.request().method()).toBe("GET");
      return r.fulfill({ json: { configurations: [record] } });
    });
    await page.route(`**/api/v1/configurations/${id}`, (r) => {
      if (r.request().method() !== "GET") writes.push(r.request().method());
      expect(r.request().method()).toBe("GET");
      return supported
        ? r.fulfill({ json: { configuration: record } })
        : r.fulfill({
            status: 409,
            json: { error: "configuration_template_revision_unsupported" },
          });
    });
    await page.goto("/configurations");
    const open = page.getByRole("button", {
      name: `Konfiguration öffnen: ${draft.name}`,
      exact: true,
    });
    await expect(open).toBeEnabled();
    await open.click();
    if (supported) {
      await expect(
        page.getByRole("textbox", {
          name: "Name der Konfiguration",
          exact: true,
        }),
      ).toHaveValue(draft.name);
    } else {
      await expect(page.getByRole("alert")).toContainText(
        "Die gespeicherte Vorlagenrevision wird von dieser Instanz noch nicht unterstützt.",
      );
      await expect(open).toBeVisible();
    }
    expect(writes).toEqual([]);
  });
