import { deploymentStage } from "./stages.mjs";
import { scalingBounds } from "./autoscaling.mjs";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { join } from "node:path";
import { waitForProductionReplicas } from "./production-readiness.mjs";
import { rollingDeploymentBudgetMs } from "./rolling-budget.mjs";

const ui = process.argv[2] === "ui";
const name = ui ? "landing-zone-configurator-ui" : "landing-zone-configurator";
const receipt = JSON.parse(readFileSync(join(process.env.LZC_PRIVATE, ui ? "ui-stage.json" : "app-stage.json"), "utf8"));
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
if (![receipt.app, receipt.package, receipt.build, receipt.droplet].every(x => typeof x === "string" && uuid.test(x)))
  throw new Error("Invalid staged application binding");
function cf(args, json = false) {
  const result = spawnSync("cf", args, { encoding: "utf8", ...(json ? { timeout: 45_000 } : { stdio: "inherit" }) });
  if (result.status !== 0) throw new Error("CF release activation failed");
  return json ? JSON.parse(result.stdout) : undefined;
}
const app = cf(["curl", `/v3/apps/${receipt.app}`], true);
const build = cf(["curl", `/v3/builds/${receipt.build}`], true);
const droplet = cf(["curl", `/v3/droplets/${receipt.droplet}`], true);
if (app.name !== name || app.relationships.space.data.guid !== process.env.LZC_CF_SPACE_ID ||
    build.state !== "STAGED" || build.package.guid !== receipt.package || build.droplet.guid !== receipt.droplet ||
    droplet.state !== "STAGED" || droplet.relationships.app.data.guid !== receipt.app)
  throw new Error("Staged application no longer matches the verified release");
if (!ui) {
  const { bindCatalogue } = await import("./inspection-catalogue.mjs");
  await bindCatalogue(".local/release",process.env.LZC_PRIVATE);
}
if (ui) {
  const stage = deploymentStage(process.env.LZC_ENVIRONMENT ?? "lzc-dev");
  cf(["apply-manifest", "-f", "deploy/cloud-foundry/ui-manifest.yml", "--var", "LZC_APP_ROUTE=" + stage.route]);
} else cf(["apply-manifest", "-f", "deploy/cloud-foundry/manifest.yml", "--vars-file", join(process.env.LZC_PRIVATE, "app-vars.json"), "--redact-env"]);
const bounds = scalingBounds(ui ? "ui" : "api");
if (app.state === "STARTED") {
  const deployment = cf(["curl", "/v3/deployments", "-X", "POST", "-d", JSON.stringify({
    relationships: {app: {data: {guid: receipt.app}}}, droplet: {guid: receipt.droplet}, strategy: "rolling", options: {max_in_flight: 1},
  })], true);
  if (!uuid.test(deployment.guid)) throw new Error("Missing rolling deployment identity");
  const deadline = Date.now() + rollingDeploymentBudgetMs(ui ? "ui" : "api", bounds.min);
  for (;;) {
    const current = cf(["curl", `/v3/deployments/${deployment.guid}`], true);
    if (current.relationships?.app?.data?.guid !== receipt.app) throw new Error("Rolling deployment destination changed");
    if (current.status?.value === "FINALIZED") {
      if (current.status.reason !== "DEPLOYED") throw new Error("Rolling deployment did not complete successfully");
      break;
    }
    if (Date.now() >= deadline) throw new Error("Rolling deployment timed out; inspect CF before another release");
    await delay(5_000);
  }
} else {
  if (process.env.LZC_ENVIRONMENT !== "lzc-prod") cf(["stop", name]);
  cf(["set-droplet", name, receipt.droplet]);
  cf(["start", name]);
}
if (bounds.min >= 2) {
  await waitForProductionReplicas({
    ...bounds,
    readProcesses: () => cf(["curl", `/v3/apps/${receipt.app}/processes`], true),
    readStats: guid => cf(["curl", `/v3/processes/${guid}/stats`], true),
  });
}
