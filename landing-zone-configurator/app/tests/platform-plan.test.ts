import { spawnSync } from "node:child_process";
import {
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  X509Certificate,
} from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { rootCertificates } from "node:tls";
import { fileURLToPath } from "node:url";
import {
  FirewallRunAccessReceiver,
  platformUpgradeAcceleratorCommit,
  sealFirewallCertificates,
  sealFirewallRunAccess,
} from "@lzc/contracts";
import {
  type ConfigurationRecord,
  catalogue,
  createDraft,
  createEditorConfiguration,
  editCommonInput,
  type JsonValue,
  readSavedDraft,
  recordDraft,
  recordValues,
  savedDraft,
  serializeTfvars,
  type Template,
} from "@lzc/domain";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../apps/api/src/app.js";
import { Applications } from "../apps/api/src/applications/service.js";
import { newSessionToken } from "../apps/api/src/auth/github-flow.js";
import {
  PostgresAuthStore,
  type Session,
  tokenHash,
} from "../apps/api/src/auth/store.js";
import {
  CredentialError,
  PostgresCredentialProfiles,
} from "../apps/api/src/credentials/profiles.js";
import { Backends, contentHash } from "../apps/api/src/deployments/backends.js";
import {
  acceleratorCommit,
  Preparations,
  preparationManifest,
} from "../apps/api/src/deployments/preparations.js";
import { PostgresOrganisations } from "../apps/api/src/organisation/service.js";
import { ArtifactCrypto } from "../apps/api/src/plans/crypto.js";
import {
  PlatformExecution,
  sha256,
  stableStateKey,
} from "../apps/api/src/plans/execution.js";
import { FirewallRelay } from "../apps/api/src/plans/firewall-relay.js";
import { RunnerPool } from "../apps/api/src/plans/runner-pool.js";
import { Plans } from "../apps/api/src/plans/service.js";
import { withTenant } from "../apps/api/src/storage/database.js";
import { migrate } from "../apps/api/src/storage/migrations.js";
import { inWorkspace } from "../integration/fixture-workspace.js";

const enabled = process.env.LZC_PLAN_DATABASE_TEST === "true";
const container = `lzc-platform-plan-test-${randomUUID()}`;
let admin: pg.Client | undefined;
let testAdminConnection: pg.ClientConfig;
let migration: pg.Client | undefined;
let pool: pg.Pool;
let identity = 5000;
const summary = {
  schemaVersion: 1,
  execution: "plan-only",
  applyAllowed: false,
  result: "changes",
  resources: {
    unchanged: 0,
    create: 1,
    update: 0,
    delete: 0,
    replace: 0,
    read: 0,
  },
  drift: { unchanged: 0, create: 0, update: 0, delete: 0, replace: 0, read: 0 },
  changedOutputs: 1,
  checks: { pass: 0, fail: 0, error: 0, unknown: 0 },
  destructive: false,
  completeness: "complete",
} as const;
function docker(args: string[]) {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    timeout: 120000,
  });
  if (result.status !== 0)
    throw new Error("Isolated platform-plan database command failed");
  return result.stdout.trim();
}

async function waitForRunnerBinding(ticket: string) {
  await vi.waitFor(async () => {
    const recorded = await admin!.query(
      "SELECT runner_droplet_id FROM lzc.plan_runs WHERE ticket_hash=$1",
      [tokenHash(ticket)],
    );
    expect(recorded.rows[0]?.runner_droplet_id).toBeTruthy();
  });
}

describe.skipIf(!enabled)(
  "isolated PostgreSQL Platform Plan -> Apply broker",
  () => {
    beforeAll(async () => {
      const password = randomBytes(32).toString("base64url");
      docker([
        "run",
        "--detach",
        "--name",
        container,
        "--label",
        "io.stackit.lzc.platform-plan-test=true",
        "--publish",
        "127.0.0.1::5432",
        "--env",
        "POSTGRES_DB=configurator_test",
        "--env",
        `POSTGRES_PASSWORD=${password}`,
        "postgres:17",
      ]);
      const inspection = JSON.parse(docker(["inspect", container]))[0];
      const binding = inspection.NetworkSettings.Ports["5432/tcp"][0];
      if (binding.HostIp !== "127.0.0.1")
        throw new Error("Refusing nonlocal test database");
      const config = {
        host: "127.0.0.1",
        port: Number(binding.HostPort),
        database: "configurator_test",
      };
      testAdminConnection = { ...config, user: "postgres", password };
      for (let attempt = 0; attempt < 60; attempt++) {
        const candidate = new pg.Client({
          ...config,
          user: "postgres",
          password,
        });
        try {
          await candidate.connect();
          admin = candidate;
          break;
        } catch {
          await candidate.end();
          await setTimeout(100);
        }
      }
      if (!admin) throw new Error("Isolated database not ready");
      await admin.query(
        "CREATE ROLE configurator_migration LOGIN PASSWORD 'migration-test-only'; CREATE ROLE configurator_app LOGIN PASSWORD 'runtime-test-only'; ALTER DATABASE configurator_test OWNER TO configurator_migration",
      );
      migration = new pg.Client({
        ...config,
        user: "configurator_migration",
        password: "migration-test-only",
      });
      await migration.connect();
      await migrate(
        migration,
        fileURLToPath(new URL("../apps/api/db/", import.meta.url)),
      );
      await migrate(
        migration,
        fileURLToPath(new URL("../apps/api/db/", import.meta.url)),
      );
      pool = new pg.Pool({
        ...config,
        user: "configurator_app",
        password: "runtime-test-only",
        max: 5,
      });
    }, 120000);
    afterAll(async () => {
      await pool?.end();
      await migration?.end();
      await admin?.end();
      if (enabled) docker(["rm", "--force", "--volumes", container]);
    });

    it("shares warm capacity and single-use dispatch across three API controllers", async () => {
      const config = {
        size: 2,
        origin: `https://${randomUUID()}.example`,
        spaceId: randomUUID(),
        templateId: randomUUID(),
        dropletId: randomUUID(),
      };
      const crypto = new ArtifactCrypto(randomBytes(32).toString("base64"));
      const tickets = new Map<string, string>();
      const driver = {
        prepareWarm: vi.fn(
          async (
            id: string,
            ticket: string,
            _origin: string,
            record: (appId: string, dropletId: string) => Promise<void>,
          ) => {
            tickets.set(id, ticket);
            await record(randomUUID(), config.dropletId);
            await controllers[0]!.claim(id, ticket);
          },
        ),
        removeWarm: vi.fn(async () => {}),
      };
      const controllers = Array.from(
        { length: 3 },
        () => new RunnerPool(pool, crypto, driver, config),
      );
      try {
        await Promise.all(
          controllers.map((controller) => controller.maintain()),
        );
        const rows = await admin!.query(
          "SELECT id,status FROM lzc.runner_pool_slots WHERE origin=$1",
          [config.origin],
        );
        expect(rows.rows).toHaveLength(2);
        expect(rows.rows.every((row) => row.status === "ready")).toBe(true);
        expect(driver.prepareWarm).toHaveBeenCalledTimes(2);
        const job = randomUUID(),
          ticket = randomBytes(32).toString("base64url"),
          record = vi.fn(async () => {});
        const results = await Promise.allSettled(
          controllers.map((controller) =>
            controller.start(job, ticket, config.origin, "platform", record),
          ),
        );
        expect(
          results.filter(
            (result) => result.status === "fulfilled" && result.value === true,
          ),
        ).toHaveLength(1);
        expect(record).toHaveBeenCalledTimes(1);
        const assigned = await admin!.query(
          "SELECT id FROM lzc.runner_pool_slots WHERE job_id=$1",
          [job],
        );
        expect(assigned.rows).toHaveLength(1);
        const slotId = assigned.rows[0].id as string;
        expect(
          await controllers[2]!.claim(slotId, tickets.get(slotId)!),
        ).toEqual({ id: job, ticket, broker: "platform" });
        await expect(
          controllers[1]!.claim(slotId, tickets.get(slotId)!),
        ).rejects.toBeDefined();
      } finally {
        await admin!.query(
          "DELETE FROM lzc.runner_pool_slots WHERE origin=$1",
          [config.origin],
        );
      }
    });

    async function session(): Promise<Session> {
      const login = await new PostgresAuthStore(pool).createSession({
        githubId: ++identity,
        login: `plan-user-${identity}`,
        id: randomUUID(),
        hash: newSessionToken().hash,
        csrfToken: randomBytes(32).toString("base64url"),
        expiresAt: new Date(Date.now() + 3600000),
      });
      return inWorkspace(pool, login);
    }
    async function fixture(
      applicationContracts = false,
      services = false,
      firewall = false,
      platformRoot = false,
    ) {
      let owner = await session();
      const organizationId = randomUUID(),
        configurationId = randomUUID(),
        credentialId = randomUUID(),
        preparationId = randomUUID();
      if (applicationContracts) {
        const organisations = new PostgresOrganisations(pool);
        const tenantId = await organisations.create(
          owner,
          "Applied contract fixture",
          organizationId,
        );
        await organisations.switch(owner, tenantId);
        owner = { ...owner, tenantId };
        await migration!.query(
          "UPDATE lzc.tenants SET organization_verified=true WHERE id=$1",
          [tenantId],
        );
        await migration!.query(
          "INSERT INTO lzc.stackit_identities(user_id,issuer,subject,email,verification_method,valid_until) VALUES($1,'https://accounts.stackit.cloud',$2,'owner@stackit.cloud','device-grant-userinfo',now()+interval '1 hour')",
          [owner.userId, randomUUID()],
        );
        await migration!.query(
          "INSERT INTO lzc.stackit_organization_access(tenant_id,user_id,organization_id,organization_name,valid_until) VALUES($1,$2,$3,'Applied contract fixture',now()+interval '1 hour')",
          [tenantId, owner.userId, organizationId],
        );
      }
      const draft = createDraft(
        catalogue.templates.find(
          (item) => item.id === "standalone",
        ) as Template,
      );
      draft.organization = organizationId;
      draft.owner = "owner@stackit.cloud";
      for (const project of draft.projects) project.owner = draft.owner;
      for (const sandbox of draft.sandboxes) sandbox.owner = draft.owner;
      let document: ConfigurationRecord = savedDraft(configurationId, draft);
      if (services) {
        document = createEditorConfiguration("standalone", configurationId);
        for (const [key, value] of [
          ["organization_id", organizationId],
          ["owner_email", draft.owner],
          ["audit_logs", { s3_object_lock: false }],
          ["observability", {}],
          ["devops", { git_flavor: "git-10" }],
          [
            "connectivity",
            {
              network_area: {
                ranges: ["10.0.0.0/16"],
                transfer_network: "10.255.0.0/24",
              },
              vpn: {
                availability_zones: { tunnel1: "eu01-1", tunnel2: "eu01-2" },
              },
            },
          ],
        ] satisfies [string, JsonValue][])
          document = editCommonInput(document, key, value);
      }
      if (firewall && document.schemaVersion === 3)
        document = editCommonInput(document, "connectivity", {
          network_area: {
            ranges: ["10.0.0.0/16"],
            transfer_network: "10.255.0.0/24",
          },
          firewall: {
            name: "test-firewall",
            flavor: "c1.2",
            zone: "eu01-1",
            lan_network_range: "10.0.0.0/24",
            wan_network_range: "10.0.1.0/24",
            ha: { backup_zone: "eu01-2" },
          },
        });
      const check = {
        status: "passed" as const,
        code: "organization_readable" as const,
        organizationId,
        organizationName: "Test organization",
        checkedAt: new Date().toISOString(),
      };
      const keyId = randomUUID();
      const manifest = preparationManifest(
        {
          source: "database",
          configurationId,
          revision: 1,
          credentialId,
        },
        {
          document,
          head: "1",
          tfvars: serializeTfvars(recordValues(document)),
        },
        {
          check,
          version: 1,
          keyId,
          ...(firewall ? { firewallAdministrationConfigured: true } : {}),
        },
      );
      await migration!.query(
        "INSERT INTO lzc.configurations(id,tenant_id,created_by,name,document) VALUES($1,$2,$3,'Plan fixture',$4)",
        [
          configurationId,
          owner.tenantId,
          owner.userId,
          JSON.stringify(recordDraft(document)),
        ],
      );
      await migration!.query(
        "INSERT INTO lzc.credential_profiles(id,tenant_id,owner_user_id,name,service_account,key_id,state) VALUES($1,$2,$3,'Plan fixture','test@sa.stackit.cloud',$4,'stored')",
        [credentialId, owner.tenantId, owner.userId, keyId],
      );
      await migration!.query(
        "INSERT INTO lzc.deployment_preparations(id,tenant_id,owner_user_id,credential_id,name,manifest) VALUES($1,$2,$3,$4,'Plan fixture',$5)",
        [
          preparationId,
          owner.tenantId,
          owner.userId,
          credentialId,
          JSON.stringify(manifest),
        ],
      );
      const profiles = {
        verifyForPreparation: vi.fn(async () => ({
          check,
          version: 1,
          keyId,
          ...(firewall ? { firewallAdministrationConfigured: true } : {}),
        })),
      };
      const secrets = {
        get: vi.fn(async () => ({
          version: 1,
          ...(firewall
            ? {
                firewallAdministration: {
                  username: "fixture-admin",
                  password: "fixture-only-private-password",
                },
              }
            : {}),
          key: {
            credentials: {
              kid: keyId,
              iss: "test@sa.stackit.cloud",
              sub: randomUUID(),
              aud: "https://accounts.stackit.cloud" as const,
              privateKey: "test-only-key-never-executed",
            },
          },
        })),
        put: vi.fn(),
        remove: vi.fn(),
      };
      const repositories = {
        prepareSnapshot: vi.fn(async (): Promise<never> => {
          throw new Error("GitHub must never be called for database source");
        }),
      };
      const token = vi.fn(async () => {
        throw new Error("GitHub token must remain lazy");
      });
      const tickets = new Map<string, string>();
      const sourceDroplet = randomUUID();
      const runner = {
        firewallPlansEnabled: firewall,
        supportsAccelerator: vi.fn(
          (commit: string) =>
            commit ===
            (platformRoot
              ? platformUpgradeAcceleratorCommit
              : "a256f6896d11134fdc351786f1be5eba4e56b2e2"),
        ),
        supportsArtifact: vi.fn(() => true),
        output: vi.fn(
          async (
            _id: string,
            _appId: string | null,
            _saved?: { bytes: Buffer; sha256: string; identity: string },
          ) => ({
            text: "Plan details (sensitive value)",
            truncated: false,
            kind: "saved-plan" as const,
          }),
        ),
        start: vi.fn(
          async (
            id: string,
            ticket: string,
            _origin: string,
            record: (appId: string, sourceDroplet: string) => Promise<void>,
          ) => {
            tickets.set(id, ticket);
            await record(randomUUID(), sourceDroplet);
          },
        ),
        remove: vi.fn(async () => {}),
      };
      const crypto = new ArtifactCrypto(randomBytes(32).toString("base64"));
      const remote = new Map<string, Buffer>();
      const backends = new Backends(
        pool,
        crypto,
        vi.fn(async (_backend, key) => {
          const bytes = remote.get(key);
          return bytes ? { bytes, identity: sha256(bytes) } : null;
        }),
      );
      const execution = new PlatformExecution(crypto, backends);
      const managementState = (state: {
        terraform_version?: string;
        outputs?: object;
        resources?: object[];
        lineage: string;
        serial: number;
        version: number;
      }) => ({
        ...state,
        outputs: {
          ...state.outputs,
          management_bucket_name_tfstate: {
            value: `customer-${configurationId}-tfstate`,
          },
        },
        resources: [
          ...(state.resources ?? []),
          {
            module: "module.management",
            mode: "managed",
            type: "stackit_objectstorage_credential",
            name: "this",
            instances: [
              {
                attributes: {
                  access_key: "test-access",
                  secret_access_key: "test-secret",
                  project_id: "management-project",
                },
              },
            ],
          },
          {
            module: "module.management",
            mode: "managed",
            type: "stackit_objectstorage_bucket",
            name: "tfstate",
            instances: [
              {
                attributes: {
                  name: `customer-${configurationId}-tfstate`,
                  project_id: "management-project",
                },
              },
            ],
          },
        ],
      });
      const plans = new Plans(
        pool,
        profiles,
        secrets,
        repositories,
        runner,
        "https://configurator.example",
        execution,
        token,
      );
      async function plan(
        overrides: object = {},
        targetPreparationId = preparationId,
      ) {
        const run = await plans.start(owner, token, targetPreparationId);
        const ticket = tickets.get(run.id)!;
        await waitForRunnerBinding(ticket);
        await plans.input(ticket);
        await plans.stage(ticket, "validating");
        await plans.stage(ticket, "planning");
        const artifact = await plans.artifact(ticket, {
          data: Buffer.from("saved-private-plan").toString("base64"),
          summary: { ...summary, ...overrides },
        });
        await plans.result(ticket, {
          status: "succeeded",
          summary: { ...summary, ...overrides },
          artifactSha256: artifact.sha256,
        });
        return { ...run, artifactSha256: artifact.sha256, ticket };
      }
      const approval = (hash: string) => ({
        artifactSha256: hash,
        organizationId,
        confirmApply: true,
      });
      return {
        owner,
        organizationId,
        configurationId,
        credentialId,
        preparationId,
        manifest,
        plans,
        plan,
        approval,
        profiles,
        secrets,
        repositories,
        token,
        runner,
        tickets,
        execution,
        backends,
        remote,
        managementState,
      };
    }

    it.each([true, false])(
      "preserves the original state mode across credential changes (federated first: %s)",
      async (federatedFirst) => {
        const t = await fixture();
        const capture = (federated: boolean) =>
          withTenant(pool, t.owner, (c) =>
            t.execution.capture(c, t.owner, {
              ...t.manifest,
              credential: {
                ...t.manifest.credential,
                keyId: federated
                  ? `wif:${t.credentialId}`
                  : t.manifest.credential.keyId,
              },
            }),
          );
        const original = await capture(federatedFirst);
        await expect(capture(!federatedFirst)).rejects.toMatchObject({
          code: "legacy_state_migration_required",
        });
        expect(await capture(federatedFirst)).toEqual(original);
        if (federatedFirst) {
          await expect(
            withTenant(pool, t.owner, (c) =>
              c.query(
                "UPDATE lzc.platform_states SET runner_key_ciphertext=$2 WHERE state_key=$1",
                [original.key, Buffer.from("fixture")],
              ),
            ),
          ).rejects.toMatchObject({ code: "23514" });
        }
      },
    );

    it("atomically binds a physical state path once across controllers and workspaces", async () => {
      const first = await session(),
        second = await session();
      const descriptor = {
        endpoint: "https://object.storage.eu01.onstackit.cloud",
        bucket: `lock-${randomUUID()}`,
        key: "platform.tfstate",
      };
      const bind = (owner: Session, id: string) => {
        const client = new pg.Client(testAdminConnection);
        return (async () => {
          await client.connect();
          try {
            await client.query(
              "SELECT lzc_auth.bind_managed_state_target($1,$2,'platform',$3)",
              [descriptor, owner.tenantId, id],
            );
          } finally {
            await client.end();
          }
        })();
      };
      const results = await Promise.allSettled([
        bind(first, "first"),
        bind(second, "second"),
      ]);
      expect(
        results.filter((entry) => entry.status === "fulfilled"),
      ).toHaveLength(1);
      expect(
        results.filter((entry) => entry.status === "rejected"),
      ).toHaveLength(1);
      const winner = results[0]?.status === "fulfilled" ? first : second;
      const id = winner === first ? "first" : "second";
      await expect(bind(winner, id)).resolves.toBeUndefined();
      await expect(bind(winner, "another-state")).rejects.toMatchObject({
        code: "40001",
        message: "state_backend_already_managed",
      });
      await withTenant(pool, winner, async (client) => {
        await expect(
          client.query(
            "SELECT lzc_auth.bind_managed_state_target($1,$2,'platform',$3)",
            [descriptor, winner.tenantId, id],
          ),
        ).rejects.toMatchObject({ code: "42501" });
      });
    });

    it("keeps a claimed expired or cancelled plan exclusive until verified cleanup", async () => {
      const test = await fixture();
      const run = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      await test.plans.cancel(test.owner, run.id);
      await expect(
        test.plans.start(test.owner, test.token, test.preparationId),
      ).rejects.toMatchObject({ message: "state_locked" });
      const bound = (
        await admin!.query(
          "SELECT runner_app_id FROM lzc.plan_runs WHERE id=$1",
          [run.id],
        )
      ).rows[0];
      await admin!.query(
        "INSERT INTO lzc.runner_cleanup_receipts(app_id,runner_id,kind) VALUES($1,$2,'plan')",
        [bound.runner_app_id, run.id],
      );
      const fresh = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      expect(fresh.id).not.toBe(run.id);
      await test.plans.cancel(test.owner, fresh.id);
    });

    it("blocks live-incompatible retention before preparing and uses reviewed fallback when catalogue loading fails", async () => {
      const test = await fixture(false, true);
      if (test.manifest.configuration.schemaVersion !== 3)
        throw new Error("Expected common configuration fixture");
      const document = editCommonInput(
        test.manifest.configuration,
        "observability",
        {
          plan_name: "Observability-Starter-EU01",
          logs_retention_days: 7,
        },
      );
      await migration!.query(
        "UPDATE lzc.configurations SET document=$2 WHERE id=$1",
        [test.configurationId, JSON.stringify(recordDraft(document))],
      );
      const unavailable = { status: "unavailable" as const, options: [] };
      const automatic = vi.fn(async () => ({
        region: "eu01",
        projectId: null,
        fetchedAt: new Date().toISOString(),
        gitFlavors: unavailable,
        vpnPlans: unavailable,
        kubernetesVersions: unavailable,
        machineTypes: unavailable,
        availabilityZones: unavailable,
        volumeTypes: unavailable,
        observabilityPlans: {
          status: "available" as const,
          options: [
            {
              value: "Observability-Starter-EU01",
              label: "Starter",
              capabilities: {
                metricsRetention: true,
                logsRetention: false,
                tracesRetention: true,
              },
            },
          ],
        },
      }));
      const preparations = new Preparations(
        pool,
        test.repositories,
        test.profiles,
        false,
        undefined,
        { automatic },
      );
      const request = {
        source: "database",
        configurationId: test.configurationId,
        revision: 1,
        credentialId: test.credentialId,
      } as const;
      await expect(
        preparations.create(test.owner, null, request),
      ).rejects.toMatchObject({
        code: "observability_plan_incompatible",
      });
      expect(await preparations.list(test.owner)).toHaveLength(1);
      expect(test.runner.start).not.toHaveBeenCalled();
      automatic.mockRejectedValueOnce(new Error("catalogue unavailable"));
      const prepared = await preparations.create(test.owner, null, request);
      expect(
        (await preparations.list(test.owner)).find(
          (item) => item.id === prepared.id,
        )?.manifest.configuration,
      ).toEqual(document);
      expect(test.runner.start).not.toHaveBeenCalled();
    });

    it.each([true, false])(
      "adopts the same unused platform state for new and existing cutovers (cleaned at switch: %s)",
      async (cleaned) => {
        const t = await fixture();
        const plan = await t.plan();
        const before = (
          await migration!.query(
            "SELECT state_key FROM lzc.plan_runs WHERE id=$1",
            [plan.id],
          )
        ).rows[0].state_key;
        await migration!.query(
          "UPDATE lzc.plan_runs SET cleaned=$2 WHERE id=$1",
          [plan.id, cleaned],
        );
        const profiles = new PostgresCredentialProfiles(
          pool,
          t.secrets,
          undefined,
          {
            checkOrganization: vi.fn(),
            verifyTrust: vi.fn().mockResolvedValue(true),
          },
        );
        await profiles.migrateFederated(t.owner, t.credentialId);
        expect(
          (
            await migration!.query(
              "SELECT federated_http FROM lzc.platform_states WHERE state_key=$1",
              [before],
            )
          ).rows[0].federated_http,
        ).toBe(cleaned);
        if (!cleaned)
          await migration!.query(
            "UPDATE lzc.plan_runs SET cleaned=true WHERE id=$1",
            [plan.id],
          );
        const capture = () =>
          withTenant(pool, t.owner, (c) =>
            t.execution.capture(c, t.owner, {
              ...t.manifest,
              credential: {
                ...t.manifest.credential,
                keyId: `wif:${t.credentialId}`,
              },
            }),
          );
        expect(await capture()).toEqual({ key: before, version: "0" });
        expect(await capture()).toEqual({ key: before, version: "0" });
        await expect(
          t.plans.apply(
            t.owner,
            t.token,
            plan.id,
            t.approval(plan.artifactSha256),
          ),
        ).rejects.toThrow();
      },
    );

    it("migrates the same profile after verified key removal and retriable Vault purge", async () => {
      const t = await fixture();
      const verifyKeyRemoval = vi.fn().mockResolvedValue(false);
      const profiles = new PostgresCredentialProfiles(
        pool,
        t.secrets,
        undefined,
        { checkOrganization: vi.fn(), verifyKeyRemoval },
      );
      const projectId = randomUUID();
      const migrate = () =>
        profiles.migrateFederated(t.owner, t.credentialId, projectId);
      await expect(migrate()).rejects.toMatchObject({
        code: "credential_revocation_unverified",
      });
      expect(t.secrets.remove).not.toHaveBeenCalled();
      verifyKeyRemoval.mockResolvedValue(true);
      t.secrets.remove.mockRejectedValueOnce(new Error("Vault unavailable"));
      await expect(migrate()).rejects.toThrow("Vault unavailable");
      expect((await profiles.list(t.owner))[0]?.state).toBe("stored");
      await migrate();
      await migrate();
      expect(t.secrets.get).not.toHaveBeenCalled();
      expect(t.secrets.remove).toHaveBeenCalledTimes(2);
      expect((await profiles.list(t.owner))[0]).toMatchObject({
        id: t.credentialId,
        keyId: null,
        state: "federation_pending",
      });
    });

    it("switches after verified trust and purge, then checks the shared key independently", async () => {
      const t = await fixture();
      const verifyTrust = vi.fn().mockResolvedValue(false);
      const verifyKeyRemoval = vi.fn().mockResolvedValue(false);
      const profiles = new PostgresCredentialProfiles(
        pool,
        t.secrets,
        undefined,
        { checkOrganization: vi.fn(), verifyTrust, verifyKeyRemoval },
      );
      const before = (await profiles.list(t.owner))[0]!;
      const migrate = () => profiles.migrateFederated(t.owner, t.credentialId);
      await expect(migrate()).rejects.toMatchObject({
        code: "federation_unverified",
      });
      expect(t.secrets.remove).not.toHaveBeenCalled();
      verifyTrust.mockResolvedValue(true);
      t.secrets.remove.mockRejectedValueOnce(new Error("purge failed"));
      await expect(migrate()).rejects.toThrow("purge failed");
      expect((await profiles.list(t.owner))[0]?.keyId).toBe(before.keyId);
      await migrate();
      await migrate();
      expect(verifyKeyRemoval).not.toHaveBeenCalled();
      const pending = {
        id: t.credentialId,
        keyId: null,
        state: "federation_pending",
        pendingRevocationKeyId: before.keyId,
      };
      expect((await profiles.list(t.owner))[0]).toMatchObject(pending);
      await expect(
        profiles.migrateFederated(t.owner, t.credentialId, randomUUID()),
      ).rejects.toMatchObject({ code: "credential_revocation_unverified" });
      const projectId = randomUUID();
      const check = () =>
        profiles.checkRevocation(t.owner, t.credentialId, projectId);
      await expect(check()).rejects.toMatchObject({
        code: "credential_revocation_unverified",
      });
      expect((await profiles.list(t.owner))[0]).toMatchObject(pending);
      verifyKeyRemoval.mockResolvedValue(true);
      await check();
      await check();
      expect((await profiles.list(t.owner))[0]).toMatchObject({
        ...pending,
        pendingRevocationKeyId: null,
      });
      expect(verifyKeyRemoval).toHaveBeenLastCalledWith(
        t.owner.tenantId,
        expect.objectContaining(pending),
        projectId,
        before.keyId,
      );
    });

    it("preserves the original firewall profile until transfer, readback and RSA key removal succeed", async () => {
      const t = await fixture();
      if (!admin) throw new Error("Missing test database");
      await admin.query(
        "UPDATE lzc.credential_profiles SET firewall_administration_configured=true WHERE id=$1",
        [t.credentialId],
      );
      const instance = randomUUID();
      const bootstrapProject = randomUUID();
      const transferFirewall = vi
        .fn()
        .mockRejectedValueOnce(new Error("destination unavailable"))
        .mockResolvedValue(undefined);
      const verifyKeyRemoval = vi.fn().mockResolvedValue(false);
      const profiles = new PostgresCredentialProfiles(
        pool,
        t.secrets,
        undefined,
        {
          checkOrganization: vi.fn(),
          verifyFirewallDestination: vi
            .fn()
            .mockResolvedValueOnce(false)
            .mockResolvedValue(true),
          verifyKeyRemoval,
        },
        { transferFirewall },
      );
      const transfer = () =>
        profiles.transferFirewall(
          t.owner,
          t.credentialId,
          instance,
          "fixture-token",
        );
      const finish = () =>
        profiles.migrateFederated(t.owner, t.credentialId, bootstrapProject);
      await expect(finish()).rejects.toMatchObject({
        code: "credential_migration_required",
      });
      await expect(transfer()).rejects.toMatchObject({
        code: "firewall_destination_unverified",
      });
      expect(transferFirewall).not.toHaveBeenCalled();
      await expect(transfer()).rejects.toThrow("destination unavailable");
      await expect(finish()).rejects.toMatchObject({
        code: "credential_migration_required",
      });
      await transfer();
      await expect(finish()).rejects.toMatchObject({
        code: "credential_revocation_unverified",
      });
      expect(t.secrets.remove).not.toHaveBeenCalled();
      verifyKeyRemoval.mockResolvedValue(true);
      await finish();
      await finish();
      expect(t.secrets.remove).toHaveBeenCalledTimes(1);
      expect((await profiles.list(t.owner))[0]).toMatchObject({
        id: t.credentialId,
        keyId: null,
        state: "federation_pending",
        firewallAdministrationConfigured: false,
        firewallSecretInstance: instance,
      });
    });

    it("binds new firewall credentials to the latest applied, federated management project", async () => {
      const t = await fixture(true);
      const project = randomUUID(),
        instance = randomUUID(),
        stateKey = randomUUID();
      const plan = randomUUID(),
        apply = randomUUID();
      const crypto = new ArtifactCrypto(randomBytes(32).toString("base64"));
      const document = {
        version: 4,
        lineage: randomUUID(),
        serial: 1,
        outputs: {
          management_project_id: { value: project },
        },
        resources: [
          {
            module: "module.management",
            mode: "managed",
            type: "stackit_secretsmanager_instance",
            name: "this",
            instances: [
              { attributes: { project_id: project, instance_id: instance } },
            ],
          },
        ],
      };
      await admin!.query(
        "UPDATE lzc.credential_profiles SET state='federation_pending',key_id=NULL WHERE id=$1",
        [t.credentialId],
      );
      await admin!.query(
        "INSERT INTO lzc.platform_states(state_key,tenant_id,owner_user_id,configuration_id,version,ciphertext,stable_aad,federated_http) VALUES($1,$2,$3,$4,1,$5,true,true)",
        [
          stateKey,
          t.owner.tenantId,
          t.owner.userId,
          t.configurationId,
          crypto.encrypt(
            Buffer.from(JSON.stringify(document)),
            t.owner.tenantId,
            stateKey,
            `state:${stateKey}`,
          ),
        ],
      );
      await admin!.query(
        "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,mode,status) VALUES($1,$2,$3,$4,$5,'platform-plan','succeeded')",
        [
          plan,
          t.owner.tenantId,
          t.owner.userId,
          t.preparationId,
          tokenHash(randomUUID()),
        ],
      );
      await admin!.query(
        "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,mode,status,operation,plan_id,artifact_sha256,state_key,state_version,applied_state_version) VALUES($1,$2,$3,$4,$5,'platform-apply','succeeded','apply',$6,$7,$8,0,1)",
        [
          apply,
          t.owner.tenantId,
          t.owner.userId,
          t.preparationId,
          tokenHash(randomUUID()),
          plan,
          "a".repeat(64),
          stateKey,
        ],
      );
      const verifyFirewallInstance = vi.fn().mockResolvedValue(true);
      const customerFirewall = vi.fn();
      const profiles = new PostgresCredentialProfiles(
        pool,
        t.secrets,
        undefined,
        { checkOrganization: vi.fn(), verifyFirewallInstance },
        { transferFirewall: vi.fn(), customerFirewall },
        crypto,
      );
      const setup = (destination: string) =>
        profiles.setupFirewall(
          t.owner,
          t.credentialId,
          destination,
          "fixture-token",
          apply,
        );
      await expect(setup(randomUUID())).rejects.toMatchObject({
        code: "firewall_destination_unverified",
      });
      expect(customerFirewall).not.toHaveBeenCalled();
      await setup(instance);
      expect(verifyFirewallInstance).toHaveBeenCalledWith(
        t.owner.tenantId,
        expect.objectContaining({ id: t.credentialId }),
        project,
        instance,
      );
      expect(customerFirewall).toHaveBeenCalledTimes(1);
      await admin!.query(
        "UPDATE lzc.platform_states SET version=2 WHERE state_key=$1",
        [stateKey],
      );
      await expect(setup(instance)).rejects.toMatchObject({
        code: "firewall_destination_unverified",
      });
      expect(customerFirewall).toHaveBeenCalledTimes(1);
    });

    it.each([
      { outcome: "succeeded", retained: false },
      { outcome: "failed", retained: false },
      { outcome: "succeeded", retained: true },
    ] as const)(
      "issues assertions to a live federated run: $outcome, retained $retained",
      async ({ outcome, retained }) => {
        const test = await fixture(false, true);
        test.runner.supportsAccelerator.mockImplementation(
          (commit) => commit === platformUpgradeAcceleratorCommit,
        );
        const check = (await test.profiles.verifyForPreparation()).check;
        const identity = {
          issueAssertion: vi.fn(async () => "header.payload.signature"),
        };
        const profiles = new PostgresCredentialProfiles(
          pool,
          test.secrets,
          undefined,
          { checkOrganization: vi.fn(async () => check) },
        );
        const id = await profiles.createFederated(
          test.owner,
          "Federated",
          "test@sa.stackit.cloud",
        );
        const preparations = new Preparations(
          pool,
          test.repositories,
          profiles,
        );
        const prepared = await preparations.create(test.owner, null, {
          source: "database",
          configurationId: test.configurationId,
          revision: 1,
          credentialId: id,
        });
        const plans = new Plans(
          pool,
          profiles,
          test.secrets,
          test.repositories,
          test.runner,
          "https://configurator.example",
          test.execution,
          undefined,
          identity,
        );
        const run = await plans.start(test.owner, test.token, prepared.id);
        const ticket = test.tickets.get(run.id)!;
        await waitForRunnerBinding(ticket);
        await expect(plans.workloadIdentity(ticket)).rejects.toMatchObject({
          status: 403,
        });
        const input = await plans.input(ticket);
        expect(input.mode).toBe("platform-plan");
        expect(input.backend?.kind).toBe("federated-http");
        expect(input.acceleratorCommit).toBe(platformUpgradeAcceleratorCommit);
        expect(input.key).toBeUndefined();
        expect(test.secrets.get).not.toHaveBeenCalled();
        expect(await plans.workloadIdentity(ticket)).toEqual({
          serviceAccount: "test@sa.stackit.cloud",
          assertion: "header.payload.signature",
        });
        expect(identity.issueAssertion).toHaveBeenLastCalledWith(
          test.owner.tenantId,
          id,
        );
        await plans.stage(ticket, "validating");
        await plans.stage(ticket, "planning");
        const bytes = Buffer.from("synthetic reviewed plan");
        const artifact = await plans.artifact(ticket, {
          data: bytes.toString("base64"),
          summary,
        });
        await plans.result(ticket, {
          status: "succeeded",
          summary,
          artifactSha256: artifact.sha256,
        });
        const apply = await plans.apply(
          test.owner,
          test.token,
          run.id,
          test.approval(artifact.sha256),
        );
        const applyTicket = test.tickets.get(apply.id)!;
        await waitForRunnerBinding(applyTicket);
        const applyInput = await plans.input(applyTicket);
        expect(applyInput.plan?.sha256).toBe(artifact.sha256);
        expect(applyInput.backend?.kind).toBe("federated-http");
        expect(applyInput.key).toBeUndefined();
        await plans.stage(applyTicket, "validating");
        await plans.stage(applyTicket, "applying");
        const lock = randomUUID();
        await plans.state(applyTicket, "lock", undefined, lock);
        const state = {
          version: 4,
          lineage: randomUUID(),
          serial: 1,
          resources: [],
          outputs: {},
        };
        await plans.state(applyTicket, "write", state, lock);
        await plans.state(applyTicket, "unlock", undefined, lock);
        if (outcome === "failed") {
          await plans.result(applyTicket, {
            status: "failed",
            errorCode: "apply_failed",
          });
          await migration!.query(
            "UPDATE lzc.plan_runs SET cleaned=false WHERE id=$1",
            [apply.id],
          );
          await expect(
            plans.checkpoint(test.owner, apply.id),
          ).rejects.toMatchObject({ code: "runner_not_stopped" });
          await migration!.query(
            "UPDATE lzc.plan_runs SET cleaned=true WHERE id=$1",
            [apply.id],
          );
          const cp = await plans.checkpoint(test.owner, apply.id);
          expect(cp.canResume).toBe(true);
          expect(cp.resources).toEqual([]);
          const evidence = {
            stateVersion: cp.stateVersion,
            checkpointSha256: cp.checkpointSha256,
          };
          await expect(
            plans.reconcile(test.owner, apply.id, {
              ...evidence,
              confirmRemoteState: true,
              remoteIdentity: "other",
            }),
          ).rejects.toMatchObject({ code: "legacy_state_migration_required" });
          await expect(
            plans.reconcile(test.owner, apply.id, {
              ...evidence,
              confirmRetainState: true,
            }),
          ).resolves.toMatchObject({ reconciled: true });
          return;
        }
        await plans.result(applyTicket, { status: "succeeded" });
        await expect(plans.workloadIdentity(applyTicket)).rejects.toBeDefined();
        expect(test.secrets.get).not.toHaveBeenCalled();
        await expect(plans.workloadIdentity(ticket)).rejects.toBeDefined();
        expect(identity.issueAssertion).toHaveBeenCalledTimes(3);

        const historical = "fa55fd4772e21c7bb57ad5a09ac14d1cd6fe4f02";
        if (retained) {
          // Simulate the recorded successful writer from the previous release.
          // The fresh preparation must inherit that source and immutable droplet.
          await migration!.query(
            "UPDATE lzc.deployment_preparations SET manifest=jsonb_set(manifest,'{accelerator,commit}',to_jsonb($2::text)) WHERE id=$1",
            [prepared.id, historical],
          );
          test.runner.supportsAccelerator.mockImplementation(
            (commit) =>
              commit === historical ||
              commit === platformUpgradeAcceleratorCommit,
          );
        }

        // A second platform engineer continues the applied configuration with
        // their own job and grant, on the same workspace state.
        const peer = await session();
        expect(await profiles.list(peer)).toEqual([]);
        await migration!.query(
          "INSERT INTO lzc.memberships(tenant_id,user_id,role,product_roles) VALUES($1,$2,'viewer',ARRAY['platform-engineer'])",
          [test.owner.tenantId, peer.userId],
        );
        await new PostgresOrganisations(pool).switch(peer, test.owner.tenantId);
        const engineer = { ...peer, tenantId: test.owner.tenantId };
        expect((await profiles.list(engineer)).map((item) => item.id)).toEqual([
          id,
        ]);
        expect(await preparations.list(engineer)).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ id: prepared.id }),
          ]),
        );
        expect(await plans.list(engineer)).toEqual(
          expect.arrayContaining([expect.objectContaining({ id: apply.id })]),
        );
        const next = await preparations.create(engineer, null, {
          source: "database",
          configurationId: test.configurationId,
          revision: 1,
          credentialId: id,
        });
        expect(next.id).toBeTruthy();
        const second = await plans.start(engineer, test.token, next.id);
        const secondTicket = test.tickets.get(second.id)!;
        await waitForRunnerBinding(secondTicket);
        const secondInput = await plans.input(secondTicket);
        expect(secondInput.acceleratorCommit).toBe(
          retained ? historical : platformUpgradeAcceleratorCommit,
        );
        expect(await plans.workloadIdentity(secondTicket)).toMatchObject({
          serviceAccount: "test@sa.stackit.cloud",
        });
        expect(await plans.state(secondTicket, "read")).toMatchObject({
          lineage: state.lineage,
        });
        await migration!.query(
          "UPDATE lzc.memberships SET product_roles=ARRAY['application-owner'] WHERE tenant_id=$1 AND user_id=$2",
          [engineer.tenantId, engineer.userId],
        );
        expect(await profiles.list(engineer)).toEqual([]);
        expect(await plans.list(engineer)).toEqual([]);
        await expect(
          plans.workloadIdentity(secondTicket),
        ).rejects.toBeDefined();
      },
    );

    it("prepares and dispatches saved initial service inputs without bypassing tenant, ticket or approval gates", async () => {
      const test = await fixture(false, true);
      const preparations = new Preparations(
        pool,
        test.repositories,
        test.profiles,
      );
      const prepared = await preparations.create(test.owner, null, {
        source: "database",
        configurationId: test.configurationId,
        revision: 1,
        credentialId: test.credentialId,
      });

      const other = await session();
      await expect(
        test.plans.start(other, test.token, prepared.id),
      ).rejects.toBeDefined();
      expect(test.runner.start).not.toHaveBeenCalled();
      const run = await test.plans.start(test.owner, test.token, prepared.id);
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      const input = await test.plans.input(ticket);
      expect(input.tfvars).toBe(
        serializeTfvars(recordValues(test.manifest.configuration)),
      );
      expect(input.tfvarsSha256).toBe(test.manifest.tfvarsSha256);
      expect(input.mode).toBe("platform-plan");
      expect(input.plan).toBeUndefined();
      expect(input.key?.credentials.kid).toBe(test.manifest.credential.keyId);
      await expect(test.plans.input(ticket)).rejects.toMatchObject({
        code: "invalid_runner_ticket",
      });
      await test.plans.stage(ticket, "validating");
      await test.plans.stage(ticket, "planning");
      const artifact = await test.plans.artifact(ticket, {
        data: Buffer.from("service-plan-never-executed").toString("base64"),
        summary,
      });
      await test.plans.result(ticket, {
        status: "succeeded",
        summary,
        artifactSha256: artifact.sha256,
      });
      expect(test.runner.start).toHaveBeenCalledTimes(1);
      await expect(
        test.plans.apply(test.owner, test.token, run.id, {
          ...test.approval(artifact.sha256),
          confirmApply: false,
        }),
      ).rejects.toBeDefined();
      expect(test.runner.start).toHaveBeenCalledTimes(1);
      expect(test.repositories.prepareSnapshot).not.toHaveBeenCalled();
      expect(test.token).not.toHaveBeenCalled();
    });

    it("binds HA Plan and approved saved Apply to the verified image and protected administration", async () => {
      const test = await fixture(false, true, true);
      const preparations = new Preparations(
        pool,
        test.repositories,
        test.profiles,
      );
      const prepared = await preparations.create(test.owner, null, {
        source: "database",
        configurationId: test.configurationId,
        revision: 1,
        credentialId: test.credentialId,
      });
      test.runner.firewallPlansEnabled = false;
      test.profiles.verifyForPreparation.mockClear();
      await expect(
        test.plans.start(test.owner, test.token, prepared.id),
      ).rejects.toMatchObject({ code: "runner_firewall_image_unavailable" });
      expect(test.profiles.verifyForPreparation).not.toHaveBeenCalled();
      expect(test.secrets.get).not.toHaveBeenCalled();
      expect(test.runner.start).not.toHaveBeenCalled();
      test.runner.firewallPlansEnabled = true;
      const run = await test.plans.start(test.owner, test.token, prepared.id);
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      const input = await test.plans.input(ticket);
      expect(input.firewallInfrastructure).toBe(true);
      expect(input.firewallAdministration).toEqual({
        username: "fixture-admin",
        password: "fixture-only-private-password",
      });
      expect(JSON.stringify(test.manifest)).not.toContain(
        "fixture-only-private-password",
      );
      expect(input.tfvars).not.toContain("firewall_admin_password");
      expect(input.tfvarsSha256).toBe(test.manifest.tfvarsSha256);
      await test.plans.stage(ticket, "validating");
      await test.plans.stage(ticket, "planning");
      const artifact = await test.plans.artifact(ticket, {
        data: Buffer.from("mock-ha-plan-never-applied").toString("base64"),
        summary,
      });
      await test.plans.result(ticket, {
        status: "succeeded",
        summary,
        artifactSha256: artifact.sha256,
      });
      expect(
        (await test.plans.list(test.owner)).find((item) => item.id === run.id)
          ?.applyAllowed,
      ).toBe(true);
      expect(
        (await test.plans.list(test.owner)).find((item) => item.id === run.id)
          ?.applyBlocker,
      ).toBeNull();
      const apply = await test.plans.apply(
        test.owner,
        test.token,
        run.id,
        test.approval(artifact.sha256),
      );
      const applyInput = await test.plans.input(test.tickets.get(apply.id)!);
      expect(applyInput.mode).toBe("platform-apply");
      expect(applyInput.firewallInfrastructure).toBe(true);
      expect(applyInput.firewallAdministration).toEqual(
        input.firewallAdministration,
      );
      expect(applyInput.plan?.sha256).toBe(artifact.sha256);
      expect(test.runner.start).toHaveBeenCalledTimes(2);
    });

    it("rejects old HA preparations lacking administration binding without invalidating their saved evidence", async () => {
      const test = await fixture(false, true, true);
      const preparations = new Preparations(
        pool,
        test.repositories,
        test.profiles,
      );
      const prepared = await preparations.create(test.owner, null, {
        source: "database",
        configurationId: test.configurationId,
        revision: 1,
        credentialId: test.credentialId,
      });
      const run = await test.plans.start(test.owner, test.token, prepared.id);
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      await test.plans.stage(ticket, "validating");
      await test.plans.stage(ticket, "planning");
      const artifact = await test.plans.artifact(ticket, {
        data: Buffer.from("mock-ha-plan-never-applied").toString("base64"),
        summary,
      });
      await test.plans.result(ticket, {
        status: "succeeded",
        summary,
        artifactSha256: artifact.sha256,
      });
      await migration!.query(
        "UPDATE lzc.deployment_preparations SET manifest=manifest #- '{credential,firewallAdministration}' WHERE id=$1",
        [prepared.id],
      );
      expect(
        (await test.plans.list(test.owner)).find((item) => item.id === run.id),
      ).toMatchObject({
        applyAllowed: false,
        applyBlocker: { code: "firewall_administration_required" },
      });
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          run.id,
          test.approval(artifact.sha256),
        ),
      ).rejects.toMatchObject({ code: "firewall_administration_required" });
      expect(test.runner.start).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["fresh", "default"],
      ["fresh", "s3"],
      ["failed-first-plan", "default"],
      ["failed-first-plan", "s3"],
    ] as const)(
      "prepares the current Accelerator for an initial platform with %s state and %s backend",
      async (stateKind, backendKind) => {
        const test = await fixture(false, true);
        const legacy = new Preparations(pool, test.repositories, test.profiles);
        const backend =
          backendKind === "s3"
            ? await test.backends.register(test.owner, {
                descriptor: {
                  bucket: `initial-${test.configurationId}`,
                  endpoint: "https://object.storage.eu01.onstackit.cloud",
                  region: "eu01",
                  key: "terraform.tfstate",
                  useLockfile: true,
                },
                credentials: {
                  accessKeyId: "initial-test-access",
                  secretAccessKey: "initial-test-secret",
                },
              })
            : undefined;
        const request = {
          source: "database" as const,
          configurationId: test.configurationId,
          revision: 1,
          credentialId: test.credentialId,
          ...(backend ? { backendId: backend.id } : {}),
        };
        if (backend)
          test.remote.set(
            "terraform.tfstate",
            Buffer.from(
              JSON.stringify({
                version: 4,
                serial: 0,
                lineage: randomUUID(),
                outputs: {},
                resources: [],
              }),
            ),
          );
        if (stateKind === "failed-first-plan") {
          const previous = await legacy.create(test.owner, null, request);
          const run = await test.plans.start(
            test.owner,
            test.token,
            previous.id,
          );
          await test.plans.result(test.tickets.get(run.id)!, {
            status: "failed",
            errorCode: "input_invalid",
          });
        }
        const readState = () =>
          withTenant(pool, test.owner, async (client) => {
            const configuration = await client.query(
              "SELECT document,revision FROM lzc.configurations WHERE id=$1",
              [test.configurationId],
            );
            const states = await client.query(
              "SELECT state_key,version::text,backend_id FROM lzc.platform_states WHERE configuration_id=$1",
              [test.configurationId],
            );
            return { configuration: configuration.rows, states: states.rows };
          });
        const before = await readState();
        expect(before.states).toHaveLength(
          stateKind === "failed-first-plan" ? 1 : 0,
        );
        const existing = await legacy.list(test.owner);
        const preparations = new Preparations(
          pool,
          test.repositories,
          test.profiles,
          true,
          platformUpgradeAcceleratorCommit,
        );
        const prepared = await preparations.create(test.owner, null, {
          ...request,
          platformUpgrade: {
            confirm: true,
            acceleratorCommit: platformUpgradeAcceleratorCommit,
          },
        });
        expect(await readState()).toEqual(before);
        const records = await preparations.list(test.owner);
        for (const original of existing)
          expect(records.find((record) => record.id === original.id)).toEqual(
            original,
          );
        const manifest = records.find(
          (record) => record.id === prepared.id,
        )!.manifest;
        expect(manifest.configuration).toEqual(test.manifest.configuration);
        expect(manifest.platformContractNamespace).toBe(test.owner.tenantId);
        expect(manifest.backend?.id).toBe(backend?.id);
        test.runner.supportsAccelerator.mockImplementation(
          (commit) => commit === platformUpgradeAcceleratorCommit,
        );
        const run = await test.plans.start(test.owner, test.token, prepared.id);
        const ticket = test.tickets.get(run.id)!;
        await waitForRunnerBinding(ticket);
        const input = await test.plans.input(ticket);
        expect(input.acceleratorCommit).toBe(platformUpgradeAcceleratorCommit);
        expect(input.tfvars).toBe(
          serializeTfvars({
            ...recordValues(test.manifest.configuration),
            platform_contract_namespace: test.owner.tenantId,
          }),
        );
        expect(input.tfvarsSha256).toBe(manifest.tfvarsSha256);
        expect(sha256(Buffer.from(input.tfvars))).toBe(manifest.tfvarsSha256);
        await test.plans.stage(ticket, "validating");
        await test.plans.stage(ticket, "planning");
        const artifact = await test.plans.artifact(ticket, {
          data: Buffer.from(
            "initial-platform-test-plan-never-applied",
          ).toString("base64"),
          summary,
        });
        await test.plans.result(ticket, {
          status: "succeeded",
          summary,
          artifactSha256: artifact.sha256,
        });
        expect(
          (await test.plans.list(test.owner)).find(
            (record) => record.id === run.id,
          )?.status,
        ).toBe("succeeded");
        const after = await readState();
        expect(after.configuration).toEqual(before.configuration);
        expect(after.states).toEqual([
          {
            state_key:
              before.states[0]?.state_key ??
              stableStateKey(test.owner, manifest),
            version: backend ? "1" : "0",
            backend_id: backend?.id ?? null,
          },
        ]);
        expect(test.repositories.prepareSnapshot).not.toHaveBeenCalled();
        expect(test.token).not.toHaveBeenCalled();
      },
    );

    it.each(["locked", "persisted"] as const)(
      "does not treat a %s platform state as a fresh Accelerator preparation",
      async (stateKind) => {
        const test = await fixture();
        const run = await test.plans.start(
          test.owner,
          test.token,
          test.preparationId,
        );
        const key = stableStateKey(test.owner, test.manifest);
        await withTenant(pool, test.owner, async (client) => {
          if (stateKind === "locked")
            await client.query(
              "UPDATE lzc.platform_states SET lock_run_id=$2,lock_id='initial-test-lock' WHERE state_key=$1",
              [key, run.id],
            );
          else
            await client.query(
              "UPDATE lzc.platform_states SET version=$2,ciphertext=$3 WHERE state_key=$1",
              [
                key,
                1,
                test.execution.crypto.encrypt(
                  Buffer.from(
                    JSON.stringify({
                      version: 4,
                      serial: 1,
                      lineage: randomUUID(),
                      outputs: {},
                      resources: [],
                    }),
                  ),
                  test.owner.tenantId,
                  key,
                  `state:${key}`,
                ),
              ],
            );
        });
        const preparations = new Preparations(
          pool,
          test.repositories,
          test.profiles,
          true,
          platformUpgradeAcceleratorCommit,
        );
        const before = await preparations.list(test.owner);
        await expect(
          preparations.create(test.owner, null, {
            source: "database",
            configurationId: test.configurationId,
            revision: 1,
            credentialId: test.credentialId,
            platformUpgrade: {
              confirm: true,
              acceleratorCommit: platformUpgradeAcceleratorCommit,
            },
          }),
        ).rejects.toMatchObject({
          code:
            stateKind === "locked"
              ? "state_locked"
              : "platform_upgrade_state_unavailable",
        });
        expect(await preparations.list(test.owner)).toEqual(before);
        expect(test.runner.start).toHaveBeenCalledTimes(1);
      },
    );

    it("prepares an explicitly selected platform upgrade on the exact existing state without rebinding the old preparation", async () => {
      const test = await fixture();
      const descriptor = {
        bucket: "customer-state",
        endpoint: "https://object.storage.eu01.onstackit.cloud",
        region: "eu01",
        key: "terraform.tfstate",
        useLockfile: true,
      } as const;
      const registered = await test.backends.register(test.owner, {
        descriptor,
        credentials: {
          accessKeyId: "upgrade-access",
          secretAccessKey: "upgrade-secret",
        },
      });
      test.remote.set(
        descriptor.key,
        Buffer.from(
          JSON.stringify({
            version: 4,
            serial: 1,
            lineage: randomUUID(),
            outputs: {},
            resources: [],
          }),
        ),
      );
      const input = {
        source: "database" as const,
        configurationId: test.configurationId,
        revision: 1,
        credentialId: test.credentialId,
      };
      const legacy = new Preparations(pool, test.repositories, test.profiles);
      const initial = await legacy.create(test.owner, null, {
        ...input,
        backendId: registered.id,
      });
      const first = await test.plans.start(test.owner, test.token, initial.id);
      await test.plans.cancel(test.owner, first.id);
      const before = (await legacy.list(test.owner)).find(
        (item) => item.id === initial.id,
      )?.manifest;
      const request = {
        ...input,
        platformUpgrade: {
          confirm: true,
          acceleratorCommit: platformUpgradeAcceleratorCommit,
        } as const,
      };
      test.profiles.verifyForPreparation.mockClear();
      await expect(
        legacy.create(test.owner, null, request),
      ).rejects.toMatchObject({ code: "platform_upgrade_unavailable" });
      expect(test.profiles.verifyForPreparation).not.toHaveBeenCalled();
      const upgrades = new Preparations(
        pool,
        test.repositories,
        test.profiles,
        true,
      );
      const upgraded = await upgrades.create(test.owner, null, request);
      const manifests = await upgrades.list(test.owner);
      const next = manifests.find((item) => item.id === upgraded.id)?.manifest;
      expect(next.backend).toEqual(before.backend);
      expect(next.source).toEqual(before.source);
      expect(next.configuration).toEqual(before.configuration);
      expect(next.platformContractNamespace).toBe(test.owner.tenantId);
      expect(
        manifests.find((item) => item.id === initial.id)?.manifest,
      ).toEqual(before);
      await expect(
        test.plans.start(test.owner, test.token, upgraded.id),
      ).rejects.toMatchObject({ code: "preparation_accelerator_mismatch" });
      test.runner.supportsAccelerator.mockImplementation(
        (commit) => commit === platformUpgradeAcceleratorCommit,
      );
      await expect(
        test.plans.start(test.owner, test.token, initial.id),
      ).rejects.toMatchObject({ code: "preparation_accelerator_mismatch" });
      expect(upgrades.capabilities()).toEqual({
        platformUpgradeEnabled: true,
        runnerAcceleratorCommit: acceleratorCommit,
      });
      const run = await test.plans.start(test.owner, test.token, upgraded.id);
      const bindings = await withTenant(pool, test.owner, (client) =>
        client.query(
          "SELECT state_key,state_version FROM lzc.plan_runs WHERE id=ANY($1::uuid[]) ORDER BY created_at",
          [[first.id, run.id]],
        ),
      );
      expect(bindings.rows).toHaveLength(2);
      expect(bindings.rows[1]).toEqual(bindings.rows[0]);
      const ticket = test.tickets.get(run.id);
      if (!ticket) throw new Error("Missing upgrade fixture ticket");
      await waitForRunnerBinding(ticket);
      const worker = await test.plans.input(ticket);
      expect(worker.acceleratorCommit).toBe(platformUpgradeAcceleratorCommit);
      expect(worker.tfvars).toContain(test.owner.tenantId);
      expect(worker.tfvarsSha256).toBe(next.tfvarsSha256);
      expect(worker.backend?.kind).toBe("s3");
      expect(test.remote.get(descriptor.key)).toBeDefined();
    });

    it.each(["revoked", "expired"])(
      "never releases credentials for a %s job grant",
      async (reason) => {
        const test = await fixture();
        const grantExpiry = new Date(Date.now() + 1000);
        const owner =
          reason === "expired"
            ? { ...test.owner, expiresAt: grantExpiry }
            : test.owner;
        const run = await test.plans.start(
          owner,
          test.token,
          test.preparationId,
        );
        const ticket = test.tickets.get(run.id);
        if (!ticket) throw new Error("Missing fixture runner ticket");
        if (reason === "revoked") {
          for (const input of [
            {},
            { confirmCredentialGrantRevocation: false },
            {
              confirmCredentialGrantRevocation: true,
              credentialId: test.credentialId,
            },
          ])
            await expect(
              test.plans.revokeCredentialGrant(owner, run.id, input),
            ).rejects.toThrow();
          const receipt = await test.plans.revokeCredentialGrant(
            owner,
            run.id,
            { confirmCredentialGrantRevocation: true },
          );
          expect(
            await test.plans.revokeCredentialGrant(owner, run.id, {
              confirmCredentialGrantRevocation: true,
            }),
          ).toEqual(receipt);
        } else {
          await vi.waitFor(
            () =>
              expect(Date.now()).toBeGreaterThanOrEqual(grantExpiry.getTime()),
            { timeout: 3000 },
          );
        }
        test.secrets.get.mockClear();
        test.profiles.verifyForPreparation.mockClear();
        await expect(test.plans.input(ticket)).rejects.toMatchObject({
          code: "credential_grant_unavailable",
        });
        expect(test.secrets.get).not.toHaveBeenCalled();
        expect(test.profiles.verifyForPreparation).not.toHaveBeenCalled();
      },
    );

    it("binds one immutable credential grant to the approved job and isolates it by tenant and owner", async () => {
      const test = await fixture();
      const saved = await test.plan();
      const grant = await withTenant(
        pool,
        test.owner,
        async (client) =>
          (
            await client.query(
              "SELECT * FROM lzc.plan_credential_grants WHERE run_id=$1",
              [saved.id],
            )
          ).rows[0],
      );
      expect(grant).toMatchObject({
        run_id: saved.id,
        tenant_id: test.owner.tenantId,
        owner_user_id: test.owner.userId,
        preparation_id: test.preparationId,
        organization_id: test.organizationId,
        credential_profile_id: test.credentialId,
        credential_version: 1,
        credential_key_id: test.manifest.credential.keyId,
        operation: "plan",
      });
      expect(grant.consumed_at).toBeInstanceOf(Date);
      expect(grant.expires_at.getTime()).toBeLessThanOrEqual(
        test.owner.expiresAt.getTime(),
      );
      expect(JSON.stringify(grant)).not.toContain(
        "test-only-key-never-executed",
      );
      const other = await session();
      expect(
        await withTenant(
          pool,
          other,
          async (client) =>
            (
              await client.query(
                "SELECT run_id FROM lzc.plan_credential_grants WHERE run_id=$1",
                [saved.id],
              )
            ).rowCount,
        ),
      ).toBe(0);
      await expect(
        test.plans.revokeCredentialGrant(other, saved.id, {
          confirmCredentialGrantRevocation: true,
        }),
      ).rejects.toMatchObject({ code: "credential_grant_not_found" });
      await expect(
        test.plans.revokeCredentialGrant(test.owner, saved.id, {
          confirmCredentialGrantRevocation: true,
        }),
      ).rejects.toMatchObject({ code: "credential_grant_already_consumed" });
      await expect(
        migration!.query(
          "UPDATE lzc.plan_credential_grants SET credential_version=2 WHERE run_id=$1",
          [saved.id],
        ),
      ).rejects.toMatchObject({ code: "55000" });
      await expect(
        migration!.query(
          "UPDATE lzc.plan_credential_grants SET consumed_at=NULL WHERE run_id=$1",
          [saved.id],
        ),
      ).rejects.toMatchObject({ code: "55000" });
      await expect(
        migration!.query(
          "DELETE FROM lzc.plan_credential_grants WHERE run_id=$1",
          [saved.id],
        ),
      ).rejects.toMatchObject({ code: "55000" });
    });

    it("requires origin, CSRF, current tenant and separate confirmation for HTTP credential-grant revocation", async () => {
      const test = await fixture();
      const run = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      const auth = {
        origin: "https://configurator.example",
        clientId: "test",
        store: {
          resolveSession: vi.fn(async () => test.owner),
          beginLogin: vi.fn(),
          consumeLogin: vi.fn(),
          createSession: vi.fn(),
          deleteSession: vi.fn(),
        },
        github: { authorize: vi.fn() },
        tokens: { get: test.token, put: vi.fn(), remove: vi.fn() },
      };
      const app = buildApp({ auth, plans: test.plans });
      const headers = {
        cookie: `__Host-lzc-session=${"b".repeat(43)}`,
        origin: auth.origin,
        "x-lzc-csrf": test.owner.csrfToken,
        "x-lzc-tenant": test.owner.tenantId,
      };
      const path = `/api/v1/plans/${run.id}/credential-grant/revoke`;
      const confirmation = { confirmCredentialGrantRevocation: true };
      try {
        expect(
          (
            await app.inject({
              method: "POST",
              url: path,
              payload: confirmation,
            })
          ).statusCode,
        ).toBe(401);
        expect(
          (
            await app.inject({
              method: "POST",
              url: path,
              headers: { ...headers, origin: "https://attacker.example" },
              payload: confirmation,
            })
          ).statusCode,
        ).toBe(403);
        expect(
          (
            await app.inject({
              method: "POST",
              url: path,
              headers: { ...headers, "x-lzc-csrf": "wrong" },
              payload: confirmation,
            })
          ).statusCode,
        ).toBe(403);
        expect(
          (
            await app.inject({
              method: "POST",
              url: path,
              headers: { ...headers, "x-lzc-tenant": randomUUID() },
              payload: confirmation,
            })
          ).statusCode,
        ).toBe(409);
        for (const payload of [
          {},
          { confirmCredentialGrantRevocation: false },
          { ...confirmation, credentialId: test.credentialId },
        ])
          expect(
            (await app.inject({ method: "POST", url: path, headers, payload }))
              .statusCode,
          ).toBe(400);
        const revoked = await app.inject({
          method: "POST",
          url: path,
          headers,
          payload: confirmation,
        });
        expect(revoked.statusCode).toBe(200);
        expect(revoked.json()).toMatchObject({ runId: run.id });
        const ticket = test.tickets.get(run.id);
        if (!ticket) throw new Error("Missing fixture runner ticket");
        test.secrets.get.mockClear();
        await expect(test.plans.input(ticket)).rejects.toMatchObject({
          code: "credential_grant_unavailable",
        });
        expect(test.secrets.get).not.toHaveBeenCalled();
      } finally {
        await app.close();
      }
    });

    it("revokes unconsumed grants when the owner cancels the plan", async () => {
      const test = await fixture();
      const run = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      await test.plans.cancel(test.owner, run.id);
      const grant = await withTenant(
        pool,
        test.owner,
        async (client) =>
          (
            await client.query(
              "SELECT revoked_at,consumed_at FROM lzc.plan_credential_grants WHERE run_id=$1",
              [run.id],
            )
          ).rows[0],
      );
      expect(grant.revoked_at).toBeInstanceOf(Date);
      expect(grant.consumed_at).toBeNull();
    });

    it("does not return credentials when a claimed grant expires during technical verification", async () => {
      const test = await fixture();
      const expiry = new Date(Date.now() + 1000);
      const proof = await test.profiles.verifyForPreparation();
      const run = await test.plans.start(
        { ...test.owner, expiresAt: expiry },
        test.token,
        test.preparationId,
      );
      test.profiles.verifyForPreparation.mockImplementationOnce(async () => {
        await vi.waitFor(
          () => expect(Date.now()).toBeGreaterThanOrEqual(expiry.getTime()),
          { timeout: 3000 },
        );
        return proof;
      });
      const ticket = test.tickets.get(run.id);
      if (!ticket) throw new Error("Missing fixture runner ticket");
      await expect(test.plans.input(ticket)).rejects.toMatchObject({
        code: "credential_grant_unavailable",
      });
    });

    it("does not grandfather queued jobs without an explicit credential grant", async () => {
      const test = await fixture();
      const ticket = randomBytes(32).toString("base64url");
      await migration!.query(
        "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,mode) VALUES($1,$2,$3,$4,$5,'platform-plan')",
        [
          randomUUID(),
          test.owner.tenantId,
          test.owner.userId,
          test.preparationId,
          tokenHash(ticket),
        ],
      );
      test.secrets.get.mockClear();
      test.profiles.verifyForPreparation.mockClear();
      await expect(test.plans.input(ticket)).rejects.toMatchObject({
        code: "credential_grant_unavailable",
      });
      expect(test.secrets.get).not.toHaveBeenCalled();
      expect(test.profiles.verifyForPreparation).not.toHaveBeenCalled();
    });

    it("allows only one concurrent credential-input claim for the same job", async () => {
      const test = await fixture();
      const run = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      await vi.waitFor(async () => {
        const record = await withTenant(
          pool,
          test.owner,
          async (client) =>
            (
              await client.query(
                "SELECT runner_droplet_id FROM lzc.plan_runs WHERE id=$1",
                [run.id],
              )
            ).rows[0],
        );
        expect(record.runner_droplet_id).toBeTruthy();
      });
      const ticket = test.tickets.get(run.id);
      if (!ticket) throw new Error("Missing fixture runner ticket");
      test.secrets.get.mockClear();
      const claims = await Promise.allSettled([
        test.plans.input(ticket),
        test.plans.input(ticket),
      ]);
      expect(
        claims.filter((claim) => claim.status === "fulfilled"),
      ).toHaveLength(1);
      expect(
        claims.filter((claim) => claim.status === "rejected"),
      ).toHaveLength(1);
      expect(test.secrets.get).toHaveBeenCalledTimes(1);
    });

    it("blocks an incompatible runner package before Apply dispatch or creation of a recovery job", async () => {
      const test = await fixture();
      const saved = await test.plan();
      test.runner.supportsArtifact.mockReturnValue(false);
      expect(
        (await test.plans.list(test.owner)).find((run) => run.id === saved.id)
          ?.applyAllowed,
      ).toBe(false);
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          saved.id,
          test.approval(saved.artifactSha256),
        ),
      ).rejects.toMatchObject({ code: "runner_package_changed" });
      expect(test.runner.start).toHaveBeenCalledOnce();
      expect(
        await withTenant(
          pool,
          test.owner,
          async (client) =>
            (
              await client.query(
                "SELECT id FROM lzc.plan_runs WHERE operation='apply'",
              )
            ).rowCount,
        ),
      ).toBe(0);
    });

    it("shows first-Plan output throughout initialization, validation and planning without a live runner read", async () => {
      const test = await fixture();
      const run = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      await vi.waitFor(() => expect(test.tickets.has(run.id)).toBe(true));
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      let text = "$ tofu init\nInitializing backend...";
      for (const stage of ["initializing", "validating", "planning"] as const) {
        if (stage !== "initializing") {
          await test.plans.stage(ticket, stage);
          text += `\n${stage}`;
        }
        let notified = false;
        const controller = new AbortController();
        const update = test.plans
          .waitForOutput(run.id, controller.signal)
          .then(() => {
            notified = true;
          });
        try {
          await test.plans.recordOutput(ticket, { text, truncated: false });
          await expect.poll(() => notified, { timeout: 500 }).toBe(true);
          await update;
        } finally {
          controller.abort();
          await update;
        }
        expect(await test.plans.output(test.owner, run.id)).toEqual({
          text,
          truncated: false,
          kind: "live",
        });
      }
      await test.plans.result(ticket, {
        status: "failed",
        errorCode: "plan_failed",
      });
      expect(await test.plans.output(test.owner, run.id)).toEqual({
        text,
        truncated: false,
        kind: "execution",
      });
      expect(test.runner.output).not.toHaveBeenCalled();
      await expect(
        test.plans.recordOutput(ticket, {
          text: "late replacement",
          truncated: false,
        }),
      ).rejects.toBeDefined();
    });

    it("updates encrypted live output under the runner ticket and freezes it after completion without a live runner", async () => {
      const test = await fixture();
      const saved = await test.plan();
      const run = await test.plans.apply(
        test.owner,
        test.token,
        saved.id,
        test.approval(saved.artifactSha256),
      );
      await vi.waitFor(() => expect(test.tickets.has(run.id)).toBe(true));
      const ticket = test.tickets.get(run.id)!;
      await expect(
        test.plans.recordOutput(ticket, {
          text: "premature",
          truncated: false,
        }),
      ).rejects.toMatchObject({ code: "invalid_runner_transition" });
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      const text =
        "stackit_project.example: Creation complete\nApply complete! Resources: 1 added, 0 changed, 0 destroyed.";
      await test.plans.recordOutput(ticket, { text, truncated: false });
      const row = await withTenant(
        pool,
        test.owner,
        async (client) =>
          (
            await client.query(
              "SELECT output_ciphertext FROM lzc.plan_runs WHERE id=$1",
              [run.id],
            )
          ).rows[0],
      );
      expect(row.output_ciphertext.toString()).not.toContain(text);
      expect(await test.plans.output(test.owner, run.id)).toEqual({
        text,
        truncated: false,
        kind: "live",
      });
      const finalText = `${text}\n$ tofu init -migrate-state`;
      await test.plans.recordOutput(ticket, {
        text: finalText,
        truncated: true,
      });
      expect(await test.plans.output(test.owner, run.id)).toEqual({
        text: finalText,
        truncated: true,
        kind: "live",
      });
      await test.plans.result(ticket, {
        status: "failed",
        errorCode: "apply_failed",
      });
      expect(await test.plans.output(test.owner, run.id)).toEqual({
        text: finalText,
        truncated: true,
        kind: "execution",
      });
      expect(test.runner.output).not.toHaveBeenCalled();
      await expect(
        test.plans.output(await session(), run.id),
      ).rejects.toMatchObject({ code: "plan_not_found" });
      await expect(
        test.plans.recordOutput(ticket, { text, truncated: false }),
      ).rejects.toBeDefined();
    });

    it("shows only an owner's exact decrypted saved plan without dispatching apply or changing its approval", async () => {
      const test = await fixture();
      const saved = await test.plan();
      const before = await withTenant(
        pool,
        test.owner,
        async (client) =>
          (
            await client.query(
              "SELECT status,summary,artifact_sha256,state_version FROM lzc.plan_runs WHERE id=$1",
              [saved.id],
            )
          ).rows[0],
      );
      test.runner.output.mockImplementation(async (id, appId, artifact) => {
        expect(id).toBe(saved.id);
        expect(appId).toBeTruthy();
        expect(artifact?.bytes.toString()).toBe("saved-private-plan");
        expect(artifact?.sha256).toBe(saved.artifactSha256);
        expect(artifact?.identity).toMatch(/^[a-f0-9-]{36}$/);
        return {
          text: "Plan details (sensitive value)",
          truncated: false,
          kind: "saved-plan",
        };
      });
      expect(await test.plans.output(test.owner, saved.id)).toMatchObject({
        text: "Plan details (sensitive value)",
      });
      const other = await session();
      await expect(test.plans.output(other, saved.id)).rejects.toMatchObject({
        code: "plan_not_found",
      });
      await expect(
        test.plans.output(
          { ...other, tenantId: test.owner.tenantId },
          saved.id,
        ),
      ).rejects.toBeDefined();
      expect(test.runner.output).toHaveBeenCalledOnce();
      expect(test.runner.start).toHaveBeenCalledOnce();
      expect(
        await withTenant(
          pool,
          test.owner,
          async (client) =>
            (
              await client.query(
                "SELECT status,summary,artifact_sha256,state_version FROM lzc.plan_runs WHERE id=$1",
                [saved.id],
              )
            ).rows[0],
        ),
      ).toEqual(before);
    });

    it("stores only encrypted immutable binary plans, emits bound backend input and keeps database sources GitHub-free", async () => {
      const test = await fixture();
      const run = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      const ticket = test.tickets.get(run.id)!;
      await expect(
        test.plans.artifact(ticket, { data: "Zg==", summary }),
      ).rejects.toMatchObject({ code: "invalid_runner_transition" });
      await waitForRunnerBinding(ticket);
      const input = await test.plans.input(ticket);
      expect(input).toMatchObject({
        mode: "platform-plan",
        backend: {
          address: "https://configurator.example/api/runner/state",
          username: "runner",
          password: ticket,
        },
      });
      await expect(test.plans.input(ticket)).rejects.toMatchObject({
        status: 401,
      });
      await expect(test.plans.stage(ticket, "applying")).rejects.toMatchObject({
        code: "invalid_runner_transition",
      });
      await test.plans.stage(ticket, "validating");
      await test.plans.stage(ticket, "planning");
      await expect(
        test.plans.artifact(ticket, { data: "Zh==", summary }),
      ).rejects.toMatchObject({ code: "artifact_invalid" });
      const data = Buffer.from("saved-plan-secret-values");
      const artifact = await test.plans.artifact(ticket, {
        data: data.toString("base64"),
        summary,
      });
      await expect(
        test.plans.artifact(ticket, { data: data.toString("base64"), summary }),
      ).rejects.toMatchObject({ code: "artifact_already_saved" });
      const stored = (
        await migration!.query(
          "SELECT ciphertext FROM lzc.plan_artifacts WHERE run_id=$1",
          [run.id],
        )
      ).rows[0];
      expect(stored.ciphertext.includes(data)).toBe(false);
      expect(
        test.execution.crypto.decrypt(
          stored.ciphertext,
          test.owner.tenantId,
          test.owner.userId,
          `artifact:${run.id}`,
        ),
      ).toEqual(data);
      await expect(
        test.plans.result(ticket, {
          status: "succeeded",
          summary,
          artifactSha256: "0".repeat(64),
        }),
      ).rejects.toMatchObject({ code: "artifact_invalid" });
      await test.plans.result(ticket, {
        status: "succeeded",
        summary,
        artifactSha256: artifact.sha256,
      });
      const visible = await test.plans.list(test.owner);
      expect(visible).toContainEqual(
        expect.objectContaining({
          id: run.id,
          operation: "plan",
          applyAllowed: true,
          artifactSha256: artifact.sha256,
        }),
      );
      expect(JSON.stringify(visible)).not.toContain(data.toString());
      expect(test.repositories.prepareSnapshot).not.toHaveBeenCalled();
      expect(test.token).not.toHaveBeenCalled();
    });

    it("explains expected Apply denials while preserving eligibility for a valid saved plan", async () => {
      const test = await fixture();
      const saved = await test.plan();
      const visible = () => test.plans.list(test.owner);
      expect((await visible())[0]).toMatchObject({
        applyAllowed: true,
        applyBlocker: null,
      });
      test.profiles.verifyForPreparation.mockRejectedValueOnce(
        new CredentialError(422, "access_check_failed"),
      );
      expect((await visible())[0]).toMatchObject({
        applyAllowed: false,
        applyBlocker: { code: "access_check_failed" },
      });
      await migration!.query(
        "UPDATE lzc.plan_artifacts SET expires_at=now()-interval '1 minute' WHERE run_id=$1",
        [saved.id],
      );
      expect((await visible())[0]).toMatchObject({
        applyAllowed: false,
        applyBlocker: { code: "plan_not_approvable" },
      });
      expect(test.runner.start).toHaveBeenCalledTimes(1);
    });

    it("does not silently turn unexpected eligibility-check failures into a normal Apply denial", async () => {
      const test = await fixture();
      await test.plan();
      const error = new Error(
        "synthetic private eligibility dependency failure",
      );
      test.profiles.verifyForPreparation.mockRejectedValueOnce(error);
      await expect(test.plans.list(test.owner)).rejects.toBe(error);
      expect(test.runner.start).toHaveBeenCalledTimes(1);
    });

    it("requires exact hash, organization, current revision, credential and unexpired complete artifact before any apply dispatch", async () => {
      for (const reason of [
        "hash",
        "organization",
        "revision",
        "document",
        "credential",
        "expired",
        "incomplete",
        "failed-check",
        "unknown-check",
        "state",
      ] as const) {
        const test = await fixture();
        const overrides =
          reason === "incomplete"
            ? { completeness: "incomplete" }
            : reason === "failed-check"
              ? { checks: { pass: 0, fail: 1, error: 0, unknown: 0 } }
              : reason === "unknown-check"
                ? { checks: { pass: 0, fail: 0, error: 0, unknown: 1 } }
                : {};
        const saved = await test.plan(overrides);
        const request = test.approval(
          reason === "hash" ? "0".repeat(64) : saved.artifactSha256,
        );
        if (reason === "organization") request.organizationId = randomUUID();
        if (reason === "revision")
          await migration!.query(
            "UPDATE lzc.configurations SET revision=revision+1 WHERE id=$1",
            [test.configurationId],
          );
        if (reason === "document")
          await migration!.query(
            "UPDATE lzc.configurations SET document=jsonb_set(document,'{name}','\"Changed name\"') WHERE id=$1",
            [test.configurationId],
          );
        if (reason === "credential")
          test.profiles.verifyForPreparation.mockResolvedValue({
            ...(await test.profiles.verifyForPreparation()),
            version: 2,
          });
        if (reason === "expired")
          await migration!.query(
            "UPDATE lzc.plan_artifacts SET expires_at=now()-interval '1 second' WHERE run_id=$1",
            [saved.id],
          );
        if (reason === "state")
          await migration!.query(
            "UPDATE lzc.platform_states SET version=1,ciphertext=$2 WHERE state_key=$1",
            [
              stableStateKey(test.owner, test.manifest),
              Buffer.from("invalid-test-state"),
            ],
          );
        await expect(
          test.plans.apply(test.owner, test.token, saved.id, request),
          reason,
        ).rejects.toBeDefined();
        expect(test.runner.start, reason).toHaveBeenCalledTimes(1);
        expect(
          (await test.plans.list(test.owner))[0].applyAllowed,
          reason,
        ).toBe(reason === "hash" || reason === "organization");
      }
    });

    it("serializes duplicate approvals, consumes a plan once and checks credentials again at runner input", async () => {
      const test = await fixture();
      const saved = await test.plan();
      const results = await Promise.allSettled([
        test.plans.apply(
          test.owner,
          test.token,
          saved.id,
          test.approval(saved.artifactSha256),
        ),
        test.plans.apply(
          test.owner,
          test.token,
          saved.id,
          test.approval(saved.artifactSha256),
        ),
      ]);
      expect(
        results.filter((result) => result.status === "fulfilled"),
      ).toHaveLength(1);
      expect(test.runner.start).toHaveBeenCalledTimes(2);
      const run = results.find(
        (result) => result.status === "fulfilled",
      ) as PromiseFulfilledResult<{ id: string }>;
      expect(
        (await test.plans.list(test.owner)).find((item) => item.id === saved.id)
          .applyAllowed,
      ).toBe(false);
      await expect(
        test.plans.cancel(test.owner, run.value.id),
      ).rejects.toMatchObject({ code: "plan_not_active" });
      test.secrets.get.mockResolvedValue({
        version: 2,
        key: (await test.secrets.get()).key,
      });
      await expect(
        test.plans.input(test.tickets.get(run.value.id)!),
      ).rejects.toMatchObject({ code: "credential_changed" });
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          saved.id,
          test.approval(saved.artifactSha256),
        ),
      ).rejects.toBeDefined();
    });

    async function failedRemoteApply() {
      const test = await fixture();
      const descriptor = {
        bucket: `customer-${test.configurationId}-tfstate`,
        endpoint: "https://object.storage.eu01.onstackit.cloud",
        region: "eu01",
        key: "terraform.tfstate",
        useLockfile: true,
      } as const;
      const registered = await test.backends.register(test.owner, {
        descriptor,
        credentials: {
          accessKeyId: "private-access",
          secretAccessKey: "private-secret",
        },
      });
      const document = {
        version: 4,
        serial: 99,
        lineage: randomUUID(),
        outputs: { secret: { value: "private-output", sensitive: true } },
        resources: [
          {
            mode: "managed",
            type: "time_rotating",
            name: "private-name",
            instances: [{ attributes: { secret: "private-key" } }],
          },
        ],
      };
      test.remote.set(descriptor.key, Buffer.from(JSON.stringify(document)));
      const manifest = {
        ...test.manifest,
        backend: {
          ...registered,
          stateIdentity: stableStateKey(test.owner, test.manifest),
        },
      };
      await migration!.query(
        "UPDATE lzc.deployment_preparations SET manifest=$2 WHERE id=$1",
        [test.preparationId, JSON.stringify(manifest)],
      );
      const saved = await test.plan();
      const run = await test.plans.apply(
        test.owner,
        test.token,
        saved.id,
        test.approval(saved.artifactSha256),
      );
      await vi.waitFor(async () => {
        expect(
          (
            await migration!.query(
              "SELECT runner_droplet_id FROM lzc.plan_runs WHERE id=$1",
              [run.id],
            )
          ).rows[0]?.runner_droplet_id,
        ).toBeTruthy();
      });
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      await test.plans.stage(ticket, "validating");
      await test.plans.stage(ticket, "applying");
      test.remote.set(
        descriptor.key,
        Buffer.from(JSON.stringify({ ...document, serial: 100 })),
      );
      await test.plans.result(ticket, {
        status: "failed",
        errorCode: "apply_failed",
      });
      const stopped = vi.fn(async () => true);
      Object.assign(test.runner, { isStopped: stopped });
      return { ...test, run, saved, descriptor, stopped };
    }

    it("automatically stops a reported failed S3 runner without changing State or clearing the recovery hold", async () => {
      const test = await failedRemoteApply();
      test.stopped.mockResolvedValue(false);
      await expect(
        test.plans.checkpoint(test.owner, test.run.id),
      ).rejects.toMatchObject({ code: "runner_not_stopped" });
      await migration!.query(
        "UPDATE lzc.plan_runs SET finished_at=now()-interval '1 minute' WHERE id=$1",
        [test.run.id],
      );
      const key = stableStateKey(test.owner, test.manifest);
      // Cover the normal Configurator bootstrap migration marker as well.
      await migration!.query(
        "UPDATE lzc.platform_states SET pending_backend_id=backend_id WHERE state_key=$1",
        [key],
      );
      const before = (
        await migration!.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1",
          [key],
        )
      ).rows[0];
      const remoteBefore = [...test.remote];
      const stop = vi.fn(async (_id: string, _app: string, _source: string) => {
        test.stopped.mockResolvedValue(true);
      });
      Object.assign(test.runner, { stopReportedFailure: stop });
      await test.plans.maintain();
      expect(stop).toHaveBeenCalledWith(
        test.run.id,
        expect.any(String),
        expect.any(String),
      );
      const run = (
        await migration!.query(
          "SELECT status,cleaned,runner_stop_confirmed_at FROM lzc.plan_runs WHERE id=$1",
          [test.run.id],
        )
      ).rows[0];
      expect(run.status).toBe("recovery_required");
      expect(run.cleaned).toBe(false);
      expect(run.runner_stop_confirmed_at).not.toBeNull();
      expect(
        (
          await migration!.query(
            "SELECT * FROM lzc.platform_states WHERE state_key=$1",
            [key],
          )
        ).rows[0],
      ).toEqual(before);
      expect([...test.remote]).toEqual(remoteBefore);
      expect(
        (await test.plans.checkpoint(test.owner, test.run.id)).canResume,
      ).toBe(true);
      // A prior maintenance receipt never substitutes for a fresh process check.
      test.stopped.mockResolvedValue(false);
      await expect(
        test.plans.checkpoint(test.owner, test.run.id),
      ).rejects.toMatchObject({ code: "runner_not_stopped" });
      stop.mockClear();
      await test.plans.maintain();
      expect(stop.mock.calls.filter((c) => c[0] === test.run.id)).toHaveLength(
        0,
      );
    });

    it.each([
      "fresh",
      "timed_out",
      "state_failed",
      "runner_unavailable",
      "pending-target",
      "backup",
      "recovery",
      "stop-unconfirmed",
      "stop-error",
    ])(
      "keeps S3 failure recovery blocked for retirement case %s",
      async (reason) => {
        const test = await failedRemoteApply();
        const key = stableStateKey(test.owner, test.manifest);
        await migration!.query(
          "UPDATE lzc.plan_runs SET finished_at=now()-interval '1 minute' WHERE id=$1",
          [test.run.id],
        );
        if (reason === "fresh")
          await migration!.query(
            "UPDATE lzc.plan_runs SET finished_at=now() WHERE id=$1",
            [test.run.id],
          );
        if (
          ["timed_out", "state_failed", "runner_unavailable"].includes(reason)
        )
          await migration!.query(
            "UPDATE lzc.plan_runs SET error_code=$2 WHERE id=$1",
            [test.run.id, reason],
          );
        if (reason === "pending-target") {
          const other = await test.backends.register(test.owner, {
            descriptor: { ...test.descriptor, key: "pending.tfstate" },
            credentials: {
              accessKeyId: "fixture-only",
              secretAccessKey: "fixture-only",
            },
          });
          await migration!.query(
            "UPDATE lzc.platform_states SET pending_backend_id=$2 WHERE state_key=$1",
            [key, other.id],
          );
        }
        if (reason === "backup")
          await migration!.query(
            "UPDATE lzc.platform_states SET backend_id=NULL,ciphertext=$2 WHERE state_key=$1",
            [key, Buffer.from("retained-bootstrap-backup")],
          );
        if (reason === "recovery")
          await migration!.query(
            "INSERT INTO lzc.state_recoveries(run_id,tenant_id,state_key,sha256,ciphertext) SELECT $1,tenant_id,state_key,$2,$3 FROM lzc.platform_states WHERE state_key=$4",
            [
              test.run.id,
              "a".repeat(64),
              Buffer.from("separate-recovery"),
              key,
            ],
          );
        test.stopped.mockResolvedValue(false);
        const stop = vi.fn(
          async (_id: string, _app: string, _source: string) => {
            if (reason === "stop-error") throw new Error("stop-unavailable");
          },
        );
        Object.assign(test.runner, { stopReportedFailure: stop });
        await test.plans.maintain().catch((error) => {
          expect(reason).toBe("stop-error");
          expect(error.message).toBe("stop-unavailable");
        });
        if (!["stop-unconfirmed", "stop-error"].includes(reason))
          expect(
            stop.mock.calls.filter((c) => c[0] === test.run.id),
          ).toHaveLength(0);
        const run = (
          await migration!.query(
            "SELECT status,runner_stop_confirmed_at FROM lzc.plan_runs WHERE id=$1",
            [test.run.id],
          )
        ).rows[0];
        expect(run.status).toBe("recovery_required");
        expect(run.runner_stop_confirmed_at).toBeNull();
      },
    );

    it("reconciles a reported S3 Apply failure without changing remote state or replaying the approved plan", async () => {
      const test = await failedRemoteApply();
      const key = stableStateKey(test.owner, test.manifest);
      const before = (
        await migration!.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1",
          [key],
        )
      ).rows[0];
      const remoteBefore = [...test.remote];
      const starts = test.runner.start.mock.calls.length;
      const checkpoint = await test.plans.checkpoint(test.owner, test.run.id);
      expect(checkpoint.canResume).toBe(true);
      expect(checkpoint.serial).toBe(100);
      expect(JSON.stringify(checkpoint)).not.toMatch(
        /private-output|private-key|private-name|private-secret/,
      );
      expect(
        (
          await migration!.query(
            "SELECT * FROM lzc.platform_states WHERE state_key=$1",
            [key],
          )
        ).rows[0],
      ).toEqual(before);
      const input = {
        confirmRemoteState: true,
        stateVersion: checkpoint.stateVersion,
        checkpointSha256: checkpoint.checkpointSha256,
        remoteIdentity: checkpoint.remoteIdentity,
      };
      await expect(
        test.plans.reconcile(test.owner, test.run.id, {
          ...input,
          remoteIdentity: "changed",
        }),
      ).rejects.toMatchObject({ code: "checkpoint_changed" });
      await expect(
        test.plans.reconcile(test.owner, test.run.id, {
          confirmRetainState: true,
          stateVersion: checkpoint.stateVersion,
          checkpointSha256: checkpoint.checkpointSha256,
        }),
      ).rejects.toBeDefined();
      await Promise.all([
        test.plans.reconcile(test.owner, test.run.id, input),
        test.plans.reconcile(test.owner, test.run.id, input),
      ]);
      expect(
        (
          await migration!.query(
            "SELECT status FROM lzc.plan_runs WHERE id=$1",
            [test.run.id],
          )
        ).rows[0].status,
      ).toBe("failed");
      const after = (
        await migration!.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1",
          [key],
        )
      ).rows[0];
      expect(after.ciphertext).toBeNull();
      expect(after.backend_id).toBe(before.backend_id);
      expect(BigInt(after.version)).toBe(BigInt(before.version) + 1n);
      expect(after.remote_identity).toBe(checkpoint.remoteIdentity);
      expect([...test.remote]).toEqual(remoteBefore);
      expect(test.runner.start).toHaveBeenCalledTimes(starts);
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          test.saved.id,
          test.approval(test.saved.artifactSha256),
        ),
      ).rejects.toBeDefined();
      const fresh = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      await vi.waitFor(() => expect(test.tickets.has(fresh.id)).toBe(true));
      await test.plans.cancel(test.owner, fresh.id);
    });

    it("reconciles S3 after completed bootstrap migration without treating the retained reference as pending", async () => {
      const test = await failedRemoteApply();
      const key = stableStateKey(test.owner, test.manifest);
      await migration!.query(
        "UPDATE lzc.platform_states SET pending_backend_id=backend_id WHERE state_key=$1",
        [key],
      );
      const checkpoint = await test.plans.checkpoint(test.owner, test.run.id);
      expect(checkpoint.pendingMigration).toBe(false);
      expect(checkpoint.canResume).toBe(true);
      const before = [...test.remote];
      await test.plans.reconcile(test.owner, test.run.id, {
        confirmRemoteState: true,
        stateVersion: checkpoint.stateVersion,
        checkpointSha256: checkpoint.checkpointSha256,
        remoteIdentity: checkpoint.remoteIdentity,
      });
      expect([...test.remote]).toEqual(before);
      const state = (
        await migration!.query(
          "SELECT backend_id,pending_backend_id,ciphertext FROM lzc.platform_states WHERE state_key=$1",
          [key],
        )
      ).rows[0];
      expect(state.pending_backend_id).toBe(state.backend_id);
      expect(state.ciphertext).toBeNull();
      expect(
        (
          await migration!.query(
            "SELECT status FROM lzc.plan_runs WHERE id=$1",
            [test.run.id],
          )
        ).rows[0].status,
      ).toBe("failed");
    });

    it("retains a genuinely pending S3 migration recovery hold", async () => {
      const test = await failedRemoteApply();
      const other = await test.backends.register(test.owner, {
        descriptor: { ...test.descriptor, key: "other.tfstate" },
        credentials: {
          accessKeyId: "private-access",
          secretAccessKey: "private-secret",
        },
      });
      const key = stableStateKey(test.owner, test.manifest);
      await migration!.query(
        "UPDATE lzc.platform_states SET pending_backend_id=$2 WHERE state_key=$1",
        [key, other.id],
      );
      await expect(
        test.plans.checkpoint(test.owner, test.run.id),
      ).rejects.toMatchObject({ code: "reconciliation_not_available" });
      expect(
        (
          await migration!.query(
            "SELECT status FROM lzc.plan_runs WHERE id=$1",
            [test.run.id],
          )
        ).rows[0].status,
      ).toBe("recovery_required");
    });

    it.each([
      "runner-live",
      "s3-lock",
      "changed",
      "invalid",
      "missing",
      "owner",
    ])("retains the S3 recovery hold for %s", async (reason) => {
      const test = await failedRemoteApply();
      const checkpoint = await test.plans.checkpoint(test.owner, test.run.id);
      if (reason === "runner-live") test.stopped.mockResolvedValue(false);
      if (reason === "s3-lock")
        test.remote.set(`${test.descriptor.key}.tflock`, Buffer.from("locked"));
      if (reason === "changed")
        test.remote.set(
          test.descriptor.key,
          Buffer.from(
            JSON.stringify({
              version: 4,
              serial: 101,
              lineage: randomUUID(),
              resources: [],
            }),
          ),
        );
      if (reason === "invalid")
        test.remote.set(test.descriptor.key, Buffer.from("invalid"));
      if (reason === "missing") test.remote.delete(test.descriptor.key);
      const owner = reason === "owner" ? await session() : test.owner;
      await expect(
        test.plans.reconcile(owner, test.run.id, {
          confirmRemoteState: true,
          stateVersion: checkpoint.stateVersion,
          checkpointSha256: checkpoint.checkpointSha256,
          remoteIdentity: checkpoint.remoteIdentity,
        }),
      ).rejects.toBeDefined();
      expect(
        (
          await migration!.query(
            "SELECT status FROM lzc.plan_runs WHERE id=$1",
            [test.run.id],
          )
        ).rows[0].status,
      ).toBe("recovery_required");
      expect(
        (
          await migration!.query(
            "SELECT count(*)::int AS count FROM lzc.platform_reconciliations WHERE run_id=$1",
            [test.run.id],
          )
        ).rows[0].count,
      ).toBe(0);
    });

    async function failedCheckpoint(platformRoot = false) {
      const test = await fixture(false, platformRoot, false, platformRoot);
      const currentPreparation = platformRoot
        ? await new Preparations(
            pool,
            test.repositories,
            test.profiles,
            true,
            platformUpgradeAcceleratorCommit,
          ).create(test.owner, null, {
            source: "database",
            configurationId: test.configurationId,
            revision: 1,
            credentialId: test.credentialId,
            platformUpgrade: {
              confirm: true,
              acceleratorCommit: platformUpgradeAcceleratorCommit,
            },
          })
        : undefined;
      const saved = await test.plan(
        {},
        currentPreparation?.id ?? test.preparationId,
      );
      const run = await test.plans.apply(
        test.owner,
        test.token,
        saved.id,
        test.approval(saved.artifactSha256),
      );
      await vi.waitFor(async () => {
        const recorded = await migration!.query(
          "SELECT runner_droplet_id FROM lzc.plan_runs WHERE id=$1",
          [run.id],
        );
        expect(recorded.rows[0]?.runner_droplet_id).toBeTruthy();
      });
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      await test.plans.stage(ticket, "validating");
      await test.plans.stage(ticket, "applying");
      const state = {
        version: 4,
        serial: 1,
        lineage: randomUUID(),
        outputs: {
          secret: { value: "not-in-checkpoint-response", sensitive: true },
        },
        resources: [
          {
            mode: "managed",
            type: "time_rotating",
            name: "private-name",
            instances: [{ attributes: { secret: "private-key" } }],
          },
        ],
      };
      await test.plans.state(ticket, "lock", undefined, "checkpoint-test");
      await test.plans.state(ticket, "write", state, "checkpoint-test");
      await test.plans.state(ticket, "unlock", undefined, "checkpoint-test");
      await test.plans.result(ticket, {
        status: "failed",
        errorCode: "apply_failed",
      });
      const checkpoint = await test.plans.checkpoint(test.owner, run.id);
      return {
        ...test,
        manifest: currentPreparation
          ? (
              await new Preparations(
                pool,
                test.repositories,
                test.profiles,
              ).list(test.owner)
            ).find((item) => item.id === currentPreparation.id)?.manifest
          : test.manifest,
        saved,
        run,
        checkpoint,
      };
    }

    it("relays browser-sealed firewall input once and enforces job owner, grant and cancellation", async () => {
      const test = await fixture();
      const run = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      const relay = new FirewallRelay(pool);
      const receiver = await FirewallRunAccessReceiver.create(
        run.id,
        new Date(Date.now() + 240000).toISOString(),
      );
      await relay.register(test.owner, run.id, receiver.challenge);
      await relay.register(test.owner, run.id, receiver.challenge);
      const challenge = await relay.challenge(test.owner, run.id);
      expect(challenge?.id).toBe(receiver.challenge.id);
      const different = await session();
      await expect(relay.challenge(different, run.id)).rejects.toMatchObject({
        code: "firewall_access_unavailable",
      });
      const secret = {
        administration: {
          username: "fixture-admin",
          password: "fixture-secret-never-in-relay",
        },
        carpPasswords: { default: "fixture-carp-never-in-relay" },
        certificates: [],
      };
      const sealed = await sealFirewallRunAccess(challenge!, secret);
      await relay.submit(test.owner, run.id, sealed);
      const stored = (
        await migration!.query(
          "SELECT sealed_payload FROM lzc.plan_ephemeral_firewall_inputs WHERE run_id=$1",
          [run.id],
        )
      ).rows[0].sealed_payload;
      expect(stored.includes(Buffer.from(secret.administration.password))).toBe(
        false,
      );
      expect(stored.includes(Buffer.from(secret.carpPasswords.default))).toBe(
        false,
      );
      await expect(
        relay.submit(test.owner, run.id, sealed),
      ).rejects.toMatchObject({ code: "firewall_access_unavailable" });
      const delivered = await relay.consume(test.owner, run.id, challenge!.id);
      expect(await receiver.open(delivered!)).toEqual(secret);
      expect(
        (
          await migration!.query(
            "SELECT sealed_payload FROM lzc.plan_ephemeral_firewall_inputs WHERE run_id=$1",
            [run.id],
          )
        ).rows[0].sealed_payload,
      ).toBeNull();
      await expect(
        relay.consume(test.owner, run.id, challenge!.id),
      ).rejects.toMatchObject({ code: "firewall_access_unavailable" });
      await test.plans.cancel(test.owner, run.id);
      await expect(relay.challenge(test.owner, run.id)).rejects.toMatchObject({
        code: "firewall_access_unavailable",
      });
      await pool.query("SELECT lzc_auth.cleanup_ephemeral_firewall_inputs()");
      expect(
        (
          await migration!.query(
            "SELECT count(*)::int AS count FROM lzc.plan_ephemeral_firewall_inputs WHERE run_id=$1",
            [run.id],
          )
        ).rows[0].count,
      ).toBe(0);
    });

    it("encrypts public certificate hints and separates endpoint approval, credentials and replay", async () => {
      const test = await fixture();
      const run = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      const crypto = new ArtifactCrypto(randomBytes(32).toString("base64"));
      const certificate = rootCertificates
        .map((pem) => new X509Certificate(pem))
        .find(
          (c) =>
            Date.parse(c.validFrom) < Date.now() &&
            Date.parse(c.validTo) > Date.now(),
        )!;
      const hint = {
        pem: certificate.toString(),
        sha256: certificate.fingerprint256.replaceAll(":", "").toLowerCase(),
      };
      const endpoint = "https://203.0.113.1";
      const relay = new FirewallRelay(
        pool,
        { purpose: "certificates", key: endpoint },
        crypto,
      );
      const other = new FirewallRelay(
        pool,
        { purpose: "certificates", key: "https://203.0.113.2" },
        crypto,
      );
      const receiver = await FirewallRunAccessReceiver.create(
        run.id,
        new Date(Date.now() + 240000).toISOString(),
        "certificates",
      );
      await expect(
        relay.register(test.owner, run.id, receiver.challenge, {
          ...hint,
          sha256: "0".repeat(64),
        }),
      ).rejects.toMatchObject({ code: "firewall_access_unavailable" });
      await relay.register(test.owner, run.id, receiver.challenge, hint);
      const pending = await relay.pending(test.owner, run.id);
      expect(pending).toHaveLength(1);
      expect(pending[0]).toMatchObject({ endpoint, hint });
      const row = (
        await migration!.query(
          "SELECT hint_ciphertext FROM lzc.plan_ephemeral_firewall_inputs WHERE run_id=$1",
          [run.id],
        )
      ).rows[0];
      expect(
        row.hint_ciphertext.includes(Buffer.from("BEGIN CERTIFICATE")),
      ).toBe(false);
      await expect(
        relay.pending(await session(), run.id),
      ).rejects.toMatchObject({ code: "firewall_access_unavailable" });
      const sealed = await sealFirewallCertificates(receiver.challenge, {
        certificates: [{ endpoint, pem: hint.pem }],
      });
      await expect(
        other.submit(test.owner, run.id, sealed),
      ).rejects.toMatchObject({ code: "firewall_access_unavailable" });
      await expect(
        new FirewallRelay(pool).submit(test.owner, run.id, sealed),
      ).rejects.toMatchObject({ code: "firewall_access_unavailable" });
      await relay.submit(test.owner, run.id, sealed);
      expect(await relay.pending(test.owner, run.id)).toHaveLength(0);
      expect(
        await receiver.openCertificates(
          (await relay.consume(test.owner, run.id, receiver.challenge.id))!,
        ),
      ).toEqual({ certificates: [{ endpoint, pem: hint.pem }] });
      await expect(
        relay.consume(test.owner, run.id, receiver.challenge.id),
      ).rejects.toMatchObject({ code: "firewall_access_unavailable" });
      await test.plans.cancel(test.owner, run.id);
    });

    it("cancels an Apply only before the worker consumes one-time firewall input and requires a fresh Plan", async () => {
      const test = await fixture();
      const saved = await test.plan();
      const apply = await test.plans.apply(
        test.owner,
        test.token,
        saved.id,
        test.approval(saved.artifactSha256),
      );
      const ticket = test.tickets.get(apply.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      const relay = new FirewallRelay(pool);
      const receiver = await FirewallRunAccessReceiver.create(
        apply.id,
        new Date(Date.now() + 240000).toISOString(),
      );
      await relay.register(test.owner, apply.id, receiver.challenge);
      await relay.cancel(test.owner, apply.id);
      expect(
        (
          await migration!.query(
            "SELECT status FROM lzc.plan_runs WHERE id=$1",
            [apply.id],
          )
        ).rows[0].status,
      ).toBe("cancelled");
      await expect(
        relay.consume(test.owner, apply.id, receiver.challenge.id),
      ).rejects.toMatchObject({ code: "firewall_access_unavailable" });
      await expect(test.plans.input(ticket)).rejects.toBeDefined();
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          saved.id,
          test.approval(saved.artifactSha256),
        ),
      ).rejects.toMatchObject({ code: "plan_not_approvable" });
      await expect(test.plan()).rejects.toMatchObject({
        message: "state_locked",
      });
      await migration!.query(
        "UPDATE lzc.plan_runs SET finished_at=now()-interval '31 seconds' WHERE id=$1",
        [apply.id],
      );
      await test.plans.maintain();
      const retry = await test.plan();
      expect(retry.id).not.toBe(saved.id);
      expect(
        (
          await migration!.query(
            "SELECT consumed_at,revoked_at FROM lzc.plan_credential_grants WHERE run_id=$1",
            [apply.id],
          )
        ).rows[0],
      ).toMatchObject({
        consumed_at: expect.any(Date),
        revoked_at: expect.any(Date),
      });
    });

    it.each(["1.12.5", "1.12.6"])(
      "persists the selected engine and rejects a mismatched saved plan: %s",
      async (engine) => {
        const test = await fixture();
        Object.assign(test.runner, { engineVersion: engine });
        const saved = await test.plan();
        expect(
          (
            await migration!.query(
              "SELECT engine_version FROM lzc.plan_runs WHERE id=$1",
              [saved.id],
            )
          ).rows[0].engine_version,
        ).toBe(engine);
        await migration!.query(
          "UPDATE lzc.plan_artifacts SET engine_version=$2 WHERE run_id=$1",
          [saved.id, engine === "1.12.5" ? "1.12.6" : "1.12.5"],
        );
        await expect(
          test.plans.apply(
            test.owner,
            test.token,
            saved.id,
            test.approval(saved.artifactSha256),
          ),
        ).rejects.toMatchObject({ code: "plan_not_approvable" });
        await migration!.query(
          "UPDATE lzc.plan_artifacts SET engine_version=$2 WHERE run_id=$1",
          [saved.id, engine],
        );
        const apply = await test.plans.apply(
          test.owner,
          test.token,
          saved.id,
          test.approval(saved.artifactSha256),
        );
        const ticket = test.tickets.get(apply.id)!;
        await waitForRunnerBinding(ticket);
        expect((await test.plans.input(ticket)).engineVersion).toBe(engine);
        expect(
          (
            await migration!.query(
              "SELECT engine_version FROM lzc.plan_runs WHERE id=$1",
              [apply.id],
            )
          ).rows[0].engine_version,
        ).toBe(engine);
      },
    );

    it("replans a partially applied platform with its retained droplet after the active runner changes", async () => {
      const t = await failedCheckpoint();
      await t.plans.reconcile(t.owner, t.run.id, {
        confirmRetainState: true,
        stateVersion: t.checkpoint.stateVersion,
        checkpointSha256: t.checkpoint.checkpointSha256,
      });
      const preparation = await new Preparations(
        pool,
        t.repositories,
        t.profiles,
      ).create(t.owner, null, {
        source: "database",
        configurationId: t.configurationId,
        revision: 1,
        credentialId: t.credentialId,
      });
      const active = {
        ...t.runner,
        supportsArtifact: () => false,
        start: vi.fn(),
      };
      const broker = (retained: (typeof t.runner)[]) =>
        new Plans(
          pool,
          t.profiles,
          t.secrets,
          t.repositories,
          active,
          "https://configurator.example",
          t.execution,
          t.token,
          undefined,
          retained,
        );
      await expect(
        broker([]).start(t.owner, t.token, preparation.id),
      ).rejects.toMatchObject({ code: "runner_package_changed" });
      const run = await broker([t.runner]).start(
        t.owner,
        t.token,
        preparation.id,
      );
      await waitForRunnerBinding(t.tickets.get(run.id)!);
      const read = await migration!.query(
        "SELECT runner_droplet_id FROM lzc.plan_runs WHERE id=ANY($1::uuid[])",
        [[t.run.id, run.id]],
      );
      expect(read.rows).toHaveLength(2);
      expect(read.rows[0].runner_droplet_id).toBe(
        read.rows[1].runner_droplet_id,
      );
      expect(active.start).not.toHaveBeenCalled();
    });

    it("uses a qualified security successor for a fresh platform Plan while retaining its original source binding", async () => {
      const t = await failedCheckpoint();
      await t.plans.reconcile(t.owner, t.run.id, {
        confirmRetainState: true,
        stateVersion: t.checkpoint.stateVersion,
        checkpointSha256: t.checkpoint.checkpointSha256,
      });
      const preparation = await new Preparations(
        pool,
        t.repositories,
        t.profiles,
      ).create(t.owner, null, {
        source: "database",
        configurationId: t.configurationId,
        revision: 1,
        credentialId: t.credentialId,
      });
      const previous = (
        await migration!.query(
          "SELECT r.runner_droplet_id,p.manifest#>>'{accelerator,commit}' AS revision,r.provider_lock_sha256 FROM lzc.plan_runs r JOIN lzc.deployment_preparations p ON p.id=r.preparation_id WHERE r.id=$1",
          [t.run.id],
        )
      ).rows[0];
      const corrected = randomUUID();
      const successor = {
        ...t.runner,
        maintenancePredecessors: [previous.runner_droplet_id],
        supportsArtifact: (id: string) => id === corrected,
        start: vi.fn(
          async (
            id: string,
            ticket: string,
            _origin: string,
            record: (app: string, droplet: string) => Promise<void>,
          ) => {
            t.tickets.set(id, ticket);
            await record(randomUUID(), corrected);
          },
        ),
      };
      const active = {
        ...t.runner,
        supportsArtifact: () => false,
        start: vi.fn(),
      };
      const { installNativeRuntimeSuccessors } = await import(
        "../apps/api/src/storage/native-maintenance.js"
      );
      await installNativeRuntimeSuccessors(
        migration!,
        JSON.stringify([
          {
            predecessor: previous.runner_droplet_id,
            successor: corrected,
            platformRevision: previous.revision,
            applicationRevisions: [],
            engineVersion: "1.12.6",
            providerLockSha256: previous.provider_lock_sha256,
            recipeSha256: "a".repeat(64),
            originalInspectionId: randomUUID(),
            correctedInspectionId: randomUUID(),
          },
        ]),
      );
      const plans = new Plans(
        pool,
        t.profiles,
        t.secrets,
        t.repositories,
        active,
        "https://configurator.example",
        t.execution,
        t.token,
        undefined,
        [successor],
      );
      const run = await plans.start(t.owner, t.token, preparation.id);
      await waitForRunnerBinding(t.tickets.get(run.id)!);
      const row = (
        await migration!.query(
          "SELECT runner_droplet_id FROM lzc.plan_runs WHERE id=$1",
          [run.id],
        )
      ).rows[0];
      expect(row.runner_droplet_id).toBe(corrected);
      expect(active.start).not.toHaveBeenCalled();
      expect(
        (
          await migration!.query(
            "SELECT runner_droplet_id FROM lzc.plan_runs WHERE id=$1",
            [t.run.id],
          )
        ).rows[0].runner_droplet_id,
      ).toBe(previous.runner_droplet_id);
    });

    it.each(["bootstrap", "migration"])(
      "requires owner session, origin, CSRF, current tenant and explicit snapshot confirmation for checkpoint HTTP recovery: %s",
      async (kind) => {
        const test =
          kind === "migration"
            ? await failedMigration()
            : await failedCheckpoint();
        const auth = {
          origin: "https://configurator.example",
          clientId: "test",
          store: {
            resolveSession: vi.fn(async () => test.owner),
            beginLogin: vi.fn(),
            consumeLogin: vi.fn(),
            createSession: vi.fn(),
            deleteSession: vi.fn(),
          },
          github: { authorize: vi.fn() },
          tokens: { get: test.token, put: vi.fn(), remove: vi.fn() },
        };
        const app = buildApp({ auth, plans: test.plans });
        const headers = {
          cookie: `__Host-lzc-session=${"b".repeat(43)}`,
          origin: auth.origin,
          "x-lzc-csrf": test.owner.csrfToken,
          "x-lzc-tenant": test.owner.tenantId,
        };
        const confirmation = {
          ...(kind === "migration"
            ? {
                confirmCompleteMigration: true,
                remoteIdentity: test.checkpoint.migration!.remoteIdentity,
              }
            : { confirmRetainState: true }),
          stateVersion: test.checkpoint.stateVersion,
          checkpointSha256: test.checkpoint.checkpointSha256,
        };
        try {
          for (const action of ["checkpoint", "reconcile"] as const) {
            const url = `/api/v1/plans/${test.run.id}/${action}`;
            const payload = action === "checkpoint" ? {} : confirmation;
            expect(
              (await app.inject({ method: "POST", url, payload })).statusCode,
            ).toBe(401);
            for (const attempt of [
              {
                headers: { ...headers, origin: "https://attacker.example" },
                code: 403,
              },
              { headers: { ...headers, "x-lzc-csrf": "wrong" }, code: 403 },
              {
                headers: { ...headers, "x-lzc-tenant": randomUUID() },
                code: 409,
              },
            ])
              expect(
                (
                  await app.inject({
                    method: "POST",
                    url,
                    headers: attempt.headers,
                    payload,
                  })
                ).statusCode,
              ).toBe(attempt.code);
            expect(
              (
                await app.inject({
                  method: "POST",
                  url,
                  headers,
                  payload: { ...payload, forceUnlock: true },
                })
              ).statusCode,
            ).toBe(400);
            expect(
              (await app.inject({ method: "GET", url, headers })).statusCode,
            ).toBe(404);
          }
          const inspected = await app.inject({
            method: "POST",
            url: `/api/v1/plans/${test.run.id}/checkpoint`,
            headers,
            payload: {},
          });
          expect(inspected.statusCode).toBe(200);
          expect(inspected.headers["cache-control"]).toContain("no-store");
          expect(inspected.json()).toEqual(test.checkpoint);
          expect(inspected.body).not.toMatch(
            /not-in-checkpoint-response|"lineage"\s*:|attributes|outputs/,
          );
          expect(
            (
              await app.inject({
                method: "POST",
                url: `/api/v1/plans/${test.run.id}/reconcile`,
                headers,
                payload: {},
              })
            ).statusCode,
          ).toBe(400);
          const reconciled = await app.inject({
            method: "POST",
            url: `/api/v1/plans/${test.run.id}/reconcile`,
            headers,
            payload: confirmation,
          });
          expect(reconciled.statusCode).toBe(200);
          expect(reconciled.json()).toEqual({
            id: test.run.id,
            reconciled: true,
          });
          expect(reconciled.headers["cache-control"]).toContain("no-store");
        } finally {
          await app.close();
        }
      },
    );

    async function failedMigration() {
      const test = await fixture();
      const saved = await test.plan();
      const run = await test.plans.apply(
        test.owner,
        test.token,
        saved.id,
        test.approval(saved.artifactSha256),
      );
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      await test.plans.stage(ticket, "validating");
      await test.plans.stage(ticket, "applying");
      const state = {
        ...test.managementState({
          version: 4,
          terraform_version: "1.12.6",
          serial: 3,
          lineage: randomUUID(),
          outputs: {},
          resources: [],
        }),
        check_results: [
          {
            object_kind: "var",
            config_addr: "var.first",
            status: "pass",
            objects: [{ object_addr: "var.first", status: "pass" }],
          },
          {
            object_kind: "var",
            config_addr: "var.second",
            status: "pass",
            objects: [{ object_addr: "var.second", status: "pass" }],
          },
        ],
      };
      await test.plans.state(ticket, "lock", undefined, "migration-review");
      await test.plans.state(ticket, "write", state, "migration-review");
      await test.plans.state(ticket, "unlock", undefined, "migration-review");
      await test.plans.migration(ticket, { phase: "prepare" });
      test.remote.set(
        "terraform.tfstate",
        Buffer.from(
          JSON.stringify({
            ...state,
            lineage: randomUUID(),
            serial: 1,
            check_results: [...state.check_results].reverse(),
          }),
        ),
      );
      await test.plans.result(ticket, {
        status: "failed",
        errorCode: "state_failed",
      });
      const checkpoint = await test.plans.checkpoint(test.owner, run.id);
      return { ...test, saved, run, ticket, state, checkpoint };
    }

    it("completes only explicitly reviewed S3 migration recovery without replaying Apply or changing remote data", async () => {
      const test = await failedMigration();
      expect(test.checkpoint.canResume).toBe(false);
      expect(test.checkpoint.migration).toMatchObject({
        serial: 1,
        lineagePreserved: false,
      });
      const input = {
        confirmCompleteMigration: true,
        stateVersion: test.checkpoint.stateVersion,
        checkpointSha256: test.checkpoint.checkpointSha256,
        remoteIdentity: test.checkpoint.migration!.remoteIdentity,
      };
      await expect(
        test.plans.reconcile(await session(), test.run.id, input),
      ).rejects.toMatchObject({ code: "plan_not_found" });
      await expect(
        test.plans.reconcile(test.owner, test.run.id, {
          ...input,
          confirmCompleteMigration: false,
        }),
      ).rejects.toThrow();
      await expect(
        test.plans.reconcile(test.owner, test.run.id, {
          ...input,
          remoteIdentity: "changed",
        }),
      ).rejects.toMatchObject({ code: "checkpoint_changed" });
      const starts = test.runner.start.mock.calls.length;
      const secretReads = test.secrets.get.mock.calls.length;
      const remoteBefore = [...test.remote];
      const results = await Promise.all([
        test.plans.reconcile(test.owner, test.run.id, input),
        test.plans.reconcile(test.owner, test.run.id, input),
      ]);
      expect(results).toEqual([
        { id: test.run.id, reconciled: true },
        { id: test.run.id, reconciled: true },
      ]);
      expect(test.runner.start.mock.calls).toHaveLength(starts);
      expect(test.secrets.get.mock.calls).toHaveLength(secretReads);
      expect([...test.remote]).toEqual(remoteBefore);
      const key = stableStateKey(test.owner, test.manifest);
      const state = (
        await migration!.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1",
          [key],
        )
      ).rows[0];
      expect(state.backend_id).not.toBeNull();
      expect(state.ciphertext).toBeNull();
      expect(state.lock_run_id).toBeNull();
      expect(
        (
          await migration!.query(
            "SELECT status,error_code,applied_state_version FROM lzc.plan_runs WHERE id=$1",
            [test.run.id],
          )
        ).rows[0],
      ).toEqual({
        status: "succeeded",
        error_code: null,
        applied_state_version: String(state.version),
      });
      expect(
        (
          await migration!.query(
            "SELECT count(*)::integer AS count FROM lzc.platform_reconciliations WHERE run_id=$1",
            [test.run.id],
          )
        ).rows[0].count,
      ).toBe(1);
      await migration!.query(
        "UPDATE lzc.plan_runs SET applied_state_version=NULL WHERE id=$1",
        [test.run.id],
      );
      await expect(
        test.plans.reconcile(test.owner, test.run.id, {
          ...input,
          remoteIdentity: "changed",
        }),
      ).rejects.toMatchObject({ code: "checkpoint_changed" });
      expect(
        (
          await migration!.query(
            "SELECT applied_state_version FROM lzc.plan_runs WHERE id=$1",
            [test.run.id],
          )
        ).rows[0].applied_state_version,
      ).toBeNull();
      await test.plans.reconcile(test.owner, test.run.id, input);
      expect(
        (
          await migration!.query(
            "SELECT applied_state_version FROM lzc.plan_runs WHERE id=$1",
            [test.run.id],
          )
        ).rows[0].applied_state_version,
      ).toBe(String(state.version));
      expect(test.runner.start.mock.calls).toHaveLength(starts);
      expect(test.secrets.get.mock.calls).toHaveLength(secretReads);
      expect([...test.remote]).toEqual(remoteBefore);
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          test.saved.id,
          test.approval(test.saved.artifactSha256),
        ),
      ).rejects.toMatchObject({ code: "plan_not_approvable" });
    });

    it.each([
      "locked",
      "newer-state",
      "another-migration",
      "backend-changed",
      "remote-changed",
      "another-owner",
    ])(
      "refuses ambiguous historical migration completion: %s",
      async (reason) => {
        const test = await failedMigration();
        const input = {
          confirmCompleteMigration: true,
          stateVersion: test.checkpoint.stateVersion,
          checkpointSha256: test.checkpoint.checkpointSha256,
          remoteIdentity: test.checkpoint.migration!.remoteIdentity,
        };
        await test.plans.reconcile(test.owner, test.run.id, input);
        await migration!.query(
          "UPDATE lzc.plan_runs SET applied_state_version=NULL WHERE id=$1",
          [test.run.id],
        );
        const key = stableStateKey(test.owner, test.manifest);
        if (reason === "locked")
          await migration!.query(
            "UPDATE lzc.platform_states SET lock_run_id=$2,lock_id='held' WHERE state_key=$1",
            [key, test.run.id],
          );
        if (reason === "newer-state")
          await migration!.query(
            "UPDATE lzc.platform_states SET version=version+1 WHERE state_key=$1",
            [key],
          );
        if (reason === "another-migration")
          await migration!.query(
            "UPDATE lzc.platform_states SET migration_run_id=$2 WHERE state_key=$1",
            [key, test.saved.id],
          );
        if (reason === "backend-changed")
          await migration!.query(
            "UPDATE lzc.platform_states SET pending_backend_id=NULL WHERE state_key=$1",
            [key],
          );
        if (reason === "remote-changed")
          test.remote.set(
            "terraform.tfstate",
            Buffer.from(
              JSON.stringify({
                ...test.state,
                serial: 2,
                lineage: randomUUID(),
              }),
            ),
          );
        const remoteBefore = [...test.remote];
        const starts = test.runner.start.mock.calls.length;
        await expect(
          test.plans.reconcile(
            reason === "another-owner" ? await session() : test.owner,
            test.run.id,
            input,
          ),
        ).rejects.toBeDefined();
        expect(
          (
            await migration!.query(
              "SELECT applied_state_version FROM lzc.plan_runs WHERE id=$1",
              [test.run.id],
            )
          ).rows[0].applied_state_version,
        ).toBeNull();
        expect(test.runner.start.mock.calls).toHaveLength(starts);
        expect([...test.remote]).toEqual(remoteBefore);
      },
    );

    it.each([
      "locked",
      "changed-content",
      "remote-changed",
      "snapshot",
      "ambiguous",
      "separate-recovery",
    ])(
      "preserves migration recovery when the reviewed proof is invalid: %s",
      async (reason) => {
        const test = await failedMigration();
        const key = stableStateKey(test.owner, test.manifest);
        const input = {
          confirmCompleteMigration: true,
          stateVersion: test.checkpoint.stateVersion,
          checkpointSha256: test.checkpoint.checkpointSha256,
          remoteIdentity: test.checkpoint.migration!.remoteIdentity,
        };
        if (reason === "locked")
          await migration!.query(
            "UPDATE lzc.platform_states SET lock_run_id=$2,lock_id='held' WHERE state_key=$1",
            [key, test.run.id],
          );
        if (reason === "changed-content")
          test.remote.set(
            "terraform.tfstate",
            Buffer.from(
              JSON.stringify({
                ...test.state,
                serial: 1,
                lineage: randomUUID(),
                outputs: {},
              }),
            ),
          );
        if (reason === "remote-changed")
          test.remote.set(
            "terraform.tfstate",
            Buffer.from(
              JSON.stringify({
                ...test.state,
                serial: 1,
                lineage: randomUUID(),
              }),
            ),
          );
        if (reason === "snapshot") input.checkpointSha256 = "0".repeat(64);
        if (reason === "ambiguous")
          await migration!.query(
            "UPDATE lzc.plan_runs SET error_code='timed_out' WHERE id=$1",
            [test.run.id],
          );
        if (reason === "separate-recovery")
          await migration!.query(
            "INSERT INTO lzc.state_recoveries(run_id,tenant_id,state_key,sha256,ciphertext) SELECT $1,tenant_id,state_key,$2,ciphertext FROM lzc.platform_states WHERE state_key=$3",
            [test.run.id, input.checkpointSha256, key],
          );
        await expect(
          test.plans.reconcile(test.owner, test.run.id, input),
        ).rejects.toBeDefined();
        const state = (
          await migration!.query(
            "SELECT backend_id,ciphertext FROM lzc.platform_states WHERE state_key=$1",
            [key],
          )
        ).rows[0];
        expect(state.backend_id).toBeNull();
        expect(state.ciphertext).not.toBeNull();
        expect(
          (
            await migration!.query(
              "SELECT status FROM lzc.plan_runs WHERE id=$1",
              [test.run.id],
            )
          ).rows[0].status,
        ).toBe("recovery_required");
        expect(
          (
            await migration!.query(
              "SELECT count(*)::integer AS count FROM lzc.platform_reconciliations WHERE run_id=$1",
              [test.run.id],
            )
          ).rows[0].count,
        ).toBe(0);
      },
    );

    it.each([
      platformUpgradeAcceleratorCommit,
      "6398834bf20a4f24ea81c1f7dd0627025b4a81ce",
    ])(
      "allows a reviewed bootstrap correction from %s only for the exact reconciled checkpoint without changing state",
      async (source) => {
        const test = await failedCheckpoint(true);
        if (source !== platformUpgradeAcceleratorCommit) {
          // Import a synthetic historical preparation; production records stay immutable.
          await admin!.query(
            "BEGIN; SET LOCAL session_replication_role=replica",
          );
          try {
            await admin!.query(
              "UPDATE lzc.deployment_preparations SET manifest=jsonb_set(manifest,'{accelerator,commit}',to_jsonb($2::text)) WHERE id=(SELECT preparation_id FROM lzc.plan_runs WHERE id=$1)",
              [test.run.id, source],
            );
            await admin!.query("COMMIT");
          } catch (error) {
            await admin!.query("ROLLBACK");
            throw error;
          }
        }
        const preparations = new Preparations(
          pool,
          test.repositories,
          test.profiles,
          true,
          platformUpgradeAcceleratorCommit,
        );
        const request = {
          source: "database" as const,
          configurationId: test.configurationId,
          revision: 1,
          credentialId: test.credentialId,
          platformUpgrade: {
            confirm: true as const,
            acceleratorCommit: platformUpgradeAcceleratorCommit,
          },
        } as const;
        await expect(
          preparations.create(test.owner, null, request),
        ).rejects.toMatchObject({ code: "platform_upgrade_state_unavailable" });
        await test.plans.reconcile(test.owner, test.run.id, {
          confirmRetainState: true,
          stateVersion: test.checkpoint.stateVersion,
          checkpointSha256: test.checkpoint.checkpointSha256,
        });
        const key = stableStateKey(test.owner, test.manifest);
        const before = (
          await migration!.query(
            "SELECT version,ciphertext,backend_id,lock_run_id FROM lzc.platform_states WHERE state_key=$1",
            [key],
          )
        ).rows;
        const starts = test.runner.start.mock.calls.length;
        const prepared = await preparations.create(test.owner, null, request);
        expect(
          (await preparations.list(test.owner)).find(
            (item) => item.id === prepared.id,
          )?.manifest.accelerator.commit,
        ).toBe(platformUpgradeAcceleratorCommit);
        expect(
          (
            await migration!.query(
              "SELECT version,ciphertext,backend_id,lock_run_id FROM lzc.platform_states WHERE state_key=$1",
              [key],
            )
          ).rows,
        ).toEqual(before);
        expect(test.runner.start).toHaveBeenCalledTimes(starts);
        const fresh = await test.plans.start(
          test.owner,
          test.token,
          prepared.id,
        );
        expect(
          (
            await migration!.query(
              "SELECT state_key,state_version FROM lzc.plan_runs WHERE id=$1",
              [fresh.id],
            )
          ).rows[0],
        ).toMatchObject({
          state_key: key,
          state_version: test.checkpoint.stateVersion,
        });
        await test.plans.cancel(test.owner, fresh.id);
        await migration!.query(
          "UPDATE lzc.platform_states SET version=version+1 WHERE state_key=$1",
          [key],
        );
        await expect(
          preparations.create(test.owner, null, request),
        ).rejects.toMatchObject({ code: "platform_upgrade_state_unavailable" });
      },
    );

    it("reconciles only explicitly reviewed checkpoints once and preserves state for a corrected fresh plan", async () => {
      const test = await failedCheckpoint();
      expect(test.checkpoint.canResume).toBe(true);
      expect(
        (await test.plans.list(test.owner)).find(
          (row) => row.id === test.run.id,
        )?.retryCheckpointRequired,
      ).toBe(true);
      const input = {
        confirmRetainState: true,
        stateVersion: test.checkpoint.stateVersion,
        checkpointSha256: test.checkpoint.checkpointSha256,
      };
      await expect(
        test.plans.checkpoint(await session(), test.run.id),
      ).rejects.toBeDefined();
      await expect(
        test.plans.reconcile(test.owner, test.run.id, {
          ...input,
          confirmRetainState: false,
        }),
      ).rejects.toBeDefined();
      await expect(
        test.plans.reconcile(test.owner, test.run.id, {
          ...input,
          checkpointSha256: "0".repeat(64),
        }),
      ).rejects.toMatchObject({ code: "checkpoint_changed" });
      const key = stableStateKey(test.owner, test.manifest);
      const before = (
        await migration!.query(
          "SELECT version,ciphertext,lock_run_id FROM lzc.platform_states WHERE state_key=$1",
          [key],
        )
      ).rows[0];
      const starts = test.runner.start.mock.calls.length;
      const secrets = test.secrets.get.mock.calls.length;
      expect(
        await Promise.all([
          test.plans.reconcile(test.owner, test.run.id, input),
          test.plans.reconcile(test.owner, test.run.id, input),
        ]),
      ).toEqual([
        { id: test.run.id, reconciled: true },
        { id: test.run.id, reconciled: true },
      ]);
      expect(test.runner.start).toHaveBeenCalledTimes(starts);
      expect(test.secrets.get).toHaveBeenCalledTimes(secrets);
      expect(
        (await test.plans.list(test.owner)).find(
          (row) => row.id === test.run.id,
        )?.retryCheckpointRequired,
      ).toBe(false);
      expect(
        (
          await migration!.query(
            "SELECT version,ciphertext,lock_run_id FROM lzc.platform_states WHERE state_key=$1",
            [key],
          )
        ).rows[0],
      ).toEqual(before);
      expect(
        (
          await migration!.query(
            "SELECT count(*)::int AS count FROM lzc.platform_reconciliations WHERE run_id=$1",
            [test.run.id],
          )
        ).rows[0].count,
      ).toBe(1);
      await expect(
        migration!.query(
          "DELETE FROM lzc.platform_reconciliations WHERE run_id=$1",
          [test.run.id],
        ),
      ).rejects.toMatchObject({ code: "23514" });
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          test.saved.id,
          test.approval(test.saved.artifactSha256),
        ),
      ).rejects.toBeDefined();
      const original = readSavedDraft(test.manifest.configuration);
      const corrected = {
        ...original,
        draft: { ...original.draft, name: "Corrected configuration" },
      };
      const preparationId = randomUUID();
      const manifest = preparationManifest(
        {
          source: "database",
          configurationId: test.configurationId,
          revision: 2,
          credentialId: test.credentialId,
        },
        {
          document: corrected,
          head: "2",
          tfvars: serializeTfvars(recordValues(corrected)),
        },
        {
          check: test.manifest.check,
          version: test.manifest.credential.secretVersion,
          keyId: test.manifest.credential.keyId,
        },
      );
      await migration!.query(
        "UPDATE lzc.configurations SET revision=2,document=$2 WHERE id=$1",
        [test.configurationId, JSON.stringify(corrected.draft)],
      );
      await migration!.query(
        "INSERT INTO lzc.deployment_preparations(id,tenant_id,owner_user_id,credential_id,name,manifest) VALUES($1,$2,$3,$4,'Corrected preparation',$5)",
        [
          preparationId,
          test.owner.tenantId,
          test.owner.userId,
          test.credentialId,
          JSON.stringify(manifest),
        ],
      );
      const fresh = await test.plans.start(
        test.owner,
        test.token,
        preparationId,
      );
      expect(fresh.id).not.toBe(test.saved.id);
      expect(
        (
          await migration!.query(
            "SELECT state_version FROM lzc.plan_runs WHERE id=$1",
            [fresh.id],
          )
        ).rows[0].state_version,
      ).toBe("1");
    });

    it("refuses reconciliation of locked, ambiguous, changed or separately recovered checkpoints", async () => {
      for (const reason of ["lock", "uncertain", "changed", "recovery"]) {
        const test = await failedCheckpoint();
        const key = stableStateKey(test.owner, test.manifest);
        if (reason === "lock")
          await migration!.query(
            "UPDATE lzc.platform_states SET lock_run_id=$2,lock_id='held' WHERE state_key=$1",
            [key, test.run.id],
          );
        if (reason === "uncertain")
          await migration!.query(
            "UPDATE lzc.plan_runs SET error_code='timed_out' WHERE id=$1",
            [test.run.id],
          );
        if (reason === "changed")
          await migration!.query(
            "UPDATE lzc.platform_states SET version=version+1 WHERE state_key=$1",
            [key],
          );
        if (reason === "recovery")
          await migration!.query(
            "INSERT INTO lzc.state_recoveries(run_id,tenant_id,state_key,sha256,ciphertext) SELECT $1,tenant_id,state_key,$2,ciphertext FROM lzc.platform_states WHERE state_key=$3",
            [test.run.id, test.checkpoint.checkpointSha256, key],
          );
        await expect(
          test.plans.reconcile(test.owner, test.run.id, {
            confirmRetainState: true,
            stateVersion: test.checkpoint.stateVersion,
            checkpointSha256: test.checkpoint.checkpointSha256,
          }),
        ).rejects.toBeDefined();
        expect(
          (
            await migration!.query(
              "SELECT status FROM lzc.plan_runs WHERE id=$1",
              [test.run.id],
            )
          ).rows[0].status,
        ).toBe("recovery_required");
      }
    });

    it("enforces plan-readonly, own persistent locks, version checks and preserves encrypted state after failed apply", async () => {
      const test = await fixture();
      const saved = await test.plan();
      const run = await test.plans.apply(
        test.owner,
        test.token,
        saved.id,
        test.approval(saved.artifactSha256),
      );
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      const input = await test.plans.input(ticket);
      expect(input).toMatchObject({
        mode: "platform-apply",
        plan: {
          data: Buffer.from("saved-private-plan").toString("base64"),
          sha256: saved.artifactSha256,
        },
      });
      await test.plans.stage(ticket, "validating");
      await expect(test.plans.stage(ticket, "planning")).rejects.toMatchObject({
        code: "invalid_runner_transition",
      });
      await test.plans.stage(ticket, "applying");
      const state = {
        version: 4,
        serial: 1,
        lineage: randomUUID(),
        outputs: { secret: { value: "private-state-secret" } },
        resources: [
          {
            mode: "managed",
            type: "time_rotating",
            name: "private-resource-name",
            instances: [{ attributes: { secret: "private-attribute-secret" } }],
          },
        ],
      };
      await expect(
        test.plans.state(ticket, "write", state, "lock"),
      ).rejects.toMatchObject({ code: "state_write_forbidden" });
      await test.plans.state(ticket, "lock", undefined, "lock");
      await expect(
        test.plans.state(ticket, "unlock", undefined, "other"),
      ).rejects.toMatchObject({ code: "state_locked" });
      await test.plans.state(ticket, "write", state, "lock");
      expect(await test.plans.state(ticket, "read")).toEqual(state);
      const persisted = (
        await migration!.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1",
          [stableStateKey(test.owner, test.manifest)],
        )
      ).rows[0];
      expect(
        persisted.ciphertext.includes(Buffer.from("private-state-secret")),
      ).toBe(false);
      await test.plans.result(ticket, {
        status: "failed",
        errorCode: "state_failed",
      });
      expect(
        (await test.plans.list(test.owner)).find((item) => item.id === run.id)
          .status,
      ).toBe("recovery_required");
      const checkpoint = await test.plans.checkpoint(test.owner, run.id);
      expect(checkpoint).toMatchObject({
        stateVersion: "1",
        serial: 1,
        lockHeld: true,
        pendingMigration: false,
        recoveryAvailable: false,
        canResume: false,
        resources: [
          {
            mode: "managed",
            type: "time_rotating",
            instances: 1,
            deposedInstances: 0,
          },
        ],
      });
      expect(JSON.stringify(checkpoint)).not.toMatch(
        /private-state-secret|private-resource-name|private-attribute-secret|lineage|attributes|outputs/,
      );
      expect(
        (
          await migration!.query(
            "SELECT lock_run_id,ciphertext FROM lzc.platform_states WHERE state_key=$1",
            [persisted.state_key],
          )
        ).rows[0],
      ).toEqual({ lock_run_id: run.id, ciphertext: persisted.ciphertext });
      await expect(
        test.plans.outputs(test.owner, run.id),
      ).rejects.toMatchObject({ code: "apply_not_succeeded" });
      await expect(
        test.plans.start(test.owner, test.token, test.preparationId),
      ).rejects.toMatchObject({ code: "plan_already_running" });
      await migration!.query(
        "UPDATE lzc.plan_runs SET finished_at=now()-interval '1 minute',expires_at=now()-interval '1 minute' WHERE id=$1",
        [run.id],
      );
      await test.plans.maintain();
      expect(test.runner.remove).not.toHaveBeenCalledWith(
        run.id,
        expect.anything(),
      );
    });

    it("rejects plan writes and conflicting lock owners or stale server versions", async () => {
      const test = await fixture();
      const first = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      const ticket = test.tickets.get(first.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      await test.plans.state(ticket, "lock", undefined, "plan-lock");
      await expect(
        test.plans.state(
          ticket,
          "write",
          { version: 4, serial: 0, lineage: randomUUID() },
          "plan-lock",
        ),
      ).rejects.toMatchObject({ code: "state_write_forbidden" });
      const run = (
        await migration!.query("SELECT * FROM lzc.plan_runs WHERE id=$1", [
          first.id,
        ])
      ).rows[0];
      await expect(
        withTenant(pool, test.owner, (client) =>
          test.execution.state(
            client,
            test.owner,
            { ...run, id: randomUUID() },
            "lock",
            undefined,
            "other",
          ),
        ),
      ).rejects.toMatchObject({ code: "state_locked" });
      await test.plans.state(ticket, "unlock", undefined, "plan-lock");
      await migration!.query(
        "UPDATE lzc.platform_states SET version=1,ciphertext=$2 WHERE state_key=$1",
        [
          run.state_key,
          test.execution.crypto.encrypt(
            Buffer.from("{}"),
            test.owner.tenantId,
            test.owner.userId,
            `state:${run.state_key}`,
          ),
        ],
      );
      await expect(
        test.plans.state(ticket, "lock", undefined, "stale"),
      ).rejects.toMatchObject({ code: "state_changed" });
    });

    it("uses current database roles, owner and tenant isolation, including organisation PlatformEngineer", async () => {
      const test = await fixture();
      const saved = await test.plan();
      const other = await session();
      for (const stranger of [
        other,
        { ...other, tenantId: test.owner.tenantId },
        { ...test.owner, tenantId: other.tenantId },
      ]) {
        await expect(
          test.plans.apply(
            stranger,
            test.token,
            saved.id,
            test.approval(saved.artifactSha256),
          ),
        ).rejects.toMatchObject({ code: "plan_not_found" });
        expect(await test.plans.list(stranger)).toEqual([]);
      }
      await migration!.query(
        "UPDATE lzc.memberships SET role='viewer',product_roles=ARRAY['application-owner'],manage_members=false WHERE tenant_id=$1 AND user_id=$2",
        [test.owner.tenantId, test.owner.userId],
      );
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          saved.id,
          test.approval(saved.artifactSha256),
        ),
      ).rejects.toMatchObject({ code: "plan_not_found" });
      await migration!.query(
        "UPDATE lzc.memberships SET role='deployer',product_roles=ARRAY['platform-engineer'] WHERE tenant_id=$1 AND user_id=$2",
        [test.owner.tenantId, test.owner.userId],
      );
      expect((await test.plans.list(test.owner))[0].applyAllowed).toBe(true);
      await migration!.query(
        "UPDATE lzc.tenants SET kind='organisation',owner_user_id=NULL,organization_id=$2 WHERE id=$1",
        [test.owner.tenantId, test.organizationId],
      );
      await migration!.query(
        "UPDATE lzc.memberships SET role='admin',product_roles=ARRAY['application-owner'] WHERE tenant_id=$1 AND user_id=$2",
        [test.owner.tenantId, test.owner.userId],
      );
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          saved.id,
          test.approval(saved.artifactSha256),
        ),
      ).rejects.toMatchObject({ code: "plan_not_found" });
      await migration!.query(
        "UPDATE lzc.memberships SET role='viewer',product_roles=ARRAY['platform-engineer'] WHERE tenant_id=$1 AND user_id=$2",
        [test.owner.tenantId, test.owner.userId],
      );
      expect((await test.plans.list(test.owner))[0].applyAllowed).toBe(true);
      await test.plans.apply(
        test.owner,
        test.token,
        saved.id,
        test.approval(saved.artifactSha256),
      );
      expect(test.runner.start).toHaveBeenCalledTimes(2);
    });

    it("returns only the committed credential profile identity for inline Plan selection", async () => {
      const test = await fixture(true);
      const profiles = new PostgresCredentialProfiles(pool, test.secrets);
      const { key } = await test.secrets.get();
      const id = await profiles.create(test.owner, "Inline Plan account", key);
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
      expect(await profiles.list(test.owner)).toContainEqual(
        expect.objectContaining({
          id,
          name: "Inline Plan account",
          state: "stored",
        }),
      );
      expect(test.secrets.put).toHaveBeenCalledWith(
        test.owner,
        id,
        key,
        undefined,
        expect.objectContaining({ query: expect.any(Function) }),
      );
    });

    it("authenticates HTTP backend tickets, applies strict CSRF approval and exports only a validated platform contract", async () => {
      const test = await fixture(true);
      const saved = await test.plan();
      const profileStore = new PostgresCredentialProfiles(pool, test.secrets);
      const applications = new Applications(
        pool,
        {
          list: (current) => profileStore.list(current),
          verifyForPreparation: test.profiles.verifyForPreparation,
        },
        undefined,
        undefined,
        undefined,
        undefined,
        test.plans,
      );
      const auth = {
        origin: "https://configurator.example",
        clientId: "test",
        store: {
          resolveSession: vi.fn(async () => test.owner),
          beginLogin: vi.fn(),
          consumeLogin: vi.fn(),
          createSession: vi.fn(),
          deleteSession: vi.fn(),
        },
        github: { authorize: vi.fn() },
        tokens: { get: test.token, put: vi.fn(), remove: vi.fn() },
      };
      const app = buildApp({ auth, plans: test.plans, applications });
      const headers = {
        cookie: `__Host-lzc-session=${"b".repeat(43)}`,
        origin: auth.origin,
        "x-lzc-csrf": test.owner.csrfToken,
      };
      const path = `/api/v1/plans/${saved.id}/apply`;
      try {
        expect(
          (
            await app.inject({
              method: "POST",
              url: path,
              payload: test.approval(saved.artifactSha256),
            })
          ).statusCode,
        ).toBe(401);
        expect(
          (
            await app.inject({
              method: "POST",
              url: path,
              headers: { ...headers, "x-lzc-csrf": "wrong" },
              payload: test.approval(saved.artifactSha256),
            })
          ).statusCode,
        ).toBe(403);
        for (const payload of [
          { ...test.approval(saved.artifactSha256), confirmApply: false },
          {
            ...test.approval(saved.artifactSha256),
            organizationId: "not-a-uuid",
          },
          { ...test.approval(saved.artifactSha256), stateKey: "untrusted" },
        ])
          expect(
            (await app.inject({ method: "POST", url: path, headers, payload }))
              .statusCode,
          ).toBe(400);
        expect(test.runner.start).toHaveBeenCalledTimes(1);
        const response = await app.inject({
          method: "POST",
          url: path,
          headers,
          payload: test.approval(saved.artifactSha256),
        });
        expect(response.statusCode).toBe(202);
        const run = response.json();
        const ticket = test.tickets.get(run.id)!;
        const backend = {
          authorization: `Basic ${Buffer.from(`runner:${ticket}`).toString("base64")}`,
        };
        expect(
          (await app.inject({ url: "/api/runner/state", headers: backend }))
            .statusCode,
        ).toBe(409);
        await waitForRunnerBinding(ticket);
        await test.plans.input(ticket);
        await test.plans.stage(ticket, "validating");
        await test.plans.stage(ticket, "applying");
        expect(
          (
            await app.inject({
              url: "/api/runner/state",
              headers: { authorization: `Bearer ${ticket}` },
            })
          ).statusCode,
        ).toBe(401);
        expect(
          (await app.inject({ url: "/api/runner/state", headers: backend }))
            .statusCode,
        ).toBe(404);
        expect(
          (
            await app.inject({
              method: "POST",
              url: "/api/runner/state/lock",
              headers: backend,
              payload: {
                ID: "http-lock",
                Operation: "OperationTypeApply",
                Who: "private",
              },
            })
          ).statusCode,
        ).toBe(200);
        const contract = {
          schema_version: 1,
          tenant_id: test.owner.tenantId,
          revision: randomUUID(),
          organization_id: test.organizationId,
          targets: {
            public: {
              folder_id: "f-01J9D4KS8HZZ2NKBAQ6CNWE8NQ",
              region: "eu01",
              corporate: false,
              network_area_id: null,
              firewall_next_hop_ip: null,
              ipv4_nameservers: null,
            },
          },
        };
        const state = test.managementState({
          version: 4,
          serial: 1,
          lineage: randomUUID(),
          outputs: {
            platform_contract: { value: contract },
            private: { value: "do-not-publish" },
          },
          resources: [{ private: "do-not-publish" }],
        });
        expect(
          (
            await app.inject({
              method: "POST",
              url: "/api/runner/state?ID=http-lock",
              headers: backend,
              payload: state,
            })
          ).statusCode,
        ).toBe(200);
        expect(
          (
            await app.inject({
              method: "POST",
              url: "/api/runner/state/unlock",
              headers: backend,
              payload: { ID: "http-lock" },
            })
          ).statusCode,
        ).toBe(200);
        await expect(
          test.plans.result(ticket, { status: "succeeded" }),
        ).rejects.toMatchObject({ code: "state_failed" });
        await test.plans.migration(ticket, { phase: "prepare" });
        test.remote.set(
          "terraform.tfstate",
          Buffer.from(JSON.stringify(state)),
        );
        await test.plans.migration(ticket, { phase: "complete" });
        await test.plans.result(ticket, { status: "succeeded" });
        const output = await app.inject({
          url: `/api/v1/plans/${run.id}/outputs`,
          headers,
        });
        expect(output.statusCode).toBe(200);
        expect(output.json()).toEqual({
          applicationPlatformContract: contract,
        });
        expect(
          await test.plans.outputs(test.owner, run.id, true),
        ).toMatchObject({
          applicationPlatformContract: contract,
          source: {
            applyRunId: run.id,
            stateKey: stableStateKey(test.owner, test.manifest),
            stateVersion: expect.stringMatching(/^[1-9][0-9]*$/),
            contractRevision: contract.revision,
            documentSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
          },
        });
        expect(output.body).not.toContain("do-not-publish");
        const candidates = await applications.listAppliedPlatforms(test.owner);
        expect(candidates.map((candidate) => candidate.id)).toEqual([run.id]);
        expect(candidates[0]).toMatchObject({
          configurationName:
            (test.manifest.configuration.schemaVersion === 3
              ? test.manifest.configuration.name
              : test.manifest.configuration.draft.name) || "Plattform",
          configurationRevision: "1",
        });
        const preview = await applications.previewAppliedPlatform(
          test.owner,
          run.id,
        );
        expect(preview.document).toEqual(contract);
        expect(JSON.stringify(preview)).not.toContain("do-not-publish");
        test.profiles.verifyForPreparation.mockClear();
        const sourceHeaders = {
          ...headers,
          "x-lzc-tenant": test.owner.tenantId,
        };
        const sourceUrl = "/api/v1/applications/applied-platforms";
        expect((await app.inject({ url: sourceUrl })).statusCode).toBe(401);
        expect((await app.inject({ url: sourceUrl, headers })).statusCode).toBe(
          403,
        );
        expect(
          (await app.inject({ url: sourceUrl, headers: sourceHeaders })).json(),
        ).toEqual({ platforms: candidates });
        expect(
          (
            await app.inject({
              url: `${sourceUrl}/${run.id}/preview`,
              headers: sourceHeaders,
            })
          ).json(),
        ).toEqual(preview);
        const httpApproval = { source: preview.source, confirmApproval: true };
        for (const changedHeaders of [
          { ...sourceHeaders, "x-lzc-csrf": "wrong" },
          { ...sourceHeaders, "x-lzc-tenant": randomUUID() },
        ]) {
          expect(
            (
              await app.inject({
                method: "POST",
                url: `${sourceUrl}/approve`,
                headers: changedHeaders,
                payload: httpApproval,
              })
            ).statusCode,
          ).toBe(403);
        }
        expect(
          (
            await app.inject({
              method: "POST",
              url: `${sourceUrl}/approve`,
              headers: sourceHeaders,
              payload: { ...httpApproval, targets: contract.targets },
            })
          ).statusCode,
        ).toBe(400);
        expect(
          (
            await app.inject({
              method: "POST",
              url: `${sourceUrl}/approve`,
              headers: sourceHeaders,
              payload: {
                ...httpApproval,
                source: { ...preview.source, documentSha256: "0".repeat(64) },
              },
            })
          ).statusCode,
        ).toBe(409);
        expect(test.profiles.verifyForPreparation).not.toHaveBeenCalled();
        await migration!.query(
          "UPDATE lzc.stackit_organization_access SET valid_until=now()-interval '1 second' WHERE tenant_id=$1",
          [test.owner.tenantId],
        );
        expect(await applications.listAppliedPlatforms(test.owner)).toEqual([]);
        await expect(
          applications.approveAppliedPlatform(test.owner, {
            source: preview.source,
            confirmApproval: true,
          }),
        ).rejects.toMatchObject({
          code: "application_platform_source_unavailable",
        });
        expect(test.profiles.verifyForPreparation).not.toHaveBeenCalled();
        await migration!.query(
          "UPDATE lzc.stackit_organization_access SET valid_until=now()+interval '1 hour' WHERE tenant_id=$1",
          [test.owner.tenantId],
        );
        const verifyProfile =
          test.profiles.verifyForPreparation.getMockImplementation();
        if (!verifyProfile)
          throw new Error("Missing profile verification fixture");
        test.profiles.verifyForPreparation.mockImplementationOnce(
          async (...arguments_) => {
            const verified = await verifyProfile(...arguments_);
            await migration!.query(
              "UPDATE lzc.stackit_organization_access SET valid_until=now()-interval '1 second' WHERE tenant_id=$1",
              [test.owner.tenantId],
            );
            return verified;
          },
        );
        await expect(
          applications.approveAppliedPlatform(test.owner, httpApproval),
        ).rejects.toMatchObject({
          code: "application_platform_source_unavailable",
        });
        expect(
          (
            await migration!.query(
              "SELECT 1 FROM lzc.application_platform_sources WHERE apply_run_id=$1",
              [run.id],
            )
          ).rowCount,
        ).toBe(0);
        await migration!.query(
          "UPDATE lzc.stackit_organization_access SET valid_until=now()+interval '1 hour' WHERE tenant_id=$1",
          [test.owner.tenantId],
        );
        test.profiles.verifyForPreparation.mockClear();
        await expect(
          applications.approveAppliedPlatform(test.owner, {
            source: { ...preview.source, documentSha256: "0".repeat(64) },
            confirmApproval: true,
          }),
        ).rejects.toMatchObject({
          code: "application_platform_source_changed",
        });
        await expect(
          applications.approveAppliedPlatform(test.owner, {
            source: preview.source,
            targets: contract.targets,
            confirmApproval: true,
          }),
        ).rejects.toThrow();
        expect(test.profiles.verifyForPreparation).not.toHaveBeenCalled();
        const foreign = await session();
        await expect(
          applications.previewAppliedPlatform(foreign, run.id),
        ).rejects.toMatchObject({ status: 404 });
        const approvalInput = { source: preview.source, confirmApproval: true };
        const starts = test.runner.start.mock.calls.length;
        const approved = await Promise.all([
          applications.approveAppliedPlatform(test.owner, approvalInput),
          applications.approveAppliedPlatform(test.owner, approvalInput),
        ]);
        expect(approved[0]).toEqual(approved[1]);
        expect(approved[0]).toMatchObject({
          document: { targets: contract.targets },
          source: preview.source,
        });
        expect(approved[0]?.document.revision).not.toBe(contract.revision);
        const retried = await app.inject({
          method: "POST",
          url: `${sourceUrl}/approve`,
          headers: sourceHeaders,
          payload: httpApproval,
        });
        expect(retried.statusCode).toBe(200);
        expect(retried.json()).toEqual(approved[0]);
        {
          const listed = (
            await applications.listPlatformContracts(test.owner)
          )[0];
          if (!listed) throw new Error("Missing approved platform contract");
          const { presentation, ...unchangedContract } = listed;
          expect(unchangedContract).toEqual(approved[0]);
          expect(presentation).toMatchObject({
            configurationName:
              (test.manifest.configuration.schemaVersion === 3
                ? test.manifest.configuration.name
                : test.manifest.configuration.draft.name) || "Plattform",
            configurationRevision: "1",
            appliedAt: expect.stringMatching(/Z$/),
          });
        }
        expect(
          (
            await migration!.query(
              "SELECT revision FROM lzc.application_platform_sources WHERE apply_run_id=$1",
              [run.id],
            )
          ).rows,
        ).toHaveLength(1);
        expect(test.runner.start).toHaveBeenCalledTimes(starts);
        await expect(
          migration!.query(
            "UPDATE lzc.application_platform_sources SET state_version=state_version WHERE apply_run_id=$1",
            [run.id],
          ),
        ).rejects.toMatchObject({ code: "55000" });
        const stateKey = stableStateKey(test.owner, test.manifest);
        for (const unsafe of [
          { ...contract, secret: "do-not-publish" },
          { ...contract, tenant_id: randomUUID() },
          {
            ...contract,
            targets: {
              public: {
                ...contract.targets.public,
                ipv4_nameservers: ["do-not-publish"],
              },
            },
          },
          undefined,
        ]) {
          const malformed = {
            ...state,
            outputs: { application_platform_contract: { value: unsafe } },
          };
          const bytes = Buffer.from(JSON.stringify(malformed));
          test.remote.set("terraform.tfstate", bytes);
          await migration!.query(
            "UPDATE lzc.platform_states SET remote_identity=$2 WHERE state_key=$1",
            [stateKey, sha256(bytes)],
          );
          const rejected = await app.inject({
            url: `/api/v1/plans/${run.id}/outputs`,
            headers,
          });
          expect(rejected.statusCode).toBe(409);
          expect(rejected.body).not.toContain("do-not-publish");
        }
        await migration!.query(
          "UPDATE lzc.platform_states SET version=version+1 WHERE state_key=$1",
          [stateKey],
        );
        await expect(
          test.plans.outputs(test.owner, run.id),
        ).rejects.toMatchObject({ code: "platform_contract_unavailable" });
        await expect(
          applications.approveAppliedPlatform(test.owner, approvalInput),
        ).rejects.toMatchObject({
          code: "application_platform_source_unavailable",
        });
        {
          const listed = (
            await applications.listPlatformContracts(test.owner)
          )[0];
          if (!listed) throw new Error("Missing approved platform contract");
          const { presentation, ...unchangedContract } = listed;
          expect(unchangedContract).toEqual(approved[0]);
          expect(presentation).toMatchObject({
            configurationName:
              (test.manifest.configuration.schemaVersion === 3
                ? test.manifest.configuration.name
                : test.manifest.configuration.draft.name) || "Plattform",
            configurationRevision: "1",
            appliedAt: expect.stringMatching(/Z$/),
          });
        }
        expect(
          (await app.inject({ url: "/api/runner/state", headers: backend }))
            .statusCode,
        ).toBe(401);
        expect(test.token).not.toHaveBeenCalled();
      } finally {
        await app.close();
      }
    });

    it("registers encrypted customer backends, reuses imported state and invalidates approvals after CLI state changes", async () => {
      const test = await fixture();
      const descriptor = {
        bucket: `customer-${test.configurationId}-tfstate`,
        endpoint: "https://object.storage.eu01.onstackit.cloud",
        region: "eu01",
        key: "terraform.tfstate",
        useLockfile: true,
      } as const;
      const credentials = {
        accessKeyId: "private-access",
        secretAccessKey: "private-secret",
      };
      const registered = await test.backends.register(test.owner, {
        descriptor,
        credentials,
      });
      const bytes = Buffer.from(
        JSON.stringify({
          version: 4,
          serial: 99,
          lineage: randomUUID(),
          outputs: {},
          resources: [],
        }),
      );
      test.remote.set("terraform.tfstate", bytes);
      const manifest = {
        ...test.manifest,
        backend: {
          ...registered,
          stateIdentity: stableStateKey(test.owner, test.manifest),
        },
      };
      await migration!.query(
        "UPDATE lzc.deployment_preparations SET manifest=$2 WHERE id=$1",
        [test.preparationId, JSON.stringify(manifest)],
      );
      const saved = await test.plan();
      const stored = (
        await migration!.query("SELECT * FROM lzc.state_backends WHERE id=$1", [
          registered.id,
        ])
      ).rows[0];
      expect(
        stored.credentials_ciphertext.includes(
          Buffer.from(credentials.secretAccessKey),
        ),
      ).toBe(false);
      expect(await test.backends.list(test.owner)).toEqual({
        backends: [registered],
      });
      const cli = await test.backends.configuration(test.owner, registered.id);
      expect(cli.descriptor).toEqual(descriptor);
      expect(cli.configuration).not.toContain("private-");
      const state = (
        await migration!.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1",
          [manifest.backend.stateIdentity],
        )
      ).rows[0];
      expect(state.ciphertext).toBeNull();
      expect(state.remote_identity).toBe(sha256(bytes));
      expect(
        JSON.parse(test.remote.get("terraform.tfstate")!.toString()).serial,
      ).toBe(99);
      test.remote.set(
        "terraform.tfstate",
        Buffer.from(
          JSON.stringify({ ...JSON.parse(bytes.toString()), serial: 100 }),
        ),
      );
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          saved.id,
          test.approval(saved.artifactSha256),
        ),
      ).rejects.toMatchObject({ code: "state_changed" });
      expect((await test.plans.list(test.owner))[0].applyAllowed).toBe(false);
      expect(test.runner.start).toHaveBeenCalledTimes(1);
      const preparations = new Preparations(
        pool,
        test.repositories,
        test.profiles,
      );
      const next = await preparations.create(test.owner, null, {
        source: "database",
        configurationId: test.configurationId,
        revision: 1,
        credentialId: test.credentialId,
      });
      const nextManifest = (await preparations.list(test.owner)).find(
        (item) => item.id === next.id,
      )!.manifest;
      expect(nextManifest.backend).toEqual(manifest.backend);
      expect(JSON.stringify(nextManifest)).not.toContain(
        credentials.secretAccessKey,
      );
      await expect(
        preparations.create(test.owner, null, {
          source: "database",
          configurationId: test.configurationId,
          revision: 1,
          credentialId: test.credentialId,
          backendId: randomUUID(),
        }),
      ).rejects.toMatchObject({ code: "backend_binding_changed" });
    });

    it("binds a new GitHub configuration ID to the existing physical backend without resetting state", async () => {
      const test = await fixture();
      const descriptor = {
        bucket: `customer-${test.configurationId}-tfstate`,
        endpoint: "https://object.storage.eu01.onstackit.cloud",
        region: "eu01",
        key: "terraform.tfstate",
        useLockfile: true,
      } as const;
      const registered = await test.backends.register(test.owner, {
        descriptor,
        credentials: {
          accessKeyId: "alias-access",
          secretAccessKey: "alias-secret",
        },
      });
      const source = {
        version: 4,
        serial: 41,
        lineage: randomUUID(),
        outputs: {},
        resources: [],
      };
      const bytes = Buffer.from(JSON.stringify(source));
      test.remote.set("terraform.tfstate", bytes);
      const preparations = new Preparations(
        pool,
        test.repositories,
        test.profiles,
      );
      const initial = await preparations.create(test.owner, null, {
        source: "database",
        configurationId: test.configurationId,
        revision: 1,
        credentialId: test.credentialId,
        backendId: registered.id,
      });
      const initialManifest = (await preparations.list(test.owner)).find(
        (item) => item.id === initial.id,
      )!.manifest;
      const first = await withTenant(pool, test.owner, (client) =>
        test.execution.capture(client, test.owner, initialManifest),
      );
      const githubId = randomUUID();
      const document = { ...test.manifest.configuration, id: githubId };
      const snapshot = {
        document,
        head: "b".repeat(40),
        tfvars: serializeTfvars(recordValues(document)),
      };
      const repositories = { prepareSnapshot: vi.fn(async () => snapshot) };
      const exported = new Preparations(pool, repositories, test.profiles);
      const input = {
        target: { id: 77, owner: "customer", name: "fork" },
        configurationId: githubId,
        head: snapshot.head,
        credentialId: test.credentialId,
      };
      const attached = await exported.create(test.owner, "test-token", {
        ...input,
        backendId: registered.id,
      });
      const attachedManifest = (await exported.list(test.owner)).find(
        (item) => item.id === attached.id,
      )!.manifest;
      expect(attachedManifest.backend).toEqual({
        ...registered,
        stateIdentity: first.key,
      });
      expect(first.key).not.toBe(stableStateKey(test.owner, attachedManifest));
      expect(
        await withTenant(pool, test.owner, (client) =>
          test.execution.capture(client, test.owner, attachedManifest),
        ),
      ).toEqual(first);
      const automatic = await exported.create(test.owner, "test-token", input);
      const automaticManifest = (await exported.list(test.owner)).find(
        (item) => item.id === automatic.id,
      )!.manifest;
      expect(automaticManifest.backend).toEqual(attachedManifest.backend);
      expect(
        await withTenant(pool, test.owner, (client) =>
          test.execution.capture(client, test.owner, automaticManifest),
        ),
      ).toEqual(first);
      const lookup = await test.backends.configurationForSource(
        test.owner,
        githubId,
      );
      const plans = new Plans(
        pool,
        test.profiles,
        test.secrets,
        repositories,
        test.runner,
        "https://configurator.example",
        test.execution,
        async () => "test-token",
      );
      const run = await plans.start(test.owner, "test-token", automatic.id);
      const binding = (
        await migration!.query(
          "SELECT state_key,state_version FROM lzc.plan_runs WHERE id=$1",
          [run.id],
        )
      ).rows[0];
      expect(binding).toEqual({
        state_key: first.key,
        state_version: first.version,
      });
      const runnerInput = await plans.input(test.tickets.get(run.id)!);
      expect(runnerInput.backend).toMatchObject({ kind: "s3", descriptor });
      await plans.stage(test.tickets.get(run.id)!, "validating");
      await plans.stage(test.tickets.get(run.id)!, "planning");
      await plans.result(test.tickets.get(run.id)!, {
        status: "failed",
        errorCode: "plan_failed",
      });
      expect(lookup).toEqual({
        ...registered,
        configuration: (
          await test.backends.configuration(test.owner, registered.id)
        ).configuration,
      });
      expect(
        await test.backends.configurationForSource(
          test.owner,
          test.configurationId,
        ),
      ).toEqual(lookup);
      expect(JSON.stringify(lookup)).not.toContain("alias-secret");
      const persisted = (
        await migration!.query(
          "SELECT * FROM lzc.platform_states WHERE tenant_id=$1",
          [test.owner.tenantId],
        )
      ).rows;
      expect(persisted).toHaveLength(1);
      expect(persisted[0]).toMatchObject({
        state_key: first.key,
        version: first.version,
        configuration_id: test.configurationId,
        remote_identity: sha256(bytes),
        ciphertext: null,
      });
      expect(test.remote.get("terraform.tfstate")).toEqual(bytes);
      const unrelated = await session();
      await expect(
        test.backends.configurationForSource(unrelated, githubId),
      ).rejects.toMatchObject({ code: "backend_not_found" });
      await expect(
        withTenant(pool, unrelated, (client) =>
          test.execution.capture(client, unrelated, attachedManifest),
        ),
      ).rejects.toMatchObject({ code: "backend_binding_changed" });
      const other = await test.backends.register(test.owner, {
        descriptor: { ...descriptor, key: "other.tfstate" },
        credentials: {
          accessKeyId: "other-access",
          secretAccessKey: "other-secret",
        },
      });
      await expect(
        exported.create(test.owner, "test-token", {
          ...input,
          backendId: other.id,
        }),
      ).rejects.toMatchObject({ code: "backend_binding_changed" });
      await expect(
        withTenant(pool, test.owner, (client) =>
          test.execution.capture(client, test.owner, {
            ...attachedManifest,
            backend: { ...other, stateIdentity: first.key },
          }),
        ),
      ).rejects.toMatchObject({ code: "backend_binding_changed" });
      await expect(
        withTenant(pool, test.owner, (client) =>
          test.execution.capture(client, test.owner, {
            ...attachedManifest,
            backend: {
              ...attachedManifest.backend,
              descriptor: { ...descriptor, key: "tampered.tfstate" },
            },
          }),
        ),
      ).rejects.toMatchObject({ code: "backend_binding_changed" });
      await expect(
        withTenant(pool, test.owner, (client) =>
          test.execution.capture(client, test.owner, {
            ...attachedManifest,
            backend: {
              ...attachedManifest.backend,
              stateIdentity: stableStateKey(test.owner, attachedManifest),
            },
          }),
        ),
      ).rejects.toMatchObject({ code: "backend_binding_changed" });
      const peer = await session();
      await migration!.query(
        "UPDATE lzc.tenants SET kind='organisation',owner_user_id=NULL,organization_id=$2 WHERE id=$1",
        [test.owner.tenantId, test.organizationId],
      );
      await migration!.query(
        "UPDATE lzc.memberships SET product_roles=ARRAY['platform-engineer'] WHERE tenant_id=$1",
        [test.owner.tenantId],
      );
      await migration!.query(
        "INSERT INTO lzc.memberships(tenant_id,user_id,role,product_roles) VALUES($1,$2,'viewer',ARRAY['platform-engineer'])",
        [test.owner.tenantId, peer.userId],
      );
      const engineer = { ...peer, tenantId: test.owner.tenantId };
      expect(
        await withTenant(pool, engineer, (client) =>
          test.execution.capture(client, engineer, automaticManifest),
        ),
      ).toEqual(first);
      expect(
        await test.backends.configurationForSource(engineer, githubId),
      ).toEqual(lookup);
      await migration!.query(
        "UPDATE lzc.memberships SET product_roles=ARRAY['application-owner'] WHERE tenant_id=$1 AND user_id=$2",
        [engineer.tenantId, engineer.userId],
      );
      await expect(
        test.backends.configurationForSource(engineer, githubId),
      ).rejects.toMatchObject({ code: "backend_not_found" });
    });

    it("shares stable backend metadata across Platform Engineers but keeps jobs owner-bound and blocks unmapped legacy states", async () => {
      const test = await fixture();
      const descriptor = {
        bucket: `customer-${test.configurationId}-tfstate`,
        endpoint: "https://object.storage.eu01.onstackit.cloud",
        region: "eu01",
        key: "terraform.tfstate",
        useLockfile: true,
      } as const;
      const registered = await test.backends.register(test.owner, {
        descriptor,
        credentials: {
          accessKeyId: "test-access",
          secretAccessKey: "test-secret",
        },
      });
      test.remote.set(
        "terraform.tfstate",
        Buffer.from(
          JSON.stringify({
            version: 4,
            serial: 12,
            lineage: randomUUID(),
            resources: [],
            outputs: {},
          }),
        ),
      );
      const bound = {
        ...test.manifest,
        backend: {
          ...registered,
          stateIdentity: stableStateKey(test.owner, test.manifest),
        },
      };
      const first = await withTenant(pool, test.owner, (client) =>
        test.execution.capture(client, test.owner, bound),
      );
      const peer = await session();
      await migration!.query(
        "UPDATE lzc.tenants SET kind='organisation',owner_user_id=NULL,organization_id=$2 WHERE id=$1",
        [test.owner.tenantId, test.organizationId],
      );
      await migration!.query(
        "UPDATE lzc.memberships SET product_roles=ARRAY['platform-engineer'] WHERE tenant_id=$1",
        [test.owner.tenantId],
      );
      await migration!.query(
        "INSERT INTO lzc.memberships(tenant_id,user_id,role,product_roles) VALUES($1,$2,'viewer',ARRAY['platform-engineer'])",
        [test.owner.tenantId, peer.userId],
      );
      const engineer = { ...peer, tenantId: test.owner.tenantId };
      const repository = {
        ...bound,
        source: {
          repository: { id: 77, owner: "customer", name: "fork" },
          configurationId: test.configurationId,
          branch: "work",
          commit: "a".repeat(40),
        },
      };
      expect(
        await withTenant(pool, engineer, (client) =>
          test.execution.capture(client, engineer, repository),
        ),
      ).toEqual(first);
      expect(await test.backends.list(engineer)).toEqual({
        backends: [registered],
      });
      expect(await test.plans.list(engineer)).toEqual([]);
      await migration!.query(
        "UPDATE lzc.memberships SET product_roles=ARRAY['application-owner'] WHERE tenant_id=$1 AND user_id=$2",
        [engineer.tenantId, engineer.userId],
      );
      expect(await test.backends.list(engineer)).toEqual({ backends: [] });
      const legacy = await fixture();
      const saved = await legacy.plan();
      const oldKey = sha256(
        JSON.stringify([
          legacy.owner.tenantId,
          legacy.owner.userId,
          "database",
          legacy.configurationId,
        ]),
      );
      await migration!.query(
        "INSERT INTO lzc.platform_states(state_key,tenant_id,owner_user_id) VALUES($1,$2,$3)",
        [oldKey, legacy.owner.tenantId, legacy.owner.userId],
      );
      await migration!.query(
        "UPDATE lzc.plan_runs SET state_key=$2 WHERE id=$1",
        [saved.id, oldKey],
      );
      await expect(
        withTenant(pool, legacy.owner, (client) =>
          legacy.execution.capture(client, legacy.owner, legacy.manifest),
        ),
      ).rejects.toMatchObject({ code: "legacy_state_migration_required" });
    });

    it("verifies migration phases against tenant tickets, exact copied state and CAS; retains encrypted recovery independently", async () => {
      const test = await fixture();
      const saved = await test.plan();
      const apply = await test.plans.apply(
        test.owner,
        test.token,
        saved.id,
        test.approval(saved.artifactSha256),
      );
      const ticket = test.tickets.get(apply.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      await test.plans.stage(ticket, "validating");
      await test.plans.stage(ticket, "applying");
      const state = test.managementState({
        version: 4,
        terraform_version: "1.12.6",
        serial: 3,
        lineage: randomUUID(),
        outputs: {},
        resources: [],
      });
      const managementKey = {
        credentials: {
          kid: randomUUID(),
          iss: "automation@sa.stackit.cloud",
          sub: randomUUID(),
          aud: "https://accounts.stackit.cloud",
          privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 })
            .privateKey.export({ format: "pem", type: "pkcs8" })
            .toString(),
        },
      };
      state.resources.push(
        {
          module: "module.management",
          mode: "managed",
          type: "stackit_service_account_key",
          name: "automation",
          instances: [
            {
              attributes: {
                json: JSON.stringify(managementKey),
                service_account_email: managementKey.credentials.iss,
                project_id: "management-project",
              },
            },
          ],
        },
        {
          module: "module.management",
          mode: "managed",
          type: "stackit_service_account",
          name: "automation",
          instances: [
            {
              attributes: {
                email: managementKey.credentials.iss,
                project_id: "management-project",
              },
            },
          ],
        },
        {
          module: "module.management",
          mode: "managed",
          type: "stackit_authorization_organization_role_assignment",
          name: "sa_owner",
          instances: [
            {
              attributes: {
                subject: managementKey.credentials.iss,
                role: "owner",
                resource_id: test.organizationId,
              },
            },
          ],
        },
      );
      await test.plans.state(ticket, "lock", undefined, "migration-lock");
      await test.plans.state(ticket, "write", state, "migration-lock");
      await expect(
        test.plans.migration(ticket, { phase: "prepare" }),
      ).rejects.toMatchObject({ code: "migration_not_ready" });
      await test.plans.state(ticket, "unlock", undefined, "migration-lock");
      await expect(
        test.plans.migration("x".repeat(43), { phase: "prepare" }),
      ).rejects.toMatchObject({ code: "invalid_runner_ticket" });
      await expect(
        test.plans.migration(ticket, { phase: "complete" }),
      ).rejects.toMatchObject({ code: "state_changed" });
      test.remote.set(
        "terraform.tfstate",
        Buffer.from(JSON.stringify({ ...state, lineage: randomUUID() })),
      );
      await expect(
        test.plans.migration(ticket, { phase: "prepare" }),
      ).rejects.toMatchObject({ code: "migration_target_not_empty" });
      test.remote.delete("terraform.tfstate");
      const prepared = await test.plans.migration(ticket, { phase: "prepare" });
      expect(prepared).toMatchObject({
        backend: {
          kind: "s3",
          descriptor: { key: "terraform.tfstate", useLockfile: true },
          credentials: {
            accessKeyId: "test-access",
            secretAccessKey: "test-secret",
          },
        },
      });
      const applyRow = (
        await migration!.query(
          "SELECT state_version FROM lzc.plan_runs WHERE id=$1",
          [apply.id],
        )
      ).rows[0];
      expect(applyRow.state_version).toBe("0");
      await expect(test.plans.state(ticket, "read")).resolves.toEqual(state);
      await test.plans.state(
        ticket,
        "lock",
        undefined,
        "source-migration-lock",
      );
      await expect(test.plans.state(ticket, "read")).resolves.toEqual(state);
      await expect(
        test.plans.state(
          ticket,
          "write",
          { ...state, serial: 4 },
          "source-migration-lock",
        ),
      ).rejects.toMatchObject({ code: "state_write_forbidden" });
      await expect(
        test.plans.state(ticket, "unlock", undefined, "wrong-lock"),
      ).rejects.toMatchObject({ code: "state_locked" });
      await test.plans.state(
        ticket,
        "unlock",
        undefined,
        "source-migration-lock",
      );
      await expect(
        test.plans.state(saved.ticket, "read"),
      ).rejects.toMatchObject({ code: "invalid_runner_ticket" });
      test.remote.set(
        "terraform.tfstate",
        Buffer.from(JSON.stringify({ ...state, serial: 4 })),
      );
      await expect(
        test.plans.migration(ticket, { phase: "complete" }),
      ).rejects.toMatchObject({ code: "migration_verification_failed" });
      const key = stableStateKey(test.owner, test.manifest);
      await migration!.query(
        "UPDATE lzc.platform_states SET version=version+1 WHERE state_key=$1",
        [key],
      );
      for (const action of ["read", "lock", "unlock"] as const)
        await expect(
          test.plans.state(ticket, action, undefined, "source-migration-lock"),
        ).rejects.toMatchObject({ code: "state_changed" });
      test.remote.set("terraform.tfstate", Buffer.from(JSON.stringify(state)));
      await expect(
        test.plans.migration(ticket, { phase: "complete" }),
      ).rejects.toMatchObject({ code: "state_changed" });
      await migration!.query(
        "UPDATE lzc.platform_states SET version=version-1 WHERE state_key=$1",
        [key],
      );
      const recovered = Buffer.from(JSON.stringify(state));
      await test.plans.recovery(ticket, {
        data: recovered.toString("base64"),
        sha256: sha256(recovered),
      });
      test.remote.set(
        "terraform.tfstate",
        Buffer.from(
          JSON.stringify({ ...state, lineage: randomUUID(), serial: 1 }),
        ),
      );
      await test.plans.migration(ticket, { phase: "complete" });
      const persisted = (
        await migration!.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1",
          [key],
        )
      ).rows[0];
      expect(persisted.ciphertext).toBeNull();
      expect(persisted.backend_id).not.toBeNull();
      const exportedBackend = await test.backends.configurationForSource(
        test.owner,
        test.configurationId,
      );
      expect(exportedBackend.id).toBe(persisted.backend_id);
      expect(exportedBackend.descriptor).toEqual(
        (prepared as { backend: { descriptor: unknown } }).backend.descriptor,
      );
      expect(exportedBackend.configuration).not.toContain("test-secret");
      expect(
        persisted.runner_key_ciphertext.includes(
          Buffer.from(managementKey.credentials.privateKey),
        ),
      ).toBe(false);
      const recovery = (
        await migration!.query(
          "SELECT * FROM lzc.state_recoveries WHERE run_id=$1",
          [apply.id],
        )
      ).rows[0];
      expect(recovery.ciphertext.includes(recovered)).toBe(false);
      expect(
        test.execution.crypto.decrypt(
          recovery.ciphertext,
          test.owner.tenantId,
          key,
          `recovery:${apply.id}`,
        ),
      ).toEqual(recovered);
      await expect(test.plans.state(ticket, "read")).rejects.toMatchObject({
        code: "bootstrap_backend_unavailable",
      });
      await test.plans.result(ticket, { status: "succeeded" });
      const next = await test.plans.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      const input = await test.plans.input(test.tickets.get(next.id)!);
      expect(input.backend).toEqual((prepared as { backend: unknown }).backend);
      expect(input.backend).not.toHaveProperty("address");
      expect(input.key).toEqual(managementKey);
    });

    it("keeps state keys stable across preparations, revisions, sources and human owners", async () => {
      const test = await fixture();
      const original = stableStateKey(test.owner, test.manifest);
      const revised = {
        ...test.manifest,
        source: {
          kind: "database" as const,
          configurationId: test.configurationId,
          revision: 99,
          documentSha256: "0".repeat(64),
        },
      };
      expect(stableStateKey(test.owner, revised)).toBe(original);
      expect(
        stableStateKey({ ...test.owner, userId: randomUUID() }, revised),
      ).toBe(original);
      expect(
        stableStateKey({ ...test.owner, tenantId: randomUUID() }, revised),
      ).not.toBe(original);
      const repository = {
        ...test.manifest,
        source: {
          repository: { owner: "customer", name: "fork", id: 1234 },
          branch: "lzc/configurations",
          commit: "a".repeat(40),
          configurationId: test.configurationId,
        },
      };
      const repositoryKey = stableStateKey(test.owner, repository);
      expect(repositoryKey).toBe(original);
      expect(
        stableStateKey(test.owner, {
          ...repository,
          source: {
            ...repository.source,
            commit: "b".repeat(40),
            repository: { ...repository.source.repository, name: "renamed" },
          },
        }),
      ).toBe(repositoryKey);
      expect(
        stableStateKey(test.owner, {
          ...repository,
          source: {
            ...repository.source,
            repository: { ...repository.source.repository, id: 5678 },
          },
        }),
      ).toBe(repositoryKey);
    });

    it("retains legacy initial-plan-only behavior when execution is absent", async () => {
      const test = await fixture();
      const legacy = new Plans(
        pool,
        test.profiles,
        test.secrets,
        test.repositories,
        test.runner,
        "https://configurator.example",
      );
      const run = await legacy.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      const ticket = test.tickets.get(run.id)!;
      const input = await legacy.input(ticket);
      expect(input.mode).toBe("initial-plan-only");
      expect(input).not.toHaveProperty("backend");
      expect(input).not.toHaveProperty("plan");
      await expect(
        legacy.apply(
          test.owner,
          test.token,
          run.id,
          test.approval("0".repeat(64)),
        ),
      ).rejects.toMatchObject({ code: "execution_disabled" });
      await legacy.stage(ticket, "validating");
      await legacy.stage(ticket, "planning");
      await expect(
        legacy.result(ticket, { status: "succeeded" }),
      ).rejects.toMatchObject({ code: "invalid_runner_transition" });
      await legacy.result(ticket, { status: "succeeded", summary });
      expect((await legacy.list(test.owner))[0]).toMatchObject({
        operation: "plan",
        status: "succeeded",
        applyAllowed: false,
      });
      expect(test.runner.start).toHaveBeenCalledTimes(1);
      expect(test.token).not.toHaveBeenCalled();
    });

    it.each(["checkpoint", "partial", "alias"])(
      "rejects backend-free initial plans for an existing %s state",
      async (kind) => {
        const test = await fixture();
        const manifest = test.manifest;
        const state = await withTenant(pool, test.owner, (client) =>
          test.execution.capture(client, test.owner, manifest),
        );
        await withTenant(pool, test.owner, async (client) => {
          if (kind === "partial") {
            const bytes = Buffer.from(
              JSON.stringify({
                version: 4,
                lineage: randomUUID(),
                serial: 1,
                outputs: {},
                resources: [
                  {
                    mode: "managed",
                    type: "terraform_data",
                    name: "partial",
                    provider: 'provider["terraform.io/builtin/terraform"]',
                    instances: [
                      { schema_version: 0, attributes: { id: "partial" } },
                    ],
                  },
                ],
              }),
            );
            const ciphertext = test.execution.crypto.encrypt(
              bytes,
              test.owner.tenantId,
              state.key,
              `state:${state.key}`,
            );
            await client.query(
              "UPDATE lzc.platform_states SET version=version+1,ciphertext=$2 WHERE state_key=$1",
              [state.key, ciphertext],
            );
          }
          if (kind === "alias")
            await client.query(
              "UPDATE lzc.platform_states SET configuration_id=$2 WHERE state_key=$1",
              [state.key, randomUUID()],
            );
        });
        const legacy = new Plans(
          pool,
          test.profiles,
          test.secrets,
          test.repositories,
          test.runner,
          "https://configurator.example",
        );
        await expect(
          legacy.start(test.owner, test.token, test.preparationId),
        ).rejects.toMatchObject({ code: "initial_plan_requires_empty_state" });
        expect(test.runner.start).not.toHaveBeenCalled();
        expect(await legacy.list(test.owner)).toEqual([]);
      },
    );

    it("rejects backend-free initial plans for an unmapped legacy state", async () => {
      const test = await fixture();
      await migration!.query(
        "INSERT INTO lzc.platform_states(state_key,tenant_id,owner_user_id) VALUES($1,$2,$3)",
        [sha256(randomUUID()), test.owner.tenantId, test.owner.userId],
      );
      const legacy = new Plans(
        pool,
        test.profiles,
        test.secrets,
        test.repositories,
        test.runner,
        "https://configurator.example",
      );
      await expect(
        legacy.start(test.owner, test.token, test.preparationId),
      ).rejects.toMatchObject({ code: "legacy_state_migration_required" });
      expect(test.runner.start).not.toHaveBeenCalled();
      expect(await legacy.list(test.owner)).toEqual([]);
    });

    it("rechecks a queued initial plan before releasing inputs when state appears", async () => {
      const test = await fixture();
      const legacy = new Plans(
        pool,
        test.profiles,
        test.secrets,
        test.repositories,
        test.runner,
        "https://configurator.example",
      );
      const run = await legacy.start(
        test.owner,
        test.token,
        test.preparationId,
      );
      const ticket = test.tickets.get(run.id)!;
      const manifest = test.manifest;
      await withTenant(pool, test.owner, (client) =>
        test.execution.capture(client, test.owner, manifest),
      );
      await expect(legacy.input(ticket)).rejects.toMatchObject({
        code: "initial_plan_requires_empty_state",
      });
    });

    it("rejects an artifact that expires between input and lock, and retains state after a known failed apply", async () => {
      const test = await fixture();
      const saved = await test.plan();
      const run = await test.plans.apply(
        test.owner,
        test.token,
        saved.id,
        test.approval(saved.artifactSha256),
      );
      const ticket = test.tickets.get(run.id)!;
      await waitForRunnerBinding(ticket);
      await test.plans.input(ticket);
      await test.plans.stage(ticket, "validating");
      await test.plans.stage(ticket, "applying");
      await migration!.query(
        "UPDATE lzc.plan_artifacts SET expires_at=now()-interval '1 second' WHERE run_id=$1",
        [saved.id],
      );
      await expect(
        test.plans.state(ticket, "lock", undefined, "expired"),
      ).rejects.toMatchObject({ code: "artifact_invalid" });
      await migration!.query(
        "UPDATE lzc.plan_artifacts SET expires_at=now()+interval '1 minute' WHERE run_id=$1",
        [saved.id],
      );
      await test.plans.state(ticket, "lock", undefined, "known-failure");
      const state = {
        version: 4,
        serial: 1,
        lineage: randomUUID(),
        outputs: {},
        resources: [{ partial: "private-partial-state" }],
      };
      await test.plans.state(ticket, "write", state, "known-failure");
      await test.plans.state(ticket, "unlock", undefined, "known-failure");
      await test.plans.result(ticket, {
        status: "failed",
        errorCode: "apply_failed",
      });
      expect(
        (await test.plans.list(test.owner)).find((item) => item.id === run.id)
          .status,
      ).toBe("recovery_required");
      await expect(
        test.plans.start(test.owner, test.token, test.preparationId),
      ).rejects.toMatchObject({ code: "plan_already_running" });
      const persisted = (
        await migration!.query(
          "SELECT version,ciphertext FROM lzc.platform_states WHERE state_key=$1",
          [stableStateKey(test.owner, test.manifest)],
        )
      ).rows[0];
      expect(persisted.version).toBe("1");
      expect(
        persisted.ciphertext.includes(Buffer.from("private-partial-state")),
      ).toBe(false);
    });

    it("does not replay ambiguous dispatch and does not clean recovery runners", async () => {
      const test = await fixture();
      const saved = await test.plan();
      test.runner.start.mockRejectedValueOnce(new Error("ambiguous dispatch"));
      const run = await test.plans.apply(
        test.owner,
        test.token,
        saved.id,
        test.approval(saved.artifactSha256),
      );
      for (let attempt = 0; attempt < 50; attempt++) {
        const row = (
          await migration!.query(
            "SELECT status FROM lzc.plan_runs WHERE id=$1",
            [run.id],
          )
        ).rows[0];
        if (row.status === "recovery_required") break;
        await setTimeout(10);
      }
      expect(
        (await test.plans.list(test.owner)).find((item) => item.id === run.id)
          .status,
      ).toBe("recovery_required");
      await expect(
        test.plans.apply(
          test.owner,
          test.token,
          saved.id,
          test.approval(saved.artifactSha256),
        ),
      ).rejects.toBeDefined();
      expect(test.runner.start).toHaveBeenCalledTimes(2);
      await migration!.query(
        "UPDATE lzc.plan_runs SET finished_at=now()-interval '1 minute',expires_at=now()-interval '1 minute' WHERE id=$1",
        [run.id],
      );
      await test.plans.maintain();
      expect(test.runner.remove).not.toHaveBeenCalledWith(
        run.id,
        expect.anything(),
      );
    });
  },
);
