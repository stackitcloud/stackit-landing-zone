import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmod,
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  applicationExecutionCurrentRevision,
  applicationExecutionProfiles,
  applicationMvpAcceleratorCommit,
  platformFirewallImage,
  platformUpgradeAcceleratorCommit,
} from "@lzc/contracts";
import {
  applicationSourcePayloadSha256,
  retirementAdapterCommit,
  retirementProviderLockSha256,
} from "@lzc/contracts/recovery";
import { afterEach, expect, it, vi } from "vitest";
import { CloudFoundryPlanRunner } from "../apps/api/src/plans/cloud-foundry.js";
import { approvableSummary } from "../apps/api/src/plans/execution.js";
import { fingerprint, LocalPlanRunner } from "../apps/api/src/plans/local.js";
import { summarizePlan } from "../apps/worker/src/plans/summary.js";

// Package inspection copies/hashes the real Node runtime and invokes several
// engine probes. Budget the complete test above each unchanged 10s probe limit,
// including filesystem/process contention in the parallel hosted unit suite.
vi.setConfig({ testTimeout: 30_000 });

const id = "11111111-2222-4333-8444-555555555555";
const ticket = "t".repeat(43);
const origin = "http://127.0.0.1:3000";
const directories: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});

async function fixture(
  version = "1.12.6",
  live = false,
  broker: "platform" | "application" = "platform",
) {
  const directory = await mkdtemp(join(tmpdir(), "lzc-local-runner-test-"));
  directories.push(directory);
  const root = join(directory, "package");
  const jobs = join(directory, "jobs");
  for (const path of [
    "accelerator",
    "application-src/application",
    "application-src/modules/landing-zone",
    "apps/worker/dist",
    "packages/contracts/dist",
    "providers",
    "tools",
    "runtime/bin",
    "node_modules/zod",
  ])
    await mkdir(join(root, path), { recursive: true });
  await chmod(root, 0o700);
  await copyFile(process.execPath, join(root, "runtime/bin/node"));
  await writeFile(join(root, "package.json"), "{}");
  for (const path of ["runner.tfrc", "package-lock.json"])
    await writeFile(join(root, path), "fixture");
  await writeFile(
    join(root, "run-plan.sh"),
    'test "$1:$2" = initializing:initial-plan-only\n',
  );
  await writeFile(
    join(root, "tools/tofu"),
    `#!/bin/sh\nif [ "$1" = show ]; then printf 'resource "stackit_project" "example" { name = "Example" password = (sensitive value) }'; exit 0; fi\nexec ${JSON.stringify(process.execPath)} -e 'console.log(JSON.stringify({terraform_version:${JSON.stringify(version)}}));'\n`,
    { mode: 0o700 },
  );
  await writeFile(
    join(root, "apps/worker/dist/main.js"),
    `const fs = require("node:fs"); fs.writeFileSync("result.json", JSON.stringify({keys:Object.keys(process.env).sort(), origin:process.env.LZC_BROKER_ORIGIN, local:process.env.LZC_LOCAL_RUNNER, root:process.env.LZC_RUNNER_PACKAGE_ROOT, broker:process.env.LZC_RUNNER_BROKER, ticketValid:/^[A-Za-z0-9_-]{43}$/.test(process.env.LZC_RUN_TICKET)})); ${live ? "setInterval(() => {}, 1000);" : ""}`,
  );
  const runner = await LocalPlanRunner.open(root, jobs, broker);
  return { root: await realpath(root), jobs: await realpath(jobs), runner };
}

it("binds the explicit platform upgrade source into the package identity and rejects unknown sources", async () => {
  const { root, jobs, runner } = await fixture();
  const upgrade = "9e7fb46c329aca32e878ce1f0ea3b944ea240354";
  expect(runner.supportsAccelerator(upgrade)).toBe(false);
  await writeFile(
    join(root, "platform-source.json"),
    JSON.stringify({ schemaVersion: 1, acceleratorCommit: upgrade }),
  );
  const upgraded = await LocalPlanRunner.open(root, jobs);
  expect(upgraded.supportsAccelerator(upgrade)).toBe(true);
  expect(upgraded.packageId).not.toBe(runner.packageId);
  expect(runner.supportsArtifact(upgraded.packageId)).toBe(false);
  await writeFile(
    join(root, "platform-source.json"),
    JSON.stringify({ schemaVersion: 1, acceleratorCommit: "a".repeat(40) }),
  );
  await expect(LocalPlanRunner.open(root, jobs)).rejects.toThrow();
});

it("requires the current pinned source to enable an image-free package", async () => {
  const { root, jobs, runner } = await fixture();
  const path = join(root, "platform-source.json");
  const metadata = {
    schemaVersion: 1,
    acceleratorCommit: platformUpgradeAcceleratorCommit,
    firewallImageDelivery: "on-demand-v1",
  };
  await writeFile(path, JSON.stringify(metadata));
  await expect(LocalPlanRunner.open(root, jobs)).rejects.toThrow(
    "Unsupported on-demand",
  );
  await writeFile(
    path,
    JSON.stringify({
      ...metadata,
      firewallImageSha256: platformFirewallImage.sha256,
    }),
  );
  const slim = await LocalPlanRunner.open(root, jobs);
  expect(slim.firewallPlansEnabled).toBe(true);
  expect(slim.packageId).not.toBe(runner.packageId);
  const retained = {
    inspectionId: slim.packageId,
    engineVersion: "1.12.6" as const,
    firewallImageSha256: platformFirewallImage.sha256,
  };
  expect(
    (await LocalPlanRunner.open(root, jobs, "platform", retained)).packageId,
  ).toBe(slim.packageId);
  await expect(
    LocalPlanRunner.open(root, jobs, "platform", {
      ...retained,
      firewallImageSha256: "f".repeat(64),
    }),
  ).rejects.toThrow();
});

it("does not advertise firewall plans without the actual checksum-verified packaged image", async () => {
  const { root, jobs, runner } = await fixture();
  expect(runner.firewallPlansEnabled).toBe(false);
  await writeFile(
    join(root, "platform-source.json"),
    JSON.stringify({
      schemaVersion: 1,
      acceleratorCommit: "a256f6896d11134fdc351786f1be5eba4e56b2e2",
      firewallImageSha256: platformFirewallImage.sha256,
    }),
  );
  await expect(LocalPlanRunner.open(root, jobs)).rejects.toThrow("ENOENT");
  await writeFile(
    join(root, "accelerator/firewall-image.qcow2"),
    "not-the-verified-image",
  );
  await expect(LocalPlanRunner.open(root, jobs)).rejects.toThrow(
    "checksum mismatch",
  );
});

it.runIf(Boolean(process.env.LZC_FIREWALL_IMAGE_PACKAGE))(
  "advertises firewall plans only from the actual immutable verified image package",
  async () => {
    const directory = await mkdtemp(join(tmpdir(), "lzc-firewall-package-"));
    directories.push(directory);
    const runner = await LocalPlanRunner.open(
      process.env.LZC_FIREWALL_IMAGE_PACKAGE as string,
      join(directory, "jobs"),
    );
    expect(runner.firewallPlansEnabled).toBe(true);
  },
  60000,
);

it.each(["platform", "application"] as const)(
  "records a stable $0 package identity before launching a private minimal-env worker",
  async (broker) => {
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "must-not-inherit");
    vi.stubEnv("LZC_RUNNER_CF_PASSWORD", "must-not-inherit");
    const { root, jobs, runner } = await fixture("1.12.6", false, broker);
    const recorded = vi.fn(async (appId: string, identity: string) => {
      expect(appId).toBe(id);
      expect(identity).toMatch(/^[a-f0-9-]{36}$/);
      await expect(readFile(join(jobs, id, "result.json"))).rejects.toThrow();
    });
    await runner.start(id, ticket, origin, recorded);
    await vi.waitFor(
      async () => {
        const result = JSON.parse(
          await readFile(join(jobs, id, "result.json"), "utf8"),
        );
        expect(result).toMatchObject({
          origin,
          local: "true",
          root,
          ticketValid: true,
          broker,
        });
        expect(result.keys).not.toContain("AWS_SECRET_ACCESS_KEY");
        expect(result.keys).not.toContain("LZC_RUNNER_CF_PASSWORD");
      },
      { timeout: 4000 },
    );
    expect(recorded).toHaveBeenCalledOnce();
    await runner.remove(id, id);
    await expect(readFile(join(jobs, id, "result.json"))).rejects.toThrow();
  },
);

it("qualifies new Application source metadata without relabeling legacy packages", async () => {
  const {
    root,
    jobs,
    runner: legacy,
  } = await fixture("1.12.6", false, "application");
  expect(legacy.acceleratorCommit).toBe(
    "c4b43c36af198985980b17626c48d357795e3fbd",
  );
  await writeFile(
    join(root, "application-source.json"),
    JSON.stringify({
      schemaVersion: 1,
      acceleratorCommit: applicationMvpAcceleratorCommit,
    }),
    { mode: 0o600 },
  );
  const runner = await LocalPlanRunner.open(root, jobs, "application");
  expect(runner.acceleratorCommit).toBe(applicationMvpAcceleratorCommit);
  expect(runner.supportsAccelerator(applicationMvpAcceleratorCommit)).toBe(
    true,
  );
  expect(runner.supportsAccelerator(legacy.acceleratorCommit)).toBe(false);
  expect(runner.packageId).not.toBe(legacy.packageId);
  await writeFile(join(root, "application-source.json"), "{}");
  await expect(
    LocalPlanRunner.open(root, jobs, "application"),
  ).rejects.toThrow();
  const recorded = vi.fn(async () => {});
  await expect(runner.start(id, ticket, origin, recorded)).rejects.toThrow(
    "Local runner package changed",
  );
  expect(recorded).not.toHaveBeenCalled();
});

it("includes application sources and sibling modules in the immutable package identity", async () => {
  const { root, runner } = await fixture("1.12.6", false, "application");
  await writeFile(
    join(root, "application-src/modules/landing-zone/main.tf"),
    "changed",
  );
  const recorded = vi.fn(async () => {});
  await expect(runner.start(id, ticket, origin, recorded)).rejects.toThrow(
    "Local runner package changed",
  );
  expect(recorded).not.toHaveBeenCalled();
});

it.each(["platform", "application"] as const)(
  "reads only owned %s live logs and redacts nested credentials without exposing other jobs",
  async (broker) => {
    const { jobs, runner } = await fixture("1.12.6", true, broker);
    await runner.start(id, ticket, origin, async () => {});
    const container = join(jobs, id, "lzc-runner-fixture");
    const work =
      broker === "application" ? join(container, "application") : container;
    await mkdir(work, { mode: 0o700, recursive: true });
    await writeFile(
      join(work, "credential.json"),
      JSON.stringify({
        credentials: { privateKey: "test-private-credential" },
      }),
    );
    await writeFile(
      join(work, "plan.log"),
      "module.management.stackit_project.example: Refreshing state...\ntest-private-credential\n",
    );
    try {
      const result = await runner.output(id, id);
      expect(result.text).toContain("Refreshing state...");
      expect(result.text).not.toContain("test-private-credential");
      expect(result.text).toContain("(sensitive value)");
      expect(
        await runner.output(
          "22222222-2222-4333-8444-555555555555",
          "22222222-2222-4333-8444-555555555555",
        ),
      ).toMatchObject({ text: "" });
    } finally {
      await runner.remove(id, id);
    }
  },
);

it("reads a bounded masked completion report after restart without reviving the worker", async () => {
  const { jobs, runner } = await fixture("1.12.6", false, "application");
  await mkdir(join(jobs, id), { mode: 0o700 });
  const output = {
    text: "$ tofu apply\n(sensitive value)\n",
    truncated: false,
  };
  const path = join(jobs, id, "completion-report.json");
  await writeFile(
    path,
    JSON.stringify({
      schemaVersion: 1,
      executionSucceeded: true,
      errorCode: "apply_failed",
      output,
    }),
    { mode: 0o600 },
  );
  expect(await runner.output(id, id)).toEqual({ ...output, kind: "live" });
  await expect(
    runner.output(id, "22222222-2222-4333-8444-555555555555"),
  ).rejects.toThrow("identity mismatch");
  await writeFile(path, JSON.stringify({ schemaVersion: 1, output }));
  await expect(runner.output(id, id)).rejects.toThrow();
});

it("reads an exact saved plan without planning/applying or inherited credentials and cleans inspection files", async () => {
  const { jobs, runner } = await fixture();
  let identity = "";
  await runner.start(id, ticket, origin, async (_appId, value) => {
    identity = value;
  });
  const bytes = Buffer.from("saved-plan");
  const saved = {
    bytes,
    identity,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  const result = await runner.output(id, id, saved);
  expect(result.kind).toBe("saved-plan");
  expect(result.text).toContain('name = "Example"');
  expect(result.text).toContain("(sensitive value)");
  expect(
    (await readdir(jobs)).some((name) => name.startsWith("inspect-")),
  ).toBe(false);
  await expect(
    runner.output(id, id, { ...saved, sha256: "0".repeat(64) }),
  ).rejects.toThrow("artifact invalid");
  await expect(
    runner.output(id, id, { ...saved, identity: id }),
  ).rejects.toThrow("artifact invalid");
  await expect(runner.output("../escape", id, saved)).rejects.toThrow();
  await runner.remove(id, id);
});

it("inspects saved plans without duplicating immutable firewall image payloads", async () => {
  const { root, jobs } = await fixture();
  const image = join(root, "accelerator/firewall-image.qcow2");
  await writeFile(image, "original immutable public image");
  await writeFile(join(root, "accelerator/main.tf"), "terraform {}\n");
  await writeFile(
    join(root, "run-plan.sh"),
    'test "$1:$2" = initializing:initial-plan-only\ntest -f main.tf\ntest ! -e firewall-image.qcow2\n',
  );
  await writeFile(
    join(root, "tools/tofu"),
    '#!/bin/sh\nif [ "$1" = show ]; then echo \'{"format_version":"1.0","resource_changes":[]}\'; else echo \'{"terraform_version":"1.12.6"}\'; fi\n',
    { mode: 0o700 },
  );
  const runner = await LocalPlanRunner.open(root, jobs);
  const bytes = Buffer.from("saved-plan");
  expect(
    await runner.preview({
      bytes,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      identity: runner.packageId,
    }),
  ).toEqual({ format_version: "1.0", resource_changes: [] });
  expect(await readFile(image, "utf8")).toBe("original immutable public image");
  expect((await LocalPlanRunner.open(root, jobs)).packageId).toBe(
    runner.packageId,
  );
  expect(
    (await readdir(jobs)).some((name) => name.startsWith("inspect-")),
  ).toBe(false);
});

it("inspects retirement artifacts with their qualified source and exact provider lock, including through CF and output caching", async () => {
  const { root, jobs } = await fixture();
  const source = join(root, "retirement-src");
  await mkdir(source);
  const repo = fileURLToPath(new URL("../../../", import.meta.url));
  const archive = execFileSync("git", [
    "-C",
    repo,
    "archive",
    retirementAdapterCommit,
    "src/retirement",
    "src/modules/governance",
  ]);
  execFileSync("tar", ["-x", "--strip-components=1", "-C", source], {
    input: archive,
  });
  await writeFile(
    join(root, "retirement-source.json"),
    JSON.stringify({
      schemaVersion: 1,
      revision: retirementAdapterCommit,
      providerLockSha256: retirementProviderLockSha256,
      payloadSha256: await applicationSourcePayloadSha256(source),
    }),
  );
  await writeFile(join(root, "accelerator/platform-context"), "platform");
  const platformLock = "platform-specific-lock";
  await writeFile(join(root, "accelerator/.terraform.lock.hcl"), platformLock);
  await copyFile(
    fileURLToPath(
      new URL("../../deploy/runner/application.lock.hcl", import.meta.url),
    ),
    join(root, "application-src/application/.terraform.lock.hcl"),
  );
  const profiles = [];
  for (const profile of applicationExecutionProfiles.filter(
    (p) => p.status === "supported",
  )) {
    const sourcePath =
      profile.revision === applicationExecutionCurrentRevision
        ? "application-src"
        : `application-sources/${profile.revision}`;
    if (sourcePath !== "application-src")
      await cp(join(root, "application-src"), join(root, sourcePath), {
        recursive: true,
      });
    await writeFile(
      join(root, sourcePath, "application/application-context"),
      profile.revision,
    );
    profiles.push({
      ...profile,
      sourcePath,
      payloadSha256: await applicationSourcePayloadSha256(
        join(root, sourcePath),
      ),
    });
  }
  await writeFile(
    join(root, "application-execution.json"),
    JSON.stringify({ schemaVersion: 1, profiles }),
  );
  await writeFile(
    join(root, "run-plan.sh"),
    `test "$1:$2" = initializing:initial-plan-only\nif [ -f application-context ]; then test -f .terraform.lock.hcl; elif [ -d ../modules/governance ]; then test "$(sha256sum .terraform.lock.hcl | cut -d' ' -f1)" = '${retirementProviderLockSha256}'; else test -f platform-context; fi\n`,
  );
  await writeFile(
    join(root, "tools/tofu"),
    '#!/bin/sh\nif [ "$1" = version ]; then echo \'{"terraform_version":"1.12.6"}\'; elif [ -f application-context ]; then printf \'{"format_version":"1.0","fixtureContext":"application","revision":"\'; cat application-context; printf \'"}\'; elif [ -d ../modules/governance ]; then echo \'{"format_version":"1.0","fixtureContext":"retirement"}\'; else echo \'{"format_version":"1.0","fixtureContext":"platform"}\'; fi\n',
    { mode: 0o700 },
  );
  const runner = await LocalPlanRunner.open(root, jobs);
  const bytes = Buffer.from("saved-plan");
  const saved = {
    bytes,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    identity: runner.packageId,
  };
  expect(await runner.preview(saved)).toMatchObject({
    fixtureContext: "platform",
  });
  expect(
    await runner.preview({
      ...saved,
      retirement: {
        phase: "private_workloads",
        sourceRevision: runner.acceleratorCommit,
        providerLockSha256: createHash("sha256")
          .update(platformLock)
          .digest("hex"),
      },
    }),
  ).toMatchObject({ fixtureContext: "platform" });
  for (const profile of profiles.filter((p) => p.maintenanceEnabled)) {
    const retirement = {
      phase: "remove_application" as const,
      sourceRevision: profile.revision,
      providerLockSha256: profile.providerLockSha256,
    };
    expect(await runner.preview({ ...saved, retirement })).toMatchObject({
      fixtureContext: "application",
      revision: profile.revision,
    });
    await expect(
      runner.preview({
        ...saved,
        retirement: { ...retirement, providerLockSha256: "0".repeat(64) },
      }),
    ).rejects.toMatchObject({ reason: "integrity" });
  }
  for (const phase of ["remove_projects", "finalize_folders"] as const) {
    const retirement = {
      phase,
      sourceRevision: retirementAdapterCommit,
      providerLockSha256: retirementProviderLockSha256,
    };
    expect(await runner.preview({ ...saved, retirement })).toMatchObject({
      fixtureContext: "retirement",
    });
    await expect(
      runner.preview({
        ...saved,
        retirement: { ...retirement, providerLockSha256: "0".repeat(64) },
      }),
    ).rejects.toMatchObject({ reason: "integrity" });
    await expect(
      runner.preview({
        ...saved,
        retirement: { ...retirement, sourceRevision: "0".repeat(40) },
      }),
    ).rejects.toMatchObject({ reason: "integrity" });
    const cf = new CloudFoundryPlanRunner({
      username: "public-fixture",
      password: "unused",
      spaceId: id,
      templateId: id,
      dropletId: id,
      inspection: runner,
    });
    expect(
      await cf.preview!({ ...saved, identity: id, retirement }),
    ).toMatchObject({ fixtureContext: "retirement" });
    expect((await runner.output(id, id, saved)).text).toContain('"platform"');
    expect(
      (await runner.output(id, id, { ...saved, retirement })).text,
    ).toContain('"retirement"');
  }
  expect(await fingerprint(root)).toBe(runner.packageId);
  expect(
    (await readdir(jobs)).some((name) => name.startsWith("inspect-")),
  ).toBe(false);
});

it.each([
  ["integrity", "integrity"],
  ["prepare", "prepare"],
  ["init", "initialize"],
  ["providers", "providers"],
  ["show", "render"],
  ["json", "json"],
  ["schema", "schema"],
])(
  "classifies %s inspection failures without returning private native errors",
  async (stage, reason) => {
    const { root, jobs } = await fixture();
    if (["init", "providers"].includes(stage))
      await writeFile(
        join(root, "run-plan.sh"),
        stage === "providers"
          ? 'printf "Failed to load plugin schemas PRIVATE_INSPECTION_SENTINEL" > init.log\nexit 1\n'
          : "printf PRIVATE_INSPECTION_SENTINEL >&2\nexit 1\n",
      );
    if (["show", "schema", "json"].includes(stage))
      await writeFile(
        join(root, "tools/tofu"),
        `#!/bin/sh\nif [ "$1" = show ]; then printf '${stage === "schema" ? "Unsupported attribute " : ""}PRIVATE_INSPECTION_SENTINEL' ${stage === "json" ? "" : ">&2"}; exit ${stage === "json" ? 0 : 1}; fi\necho '{"terraform_version":"1.12.6"}'\n`,
        { mode: 0o700 },
      );
    const runner = await LocalPlanRunner.open(root, jobs);
    if (stage === "integrity")
      await writeFile(join(root, "package.json"), '{"changed":true}');
    if (stage === "prepare") await rm(jobs, { recursive: true });
    const bytes = Buffer.from("saved-plan");
    const result = await runner
      .preview({
        bytes,
        identity: runner.packageId,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      })
      .catch((error) => error);
    expect(result).toMatchObject({
      message: "Plan output unavailable",
      reason,
    });
    expect(String(result)).not.toContain("PRIVATE_INSPECTION_SENTINEL");
    if (!(result instanceof Error))
      throw new Error("Expected bounded inspection error");
    expect(result.cause).toBeUndefined();
    if (stage !== "prepare")
      expect(
        (await readdir(jobs)).some((name) => name.startsWith("inspect-")),
      ).toBe(false);
  },
);

it.runIf(Boolean(process.env.LZC_TEST_TOFU_BIN))(
  "shows a real saved plan whose source read an image file without copying that image",
  async () => {
    const { root, jobs } = await fixture();
    const source = join(root, "accelerator");
    const engine = join(root, "tools/tofu");
    await copyFile(process.env.LZC_TEST_TOFU_BIN as string, engine);
    await chmod(engine, 0o700);
    await writeFile(
      join(source, "firewall-image.qcow2"),
      "public-image-fixture",
    );
    await writeFile(
      join(source, "main.tf.json"),
      JSON.stringify({
        resource: {
          terraform_data: {
            image: { input: '${file("${path.module}/firewall-image.qcow2")}' },
          },
        },
      }),
    );
    const planFile = join(jobs, "native-inspection.plan");
    const env = { PATH: "/usr/bin:/bin", HOME: jobs, CHECKPOINT_DISABLE: "1" };
    for (const args of [
      ["init", "-backend=false", "-input=false", "-no-color"],
      ["plan", "-input=false", "-no-color", `-out=${planFile}`],
    ])
      await promisify(execFile)(engine, args, {
        cwd: source,
        env,
        timeout: 30000,
      });
    await writeFile(
      join(root, "run-plan.sh"),
      'test "$1:$2" = initializing:initial-plan-only\ntest ! -e firewall-image.qcow2\nexec tofu init -backend=false -input=false -no-color\n',
    );
    const runner = await LocalPlanRunner.open(root, jobs);
    const bytes = await readFile(planFile);
    const shown = (await runner.preview({
      bytes,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      identity: runner.packageId,
    })) as { resource_changes: { change: { after: { input: string } } }[] };
    expect(shown.resource_changes[0]?.change.after.input).toBe(
      "public-image-fixture",
    );
    expect(await readFile(join(source, "firewall-image.qcow2"), "utf8")).toBe(
      "public-image-fixture",
    );
  },
);

it.runIf(process.env.LZC_NATIVE_RUNNER_TEST === "true")(
  "shows real native saved plan resource values and keeps OpenTofu sensitive values masked",
  async () => {
    const root = await realpath(
      process.env.LZC_RUNNER_PACKAGE_DIR ??
        fileURLToPath(
          new URL(
            "../../.local/runner-local-20261003-mirror-init/",
            import.meta.url,
          ),
        ),
    );
    const source = await mkdtemp(join(tmpdir(), "lzc-native-show-test-"));
    directories.push(source);
    await writeFile(
      join(source, "main.tf.json"),
      JSON.stringify({
        variable: {
          secret: {
            type: "string",
            description: "Sensitive input for the local read-only plan test",
            sensitive: true,
            default: "native-inspection-sensitive-fixture",
          },
        },
        resource: {
          terraform_data: {
            visible: { input: "Visible native resource value" },
            hidden: { input: "${var.secret}" },
          },
        },
      }),
      { mode: 0o600 },
    );
    const env = {
      PATH: "/usr/bin:/bin",
      HOME: source,
      TMPDIR: "/tmp",
      TF_IN_AUTOMATION: "true",
      TF_INPUT: "0",
    };
    const engine = join(root, "tools/tofu");
    await promisify(execFile)(
      engine,
      ["init", "-backend=false", "-input=false", "-no-color"],
      { cwd: source, env, timeout: 30000, maxBuffer: 65536 },
    );
    await promisify(execFile)(
      engine,
      ["plan", "-input=false", "-no-color", "-out=fixture.bin"],
      { cwd: source, env, timeout: 30000, maxBuffer: 65536 },
    );
    const shown = await promisify(execFile)(
      engine,
      ["show", "-json", "fixture.bin"],
      { cwd: source, env, timeout: 30000, maxBuffer: 65536 },
    );
    const nativePlan = JSON.parse(shown.stdout);
    expect(nativePlan.terraform_version).toBe("1.12.6");
    expect(nativePlan.complete).toBeUndefined();
    expect(approvableSummary(summarizePlan(nativePlan, 2))).toBe(false);
    const summary = summarizePlan(nativePlan, 2, "opentofu-1.12.6");
    expect(summary.completeness).toBe("complete");
    expect(approvableSummary(summary)).toBe(true);
    const runner = await LocalPlanRunner.open(root, join(source, "jobs"));
    let identity = "";
    await runner.start(id, ticket, origin, async (_appId, value) => {
      identity = value;
    });
    try {
      const bytes = await readFile(join(source, "fixture.bin"));
      const result = await runner.output(id, id, {
        bytes,
        identity,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      });
      expect(result.text).toContain("Visible native resource value");
      expect(result.text).toContain("(sensitive value)");
      expect(result.text).not.toContain("native-inspection-sensitive-fixture");
      expect(result.kind).toBe("saved-plan");
      expect(
        (await readdir(join(source, "jobs"))).some((name) =>
          name.startsWith("inspect-"),
        ),
      ).toBe(false);
    } finally {
      await runner.remove(id, id);
    }
  },
  120000,
);

it("rejects untrusted origins, invalid identifiers and tickets before recording or launch", async () => {
  const { runner } = await fixture();
  expect(await runner.output(id, null)).toEqual({
    text: "",
    truncated: false,
    kind: "live",
  });
  const record = vi.fn();
  for (const broker of [
    "http://localhost:3000",
    "http://127.0.0.1:3000/",
    "https://attacker.example",
  ])
    await expect(runner.start(id, ticket, broker, record)).rejects.toThrow();
  await expect(
    runner.start("../escape", ticket, origin, record),
  ).rejects.toThrow();
  await expect(
    runner.start(id, "bad-ticket", origin, record),
  ).rejects.toThrow();
  expect(record).not.toHaveBeenCalled();
});

it("refuses changed packages and unsupported engines", async () => {
  const { root, runner } = await fixture();
  await writeFile(join(root, "run-plan.sh"), "changed");
  await expect(runner.start(id, ticket, origin, vi.fn())).rejects.toThrow(
    "package changed",
  );
  await expect(fixture("1.11.6")).rejects.toThrow("1.12.6");
});

it("keeps unacknowledged recovery and never kills an untracked process after restart", async () => {
  const { jobs, runner } = await fixture();
  const directory = join(jobs, id);
  await mkdir(join(directory, "work"), { recursive: true, mode: 0o700 });
  await writeFile(
    join(directory, "work/errored.tfstate"),
    "protected-recovery",
    { mode: 0o600 },
  );
  await expect(runner.remove(id, id)).rejects.toThrow("recovery is pending");
  expect(await readFile(join(directory, "work/errored.tfstate"), "utf8")).toBe(
    "protected-recovery",
  );
  await writeFile(join(directory, "running.json"), "{}", { mode: 0o600 });
  await expect(runner.remove(id, id)).rejects.toThrow("restart reconciliation");
  await expect(
    runner.remove(id, "22222222-2222-4333-8444-555555555555"),
  ).rejects.toThrow("identity mismatch");
});

it("inspects all bundled Application revisions and fingerprints historical payloads before launch", async () => {
  const { root, jobs } = await fixture("1.12.6", false, "application");
  await copyFile(
    fileURLToPath(
      new URL("../../deploy/runner/application.lock.hcl", import.meta.url),
    ),
    join(root, "application-src/application/.terraform.lock.hcl"),
  );
  const profiles = [];
  for (const profile of applicationExecutionProfiles.filter(
    (p) => p.status === "supported",
  )) {
    const sourcePath =
      profile.revision === applicationExecutionCurrentRevision
        ? "application-src"
        : `application-sources/${profile.revision}`;
    if (sourcePath !== "application-src")
      await cp(join(root, "application-src"), join(root, sourcePath), {
        recursive: true,
      });
    profiles.push({
      ...profile,
      sourcePath,
      payloadSha256: await applicationSourcePayloadSha256(
        join(root, sourcePath),
      ),
    });
  }
  await writeFile(
    join(root, "application-execution.json"),
    JSON.stringify({ schemaVersion: 1, profiles }),
  );
  const runner = await LocalPlanRunner.open(root, jobs, "application");
  expect(runner.acceleratorCommit).toBe(applicationExecutionCurrentRevision);
  for (const p of profiles)
    expect(runner.supportsAccelerator(p.revision)).toBe(true);
  expect(
    runner.supportsAccelerator("4d15d7870afa323badd93559d8b37c5a8d138dcf"),
  ).toBe(false);
  const historical = profiles.find(
    (p) => p.revision !== applicationExecutionCurrentRevision,
  );
  if (!historical) throw new Error("missing historical fixture");
  await writeFile(
    join(root, historical.sourcePath, "application/tampered.tf"),
    "changed",
  );
  const record = vi.fn();
  await expect(runner.start(id, ticket, origin, record)).rejects.toThrow();
  expect(record).not.toHaveBeenCalled();
});

it("opens a historical engine only with its original complete fingerprint and exact version", async () => {
  const { root, jobs } = await fixture();
  await writeFile(
    join(root, "tools/tofu"),
    `#!/bin/sh\nprintf '{"terraform_version":"1.12.5"}'\n`,
    { mode: 0o700 },
  );
  const inspectionId = await fingerprint(root);
  await expect(LocalPlanRunner.open(root, jobs)).rejects.toThrow("1.12.6");
  const old = await LocalPlanRunner.open(root, jobs, "platform", {
    inspectionId,
    engineVersion: "1.12.5",
  });
  expect(old.engineVersion).toBe("1.12.5");
  expect(old.packageId).toBe(inspectionId);
  await expect(
    LocalPlanRunner.open(root, jobs, "platform", {
      inspectionId,
      engineVersion: "1.12.6",
    }),
  ).rejects.toThrow();
  await expect(
    LocalPlanRunner.open(root, jobs, "platform", {
      inspectionId,
      engineVersion: "1.13.11",
    }),
  ).rejects.toThrow();
  await writeFile(join(root, "tools/tofu"), "changed");
  await expect(
    LocalPlanRunner.open(root, jobs, "platform", {
      inspectionId,
      engineVersion: "1.12.5",
    }),
  ).rejects.toThrow("package mismatch");
});

it("checks both original identities on each retained pair, including application-only and shared changes", async () => {
  const { root, jobs } = await fixture();
  const platform = {
    inspectionId: await fingerprint(root),
    engineVersion: "1.12.6",
  };
  const application = {
    inspectionId: await fingerprint(root, "application"),
    engineVersion: "1.12.6",
  };
  const load = () =>
    LocalPlanRunner.openRetainedPair(
      root,
      jobs,
      join(jobs, "applications"),
      platform,
      application,
    );
  const pair = await load();
  expect(pair.platform.packageId).toBe(platform.inspectionId);
  expect(pair.application.packageId).toBe(application.inspectionId);
  await writeFile(join(root, "application-src/new.tf"), "changed");
  await expect(load()).rejects.toThrow("package mismatch");
  application.inspectionId = await fingerprint(root, "application");
  await writeFile(join(root, "runner.tfrc"), "changed common file");
  await expect(load()).rejects.toThrow("package mismatch");
});
