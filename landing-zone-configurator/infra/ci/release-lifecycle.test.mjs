import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, cpSync, readdirSync, statSync, chmodSync, linkSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { copyTree, packageMigration } from "./package-migration.mjs";

const root = resolve(import.meta.dirname, "../..");
const parallel = join(import.meta.dirname, "run-parallel.mjs");
const env = { ...process.env, PATH: `${resolve(process.execPath, "..")}:/usr/bin:/bin` };

for (const [file, name] of [
  ["configurator-release.yml", "Remove private deployment inputs"],
  ["configurator-production.yml", "Remove private inputs and privileged migration application"],
]) {
  function cleanup(directory) {
    const workflow = readFileSync(join(root, "../.github/workflows", file), "utf8");
    const block = workflow.slice(workflow.indexOf(`      - name: ${name}\n`));
    const command = block.match(/        run: \|\n((?:          .*\n)+)/)?.[1];
    assert.ok(command);
    return spawnSync("bash", ["-e", "-o", "pipefail", "-c", command.replace(/^          /gm, "")], {
      env: { ...env, RUNNER_TEMP: directory, PATH: `${join(directory, "bin")}:${env.PATH}` }, encoding: "utf8",
    });
  }
  test(`${file} removes readonly private mirrors without changing shared files or following links`, () => {
    const dir = mkdtempSync(join(tmpdir(), "lzc-cleanup-"));
    const donor = join(dir, "donor"), privateRoot = join(dir, "lzc-release"), mirror = join(privateRoot, "native-maintenance-donor/providers");
    mkdirSync(donor); mkdirSync(mirror, { recursive: true });
    const file = join(donor, "qualified-provider"); writeFileSync(file, "qualified native executable", { mode: 0o444 });
    linkSync(file, join(mirror, "provider")); symlinkSync(donor, join(privateRoot, "external-directory"));
    chmodSync(donor, 0o555); chmodSync(mirror, 0o555); chmodSync(join(mirror, ".."), 0o555); chmodSync(privateRoot, 0o500);
    try {
      const result = cleanup(dir); assert.equal(result.status, 0, result.stderr);
      assert.equal(existsSync(privateRoot), false);
      assert.equal(readFileSync(file, "utf8"), "qualified native executable");
      assert.equal(statSync(file).mode & 0o777, 0o444); assert.equal(statSync(donor).mode & 0o777, 0o555);
      symlinkSync(donor, privateRoot); assert.equal(cleanup(dir).status, 0);
      assert.equal(existsSync(privateRoot), false); assert.equal(statSync(donor).mode & 0o777, 0o555);
    } finally { chmodSync(donor, 0o700); rmSync(dir, { recursive: true, force: true }); }
  });
  if (file === "configurator-production.yml") test("private files are removed even when privileged migration cleanup fails, retaining its failure", () => {
    const dir = mkdtempSync(join(tmpdir(), "lzc-cleanup-failure-"));
    mkdirSync(join(dir, "lzc-release/cf-migration"), { recursive: true }); mkdirSync(join(dir, "bin"));
    writeFileSync(join(dir, "lzc-release/private-input.json"), "synthetic private input");
    writeFileSync(join(dir, "bin/cf"), "#!/bin/sh\nexit 23\n", { mode: 0o755 });
    try { assert.equal(cleanup(dir).status, 23); assert.equal(existsSync(join(dir, "lzc-release")), false); }
    finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

test("Dev retains the complete API donor before removing provider executables", () => {
  const workflow = readFileSync(join(root, "../.github/workflows/configurator-release.yml"), "utf8");
  const retain = workflow.indexOf("node infra/ci/retain-runtime.mjs");
  const compactApi = workflow.indexOf("pack .local/release/inspection");
  const compactRunner = workflow.indexOf("pack .local/runner");
  assert.ok(retain >= 0 && compactApi > retain, "API provider bytes must remain available until retained delta archives have been built");
  assert.ok(compactApi < workflow.indexOf("bash infra/ci/stage-release-application.sh"));
  assert.ok(workflow.indexOf("dev-runner.sha256") < compactRunner && compactRunner < retain, "The full runner is fingerprinted before its independent transport is compacted");
});

test("Prod compacts only verified native bytes after retention admission and before staging", () => {
  const workflow = readFileSync(join(root, "../.github/workflows/configurator-production.yml"), "utf8");
  const retain = workflow.indexOf("node infra/ci/retain-runtime.mjs");
  const admission = workflow.indexOf("run: node infra/ci/retained-security-admission.mjs");
  const compact = workflow.indexOf("- name: Prepare independent component packages and autoscaling");
  const stage = workflow.indexOf("- name: Stage runner, migration and application");
  assert.ok(retain >= 0 && admission > retain && compact > admission && stage > compact);
  const block = workflow.slice(compact, stage);
  assert.match(block, /transport=infra\/ci\/portable-provider-transport\.mjs/);
  assert.match(block, /if \[ "\$COMPONENTS" != ui \]; then/);
  assert.match(block, /node "\$transport" pack \.local\/runner/);
  assert.match(block, /node "\$transport" pack \.local\/release\/inspection/);
  assert.doesNotMatch(block, /\|\| true|continue-on-error/);
});

test("parallel lanes overlap and any failed lane prevents continuation", () => {
  const dir = mkdtempSync(join(tmpdir(), "lzc-parallel-"));
  try {
    const a = `touch '${dir}/a'; for i in {1..100}; do [ ! -f '${dir}/b' ] || exit 0; sleep .02; done; exit 1`;
    const b = `touch '${dir}/b'; for i in {1..100}; do [ ! -f '${dir}/a' ] || exit 0; sleep .02; done; exit 1`;
    assert.equal(spawnSync(process.execPath, [parallel, "a", a, "b", b], { env }).status, 0);
    const failure = spawnSync(process.execPath, [parallel, "failed", "sleep .05; exit 7", "slow", `trap "touch '${dir}/cleanup'" EXIT; sleep 10; touch '${dir}/unsafe'`], { env, timeout: 8000 });
    assert.equal(failure.status, 1);
    assert.equal(existsSync(join(dir, "unsafe")), false);
    assert.equal(existsSync(join(dir, "cleanup")), true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("migration bundle preserves SQL and executable imports but excludes inspection, web and unrelated API dependencies", () => {
  const dir = mkdtempSync(join(tmpdir(), "lzc-migration-"));
  const source = join(dir, "release"), destination = join(dir, "migration");
  try {
    mkdirSync(source);
    writeFileSync(join(source, "package.json"), '{"type":"module"}');
    for (const file of ["migrate.js", "storage/database.js", "storage/migrations.js", "storage/native-maintenance.js", "connectivity.js"]) {
      const target = join(source, "apps/api/dist", file);
      mkdirSync(resolve(target, ".."), { recursive: true });
      cpSync(join(root, "app/apps/api/dist", file), target);
    }
    cpSync(join(root, "app/apps/api/db"), join(source, "apps/api/db"), { recursive: true });
    mkdirSync(join(source, "runtime/bin"), { recursive: true });
    cpSync(process.execPath, join(source, "runtime/bin/node"));
    writeFileSync(join(source, "runtime/LICENSE"), "fixture Node license");
    // Install exactly the existing pg closure into the fixture, with no resolution/network.
    const modules = join(root, "app/node_modules");
    const todo = ["pg"], copied = new Set();
    while (todo.length) {
      const name = todo.pop();
      if (copied.has(name)) continue;
      copied.add(name);
      const module = join(modules, name);
      const meta = JSON.parse(readFileSync(join(module, "package.json")));
      copyTree(module, join(source, "node_modules", name));
      todo.push(...Object.keys(meta.dependencies ?? {}));
      for (const dep of Object.keys(meta.optionalDependencies ?? {})) if (existsSync(join(modules, dep))) todo.push(dep);
    }
    mkdirSync(join(source, "inspection"));
    writeFileSync(join(source, "inspection/private-sentinel"), "must not copy");
    const copiedNames = packageMigration(source, destination);
    assert.ok(copiedNames.includes("pg"));
    assert.equal(copiedNames.includes("@aws-sdk/client-s3"), false);
    assert.equal(existsSync(join(destination, "inspection")), false);
    assert.equal(existsSync(join(destination, "public")), false);
    for (const file of readdirSync(join(source, "apps/api/db")))
      assert.deepEqual(readFileSync(join(destination, "apps/api/db", file)), readFileSync(join(source, "apps/api/db", file)));
    const smoke = spawnSync(join(destination, "runtime/bin/node"), ["--input-type=module", "-e", "await import('./apps/api/dist/storage/migrations.js'); await import('./apps/api/dist/storage/database.js');"], { cwd: destination, encoding: "utf8" });
    assert.equal(smoke.status, 0, smoke.stderr);
    assert.ok(statSync(join(destination, "runtime/bin/node")).mode & 0o100);
    assert.throws(() => packageMigration(source, destination), /already exists/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("activation rejects a mismatched droplet before manifest mutation or restart", () => {
  const dir = mkdtempSync(join(tmpdir(), "lzc-activation-"));
  try {
    const id = "11111111-2222-4333-8444-555555555555";
    writeFileSync(join(dir, "app-vars.json"), "{}");
    writeFileSync(join(dir, "app-stage.json"), JSON.stringify({ app: id, package: id, build: id, droplet: id }));
    writeFileSync(join(dir, "cf"), `#!/bin/bash\nif [ "$1" != curl ]; then touch '${dir}/unsafe'; exit 0; fi\nprintf '%s' '{"name":"wrong-app"}'\n`, { mode: 0o700 });
    const result = spawnSync(process.execPath, [join(import.meta.dirname, "activate-release.mjs")], { env: { ...env, PATH: `${dir}:${env.PATH}`, LZC_PRIVATE: dir }, encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.equal(existsSync(join(dir, "unsafe")), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("workflow activation is downstream of all staging lanes, while browser success gates artifact creation", () => {
  const workflow = readFileSync(join(root, "../.github/workflows/configurator-release.yml"), "utf8");
  const app = readFileSync(join(import.meta.dirname, "stage-release-application.sh"), "utf8");
  assert.match(app, /cf apply-manifest .*--redact-env/);
  assert.match(app, /python3 infra\/ci\/upload-cf-package\.py landing-zone-configurator/);
  assert.doesNotMatch(app, /^cf push/m);
  assert.match(app, /cf stage-package .*--package-guid/);
  assert.doesNotMatch(app, /^cf (?:start|restart|set-droplet)/m);
  assert.ok(workflow.indexOf("stage-release-migration.sh") < workflow.indexOf("run: node infra/ci/activate-release.mjs"));
  assert.ok(workflow.indexOf("run-parallel.mjs browser") < workflow.indexOf("release-artifact.mjs create"));
  assert.match(readFileSync(join(import.meta.dirname, "prepare-release.mjs"), "utf8"), /app-stage-vars.json.*LZC_EXECUTION_ENABLED:"false".*LZC_APPLICATION_EXECUTION_ENABLED:"false".*LZC_RUNNER_POOL_SIZE:"0"/);
  assert.match(readFileSync(join(import.meta.dirname, "stage-release-runner.sh"), "utf8"), /CF_HOME="\$LZC_PRIVATE\/cf-runner"/);
  assert.match(readFileSync(join(import.meta.dirname, "stage-release-migration.sh"), "utf8"), /CF_HOME="\$LZC_PRIVATE\/cf-migration"/);
});

for (const scenario of ["running", "wrong-package", "upload-failure"]) {
  test(`application staging avoids activation commands and validates evidence: ${scenario}`, () => {
    const dir = mkdtempSync(join(tmpdir(), "lzc-stage-app-"));
    try {
      writeFileSync(join(dir, "cf"), `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(join(dir, "calls"))}, JSON.stringify(args)+'\\n');
const scenario = ${JSON.stringify(scenario)};
if (args[0] === 'push' || ['stop', 'start', 'restart', 'set-droplet'].includes(args[0])) process.exit(90);
if (args[0] === 'create-package' && scenario === 'upload-failure') process.exit(7);
if (args[0] === 'app') console.log('app-id');
if (args[0] === 'curl' && args[1].startsWith('/v3/packages?')) console.log(JSON.stringify({resources:[{guid:'new-package', state:'READY'}]}));
if (args[0] === 'curl' && args[1].startsWith('/v3/builds?')) console.log(JSON.stringify({resources:[{guid:'new-build', state:'STAGED', package:{guid:scenario === 'wrong-package' ? 'other-package' : 'new-package'}, droplet:{guid:'new-droplet'}}]}));
`, { mode: 0o700 });
      writeFileSync(join(dir, "python3"), `#!/usr/bin/env node
const fs = require('node:fs');
fs.appendFileSync(${JSON.stringify(join(dir, "calls"))}, JSON.stringify(['verified-upload', ...process.argv.slice(2)])+'\\n');
if (${JSON.stringify(scenario)} === 'upload-failure') process.exit(7);
console.log('new-package');
`, { mode: 0o700 });
      const result = spawnSync("bash", [join(import.meta.dirname, "stage-release-application.sh")], {
        env: { ...env, PATH: `${dir}:${env.PATH}`, LZC_PRIVATE: dir }, encoding: "utf8",
      });
      const success = scenario === "running";
      assert.equal(result.status === 0, success, result.stderr);
      const calls = readFileSync(join(dir, "calls"), "utf8").trim().split("\n").map(JSON.parse);
      assert.ok(calls[0].includes("--redact-env"));
      assert.ok(calls[0].includes(join(dir, "app-stage-vars.json")));
      assert.deepEqual(calls[2], ["verified-upload", "infra/ci/upload-cf-package.py", "landing-zone-configurator", ".local/release"]);
      assert.equal(calls.some(call => ["push", "start", "stop", "restart", "set-droplet"].includes(call[0])), false);
      if (success) {
        assert.deepEqual(calls[3], ["stage-package", "landing-zone-configurator", "--package-guid", "new-package"]);
        assert.deepEqual(JSON.parse(readFileSync(join(dir, "app-stage.json"))), { app: "app-id", package: "new-package", build: "new-build", droplet: "new-droplet" });
      } else {
        assert.equal(existsSync(join(dir, "app-stage.json")) && statSync(join(dir, "app-stage.json")).size > 0, false);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

test("successful activation applies final variables then assigns only the verified droplet before start", () => {
  const dir = mkdtempSync(join(tmpdir(), "lzc-activation-success-"));
  try {
    const id = "11111111-2222-4333-8444-555555555555";
    writeFileSync(join(dir, "app-vars.json"), "{}");
    writeFileSync(join(dir, "app-stage.json"), JSON.stringify({ app: id, package: id, build: id, droplet: id }));
    const replies = {
      [`/v3/apps/${id}`]: { name: "landing-zone-configurator", relationships: { space: { data: { guid: id } } } },
      [`/v3/builds/${id}`]: { state: "STAGED", package: { guid: id }, droplet: { guid: id } },
      [`/v3/droplets/${id}`]: { state: "STAGED", relationships: { app: { data: { guid: id } } } },
    };
    writeFileSync(join(dir, "cf"), `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(join(dir, "calls"))}, JSON.stringify(args)+'\\n');
if (args[0] === 'curl') console.log(JSON.stringify(${JSON.stringify(replies)}[args[1]]));
`, { mode: 0o700 });
    const result = spawnSync(process.execPath, [join(import.meta.dirname, "activate-release.mjs")], { env: { ...env, PATH: `${dir}:${env.PATH}`, LZC_PRIVATE: dir, LZC_CF_SPACE_ID: id }, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const calls = readFileSync(join(dir, "calls"), "utf8").trim().split("\n").map(JSON.parse);
    assert.deepEqual(calls.map(x => x[0]), ["curl", "curl", "curl", "apply-manifest", "stop", "set-droplet", "start"]);
    assert.deepEqual(calls[5], ["set-droplet", "landing-zone-configurator", id]);
    assert.ok(calls[3].includes(join(dir, "app-vars.json")));
    assert.ok(calls[3].includes("--redact-env"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

 test("older exact-source promotions retain the sequential lifecycle without requiring new scripts", () => {
  const workflow = readFileSync(join(root, "../.github/workflows/configurator-release.yml"), "utf8");
  assert.match(workflow, /id: lifecycle/);
  assert.match(workflow, /parallel=false/);
  const blocks = workflow.split("      - name: Legacy source — ").slice(1);
  assert.ok(blocks.length >= 8);
  for (const block of blocks) assert.match(block.split("\n      - name:")[0], /if: steps.lifecycle.outputs.parallel != 'true'/);
  assert.match(workflow, /steps.legacy_push.outcome == 'success'/);
  assert.match(workflow, /if: steps.lifecycle.outputs.parallel == 'true' && !inputs.ui_only\n        id: stage_runner/);
 });

test("activation qualifies signed runner metadata without archives or CF credentials", async () => {
  const { stageCatalogue, bindCatalogue } = await import("./inspection-catalogue.mjs");
  const dir = mkdtempSync(join(tmpdir(), "lzc-catalogue-"));
  const app = join(dir, "release");
  try {
    mkdirSync(app);
    symlinkSync(join(root, "app/apps"), join(app, "apps"));
    const id = "11111111-1111-4111-a111-111111111111";
    const describe = packageId => ({
      packageId, engineVersion: "1.12.6", acceleratorCommit: "a".repeat(40),
      applicationMaintenanceEnabled: true, firewallAccessEnabled: false,
      firewallPlansEnabled: false, retirementEnabled: true, retirementRevision: null,
      retirementApplications: [], accelerators: ["a".repeat(40)],
    });
    writeFileSync(join(app, "inspection-build.json"), JSON.stringify({
      platform: describe(id), application: describe("22222222-2222-4222-a222-222222222222"),
    }));
    writeFileSync(join(dir, "app-vars.json"), JSON.stringify({
      LZC_EXECUTION_ENABLED: "true", LZC_RUNNER_SPACE_ID: id,
      LZC_RUNNER_TEMPLATE_ID: id, LZC_RUNNER_DROPLET_ID: id,
    }));
    writeFileSync(join(dir, "inspection-templates.json"), "{}");
    await stageCatalogue(app, dir, {});
    assert.equal(statSync(join(dir, "inspection-signing.pem")).mode & 0o777, 0o600);
    assert.ok(!readFileSync(join(app, "inspection-index.json"), "utf8").includes("PRIVATE KEY"));
    await bindCatalogue(app, dir);
    assert.ok(!existsSync(join(dir, "inspection-signing.pem")));
    assert.ok(JSON.parse(readFileSync(join(dir, "app-vars.json"))).LZC_INSPECTION_RECEIPT);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
