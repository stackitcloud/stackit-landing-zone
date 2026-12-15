import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, createReadStream } from "node:fs";
import {
  copyFile,
  cp,
  lstat,
  mkdtemp,
  open,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { promisify } from "node:util";
import {
  applicationExecutionProfile,
  applicationMvpAcceleratorCommit,
  applicationRunnerBindingSchema,
  classifyApplicationUpgradePlan,
  classifyPlatformApplicationImpactPlan,
  firewallAdministrationSchema,
  firewallRunAccessSchema,
  openTofuProgress,
  planResultSchema,
  platformFirewallImage,
  platformProviderLock,
  platformRunnerSourceSchema,
  platformUpgradeAcceleratorCommit,
  retainedOpenTofuVersionSchema,
  type S3RunnerBackend,
  s3BackendConfiguration,
  s3RunnerBackendSchema,
  serializeRunnerTfvars,
  summarizePlan,
  verifyFederatedPlan,
} from "@lzc/contracts";
import {
  decodeProjectIamPlan,
  encodeProjectIamPlan,
  exchangeWorkloadAssertion,
  materializeFirewallImage,
  type ProjectIamMigration,
  prepareNativeProviderLock,
  readApplicationExecutionManifest,
  workerWorkloadIdentitySchema,
} from "@lzc/contracts/recovery";
import { z } from "zod";
import {
  applicationAuditScope,
  auditReplacement,
  openApplicationAudit,
  writeApplicationFederationConfiguration,
} from "./application-audit.js";
import {
  firewallRuntimeEnvironment,
  receiveFirewallAccess,
} from "./firewall-access.js";
import { watchFirewallCertificates } from "./firewall-certificates.js";
import {
  assertFirewallPolicyPlan,
  materializeFirewallPolicy,
  openFirewallPolicy,
} from "./firewall-policy.js";
import { materializeFirewallTls } from "./firewall-tls-source.js";
import { applicationPlanObservation, watchPlanVersion } from "./observation.js";
import {
  prepareProjectIamMigration,
  pullIamState,
  readDirectIam,
  verifyIamCompletion,
  writeIamConfiguration,
} from "./project-iam.js";
import {
  createDevPlanHold,
  devPlanHoldConfiguration,
} from "./recovery-hold.js";
import { deferredRunnerMembership } from "./runner-membership.js";
import { openWorkloadIdentity } from "./workload-identity.js";

export const brokerOrigin =
  "https://lzc-dev-configurator.apps.01.cf.eu01.stackit.cloud";
export const productionBrokerOrigin =
  "https://app.landing-zone.runs.onstackit.cloud";
export function hostedBrokerOrigin(
  value: string | undefined,
): string | undefined {
  return value === brokerOrigin || value === productionBrokerOrigin
    ? value
    : undefined;
}
export const localBrokerOrigin = "http://127.0.0.1:3000";
export const acceleratorCommit = "a256f6896d11134fdc351786f1be5eba4e56b2e2";
export const applicationAcceleratorCommit = applicationMvpAcceleratorCommit;
export const applicationProviderLockHash =
  "d40debbff204aee590c2a76d09f6ad3234643329b438fd5c6497de60687f6fa5";
export const providerLockHash =
  "a52433c424472d6e618caa3a94579bbcd19b60b759d053cf0d5caf9ac6872888";
const artifactLimit = 16 * 1024 * 1024;
const backendSourceHash =
  "35d9b754956962f5d163c6900b726e89715e941703d5652c4d87813889b63054";
const applicationBackendSourceHash =
  "180a355bc7d4e61186860d7c78cd8e044585bffbbbff4cdc86b63b49d55d507c";
const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
type Report = (path: string, body: unknown) => Promise<unknown>;
export interface WorkerOptions {
  root: string;
  id: string | undefined;
  ticket: string | undefined;
  brokerOrigin: string | undefined;
  broker?: "platform" | "application";
  local?: boolean;
  workRoot?: string;
  report?: Report;
  timeoutMilliseconds?: number;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid object");
  return value as Record<string, unknown>;
}

function validatedS3Backend(value: unknown): S3RunnerBackend {
  const backend = s3RunnerBackendSchema.parse(value);
  if (
    Object.values(backend.credentials).some((credential) =>
      Array.from(credential).some((character) => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127;
      }),
    )
  )
    throw new Error("Invalid backend credentials");
  return backend;
}

function artifact(value: unknown): Buffer {
  const plan = object(value);
  if (
    typeof plan.data !== "string" ||
    plan.data.length === 0 ||
    plan.data.length > 4 * Math.ceil(artifactLimit / 3) ||
    typeof plan.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(plan.sha256)
  )
    throw new Error("Invalid artifact");
  const bytes = Buffer.from(plan.data, "base64");
  if (
    bytes.length === 0 ||
    bytes.length > artifactLimit ||
    bytes.toString("base64") !== plan.data ||
    digest(bytes) !== plan.sha256
  )
    throw new Error("Invalid artifact");
  return bytes;
}

async function boundedFile(path: string, limit: number): Promise<Buffer> {
  const info = await stat(path);
  if (!info.isFile() || info.size > limit) throw new Error("File too large");
  const bytes = await readFile(path);
  if (bytes.length > limit) throw new Error("File too large");
  return bytes;
}

export async function runWorker(
  options: WorkerOptions,
): Promise<"succeeded" | "failed"> {
  let stopFirewallCertificates: (() => Promise<void>) | undefined;
  let firewallPolicy:
    | Awaited<ReturnType<typeof openFirewallPolicy>>
    | undefined;
  let firewallPolicyEndpoint: string | undefined;
  let firewallPolicyPeers: string[] = [];
  let workload: Awaited<ReturnType<typeof openWorkloadIdentity>> | undefined;
  let audit: Awaited<ReturnType<typeof openApplicationAudit>> | undefined;
  let work: string | undefined;
  let workContainer: string | undefined;
  let pluginTemp: string | undefined;
  let errorCode = "input_invalid";
  let recoveryState = false;
  let resultReported = false;
  let outputReported = false;
  let executionSucceeded = false;
  let iamStage: "discovery" | "verification" | undefined;
  let diagnostic: { text: string; truncated: boolean } | undefined;
  const startupStarted = process.hrtime.bigint();
  let phaseStarted = startupStarted;
  let startupOutput = "";
  let publishOutput = async (_live = false) => {
    if (startupOutput) {
      diagnostic = { text: startupOutput, truncated: false };
      try {
        await report("output", diagnostic);
        outputReported = true;
      } catch {
        outputReported = false;
        console.error(JSON.stringify({ event: "runner_output_failed" }));
      }
    }
  };
  const startupPhase = async (phase: string) => {
    const now = process.hrtime.bigint();
    startupOutput += `[runner startup] ${phase}: ${Number(
      (now - phaseStarted) / 1_000_000n,
    )} ms (elapsed ${Number((now - startupStarted) / 1_000_000n)} ms)\n`;
    phaseStarted = now;
    await publishOutput();
  };
  const expectedOrigin = options.local
    ? localBrokerOrigin
    : hostedBrokerOrigin(options.brokerOrigin);
  const broker = options.broker ?? "platform";
  const brokerPath = broker === "application" ? "application-runner" : "runner";
  const deadline = Date.now() + (options.timeoutMilliseconds ?? 18 * 60 * 1000);
  const report: Report =
    options.report ??
    (async (path, body) => {
      if (
        !expectedOrigin ||
        options.brokerOrigin !== expectedOrigin ||
        !options.ticket ||
        !/^[A-Za-z0-9_-]{43}$/.test(options.ticket)
      )
        throw new Error("Runner configuration invalid");
      const response = await fetch(
        `${expectedOrigin}/api/${brokerPath}/${path}`,
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(
            path === "recovery" || path === "output" || path === "result"
              ? 60000
              : Math.max(1, Math.min(60000, deadline - Date.now())),
          ),
          headers: {
            Authorization: `Bearer ${options.ticket}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) throw new Error("Runner broker request failed");
      return response.status === 204 ? null : await response.json();
    });
  try {
    process.umask(0o077);
    if (
      !expectedOrigin ||
      options.brokerOrigin !== expectedOrigin ||
      !["platform", "application"].includes(broker) ||
      !options.ticket ||
      !/^[A-Za-z0-9_-]{43}$/.test(options.ticket) ||
      !options.id
    )
      throw new Error("Runner configuration invalid");
    const input = object(await report("input", {}));
    const mode = input.mode === undefined ? "initial-plan-only" : input.mode;
    const applicationJob =
      mode === "application-plan" || mode === "application-apply";
    const applying = mode === "platform-apply" || mode === "application-apply";
    const platformSource = applicationJob
      ? undefined
      : await readFile(
          resolve(options.root, "platform-source.json"),
          "utf8",
        ).then(
          (value) => platformRunnerSourceSchema.parse(JSON.parse(value)),
          (error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
            return undefined;
          },
        );
    const applicationExecution = applicationJob
      ? await readApplicationExecutionManifest(options.root)
      : null;
    const executionProfile = applicationExecution
      ? applicationExecutionProfile(
          applicationExecution,
          String(input.acceleratorCommit),
        )
      : undefined;
    const expectedCommit = applicationJob
      ? (executionProfile?.revision ?? applicationAcceleratorCommit)
      : (platformSource?.acceleratorCommit ?? acceleratorCommit);
    const expectedLockHash = applicationJob
      ? applicationProviderLockHash
      : platformProviderLock(expectedCommit);
    if (
      input.id !== options.id ||
      applicationJob !== (broker === "application") ||
      typeof mode !== "string" ||
      ![
        "initial-plan-only",
        "platform-plan",
        "platform-apply",
        "application-plan",
        "application-apply",
      ].includes(mode) ||
      input.acceleratorCommit !== expectedCommit ||
      input.lockHash !== expectedLockHash ||
      typeof input.tfvars !== "string" ||
      Buffer.byteLength(input.tfvars) > 1024 * 1024 ||
      digest(input.tfvars) !== input.tfvarsSha256
    )
      throw new Error("Runner input mismatch");
    const interactiveFirewall = input.ephemeralFirewallAccess !== undefined;
    if (
      interactiveFirewall &&
      (applicationJob ||
        !input.workloadIdentity ||
        platformSource?.ephemeralFirewallAccess !== 1 ||
        expectedCommit !== platformUpgradeAcceleratorCommit)
    )
      throw new Error("Unqualified firewall access");
    const identity =
      input.workloadIdentity === undefined
        ? undefined
        : workerWorkloadIdentitySchema.parse(input.workloadIdentity);
    if (identity) {
      const expectedRevision = applicationJob
        ? applicationAcceleratorCommit
        : platformUpgradeAcceleratorCommit;
      if (
        expectedCommit !== expectedRevision ||
        (applicationJob && !executionProfile) ||
        (input.firewallInfrastructure !== undefined && !interactiveFirewall) ||
        input.firewallAdministration !== undefined ||
        input.key !== undefined ||
        (mode === "initial-plan-only"
          ? input.backend !== undefined
          : object(input.backend).kind !== "federated-http")
      )
        throw new Error("Invalid workload identity input");
    }
    const key = identity ? undefined : object(input.key);
    const assertions = new Set<string>();
    if (
      input.firewallInfrastructure !== undefined &&
      input.firewallInfrastructure !== true
    )
      throw new Error("Invalid firewall capability");
    if (
      input.firewallAdministration !== undefined &&
      input.firewallInfrastructure !== true
    )
      throw new Error("Unexpected firewall administration");
    let firewallAdministration =
      input.firewallAdministration === undefined
        ? undefined
        : firewallAdministrationSchema.parse(input.firewallAdministration);
    const onDemandImage =
      platformSource?.firewallImageDelivery === "on-demand-v1";
    if (
      onDemandImage &&
      (platformSource.acceleratorCommit !== platformUpgradeAcceleratorCommit ||
        platformSource.firewallImageSha256 !== platformFirewallImage.sha256)
    )
      throw new Error("Unsupported on-demand image profile");
    if (input.firewallInfrastructure === true) {
      if (
        applicationJob ||
        platformSource?.firewallImageSha256 !== platformFirewallImage.sha256
      )
        throw new Error(
          "Firewall infrastructure requires a verified platform image package",
        );
      await startupPhase("input validated");
      if (!onDemandImage) {
        const image = resolve(options.root, "accelerator/firewall-image.qcow2");
        const info = await lstat(image);
        if (!info.isFile() || info.isSymbolicLink())
          throw new Error("Invalid packaged firewall image");
        const hash = createHash("sha256");
        for await (const chunk of createReadStream(image)) hash.update(chunk);
        if (hash.digest("hex") !== platformFirewallImage.sha256)
          throw new Error("Packaged firewall image checksum mismatch");
        await startupPhase("firewall image verified");
      }
    }
    if (
      mode === "initial-plan-only" &&
      (input.backend !== undefined || input.plan !== undefined)
    )
      throw new Error("Unexpected capability");
    if (!applying && input.plan !== undefined)
      throw new Error("Unexpected artifact");
    const applicationVariables = applicationJob
      ? z.record(z.string(), z.json()).parse(input.variables)
      : undefined;
    if (
      applicationVariables &&
      (Object.hasOwn(applicationVariables, "lzc_project_iam") ||
        serializeRunnerTfvars(applicationVariables) !== input.tfvars)
    )
      throw new Error("Application variables mismatch");
    const applicationBinding = applicationJob
      ? applicationRunnerBindingSchema.parse(input.application)
      : undefined;
    if (
      executionProfile &&
      applicationBinding?.purpose !== "standard" &&
      !executionProfile.maintenanceEnabled
    )
      throw new Error("Application source maintenance disabled");
    if (
      input.assessApplicationDependencies !== undefined &&
      (mode !== "platform-plan" || input.assessApplicationDependencies !== true)
    )
      throw new Error("Invalid platform impact request");
    if (applying && applicationBinding?.purpose === "drift")
      throw new Error("Drift cannot be applied");
    if (!applicationJob && input.application !== undefined)
      throw new Error("Unexpected application binding");
    const httpEnv: NodeJS.ProcessEnv = {};
    let s3Backend: S3RunnerBackend | undefined;
    if (mode !== "initial-plan-only") {
      errorCode = "state_failed";
      const backend = object(input.backend);
      if (applicationJob && !identity && backend.kind !== "s3")
        throw new Error("Application requires instance S3 state");
      if (backend.kind === "s3") {
        s3Backend = validatedS3Backend(backend);
        if (
          applicationBinding &&
          s3Backend.descriptor.key !==
            `applications/${applicationBinding.tenantId}/${applicationBinding.instanceId}/terraform.tfstate`
        )
          throw new Error("Application state binding mismatch");
      } else {
        if (
          (identity
            ? backend.kind !== "federated-http"
            : backend.kind !== undefined && backend.kind !== "bootstrap") ||
          Object.keys(backend).some(
            (name) =>
              ![
                "kind",
                "address",
                "lockAddress",
                "unlockAddress",
                "username",
                "password",
              ].includes(name),
          ) ||
          backend.address !== `${expectedOrigin}/api/${brokerPath}/state` ||
          backend.lockAddress !==
            `${expectedOrigin}/api/${brokerPath}/state/lock` ||
          backend.unlockAddress !==
            `${expectedOrigin}/api/${brokerPath}/state/unlock` ||
          backend.username !== "runner" ||
          backend.password !== options.ticket
        )
          throw new Error("Backend mismatch");
        Object.assign(httpEnv, {
          TF_HTTP_ADDRESS: backend.address,
          TF_HTTP_LOCK_ADDRESS: backend.lockAddress,
          TF_HTTP_UNLOCK_ADDRESS: backend.unlockAddress,
          TF_HTTP_LOCK_METHOD: "POST",
          TF_HTTP_UNLOCK_METHOD: "POST",
          TF_HTTP_USERNAME: "runner",
          TF_HTTP_PASSWORD: options.ticket,
          TF_HTTP_RETRY_MAX: "0",
        });
      }
    }
    errorCode = "artifact_invalid";
    const savedArtifact = applying ? artifact(input.plan) : undefined;
    const decodedPlan =
      savedArtifact && applicationJob
        ? decodeProjectIamPlan(savedArtifact)
        : null;
    const savedPlan = decodedPlan?.native ?? savedArtifact;
    let iamMigration: ProjectIamMigration | null = decodedPlan?.iam ?? null;
    errorCode = "input_invalid";
    const root = resolve(options.root);
    const packageSource = resolve(
      root,
      applicationJob
        ? (executionProfile?.sourcePath ?? "application-src")
        : "accelerator",
    );
    const source = applicationJob
      ? resolve(packageSource, "application")
      : packageSource;
    const packagedFiles = await readdir(packageSource, {
      recursive: true,
    });
    if (
      packagedFiles.some(
        (path) =>
          /(^|\/)(\.terraform|\.terraform\.tfstate\.lock\.info|.*\.tfstate(?:\..*)?|.*\.tfplan|plan\.bin|saved-plan\.bin|credential\.json|.*\.log)(\/|$)/.test(
            path,
          ) ||
          /(^|\/)(landing-zone|terraform\.auto)\.tfvars(?:\.json)?$/.test(path),
      )
    )
      throw new Error("Unsafe accelerator package");
    if (
      digest(await readFile(resolve(source, ".terraform.lock.hcl"))) !==
      expectedLockHash
    )
      throw new Error("Provider lock mismatch");
    const engine = await promisify(execFile)(
      resolve(root, "tools/tofu"),
      ["version", "-json"],
      {
        env: { PATH: `${root}/tools:/usr/bin:/bin`, CHECKPOINT_DISABLE: "1" },
        timeout: Math.max(1, Math.min(10000, deadline - Date.now())),
        maxBuffer: 65536,
      },
    );
    const expectedEngine = retainedOpenTofuVersionSchema.parse(
      input.engineVersion ?? "1.12.6",
    );
    if (object(JSON.parse(engine.stdout)).terraform_version !== expectedEngine)
      throw new Error("Engine mismatch");
    if (
      applicationJob &&
      (executionProfile?.openTofuVersion ?? "1.12.6") !== expectedEngine
    )
      throw new Error("Application engine profile mismatch");
    if (
      digest(await readFile(resolve(source, "backend.tf"))) !==
      (applicationJob ? applicationBackendSourceHash : backendSourceHash)
    )
      throw new Error("Backend source mismatch");
    await startupPhase("package verified");
    workContainer = await mkdtemp(
      resolve(
        options.local ? (options.workRoot ?? tmpdir()) : tmpdir(),
        "lzc-runner-",
      ),
    );
    work = applicationJob
      ? resolve(workContainer, "application")
      : workContainer;
    if (options.local)
      pluginTemp = await mkdtemp(
        resolve(tmpdir().length <= 60 ? tmpdir() : "/tmp", "lzc-sock-"),
      );
    await cp(packageSource, workContainer, {
      recursive: true,
      mode: constants.COPYFILE_FICLONE,
      filter: (path) =>
        (input.firewallInfrastructure === true && !onDemandImage) ||
        path !== resolve(packageSource, "firewall-image.qcow2"),
    });
    if (onDemandImage && input.firewallInfrastructure === true) {
      await materializeFirewallImage(work, platformFirewallImage);
      await startupPhase("firewall image verified");
    }
    await prepareNativeProviderLock(root, work);
    if (identity && !applicationJob) {
      // Namespace workers authenticate separately. A managed admin kubeconfig
      // would put a private key in every hosted plan and state snapshot.
      const ske = resolve(work, "modules/platform-kubernetes");
      if (
        await stat(ske).then(
          () => true,
          (e: NodeJS.ErrnoException) => {
            if (e.code === "ENOENT") return false;
            throw e;
          },
        )
      )
        await writeFile(
          resolve(ske, "lzc_federation_override.tf.json"),
          JSON.stringify({
            resource: {
              stackit_ske_kubeconfig: { this: { count: 0 } },
              stackit_ske_cluster: {
                this: { access: { idp: { enabled: true, type: "stackit" } } },
              },
            },
            output: { kube_config: { value: null } },
          }),
          { flag: "wx", mode: 0o600 },
        );
      // Scope the module arguments to this verified job's private source copy.
      const modules = [
        "management",
        "landing_zone",
        "landing_zone_eu01",
        "landing_zone_eu02",
      ];
      await writeFile(
        resolve(work, "lzc_federation_override.tf.json"),
        JSON.stringify({
          module: Object.fromEntries(
            modules.map((name) => [
              name,
              { provision_static_credentials: false },
            ]),
          ),
        }),
        { flag: "wx", mode: 0o600 },
      );
    }
    if (identity && applicationJob && applicationBinding) {
      const scope = applicationAuditScope(
        applicationVariables,
        applicationBinding.instanceId,
        applicationBinding.tenantId,
      );
      if (scope) audit = await openApplicationAudit(scope, applying);
      await writeApplicationFederationConfiguration(work, Boolean(audit));
    }
    await startupPhase("source materialized");
    async function configureS3(backend: S3RunnerBackend) {
      await rm(resolve(work as string, "backend.tf"), { force: true });
      await writeFile(
        resolve(work as string, "backend.tf.json"),
        s3BackendConfiguration(backend.descriptor),
        { mode: 0o600 },
      );
      return {
        LZC_BACKEND_KIND: "s3",
        AWS_ACCESS_KEY_ID: backend.credentials.accessKeyId,
        AWS_SECRET_ACCESS_KEY: backend.credentials.secretAccessKey,
        AWS_REGION: backend.descriptor.region,
        AWS_DEFAULT_REGION: backend.descriptor.region,
      };
    }
    const backendEnv = s3Backend
      ? await configureS3(s3Backend)
      : { LZC_BACKEND_KIND: "bootstrap", ...httpEnv };
    if (mode !== "initial-plan-only" && !s3Backend)
      await writeFile(
        resolve(work, "backend.tf"),
        'terraform {\n  backend "http" {}\n}\n',
        { mode: 0o600 },
      );
    if (savedPlan)
      await writeFile(resolve(work, "saved-plan.bin"), savedPlan, {
        mode: 0o600,
      });
    else
      await writeFile(resolve(work, "landing-zone.tfvars"), input.tfvars, {
        mode: 0o600,
      });
    if (identity) {
      workload = await openWorkloadIdentity(
        work,
        identity,
        deadline,
        () => report("workload-identity", {}),
        (value) => assertions.add(value),
      );
    } else {
      await writeFile(resolve(work, "credential.json"), JSON.stringify(key), {
        mode: 0o600,
        flag: "wx",
      });
    }
    if (options.local)
      await writeFile(
        resolve(work, "runner.tfrc"),
        `provider_installation {\n  filesystem_mirror {\n    path = ${JSON.stringify(
          resolve(root, "providers"),
        )
          .replaceAll("${", () => "$${")
          .replaceAll("%{", "%%{")}\n  }\n}\ndisable_checkpoint = true\n`,
        { mode: 0o600 },
      );
    else
      await copyFile(
        resolve(root, "runner.tfrc"),
        resolve(work, "runner.tfrc"),
      );
    let activeCommand: string | undefined;
    let planObserved = false;
    let holdNativePlan: (() => void) | undefined;
    const observePlan = (
      phase:
        | "native-plan-observed"
        | "plan-command-finished"
        | "native-plan-held"
        | "native-plan-released",
    ) => {
      if (
        mode !== "application-plan" ||
        (applicationBinding?.purpose &&
          applicationBinding.purpose !== "standard")
      )
        return;
      const event = applicationPlanObservation(
        options.id,
        applicationBinding?.instanceId,
        phase,
      );
      if (event) console.log(JSON.stringify(event));
    };
    let firewallRuntime:
      | Awaited<ReturnType<typeof firewallRuntimeEnvironment>>
      | undefined;
    if (interactiveFirewall) {
      const binding = z
        .strictObject({
          version: z.literal(1),
          haAreas: z.array(z.string().regex(/^[a-z][a-z0-9-]{0,47}$/)).max(16),
          context: z.string().regex(/^[a-f0-9]{64}$/),
          policyEndpoint: z
            .string()
            .regex(/^https:\/\/(?:\d{1,3}\.){3}\d{1,3}$/)
            .optional(),
          policyPeers: z
            .array(z.string().regex(/^https:\/\/(?:\d{1,3}\.){3}\d{1,3}$/))
            .max(1)
            .default([]),
          knownCertificates: firewallRunAccessSchema.shape.certificates.default(
            [],
          ),
        })
        .parse(input.ephemeralFirewallAccess);
      await startupPhase("waiting for one-time firewall access");
      const access = await receiveFirewallAccess(options.id, report, deadline);
      access.certificates = [
        ...new Map(
          [...binding.knownCertificates, ...access.certificates].map(
            (entry) => [entry.endpoint.replace(/\/$/, ""), entry],
          ),
        ).values(),
      ];
      firewallAdministration = access.administration;
      firewallRuntime = await firewallRuntimeEnvironment(
        access,
        binding.haAreas,
        binding.context,
        work,
      );
      await materializeFirewallTls(work, expectedCommit);
      firewallPolicyEndpoint = binding.policyEndpoint;
      firewallPolicyPeers = binding.policyPeers;
      if (firewallPolicyEndpoint)
        await materializeFirewallPolicy(
          work,
          expectedCommit,
          firewallPolicyEndpoint,
        );
      stopFirewallCertificates = watchFirewallCertificates(
        options.id,
        firewallRuntime.environment.OPNSENSE_PIN_DIRECTORY!,
        report,
        deadline,
      );
      await startupPhase("one-time firewall access received");
    }
    const env: NodeJS.ProcessEnv = {
      PATH: `${root}/tools:/usr/bin:/bin`,
      HOME: work,
      ...(audit ? { TF_VAR_lzc_audit_endpoint: audit.endpoint } : {}),
      TMPDIR: pluginTemp ?? work,
      TF_IN_AUTOMATION: "true",
      TF_INPUT: "0",
      TF_CLI_CONFIG_FILE: resolve(work, "runner.tfrc"),
      ...(workload?.env ?? {
        STACKIT_SERVICE_ACCOUNT_KEY_PATH: resolve(work, "credential.json"),
      }),
      LZC_PROVIDER_MIRROR: resolve(root, "providers"),
      ...backendEnv,
      ...(firewallRuntime?.environment ?? {}),
      ...(firewallAdministration
        ? {
            TF_VAR_firewall_admin_username: firewallAdministration.username,
            TF_VAR_firewall_admin_password: firewallAdministration.password,
          }
        : {}),
    };
    let acknowledgedOutput: { text: string; truncated: boolean } | undefined;
    let invalidProgressReported = false;
    publishOutput = async (live = false) => {
      try {
        const values: unknown[] = [
          key,
          ...assertions,
          ...(firewallRuntime?.secrets ?? []),
          ...(firewallPolicy?.secrets ?? []),
          options.ticket,
          env.AWS_ACCESS_KEY_ID,
          env.AWS_SECRET_ACCESS_KEY,
          env.TF_HTTP_PASSWORD,
        ];
        const secrets: string[] = firewallAdministration
          ? Object.values(firewallAdministration).flatMap((value) => [
              value,
              JSON.stringify(value).slice(1, -1),
            ])
          : [];
        while (values.length) {
          const value = values.pop();
          if (typeof value === "string" && value.length >= 8)
            secrets.push(value, JSON.stringify(value).slice(1, -1));
          else if (value && typeof value === "object")
            values.push(...Object.values(value));
        }
        const redactions = [...new Set(secrets)].sort(
          (a, b) => b.length - a.length,
        );
        let text = startupOutput;
        let truncated = false;
        for (const [fileName, commandName] of [
          ["init", "init"],
          ["validate", "validate"],
          ["plan-events", "plan (progress)"],
          ["plan", "plan"],
          ["apply", "apply saved-plan.bin"],
          ["migration", "init -migrate-state"],
        ]) {
          const file = await open(
            resolve(work as string, `${fileName}.log`),
            "r",
          ).catch((error: NodeJS.ErrnoException) => {
            if (error.code === "ENOENT") return null;
            throw error;
          });
          if (!file) continue;
          try {
            const remaining = Math.max(
              0,
              2 * 1024 * 1024 - Buffer.byteLength(text),
            );
            const size = (await file.stat()).size;
            const buffer = Buffer.alloc(Math.min(size, remaining + 32768));
            const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
            let content = buffer.subarray(0, bytesRead).toString("utf8");
            if (live && bytesRead === size)
              content = content.slice(0, content.lastIndexOf("\n") + 1);
            if (fileName === "plan-events") {
              content = content.slice(0, content.lastIndexOf("\n") + 1);
              const progress = openTofuProgress(content);
              if (
                live &&
                activeCommand === "planning" &&
                !planObserved &&
                !progress.invalid &&
                /^OpenTofu 1\.12\.6\n/.test(progress.text)
              ) {
                planObserved = true;
                observePlan("native-plan-observed");
                holdNativePlan?.();
              }
              content = progress.text;
              if (progress.invalid && !invalidProgressReported) {
                console.error(
                  JSON.stringify({ event: "runner_progress_invalid" }),
                );
                invalidProgressReported = true;
              }
            }
            let chunk = `$ tofu ${commandName}\n${content}\n`;
            for (const secret of redactions)
              chunk = chunk.replaceAll(secret, "(sensitive value)");
            chunk = chunk.replace(
              /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,
              "(sensitive value)",
            );
            truncated ||=
              bytesRead < size || Buffer.byteLength(chunk) > remaining;
            text += new TextDecoder().decode(
              Buffer.from(chunk).subarray(0, remaining),
              { stream: true },
            );
          } finally {
            await file.close();
          }
        }
        diagnostic = { text, truncated };
        if (
          acknowledgedOutput?.text === text &&
          acknowledgedOutput.truncated === truncated
        ) {
          outputReported = true;
          return;
        }
        outputReported = false;
        await report("output", diagnostic);
        acknowledgedOutput = diagnostic;
        outputReported = true;
      } catch {
        outputReported = false;
        console.error(JSON.stringify({ event: "runner_output_failed" }));
      }
    };
    if (firewallPolicyEndpoint) {
      await startupPhase("waiting for firewall certificate approval");
      for (const endpoint of [firewallPolicyEndpoint, ...firewallPolicyPeers])
        await promisify(execFile)(
          "python3",
          [
            resolve(
              work,
              "modules/connectivity/scripts/lzc-await-certificate.py",
            ),
            endpoint,
          ],
          {
            env,
            timeout: Math.min(310000, Math.max(1, deadline - Date.now())),
            maxBuffer: 8192,
          },
        );
      firewallPolicy = await openFirewallPolicy(
        work,
        firewallPolicyEndpoint,
        env,
        firewallPolicyPeers,
      );
      Object.assign(env, firewallPolicy.environment);
    }
    await startupPhase("execution environment prepared");
    async function command(phase: string, reportStage = true) {
      if (Date.now() >= deadline) {
        errorCode = "timed_out";
        throw new Error("Deadline exceeded");
      }
      if (reportStage) await report("stage", { stage: phase });
      if (Date.now() >= deadline) {
        errorCode = "timed_out";
        throw new Error("Deadline exceeded");
      }
      let outputTimer: ReturnType<typeof setTimeout> | undefined;
      let pendingOutput: Promise<void> | undefined;
      let outputStopped = false;
      const pollOutput = () => {
        pendingOutput = publishOutput(true).finally(() => {
          if (!outputStopped) outputTimer = setTimeout(pollOutput, 500);
        });
      };
      outputTimer = setTimeout(pollOutput, 500);
      try {
        activeCommand = phase;
        const recoveryHold = createDevPlanHold(
          phase === "planning"
            ? devPlanHoldConfiguration({
                mode,
                instanceId: applicationBinding?.instanceId,
                purpose: applicationBinding?.purpose,
                origin: options.brokerOrigin,
                local: options.local,
              })
            : undefined,
          observePlan,
        );
        const stopObservation =
          phase === "planning" && mode === "application-plan"
            ? watchPlanVersion(
                work as string,
                () => activeCommand === "planning" && !planObserved,
                () => {
                  planObserved = true;
                  observePlan("native-plan-observed");
                  holdNativePlan?.();
                },
              )
            : () => {};
        try {
          await new Promise<void>((done, fail) => {
            const child = spawn(
              "/bin/bash",
              [
                resolve(root, "run-plan.sh"),
                phase,
                applying
                  ? "platform-apply"
                  : applicationBinding?.purpose === "destroy"
                    ? "application-destroy-plan"
                    : applicationBinding?.purpose === "drift"
                      ? "application-drift-plan"
                      : mode === "initial-plan-only"
                        ? mode
                        : "platform-plan",
              ],
              {
                cwd: work as string,
                env,
                stdio: ["ignore", "ignore", "ignore"],
                detached: true,
              },
            );
            holdNativePlan = () => recoveryHold.hold(child.pid, deadline);
            let killTimer: ReturnType<typeof setTimeout> | undefined;
            const stop = (signal: NodeJS.Signals) => {
              try {
                if (child.pid) process.kill(-child.pid, signal);
              } catch {}
            };
            const timeout = setTimeout(
              () => {
                errorCode = "timed_out";
                stop("SIGTERM");
                killTimer = setTimeout(() => stop("SIGKILL"), 10000);
              },
              Math.max(1, deadline - Date.now()),
            );
            const clear = () => {
              clearTimeout(timeout);
              if (killTimer) clearTimeout(killTimer);
            };
            child.once("error", () => {
              clear();
              fail(new Error("Runner process failed"));
            });
            child.once("exit", (code) => {
              activeCommand = undefined;
              if (phase === "planning" && planObserved)
                observePlan("plan-command-finished");
              if (errorCode === "timed_out") stop("SIGKILL");
              clear();
              code === 0 && errorCode !== "timed_out"
                ? done()
                : fail(new Error("Runner phase failed"));
            });
          });
        } finally {
          stopObservation();
          holdNativePlan = undefined;
          recoveryHold.close();
        }
      } finally {
        activeCommand = undefined;
        outputStopped = true;
        clearTimeout(outputTimer);
        await pendingOutput;
      }
    }
    errorCode = "init_failed";
    await command("initializing");
    await startupPhase("providers and backend initialized");
    // Migration inputs are derived from the bound State and the exact project's
    // direct IAM API. No IAM or State mutation takes place before saved-plan Apply.
    const assertionFile = resolve(work, "workload.jwt");
    const iamAuthority = identity
      ? async () =>
          exchangeWorkloadAssertion(
            identity.serviceAccount,
            await readFile(assertionFile, "utf8"),
          )
      : key;
    if (applicationJob) {
      iamStage = "discovery";
      errorCode = "state_failed";
      const variables = applicationVariables;
      if (!applying) {
        const state = await pullIamState(root, work, env, deadline);
        if (state) {
          const members = await readDirectIam(variables, state, iamAuthority);
          iamMigration = prepareProjectIamMigration({
            variables,
            state,
            members,
            purpose: applicationBinding?.purpose ?? "standard",
          });
        }
      }
      if (iamMigration) {
        await writeIamConfiguration(work, variables, iamMigration);
        if (applying && iamMigration.phase === "cleanup") {
          const state = await pullIamState(root, work, env, deadline);
          if (!state) throw new Error("iam-state-unavailable");
          const members = await readDirectIam(variables, state, iamAuthority);
          if (
            !members.members.some(
              (b) =>
                b.role === "owner" &&
                b.subject.toLowerCase() === iamMigration!.centralOwner,
            )
          )
            throw new Error("iam-central-owner-missing");
        }
      }
    }
    iamStage = undefined;
    errorCode = "validate_failed";
    await command("validating");
    if (applying) {
      errorCode = "apply_failed";
      await command("applying");
      if (
        await lstat(resolve(work, "errored.tfstate")).then(
          () => true,
          () => false,
        )
      )
        throw new Error("Recovery state present");
      if (!s3Backend && !identity) {
        errorCode = "state_failed";
        const prepared = object(
          await report("migration", { phase: "prepare" }),
        );
        s3Backend = validatedS3Backend(prepared.backend);
        Object.assign(env, await configureS3(s3Backend));
        await command("migrating", false);
        if (
          await lstat(resolve(work, "errored.tfstate")).then(
            () => true,
            () => false,
          )
        )
          throw new Error("Recovery state present");
        await report("migration", { phase: "complete" });
      }
      if (iamMigration && iamMigration.phase !== "maintenance") {
        iamStage = "verification";
        errorCode = "state_failed";
        const state = await pullIamState(root, work, env, deadline);
        if (!state) throw new Error("iam-state-unavailable");
        verifyIamCompletion(
          iamMigration,
          await readDirectIam(applicationVariables, state, iamAuthority),
        );
      }
      iamStage = undefined;
      if (firewallPolicyEndpoint && firewallPolicyPeers.length) {
        await promisify(execFile)(
          "bash",
          [
            resolve(work, "modules/firewall-config/scripts/sync-ha-peer.sh"),
            firewallPolicyEndpoint,
          ],
          {
            env: {
              ...env,
              OPNSENSE_USERNAME: env.TF_VAR_firewall_admin_username,
              OPNSENSE_PASSWORD: env.TF_VAR_firewall_admin_password,
            },
            timeout: Math.min(190000, Math.max(1, deadline - Date.now())),
            maxBuffer: 8192,
          },
        );
        await startupPhase("HA policy synchronization confirmed");
      }
      executionSucceeded = true;
      await firewallPolicy?.close();
      await publishOutput();
      await report("result", { status: "succeeded" });
      resultReported = true;
    } else {
      errorCode = "plan_failed";
      await command("planning");
      errorCode = "summary_failed";
      const readNativePlan = async () => {
        const bytes = await boundedFile(
          resolve(work as string, "plan.json"),
          32 * 1024 * 1024,
        );
        const result = JSON.parse(bytes.toString("utf8"));
        if (identity)
          verifyFederatedPlan(result, applicationBinding?.instanceId);
        return result;
      };
      let nativePlan = await readNativePlan();
      if (firewallPolicy) assertFirewallPolicyPlan(nativePlan);
      if (audit && applicationBinding?.purpose === "standard") {
        const replace = auditReplacement(nativePlan);
        if (replace) {
          env.TF_CLI_ARGS_plan = `-replace=${replace}`;
          errorCode = "plan_failed";
          await command("planning");
          errorCode = "summary_failed";
          nativePlan = await readNativePlan();
          if (auditReplacement(nativePlan))
            throw new Error("Unresolved audit pair");
        }
      }
      const exitCode = Number(
        await readFile(resolve(work, "plan.exit"), "utf8"),
      );
      const summary = summarizePlan(
        nativePlan,
        exitCode,
        `opentofu-${expectedEngine}`,
      );
      if (
        mode === "platform-plan" &&
        identity &&
        summary.checks.unknown === 3 &&
        deferredRunnerMembership(nativePlan, expectedCommit)
      ) {
        summary.deferredRunnerMembership = true;
      }
      if (
        applicationBinding?.applicationUpgradeId &&
        (applicationBinding.purpose ?? "standard") === "standard"
      ) {
        summary.upgradeSafety = classifyApplicationUpgradePlan(nativePlan);
      }
      if (input.assessApplicationDependencies === true) {
        summary.platformImpact =
          classifyPlatformApplicationImpactPlan(nativePlan);
      }
      if (
        applicationBinding?.purpose === "destroy" &&
        (summary.resources.create ||
          summary.resources.update ||
          summary.resources.replace)
      )
        throw new Error("Invalid application destroy plan");
      if (mode !== "initial-plan-only") {
        errorCode = "artifact_invalid";
        const nativeBytes = await boundedFile(
          resolve(work, "plan.bin"),
          artifactLimit,
        );
        if (
          iamMigration &&
          JSON.stringify(nativePlan.variables?.lzc_project_iam?.value) !==
            JSON.stringify(iamMigration)
        ) {
          // Native JSON object ordering is immaterial; compare canonical values.
          const canonical = (v: unknown): string =>
            Array.isArray(v)
              ? `[${v.map(canonical).join(",")}]`
              : v && typeof v === "object"
                ? `{${Object.entries(v)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`)
                    .join(",")}}`
                : JSON.stringify(v);
          if (
            canonical(nativePlan.variables?.lzc_project_iam?.value) !==
            canonical(iamMigration)
          )
            throw new Error("iam-plan-mismatch");
        }
        const bytes = iamMigration
          ? encodeProjectIamPlan(nativeBytes, iamMigration)
          : nativeBytes;
        if (!bytes.length) throw new Error("Empty artifact");
        const uploaded = object(
          await report("artifact", { data: bytes.toString("base64"), summary }),
        );
        if (uploaded.sha256 !== digest(bytes))
          throw new Error("Artifact receipt mismatch");
        errorCode = "plan_failed";
        await publishOutput();
        await firewallPolicy?.close();
        await report("result", {
          status: "succeeded",
          summary,
          artifactSha256: uploaded.sha256,
        });
        resultReported = true;
      } else {
        await publishOutput();
        await firewallPolicy?.close();
        await report(
          "result",
          planResultSchema.parse({ status: "succeeded", summary }),
        );
        resultReported = true;
      }
    }
    console.log(
      JSON.stringify({ event: "plan_finished", status: "succeeded" }),
    );
    return "succeeded";
  } catch {
    if (iamStage) {
      startupOutput +=
        iamStage === "discovery"
          ? "Error: Direct project permissions could not be verified safely. Check the bound project, central Owner and deployment service account access. No IAM migration Plan or Apply was started.\n"
          : "Error: Apply finished, but the direct project permission handover could not be confirmed. Inspect the checkpoint and current project memberships before continuing.\n";
    }
    if (work) {
      recoveryState = await lstat(resolve(work, "errored.tfstate")).then(
        () => true,
        () => false,
      );
      if (recoveryState) {
        errorCode = "state_failed";
        try {
          const path = resolve(work, "errored.tfstate");
          if (!(await lstat(path)).isFile())
            throw new Error("Invalid recovery file");
          const bytes = await boundedFile(path, artifactLimit);
          const state = object(JSON.parse(bytes.toString("utf8")));
          if (
            state.version !== 4 ||
            typeof state.lineage !== "string" ||
            !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
              state.lineage,
            ) ||
            !Number.isSafeInteger(state.serial) ||
            (state.serial as number) < 0 ||
            !Array.isArray(state.resources)
          )
            throw new Error("Invalid recovery state");
          const sha256 = digest(bytes);
          const received = object(
            await report("recovery", {
              data: bytes.toString("base64"),
              sha256,
            }),
          );
          if (received.sha256 !== sha256)
            throw new Error("Recovery receipt mismatch");
          await rm(path);
          recoveryState = false;
        } catch {}
      }
    }
    await publishOutput();
    try {
      await report("result", { status: "failed", errorCode });
      resultReported = true;
    } catch {}
    console.error(
      JSON.stringify({ event: "plan_finished", status: "failed", errorCode }),
    );
    return "failed";
  } finally {
    await firewallPolicy?.close().catch(() => {
      console.error(
        JSON.stringify({ event: "firewall_temporary_key_cleanup_failed" }),
      );
    });
    await stopFirewallCertificates?.();
    await audit?.close();
    await workload?.close();
    if (
      options.local &&
      options.workRoot &&
      (!resultReported || !outputReported) &&
      diagnostic
    )
      await writeFile(
        resolve(options.workRoot, "completion-report.json"),
        JSON.stringify({
          schemaVersion: 1,
          executionSucceeded,
          errorCode,
          output: diagnostic,
        }),
        { mode: 0o600 },
      ).catch(() => {});
    if (pluginTemp) await rm(pluginTemp, { recursive: true, force: true });
    if (work) {
      if (recoveryState) {
        for (const entry of await readdir(work))
          if (entry !== "errored.tfstate")
            await rm(resolve(work, entry), { recursive: true, force: true });
        if (workContainer && workContainer !== work)
          for (const entry of await readdir(workContainer))
            if (resolve(workContainer, entry) !== work)
              await rm(resolve(workContainer, entry), {
                recursive: true,
                force: true,
              });
      } else await rm(workContainer ?? work, { recursive: true, force: true });
    }
  }
}
