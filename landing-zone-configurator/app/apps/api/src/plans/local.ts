import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  constants,
  createReadStream,
  lstatSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import {
  chmod,
  cp,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  type ApplicationExecutionManifest,
  applicationExecutionCurrentRevision,
  applicationExecutionProfile,
  applicationRunnerSourceSchema,
  openTofuProgress,
  platformFirewallImage,
  platformRunnerSourceSchema,
  platformUpgradeAcceleratorCommit,
  previousHaAddressPlatform,
  retainedOpenTofuVersionSchema,
} from "@lzc/contracts";
import {
  decodeProjectIamPlan,
  prepareNativeProviderLock,
  readApplicationExecutionManifest,
  readRetirementSource,
} from "@lzc/contracts/recovery";
import { z } from "zod";
import type { PlanRunner, SavedPlanArtifact } from "./cloud-foundry.js";
import {
  type InspectionFailure,
  inspectionFailure,
  PlanInspectionError,
} from "./inspection-error.js";
import { StartupImages } from "./retained-image.js";

const origin = "http://127.0.0.1:3000";
const marker = "running.json";

export async function fingerprint(
  root: string,
  broker: "platform" | "application" = "platform",
) {
  return finishFingerprint(root, broker, await hashPackage(root));
}

type Retained = {
  inspectionId: string;
  engineVersion: string;
  firewallImageSha256?: string;
};

// Only offline qualification uses synchronous reads for small files.
// The live API always yields to other requests between reads.
function packageReader(
  root: string,
  hash: ReturnType<typeof createHash>,
  startup = false,
) {
  async function add(relative: string) {
    const path = join(root, relative);
    const info = startup ? lstatSync(path) : await lstat(path);
    if (info.isSymbolicLink())
      throw new Error("Runner package contains a link");
    hash.update(`${relative}\0`);
    if (info.isDirectory()) {
      for (const name of (startup
        ? readdirSync(path)
        : await readdir(path)
      ).sort())
        await add(join(relative, name));
    } else if (info.isFile()) {
      if (info.size <= 64 * 1024)
        hash.update(startup ? readFileSync(path) : await readFile(path));
      else
        for await (const chunk of createReadStream(path, {
          highWaterMark: 1024 * 1024,
        }))
          hash.update(chunk);
    } else throw new Error("Invalid runner package entry");
  }
  return add;
}
async function hashPackage(root: string, startup = false) {
  const hash = createHash("sha256");
  const add = packageReader(root, hash, startup);
  for (const relative of [
    "accelerator",
    "apps/worker/dist",
    "packages/contracts/dist",
    "providers",
    "tools",
    "runtime",
    "node_modules/zod",
    "package.json",
    "runner.tfrc",
    "run-plan.sh",
    "package-lock.json",
  ])
    await add(relative);
  return hash;
}
async function finishFingerprint(
  root: string,
  broker: "platform" | "application",
  hash: ReturnType<typeof createHash>,
  startup = false,
) {
  const add = packageReader(root, hash, startup);
  if (broker === "application") {
    hash.update("application\0");
    await add("application-src");
    const metadata = await lstat(join(root, "application-source.json")).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return null;
      },
    );
    if (metadata) {
      hash.update("application-source\0");
      await add("application-source.json");
    }
    const execution = await readApplicationExecutionManifest(root);
    if (execution) {
      await add("application-execution.json");
      for (const profile of execution.profiles)
        if (profile.sourcePath !== "application-src")
          await add(profile.sourcePath);
    }
  }
  if (broker === "platform") {
    const metadata = await lstat(join(root, "platform-source.json")).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return null;
      },
    );
    if (metadata) {
      hash.update("platform-source\0");
      await add("platform-source.json");
    }
  }
  const retirement = await readRetirementSource(root);
  if (retirement) {
    await add("retirement-source.json");
    await add("retirement-src");
    if (broker !== "application") {
      const execution = await readApplicationExecutionManifest(root);
      if (execution) {
        await add("application-execution.json");
        for (const profile of execution.profiles) await add(profile.sourcePath);
      }
    }
  }
  const digest = hash.digest("hex");
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-5${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
}

async function hasRecovery(root: string): Promise<boolean> {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.name === "errored.tfstate") return true;
    if (entry.isDirectory() && (await hasRecovery(join(root, entry.name))))
      return true;
  }
  return false;
}

export class LocalPlanRunner implements PlanRunner {
  private inspecting = 0;
  private readonly outputs = new Map<
    string,
    Promise<{ text: string; truncated: boolean; kind: "live" | "saved-plan" }>
  >();
  private readonly children = new Map<
    string,
    { child: ChildProcess; finished: Promise<void> }
  >();

  private constructor(
    private readonly root: string,
    private readonly jobs: string,
    private readonly identity: string,
    private readonly broker: "platform" | "application",
    readonly acceleratorCommit: string,
    readonly engineVersion: string,
    readonly applicationMaintenanceEnabled: boolean,
    readonly firewallPlansEnabled: boolean,
    readonly firewallAccessEnabled: boolean,
    private readonly applicationExecution: ApplicationExecutionManifest | null,
    readonly retirementEnabled: boolean,
    private readonly retirementApplicationRevisions: readonly string[],
    private readonly retirementRevision?: string,
  ) {}

  static async open(
    root: string,
    jobs: string,
    broker: "platform" | "application" = "platform",
    retained?: Retained,
  ) {
    return LocalPlanRunner.#open(root, jobs, broker, retained);
  }

  static async openQualified(
    root: string,
    jobs: string,
    broker: "platform" | "application",
    expected: string,
  ) {
    const path = await realpath(root);
    const identity = await fingerprint(path, broker);
    if (identity !== expected)
      throw new Error("Runner inspection package mismatch");
    return LocalPlanRunner.#open(path, jobs, broker, undefined, identity);
  }

  // This hash belongs to one immutable inspection only. Both
  // identities must match before executing even the engine version probe.
  static async openRetainedPair(
    root: string,
    platformJobs: string,
    applicationJobs: string,
    platform: Retained,
    application: Retained,
    startup?: StartupImages,
    offline = false,
  ) {
    const path = await realpath(root);
    if (((await lstat(path)).mode & 0o022) !== 0)
      throw new Error("Runner package is writable by other users");
    const common = await hashPackage(path, offline);
    const first = await finishFingerprint(
      path,
      "platform",
      common.copy(),
      offline,
    );
    const second = await finishFingerprint(
      path,
      "application",
      common,
      offline,
    );
    if (first !== platform.inspectionId || second !== application.inspectionId)
      throw new Error("Retained runner inspection package mismatch");
    return {
      platform: await LocalPlanRunner.#open(
        path,
        platformJobs,
        "platform",
        platform,
        first,
        startup,
      ),
      application: await LocalPlanRunner.#open(
        path,
        applicationJobs,
        "application",
        application,
        second,
      ),
    };
  }

  static async #open(
    root: string,
    jobs: string,
    broker: "platform" | "application",
    retained?: Retained,
    identityAtStartup?: string,
    startup?: StartupImages,
  ) {
    z.enum(["platform", "application"]).parse(broker);
    const packageRoot = await realpath(root);
    const info = await lstat(packageRoot);
    if ((info.mode & 0o022) !== 0)
      throw new Error("Runner package is writable by other users");
    const originalIdentity =
      identityAtStartup ??
      (retained ? await fingerprint(packageRoot, broker) : undefined);
    if (retained && originalIdentity !== retained.inspectionId)
      throw new Error("Retained runner inspection package mismatch");
    const expectedEngine = retainedOpenTofuVersionSchema.parse(
      retained?.engineVersion ?? "1.12.6",
    );
    const expectedImage =
      retained?.firewallImageSha256 ?? platformFirewallImage.sha256;
    const engine = await promisify(execFile)(
      join(packageRoot, "tools/tofu"),
      ["version", "-json"],
      {
        env: { PATH: "/usr/bin:/bin", CHECKPOINT_DISABLE: "1" },
        timeout: 10000,
        maxBuffer: 65536,
      },
    );
    if (JSON.parse(engine.stdout).terraform_version !== expectedEngine)
      throw new Error(`Local runner requires OpenTofu ${expectedEngine}`);
    let maintenanceEnabled = false;
    let onDemandImage = false;
    let firewallPlansEnabled = false;
    let firewallAccessEnabled = false;
    const execution =
      broker === "application"
        ? await readApplicationExecutionManifest(packageRoot)
        : null;
    const defaultApplicationRevision =
      retained && execution
        ? (execution.profiles.find(
            (profile) => profile.sourcePath === "application-src",
          )?.revision ?? applicationExecutionCurrentRevision)
        : applicationExecutionCurrentRevision;
    if (execution)
      applicationExecutionProfile(execution, defaultApplicationRevision);
    const source = execution
      ? defaultApplicationRevision
      : broker === "platform"
        ? await readFile(
            join(packageRoot, "platform-source.json"),
            "utf8",
          ).then(
            (value) => {
              const metadata = (
                retained
                  ? platformRunnerSourceSchema.extend({
                      firewallImageSha256: z.literal(expectedImage).optional(),
                    })
                  : platformRunnerSourceSchema
              ).parse(JSON.parse(value));
              onDemandImage = metadata.firewallImageDelivery === "on-demand-v1";
              if (
                onDemandImage &&
                ((!retained &&
                  metadata.acceleratorCommit !==
                    platformUpgradeAcceleratorCommit) ||
                  metadata.firewallImageSha256 !== expectedImage ||
                  (retained && !retained.firewallImageSha256))
              )
                throw new Error("Unsupported on-demand image profile");
              firewallPlansEnabled =
                metadata.firewallImageSha256 === expectedImage;
              firewallAccessEnabled =
                firewallPlansEnabled &&
                metadata.ephemeralFirewallAccess === 1 &&
                (metadata.acceleratorCommit ===
                  platformUpgradeAcceleratorCommit ||
                  (retained !== undefined &&
                    metadata.acceleratorCommit === previousHaAddressPlatform));
              return metadata.acceleratorCommit;
            },
            (error: NodeJS.ErrnoException) => {
              if (error.code !== "ENOENT") throw error;
              return "a256f6896d11134fdc351786f1be5eba4e56b2e2";
            },
          )
        : await readFile(
            join(packageRoot, "application-source.json"),
            "utf8",
          ).then(
            (value) => {
              const metadata = applicationRunnerSourceSchema.parse(
                JSON.parse(value),
              );
              maintenanceEnabled = metadata.maintenanceEnabled === true;
              return metadata.acceleratorCommit;
            },
            (error: NodeJS.ErrnoException) => {
              if (error.code !== "ENOENT") throw error;
              return "c4b43c36af198985980b17626c48d357795e3fbd";
            },
          );
    if (firewallPlansEnabled && !onDemandImage) {
      const image = join(packageRoot, "accelerator/firewall-image.qcow2");
      await (startup ?? new StartupImages()).verify(image, expectedImage);
    }
    const retirement = await readRetirementSource(packageRoot);
    const retirementApplications = retirement
      ? (execution ?? (await readApplicationExecutionManifest(packageRoot)))
      : null;
    const identity =
      originalIdentity ?? (await fingerprint(packageRoot, broker));
    await mkdir(jobs, { recursive: true, mode: 0o700 });
    await chmod(jobs, 0o700);
    return new LocalPlanRunner(
      packageRoot,
      await realpath(jobs),
      identity,
      broker,
      source,
      expectedEngine,
      execution
        ? execution.profiles.some(
            (profile) =>
              profile.status === "supported" && profile.maintenanceEnabled,
          )
        : maintenanceEnabled,
      firewallPlansEnabled,
      firewallAccessEnabled,
      execution,
      retirement !== null,
      retirementApplications?.profiles
        .filter(
          (profile) =>
            profile.status === "supported" && profile.maintenanceEnabled,
        )
        .map((profile) => profile.revision) ?? [],
      retirement?.revision,
    );
  }

  supportsRetirement(revision: string, phase: string) {
    if (!this.retirementEnabled) return false;
    if (phase === "remove_application")
      return this.retirementApplicationRevisions.includes(revision);
    if (phase === "private_workloads")
      return revision === this.acceleratorCommit;
    return (
      (phase === "remove_projects" || phase === "finalize_folders") &&
      revision === this.retirementRevision
    );
  }
  describe() {
    return {
      packageId: this.packageId,
      engineVersion: this.engineVersion,
      acceleratorCommit: this.acceleratorCommit,
      applicationMaintenanceEnabled: this.applicationMaintenanceEnabled,
      firewallAccessEnabled: this.firewallAccessEnabled,
      firewallPlansEnabled: this.firewallPlansEnabled,
      retirementEnabled: this.retirementEnabled,
      retirementRevision: this.retirementRevision ?? null,
      retirementApplications: this.retirementApplicationRevisions,
      accelerators: this.applicationExecution?.profiles
        .filter((p) => this.supportsAccelerator(p.revision))
        .map((p) => p.revision) ?? [this.acceleratorCommit],
    };
  }
  get packageId() {
    return this.identity;
  }

  supportsAccelerator(commit: string) {
    if (!this.applicationExecution) return commit === this.acceleratorCommit;
    try {
      return (
        applicationExecutionProfile(this.applicationExecution, commit)
          .status === "supported"
      );
    } catch {
      return false;
    }
  }

  supportsArtifact(identity: string) {
    return identity === this.identity;
  }

  async output(
    id: string,
    appId: string | null,
    saved?: SavedPlanArtifact,
  ): Promise<{
    text: string;
    truncated: boolean;
    kind: "live" | "saved-plan";
  }> {
    z.uuid().parse(id);
    if (appId === null && !saved)
      return { text: "", truncated: false, kind: "live" };
    if (appId !== id) throw new Error("Local runner identity mismatch");
    if (saved) {
      if (
        saved.identity !== this.identity ||
        saved.bytes.length > 16 * 1024 * 1024 ||
        createHash("sha256").update(saved.bytes).digest("hex") !== saved.sha256
      )
        throw new Error("Plan artifact invalid");
      const key = JSON.stringify([id, saved.sha256, saved.retirement ?? null]);
      const cached = this.outputs.get(key);
      if (cached) return cached;
      if (this.outputs.size >= 8)
        this.outputs.delete(this.outputs.keys().next().value as string);
      const result = this.inspect(saved.bytes, false, saved.retirement).catch(
        (error) => {
          this.outputs.delete(key);
          throw error;
        },
      );
      this.outputs.set(key, result);
      return result;
    }
    let text = "";
    let truncated = false;
    const directory = join(this.jobs, id);
    const diagnostic = await open(
      join(directory, "completion-report.json"),
      constants.O_RDONLY | constants.O_NOFOLLOW,
    ).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (diagnostic) {
      try {
        const info = await diagnostic.stat();
        if (!info.isFile() || info.size > 16 * 1024 * 1024)
          throw new Error("Local runner diagnostic invalid");
        const saved = z
          .strictObject({
            schemaVersion: z.literal(1),
            executionSucceeded: z.boolean(),
            errorCode: z.string().regex(/^[a-z_]{1,64}$/),
            output: z.strictObject({
              text: z.string().max(2 * 1024 * 1024),
              truncated: z.boolean(),
            }),
          })
          .parse(JSON.parse(await diagnostic.readFile("utf8")));
        return { ...saved.output, kind: "live" };
      } finally {
        await diagnostic.close();
      }
    }
    if (!this.children.has(id)) return { text, truncated, kind: "live" };
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith("lzc-runner-"))
        continue;
      const work =
        this.broker === "application"
          ? join(directory, entry.name, "application")
          : join(directory, entry.name);
      const credentials = await readFile(
        join(work, "credential.json"),
        "utf8",
      ).then(
        (value) => JSON.parse(value) as Record<string, unknown>,
        () => ({}),
      );
      for (const phase of [
        "init",
        "validate",
        "plan-events",
        "plan",
        "apply",
        "migration",
      ]) {
        const file = await open(join(work, `${phase}.log`), "r").catch(
          () => null,
        );
        if (!file) continue;
        try {
          const limit = Math.max(0, 2 * 1024 * 1024 - Buffer.byteLength(text));
          const buffer = Buffer.alloc(
            Math.min(limit + 32768, (await file.stat()).size),
          );
          const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
          let chunk = buffer.subarray(0, bytesRead).toString("utf8");
          chunk = chunk.slice(0, chunk.lastIndexOf("\n") + 1);
          if (phase === "plan-events") {
            const progress = openTofuProgress(chunk);
            chunk = progress.text;
            if (progress.invalid)
              console.error(
                JSON.stringify({ event: "runner_progress_invalid" }),
              );
          }
          const values: unknown[] = [credentials];
          while (values.length) {
            const value = values.pop();
            if (typeof value === "string" && value.length >= 8)
              chunk = chunk
                .replaceAll(value, "(sensitive value)")
                .replaceAll(
                  JSON.stringify(value).slice(1, -1),
                  "(sensitive value)",
                );
            else if (value && typeof value === "object")
              values.push(...Object.values(value));
          }
          chunk = chunk.replace(
            /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,
            "(sensitive value)",
          );
          chunk = `\n$ tofu ${phase === "plan-events" ? "plan (progress)" : phase}\n${chunk}`;
          if (Buffer.byteLength(chunk) > limit) {
            chunk = new TextDecoder().decode(
              Buffer.from(chunk).subarray(0, limit),
              { stream: true },
            );
            truncated = true;
          }
          text += chunk;
          truncated ||= bytesRead < (await file.stat()).size;
        } finally {
          await file.close();
        }
      }
    }
    return { text, truncated, kind: "live" };
  }

  async preview(saved: SavedPlanArtifact) {
    if (
      saved.identity !== this.identity ||
      saved.bytes.length > 16 * 1024 * 1024 ||
      createHash("sha256").update(saved.bytes).digest("hex") !== saved.sha256
    )
      throw new Error("Plan artifact invalid");
    const result = await this.inspect(saved.bytes, true, saved.retirement);
    try {
      return JSON.parse(result.text) as unknown;
    } catch {
      throw new PlanInspectionError("json");
    }
  }

  private async inspect(
    bytes: Buffer,
    json = false,
    retirement?: SavedPlanArtifact["retirement"],
  ): Promise<{ text: string; truncated: boolean; kind: "saved-plan" }> {
    if (this.inspecting >= 2) throw new PlanInspectionError("busy");
    this.inspecting++;
    let work: string | undefined;
    let workContainer: string | undefined;
    let sockets: string | undefined;
    let phase: InspectionFailure = "integrity";
    try {
      if ((await fingerprint(this.root, this.broker)) !== this.identity)
        throw new Error("Local runner package changed");
      let source =
        this.broker === "application" ? "application-src" : "accelerator";
      let relative = this.broker === "application" ? "application" : "";
      if (retirement) {
        if (
          !this.supportsRetirement(retirement.sourceRevision, retirement.phase)
        )
          throw new PlanInspectionError("integrity");
        if (retirement.phase === "remove_application") {
          const manifest = await readApplicationExecutionManifest(this.root);
          if (!manifest) throw new PlanInspectionError("integrity");
          const profile = applicationExecutionProfile(
            manifest,
            retirement.sourceRevision,
          );
          if (!profile.maintenanceEnabled)
            throw new PlanInspectionError("integrity");
          source = profile.sourcePath;
          relative = "application";
        } else if (retirement.phase === "private_workloads") {
          if (this.broker !== "platform")
            throw new PlanInspectionError("integrity");
          source = "accelerator";
          relative = "";
        } else {
          source = "retirement-src";
          relative = "retirement";
        }
        const lock = await readFile(
          join(this.root, source, relative, ".terraform.lock.hcl"),
        );
        if (
          createHash("sha256").update(lock).digest("hex") !==
          retirement.providerLockSha256
        )
          throw new PlanInspectionError("integrity");
      }
      phase = "prepare";
      workContainer = await mkdtemp(join(this.jobs, "inspect-"));
      work = relative ? join(workContainer, relative) : workContainer;
      sockets = await mkdtemp("/tmp/lzc-view-");
      await cp(join(this.root, source), workContainer, {
        recursive: true,
        // Saved-plan inspection needs configuration/provider schemas, not image
        // payloads. The original complete package is fingerprinted above.
        filter: (source) =>
          source !== join(this.root, "accelerator/firewall-image.qcow2"),
      });
      await prepareNativeProviderLock(this.root, work);
      await writeFile(
        join(work, "saved-plan.bin"),
        decodeProjectIamPlan(bytes).native,
        { mode: 0o600 },
      );
      await writeFile(
        join(work, "runner.tfrc"),
        `provider_installation {\n  filesystem_mirror {\n    path = ${JSON.stringify(
          join(this.root, "providers"),
        )
          .replaceAll("${", () => "$${")
          .replaceAll("%{", "%%{")}\n  }\n}\ndisable_checkpoint = true\n`,
        { mode: 0o600 },
      );
      const env = {
        PATH: `${this.root}/tools:/usr/bin:/bin`,
        HOME: work,
        TMPDIR: sockets,
        TF_IN_AUTOMATION: "true",
        TF_INPUT: "0",
        TF_CLI_CONFIG_FILE: join(work, "runner.tfrc"),
      };
      phase = "initialize";
      await promisify(execFile)(
        "/bin/bash",
        [join(this.root, "run-plan.sh"), "initializing", "initial-plan-only"],
        { cwd: work, env, timeout: 60000, maxBuffer: 65536 },
      );
      phase = "render";
      const result = await promisify(execFile)(
        join(this.root, "tools/tofu"),
        ["show", json ? "-json" : "-no-color", "saved-plan.bin"],
        {
          cwd: work,
          env,
          timeout: 60000,
          maxBuffer: (json ? 32 : 2) * 1024 * 1024,
        },
      );
      return { text: result.stdout, truncated: false, kind: "saved-plan" };
    } catch (error) {
      // Do not retain native exceptions or their cause. Only known static
      // signatures are inspected, before the private scratch files are removed.
      let log = "";
      if (phase === "initialize" && work) {
        const file = await open(
          join(work, "init.log"),
          constants.O_RDONLY | constants.O_NOFOLLOW,
        ).catch(() => undefined);
        if (file) {
          try {
            const buffer = Buffer.alloc(65536);
            const { bytesRead } = await file.read(buffer);
            log = buffer.subarray(0, bytesRead).toString("utf8");
          } finally {
            await file.close();
          }
        }
      }
      throw inspectionFailure(phase, error, log);
    } finally {
      this.inspecting--;
      if (workContainer)
        await rm(workContainer, { recursive: true, force: true });
      if (sockets) await rm(sockets, { recursive: true, force: true });
    }
  }

  async start(
    id: string,
    ticket: string,
    broker: string,
    record: (appId: string, sourceDropletId: string) => Promise<void>,
  ) {
    z.uuid().parse(id);
    if (broker !== origin || !/^[A-Za-z0-9_-]{43}$/.test(ticket))
      throw new Error("Invalid local runner dispatch");
    if ((await fingerprint(this.root, this.broker)) !== this.identity)
      throw new Error("Local runner package changed");
    const directory = join(this.jobs, id);
    await mkdir(directory, { mode: 0o700 });
    try {
      await record(id, this.identity);
      const child = spawn(
        join(this.root, "runtime/bin/node"),
        ["--use-system-ca", join(this.root, "apps/worker/dist/main.js")],
        {
          cwd: directory,
          detached: true,
          stdio: "ignore",
          env: {
            PATH: "/usr/bin:/bin",
            HOME: directory,
            LZC_RUN_ID: id,
            LZC_RUN_TICKET: ticket,
            LZC_BROKER_ORIGIN: origin,
            LZC_LOCAL_RUNNER: "true",
            LZC_RUNNER_PACKAGE_ROOT: this.root,
            LZC_RUNNER_BROKER: this.broker,
          },
        },
      );
      const finished = new Promise<void>((resolve) => {
        child.once("error", resolve);
        child.once("close", resolve);
      });
      await new Promise<void>((resolve, reject) => {
        child.once("spawn", resolve);
        child.once("error", reject);
      });
      this.children.set(id, { child, finished });
      await writeFile(
        join(directory, marker),
        JSON.stringify({ id, pid: child.pid, identity: this.identity }),
        { mode: 0o600 },
      );
      void finished
        .then(async () => {
          await rm(join(directory, marker), { force: true });
          this.children.delete(id);
        })
        .catch(() => {});
    } catch (error) {
      if (!this.children.has(id))
        await rm(directory, { recursive: true, force: true });
      throw error;
    }
  }

  async probe() {
    const id = randomUUID();
    const started = Date.now();
    const ticket = randomBytes(32).toString("base64url");
    const rejected = await fetch(
      `${origin}/api/${this.broker === "application" ? "application-runner" : "runner"}/input`,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: `Bearer ${ticket}`,
          "Content-Type": "application/json",
        },
        body: "{}",
      },
    );
    await rejected.arrayBuffer();
    if (rejected.status !== 401)
      throw new Error("Local broker did not reject the probe ticket");
    try {
      await this.start(id, ticket, origin, async () => {});
      const running = this.children.get(id);
      if (!running) throw new Error("Local runner probe process missing");
      await running.finished;
      if (running.child.exitCode !== 1)
        throw new Error("Local runner accepted an invalid ticket");
      return {
        service: "local-plan-runner-isolation",
        ok: true,
        completionMilliseconds: Date.now() - started,
      };
    } finally {
      await this.remove(id, id);
    }
  }

  async remove(id: string, appId: string | null) {
    z.uuid().parse(id);
    if (appId !== null && appId !== id)
      throw new Error("Local runner identity mismatch");
    const directory = join(this.jobs, id);
    const info = await lstat(directory).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
      },
    );
    if (!info) return;
    if (info.isSymbolicLink() || !info.isDirectory())
      throw new Error("Invalid local job directory");
    const running = this.children.get(id);
    if (running) {
      if (
        running.child.pid &&
        running.child.exitCode === null &&
        running.child.signalCode === null
      )
        process.kill(-running.child.pid, "SIGTERM");
      await running.finished;
      await rm(join(directory, marker), { force: true });
    } else if (
      await readFile(join(directory, marker)).then(
        () => true,
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return false;
          throw error;
        },
      )
    )
      throw new Error("Local runner needs restart reconciliation");
    if (await hasRecovery(directory))
      throw new Error("Local runner recovery is pending");
    await rm(directory, { recursive: true, force: true });
  }
}
