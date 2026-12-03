import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { scalingBounds, scalingPolicy } from "./autoscaling.mjs";
import { deploymentStage } from "./stages.mjs";
import { waitForProductionReplicas } from "./production-readiness.mjs";

const api = "landing-zone-configurator",
  ui = api + "-ui";
const marker = "lzc-ui-package";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const apiPaths = ["/api", "/auth", "/healthz"];
function runCf(...args) {
  return execFileSync("cf", args, {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
}
export function uiDigest(directory) {
  const hash = createHash("sha256");
  function visit(relative) {
    for (const entry of readdirSync(join(directory, relative), {
      withFileTypes: true,
    }).sort((a, b) => a.name.localeCompare(b.name, "en"))) {
      const file = join(relative, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile())
        hash.update(file + "\0").update(
          createHash("sha256")
            .update(readFileSync(join(directory, file)))
            .digest(),
        );
      else throw new Error("Unexpected UI package entry");
    }
  }
  visit("");
  hash.update(
    readFileSync(
      new URL("../../deploy/cloud-foundry/ui-manifest.yml", import.meta.url),
    ),
  );
  return hash.digest("hex");
}

export async function deployComponents(
  mode,
  {
    cf = runCf,
    env = process.env,
    directory = ".local/ui",
    request = fetch,
  } = {},
) {
  function query(url) {
    return JSON.parse(cf("curl", url));
  }
  function list(url) {
    const page = query(url);
    if (!Array.isArray(page.resources) || page.pagination?.next)
      throw new Error("Unexpected CF collection: " + url);
    return page.resources;
  }

  const stage = deploymentStage(env.LZC_ENVIRONMENT ?? "lzc-dev");
  const space = env.LZC_CF_SPACE_ID;
  if (!uuid.test(space) || cf("space", "configurator", "--guid") !== space)
    throw new Error("Unexpected target space");
  const domain = stage.zone
    ? stage.route
    : stage.route.slice(stage.route.indexOf(".") + 1);
  const host = stage.zone ? [] : ["--hostname", stage.route.split(".")[0]];
  const bounds = {
    api: scalingBounds("api", env),
    ui: scalingBounds("ui", env),
  };
  function app(name) {
    const matches = list(`/v3/apps?names=${name}&space_guids=${space}`);
    if (
      matches.length > 1 ||
      matches.some(
        (x) => x.relationships.space.data.guid !== space || x.name !== name,
      )
    )
      throw new Error("Ambiguous CF app");
    return matches[0];
  }
  function routes(id) {
    return list(`/v3/apps/${id}/routes`).map((r) => r.url);
  }
  const backend = app(api);
  let frontend = app(ui);
  if (mode === "record") {
    const revision = cfRevision();
    cf("set-label", "app", api, "lzc-api-revision=" + revision);
    return;
  }
  if (!["prepare", "all", "ui", "stage-ui", "ready"].includes(mode))
    throw new Error("Unknown component selection");
  if (mode === "ui") {
    const backendRoutes = backend ? routes(backend.guid) : [];
    const revision = backend?.metadata?.labels?.["lzc-api-revision"];
    if (
      !/^[0-9a-f]{40}$/.test(revision ?? "") ||
      !frontend ||
      !routes(frontend.guid).includes(stage.route) ||
      backendRoutes.includes(stage.route) ||
      !apiPaths.every((path) => backendRoutes.includes(stage.route + path))
    )
      throw new Error("Deploy the full split release first");
    const target = cfRevision();
    try {
      execFileSync("git", ["merge-base", "--is-ancestor", revision, target]);
      execFileSync("git", [
        "diff",
        "--quiet",
        revision,
        target,
        "--",
        ":/",
        ":(top,exclude)landing-zone-configurator/app/apps/web/src/**",
        ":(top,exclude)landing-zone-configurator/infra/ci/release-notes.mjs",
      ]);
    } catch {
      throw new Error(
        "The running API and this release differ outside the allowed UI changes. Select a full deployment.",
      );
    }
  }
  function provision(component) {
    const name = `lzc-${component}-autoscaler`;
    const params = JSON.stringify(scalingPolicy(bounds[component]));
    const [instance] = list(
      `/v3/service_instances?names=${name}&space_guids=${space}`,
    );
    if (instance) {
      const plan = query(
        "/v3/service_plans/" + instance.relationships.service_plan.data.guid,
      );
      const offering = query(
        "/v3/service_offerings/" +
          plan.relationships.service_offering.data.guid,
      );
      if (
        plan.name !== "autoscaler-free-plan" ||
        offering.name !== "autoscaler"
      )
        throw new Error("Unexpected service for " + name);
      cf("update-service", name, "-c", params, "--wait");
    } else
      cf(
        "create-service",
        "autoscaler",
        "autoscaler-free-plan",
        name,
        "-c",
        params,
        "--wait",
      );
  }
  function replicas(appId) {
    const [web] = list(`/v3/apps/${appId}/processes`).filter(
      (p) => p.type === "web",
    );
    if (!Number.isInteger(web?.instances))
      throw new Error("Missing CF web process");
    return web.instances;
  }
  async function probe(path, predicate) {
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        const response = await request(stage.publicOrigin + path, {
          redirect: "error",
          signal: AbortSignal.timeout(5000),
        });
        if (await predicate(response)) return;
      } catch {
        /* CF route propagation is asynchronous. */
      }
      await delay(2000);
    }
    throw new Error("Public route check failed for " + path);
  }
  if (mode === "prepare") {
    if (backend?.metadata?.labels?.["lzc-api-revision"])
      cf("unset-label", "app", api, "lzc-api-revision");
    provision("api");
    provision("ui");
    if (backend) {
      if (backend.state === "STARTED")
        writeFileSync(join(env.LZC_PRIVATE, "api-live"), backend.guid);
      const current = replicas(backend.guid);
      const count = Math.max(bounds.api.min, Math.min(bounds.api.max, current));
      if (current !== count) cf("scale", api, "-i", String(count));
    }
    return;
  }
  if (mode === "ui") provision("ui");
  const digest = uiDigest(directory);
  if (mode === "stage-ui") {
    // Bootstrap still needs the old API to serve the root until its first UI is live.
    if (
      !backend ||
      !frontend ||
      !routes(frontend.guid).includes(stage.route) ||
      routes(backend.guid).includes(stage.route) ||
      frontend.state !== "STARTED"
    )
      return;
    if (frontend.metadata.annotations?.[marker] !== digest) {
      cf("create-package", ui, "-p", directory);
      const [pkg] = query(
        `/v3/packages?app_guids=${frontend.guid}&order_by=-created_at&per_page=1`,
      ).resources;
      if (
        !pkg ||
        pkg.state !== "READY" ||
        pkg.relationships.app.data.guid !== frontend.guid ||
        !uuid.test(pkg.guid)
      )
        throw new Error("Missing ready UI package");
      cf("stage-package", ui, "--package-guid", pkg.guid);
      const build = query(
        `/v3/builds?app_guids=${frontend.guid}&order_by=-created_at&per_page=1`,
      ).resources[0];
      if (
        build?.state !== "STAGED" ||
        build.package.guid !== pkg.guid ||
        !uuid.test(build.droplet.guid)
      )
        throw new Error("UI build does not match the staged package");
      writeFileSync(
        join(env.LZC_PRIVATE, "ui-stage.json"),
        JSON.stringify({
          app: frontend.guid,
          package: pkg.guid,
          build: build.guid,
          droplet: build.droplet.guid,
          digest,
        }),
      );
    }
    writeFileSync(join(env.LZC_PRIVATE, "ui-after-api"), digest);
    return;
  }
  if (
    mode === "ready" &&
    digest !== readFileSync(join(env.LZC_PRIVATE, "ui-after-api"), "utf8")
  )
    throw new Error("UI package changed after staging");
  const current = frontend ? replicas(frontend.guid) : 0;
  const count = Math.max(bounds.ui.min, Math.min(current, bounds.ui.max));
  if (
    mode !== "ready" &&
    (frontend?.metadata?.annotations?.[marker] !== digest ||
      frontend.state !== "STARTED")
  ) {
    cf(
      "push",
      ui,
      "-f",
      "deploy/cloud-foundry/ui-manifest.yml",
      "-p",
      directory,
      "--var",
      "LZC_APP_ROUTE=" + stage.route,
      "-i",
      String(count),
      "--strategy",
      "rolling",
    );
    frontend = app(ui);
  } else if (count !== current) cf("scale", ui, "-i", String(count));
  await waitForProductionReplicas({
    ...bounds.ui,
    readProcesses: () => query(`/v3/apps/${frontend.guid}/processes`),
    readStats: (id) => query(`/v3/processes/${id}/stats`),
  });
  await probe(
    "/ui-healthz",
    async (r) => r.ok && (await r.json()).service === ui,
  );
  if (backend && mode === "all") {
    for (const path of apiPaths)
      cf("map-route", api, domain, ...host, "--path", path);
    if (backend.state === "STARTED")
      await probe(
        "/healthz",
        async (r) => r.ok && (await r.json()).service === api,
      );
  }
  cf("map-route", ui, domain, ...host);
  if (!routes(frontend.guid).includes(stage.route))
    throw new Error("UI route mapping failed");
  if (backend && routes(backend.guid).includes(stage.route)) {
    if (mode === "ui")
      throw new Error("Full deployment required to migrate the root route");
    cf("unmap-route", api, domain, ...host);
  }
  await probe(
    "/applications",
    async (r) =>
      r.ok &&
      (await r.text()) ===
        readFileSync(join(directory, "public/index.html"), "utf8"),
  );
  if (mode === "ui") {
    await probe("/api/v1/session", async (r) => r.status === 401);
    await probe(
      "/healthz",
      async (r) => r.ok && (await r.json()).service === api,
    );
  }
  cf(
    "curl",
    "/v3/apps/" + frontend.guid,
    "-X",
    "PATCH",
    "-d",
    JSON.stringify({ metadata: { annotations: { [marker]: digest } } }),
  );
}
function cfRevision() {
  const sha = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Invalid release revision");
  return sha;
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  await deployComponents(process.argv[2]);
