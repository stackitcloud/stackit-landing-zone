import { createRequire } from "node:module";
import assert from "node:assert/strict";

export async function checkBrowser(app, origin, csrfToken, remove = false) {
  const require = createRequire(process.env.APP + "/package.json");
  const { chromium } = require("playwright");
  const { outputFiles } = await require("esbuild").build({
    stdin: {
      resolveDir: process.env.APP,
      loader: "tsx",
      contents: `
    import {createRoot} from "react-dom/client";
    import {PlanRuns} from "./apps/web/src/components/PlanRuns";
    createRoot(document.body).render(<PlanRuns preparations={[]} phase="apply" session={{csrfToken:${JSON.stringify(csrfToken)}}} selectionKey="fixture" onNewPlan={()=>{}}/>);
   `,
    },
    bundle: true,
    jsx: "automatic",
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const browser = await chromium.launch();
  try {
    for (const locale of remove ? ["de"] : ["de", "en"]) {
      const page = await browser.newPage({ locale });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.name));
      await page.route("**/*", async (route) => {
        const req = route.request(),
          url = new URL(req.url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === "/")
          return route.fulfill({
            contentType: "text/html",
            body: "<!doctype html><body></body>",
          });
        if (url.pathname.endsWith("/output"))
          return route.fulfill({ status: 404 });
        const result = await app.inject({
          url: url.pathname,
          method: req.method(),
          headers: {
            ...req.headers(),
            cookie: "__Host-lzc-session=" + "x".repeat(43),
          },
          payload: req.postData() ?? undefined,
        });
        return route.fulfill({
          status: result.statusCode,
          contentType: "application/json",
          body: result.payload,
        });
      });
      await page.goto(origin);
      await page.addScriptTag({ content: outputFiles[0].text });
      const button = (name) => page.getByRole("button", { name, exact: true });
      const plan = button(locale === "de" ? "Prüfung planen" : "Plan check");
      await plan.waitFor({ timeout: 6000 });
      if (remove) {
        await button("Entfernen der Testdaten planen").click();
        await button("Testdaten löschen").click({ timeout: 45000 });
        await page
          .getByText("Testdaten erfolgreich gelöscht.")
          .waitFor({ timeout: 45000 });
      } else if (locale === "en") {
        await plan.click();
        await button("Create test data").click({ timeout: 45000 });
        await page
          .getByText("Test data saved successfully.")
          .waitFor({ timeout: 45000 });
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log("Browser check passed");
  } finally {
    await browser.close();
  }
}
