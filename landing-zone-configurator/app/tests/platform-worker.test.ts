import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, openAsBlob } from "node:fs";
import {
  chmod,
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import {
  applicationExecutionCurrentRevision,
  applicationExecutionProfiles,
  platformFirewallImage,
  platformProviderLock,
  platformRunnerSourceSchema,
  platformUpgradeAcceleratorCommit,
} from "@lzc/contracts";
import {
  applicationSourcePayloadSha256,
  prepareNativeProviderLock,
} from "@lzc/contracts/recovery";
import {
  createEditorConfiguration,
  editCommonInput,
  initialPlanIssues,
  type JsonValue,
  recordValues,
  serializeTfvars,
} from "@lzc/domain";
import { afterEach, expect, it, vi } from "vitest";
import {
  acceleratorCommit,
  applicationAcceleratorCommit,
  applicationProviderLockHash,
  brokerOrigin,
  localBrokerOrigin,
  productionBrokerOrigin,
  providerLockHash,
  runWorker,
  type WorkerOptions,
} from "../apps/worker/src/runner.js";

const runner = fileURLToPath(new URL("../../deploy/runner/", import.meta.url));
const ticket = "t".repeat(43);
const secret = "private-provider-value";
const firewallAdministration = {
  username: "fw",
  password: 'fw-firewall-"quoted\\password',
};
const plan = Buffer.from("reviewed-saved-plan");
const s3Backend = {
  kind: "s3",
  descriptor: {
    bucket: "management-tfstate",
    endpoint: "https://object.storage.eu01.onstackit.cloud",
    region: "eu01",
    key: "landing-zone/terraform.tfstate",
    useLockfile: true,
  },
  credentials: {
    accessKeyId: "test-access-key",
    secretAccessKey: "private-aws-secret",
  },
};
const recovery = JSON.stringify({
  version: 4,
  lineage: "11111111-1111-4111-8111-111111111111",
  serial: 2,
  outputs: {},
  resources: [
    {
      mode: "managed",
      type: "test",
      name: "fixture",
      instances: [{ attributes: { secret } }],
    },
  ],
});
const digest = (bytes: Buffer | string) =>
  createHash("sha256").update(bytes).digest("hex");
const directories: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});

async function fixture(
  mode: string | undefined = "platform-plan",
  behavior = "success",
  expectedOrigin = brokerOrigin,
) {
  const root = await mkdtemp(join(tmpdir(), "lzc-worker-test-"));
  directories.push(root);
  await mkdir(join(root, "tools"));
  await mkdir(join(root, "accelerator"));
  await mkdir(join(root, "application-src/application"), { recursive: true });
  await mkdir(join(root, "application-src/modules/landing-zone"), {
    recursive: true,
  });
  await writeFile(
    join(root, "application-src/modules/landing-zone/main.tf"),
    "",
  );
  await writeFile(join(root, "accelerator/root-marker"), "platform");
  await writeFile(
    join(root, "application-src/application/root-marker"),
    "application",
  );
  await copyFile(
    join(runner, "application.lock.hcl"),
    join(root, "application-src/application/.terraform.lock.hcl"),
  );
  await copyFile(
    fileURLToPath(
      new URL("../../../src/application/backend.tf", import.meta.url),
    ),
    join(root, "application-src/application/backend.tf"),
  );
  await copyFile(
    join(runner, "accelerator.lock.hcl"),
    join(root, "accelerator/.terraform.lock.hcl"),
  );
  await copyFile(
    fileURLToPath(new URL("../../../src/backend.tf", import.meta.url)),
    join(root, "accelerator/backend.tf"),
  );
  await copyFile(join(runner, "run-plan.sh"), join(root, "run-plan.sh"));
  await writeFile(join(root, "runner.tfrc"), "disable_checkpoint = true\n");
  const callsPath = join(root, "calls.jsonl");
  await writeFile(
    join(root, "tools/tofu"),
    `#!/bin/sh
  exec ${JSON.stringify(process.execPath)} - "$@" <<'LZC_FAKE_TOFU'
const fs = require("node:fs");
const crypto = require("node:crypto");
const args = process.argv.slice(2);
const phase = args[0];
if (phase === "state") { console.error("No state file was found!"); process.exit(1); }
if (phase === "version") {
  console.log(JSON.stringify({terraform_version: ${JSON.stringify(behavior === "wrong-engine" ? "1.11.6" : "1.12.6")}}));
  process.exit(0);
}
const env = process.env;
const http = Boolean(env.TF_HTTP_ADDRESS);
const s3 = env.LZC_BACKEND_KIND === "s3";
const backend = s3 ? JSON.parse(fs.readFileSync("backend.tf.json", "utf8")) : null;
fs.appendFileSync(${JSON.stringify(callsPath)}, JSON.stringify({args, work: process.cwd(), http, s3, backend,
  skeOverride: fs.existsSync("modules/platform-kubernetes/lzc_federation_override.tf.json") ? JSON.parse(fs.readFileSync("modules/platform-kubernetes/lzc_federation_override.tf.json","utf8")) : null,
  federationModuleOverrides: fs.existsSync("lzc_federation_override.tf.json") ? JSON.parse(fs.readFileSync("lzc_federation_override.tf.json","utf8")).module : null,
  tfvarsSha256: fs.existsSync("landing-zone.tfvars") ? crypto.createHash("sha256").update(fs.readFileSync("landing-zone.tfvars")).digest("hex") : null,
  keyMode: fs.statSync(env.STACKIT_SERVICE_ACCOUNT_KEY_PATH || env.STACKIT_FEDERATED_TOKEN_FILE).mode & 0o777,
  federated: env.STACKIT_USE_OIDC === "true" && env.STACKIT_SERVICE_ACCOUNT_EMAIL === "test@sa.stackit.cloud" && !env.STACKIT_SERVICE_ACCOUNT_KEY_PATH && !fs.existsSync("credential.json") && fs.readFileSync(env.STACKIT_FEDERATED_TOKEN_FILE,"utf8")==="header.payload.signature",
  keyInWork: env.STACKIT_SERVICE_ACCOUNT_KEY_PATH === require("node:path").join(process.cwd(), "credential.json"),
  rootMarker: fs.readFileSync("root-marker", "utf8"),
  firewallImageBytes: fs.existsSync("firewall-image.qcow2") ? fs.statSync("firewall-image.qcow2").size : 0,
  firewallAdminVariables: Object.keys(env).filter(name => name.startsWith("TF_VAR_firewall_admin_")),
  firewallUsernameMatches: env.TF_VAR_firewall_admin_username === ${JSON.stringify(firewallAdministration.username)},
  firewallPasswordMatches: env.TF_VAR_firewall_admin_password === ${JSON.stringify(firewallAdministration.password)},
  modulePresent: fs.existsSync("../modules/landing-zone/main.tf"),
  cliConfig: fs.readFileSync(env.TF_CLI_CONFIG_FILE, "utf8"),
  cliConfigMode: fs.statSync(env.TF_CLI_CONFIG_FILE).mode & 0o777,
  temp: env.TMPDIR,
  tempMode: fs.statSync(env.TMPDIR).mode & 0o777,
  aws: Boolean(env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY),
  httpVariables: Object.keys(env).filter(name => name.startsWith("TF_HTTP_")),
  backendMode: s3 ? fs.statSync("backend.tf.json").mode & 0o777 : null,
  sourceBackendPresent: fs.existsSync("backend.tf")}) + "\\n");
if (${JSON.stringify(behavior)}.startsWith("firewall-output")) {
  for (const value of [env.TF_VAR_firewall_admin_username, env.TF_VAR_firewall_admin_password]) {
    console.error(value);
    console.error(JSON.stringify(value));
  }
  if (${JSON.stringify(behavior)} === "firewall-output-failure" && phase === "validate") process.exit(95);
}
if (env.LZC_RUN_TICKET || env.LZC_BROKER_ORIGIN || env.CF_SECRET || env.TF_CLI_ARGS || env.TF_HTTP_PASSWORD && !http) process.exit(88);
if (s3) {
  if (env.AWS_ACCESS_KEY_ID !== ${JSON.stringify(s3Backend.credentials.accessKeyId)} ||
      env.AWS_SECRET_ACCESS_KEY !== ${JSON.stringify(s3Backend.credentials.secretAccessKey)} ||
      env.AWS_REGION !== "eu01" || env.AWS_DEFAULT_REGION !== "eu01" ||
      env.AWS_SESSION_TOKEN || env.AWS_PROFILE || env.AWS_CONFIG_FILE || env.AWS_SHARED_CREDENTIALS_FILE ||
      fs.existsSync("backend.tf") || (!args.includes("-migrate-state") && http)) process.exit(92);
}
if (http) {
    const stateUrl = ${JSON.stringify(expectedOrigin)} + (fs.existsSync("../modules/landing-zone/main.tf") ? "/api/application-runner/state" : "/api/runner/state");
    if (env.TF_HTTP_ADDRESS !== stateUrl ||
      env.TF_HTTP_LOCK_ADDRESS !== stateUrl + "/lock" ||
      env.TF_HTTP_UNLOCK_ADDRESS !== stateUrl + "/unlock" ||
      env.TF_HTTP_PASSWORD !== ${JSON.stringify(ticket)} || env.TF_HTTP_USERNAME !== "runner" ||
      env.TF_HTTP_LOCK_METHOD !== "POST" || env.TF_HTTP_UNLOCK_METHOD !== "POST" || env.TF_HTTP_RETRY_MAX !== "0") process.exit(89);
  if (!args.includes("-migrate-state") && fs.readFileSync("backend.tf", "utf8") !== 'terraform {\\n  backend "http" {}\\n}\\n') process.exit(90);
}
if (args.includes("-migrate-state") && ${JSON.stringify(behavior)} === "migration-failure") process.exit(93);
if (args.includes("-migrate-state") && ${JSON.stringify(behavior)} === "migration-recovery") {
  fs.writeFileSync("errored.tfstate", ${JSON.stringify(recovery)}, {mode:0o600});
  process.exit(93);
}
if (phase === "plan") {
  fs.writeFileSync("plan.bin", ${JSON.stringify(plan.toString())});
  console.log(JSON.stringify({type:"version", ui:"1.2", "@message":"OpenTofu 1.12.6"}));
  console.log(JSON.stringify({type:"diagnostic", "@message":${JSON.stringify(secret)}}));
  if (${JSON.stringify(behavior)} === "plan-failure") {
    console.log(JSON.stringify({type:"diagnostic", "@message":"Error: Corporate plan fixture failure " + ${JSON.stringify(secret)}, diagnostic:{detail:"Provide ipv4_prefix_length " + ${JSON.stringify(secret)}, snippet:{code:"private-diagnostic-snippet"}}}));
    process.exit(1);
  }
  if (${JSON.stringify(behavior)} === "live-output") {
    console.log(JSON.stringify({type:"refresh_start", "@message":"Refreshing state...", hook:{private:"private-event-metadata"}}));
    process.stdout.write('{"type":"refresh_complete","@message":"unfinished-sensitive-line');
    setTimeout(() => {
      console.log('"}');
      console.log(JSON.stringify({type:"refresh_complete", "@message":"Refresh complete"}));
      process.exit(2);
    }, 3500);
  } else process.exit(2);
}
if (phase === "show") {
  if (!args.includes("-json")) {
    console.log("Full saved plan: 1 to add, 0 to change, 0 to destroy.");
    process.exit(0);
  }
  if (env.STACKIT_USE_OIDC === "true") {
    console.log(JSON.stringify({format_version:"1.2",terraform_version:"1.12.6",errored:false,configuration:{},planned_values:{},resource_changes:[{mode:"managed",type:"stackit_resourcemanager_project",change:{actions:[${JSON.stringify(behavior === "destroy" ? "delete" : "create")}],before_sensitive:false,after_sensitive:{labels:{}}}}]}));
    process.exit(0);
  }
  if (${JSON.stringify(behavior)} === "upgrade-risk") {
    console.log(JSON.stringify({format_version:"1.2", terraform_version:"1.12.6", complete:true, errored:false, configuration:{}, planned_values:{root_module:{}}, resource_changes:[{mode:"managed",type:"stackit_network",address:"private-address",change:{actions:["delete","create"],before:{private:"private-before"},after:{private:"private-after"}}}]}));
    process.exit(0);
  }
  console.log(JSON.stringify({format_version:"1.2", terraform_version:"1.12.6", errored:false, configuration:{secret:${JSON.stringify(secret)}}, planned_values:{}, resource_changes:[{mode:"managed", change:{actions:[${JSON.stringify(behavior === "destroy" ? "delete" : "create")}], after:{secret:${JSON.stringify(secret)}}}}]}));
  process.exit(0);
}
if (phase === "apply") {
  if (args.at(-1) !== "saved-plan.bin" || fs.readFileSync("saved-plan.bin", "utf8") !== ${JSON.stringify(plan.toString())} ||
      fs.existsSync("landing-zone.tfvars") || args.some(arg => arg.includes("auto-approve") || arg.includes("var-file"))) process.exit(91);
  if (${JSON.stringify(behavior)}.startsWith("recovery-")) fs.writeFileSync("errored.tfstate", ${JSON.stringify(recovery)}, {mode:0o600});
  if (${JSON.stringify(behavior)}.startsWith("recovery-invalid-")) {
    const state = JSON.parse(${JSON.stringify(recovery)});
    state[${JSON.stringify(behavior.replace("recovery-invalid-", ""))}] = ${JSON.stringify(behavior.endsWith("serial") ? -1 : null)};
    fs.writeFileSync("errored.tfstate", JSON.stringify(state), {mode:0o600});
  }
  if (${JSON.stringify(behavior)} === "recovery-oversized") fs.truncateSync("errored.tfstate", 16 * 1024 * 1024 + 1);
  if (${JSON.stringify(behavior)} === "state-failure") fs.writeFileSync("errored.tfstate", "private-recovery-state", {mode:0o600});
  if (${JSON.stringify(behavior)} === "timeout" || ${JSON.stringify(behavior)} === "recovery-timeout") { setInterval(() => {}, 1000); }
  else { console.log(${JSON.stringify(secret)}); console.error(${JSON.stringify(secret)}); process.exit(${behavior === "apply-failure" || behavior === "firewall-output-apply-failure" || behavior === "state-failure" || (behavior.startsWith("recovery-") && behavior !== "recovery-success-exit") ? 1 : 0}); }
}
LZC_FAKE_TOFU
`,
  );
  await chmod(join(root, "tools/tofu"), 0o700);
  await promisify(execFile)(join(root, "tools/tofu"), ["version", "-json"]);
  const input: Record<string, unknown> = {
    id: "run-id",
    acceleratorCommit,
    lockHash: providerLockHash,
    tfvars: 'organization_id = "fixture"\n',
    tfvarsSha256: digest('organization_id = "fixture"\n'),
    key: { secret },
    ...(mode === undefined ? {} : { mode }),
    ...(mode === "platform-plan" || mode === "platform-apply"
      ? {
          backend: {
            kind: "bootstrap",
            address: `${expectedOrigin}/api/runner/state`,
            lockAddress: `${expectedOrigin}/api/runner/state/lock`,
            unlockAddress: `${expectedOrigin}/api/runner/state/unlock`,
            username: "runner",
            password: ticket,
          },
        }
      : {}),
    ...(mode === "platform-apply"
      ? { plan: { data: plan.toString("base64"), sha256: digest(plan) } }
      : {}),
  };
  const reports: { path: string; body: unknown }[] = [];
  const report = vi.fn(
    async (path: string, body: unknown): Promise<unknown> => {
      reports.push({ path, body });
      if (path === "input") return input;
      if (path === "migration") return { backend: s3Backend };
      if (path === "recovery") {
        if (behavior === "recovery-upload-failure") throw new Error(secret);
        return {
          sha256:
            behavior === "recovery-wrong-receipt"
              ? "0".repeat(64)
              : digest(recovery),
        };
      }
      if (path === "artifact") {
        if (behavior === "upload-failure") throw new Error(secret);
        return {
          sha256: behavior === "upload-hash" ? "0".repeat(64) : digest(plan),
        };
      }
      return null;
    },
  );
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const options: Pick<WorkerOptions, "broker" | "report"> &
    Partial<Pick<WorkerOptions, "id">> = { report };
  const execute = (timeoutMilliseconds?: number) =>
    runWorker({
      root,
      id: "run-id",
      ticket,
      brokerOrigin,
      ...options,
      ...(timeoutMilliseconds === undefined ? {} : { timeoutMilliseconds }),
    });
  const calls = async (): Promise<
    {
      args: string[];
      cliConfig: string;
      cliConfigMode: number;
      temp: string;
      tempMode: number;
      work: string;
      http: boolean;
      s3: boolean;
      aws: boolean;
      backend: unknown;
      httpVariables: string[];
      backendMode: number;
      sourceBackendPresent: boolean;
      rootMarker: string;
      modulePresent: boolean;
      firewallImageBytes: number;
      firewallAdminVariables: string[];
      firewallUsernameMatches: boolean;
      firewallPasswordMatches: boolean;
      tfvarsSha256: string | null;
      keyMode: number;
      keyInWork: boolean;
    }[]
  > =>
    readFile(callsPath, "utf8").then(
      (text) =>
        text
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line)),
      () => [],
    );
  return {
    root,
    input,
    execute,
    calls,
    reports,
    report,
    output,
    errors,
    options,
  };
}

it.each([undefined, "platform-plan"])(
  "passes reviewed service inputs intact through the isolated %s runner",
  async (mode) => {
    const test = await fixture(mode);
    if (mode === undefined) {
      delete test.input.mode;
      delete test.input.backend;
    }
    let document = createEditorConfiguration(
      "standalone",
      "11111111-1111-4111-8111-111111111111",
    );
    document = editCommonInput(
      document,
      "organization_id",
      "22222222-2222-4222-8222-222222222222",
    );
    document = editCommonInput(document, "owner_email", "owner@stackit.cloud");
    for (const [key, value] of [
      ["audit_logs", {}],
      ["observability", {}],
      ["devops", { git_flavor: "git-10" }],
      [
        "connectivity",
        {
          network_area: {
            ranges: ["10.0.0.0/16"],
            transfer_network: "10.255.0.0/24",
          },
          vpn: { availability_zones: { tunnel1: "eu01-1", tunnel2: "eu01-2" } },
        },
      ],
    ] satisfies [string, JsonValue][])
      document = editCommonInput(document, key, value);
    expect(initialPlanIssues(document)).toEqual([]);
    const tfvars = serializeTfvars(recordValues(document));
    test.input.tfvars = tfvars;
    test.input.tfvarsSha256 = digest(tfvars);
    expect(await test.execute()).toBe("succeeded");
    const calls = await test.calls();
    expect(calls.map((call) => call.args[0])).toEqual([
      "init",
      "validate",
      "plan",
      "show",
      "show",
    ]);
    for (const call of calls) {
      expect(call.tfvarsSha256).toBe(test.input.tfvarsSha256);
      expect(call.keyMode).toBe(0o600);
      expect(call.keyInWork).toBe(true);
      expect(call.http).toBe(mode === "platform-plan");
      await expect(stat(call.work)).rejects.toThrow("ENOENT");
    }
    expect(
      test.reports.filter((report) => report.path === "artifact"),
    ).toHaveLength(mode === "platform-plan" ? 1 : 0);
    expect(test.reports.some((report) => report.path === "migration")).toBe(
      false,
    );
    test.input.tfvars = `${tfvars}\ndevops = null\n`;
    const count = calls.length;
    expect(await test.execute()).toBe("failed");
    expect(await test.calls()).toHaveLength(count);
  },
);

const applicationBinding = {
  tenantId: "11111111-1111-4111-8111-111111111111",
  instanceId: "22222222-2222-4222-8222-222222222222",
};

it("omits the large immutable image from non-firewall jobs without changing the package", async () => {
  const test = await fixture();
  const image = join(test.root, "accelerator/firewall-image.qcow2");
  const file = await open(image, "wx");
  await file.truncate(799612928);
  await file.close();
  vi.stubEnv("TF_VAR_firewall_admin_username", "ambient-admin");
  vi.stubEnv("TF_VAR_firewall_admin_password", "ambient-password");
  expect(await test.execute()).toBe("succeeded");
  expect((await stat(image)).size).toBe(799612928);
  for (const call of await test.calls()) {
    expect(call.firewallImageBytes).toBe(0);
    expect(call.firewallAdminVariables).toEqual([]);
  }
  const outputs = test.reports
    .filter((entry) => entry.path === "output")
    .map((entry) => (entry.body as { text: string }).text);
  expect(outputs[0]).toContain("[runner startup] package verified:");
  expect(outputs.at(-1)).toContain(
    "[runner startup] providers and backend initialized:",
  );
  const timings = Array.from(
    (outputs.at(-1) as string).matchAll(/elapsed (\d+) ms/g),
    (match) => Number(match[1]),
  );
  expect(timings).toHaveLength(4);
  expect(timings).toEqual([...timings].sort((a, b) => a - b));
});

it.each([
  undefined,
  null,
  {},
  { username: "fw" },
  { password: "secret" },
  { username: "fw", password: "secret", extra: true },
  { username: "bad user", password: "secret" },
  { username: "fw", password: "bad\npassword" },
])(
  "rejects invalid or unbound firewall administration (%j) before any engine command",
  async (administration) => {
    const test = await fixture();
    test.input.firewallAdministration =
      administration ??
      (administration === null ? null : firewallAdministration);
    if (administration !== undefined) test.input.firewallInfrastructure = true;
    expect(await test.execute()).toBe("failed");
    expect(await test.calls()).toEqual([]);
    expect(test.reports.some((entry) => entry.path === "output")).toBe(false);
  },
);

it.each(["application-plan", "application-apply"])(
  "rejects firewall infrastructure/admin on %s",
  async (mode) => {
    const test = await fixture();
    applicationInput(test, mode);
    test.input.firewallInfrastructure = true;
    test.input.firewallAdministration = firewallAdministration;
    expect(await test.execute()).toBe("failed");
    expect(await test.calls()).toEqual([]);
  },
);

async function onDemandFixture(mode: "platform-plan" | "platform-apply") {
  const test = await fixture(mode);
  const { stdout } = await promisify(execFile)("git", [
    "show",
    `${platformUpgradeAcceleratorCommit}:src/.terraform.lock.hcl`,
  ]);
  await writeFile(join(test.root, "accelerator/.terraform.lock.hcl"), stdout);
  await writeFile(
    join(test.root, "platform-source.json"),
    JSON.stringify({
      schemaVersion: 1,
      acceleratorCommit: platformUpgradeAcceleratorCommit,
      firewallImageSha256: platformFirewallImage.sha256,
      firewallImageDelivery: "on-demand-v1",
    }),
  );
  test.input.acceleratorCommit = platformUpgradeAcceleratorCommit;
  test.input.lockHash = platformProviderLock(platformUpgradeAcceleratorCommit);
  return test;
}

it("skips image downloads without firewall infrastructure", async () => {
  const test = await onDemandFixture("platform-plan");
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  expect(await test.execute()).toBe("succeeded");
  expect(request).not.toHaveBeenCalled();
});

it("rejects a corrupt on-demand image before starting OpenTofu", async () => {
  const test = await onDemandFixture("platform-plan");
  test.input.firewallInfrastructure = true;
  const request = vi.fn(async () => new Response("wrong bytes"));
  vi.stubGlobal("fetch", request);
  expect(await test.execute()).toBe("failed");
  expect(request).toHaveBeenCalledWith(
    platformFirewallImage.url,
    expect.objectContaining({ redirect: "error", credentials: "omit" }),
  );
  expect(await test.calls()).toEqual([]);
});

it
  .runIf(Boolean(process.env.LZC_FIREWALL_IMAGE_PATH))
  .each(["platform-plan", "platform-apply"] as const)(
  "materializes the pinned image only in the job directory for %s",
  async (mode) => {
    const test = await onDemandFixture(mode);
    test.input.firewallInfrastructure = true;
    const source = process.env.LZC_FIREWALL_IMAGE_PATH as string;
    const request = vi.fn(
      async () => new Response((await openAsBlob(source)).stream()),
    );
    vi.stubGlobal("fetch", request);
    expect(await test.execute()).toBe("succeeded");
    expect(request).toHaveBeenCalledTimes(1);
    const calls = await test.calls();
    expect(calls.length).toBeGreaterThan(0);
    const size = (await stat(source)).size;
    expect(calls.every((call) => call.firewallImageBytes === size)).toBe(true);
    await expect(
      stat(join(test.root, "accelerator/firewall-image.qcow2")),
    ).rejects.toMatchObject({ code: "ENOENT" });
    await expect(stat(calls[0]?.work as string)).rejects.toMatchObject({
      code: "ENOENT",
    });
  },
  30000,
);

it.each(["missing", "corrupt", "apply", "symlink", "directory"] as const)(
  "rejects %s firewall image capability before engine or provisioner access",
  async (variant) => {
    const test = await fixture(
      variant === "apply" ? "platform-apply" : "platform-plan",
    );
    test.input.firewallInfrastructure = true;
    if (variant !== "missing") {
      await writeFile(
        join(test.root, "platform-source.json"),
        JSON.stringify({
          schemaVersion: 1,
          acceleratorCommit,
          firewallImageSha256: platformFirewallImage.sha256,
        }),
      );
      await writeFile(
        join(test.root, "accelerator/firewall-image.qcow2"),
        "not-the-verified-image",
      );
      if (variant === "symlink" || variant === "directory") {
        const path = join(test.root, "accelerator/firewall-image.qcow2");
        await rm(path);
        if (variant === "symlink")
          await symlink(join(test.root, "accelerator/root-marker"), path);
        else await mkdir(path);
      }
    }
    expect(await test.execute()).toBe("failed");
    expect(await test.calls()).toEqual([]);
    expect(test.reports.some((report) => report.path === "artifact")).toBe(
      false,
    );
  },
);

it.runIf(Boolean(process.env.LZC_FIREWALL_IMAGE_PATH))(
  "delivers protected firewall credentials through Plan and exact saved Apply, with redacted failure output",
  async () => {
    for (const behavior of [
      "firewall-output",
      "firewall-output-failure",
      "firewall-output-apply-failure",
      "single-node",
    ]) {
      const test = await fixture("platform-plan", behavior);
      await copyFile(
        process.env.LZC_FIREWALL_IMAGE_PATH as string,
        join(test.root, "accelerator/firewall-image.qcow2"),
        constants.COPYFILE_FICLONE,
      );
      await writeFile(
        join(test.root, "platform-source.json"),
        JSON.stringify(
          platformRunnerSourceSchema.parse({
            schemaVersion: 1,
            acceleratorCommit,
            firewallImageSha256: platformFirewallImage.sha256,
          }),
        ),
      );
      test.input.firewallInfrastructure = true;
      if (behavior !== "single-node")
        test.input.firewallAdministration = firewallAdministration;
      test.input.backend = structuredClone(s3Backend);
      expect(await test.execute()).toBe(
        behavior === "firewall-output-failure" ? "failed" : "succeeded",
      );
      if (behavior !== "firewall-output-failure") {
        const uploaded = test.reports.find((entry) => entry.path === "artifact")
          ?.body as { data: string };
        test.input.mode = "platform-apply";
        test.input.plan = {
          data: uploaded.data,
          sha256: digest(Buffer.from(uploaded.data, "base64")),
        };
        expect(await test.execute()).toBe(
          behavior === "firewall-output-apply-failure" ? "failed" : "succeeded",
        );
        expect((await test.calls()).map((call) => call.args[0])).toEqual([
          "init",
          "validate",
          "plan",
          "show",
          "show",
          "init",
          "validate",
          "apply",
        ]);
      }
      for (const call of await test.calls()) {
        expect(call.firewallUsernameMatches).toBe(behavior !== "single-node");
        expect(call.firewallPasswordMatches).toBe(behavior !== "single-node");
        expect(call.firewallAdminVariables.sort()).toEqual(
          behavior === "single-node"
            ? []
            : [
                "TF_VAR_firewall_admin_password",
                "TF_VAR_firewall_admin_username",
              ],
        );
        expect(call.firewallImageBytes).toBe(
          (await stat(process.env.LZC_FIREWALL_IMAGE_PATH as string)).size,
        );
        if (call.tfvarsSha256 !== null)
          expect(call.tfvarsSha256).toBe(test.input.tfvarsSha256);
        expect(call.s3).toBe(true);
        expect(call.http).toBe(false);
      }
      const publicOutput = test.reports
        .filter((entry) => entry.path === "output")
        .map((entry) => (entry.body as { text: string }).text)
        .join("\n");
      expect(publicOutput).not.toContain(firewallAdministration.username);
      expect(publicOutput).not.toContain(firewallAdministration.password);
      expect(publicOutput).not.toContain(
        JSON.stringify(firewallAdministration.password).slice(1, -1),
      );
      expect(publicOutput).not.toContain("quoted");
      if (behavior !== "single-node")
        expect(publicOutput).toContain("(sensitive value)");
      expect(test.reports.some((entry) => entry.path === "migration")).toBe(
        false,
      );
    }
  },
  120000,
);

it.runIf(Boolean(process.env.LZC_FIREWALL_IMAGE_PACKAGE))(
  "uses the verified packaged image for firewall infrastructure plans without any apply",
  async () => {
    const packageRoot = process.env.LZC_FIREWALL_IMAGE_PACKAGE as string;
    const packaged: typeof import("../apps/worker/src/runner.js") =
      await import(
        pathToFileURL(join(packageRoot, "apps/worker/dist/runner.js")).href
      );
    const metadata = platformRunnerSourceSchema.parse(
      JSON.parse(
        await readFile(join(packageRoot, "platform-source.json"), "utf8"),
      ),
    );
    const source = join(packageRoot, "accelerator/firewall-image.qcow2");
    const bytes = (await stat(source)).size;
    for (const mode of ["initial-plan-only", "platform-plan"]) {
      const test = await fixture(mode);
      await copyFile(
        source,
        join(test.root, "accelerator/firewall-image.qcow2"),
        constants.COPYFILE_FICLONE,
      );
      await copyFile(
        join(packageRoot, "platform-source.json"),
        join(test.root, "platform-source.json"),
      );
      await copyFile(
        join(packageRoot, "accelerator/.terraform.lock.hcl"),
        join(test.root, "accelerator/.terraform.lock.hcl"),
      );
      test.input.acceleratorCommit = metadata.acceleratorCommit;
      test.input.lockHash = platformProviderLock(metadata.acceleratorCommit);
      test.input.firewallInfrastructure = true;
      test.input.tfvars =
        'connectivity = { network_area = { ranges = ["10.0.0.0/16"], transfer_network = "10.255.0.0/24" }, firewall = { name = "fixture", flavor = "c1.2", zone = "eu01-1", lan_network_range = "10.0.0.0/24", wan_network_range = "10.0.1.0/24", ha = { backup_zone = "eu01-2" } } }\n';
      test.input.tfvarsSha256 = digest(String(test.input.tfvars));
      expect(
        await packaged.runWorker({
          root: test.root,
          id: "run-id",
          ticket,
          brokerOrigin,
          ...test.options,
        }),
      ).toBe("succeeded");
      const calls = await test.calls();
      expect(calls.map((call) => call.args[0])).toEqual([
        "init",
        "validate",
        "plan",
        "show",
        "show",
      ]);
      expect(calls.every((call) => call.firewallImageBytes === bytes)).toBe(
        true,
      );
      expect(test.reports.some((report) => report.path === "migration")).toBe(
        false,
      );
    }
  },
  60000,
);
function applicationInput(
  test: Awaited<ReturnType<typeof fixture>>,
  mode = "application-plan",
) {
  test.input.variables = {
    application: {
      instance_id: applicationBinding.instanceId,
      tenant_id: applicationBinding.tenantId,
      template_id: "vm-network",
      target_key: "public-eu01",
      owner_email: "owner@example.com",
      role_assignments: [],
    },
    platform_contract: {
      tenant_id: applicationBinding.tenantId,
      targets: { "public-eu01": { region: "eu01", folder_id: "apps" } },
    },
  };
  test.input.tfvars = serializeTfvars(
    test.input.variables as Record<string, JsonValue>,
  );
  test.input.tfvarsSha256 = digest(test.input.tfvars as string);
  test.options.broker = "application";
  test.input.mode = mode;
  test.input.acceleratorCommit = applicationAcceleratorCommit;
  test.input.lockHash = applicationProviderLockHash;
  test.input.application = applicationBinding;
  const backend = structuredClone(s3Backend);
  backend.descriptor.key = `applications/${applicationBinding.tenantId}/${applicationBinding.instanceId}/terraform.tfstate`;
  test.input.backend = backend;
}

it.each([
  { mode: "application-plan", broker: "platform" },
  { mode: "platform-plan", broker: "application" },
] as const)(
  "rejects $mode on the $broker broker before engine access",
  async ({ mode, broker }) => {
    const test = await fixture();
    if (mode === "application-plan") applicationInput(test);
    test.options.broker = broker;
    expect(await test.execute()).toBe("failed");
    expect(await test.calls()).toEqual([]);
  },
);

it("sends application input and reports only to the application broker namespace", async () => {
  const test = await fixture();
  applicationInput(test);
  delete test.options.report;
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      urls.push(url);
      const response = await test.report(
        url.split("/").at(-1) ?? "",
        JSON.parse(String(init.body)),
      );
      return response === null
        ? new Response(null, { status: 204 })
        : Response.json(response);
    }),
  );
  expect(await test.execute()).toBe("succeeded");
  expect(urls.map((url) => url.split("/").at(-1))).toEqual(
    test.reports.map(({ path }) => path),
  );
  expect(urls.length).toBeGreaterThan(3);
  expect(
    urls.every((url) =>
      url.startsWith(`${brokerOrigin}/api/application-runner/`),
    ),
  ).toBe(true);
});

it("plans the pinned application root with sibling modules and only its instance S3 state", async () => {
  const test = await fixture();
  applicationInput(test);
  expect(await test.execute()).toBe("succeeded");
  const calls = await test.calls();
  expect(calls.map((call) => call.args[0])).toEqual([
    "init",
    "validate",
    "plan",
    "show",
    "show",
  ]);
  for (const call of calls) {
    expect(call.rootMarker).toBe("application");
    expect(call.modulePresent).toBe(true);
    expect(call.http).toBe(false);
    expect(call.backend).toMatchObject({
      terraform: {
        backend: {
          s3: {
            key: (test.input.backend as typeof s3Backend).descriptor.key,
            use_lockfile: true,
          },
        },
      },
    });
    await expect(stat(join(call.work, ".."))).rejects.toThrow("ENOENT");
  }
  expect(
    test.reports.filter((report) => report.path === "artifact"),
  ).toHaveLength(1);
});

it("retains a redacted failed Application plan diagnostic before reporting failure and cleanup", async () => {
  const test = await fixture("platform-plan", "plan-failure");
  applicationInput(test);
  expect(await test.execute()).toBe("failed");
  const outputIndex = test.reports.findLastIndex(
    ({ path }) => path === "output",
  );
  const resultIndex = test.reports.findIndex(({ path }) => path === "result");
  expect(test.reports[outputIndex]?.body).toMatchObject({
    text: expect.stringContaining("Error: Corporate plan fixture failure"),
    truncated: false,
  });
  expect(test.reports[outputIndex]?.body).toMatchObject({
    text: expect.stringContaining(
      "Provide ipv4_prefix_length (sensitive value)",
    ),
  });
  expect(JSON.stringify(test.reports[outputIndex]?.body)).not.toContain(
    "private-diagnostic-snippet",
  );
  expect(JSON.stringify(test.reports[outputIndex]?.body)).not.toContain(secret);
  expect(JSON.stringify(test.reports[outputIndex]?.body)).not.toContain(ticket);
  expect(outputIndex).toBeLessThan(resultIndex);
  expect(test.reports[resultIndex]?.body).toEqual({
    status: "failed",
    errorCode: "plan_failed",
  });
  expect(test.reports.some(({ path }) => path === "artifact")).toBe(false);
  for (const call of await test.calls())
    await expect(stat(call.work)).rejects.toThrow("ENOENT");
});

it.each(["destroy", "drift"])(
  "plans an application %s without executing an Apply",
  async (purpose) => {
    const test = await fixture("platform-plan", purpose);
    applicationInput(test);
    test.input.application = {
      ...(test.input.application as Record<string, unknown>),
      purpose,
    };
    expect(await test.execute()).toBe("succeeded");
    const calls = await test.calls();
    expect(calls.map((call) => call.args[0])).toEqual([
      "init",
      "validate",
      "plan",
      "show",
      "show",
    ]);
    const arguments_ = calls.find((call) => call.args[0] === "plan")?.args;
    expect(arguments_).toContain(
      purpose === "destroy" ? "-destroy" : "-refresh=true",
    );
    expect(arguments_).not.toContain(
      purpose === "destroy" ? "-refresh=true" : "-destroy",
    );
  },
);

it("rejects applying an application drift artifact", async () => {
  const test = await fixture("platform-apply");
  applicationInput(test, "application-apply");
  test.input.application = {
    ...(test.input.application as Record<string, unknown>),
    purpose: "drift",
  };
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toEqual([]);
});

it("rejects a destroy plan containing an unexpected create before artifact upload", async () => {
  const test = await fixture();
  applicationInput(test);
  test.input.application = {
    ...(test.input.application as Record<string, unknown>),
    purpose: "destroy",
  };
  expect(await test.execute()).toBe("failed");
  expect(test.reports.some((report) => report.path === "artifact")).toBe(false);
  expect((await test.calls()).some((call) => call.args[0] === "apply")).toBe(
    false,
  );
});

it("does not silently rebind an older application job to the new source package", async () => {
  const test = await fixture();
  applicationInput(test);
  test.input.acceleratorCommit = "4d15d7870afa323badd93559d8b37c5a8d138dcf";
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toEqual([]);
});

it("applies only a saved application plan without bootstrap migration or replan", async () => {
  const test = await fixture("platform-apply");
  applicationInput(test, "application-apply");
  expect(await test.execute()).toBe("succeeded");
  expect((await test.calls()).map((call) => call.args[0])).toEqual([
    "init",
    "validate",
    "apply",
  ]);
  expect(test.reports.some((report) => report.path === "migration")).toBe(
    false,
  );
});

it("retains only private application recovery state when the broker cannot store it", async () => {
  const test = await fixture("platform-apply", "recovery-upload-failure");
  applicationInput(test, "application-apply");
  expect(await test.execute()).toBe("failed");
  const work = (await test.calls())[0]?.work;
  expect(work).toBeDefined();
  expect(await readdir(work as string)).toEqual(["errored.tfstate"]);
  expect(await readdir(join(work as string, ".."))).toEqual(["application"]);
  expect(
    (await stat(join(work as string, "errored.tfstate"))).mode & 0o777,
  ).toBe(0o600);
  directories.push(join(work as string, ".."));
});

it.each(["application-plan", "application-apply"])(
  "rejects missing or changed application saved artifacts for %s",
  async (mode) => {
    const test = await fixture("platform-apply");
    applicationInput(test, mode);
    if (mode === "application-apply") delete test.input.plan;
    expect(await test.execute()).toBe("failed");
    expect(await test.calls()).toEqual([]);
  },
);

it.each([
  "platform-key",
  "foreign-instance",
  "foreign-tenant",
  "bootstrap",
  "pin",
  "lock",
  "missing-binding",
  "extra-binding",
  "arbitrary-root",
  "missing-package",
])("rejects application %s before any engine command", async (invalid) => {
  const test = await fixture();
  applicationInput(test);
  const backend = test.input.backend as typeof s3Backend;
  if (invalid === "platform-key")
    backend.descriptor.key = "landing-zone/terraform.tfstate";
  if (invalid === "foreign-instance")
    backend.descriptor.key = `applications/${applicationBinding.tenantId}/${applicationBinding.tenantId}/terraform.tfstate`;
  if (invalid === "foreign-tenant")
    backend.descriptor.key = `applications/${applicationBinding.instanceId}/${applicationBinding.instanceId}/terraform.tfstate`;
  if (invalid === "bootstrap") test.input.backend = { kind: "bootstrap" };
  if (invalid === "pin") test.input.acceleratorCommit = acceleratorCommit;
  if (invalid === "lock") test.input.lockHash = providerLockHash;
  if (invalid === "missing-binding") delete test.input.application;
  if (invalid === "extra-binding")
    test.input.application = {
      ...applicationBinding,
      role: "platform-engineer",
    };
  if (invalid === "arbitrary-root") test.input.mode = "../application";
  if (invalid === "missing-package")
    await rm(join(test.root, "application-src"), { recursive: true });
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toEqual([]);
  expect(test.reports.some((report) => report.path === "artifact")).toBe(false);
});

it("allows the fixed local broker only explicitly and keeps work in the private job directory", async () => {
  const test = await fixture("platform-plan", "success", localBrokerOrigin);
  const backend = test.input.backend as {
    address: string;
    lockAddress: string;
    unlockAddress: string;
  };
  backend.address = `${localBrokerOrigin}/api/runner/state`;
  backend.lockAddress = `${localBrokerOrigin}/api/runner/state/lock`;
  backend.unlockAddress = `${localBrokerOrigin}/api/runner/state/unlock`;
  const outcome = await runWorker({
    root: test.root,
    id: "run-id",
    ticket,
    brokerOrigin: localBrokerOrigin,
    local: true,
    workRoot: test.root,
    report: test.report,
  });
  expect(
    outcome,
    JSON.stringify(
      test.reports.map(({ path, body }) => ({
        path,
        ...(path === "result" ? { body } : {}),
      })),
    ),
  ).toBe("succeeded");
  for (const call of await test.calls()) {
    expect(call.work.startsWith(await realpath(test.root))).toBe(true);
    expect(call.cliConfig).toContain(
      JSON.stringify(join(test.root, "providers")),
    );
    expect(call.cliConfig).not.toContain("/home/vcap/app/providers");
    expect(call.cliConfigMode).toBe(0o600);
    expect(
      call.temp.startsWith(
        join(tmpdir().length <= 60 ? tmpdir() : "/tmp", "lzc-sock-"),
      ),
    ).toBe(true);
    expect(call.tempMode).toBe(0o700);
    await expect(stat(call.temp)).rejects.toThrow("ENOENT");
  }
});

it.runIf(process.env.LZC_NATIVE_RUNNER_TEST === "true")(
  "initializes and validates real native providers without credentials or cloud planning",
  async () => {
    const root = await realpath(
      process.env.LZC_RUNNER_PACKAGE_DIR ??
        fileURLToPath(new URL("../../.local/runner-local/", import.meta.url)),
    );
    const workRoot = await mkdtemp(join(tmpdir(), "lzc-native-init-test-"));
    const {
      runWorker: nativeWorker,
      acceleratorCommit: nativeCommit,
    }: typeof import("../apps/worker/src/runner.js") = await import(
      pathToFileURL(join(root, "apps/worker/dist/runner.js")).href
    );
    const nativeSource = await readFile(
      join(root, "platform-source.json"),
      "utf8",
    )
      .then(
        (value) =>
          platformRunnerSourceSchema.parse(JSON.parse(value)).acceleratorCommit,
      )
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return nativeCommit;
      });
    directories.push(workRoot);
    const stages: string[] = [];
    const diagnostics: string[] = [];
    const tfvars = 'organization_id = "fixture"\n';
    vi.spyOn(console, "error").mockImplementation(() => {});
    const outcome = await nativeWorker({
      root,
      workRoot,
      local: true,
      id: "native-init-test",
      ticket,
      brokerOrigin: localBrokerOrigin,
      report: async (path, body) => {
        if (path === "input")
          return {
            id: "native-init-test",
            mode: "initial-plan-only",
            acceleratorCommit: nativeSource,
            lockHash: platformProviderLock(nativeSource),
            tfvars,
            tfvarsSha256: digest(tfvars),
            key: {},
          };
        if (path === "stage") {
          const { stage } = body as { stage: string };
          stages.push(stage);
          if (stage === "planning")
            throw new Error("Stop before cloud planning");
        }
        if (path === "result" && stages.length <= 2) {
          for (const entry of await readdir(workRoot)) {
            const log = await readFile(
              join(
                workRoot,
                entry,
                stages.length === 1 ? "init.log" : "validate.log",
              ),
              "utf8",
            ).catch(() => "");
            diagnostics.push(
              ...log
                .split("\n")
                .filter((line) => line.startsWith("Error:"))
                .map((line) => line.slice(0, 160)),
            );
            diagnostics.push(
              JSON.stringify({
                checksums: /checksum/i.test(log),
                unavailable: /not (found|available)|no such file/i.test(log),
                permissions: /permission denied|operation not permitted/i.test(
                  log,
                ),
                archive: /invalid zip|invalid archive/i.test(log),
                mismatch: /doesn't match|does not match|mismatch/i.test(log),
                pluginSocket:
                  /bind: invalid argument|unix.*too long|socket.*too long/i.test(
                    log,
                  ),
                provider: log
                  .match(/Error while installing ([a-zA-Z0-9_/-]+) v([0-9.]+)/)
                  ?.slice(1),
              }),
            );
          }
        }
        return null;
      },
    });
    expect(outcome).toBe("failed");
    expect(stages, JSON.stringify(diagnostics)).toEqual([
      "initializing",
      "validating",
      "planning",
    ]);
    expect(await readdir(workRoot)).toEqual([]);
  },
  120000,
);

it.runIf(process.env.LZC_NATIVE_APPLICATION_RUNNER_TEST === "true")(
  "validates packaged native application providers without a backend or cloud planning",
  async () => {
    const packageDirectory = process.env.LZC_APPLICATION_RUNNER_PACKAGE_DIR;
    expect(packageDirectory).toBeTruthy();
    const root = await realpath(packageDirectory as string);
    const workRoot = await mkdtemp(join(tmpdir(), "lzc-native-application-"));
    directories.push(workRoot);
    const source = join(root, "application-src");
    const workingSource = join(workRoot, "application-src");
    const applicationRoot = join(workingSource, "application");
    const lock = await readFile(
      join(source, "application/.terraform.lock.hcl"),
    );
    expect(digest(lock)).toBe(applicationProviderLockHash);
    await cp(source, workingSource, { recursive: true });
    const proof = await prepareNativeProviderLock(root, applicationRoot);
    const effectiveLock = await readFile(
      join(applicationRoot, ".terraform.lock.hcl"),
    );
    if (proof) {
      expect(proof.sourceLockSha256).toBe(digest(lock));
      expect(proof.effectiveLockSha256).toBe(digest(effectiveLock));
    } else {
      expect(effectiveLock).toEqual(lock);
    }
    const configuration = join(workRoot, "runner.tfrc");
    await writeFile(
      configuration,
      `provider_installation {\n  filesystem_mirror {\n    path = ${JSON.stringify(join(root, "providers"))}\n  }\n}\ndisable_checkpoint = true\n`,
      { mode: 0o600 },
    );
    const execute = (arguments_: string[]) =>
      promisify(execFile)(join(root, "tools/tofu"), arguments_, {
        cwd: applicationRoot,
        env: {
          PATH: "/usr/bin:/bin",
          HOME: workRoot,
          TMPDIR: workRoot,
          TF_CLI_CONFIG_FILE: configuration,
          TF_IN_AUTOMATION: "1",
          CHECKPOINT_DISABLE: "1",
        },
        timeout: 60000,
        maxBuffer: 1024 * 1024,
      });
    const engine = await execute(["version", "-json"]);
    expect(JSON.parse(engine.stdout).terraform_version).toBe("1.12.6");
    await execute([
      "init",
      "-backend=false",
      "-input=false",
      "-lockfile=readonly",
      "-no-color",
    ]);
    const validation = await execute(["validate", "-json"]);
    expect(JSON.parse(validation.stdout)).toMatchObject({
      valid: true,
      error_count: 0,
    });
    expect(
      await readFile(join(applicationRoot, ".terraform.lock.hcl")),
    ).toEqual(effectiveLock);
    expect(
      await readFile(join(source, "application/.terraform.lock.hcl")),
    ).toEqual(lock);
    expect(await readdir(applicationRoot)).not.toContain("terraform.tfstate");
    expect(await readdir(applicationRoot)).not.toContain("plan.bin");
  },
  120000,
);

it.each([
  { broker: "platform", failFirst: false },
  { broker: "platform", failFirst: true },
  { broker: "application", failFirst: false },
  { broker: "application", failFirst: true },
])(
  "publishes progress within 1.5s before Plan completion, deduplicates acknowledged output and retries a failed publication: $broker / $failFirst",
  async ({ broker, failFirst }) => {
    const test = await fixture("platform-plan", "live-output");
    if (broker === "application") applicationInput(test);
    const jobId = "33333333-3333-4333-8333-333333333333";
    test.input.id = jobId;
    test.options.id = jobId;
    let planningAt = 0;
    let firstProgressAt = 0;
    let firstAcknowledgedProgressAt = 0;
    let failed = false;
    let progressAttempts = 0;
    const acknowledgedProgress: string[] = [];
    const acknowledgedPartialProgress: string[] = [];
    test.options.report = async (path, body) => {
      if (
        path === "stage" &&
        body !== null &&
        typeof body === "object" &&
        "stage" in body &&
        body.stage === "planning"
      )
        planningAt = Date.now();
      const progress =
        path === "output" &&
        JSON.stringify(body).includes("Refreshing state...");
      if (progress && !firstProgressAt) firstProgressAt = Date.now();
      if (progress) progressAttempts++;
      const signature = JSON.stringify(body);
      const result = await test.report(path, body);
      if (failFirst && progress && !failed) {
        failed = true;
        throw new Error(secret);
      }
      if (progress) {
        if (!firstAcknowledgedProgressAt)
          firstAcknowledgedProgressAt = Date.now();
        acknowledgedProgress.push(signature);
        if (!signature.includes("Refresh complete"))
          acknowledgedPartialProgress.push(signature);
      }
      return result;
    };
    const execution = test.execute();
    try {
      await vi.waitFor(
        () => {
          const output = test.reports.find(
            ({ path, body }) =>
              path === "output" &&
              JSON.stringify(body).includes("Refreshing state..."),
          );
          expect(output?.body).toMatchObject({
            text: expect.stringContaining("Refreshing state..."),
            truncated: false,
          });
          expect(JSON.stringify(output?.body)).not.toContain(secret);
          expect(JSON.stringify(output?.body)).not.toContain(ticket);
          expect(JSON.stringify(output?.body)).not.toContain(
            "unfinished-sensitive-line",
          );
          expect(test.reports.some(({ path }) => path === "result")).toBe(
            false,
          );
          expect(acknowledgedPartialProgress.length).toBeGreaterThan(0);
          expect(planningAt).toBeGreaterThan(0);
          expect(firstProgressAt - planningAt).toBeLessThan(1500);
          expect(firstAcknowledgedProgressAt - planningAt).toBeLessThan(1500);
          const observations = test.output.mock.calls
            .map(([line]) => JSON.parse(String(line)))
            .filter((event) => event.event === "application_plan_observation");
          expect(observations).toEqual(
            broker === "application"
              ? [
                  expect.objectContaining({
                    jobId,
                    instanceId: applicationBinding.instanceId,
                    observation: "native-plan-observed",
                  }),
                ]
              : [],
          );
        },
        { timeout: 3000 },
      );
    } finally {
      expect(await execution).toBe("succeeded");
    }
    const observations = test.output.mock.calls
      .map(([line]) => JSON.parse(String(line)))
      .filter((event) => event.event === "application_plan_observation");
    expect(observations.map((event) => event.observation)).toEqual(
      broker === "application"
        ? ["native-plan-observed", "plan-command-finished"]
        : [],
    );
    for (const event of observations)
      expect(Object.keys(event).sort()).toEqual([
        "event",
        "instanceId",
        "jobId",
        "observation",
        "observedAt",
      ]);
    const output = test.reports.findLast(({ path }) => path === "output");
    expect(output?.body).toMatchObject({
      text: expect.stringContaining("Refresh complete"),
    });
    expect(output?.body).toMatchObject({
      text: expect.stringContaining("Full saved plan: 1 to add"),
    });
    expect(JSON.stringify(output?.body)).not.toContain(
      "private-event-metadata",
    );
    // Separate stdout chunks can expose multiple legitimate intermediate snapshots.
    // Only a repeated successfully acknowledged body would be a duplicate.
    expect(new Set(acknowledgedProgress).size).toBe(
      acknowledgedProgress.length,
    );
    expect(progressAttempts).toBe(
      acknowledgedProgress.length + (failFirst ? 1 : 0),
    );
    expect(failed).toBe(failFirst);
    const count = test.reports.length;
    await new Promise((resolve) => setTimeout(resolve, 2100));
    expect(test.reports).toHaveLength(count);
  },
  10000,
);

it.each(["success", "apply-failure", "migration-failure"])(
  "publishes redacted Apply output before the terminal result and cleanup: %s",
  async (behavior) => {
    const test = await fixture("platform-apply", behavior);
    await test.execute();
    const published = test.reports.findLast(({ path }) => path === "output");
    expect(published).toBeDefined();
    expect(published?.body).toMatchObject({
      text: expect.stringContaining("$ tofu apply saved-plan.bin"),
      truncated: false,
    });
    expect(JSON.stringify(published?.body)).not.toContain(secret);
    expect(
      test.reports.findIndex(({ path }) => path === "output"),
    ).toBeLessThan(test.reports.findIndex(({ path }) => path === "result"));
    for (const call of await test.calls())
      await expect(stat(call.work)).rejects.toThrow("ENOENT");
  },
);

it.each(["output", "completion"])(
  "retains only a private redacted local report when %s cannot be published",
  async (failure) => {
    const test = await fixture("platform-apply");
    applicationInput(test, "application-apply");
    const workRoot = await mkdtemp(join(tmpdir(), "lzc-report-test-"));
    directories.push(workRoot);
    const result = await runWorker({
      root: test.root,
      id: "run-id",
      ticket,
      broker: "application",
      brokerOrigin: localBrokerOrigin,
      local: true,
      workRoot,
      report: async (path, body) => {
        if (
          path === "output" ||
          (failure === "completion" && path === "result")
        )
          throw new Error(secret);
        return test.report(path, body);
      },
    });
    expect(result).toBe(failure === "completion" ? "failed" : "succeeded");
    const path = join(workRoot, "completion-report.json");
    const saved = await readFile(path, "utf8");
    expect(JSON.parse(saved)).toMatchObject({
      schemaVersion: 1,
      executionSucceeded: true,
      output: { text: expect.stringContaining("$ tofu apply saved-plan.bin") },
    });
    expect(saved).not.toContain(secret);
    expect(saved).not.toContain(ticket);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readdir(workRoot)).toEqual(["completion-report.json"]);
  },
);

it("rejects loopback brokers in production mode and foreign brokers in local mode", async () => {
  const test = await fixture();
  for (const configuration of [
    { brokerOrigin: localBrokerOrigin },
    { brokerOrigin, local: true },
    { brokerOrigin: "http://localhost:3000", local: true },
    { brokerOrigin: "http://127.0.0.1:3001", local: true },
  ])
    expect(
      await runWorker({
        root: test.root,
        id: "run-id",
        ticket,
        report: test.report,
        ...configuration,
      }),
    ).toBe("failed");
  expect(test.reports.some((report) => report.path === "input")).toBe(false);
  expect(await test.calls()).toEqual([]);
});

it("uploads only the saved artifact and sanitized counts before platform-plan success", async () => {
  const test = await fixture();
  expect(await test.execute()).toBe("succeeded");
  expect(
    test.reports
      .filter((report) => report.path !== "output")
      .map((report) => report.path),
  ).toEqual(["input", "stage", "stage", "stage", "artifact", "result"]);
  expect(
    test.reports
      .filter((report) => report.path === "stage")
      .map((report) => report.body),
  ).toEqual([
    { stage: "initializing" },
    { stage: "validating" },
    { stage: "planning" },
  ]);
  expect(
    test.reports.find((report) => report.path === "artifact")?.body,
  ).toMatchObject({
    data: plan.toString("base64"),
    summary: { resources: { create: 1 }, applyAllowed: false },
  });
  expect(test.reports.at(-1)?.body).toMatchObject({
    status: "succeeded",
    artifactSha256: digest(plan),
  });
  const calls = await test.calls();
  expect(calls.map((call) => call.args[0])).toEqual([
    "init",
    "validate",
    "plan",
    "show",
    "show",
  ]);
  expect(calls[0]?.args).toContain("-lockfile=readonly");
  expect(calls.every((call) => call.http)).toBe(true);
  expect(JSON.stringify(test.reports)).not.toContain(secret);
  expect(
    JSON.stringify([test.output.mock.calls, test.errors.mock.calls]),
  ).not.toContain(ticket);
  expect(await stat(calls[0]?.work as string).catch(() => null)).toBeNull();
});

it("executes exactly the approved saved plan, without planning, and cleans private logs", async () => {
  vi.stubEnv("CF_SECRET", secret);
  vi.stubEnv("LZC_RUN_TICKET", ticket);
  vi.stubEnv("TF_CLI_ARGS", "-auto-approve");
  vi.stubEnv("TF_HTTP_PASSWORD", "parent-secret");
  const test = await fixture("platform-apply");
  expect(await test.execute()).toBe("succeeded");
  const calls = await test.calls();
  expect(calls.map((call) => call.args[0])).toEqual([
    "init",
    "validate",
    "apply",
    "init",
  ]);
  expect(calls[2]?.args).toEqual([
    "apply",
    "-input=false",
    "-no-color",
    "-parallelism=4",
    "-lock-timeout=0s",
    "saved-plan.bin",
  ]);
  expect(
    test.reports.filter((report) => report.path === "stage").at(-1)?.body,
  ).toEqual({ stage: "applying" });
  expect(test.reports.at(-1)?.body).toEqual({ status: "succeeded" });
  expect(
    JSON.stringify([
      test.reports,
      test.output.mock.calls,
      test.errors.mock.calls,
    ]),
  ).not.toContain(secret);
  expect(await stat(calls[0]?.work as string).catch(() => null)).toBeNull();
});

it("pins the hosted platform source to accepted main history", async () => {
  await promisify(execFile)("git", [
    "merge-base",
    "--is-ancestor",
    platformUpgradeAcceleratorCommit,
    "refs/remotes/origin/main",
  ]);
});

it.each(["initial-plan-only", "platform-plan", "platform-apply"])(
  "runs federated %s without creating a customer key file",
  async (mode) => {
    const test = await fixture(mode);
    await mkdir(join(test.root, "accelerator/modules/platform-kubernetes"), {
      recursive: true,
    });
    if (test.input.backend)
      (test.input.backend as { kind: string }).kind = "federated-http";
    const { stdout: pinnedLock } = await promisify(execFile)("git", [
      "show",
      `${platformUpgradeAcceleratorCommit}:src/.terraform.lock.hcl`,
    ]);
    await writeFile(
      join(test.root, "accelerator/.terraform.lock.hcl"),
      pinnedLock,
    );
    await writeFile(
      join(test.root, "platform-source.json"),
      JSON.stringify({
        schemaVersion: 1,
        acceleratorCommit: platformUpgradeAcceleratorCommit,
      }),
    );
    test.input.acceleratorCommit = platformUpgradeAcceleratorCommit;
    test.input.lockHash = platformProviderLock(
      platformUpgradeAcceleratorCommit,
    );
    delete test.input.key;
    test.input.workloadIdentity = {
      serviceAccount: "test@sa.stackit.cloud",
      assertion: "header.payload.signature",
    };
    expect(await test.execute()).toBe("succeeded");
    const calls = await test.calls();
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls)
      expect(call).toMatchObject({
        federated: true,
        keyMode: 0o600,
        skeOverride: {
          resource: {
            stackit_ske_kubeconfig: { this: { count: 0 } },
            stackit_ske_cluster: {
              this: { access: { idp: { enabled: true, type: "stackit" } } },
            },
          },
          output: { kube_config: { value: null } },
        },
        federationModuleOverrides: Object.fromEntries(
          [
            "management",
            "landing_zone",
            "landing_zone_eu01",
            "landing_zone_eu02",
          ].map((name) => [name, { provision_static_credentials: false }]),
        ),
      });
    expect(test.reports.some((report) => report.path === "migration")).toBe(
      false,
    );
    expect(JSON.stringify(test.reports)).not.toContain(
      "header.payload.signature",
    );
  },
);
it.each([
  ["application-plan", "standard"],
  ["application-apply", "standard"],
  ["application-plan", "drift"],
  ["application-plan", "destroy"],
] as const)(
  "runs federated %s (%s) with instance state and static key creation disabled",
  async (mode, purpose) => {
    const test = await fixture(
      mode === "application-plan" ? "platform-plan" : "platform-apply",
      purpose === "standard" ? "success" : purpose,
    );
    applicationInput(test, mode);
    if (purpose !== "standard")
      test.input.application = {
        ...(test.input.application as Record<string, unknown>),
        purpose,
      };
    await executionManifest(test);
    const address = brokerOrigin + "/api/application-runner/state";
    test.input.backend = {
      kind: "federated-http",
      address,
      lockAddress: address + "/lock",
      unlockAddress: address + "/unlock",
      username: "runner",
      password: ticket,
    };
    delete test.input.key;
    test.input.workloadIdentity = {
      serviceAccount: "test@sa.stackit.cloud",
      assertion: "header.payload.signature",
    };
    expect(await test.execute()).toBe("succeeded");
    const calls = await test.calls();
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls)
      expect(call).toMatchObject({
        federated: true,
        http: true,
        s3: false,
        federationModuleOverrides: {
          application: { provision_static_credentials: false },
        },
      });
    expect(test.reports.some((r) => r.path === "migration")).toBe(false);
  },
);
it("rejects a mixed key and federation payload before running OpenTofu", async () => {
  const test = await fixture("initial-plan-only");
  test.input.workloadIdentity = {
    serviceAccount: "test@sa.stackit.cloud",
    assertion: "header.payload.signature",
  };
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toHaveLength(0);
});

it.each(["initial-plan-only", undefined])(
  "retains legacy backend-disabled plan-only behavior (%s)",
  async (mode) => {
    const test = await fixture(mode ?? "initial-plan-only");
    if (mode === undefined) delete test.input.mode;
    expect(await test.execute()).toBe("succeeded");
    const calls = await test.calls();
    expect(calls.map((call) => call.args[0])).toEqual([
      "init",
      "validate",
      "plan",
      "show",
      "show",
    ]);
    expect(calls[0]?.args).toContain("-backend=false");
    expect(calls.every((call) => !call.http)).toBe(true);
    expect(test.reports.some((report) => report.path === "artifact")).toBe(
      false,
    );
  },
);

it.each([
  "mode",
  "tfvars",
  "commit",
  "lock",
  "address",
  "lockAddress",
  "unlockAddress",
  "username",
  "password",
  "hash",
  "base64",
  "empty",
  "oversized",
])("refuses forged %s before init", async (tamper) => {
  const test = await fixture("platform-apply");
  const backend = test.input.backend as Record<string, unknown>;
  const artifact = test.input.plan as Record<string, unknown>;
  if (tamper === "mode") test.input.mode = "apply";
  else if (tamper === "tfvars") test.input.tfvarsSha256 = "0".repeat(64);
  else if (tamper === "commit") test.input.acceleratorCommit = "mutable";
  else if (tamper === "lock") test.input.lockHash = "0".repeat(64);
  else if (["address", "lockAddress", "unlockAddress"].includes(tamper))
    backend[tamper] = `${brokerOrigin}/api/runner/state?attacker=1`;
  else if (tamper === "username" || tamper === "password")
    backend[tamper] = "other";
  else if (tamper === "hash") artifact.sha256 = "0".repeat(64);
  else if (tamper === "base64") artifact.data = `${artifact.data}\n`;
  else if (tamper === "empty") {
    artifact.data = "";
    artifact.sha256 = digest("");
  } else {
    const bytes = Buffer.alloc(16 * 1024 * 1024 + 1);
    artifact.data = bytes.toString("base64");
    artifact.sha256 = digest(bytes);
  }
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toEqual([]);
  expect(test.reports.at(-1)?.body).toMatchObject({ status: "failed" });
});

it("rejects backend credentials and artifacts in legacy mode", async () => {
  const test = await fixture("initial-plan-only");
  test.input.plan = { data: plan.toString("base64"), sha256: digest(plan) };
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toEqual([]);
});

it("refuses a different local engine without initializing", async () => {
  const test = await fixture("platform-apply", "wrong-engine");
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toEqual([]);
});

it("keeps immutable example tfvars without treating them as runtime state", async () => {
  const test = await fixture();
  await mkdir(join(test.root, "accelerator/config"));
  await writeFile(
    join(test.root, "accelerator/config/example.tfvars"),
    "example = true\n",
  );
  expect(await test.execute()).toBe("succeeded");
});

it.each(["upload-failure", "upload-hash"])(
  "never reports eligibility after %s",
  async (behavior) => {
    const test = await fixture("platform-plan", behavior);
    expect(await test.execute()).toBe("failed");
    expect(test.reports.at(-1)?.body).toEqual({
      status: "failed",
      errorCode: "artifact_invalid",
    });
    expect(
      test.reports.some(
        (report) => (report.body as { status?: string }).status === "succeeded",
      ),
    ).toBe(false);
  },
);

it("does not retry a failed saved-plan apply", async () => {
  const test = await fixture("platform-apply", "apply-failure");
  expect(await test.execute()).toBe("failed");
  expect(
    (await test.calls()).filter((call) => call.args[0] === "apply"),
  ).toHaveLength(1);
  expect(test.reports.at(-1)?.body).toEqual({
    status: "failed",
    errorCode: "apply_failed",
  });
  expect(test.reports.some((entry) => entry.path === "migration")).toBe(false);
});

it.each(["platform-plan", "platform-apply"])(
  "uses native S3 before init for %s without HTTP or ambient AWS credentials",
  async (mode) => {
    for (const name of [
      "AWS_ACCESS_KEY_ID",
      "AWS_SECRET_ACCESS_KEY",
      "AWS_SESSION_TOKEN",
      "AWS_PROFILE",
      "AWS_CONFIG_FILE",
      "AWS_SHARED_CREDENTIALS_FILE",
      "TF_HTTP_ADDRESS",
      "TF_HTTP_PASSWORD",
    ])
      vi.stubEnv(name, "untrusted-parent-value");
    const test = await fixture(mode);
    test.input.backend = structuredClone(s3Backend);
    expect(await test.execute()).toBe("succeeded");
    const calls = await test.calls();
    expect(calls.map((call) => call.args[0])).toEqual(
      mode === "platform-plan"
        ? ["init", "validate", "plan", "show", "show"]
        : ["init", "validate", "apply"],
    );
    expect(calls[0]?.args).toEqual([
      "init",
      "-input=false",
      "-no-color",
      "-lockfile=readonly",
      "-lock-timeout=0s",
    ]);
    for (const call of calls) {
      expect(call).toMatchObject({
        s3: true,
        aws: true,
        http: false,
        httpVariables: [],
        backendMode: 0o600,
        sourceBackendPresent: false,
      });
      expect(call.backend).toEqual({
        terraform: {
          backend: {
            s3: {
              bucket: s3Backend.descriptor.bucket,
              endpoints: { s3: s3Backend.descriptor.endpoint },
              region: "eu01",
              key: s3Backend.descriptor.key,
              use_lockfile: true,
              skip_credentials_validation: true,
              skip_region_validation: true,
              skip_requesting_account_id: true,
              skip_s3_checksum: true,
            },
          },
        },
      });
    }
    if (mode === "platform-apply")
      expect(calls[2]?.args).toEqual([
        "apply",
        "-input=false",
        "-no-color",
        "-parallelism=4",
        "-lock-timeout=0s",
        "saved-plan.bin",
      ]);
    expect(test.reports.some((entry) => entry.path === "migration")).toBe(
      false,
    );
    expect(
      JSON.stringify([
        calls,
        test.reports,
        test.output.mock.calls,
        test.errors.mock.calls,
      ]),
    ).not.toContain(s3Backend.credentials.secretAccessKey);
    expect(
      await readFile(join(test.root, "accelerator/backend.tf"), "utf8"),
    ).not.toContain('backend "http"');
  },
);

it("migrates bootstrap only after exact saved-plan apply and server prepare, before terminal success", async () => {
  const test = await fixture("platform-apply");
  let work: string | undefined;
  test.report.mockImplementation(async (path, body) => {
    test.reports.push({ path, body });
    if (path === "input") return test.input;
    if (path === "migration") {
      const calls = await test.calls();
      work = calls[0]?.work;
      if ((body as { phase: string }).phase === "prepare") {
        expect(calls.map((call) => call.args[0])).toEqual([
          "init",
          "validate",
          "apply",
        ]);
        return { backend: s3Backend };
      }
      expect(
        JSON.parse(
          await readFile(join(work as string, "backend.tf.json"), "utf8"),
        ),
      ).toMatchObject({
        terraform: { backend: { s3: { use_lockfile: true } } },
      });
    }
    return null;
  });
  expect(await test.execute()).toBe("succeeded");
  const calls = await test.calls();
  expect(calls[3]).toMatchObject({ http: true, s3: true, aws: true });
  expect(calls[3]?.args).toEqual([
    "init",
    "-migrate-state",
    "-force-copy",
    "-input=false",
    "-no-color",
    "-lockfile=readonly",
  ]);
  expect(
    test.reports.filter((report) => report.path !== "output").slice(-3),
  ).toEqual([
    { path: "migration", body: { phase: "prepare" } },
    { path: "migration", body: { phase: "complete" } },
    { path: "result", body: { status: "succeeded" } },
  ]);
  expect(await stat(work as string).catch(() => null)).toBeNull();
});

it.each([
  "migration-failure",
  "prepare-invalid",
  "prepare-failure",
  "complete-failure",
])("never succeeds or replans after %s", async (behavior) => {
  const test = await fixture("platform-apply", behavior);
  if (behavior !== "migration-failure") {
    const original = test.report.getMockImplementation();
    if (!original) throw new Error("Missing mock implementation");
    test.report.mockImplementation(async (path, body) => {
      if (path === "migration") {
        const phase = (body as { phase: string }).phase;
        if (behavior === `${phase}-failure`) throw new Error(secret);
        if (behavior === "prepare-invalid")
          return {
            backend: {
              ...s3Backend,
              descriptor: {
                ...s3Backend.descriptor,
                endpoint: "https://attacker.invalid",
              },
            },
          };
      }
      return original(path, body);
    });
  }
  expect(await test.execute()).toBe("failed");
  expect(test.reports.at(-1)?.body).toEqual({
    status: "failed",
    errorCode: "state_failed",
  });
  expect(
    (await test.calls()).filter((call) => call.args[0] === "apply"),
  ).toHaveLength(1);
  expect((await test.calls()).some((call) => call.args[0] === "plan")).toBe(
    false,
  );
  expect(
    test.reports.some(
      (entry) => (entry.body as { status?: string }).status === "succeeded",
    ),
  ).toBe(false);
});

it.each([
  "kind",
  "bucket",
  "endpoint",
  "region",
  "key",
  "useLockfile",
  "credentials",
  "extra",
])("rejects malformed S3 %s before engine execution", async (field) => {
  const test = await fixture("platform-apply");
  const backend = structuredClone(s3Backend) as unknown as Record<
    string,
    unknown
  >;
  if (["kind", "credentials"].includes(field)) backend[field] = "invalid";
  else if (field === "extra") backend.extra = true;
  else
    (backend.descriptor as Record<string, unknown>)[field] =
      field === "useLockfile" ? false : "";
  test.input.backend = backend;
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toEqual([]);
  expect(test.reports.at(-1)?.body).toEqual({
    status: "failed",
    errorCode: "state_failed",
  });
});

it.each(["recovery-received", "recovery-success-exit"])(
  "uploads valid recovery before failure and cleans only after hash receipt (%s)",
  async (behavior) => {
    const test = await fixture("platform-apply", behavior);
    const original = test.report.getMockImplementation();
    if (!original) throw new Error("Missing mock implementation");
    test.report.mockImplementation(async (path, body) => {
      if (path === "recovery") {
        const work = (await test.calls())[0]?.work as string;
        expect(await readFile(join(work, "errored.tfstate"), "utf8")).toBe(
          recovery,
        );
        expect(body).toEqual({
          data: Buffer.from(recovery).toString("base64"),
          sha256: digest(recovery),
        });
        expect(test.reports.some((entry) => entry.path === "result")).toBe(
          false,
        );
      }
      return original(path, body);
    });
    expect(await test.execute()).toBe("failed");
    expect(
      test.reports.filter((report) => report.path !== "output").slice(-2),
    ).toEqual([
      {
        path: "recovery",
        body: {
          data: Buffer.from(recovery).toString("base64"),
          sha256: digest(recovery),
        },
      },
      { path: "result", body: { status: "failed", errorCode: "state_failed" } },
    ]);
    expect(
      await stat((await test.calls())[0]?.work as string).catch(() => null),
    ).toBeNull();
    expect(test.reports.some((entry) => entry.path === "migration")).toBe(
      false,
    );
    expect(
      JSON.stringify([test.output.mock.calls, test.errors.mock.calls]),
    ).not.toContain(secret);
  },
);

it.each([
  "recovery-wrong-receipt",
  "recovery-upload-failure",
  "recovery-oversized",
])(
  "retains private state on %s without success or apply retry",
  async (behavior) => {
    const test = await fixture("platform-apply", behavior);
    expect(await test.execute()).toBe("failed");
    const calls = await test.calls();
    const work = calls[0]?.work as string;
    directories.push(work);
    expect(await readdir(work)).toEqual(["errored.tfstate"]);
    expect((await stat(join(work, "errored.tfstate"))).mode & 0o777).toBe(
      0o600,
    );
    expect(calls.filter((call) => call.args[0] === "apply")).toHaveLength(1);
    expect(test.reports.at(-1)?.body).toEqual({
      status: "failed",
      errorCode: "state_failed",
    });
    if (behavior === "recovery-oversized")
      expect(test.reports.some((entry) => entry.path === "recovery")).toBe(
        false,
      );
  },
);

it("accepts only specifically validated no-kind legacy bootstrap", async () => {
  const test = await fixture("platform-apply");
  delete (test.input.backend as Record<string, unknown>).kind;
  expect(await test.execute()).toBe("succeeded");
  expect((await test.calls())[3]?.args).toContain("-migrate-state");
});

it.each(["accessKeyId", "secretAccessKey"])(
  "rejects control characters in S3 %s",
  async (field) => {
    const test = await fixture("platform-apply");
    const backend = structuredClone(s3Backend);
    backend.credentials[field as keyof typeof backend.credentials] =
      "unsafe\nvalue";
    test.input.backend = backend;
    expect(await test.execute()).toBe("failed");
    expect(await test.calls()).toEqual([]);
  },
);

it.each(["version", "lineage", "serial", "resources"])(
  "retains recovery with invalid %s without uploading it",
  async (field) => {
    const test = await fixture("platform-apply", `recovery-invalid-${field}`);
    expect(await test.execute()).toBe("failed");
    const work = (await test.calls())[0]?.work as string;
    directories.push(work);
    expect(await readdir(work)).toEqual(["errored.tfstate"]);
    expect(test.reports.some((entry) => entry.path === "recovery")).toBe(false);
    expect(test.reports.at(-1)?.body).toEqual({
      status: "failed",
      errorCode: "state_failed",
    });
  },
);

it.each(["migration-recovery", "recovery-timeout"])(
  "durably reports recovery from %s before terminal failure",
  async (behavior) => {
    const test = await fixture("platform-apply", behavior);
    expect(
      await test.execute(behavior === "recovery-timeout" ? 2000 : undefined),
    ).toBe("failed");
    expect(
      test.reports.filter((report) => report.path !== "output").slice(-2),
    ).toEqual([
      {
        path: "recovery",
        body: {
          data: Buffer.from(recovery).toString("base64"),
          sha256: digest(recovery),
        },
      },
      { path: "result", body: { status: "failed", errorCode: "state_failed" } },
    ]);
    expect(
      await stat((await test.calls())[0]?.work as string).catch(() => null),
    ).toBeNull();
    expect(
      test.reports.some(
        (entry) =>
          entry.path === "migration" &&
          (entry.body as { phase: string }).phase === "complete",
      ),
    ).toBe(false);
  },
);

it("retains only private recovery state when the remote backend cannot persist it", async () => {
  const test = await fixture("platform-apply", "state-failure");
  expect(await test.execute()).toBe("failed");
  const work = (await test.calls())[0]?.work as string;
  expect(work).toBeTypeOf("string");
  directories.push(work);
  expect(await readdir(work)).toEqual(["errored.tfstate"]);
  expect((await stat(join(work, "errored.tfstate"))).mode & 0o777).toBe(0o600);
  expect(test.reports.at(-1)?.body).toEqual({
    status: "failed",
    errorCode: "state_failed",
  });
});

it("times out apply once, without retry or replan", async () => {
  const test = await fixture("platform-apply", "timeout");
  expect(await test.execute(2000)).toBe("failed");
  const calls = await test.calls();
  expect(calls.map((call) => call.args[0])).toEqual([
    "init",
    "validate",
    "apply",
  ]);
  expect(test.reports.at(-1)?.body).toEqual({
    status: "failed",
    errorCode: "timed_out",
  });
  expect(await stat(calls[0]?.work as string).catch(() => null)).toBeNull();
});

it.each([
  "terraform.tfstate",
  "terraform.tfstate.backup",
  "nested/errored.tfstate",
  ".terraform/terraform.tfstate",
])("refuses packaged state %s", async (path) => {
  const test = await fixture("platform-apply");
  const target = join(test.root, "accelerator", path);
  await mkdir(join(target, ".."), { recursive: true });
  await writeFile(target, secret);
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toEqual([]);
});

it("authenticates broker requests without forwarding credentials in bodies or accepting redirects", async () => {
  const test = await fixture("platform-apply");
  const fetchMock = vi.fn(async (url: string, request: RequestInit) => {
    expect(url.startsWith(`${brokerOrigin}/api/runner/`)).toBe(true);
    expect(request.redirect).toBe("error");
    expect(request.method).toBe("POST");
    expect(request.headers).toMatchObject({
      Authorization: `Bearer ${ticket}`,
    });
    expect(request.body).not.toContain(ticket);
    const response = await test.report(
      url.slice(`${brokerOrigin}/api/runner/`.length),
      JSON.parse(request.body as string),
    );
    return response === null
      ? new Response(null, { status: 204 })
      : new Response(JSON.stringify(response), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  expect(
    await runWorker({ root: test.root, id: "run-id", ticket, brokerOrigin }),
  ).toBe("succeeded");
  expect(fetchMock).toHaveBeenCalledTimes(12);
});

it.each(["platform", "application"] as const)(
  "authenticates %s worker callbacks only to the exact production broker",
  async (broker) => {
    const test = await fixture(
      "platform-plan",
      "success",
      productionBrokerOrigin,
    );
    if (broker === "application") applicationInput(test);
    const request = vi.fn(async (url: string, init: RequestInit) => {
      const prefix = `${productionBrokerOrigin}/api/${broker === "application" ? "application-runner" : "runner"}/`;
      expect(url.startsWith(prefix)).toBe(true);
      expect(init.redirect).toBe("error");
      expect(init.headers).toMatchObject({ Authorization: `Bearer ${ticket}` });
      const response = await test.report(
        url.slice(prefix.length),
        JSON.parse(init.body as string),
      );
      return response === null
        ? new Response(null, { status: 204 })
        : Response.json(response);
    });
    vi.stubGlobal("fetch", request);
    expect(
      await runWorker({
        root: test.root,
        id: "run-id",
        ticket,
        brokerOrigin: productionBrokerOrigin,
        broker,
      }),
    ).toBe("succeeded");
    expect(request).toHaveBeenCalled();
  },
);

it("refuses an untrusted broker origin before any network or engine execution", async () => {
  const test = await fixture("platform-apply");
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  expect(
    await runWorker({
      root: test.root,
      id: "run-id",
      ticket,
      brokerOrigin: "https://attacker.invalid",
    }),
  ).toBe("failed");
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await test.calls()).toEqual([]);
});

async function executionManifest(test: Awaited<ReturnType<typeof fixture>>) {
  const profiles = [];
  for (const profile of applicationExecutionProfiles.filter(
    (p) => p.status === "supported",
  )) {
    const sourcePath =
      profile.revision === applicationExecutionCurrentRevision
        ? "application-src"
        : `application-sources/${profile.revision}`;
    if (sourcePath !== "application-src")
      await cp(
        join(test.root, "application-src"),
        join(test.root, sourcePath),
        { recursive: true },
      );
    await writeFile(
      join(test.root, sourcePath, "application/root-marker"),
      profile.revision,
    );
    profiles.push({
      ...profile,
      sourcePath,
      payloadSha256: await applicationSourcePayloadSha256(
        join(test.root, sourcePath),
      ),
    });
  }
  await writeFile(
    join(test.root, "application-execution.json"),
    JSON.stringify({ schemaVersion: 1, profiles }),
  );
  return profiles;
}
it.each(applicationExecutionProfiles.filter((p) => p.status === "supported"))(
  "uses the current patched worker with immutable source $revision",
  async (profile) => {
    const test = await fixture();
    applicationInput(test);
    await executionManifest(test);
    test.input.acceleratorCommit = profile.revision;
    expect(await test.execute()).toBe("succeeded");
    for (const call of await test.calls())
      expect(call.rootMarker).toBe(profile.revision);
  },
);
it("rejects tampered historical payloads before engine or credential materialization", async () => {
  const test = await fixture();
  applicationInput(test);
  const profiles = await executionManifest(test);
  await writeFile(
    join(test.root, firstProfile(profiles).sourcePath, "application/main.tf"),
    "tampered",
  );
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toEqual([]);
});
it("does not fall back from a withdrawn execution profile to current source", async () => {
  const test = await fixture();
  applicationInput(test);
  const profiles = await executionManifest(test);
  firstProfile(profiles).status = "withdrawn";
  await writeFile(
    join(test.root, "application-execution.json"),
    JSON.stringify({ schemaVersion: 1, profiles }),
  );
  test.input.acceleratorCommit = firstProfile(profiles).revision;
  expect(await test.execute()).toBe("failed");
  expect(await test.calls()).toEqual([]);
});

function firstProfile<T>(profiles: T[]): T {
  const first = profiles[0];
  if (!first) throw new Error("missing fixture profile");
  return first;
}

it.each(["application", "platform"])(
  "projects native %s upgrade risk without raw resource data",
  async (broker) => {
    const test = await fixture("platform-plan", "upgrade-risk");
    if (broker === "application") {
      applicationInput(test);
      test.input.application = {
        ...applicationBinding,
        applicationUpgradeId: "33333333-3333-4333-8333-333333333333",
      };
    } else test.input.assessApplicationDependencies = true;
    expect(await test.execute()).toBe("succeeded");
    const artifact = test.reports.find((report) => report.path === "artifact")
      ?.body as {
      summary: {
        upgradeSafety?: { classification: string };
        platformImpact?: { classification: string };
      };
    };
    expect(
      (broker === "application"
        ? artifact.summary.upgradeSafety
        : artifact.summary.platformImpact
      )?.classification,
    ).toBe(broker === "application" ? "blocked" : "sensitive");
    expect(JSON.stringify(artifact.summary)).not.toMatch(
      /private-address|private-before|private-after/,
    );
  },
);

it.each(["application-plan", "platform-apply", "initial-plan-only"])(
  "rejects dependency-impact capability on %s before engine access",
  async (mode) => {
    const test = await fixture(mode);
    if (mode === "application-plan") applicationInput(test);
    test.input.assessApplicationDependencies = true;
    expect(await test.execute()).toBe("failed");
    expect(await test.calls()).toEqual([]);
  },
);

it.each(["drift", "destroy"] as const)(
  "keeps upgraded %s bound to its snapshot without applying standard-upgrade restrictions",
  async (purpose) => {
    const test = await fixture(
      "platform-plan",
      purpose === "destroy" ? "destroy" : "success",
    );
    applicationInput(test);
    test.input.application = {
      ...applicationBinding,
      applicationUpgradeId: "33333333-3333-4333-8333-333333333333",
      purpose,
    };
    expect(await test.execute()).toBe("succeeded");
    const artifact = test.reports.find((r) => r.path === "artifact")?.body as {
      summary: Record<string, unknown>;
    };
    expect(artifact.summary.upgradeSafety).toBeUndefined();
    expect((await test.calls()).some((call) => call.args[0] === "apply")).toBe(
      false,
    );
  },
);

it("rejects Application JSON metadata that does not match the broker's HCL payload before running any command", async () => {
  const test = await fixture();
  applicationInput(test);
  test.input.variables = {
    ...(test.input.variables as object),
    application: {
      instance_id: applicationBinding.instanceId,
      owner_email: "foreign@example.com",
      role_assignments: [],
    },
  };
  expect(await test.execute()).toBe("failed");
  expect(test.reports.at(-1)).toMatchObject({
    path: "result",
    body: { status: "failed", errorCode: "input_invalid" },
  });
  expect(await test.calls()).toEqual([]);
});
