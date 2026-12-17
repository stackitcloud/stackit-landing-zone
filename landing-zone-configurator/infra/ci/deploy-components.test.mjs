import assert from "node:assert/strict";
import { once } from "node:events";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { uiServer } from "../../deploy/cloud-foundry/ui-server.mjs";
import { scalingBounds, scalingPolicy } from "./autoscaling.mjs";
import { deployComponents } from "./deploy-components.mjs";
import { packageUi } from "./package-ui.mjs";
import { deploymentStage } from "./stages.mjs";

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "lzc-split-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("package serves the built UI on interchangeable replicas with no API files or secrets", async (t) => {
  const source = temp(t),
    output = join(source, "ui");
  cpSync(
    new URL("../../app/apps/web/dist/", import.meta.url),
    join(source, "public"),
    { recursive: true },
  );
  mkdirSync(join(source, "runtime/bin"), { recursive: true });
  writeFileSync(join(source, "runtime/bin/node"), "runtime");
  writeFileSync(join(source, "runtime/LICENSE"), "license");
  mkdirSync(join(source, "inspection"));
  writeFileSync(join(source, ".env"), "test marker");
  packageUi(source, output);
  for (const name of ["apps", "inspection", "node_modules", ".env"])
    assert.ok(!existsSync(join(output, name)));
  const routes = JSON.parse(readFileSync(join(output, "routes.json")));
  const html = readFileSync(join(output, "public/index.html"), "utf8");
  const asset = html.match(/src="(\/assets\/[^"]+)"/)[1];
  for (let i = 0; i < 2; i++) {
    const server = uiServer(join(output, "public"), routes);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const get = (path) =>
      fetch("http://127.0.0.1:" + server.address().port + path);
    for (const path of [
      "/",
      "/applications?order=1",
      "/deployments/retire",
      "/configurations/overview",
      "/configurations/retire",
      routes.find((p) => p.startsWith("/templates/")),
    ]) {
      const r = await get(path);
      assert.equal(await r.text(), html);
      assert.equal(r.headers.get("cache-control"), "no-store");
    }
    const js = await get(asset);
    assert.equal(js.status, 200);
    assert.match(js.headers.get("content-type"), /javascript/);
    await js.body.cancel();
    for (const path of [
      "/assets/missing.js",
      "/runtime/bin/node",
      "/.env",
      "/api/v1/session",
      "/auth/stackit/callback",
      "/templates/unknown",
      "/configurations/unknown",
    ])
      assert.equal((await get(path)).status, 404);
    assert.equal((await (await get("/ui-healthz")).json()).status, "ok");
  }
});

test("scaling bounds are independent, configurable and enforce production HA", () => {
  assert.deepEqual(scalingBounds("api", {}), { min: 1, max: 4 });
  assert.deepEqual(scalingBounds("ui", { LZC_ENVIRONMENT: "lzc-prod" }), {
    min: 2,
    max: 6,
  });
  const env = {
    LZC_ENVIRONMENT: "lzc-prod",
    LZC_UI_MAX_INSTANCES: "9",
    LZC_API_MIN_INSTANCES: "4",
  };
  assert.deepEqual(scalingBounds("api", env), { min: 4, max: 6 });
  assert.equal(
    scalingPolicy(scalingBounds("ui", env)).default_policy.instance_max_count,
    9,
  );
  for (const value of ["0", "-1", "1.5", "bad", "8"])
    assert.throws(() => scalingBounds("ui", { LZC_UI_MIN_INSTANCES: value }));
  assert.throws(() =>
    scalingBounds("ui", { ...env, LZC_UI_MIN_INSTANCES: "1" }),
  );
});

function platform(t, stageName) {
  const directory = temp(t),
    stage = deploymentStage(stageName);
  mkdirSync(join(directory, "public"));
  writeFileSync(join(directory, "public/index.html"), "test UI");
  const space = "00000000-0000-4000-8000-000000000001";
  const api = "landing-zone-configurator",
    ui = api + "-ui",
    apps = new Map(),
    services = new Set(),
    calls = [];
  function application(name) {
    const instance = {
      name,
      guid: name,
      relationships: { space: { data: { guid: space } } },
      state: "STARTED",
      metadata: { labels: {}, annotations: {} },
      count: 3,
      routes: new Set(),
    };
    apps.set(name, instance);
    return instance;
  }
  const backend = application(api);
  backend.routes.add(stage.route);
  function cf(...args) {
    calls.push(args);
    const [cmd, path] = args;
    if (cmd === "space") return space;
    if (cmd === "set-label") {
      backend.metadata.labels["lzc-api-revision"] = args[3].split("=")[1];
      return;
    }
    if (cmd === "unset-label") {
      delete backend.metadata.labels["lzc-api-revision"];
      return;
    }
    if (cmd === "create-service") {
      services.add(args[3]);
      return;
    }
    if (cmd === "update-service") return;
    if (cmd === "push") {
      const app = apps.get(ui) ?? application(ui);
      app.count = Number(args[args.indexOf("-i") + 1]);
      app.routes.add(stage.route + "/ui-healthz");
      return;
    }
    if (cmd === "map-route" || cmd === "unmap-route") {
      const route = stage.route + (args.includes("--path") ? args.at(-1) : "");
      if (cmd === "map-route") apps.get(path).routes.add(route);
      else apps.get(path).routes.delete(route);
      return;
    }
    assert.equal(cmd, "curl");
    const page = (resources) =>
      JSON.stringify({ resources, pagination: { next: null } });
    if (path.startsWith("/v3/apps?"))
      return page(
        [...apps.values()].filter(
          (x) =>
            x.name === new URLSearchParams(path.split("?")[1]).get("names"),
        ),
      );
    if (path.startsWith("/v3/service_instances?"))
      return page(
        [...services]
          .filter((x) => path.includes("=" + x + "&"))
          .map(() => ({
            relationships: { service_plan: { data: { guid: "plan" } } },
          })),
      );
    if (path === "/v3/service_plans/plan")
      return JSON.stringify({
        name: "autoscaler-free-plan",
        relationships: { service_offering: { data: { guid: "offering" } } },
      });
    if (path === "/v3/service_offerings/offering")
      return JSON.stringify({ name: "autoscaler" });
    const name = path.split("/")[3];
    if (path.endsWith("/processes"))
      return page([
        { guid: space, type: "web", instances: apps.get(name).count },
      ]);
    if (path.endsWith("/stats"))
      return page(
        Array.from({ length: apps.get(ui).count }, () => ({
          state: "RUNNING",
        })),
      );
    if (path.endsWith("/routes"))
      return page([...apps.get(name).routes].map((url) => ({ url })));
    if (args.includes("PATCH")) {
      apps.get(name).metadata.annotations = JSON.parse(
        args.at(-1),
      ).metadata.annotations;
      return;
    }
    throw Error("Unexpected CF query: " + path);
  }
  function request(url) {
    const path = new URL(url).pathname;
    if (path === "/api/v1/session") return new Response(null, { status: 401 });
    if (path === "/applications") return new Response("test UI");
    return Response.json({
      status: "ok",
      service: path === "/ui-healthz" ? ui : api,
    });
  }
  const options = {
    directory,
    cf,
    request,
    env: {
      LZC_PRIVATE: directory,
      LZC_ENVIRONMENT: stageName,
      LZC_CF_SPACE_ID: space,
    },
  };
  return {
    run: (mode) => deployComponents(mode, options),
    calls,
    apps,
    api,
    ui,
    stage,
    services,
    options,
  };
}

for (const name of ["lzc-dev", "lzc-prod"])
  test(
    "migrate existing root, preserve replicas and reuse unchanged UI: " + name,
    async (t) => {
      const f = platform(t, name);
      await assert.rejects(f.run("ui"), /full split release/);
      await f.run("prepare");
      assert.deepEqual(
        [...f.services],
        ["lzc-api-autoscaler", "lzc-ui-autoscaler"],
      );
      await f.run("all");
      assert.deepEqual(
        [...f.apps.get(f.api).routes].sort(),
        ["/api", "/auth", "/healthz"].map((p) => f.stage.route + p),
      );
      assert.ok(f.apps.get(f.ui).routes.has(f.stage.route));
      assert.equal(f.apps.get(f.ui).count, name === "lzc-dev" ? 1 : 2);
      assert.equal(f.apps.get(f.api).count, 3);
      assert.equal(
        f.calls.find((a) => a[0] === "map-route").includes("--hostname"),
        name === "lzc-dev",
      );
      const removed = f.calls.findIndex((a) => a[0] === "unmap-route");
      assert.ok(removed > f.calls.findIndex((a) => a[0] === "push"));
      await f.run("all");
      assert.equal(f.calls.filter((a) => a[0] === "push").length, 1);
      await f.run("record");
      f.calls.length = 0;
      writeFileSync(join(f.options.directory, "public/new.css"), "test");
      await f.run("ui");
      assert.ok(f.calls.some((a) => a[0] === "push" && a[1] === f.ui));
      assert.ok(
        !f.calls.some(
          (a) =>
            ["push", "map-route", "unmap-route", "scale"].includes(a[0]) &&
            a[1] === f.api,
        ),
      );
      assert.ok(!f.calls.some((a) => a.includes("lzc-api-autoscaler")));
      f.apps.get(f.api).metadata.labels["lzc-api-revision"] = "malformed";
      await assert.rejects(f.run("ui"), /full split release/);
    },
  );

test("failed UI staging keeps old root and authentication reachable", async (t) => {
  const f = platform(t, "lzc-dev");
  const prior = f.options.cf;
  f.options.cf = (...args) => {
    if (args[0] === "push") throw Error("synthetic staging failure");
    return prior(...args);
  };
  await assert.rejects(f.run("all"), /synthetic staging/);
  assert.ok(f.apps.get(f.api).routes.has(f.stage.route));
  assert.ok(!f.calls.some((a) => a[0] === "unmap-route"));
});

test("wrong CF space or existing broker offering stops before changing it", async (t) => {
  const f = platform(t, "lzc-dev");
  f.options.env.LZC_CF_SPACE_ID = "invalid";
  await assert.rejects(f.run("prepare"), /target space/);
  assert.equal(f.calls.length, 0);
  f.options.env.LZC_CF_SPACE_ID = "00000000-0000-4000-8000-000000000001";
  f.services.add("lzc-api-autoscaler");
  const existing = f.options.cf;
  f.options.cf = (...args) =>
    args[1] === "/v3/service_offerings/offering"
      ? '{"name":"different"}'
      : existing(...args);
  await assert.rejects(f.run("prepare"), /Unexpected service/);
  assert.ok(
    !f.calls.some((a) =>
      ["create-service", "update-service", "push"].includes(a[0]),
    ),
  );
});

test("full releases stage a changed UI without activating it and reuse the exact package after the API", async (t) => {
  const f = platform(t, "lzc-dev");
  await f.run("stage-ui");
  assert.equal(
    existsSync(join(f.options.env.LZC_PRIVATE, "ui-after-api")),
    false,
  );
  await f.run("all");
  f.calls.length = 0;
  // Simulate the build directory (release receipts are outside the UI package).
  f.options.env.LZC_PRIVATE = temp(t);
  await f.run("stage-ui");
  assert.ok(existsSync(join(f.options.env.LZC_PRIVATE, "ui-after-api")));
  assert.ok(!f.calls.some((args) => args[0] === "stage-package"));
  const pkg = "11111111-2222-4333-8444-555555555555";
  writeFileSync(join(f.options.directory, "public/new.css"), "test");
  const original = f.options.cf;
  const calls = [];
  f.options.cf = (...args) => {
    calls.push(args);
    if (["create-package", "stage-package"].includes(args[0])) return;
    if (args[1]?.startsWith("/v3/packages?"))
      return JSON.stringify({
        resources: [
          {
            guid: pkg,
            state: "READY",
            relationships: { app: { data: { guid: f.ui } } },
          },
        ],
      });
    if (args[1]?.startsWith("/v3/builds?"))
      return JSON.stringify({
        resources: [
          {
            guid: pkg,
            state: "STAGED",
            package: { guid: pkg },
            droplet: { guid: pkg },
          },
        ],
      });
    return original(...args);
  };
  await f.run("stage-ui");
  assert.ok(
    calls.some((args) => args[0] === "stage-package" && args.at(-1) === pkg),
  );
  assert.ok(
    !calls.some((args) =>
      ["push", "map-route", "set-droplet", "start", "stop"].includes(args[0]),
    ),
  );
  const receipt = JSON.parse(
    readFileSync(join(f.options.env.LZC_PRIVATE, "ui-stage.json")),
  );
  assert.equal(receipt.droplet, pkg);
  assert.equal(receipt.app, f.ui);
  calls.length = 0;
  await f.run("ready");
  assert.ok(
    !calls.some((args) =>
      ["push", "stage-package", "create-package"].includes(args[0]),
    ),
  );
});
