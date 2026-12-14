import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const app = fileURLToPath(
  new URL("../../landing-zone-configurator/app/", import.meta.url),
);
const require = createRequire(app + "package.json");
const { chromium } = require("playwright");
const { outputFiles } = await require("esbuild").build({
  stdin: {
    resolveDir: app,
    loader: "tsx",
    contents: `
import {createRoot} from "react-dom/client";
import {useState} from "react";
import {createEditorConfiguration,editCommonInput,compileCommonConfiguration} from "@lzc/domain";
import {Topology} from "./apps/web/src/components/Topology";
import {ProjectTemplates} from "./apps/web/src/components/ProjectTemplates";
const id="11111111-2222-4333-8444-555555555555";
function Preview(){
 const [draft,setDraft]=useState(()=>editCommonInput(createEditorConfiguration("hub-and-spoke",id),"platform_kubernetes",{central:{region:"eu01",network:{sna_enabled:true},cluster:{name:"private"}}}));
 return <>
 <button id="pool" onClick={()=>setDraft(editCommonInput(draft,"private_runner_pools",{ops:{pool_size:2,management_ip:"10.10.1.2",image_id:id,ssh_public_key:"ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIG9mZmxpbmUtZml4dHVyZQ=="}}))}>Pool</button>
 <Topology values={compileCommonConfiguration(draft)}/>
 <ProjectTemplates draft={draft} onChange={setDraft} selectedTemplateId={draft.projectTemplates[0].id} onSelectTemplate={()=>{}}/>
 </>;
}
createRoot(document.body).render(<Preview/>);`,
  },
  bundle: true,
  jsx: "automatic",
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch();
try {
  for (const locale of ["de", "en"]) {
    const page = await browser.newPage({ locale });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.route("**/*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><body></body>",
      }),
    );
    await page.goto("https://editor.test.invalid/");
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.locator('[id$="-tab-advanced"]').click();
    const toggle = page.getByRole("checkbox", {
      name: /Kubernetes.namespace/i,
    });
    await toggle.check();
    const missing = page.getByText(
      locale === "de" ? /fehlt ein privater Runner/ : /needs a private runner/i,
    );
    await missing.first().waitFor();
    await page.locator("#pool").click();
    await missing.first().waitFor({ state: "hidden" });
    await page
      .getByText(
        locale === "de"
          ? /passender Pool ist geplant/
          : /matching pool is planned/i,
      )
      .first()
      .waitFor();
    await page
      .locator("summary")
      .filter({ hasText: "-pltfm-auto-ops" })
      .click();
    await page
      .getByText(/-runner-ops-02$/)
      .first()
      .waitFor();
    await toggle.uncheck();
    assert.deepEqual(errors, []);
    console.log(locale, "template, dependency and topology passed");
    await page.close();
  }
} finally {
  await browser.close();
}
