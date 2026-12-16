import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { StackitRetirementCloud } from "@lzc/contracts/recovery";
import pg from "pg";
import { z } from "zod";
import { buildApp } from "./app.js";
import { FederatedApplicationState } from "./applications/federated-state.js";
import { ApplicationGovernanceMonitor } from "./applications/governance-monitor.js";
import { ApplicationLifetimeRetirement } from "./applications/lifetime-retirement.js";
import { NamespaceOrders } from "./applications/namespaces.js";
import { Applications } from "./applications/service.js";
import {
  AssistantModelServing,
  modelServingConfiguration,
} from "./assistant/model-serving.js";
import { AssistantConversations } from "./assistant/service.js";
import { GitHubClient } from "./auth/github-client.js";
import type { AuthServices } from "./auth/routes.js";
import { SecretsManagerTokenStore } from "./auth/secrets.js";
import { configuredStackitFlow } from "./auth/stackit-device.js";
import { StackitIdentities } from "./auth/stackit-identities.js";
import { StackitOrganizationProofs } from "./auth/stackit-organization-proofs.js";
import type { StackitServices } from "./auth/stackit-routes.js";
import { StackitSessions } from "./auth/stackit-sessions.js";
import { PostgresAuthStore } from "./auth/store.js";
import { Configurations } from "./configurations/service.js";
import { PostgresCloudCatalogues } from "./credentials/catalogues.js";
import { PostgresCredentialProfiles } from "./credentials/profiles.js";
import {
  MigrationGuardedSecrets,
  VaultCredentialSecrets,
} from "./credentials/secrets.js";
import { workloadDiscovery } from "./credentials/workload-discovery.js";
import { WorkloadFederation } from "./credentials/workload-federation.js";
import { Backends } from "./deployments/backends.js";
import { Preparations } from "./deployments/preparations.js";
import { Repositories } from "./github/repositories.js";
import { createMailTransport, mailSettings } from "./notifications/mail.js";
import {
  NotificationDelivery,
  Notifications,
} from "./notifications/service.js";
import { Invitations } from "./organisation/invitations.js";
import { PostgresOrganisations } from "./organisation/service.js";
import { CloudFoundryPlanRunner } from "./plans/cloud-foundry.js";
import { ArtifactCrypto } from "./plans/crypto.js";
import { PlatformExecution } from "./plans/execution.js";
import {
  deferredInspection,
  readCatalogue,
} from "./plans/inspection-catalogue.js";
import { LocalPlanRunner } from "./plans/local.js";
import { configuredCycles, hostedCycles } from "./plans/private-cycle.js";
import { configuredSkeCheck } from "./plans/private-ske.js";
import { retainedRunnerPackages } from "./plans/retained-runners.js";
import { RunnerCleanup } from "./plans/runner-cleanup.js";
import { RunnerPool, runnerPoolSize } from "./plans/runner-pool.js";
import { Plans } from "./plans/service.js";
import { RetirementAutomation } from "./retirements/automation.js";
import { ApplicationRetirementCustody } from "./retirements/customer-state.js";
import { RetirementExecution } from "./retirements/execution.js";
import { RetirementPreparation } from "./retirements/preparation.js";
import { Retirements } from "./retirements/service.js";
import { RetirementStartSource } from "./retirements/start-source.js";
import { databaseConfig } from "./storage/database.js";
import { VaultConnection } from "./storage/vault.js";

const repositories = new Repositories();
if (process.env.LZC_DEVELOPMENT_AUTH === "true")
  throw new Error(
    "Development login is only available in the separate Ubuntu workstation starter",
  );
let retirementAutomation: RetirementAutomation | undefined;
let retirementExecution: RetirementExecution | undefined;
let retirementPreparation: RetirementPreparation | undefined;
let plans: Plans | undefined;
let backends: Backends | undefined;
let catalogues: PostgresCloudCatalogues | undefined;
let pool: pg.Pool | undefined;
let runnerVault: VaultConnection | undefined;
let auth: AuthServices | undefined;
let credentials: PostgresCredentialProfiles | undefined;
let namespaces: NamespaceOrders | undefined;
let applications: Applications | undefined;
let applicationGovernanceMonitor: ApplicationGovernanceMonitor | undefined;
let applicationLifetimeRetirement: ApplicationLifetimeRetirement | undefined;
let stackit: StackitServices | undefined;
let applicationRunner: CloudFoundryPlanRunner | undefined;
let applicationRunnerPackageId: string | undefined;
let runnerPool: RunnerPool | undefined;
let runnerCleanup: RunnerCleanup | undefined;
const warmRunnerCount = runnerPoolSize(process.env.LZC_RUNNER_POOL_SIZE);
const executionEnabled = process.env.LZC_EXECUTION_ENABLED === "true";
const applicationExecutionEnabled =
  process.env.LZC_APPLICATION_EXECUTION_ENABLED === "true";
if (
  process.env.LZC_APPLICATION_LIFETIME_RETIREMENT_ENABLED === "true" &&
  (process.env.LZC_APPLICATION_GOVERNANCE_ENABLED !== "true" ||
    process.env.LZC_RETIREMENTS_ENABLED !== "true" ||
    !applicationExecutionEnabled)
)
  throw new Error(
    "Application lifetime retirement requires governance and the qualified retirement engine",
  );
if (
  applicationExecutionEnabled &&
  (!executionEnabled || process.env.LZC_APPLICATIONS_ENABLED !== "true")
)
  throw new Error(
    "Application execution requires execution and applications configuration",
  );
const artifactCrypto = executionEnabled
  ? new ArtifactCrypto(process.env.LZC_DEPLOYMENT_ARTIFACT_KEY ?? "")
  : undefined;
if (warmRunnerCount > 0 && !executionEnabled)
  throw new Error("runner_pool_execution_required");
if (
  executionEnabled &&
  (process.env.LZC_AUTH_ENABLED !== "true" ||
    process.env.LZC_PLANS_ENABLED !== "true")
)
  throw new Error(
    "Execution requires authentication and plan runner configuration",
  );
const discovery = !process.env.LZC_WORKLOAD_PUBLIC_JWKS
  ? undefined
  : workloadDiscovery(
      process.env.LZC_PUBLIC_ORIGIN ?? "",
      process.env.LZC_WORKLOAD_PUBLIC_JWKS,
    );
if (process.env.LZC_WORKLOAD_SIGNING_PEM && !discovery)
  throw new Error("Workload signer requires published keys");
const federation =
  discovery && process.env.LZC_WORKLOAD_SIGNING_PEM
    ? new WorkloadFederation(discovery, process.env.LZC_WORKLOAD_SIGNING_PEM)
    : undefined;

if (process.env.LZC_WORKLOAD_FEDERATION_REQUIRED === "true" && !federation)
  throw new Error("Required workload federation is unavailable");

if (process.env.LZC_AUTH_ENABLED === "true") {
  const required = (key: string) => {
    const value = process.env[key];
    if (!value) throw new Error("Authentication configuration incomplete");
    return value;
  };
  const origin = required("LZC_PUBLIC_ORIGIN");
  const primaryStackit = process.env.LZC_STACKIT_DEVICE_ENABLED === "true";
  const createStackitFlow = primaryStackit
    ? configuredStackitFlow(process.env)
    : undefined;
  const clientId = process.env.LZC_GITHUB_CLIENT_ID ?? "";
  const clientSecret = process.env.LZC_GITHUB_CLIENT_SECRET ?? "";
  if (
    (!primaryStackit && (!clientId || !clientSecret)) ||
    !!clientId !== !!clientSecret
  )
    throw new Error("GitHub configuration incomplete");
  pool = new pg.Pool(databaseConfig());
  pool.on("error", () => {
    console.error(JSON.stringify({ event: "database_pool_error" }));
  });
  // Readiness is checked before opening the HTTP listener.
  await pool.query("SELECT * FROM lzc_auth.resolve_session($1)", [
    "startup-readiness-not-a-token",
  ]);
  const secretConfig = {
    address: required("LZC_SECRETS_ADDRESS"),
    instance: required("LZC_SECRETS_INSTANCE_ID"),
    username: required("LZC_SECRETS_USERNAME"),
    password: required("LZC_SECRETS_PASSWORD"),
  };
  runnerVault = new VaultConnection(secretConfig);
  const vaultCredentials = new VaultCredentialSecrets(runnerVault);
  const credentialSecrets = new MigrationGuardedSecrets(
    pool,
    vaultCredentials,
    federation !== undefined,
  );
  credentials = new PostgresCredentialProfiles(
    pool,
    credentialSecrets,
    undefined,
    federation,
    federation ? vaultCredentials : undefined,
    artifactCrypto,
  );
  catalogues = new PostgresCloudCatalogues(
    pool,
    credentialSecrets,
    undefined,
    federation,
  );
  backends =
    artifactCrypto && !federation
      ? new Backends(pool, artifactCrypto)
      : undefined;
  const federatedApplication =
    federation && applicationExecutionEnabled
      ? {
          state: new FederatedApplicationState(
            federation,
            new StackitRetirementCloud(),
            z
              .array(z.uuid())
              .min(1)
              .max(32)
              .parse(
                JSON.parse(required("LZC_RETIREMENT_CONTROL_PROJECT_IDS")),
              ),
          ),
          issueAssertion: federation.issueAssertion.bind(federation),
        }
      : undefined;
  if (
    !federation &&
    process.env.LZC_APPLICATION_GOVERNANCE_ENABLED === "true"
  ) {
    if (
      !artifactCrypto ||
      !backends ||
      process.env.LZC_APPLICATIONS_ENABLED !== "true"
    )
      throw new Error(
        "Application governance requires execution and applications configuration",
      );
    applicationGovernanceMonitor = new ApplicationGovernanceMonitor(pool, {
      secrets: credentialSecrets,
      crypto: artifactCrypto,
      backends,
    });
  }
  if (
    federation &&
    federatedApplication &&
    process.env.LZC_APPLICATION_GOVERNANCE_ENABLED === "true"
  ) {
    applicationGovernanceMonitor = new ApplicationGovernanceMonitor(pool, {
      federation,
      state: federatedApplication.state,
    });
  }
  const runnerConfiguration = () => ({
    username: required("LZC_RUNNER_CF_USERNAME"),
    password: required("LZC_RUNNER_CF_PASSWORD"),
    spaceId: required("LZC_RUNNER_SPACE_ID"),
    templateId: required("LZC_RUNNER_TEMPLATE_ID"),
  });
  const inspectionRoot = executionEnabled
    ? required("LZC_RUNNER_INSPECTION_DIR")
    : undefined;
  const dropletId = executionEnabled
    ? required("LZC_RUNNER_DROPLET_ID")
    : undefined;
  const catalogueStart = performance.now();
  const signed =
    inspectionRoot &&
    dropletId &&
    (process.env.VCAP_APPLICATION || process.env.LZC_INSPECTION_RECEIPT)
      ? await readCatalogue(
          join(inspectionRoot, ".."),
          {
            spaceId: required("LZC_RUNNER_SPACE_ID"),
            templateId: required("LZC_RUNNER_TEMPLATE_ID"),
            dropletId,
          },
          required("LZC_INSPECTION_RECEIPT"),
        )
      : undefined;
  const currentInspection = async (
    root: string,
    broker: "platform" | "application",
  ) => {
    const jobs = "/tmp/lzc-" + broker + "-inspection";
    return signed
      ? deferredInspection(signed.catalogue, signed.catalogue[broker], () =>
          LocalPlanRunner.openQualified(
            root,
            jobs,
            broker,
            signed.catalogue[broker],
          ),
        )
      : LocalPlanRunner.open(root, jobs, broker);
  };
  const platformInspection = inspectionRoot
    ? await currentInspection(inspectionRoot, "platform")
    : undefined;
  const retained = executionEnabled
    ? await retainedRunnerPackages(
        signed?.history ?? process.env.LZC_RETAINED_RUNNERS,
        runnerConfiguration(),
        dropletId,
        inspectionRoot,
        platformInspection?.packageId,
        signed?.catalogue,
      )
    : { platform: [], application: [], retirement: [] };
  if (signed)
    console.info(
      JSON.stringify({
        event: "inspection_catalogue_ready",
        packages: Object.keys(signed.catalogue.descriptions).length,
        ms: Math.round(performance.now() - catalogueStart),
      }),
    );
  if (process.env.LZC_PLANS_ENABLED === "true") {
    runnerCleanup = new RunnerCleanup(
      pool,
      new CloudFoundryPlanRunner(runnerConfiguration()),
      origin,
    );
    runnerPool = new RunnerPool(
      pool,
      artifactCrypto,
      new CloudFoundryPlanRunner({
        ...runnerConfiguration(),
        ...(dropletId ? { dropletId } : {}),
      }),
      {
        size: warmRunnerCount,
        origin,
        spaceId: runnerConfiguration().spaceId,
        templateId: runnerConfiguration().templateId,
        ...(dropletId ? { dropletId } : {}),
      },
    );
    await pool.query("SELECT id FROM lzc.runner_pool_slots LIMIT 0");
  }
  if (applicationExecutionEnabled && inspectionRoot && dropletId) {
    const inspection = await currentInspection(inspectionRoot, "application");
    if (!inspection.applicationMaintenanceEnabled)
      throw new Error("Application maintenance runner required");
    applicationRunnerPackageId = dropletId;
    applicationRunner = new CloudFoundryPlanRunner({
      ...runnerConfiguration(),
      broker: "application",
      dropletId,
      inspection,
      ...(runnerPool ? { warm: runnerPool } : {}),
    });
  }
  if (process.env.LZC_PLANS_ENABLED === "true") {
    plans = new Plans(
      pool,
      credentials,
      credentialSecrets,
      repositories,
      new CloudFoundryPlanRunner({
        ...runnerConfiguration(),
        ...(platformInspection && dropletId
          ? { inspection: platformInspection, dropletId }
          : {}),
        ...(runnerPool ? { warm: runnerPool } : {}),
      }),
      origin,
      artifactCrypto
        ? new PlatformExecution(artifactCrypto, backends)
        : undefined,
      (session) => new SecretsManagerTokenStore(secretConfig).get(session),
      federation,
      retained.platform,
    );
  }
  if (process.env.LZC_RETIREMENTS_ENABLED === "true") {
    if (
      !executionEnabled ||
      !artifactCrypto ||
      !platformInspection ||
      !dropletId ||
      !applicationRunner
    )
      throw new Error("Retirement execution dependencies required");
    const controlProjectIds = z
      .array(z.uuid())
      .min(1)
      .max(32)
      .parse(JSON.parse(required("LZC_RETIREMENT_CONTROL_PROJECT_IDS")));
    const retirementRunner = new CloudFoundryPlanRunner({
      ...runnerConfiguration(),
      broker: "retirement",
      dropletId,
      inspection: platformInspection,
      ...(runnerPool ? { warm: runnerPool } : {}),
    });
    const cloud = new StackitRetirementCloud();
    const custody = federation
      ? new ApplicationRetirementCustody(
          pool,
          artifactCrypto,
          credentials,
          cloud,
          controlProjectIds,
        )
      : undefined;
    retirementPreparation = new RetirementPreparation(
      pool,
      artifactCrypto,
      backends ?? new Backends(pool, artifactCrypto),
      credentials,
      credentialSecrets,
      cloud,
      controlProjectIds,
      retirementRunner,
      applicationRunner,
      custody,
      retained.retirement,
      retained.application,
    );
    retirementExecution = new RetirementExecution(
      pool,
      artifactCrypto,
      credentials,
      credentialSecrets,
      cloud,
      controlProjectIds,
      retirementRunner,
      origin,
      process.env.LZC_APPLICATION_LIFETIME_RETIREMENT_ENABLED === "true",
      federation?.issueAssertion.bind(federation),
      custody,
      false,
      retained.retirement,
    );
    retirementAutomation = new RetirementAutomation(
      pool,
      retirementExecution,
      Boolean(custody),
    );
    if (process.env.LZC_APPLICATION_LIFETIME_RETIREMENT_ENABLED === "true") {
      if (!applicationGovernanceMonitor && !custody)
        throw new Error(
          "Application lifetime retirement requires application governance",
        );
      applicationLifetimeRetirement = new ApplicationLifetimeRetirement(
        pool,
        retirementPreparation,
        retirementExecution,
        Boolean(custody),
      );
    }
  }
  await pool.query("SELECT id FROM lzc.credential_profiles LIMIT 0");
  await pool.query("SELECT id FROM lzc.configurations LIMIT 0");
  if (process.env.LZC_APPLICATIONS_ENABLED === "true") {
    await pool.query(
      "SELECT id FROM lzc.application_template_versions LIMIT 0",
    );
    if (process.env.LZC_APPLICATION_RECOVERY_REVIEWS_ENABLED === "true")
      await pool.query(
        "SELECT job_id, 'lzc_auth.application_recovery_reconciliation_context(uuid,uuid)'::regprocedure FROM lzc.application_recovery_reviews LIMIT 0",
      );
    if (executionEnabled && process.env.LZC_NAMESPACE_BINDING_IDS) {
      if (!runnerVault || !artifactCrypto)
        throw Error("Namespace storage unavailable");
      namespaces = await NamespaceOrders.load(
        process.env.LZC_NAMESPACE_BINDING_IDS,
        runnerVault,
        pool,
        artifactCrypto,
      );
    }
    applications = new Applications(
      pool,
      credentials,
      federation ? undefined : credentialSecrets,
      backends,
      applicationRunner
        ? { runner: applicationRunner, retained: retained.application, origin }
        : undefined,
      artifactCrypto,
      artifactCrypto ? plans : undefined,
      {
        ...(federatedApplication ? { federation: federatedApplication } : {}),
        recoveryReviewsEnabled:
          !federation &&
          process.env.LZC_APPLICATION_RECOVERY_REVIEWS_ENABLED === "true",
        ...(namespaces ? { namespaces } : {}),
        governanceEnabled: Boolean(applicationGovernanceMonitor),
        lifetimeRetirementEnabled: Boolean(applicationLifetimeRetirement),
        projectPermissions: async (session, region) => {
          const snapshot = await catalogues?.automatic(session, region);
          return snapshot?.projectPermissions?.status === "available"
            ? snapshot.projectPermissions.options.map((p) => p.value)
            : [];
        },
      },
    );
  }
  auth = {
    origin,
    clientId,
    primaryStackit,
    githubEnabled: !!clientId,
    store: new PostgresAuthStore(pool),
    ...(artifactCrypto
      ? { pendingFlows: { pool, crypto: artifactCrypto } }
      : {}),
    github: new GitHubClient({
      clientId,
      clientSecret,
      callback: `${origin}/auth/github/callback`,
    }),
    tokens: new SecretsManagerTokenStore(secretConfig),
    ...(primaryStackit && artifactCrypto && process.env.LZC_STACKIT_CLIENT_ID
      ? {
          stackitSessions: new StackitSessions(
            pool,
            artifactCrypto,
            process.env.LZC_STACKIT_CLIENT_ID,
            undefined,
            undefined,
            new StackitOrganizationProofs(pool),
          ),
        }
      : {}),
  };
  if (process.env.LZC_STACKIT_DEVICE_ENABLED === "true") {
    if (artifactCrypto)
      await pool.query(
        "SELECT scope,key_hash,payload,lease,expires_at FROM lzc_auth.pending_stackit_flows LIMIT 0",
      );
    if (!createStackitFlow)
      throw new Error("Configured STACKIT PKCE flow required");
    await pool.query("SELECT user_id FROM lzc.stackit_identities LIMIT 0");
    await pool.query(
      "SELECT user_id FROM lzc.stackit_organization_access LIMIT 0",
    );
    stackit = {
      identities: new StackitIdentities(pool),
      organisations: new PostgresOrganisations(pool),
      createFlow: createStackitFlow,
      authFlow: "authorization-code",
    };
  }
}

const mailConfig = mailSettings(process.env);
const mailTransport = mailConfig ? createMailTransport(mailConfig) : undefined;
const notificationCrypto = mailConfig
  ? new ArtifactCrypto(process.env.LZC_DEPLOYMENT_ARTIFACT_KEY ?? "")
  : undefined;
const delivery =
  pool && mailConfig && mailTransport && notificationCrypto
    ? new NotificationDelivery(
        pool,
        mailConfig.origin,
        mailTransport,
        notificationCrypto,
        await readFile(new URL("../assets/stackit-mail.png", import.meta.url)),
        Math.ceil(3600 / mailConfig.ratePerHour),
      )
    : undefined;
const privateSkeCheck = configuredSkeCheck();
const runnerIds = process.env.LZC_PRIVATE_RUNNER_TARGET_IDS;
if (
  executionEnabled &&
  runnerIds &&
  (!runnerVault ||
    !pool ||
    !artifactCrypto ||
    process.env.LZC_PRIVATE_CYCLE_TARGETS)
)
  throw Error("Private runner execution configuration incomplete");
const privateCycles = !executionEnabled
  ? undefined
  : runnerIds && runnerVault && pool && artifactCrypto
    ? await hostedCycles(runnerIds, runnerVault, pool, artifactCrypto)
    : configuredCycles(pool, artifactCrypto);
const app = buildApp({
  ...(privateCycles ? { privateCycles } : {}),
  ...(privateSkeCheck ? { privateSkeCheck } : {}),
  ...(discovery ? { workloadDiscovery: discovery } : {}),
  ...(retirementExecution ? { retirementExecution } : {}),
  ...(federation ? { workloadFederation: federation } : {}),
  ...(pool &&
  artifactCrypto &&
  executionEnabled &&
  process.env.LZC_RETIREMENTS_ENABLED === "true"
    ? {
        retirements: new Retirements(
          pool,
          new RetirementStartSource(pool, artifactCrypto, backends),
          privateCycles ?? undefined,
        ),
        ...(retirementAutomation ? { retirementAutomation } : {}),
        ...(retirementPreparation ? { retirementPreparation } : {}),
      }
    : {}),
  ...(pool ? { notifications: new Notifications(pool, !!mailConfig) } : {}),
  repositories,
  ...(pool && process.env.LZC_ASSISTANT_ENABLED === "true"
    ? {
        assistant: new AssistantConversations(
          pool,
          new AssistantModelServing(
            modelServingConfiguration(process.env),
            fetch,
            (diagnostic): void => {
              app.log.warn(diagnostic, "Assistant transport failure");
            },
            (usage) =>
              app.log.info(
                { event: "assistant_inference_usage", ...usage },
                "Assistant inference usage",
              ),
          ),
          catalogues,
          (timing) =>
            app.log.info(
              { event: "assistant_phase_completed", ...timing },
              "Assistant phase completed",
            ),
        ),
      }
    : {}),
  ...(pool
    ? {
        organisations: new PostgresOrganisations(pool),
        configurations: new Configurations(pool),
        invitations: new Invitations(
          pool,
          mailConfig ? notificationCrypto : undefined,
        ),
      }
    : {}),
  ...(catalogues ? { catalogues } : {}),
  ...(applications ? { applications } : {}),
  ...(applications && applicationRunner && applicationRunnerPackageId
    ? {
        applicationRunner: {
          applications,
          binding: {
            runnerPackageId: applicationRunnerPackageId,
            acceleratorRevision: applicationRunner.acceleratorCommit,
            providerLockSha256:
              "d40debbff204aee590c2a76d09f6ad3234643329b438fd5c6497de60687f6fa5",
          },
        },
      }
    : {}),
  ...(plans ? { plans } : {}),
  ...(runnerPool ? { runnerPool } : {}),
  ...(backends ? { backends } : {}),
  ...(pool && credentials
    ? {
        preparations: new Preparations(
          pool,
          repositories,
          credentials,
          executionEnabled,
          plans?.acceleratorCommit,
          catalogues,
        ),
      }
    : {}),
  ...(process.env.LZC_WEB_ROOT ? { webRoot: process.env.LZC_WEB_ROOT } : {}),
  ...(auth ? { auth } : {}),
  ...(stackit ? { stackit } : {}),
  ...(credentials ? { credentials } : {}),
});
let automationMaintenance: Promise<void> | undefined;
const automationTimer = retirementAutomation
  ? setInterval(() => {
      if (automationMaintenance) return;
      automationMaintenance = retirementAutomation!
        .tick()
        .catch(() => {
          app.log.warn(
            { event: "retirement_automation_failed" },
            "Retirement automation requires review",
          );
        })
        .finally(() => {
          automationMaintenance = undefined;
        });
    }, 15000)
  : undefined;
automationTimer?.unref();
let governanceMaintenance: Promise<unknown> | undefined;
const governanceTimer = applicationGovernanceMonitor
  ? setInterval(() => {
      if (governanceMaintenance) return;
      governanceMaintenance = applicationGovernanceMonitor!
        .tick()
        .catch(() => {
          app.log.warn(
            { event: "application_governance_observation_failed" },
            "Application budget observation requires review",
          );
        })
        .finally(() => {
          governanceMaintenance = undefined;
        });
    }, 15000)
  : undefined;
governanceTimer?.unref();
let lifetimeMaintenance: Promise<unknown> | undefined;
const lifetimeTimer = applicationLifetimeRetirement
  ? setInterval(() => {
      if (lifetimeMaintenance) return;
      lifetimeMaintenance = applicationLifetimeRetirement!
        .tick()
        .catch(() => {
          app.log.warn(
            { event: "application_lifetime_retirement_failed" },
            "Application lifetime retirement requires review",
          );
        })
        .finally(() => {
          lifetimeMaintenance = undefined;
        });
    }, 15000)
  : undefined;
lifetimeTimer?.unref();
let notificationMaintenance: Promise<unknown> | undefined;
const maintainNotifications = () => {
  if (notificationMaintenance || !pool) return;
  notificationMaintenance = pool
    .query("SELECT lzc_auth.notification_maintenance()")
    .then(() => delivery?.maintain())
    .catch(() =>
      app.log.warn(
        { event: "notification_delivery_failed" },
        "Notification delivery requires review",
      ),
    )
    .finally(() => {
      notificationMaintenance = undefined;
    });
};
const notificationTimer = pool
  ? setInterval(maintainNotifications, 15000)
  : undefined;
notificationTimer?.unref();
let maintaining = false;
const maintenance = plans
  ? setInterval(() => {
      if (maintaining) return;
      maintaining = true;
      void plans
        ?.maintain()
        .catch(() =>
          app.log.warn({ event: "plan_cleanup_failed" }, "Plan cleanup failed"),
        )
        .finally(() => {
          maintaining = false;
        });
    }, 30000)
  : undefined;
maintenance?.unref();
let runnerMaintenance: Promise<void> | undefined;
const maintainRunners = () => {
  if (runnerMaintenance) return runnerMaintenance;
  runnerMaintenance = (runnerPool?.maintain() ?? Promise.resolve())
    .catch(() => {
      app.log.warn(
        { event: "runner_pool_maintenance_failed" },
        "Runner pool maintenance failed",
      );
    })
    .finally(() => {
      runnerMaintenance = undefined;
    });
  return runnerMaintenance;
};
const poolMaintenance = runnerPool
  ? setInterval(() => void maintainRunners(), 5000)
  : undefined;
poolMaintenance?.unref();
let cleanupMaintenance: Promise<void> | undefined;
const cleanupTimer = runnerCleanup
  ? setInterval(() => {
      if (cleanupMaintenance) return;
      cleanupMaintenance = runnerCleanup!
        .maintain()
        .then((summary) => {
          if (summary)
            app.log[
              summary.confirmationErrors || summary.cleanupErrors
                ? "warn"
                : "info"
            ](
              { event: "runner_retention", ...summary },
              "Runner retention checked",
            );
        })
        .catch(() =>
          app.log.warn(
            { event: "runner_retention_failed" },
            "Runner retention failed",
          ),
        )
        .finally(() => {
          cleanupMaintenance = undefined;
        });
    }, 60000)
  : undefined;
cleanupTimer?.unref();
app.addHook("onClose", async () => {
  clearInterval(lifetimeTimer);
  await lifetimeMaintenance;
  clearInterval(governanceTimer);
  await governanceMaintenance;
  clearInterval(automationTimer);
  await automationMaintenance;
  clearInterval(notificationTimer);
  await notificationMaintenance;
  mailTransport?.close();
  clearInterval(maintenance);
  clearInterval(poolMaintenance);
  clearInterval(cleanupTimer);
  await runnerMaintenance;
  await cleanupMaintenance;
  await pool?.end();
});
const port = Number(process.env.PORT ?? "3000");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    void app.close().catch(() => {
      process.exitCode = 1;
    });
  });
}
try {
  namespaces?.register(app);
  await app.listen({ port, host: process.env.HOST ?? "127.0.0.1" });
  console.info(
    JSON.stringify({
      event: "api_listening",
      ms: Math.round(process.uptime() * 1000),
    }),
  );
  void maintainRunners();
  maintainNotifications();
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
