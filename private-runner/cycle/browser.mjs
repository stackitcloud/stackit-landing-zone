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
    import {RetirementPanel} from "./apps/web/src/components/Retirements";
    createRoot(document.body).render(${remove? `<RetirementPanel standalone manage session={{user:{login:"fixture"},tenant:{id:${JSON.stringify(remove)}}, csrfToken:${JSON.stringify(csrfToken)}}}/>` : `<PlanRuns preparations={[]} phase="apply" session={{csrfToken:${JSON.stringify(csrfToken)}}} selectionKey="fixture" onNewPlan={()=>{}}/>`});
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
      const ns = process.env.NAMESPACE_TEST==="1";
      const plan = button(ns?(locale==="de"?"Namespace-Plan erstellen":"Plan namespace"):locale === "de" ? "Prüfung planen" : "Plan check");
      if (remove) {
        const select = page.getByRole("combobox",{name:"Plattform auswählen"});
        await select.selectOption({index:1},{timeout:6000});
        await button(ns?"Namespace-Löschung planen":"Entfernen der Testdaten planen").waitFor({timeout:6000});
        assert.equal(await plan.count(),0);
        await page.locator("textarea").fill("test");
        await page.getByRole("checkbox").check();
        assert(await page.locator('button[type="submit"]').isDisabled());
      } else await plan.waitFor({ timeout: 6000 });
      await page.getByText(locale==="de"?"Runner-Pool anzeigen":"View runner pool").click();
      await page.getByText(/fixture ·/).waitFor({timeout:3000});
      if (remove) {
        await button(ns?"Namespace-Löschung planen":"Entfernen der Testdaten planen").click();
        if(ns){
          const field=page.getByRole("textbox",{name:/Die Löschung/});
          await field.waitFor({timeout:45000});
          assert(await button("Namespace löschen").isDisabled());
          await field.fill("lza-private-demo");
        }
        await button(ns?"Namespace löschen":"Testdaten löschen").click({ timeout: 45000 });
        await page
          .getByText(ns?"Namespace erfolgreich gelöscht.":"Testdaten erfolgreich gelöscht.")
          .waitFor({ timeout: 45000 });
        await button("Plattformliste aktualisieren").click();
        await button("Plattformliste aktualisieren").waitFor({state:"detached",timeout:6000});
        await page.getByRole("checkbox").check();
        assert(await page.locator('button[type="submit"]').isEnabled());
      } else if (locale === "en") {
        await plan.click();
        await button(ns?"Create namespace":"Create test data").click({ timeout: 45000 });
        await page
          .getByText(ns?"Namespace saved successfully.":"Test data saved successfully.")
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
