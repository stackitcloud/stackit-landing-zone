import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import {
  type GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import {
  FirewallRunAccessReceiver,
  sealFirewallRunAccess,
} from "@lzc/contracts";
import {
  retirementAdapterCommit,
  retirementInventory,
  retirementPlanProjection,
  retirementProviderLockSha256,
  retirementStateSha256,
  verifyRetirementApply,
  verifyRetirementPlan,
} from "@lzc/contracts/recovery";
import { createEditorConfiguration, editCommonInput } from "@lzc/domain";
import pg from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ApplicationLifetimeRetirement } from "../apps/api/src/applications/lifetime-retirement.js";
import { PostgresAuthStore, type Session } from "../apps/api/src/auth/store.js";
import { Configurations } from "../apps/api/src/configurations/service.js";
import { Backends } from "../apps/api/src/deployments/backends.js";
import type { PlanRunner } from "../apps/api/src/plans/cloud-foundry.js";
import { ArtifactCrypto } from "../apps/api/src/plans/crypto.js";
import { FirewallRelay } from "../apps/api/src/plans/firewall-relay.js";
import { PlanInspectionError } from "../apps/api/src/plans/inspection-error.js";
import { withRetirementActor } from "../apps/api/src/retirements/authority.js";
import { RetirementAutomation } from "../apps/api/src/retirements/automation.js";
import { RetirementCapture } from "../apps/api/src/retirements/capture.js";
import { ApplicationRetirementCustody } from "../apps/api/src/retirements/customer-state.js";
import { RetirementExecution } from "../apps/api/src/retirements/execution.js";
import { RetirementPreparation } from "../apps/api/src/retirements/preparation.js";
import { Retirements } from "../apps/api/src/retirements/service.js";
import { RetirementStartSource } from "../apps/api/src/retirements/start-source.js";
import { withTenant } from "../apps/api/src/storage/database.js";
import { migrate } from "../apps/api/src/storage/migrations.js";
import { StackitRetirementCloud } from "../packages/contracts/src/recovery/retirement-cloud.js";
import { parseServiceAccountKey } from "../packages/contracts/src/recovery/service-account.js";
import { inWorkspace } from "./fixture-workspace.js";

const address = process.env.LZC_TEST_DATABASE_URL;
if (!address) throw Error("LZC_TEST_DATABASE_URL required");
const url = new URL(address);
if (
  !["127.0.0.1", "localhost"].includes(url.hostname) ||
  url.pathname !== "/configurator_test"
)
  throw Error("Refusing non-local test database");
const admin = new pg.Client({ connectionString: address });
const config = {
  host: url.hostname,
  port: Number(url.port),
  database: "configurator_test",
  user: "configurator_migration",
  password: "migration-test-only",
};
const migration = new pg.Client(config);
const runtime = new pg.Pool({
  ...config,
  user: "configurator_app",
  password: "runtime-test-only",
});
const service = new Retirements(runtime);
let owner: Session;
let outsider: Session;
let sequence = Math.floor(Math.random() * 1000000000) + 1000000000;
async function user() {
  return inWorkspace(
    runtime,
    await new PostgresAuthStore(runtime).createSession({
      githubId: ++sequence,
      login: `retirement-${sequence}`,
      id: randomUUID(),
      hash: randomBytes(32).toString("base64url"),
      csrfToken: randomBytes(32).toString("base64url"),
      expiresAt: new Date(Date.now() + 3600000),
    }),
  );
}
async function imported(work: () => Promise<void>) {
  await admin.query("SET session_replication_role=replica");
  try {
    await work();
  } finally {
    await admin.query("SET session_replication_role=origin");
  }
}
async function fixture(actor = owner) {
  const stateKey = `retirement/${randomUUID()}/terraform.tfstate`,
    revision = randomUUID(),
    preparation = randomUUID(),
    run = randomUUID(),
    folder = randomUUID(),
    version = randomUUID(),
    instance = randomUUID();
  const org = (
    await admin.query("SELECT organization_id FROM lzc.tenants WHERE id=$1", [
      actor.tenantId,
    ])
  ).rows[0].organization_id;
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.deployment_preparations(id,tenant_id,owner_user_id,name,manifest) VALUES($1,$2,$3,'Fixture',$4)",
      [
        preparation,
        actor.tenantId,
        actor.userId,
        { organization: { id: org } },
      ],
    );
    await admin.query(
      "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,status,mode,cleaned,finished_at) VALUES($1,$2,$3,$4,$5,'succeeded','platform-plan',true,now())",
      [run, actor.tenantId, actor.userId, preparation, randomUUID()],
    );
    await admin.query(
      "INSERT INTO lzc.platform_states(state_key,tenant_id,owner_user_id,version,ciphertext) VALUES($1,$2,$3,1,$4)",
      [stateKey, actor.tenantId, actor.userId, Buffer.alloc(29)],
    );
    await admin.query(
      "INSERT INTO lzc.application_platform_contracts(revision,tenant_id,organization_id,approved_by,credential_profile_id,credential_version,credential_key_id,credential_checked_at,document) VALUES($1,$2,$3,$4,$5,1,'fixture',now(),$6)",
      [
        revision,
        actor.tenantId,
        org,
        actor.userId,
        randomUUID(),
        {
          tenant_id: actor.tenantId,
          revision,
          organization_id: org,
          targets: { public: { folder_id: folder } },
        },
      ],
    );
    await admin.query(
      "INSERT INTO lzc.application_platform_sources(revision,tenant_id,apply_run_id,state_key,state_version,source_contract_revision,document_sha256,approval_session_id,credential_profile_id,credential_version,credential_key_id) VALUES($1,$2,$3,$4,1,$1,$5,$6,$7,1,'fixture')",
      [
        revision,
        actor.tenantId,
        run,
        stateKey,
        "a".repeat(64),
        actor.id,
        randomUUID(),
      ],
    );
    await admin.query(
      "INSERT INTO lzc.application_template_versions(id,tenant_id,template_id,version,published_by,accelerator_revision,document,platform_revision,target_key) VALUES($1,$2,$3,1,$4,$5,'{}',$6,'public')",
      [
        version,
        actor.tenantId,
        randomUUID(),
        actor.userId,
        "a".repeat(40),
        revision,
      ],
    );
    await admin.query(
      "INSERT INTO lzc.application_instances(id,tenant_id,version_id,requested_by,idempotency_key,name,parameters,resolved_settings,qualification_blockers) VALUES($1,$2,$3,$4,$5,'Disposable application','{}','{}',jsonb_build_array('fixture'))",
      [instance, actor.tenantId, version, actor.userId, randomUUID()],
    );
  });
  return { stateKey, revision, preparation, run, folder, version, instance };
}
beforeAll(async () => {
  await admin.connect();
  await admin.query(
    "DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='configurator_migration') THEN CREATE ROLE configurator_migration LOGIN PASSWORD 'migration-test-only'; END IF; IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='configurator_app') THEN CREATE ROLE configurator_app LOGIN PASSWORD 'runtime-test-only'; END IF; END $$",
  );
  await admin.query(
    "ALTER DATABASE configurator_test OWNER TO configurator_migration",
  );
  await migration.connect();
  const directory = fileURLToPath(new URL("../apps/api/db/", import.meta.url));
  await migrate(migration, directory);
  await migrate(migration, directory);
  owner = await user();
  outsider = await user();
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.tenants SET organization_verified=true WHERE id=$1",
      [owner.tenantId],
    );
    await admin.query(
      "INSERT INTO lzc.stackit_identities(user_id,issuer,subject,email,verification_method,valid_until) VALUES($1::uuid,'https://accounts.stackit.cloud',$1::text,'owner@example.com','device-grant-userinfo',now()+interval '1 hour')",
      [owner.userId],
    );
    await admin.query(
      "INSERT INTO lzc.stackit_organization_access(tenant_id,user_id,organization_id,organization_name,valid_until) SELECT id,$2,organization_id,'Fixture',now()+interval '1 hour' FROM lzc.tenants WHERE id=$1",
      [owner.tenantId, owner.userId],
    );
  });
}, 30000);
afterAll(async () => {
  await runtime.end();
  await migration.end();
  await admin.end();
});

async function standalonePlatform() {
  const f = await fixture();
  const crypto = new ArtifactCrypto(randomBytes(32).toString("base64"));
  const apply = randomUUID();
  const document = Buffer.from(
    JSON.stringify({
      version: 4,
      serial: 1,
      lineage: randomUUID(),
      resources: [
        {
          module: "module.governance",
          mode: "managed",
          type: "stackit_resourcemanager_folder",
          name: "this",
          provider: 'provider["registry.opentofu.org/stackitcloud/stackit"]',
          instances: [
            { index_key: "platform", attributes: { folder_id: f.folder } },
          ],
        },
      ],
    }),
  );
  await imported(async () => {
    await admin.query("DELETE FROM lzc.application_instances WHERE id=$1", [
      f.instance,
    ]);
    await admin.query(
      "DELETE FROM lzc.application_template_versions WHERE id=$1",
      [f.version],
    );
    await admin.query(
      "DELETE FROM lzc.application_platform_sources WHERE revision=$1",
      [f.revision],
    );
    await admin.query(
      "DELETE FROM lzc.application_platform_contracts WHERE revision=$1",
      [f.revision],
    );
    await admin.query(
      "UPDATE lzc.platform_states SET ciphertext=$2,stable_aad=true WHERE state_key=$1",
      [
        f.stateKey,
        crypto.encrypt(
          document,
          owner.tenantId,
          f.stateKey,
          `state:${f.stateKey}`,
        ),
      ],
    );
    await admin.query(
      "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,status,mode,operation,plan_id,artifact_sha256,state_key,state_version,applied_state_version,cleaned,finished_at) VALUES($1,$2,$3,$4,$5,'succeeded','platform-apply','apply',$6,$7,$8,1,1,true,now())",
      [
        apply,
        owner.tenantId,
        owner.userId,
        f.preparation,
        randomUUID(),
        f.run,
        "a".repeat(64),
        f.stateKey,
      ],
    );
  });
  const backends = new Backends(runtime, crypto);
  const source = new RetirementStartSource(runtime, crypto, backends);
  return {
    ...f,
    apply,
    crypto,
    document,
    source,
    backends,
    retirements: new Retirements(runtime, source),
  };
}

it("rechecks budgets against fresh calendar evidence and permits only proven deletion after a limit", async () => {
  const f = await fixture(),
    plan = randomUUID(),
    apply = randomUUID();
  const policy = {
    schemaVersion: 1,
    currency: "EUR",
    budgets: { total: { limitCents: 5000, action: "restrict-growth" } },
  };
  await admin.query(
    "INSERT INTO lzc.application_governance(instance_id,tenant_id,policy) VALUES($1,$2,$3)",
    [f.instance, owner.tenantId, policy],
  );
  await admin.query(
    "UPDATE lzc.application_governance SET project_id=$2,started_at=date_trunc('day',clock_timestamp())-interval '3 days',monitor_status='observed' WHERE instance_id=$1",
    [f.instance, randomUUID()],
  );
  await imported(async () => {
    for (const [id, operation, parent] of [
      [plan, "plan", null],
      [apply, "apply", plan],
    ] as const) {
      await admin.query(
        "INSERT INTO lzc.application_jobs(id,tenant_id,instance_id,owner_user_id,issuer_session_id,idempotency_key,operation,inputs,binding_sha256,expires_at,plan_id,artifact_sha256) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '1 hour',$10,$11)",
        [
          id,
          owner.tenantId,
          f.instance,
          owner.userId,
          owner.id,
          randomUUID(),
          operation,
          {
            variables: { application: { name: "budget fixture" } },
            acceleratorRevision: "a".repeat(40),
          },
          "a".repeat(64),
          parent,
          parent ? "b".repeat(64) : null,
        ],
      );
    }
  });
  const check = () =>
    admin.query("SELECT lzc_auth.assert_application_governance($1)", [apply]);
  await expect(check()).rejects.toMatchObject({
    message: "application_budget_growth_restricted",
  });
  await admin.query(
    "INSERT INTO lzc.application_cost_observations(instance_id,period,from_at,to_at,charge_cents,coverage,observed_at) SELECT instance_id,'total',started_at,(date_trunc('day',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')-CASE WHEN (clock_timestamp() AT TIME ZONE 'UTC')::time<time '07:30:00' THEN interval '1 day' ELSE interval '0 days' END,4999.999999999999,'complete',clock_timestamp() FROM lzc.application_governance WHERE instance_id=$1",
    [f.instance],
  );
  await expect(check()).resolves.toBeDefined();
  await admin.query(
    "UPDATE lzc.application_cost_observations SET charge_cents=5000,observed_at=clock_timestamp() WHERE instance_id=$1",
    [f.instance],
  );
  await expect(check()).rejects.toMatchObject({
    message: "application_budget_growth_restricted",
  });
  await admin.query(
    "UPDATE lzc.application_cost_observations SET charge_cents=1,observed_at=clock_timestamp()-interval '25 hours' WHERE instance_id=$1",
    [f.instance],
  );
  await expect(check()).rejects.toMatchObject({
    message: "application_budget_growth_restricted",
  });
  const summary = {
    completeness: "complete",
    resources: {
      create: 0,
      update: 0,
      replace: 0,
      delete: 1,
      read: 0,
      unchanged: 0,
    },
  };
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.application_dispatches(job_id,tenant_id,instance_id,owner_user_id,approved_by,approval_session_id,status,finished_at,summary) VALUES($1,$2,$3,$4,$4,$5,'succeeded',now(),$6)",
      [plan, owner.tenantId, f.instance, owner.userId, owner.id, summary],
    );
    await admin.query(
      "INSERT INTO lzc.application_runner_records(job_id,kind,tenant_id,owner_user_id,ciphertext,sha256,summary,binding_sha256,state_key,runner_package_id) VALUES($1,'artifact',$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        plan,
        owner.tenantId,
        owner.userId,
        Buffer.alloc(29),
        "b".repeat(64),
        summary,
        "a".repeat(64),
        `applications/${owner.tenantId}/${f.instance}/terraform.tfstate`,
        randomUUID(),
      ],
    );
  });
  await expect(check()).resolves.toBeDefined();
  await imported(async () => {
    const unsafe = {
      ...summary,
      resources: { ...summary.resources, update: 1 },
    };
    await admin.query(
      "UPDATE lzc.application_runner_records SET summary=$2 WHERE job_id=$1",
      [plan, unsafe],
    );
    await admin.query(
      "UPDATE lzc.application_dispatches SET summary=$2 WHERE job_id=$1",
      [plan, unsafe],
    );
  });
  await expect(check()).rejects.toMatchObject({
    message: "application_budget_growth_restricted",
  });
  await expect(
    withTenant(runtime, outsider, (client) =>
      client.query(
        "SELECT lzc_auth.application_governance_record_reduction($1,$2,$3)",
        [outsider.id, plan, "b".repeat(64)],
      ),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  await expect(
    withTenant(runtime, owner, (client) =>
      client.query(
        "SELECT lzc_auth.application_governance_record_reduction($1,$2,$3)",
        [owner.id, plan, "c".repeat(64)],
      ),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  // The trusted native classifier may attest the matching built-in update;
  // the receipt never carries over to another saved artifact checksum.
  await withTenant(runtime, owner, (client) =>
    client.query(
      "SELECT lzc_auth.application_governance_record_reduction($1,$2,$3)",
      [owner.id, plan, "b".repeat(64)],
    ),
  );
  await expect(check()).resolves.toBeDefined();
  await imported(() =>
    admin
      .query(
        'UPDATE lzc.application_jobs SET inputs=inputs||\'{"purpose":"destroy"}\'::jsonb WHERE id=$1',
        [apply],
      )
      .then(() => undefined),
  );
  await expect(check()).resolves.toBeDefined();
  await admin.query(
    "UPDATE lzc.application_governance SET retirement_started_at=clock_timestamp() WHERE instance_id=$1",
    [f.instance],
  );
  await expect(check()).rejects.toMatchObject({
    message: "application_lifetime_retirement_started",
  });
});

async function lifetimeFixture() {
  const f = await fixture();
  const backendIdentity = randomBytes(32).toString("hex");
  const profile = randomUUID(),
    backend = randomUUID(),
    delegation = randomUUID(),
    project = randomUUID();
  const policy = {
    schemaVersion: 1,
    currency: "EUR",
    budgets: {},
    lifetime: { durationHours: 1, action: "retire-project" },
  };
  const descriptor = {
    endpoint: "https://object.storage.eu01.onstackit.cloud",
    region: "eu01",
    bucket: `test-${randomUUID()}-tfstate`,
    key: `applications/${owner.tenantId}/${f.instance}/terraform.tfstate`,
    useLockfile: true,
  };
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.credential_profiles(id,tenant_id,owner_user_id,name,service_account,key_id,state) VALUES($1,$2,$3,'Expiry fixture','expiry@sa.stackit.cloud','expiry-key','stored')",
      [profile, owner.tenantId, owner.userId],
    );
    await admin.query(
      "INSERT INTO lzc.state_backends(id,tenant_id,descriptor,identity_sha256,credentials_ciphertext) VALUES($1,$2,$3,$4,$5)",
      [
        backend,
        owner.tenantId,
        { ...descriptor, key: "terraform.tfstate" },
        backendIdentity,
        Buffer.alloc(29),
      ],
    );
    await admin.query(
      "INSERT INTO lzc.application_execution_delegations(id,tenant_id,platform_revision,delegated_by,credential_profile_id,credential_version,credential_key_id,backend_id,backend_identity,backend_credentials_hash) VALUES($1,$2,$3,$4,$5,1,'expiry-key',$6,$7,md5(encode($8::bytea,'hex')))",
      [
        delegation,
        owner.tenantId,
        f.revision,
        owner.userId,
        profile,
        backend,
        backendIdentity,
        Buffer.alloc(29),
      ],
    );
    await admin.query(
      "UPDATE lzc.application_instances SET lifetime_deletion_accepted=true WHERE id=$1",
      [f.instance],
    );
  });
  await admin.query(
    "INSERT INTO lzc.application_governance(instance_id,tenant_id,policy) VALUES($1,$2,$3)",
    [f.instance, owner.tenantId, policy],
  );
  await admin.query(
    "UPDATE lzc.application_governance SET project_id=$2,started_at=clock_timestamp()-interval '2 hours',deadline=clock_timestamp()-interval '1 hour',state_lineage=$3,state_serial=1 WHERE instance_id=$1",
    [f.instance, project, randomUUID()],
  );
  return { f, profile, backend, delegation, project, descriptor };
}

it.each([
  [false, false, false],
  [true, true, false],
  [true, false, false],
  [true, false, true],
  [true, false, true, true],
])(
  "hands one expired application to the native retirement engine without a browser session (federated=%s, workspace hold=%s, failed apply=%s)",
  async (federated, held, failedApply, legacyFailure = false) => {
    const { f, profile, backend, descriptor, project } =
      await lifetimeFixture();
    const crypto = new ArtifactCrypto(randomBytes(32).toString("base64")),
      control = randomUUID();
    const org = (
      await admin.query("SELECT organization_id FROM lzc.tenants WHERE id=$1", [
        owner.tenantId,
      ])
    ).rows[0].organization_id;
    const key = parseServiceAccountKey({
      projectId: control,
      credentials: {
        kid: "expiry-key",
        iss: "expiry@sa.stackit.cloud",
        sub: randomUUID(),
        aud: "https://accounts.stackit.cloud",
        privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 })
          .privateKey.export({ type: "pkcs8", format: "pem" })
          .toString(),
      },
    });
    const document = Buffer.from(
      JSON.stringify({
        version: 4,
        lineage: randomUUID(),
        serial: 1,
        resources: [
          {
            module: "module.application",
            mode: "managed",
            type: "stackit_resourcemanager_project",
            name: "this",
            provider: 'provider["registry.opentofu.org/stackitcloud/stackit"]',
            instances: [
              {
                attributes: {
                  id: "expiry-project",
                  project_id: project,
                  parent_container_id: f.folder,
                },
              },
            ],
          },
        ],
      }),
    );
    const plan = randomUUID(),
      apply = randomUUID();
    await imported(async () => {
      await admin.query(
        "UPDATE lzc.state_backends SET credentials_ciphertext=$2 WHERE id=$1",
        [
          backend,
          crypto.encrypt(
            Buffer.from(
              JSON.stringify({
                accessKeyId: "fixture-access",
                secretAccessKey: "fixture-secret",
              }),
            ),
            owner.tenantId,
            backend,
            `backend:${backend}`,
          ),
        ],
      );
      await admin.query(
        "UPDATE lzc.application_execution_delegations SET backend_credentials_hash=(SELECT md5(encode(credentials_ciphertext,'hex')) FROM lzc.state_backends WHERE id=$2) WHERE platform_revision=$1",
        [f.revision, backend],
      );
      for (const [id, operation, parent] of [
        [plan, "plan", null],
        [apply, "apply", plan],
      ] as const) {
        await admin.query(
          "INSERT INTO lzc.application_jobs(id,tenant_id,instance_id,owner_user_id,issuer_session_id,idempotency_key,operation,inputs,binding_sha256,expires_at,plan_id,artifact_sha256) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '1 hour',$10,$11)",
          [
            id,
            owner.tenantId,
            f.instance,
            owner.userId,
            owner.id,
            randomUUID(),
            operation,
            {
              acceleratorRevision: "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
              variables: {
                application: {
                  name: "Expiry test",
                  instance_id: f.instance,
                  target_key: "public",
                },
                platform_contract: {
                  organization_id: org,
                  targets: { public: { region: "eu01", folder_id: f.folder } },
                },
              },
            },
            "a".repeat(64),
            parent,
            parent ? "b".repeat(64) : null,
          ],
        );
      }
      await admin.query(
        "INSERT INTO lzc.application_dispatches(job_id,tenant_id,instance_id,owner_user_id,approved_by,approval_session_id,status,finished_at) VALUES($1,$2,$3,$4,$4,$5,'succeeded',now())",
        [apply, owner.tenantId, f.instance, owner.userId, owner.id],
      );
      await admin.query(
        "INSERT INTO lzc.application_job_backends(job_id,tenant_id,owner_user_id,approved_by,approval_session_id,backend_id,descriptor,expires_at) VALUES($1,$2,$3,$3,$4,$5,$6,now()+interval '1 hour')",
        [apply, owner.tenantId, owner.userId, owner.id, backend, descriptor],
      );
    });
    const backends = new Backends(runtime, crypto, async (bound, path) => {
      expect(bound.descriptor).toEqual(descriptor);
      expect([descriptor.key, descriptor.key + ".tflock"]).toContain(path);
      return path.endsWith(".tflock")
        ? null
        : { bytes: document, identity: "expiry-state-v1" };
    });
    const identity = {
      profileId: profile,
      serviceAccount: key.credentials.iss,
      exchange: async () => "synthetic-token",
    };
    const profiles = {
      retirementIdentity: async () => identity,
      verifyForPreparation: async () => ({
        check: {
          status: "passed" as const,
          organizationId: org,
          organizationName: "Fixture",
          checkedAt: new Date().toISOString(),
          code: "organization_readable" as const,
        },
        version: 1,
        keyId: federated ? "wif:" + profile : key.credentials.kid,
      }),
    };
    const secrets = {
      get: async () => {
        if (federated) throw Error("Unexpected legacy credential lookup");
        return { key, version: 1 };
      },
      put: async () => {},
      remove: async () => {},
    };
    const cloud = new StackitRetirementCloud(async () => {
      throw Error("Unmocked cloud call");
    });
    vi.spyOn(cloud, "projectComplianceLock").mockResolvedValue(false);
    vi.spyOn(cloud, "homeProject").mockResolvedValue({
      projectId: control,
      name: "Independent control",
    });
    vi.spyOn(cloud, "control").mockResolvedValue({
      organizationId: org,
      cleanupProjectId: control,
      controlProjectIds: [control],
      controlProjectProof: "operator-deployment-binding",
      cleanupSubject: key.credentials.sub,
      cleanupKeyId: key.credentials.kid,
      checkedAt: new Date().toISOString(),
    });
    const targets = vi.spyOn(cloud, "targets").mockResolvedValue({
      organizationId: org,
      projectIds: [project],
      folderIds: [],
      checkedAt: new Date().toISOString(),
    });
    const folderChildren = vi.spyOn(cloud, "folderChildren");
    const tickets = new Map<string, string>();
    let native: unknown;
    const pack = randomUUID();
    const runner: PlanRunner = {
      start: async (id, ticket, _origin, record) => {
        await record(randomUUID(), pack);
        tickets.set(id, ticket);
      },
      remove: async () => {},
      retirementEnabled: true,
      supportsRetirement: () => true,
      supportsArtifact: () => true,
      preview: async (saved) => {
        expect(saved.retirement?.phase).toBe("remove_application");
        expect(saved.retirement?.providerLockSha256).toMatch(/^[a-f0-9]{64}$/);
        return native;
      },
      isStopped: async () => true,
    };
    let custody: ApplicationRetirementCustody | undefined;
    if (federated) {
      await imported(() =>
        admin
          .query(
            "UPDATE lzc.application_platform_contracts SET credential_profile_id=$2,credential_key_id='expiry-key' WHERE revision=$1",
            [f.revision, profile],
          )
          .then(() => undefined),
      );
      await withTenant(runtime, owner, (c) =>
        c.query("SELECT lzc_auth.switch_profile_to_federation($1,$2)", [
          profile,
          "expiry-key",
        ]),
      );
      await admin.query(
        "UPDATE lzc.tenants SET credential_migration_hold=$2 WHERE id=$1",
        [owner.tenantId, held],
      );
      await admin.query(
        "UPDATE lzc.application_expiry_authorities SET status='needs-attention',error_code='authority-changed' WHERE instance_id=$1",
        [f.instance],
      );
      vi.spyOn(cloud, "stateProject").mockImplementation(
        async (_org, projectId) => ({ projectId, name: "Customer management" }),
      );
      const objects = new Map([[descriptor.key, document]]);
      const client = {
        send: async (cmd: GetObjectCommand | PutObjectCommand) => {
          const k = cmd.input.Key!;
          if (cmd instanceof PutObjectCommand) {
            objects.set(k, Buffer.from(cmd.input.Body as Buffer));
            return {};
          }
          const bytes = objects.get(k);
          if (!bytes) throw Object.assign(Error(), { name: "NoSuchKey" });
          return { Body: Readable.from([bytes]), ContentLength: bytes.length };
        },
      } as unknown as Pick<S3Client, "send">;
      custody = new ApplicationRetirementCustody(
        runtime,
        crypto,
        profiles,
        cloud,
        [control],
        async (_bucket, _id, _exchange, run) => run(client),
      );
    }
    try {
      const preparation = new RetirementPreparation(
        runtime,
        crypto,
        backends,
        profiles,
        secrets,
        cloud,
        [control],
        runner,
        runner,
        custody,
      );
      const execution = new RetirementExecution(
        runtime,
        crypto,
        profiles,
        secrets,
        cloud,
        [control],
        runner,
        "http://localhost:3000",
        true,
        async () => "synthetic.assertion.signature",
        custody,
      );
      expect(
        await new ApplicationLifetimeRetirement(
          runtime,
          preparation,
          execution,
          federated,
        ).tick(),
      ).toBe(true);
      const authority = (
        await admin.query(
          "SELECT * FROM lzc.application_expiry_authorities WHERE instance_id=$1",
          [f.instance],
        )
      ).rows[0];
      expect(authority).toMatchObject({
        status: "handed-off",
        lease_hash: null,
      });
      expect(targets).toHaveBeenCalledWith(
        {
          organizationId: org,
          projectIds: [project],
          folderIds: [],
          retainedParents: { [project]: f.folder },
        },
        federated ? identity : key,
      );
      expect(folderChildren).not.toHaveBeenCalled();
      const automation = (
        await admin.query(
          "SELECT * FROM lzc.retirement_automations WHERE id=$1",
          [authority.automation_id],
        )
      ).rows[0];
      if (federated) {
        expect(
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM lzc.application_expiry_migration_retries WHERE authority_id=$1",
              [authority.id],
            )
          ).rows[0].n,
        ).toBe(1);
        vi.mocked(cloud.projectComplianceLock).mockResolvedValueOnce(true);
        await new RetirementAutomation(runtime, execution, true).tick();
        expect(tickets.size).toBe(0);
        expect(
          (
            await admin.query(
              "SELECT status,error_code FROM lzc.retirement_automations WHERE id=$1",
              [authority.automation_id],
            )
          ).rows[0],
        ).toMatchObject({
          status: "scheduled",
          error_code: "retirement_project_compliance_locked",
        });
        await admin.query(
          "UPDATE lzc.retirement_automations SET next_attempt_at=clock_timestamp() WHERE id=$1",
          [authority.automation_id],
        );
        await new RetirementAutomation(runtime, execution, true).tick();
        await vi.waitFor(() => expect(tickets.size).toBe(1));
        const issued = [...tickets][0];
        if (!issued) throw Error("Runner ticket was not issued");
        const [jobId, ticket] = issued;
        await expect(execution.workloadIdentity(ticket)).rejects.toThrow();
        const claimed = await execution.input(ticket);
        expect(claimed.cascadeProjectId).toBe(project);
        expect(claimed.workloadIdentity?.serviceAccount).toBe(
          identity.serviceAccount,
        );
        expect(claimed.key).toBeUndefined();
        await expect(execution.workloadIdentity(ticket)).resolves.toEqual(
          claimed.workloadIdentity,
        );
        await expect(execution.input(ticket)).rejects.toThrow();
        await execution.output(ticket, {
          text: "synthetic progress",
          truncated: false,
        });
        const stored = (
          await admin.query(
            "SELECT output_text,output_ciphertext FROM lzc.retirement_jobs WHERE id=$1",
            [jobId],
          )
        ).rows[0];
        expect(stored.output_text).toBe("");
        expect(() =>
          crypto.decrypt(
            stored.output_ciphertext,
            owner.tenantId,
            jobId,
            "retirement-output",
          ),
        ).toThrow();
        await expect(
          execution.jobOutput(owner, authority.retirement_id, jobId),
        ).resolves.toMatchObject({ text: "synthetic progress" });
        const before = JSON.parse(document.toString());
        native = {
          format_version: "1.0",
          complete: true,
          errored: false,
          resource_changes: claimed.before.resources.map((r) => ({
            address: r.address,
            mode: "managed",
            type: r.type,
            change: {
              actions: ["delete"],
              before: { ...r.selectors, project_id: r.id },
            },
          })),
        };
        const verified = verifyRetirementPlan(
          native,
          claimed.before,
          claimed.baseline,
          claimed.phase,
        );
        const artifact = Buffer.from("synthetic application retirement plan");
        await execution.stage(ticket, "validating");
        await execution.stage(ticket, "planning");
        await execution.artifact(ticket, {
          data: artifact.toString("base64"),
          sha256: createHash("sha256").update(artifact).digest("hex"),
          projection: retirementPlanProjection(native),
          planSha256: verified.planSha256,
        });
        await execution.result(ticket, { status: "succeeded" });
        const tick = async () => {
          await admin.query(
            "UPDATE lzc.retirement_automations SET next_attempt_at=clock_timestamp() WHERE id=$1",
            [authority.automation_id],
          );
          await new RetirementAutomation(runtime, execution, true).tick();
        };
        await tick();
        await vi.waitFor(() => expect(tickets.size).toBe(2));
        const applyTicket = [...tickets.values()][1];
        if (!applyTicket) throw Error("Apply ticket was not issued");
        const applyInput = await execution.input(applyTicket);
        expect(applyInput.plan?.data).toEqual(artifact.toString("base64"));
        await execution.stage(applyTicket, "validating");
        await execution.stage(applyTicket, "applying");
        if (failedApply) {
          await execution.result(applyTicket, {
            status: "failed",
            errorCode: "retirement_native_apply_failed",
            stateSha256: retirementStateSha256(before),
            removed: [],
            completedDeletes: [],
          });
          if (legacyFailure) {
            await admin.query(
              "UPDATE lzc.retirement_automations SET status='failed',error_code='retirement_automation_review_required' WHERE id=$1",
              [authority.automation_id],
            );
            await admin.query(
              "SELECT lzc_auth.resume_failed_expiry_inspections()",
            );
            await admin.query(
              "SELECT lzc_auth.resume_failed_expiry_inspections()",
            );
          }
          await tick();
          const settled = await admin.query(
            `SELECT j.status,j.stopped_at,a.error_code,e.status AS expiry
             FROM lzc.retirement_automations a JOIN lzc.retirement_jobs j ON j.id=a.current_job_id
             JOIN lzc.application_expiry_authorities e ON e.automation_id=a.id WHERE a.id=$1`,
            [authority.automation_id],
          );
          expect(settled.rows[0]).toMatchObject({
            status: "failed",
            stopped_at: expect.any(Date),
            error_code: "retirement_native_apply_failed",
            expiry: "needs-attention",
          });
          await tick();
          expect(tickets.size).toBe(2);
          await expect(
            withTenant(runtime, owner, (client) =>
              client.query(
                "SELECT lzc_auth.retry_application_retirement_confirmation($1,$2)",
                [owner.id, authority.retirement_id],
              ),
            ),
          ).rejects.toMatchObject({ code: "55000" });
          const retry = () =>
            withTenant(runtime, owner, (client) =>
              client.query(
                "SELECT lzc_auth.retry_application_expiry($1,$2,$3,$4)",
                [
                  owner.id,
                  f.instance,
                  authority.retirement_id,
                  authority.revision,
                ],
              ),
            );
          await retry();
          await expect(retry()).rejects.toMatchObject({ code: "55000" });
          expect(
            await new ApplicationLifetimeRetirement(
              runtime,
              preparation,
              execution,
              federated,
            ).tick(),
          ).toBe(true);
          const renewed = (
            await admin.query(
              "SELECT status,automation_id FROM lzc.application_expiry_authorities WHERE instance_id=$1",
              [f.instance],
            )
          ).rows[0];
          expect(renewed.status).toBe("handed-off");
          expect(renewed.automation_id).not.toBe(authority.automation_id);
          await tick();
          await vi.waitFor(() => expect(tickets.size).toBe(3));
          return;
        }
        const after = { ...before, serial: before.serial + 1, resources: [] };
        await execution.state(
          applyTicket,
          "lock",
          undefined,
          "expiry-test-lock",
        );
        await execution.state(applyTicket, "write", after, "expiry-test-lock");
        await execution.state(
          applyTicket,
          "unlock",
          undefined,
          "expiry-test-lock",
        );
        const removed = verifyRetirementApply(
          applyInput.before,
          retirementInventory(after, { includePrivate: true }),
          verified.deletes,
          true,
        ).removed;
        await execution.result(applyTicket, {
          status: "succeeded",
          stateSha256: retirementStateSha256(after),
          removed,
          completedDeletes: removed.map((r) => r.address),
        });
        vi.spyOn(cloud, "projectDeletion").mockResolvedValue({
          organizationId: org,
          projectId: project,
          parentFolderId: f.folder,
          lifecycleState: "DELETED",
          proofKind: "project-marker",
          checkedAt: new Date().toISOString(),
        });
        vi.mocked(cloud.projectDeletion).mockRejectedValueOnce(
          new Error("retirement_bucket_cleanup_access_failed"),
        );
        await tick();
        expect(
          (
            await admin.query(
              "SELECT status,error_code FROM lzc.retirement_automations WHERE id=$1",
              [authority.automation_id],
            )
          ).rows[0],
        ).toMatchObject({
          status: "failed",
          error_code: "retirement_bucket_cleanup_access_failed",
        });
        await withTenant(runtime, owner, (client) =>
          client.query(
            "SELECT lzc_auth.retry_application_retirement_confirmation($1,$2)",
            [owner.id, authority.retirement_id],
          ),
        );
        expect(tickets.size).toBe(2);
        expect(
          (
            await admin.query(
              "SELECT status FROM lzc.retirement_automations WHERE id=$1",
              [authority.automation_id],
            )
          ).rows[0].status,
        ).toBe("applying");
        await expect(
          withTenant(runtime, owner, (client) =>
            client.query(
              "SELECT lzc_auth.retry_application_retirement_confirmation($1,$2)",
              [owner.id, authority.retirement_id],
            ),
          ),
        ).rejects.toMatchObject({ code: "55000" });
        vi.mocked(cloud.projectDeletion).mockResolvedValueOnce({
          organizationId: org,
          projectId: project,
          parentFolderId: f.folder,
          lifecycleState: "DELETING",
          proofKind: "project-marker",
          checkedAt: new Date().toISOString(),
        });
        await admin.query(
          "UPDATE lzc.retirement_automations SET application_deletion_checks=16 WHERE id=$1",
          [authority.automation_id],
        );
        await tick();
        expect(tickets.size).toBe(2);
        expect(
          (
            await admin.query(
              "SELECT status,error_code FROM lzc.retirement_automations WHERE id=$1",
              [authority.automation_id],
            )
          ).rows[0],
        ).toMatchObject({
          status: "scheduled",
          error_code: "application_lifetime_deletion_pending",
        });
        await admin.query(
          "UPDATE lzc.retirement_automations SET status='failed',error_code='retirement_automation_review_required' WHERE id=$1",
          [authority.automation_id],
        );
        vi.spyOn(runner, "isStopped").mockRejectedValue(
          new Error("one-shot app has already been removed"),
        );
        await tick();
        expect(
          (
            await admin.query(
              "SELECT status FROM lzc.application_expiry_authorities WHERE id=$1",
              [authority.id],
            )
          ).rows[0].status,
        ).toBe("completed");
        expect(
          (
            await admin.query(
              "SELECT project_id FROM lzc.application_project_deletion_receipts WHERE authority_id=$1",
              [authority.id],
            )
          ).rows[0]?.project_id,
        ).toBe(project);
      }
      expect(automation.snapshot.scopes).toHaveLength(1);
      expect(automation.snapshot.scopes[0]).toMatchObject({
        instanceId: f.instance,
        phases: [{ phase: "remove_application" }],
      });
      expect(
        (
          await admin.query(
            "SELECT count(*)::int n FROM lzc.retirement_scopes WHERE retirement_id=$1",
            [authority.retirement_id],
          )
        ).rows[0].n,
      ).toBe(0);
      await expect(
        admin.query("SELECT lzc_auth.assert_application_governance($1)", [
          apply,
        ]),
      ).rejects.toMatchObject({
        message: "application_lifetime_retirement_started",
      });
      await imported(() =>
        admin
          .query(
            "UPDATE lzc.application_expiry_authorities SET status='paused' WHERE id=$1",
            [authority.id],
          )
          .then(() => undefined),
      );
    } finally {
      await admin.query(
        "UPDATE lzc.retirement_automations SET status='revoked' WHERE id IN (SELECT automation_id FROM lzc.application_expiry_authorities WHERE instance_id=$1)",
        [f.instance],
      );
      if (federated)
        await admin.query(
          "UPDATE lzc.tenants SET credential_migration_hold=false WHERE id=$1",
          [owner.tenantId],
        );
    }
  },
);

it("binds lifetime retirement to one project and cancels an uncommitted handoff on extension", async () => {
  const { f, profile, project } = await lifetimeFixture();
  const sessionsBefore = (
    await admin.query("SELECT count(*)::integer AS n FROM lzc_auth.sessions")
  ).rows[0].n;
  const lease = randomBytes(32).toString("base64url");
  const claimed = (
    await runtime.query(
      "SELECT lzc_auth.application_expiry_claim($1) AS value",
      [lease],
    )
  ).rows[0].value;
  expect(claimed).toMatchObject({
    instanceId: f.instance,
    projectId: project,
    operatorId: owner.userId,
    revision: 0,
  });
  const actor = {
    id: claimed.id,
    approvalId: claimed.id,
    tenantId: owner.tenantId,
    userId: owner.userId,
    applicationExpiryLease: lease,
  };
  const context = (
    await withRetirementActor(runtime, actor, (client) =>
      client.query(
        "SELECT lzc_auth.retirement_execution_context($1,$2,1) AS value",
        [actor.id, claimed.retirementId],
      ),
    )
  ).rows[0].value;
  expect(context).toMatchObject({
    retirementId: claimed.retirementId,
    scopes: [],
    parentFolderIds: [],
  });
  expect(
    (
      await admin.query("SELECT lzc_auth.retirement_contract($1) AS id", [
        f.revision,
      ])
    ).rows[0].id,
  ).toBe(null);
  expect(
    (await admin.query("SELECT count(*)::integer AS n FROM lzc_auth.sessions"))
      .rows[0].n,
  ).toBe(sessionsBefore);
  await expect(
    withTenant(runtime, actor, (client) =>
      client.query("SELECT lzc_auth.retirement_execution_context($1,$2,1)", [
        actor.id,
        claimed.retirementId,
      ]),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  await expect(
    withRetirementActor(
      runtime,
      { ...actor, tenantId: outsider.tenantId, userId: outsider.userId },
      (client) =>
        client.query("SELECT lzc_auth.retirement_execution_context($1,$2,1)", [
          actor.id,
          claimed.retirementId,
        ]),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  await expect(
    withRetirementActor(runtime, actor, (client) =>
      client.query("SELECT lzc_auth.retirement_execution_context($1,$2,1)", [
        actor.id,
        randomUUID(),
      ]),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  await expect(
    withRetirementActor(runtime, actor, (client) =>
      client.query(
        "SELECT lzc_auth.retirement_execution_authorize($1,$2,NULL,$3)",
        [actor.id, claimed.retirementId, randomUUID()],
      ),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  await expect(
    runtime.query("SELECT * FROM lzc.application_expiry_authorities"),
  ).rejects.toMatchObject({ code: "42501" });
  await admin.query(
    "UPDATE lzc.application_expiry_authorities SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1",
    [actor.id],
  );
  await expect(
    withRetirementActor(runtime, actor, (client) =>
      client.query("SELECT lzc_auth.retirement_execution_context($1,$2,1)", [
        actor.id,
        claimed.retirementId,
      ]),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  const renewedLease = randomBytes(32).toString("base64url");
  expect(
    (
      await runtime.query(
        "SELECT lzc_auth.application_expiry_claim($1) AS value",
        [renewedLease],
      )
    ).rows[0].value.id,
  ).toBe(actor.id);
  const retry = () =>
    withTenant(runtime, owner, (c) =>
      c.query("SELECT lzc_auth.retry_application_expiry($1,$2,$3,0)", [
        owner.id,
        f.instance,
        claimed.retirementId,
      ]),
    );
  await expect(retry()).rejects.toMatchObject({ code: "55000" });
  await withRetirementActor(
    runtime,
    { ...actor, applicationExpiryLease: renewedLease },
    (c) =>
      c.query(
        "SELECT lzc_auth.application_expiry_preparation_failed($1,'scope-changed',false)",
        [actor.id],
      ),
  );
  expect(
    (
      await withTenant(runtime, owner, (c) =>
        c.query("SELECT lzc_auth.application_expiry_reason($1,$2) AS reason", [
          owner.id,
          f.instance,
        ]),
      )
    ).rows[0].reason,
  ).toBe("scope-changed");
  await retry();
  await expect(retry()).rejects.toMatchObject({ code: "55000" });
  const retried = await runtime.query(
    "SELECT lzc_auth.application_expiry_claim($1) AS value",
    [randomBytes(32).toString("base64url")],
  );
  expect(retried.rows[0].value).toMatchObject({
    id: actor.id,
    retirementId: claimed.retirementId,
    instanceId: f.instance,
  });
  const change = {
    expectedRevision: 0,
    deadline: new Date(Date.now() + 86400000).toISOString(),
    reason: "Training extended",
  };
  const increased = await withTenant(runtime, owner, (client) =>
    client.query(
      "SELECT lzc_auth.request_application_governance_increase($1,$2,$3,true) AS value",
      [owner.id, f.instance, change],
    ),
  );
  expect(increased.rows[0].value).toMatchObject({
    revision: 1,
    retirement: { id: null, status: "armed" },
  });
  expect(
    (
      await admin.query(
        "SELECT phase FROM lzc.platform_retirements WHERE id=$1",
        [claimed.retirementId],
      )
    ).rows[0].phase,
  ).toBe("CANCELLED");
  await expect(
    withRetirementActor(
      runtime,
      { ...actor, applicationExpiryLease: renewedLease },
      (client) =>
        client.query("SELECT lzc_auth.retirement_execution_context($1,$2,1)", [
          actor.id,
          claimed.retirementId,
        ]),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  expect(
    (
      await runtime.query(
        "SELECT lzc_auth.application_expiry_claim($1) AS value",
        [randomBytes(32).toString("base64url")],
      )
    ).rows[0].value,
  ).toBe(null);
});

it("reads an applied federated HTTP state without opening legacy backend credentials", async () => {
  const f = await standalonePlatform();
  const source = new RetirementStartSource(runtime, f.crypto, undefined);
  await expect(source.read(owner, f.stateKey)).rejects.toMatchObject({
    code: "legacy_state_migration_required",
  });
  const profile = randomUUID();
  const doc = { ...JSON.parse(f.document.toString("utf8")), outputs: {} };
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.credential_profiles(id,tenant_id,owner_user_id,name,service_account,key_id,state) VALUES($1,$2,$3,'Federated writer','retire@sa.stackit.cloud',NULL,'federation_pending')",
      [profile, owner.tenantId, owner.userId],
    );
    await admin.query(
      "UPDATE lzc.platform_states SET federated_http=true,ciphertext=$2 WHERE state_key=$1",
      [
        f.stateKey,
        f.crypto.encrypt(
          Buffer.from(JSON.stringify(doc)),
          owner.tenantId,
          f.stateKey,
          `state:${f.stateKey}`,
        ),
      ],
    );
    await admin.query(
      "UPDATE lzc.deployment_preparations SET manifest=manifest || jsonb_build_object('credential',jsonb_build_object('id',$2::text,'keyId','wif:'||$2::text)) WHERE id=$1",
      [f.preparation, profile],
    );
  });
  await expect(source.read(owner, f.stateKey)).resolves.toMatchObject({
    applyRunId: f.apply,
    folders: [f.folder],
  });
  await expect(source.read(outsider, f.stateKey)).rejects.toMatchObject({
    code: "42501",
  });
  const entry = await new Retirements(runtime, source).start(owner, {
    stateKey: f.stateKey,
    reason: "Retire the federated platform",
    confirmRetirement: true,
  });
  const custody = new ApplicationRetirementCustody(
    runtime,
    f.crypto,
    { retirementIdentity: vi.fn() },
    { stateProject: vi.fn() },
    [],
  );
  await expect(
    custody.open(owner, entry.id, undefined, true),
  ).resolves.toMatchObject({ platformProfileId: profile });
  await expect(custody.open(outsider, entry.id)).rejects.toBeDefined();
  const capture = new RetirementCapture(
    runtime,
    f.crypto,
    f.backends,
    undefined,
    undefined,
    true,
  );
  await expect(
    capture.capture(owner, entry.id, entry.generation),
  ).resolves.toMatchObject({ scopeCount: 1 });
  // The SaaS scheduler runs without a browser or tenant session.
  const grant = randomUUID(),
    approval = randomUUID();
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.retirement_control_grants(id,retirement_id,generation,operator_id,issuer_session_id,credential_profile_id,credential_version,credential_key_id,cleanup_project_id,witness_ciphertext) VALUES($1,$2,$3,$4,$5,$6,1,$7,$8,$9)",
      [
        grant,
        entry.id,
        entry.generation,
        owner.userId,
        owner.id,
        profile,
        `wif:${profile}`,
        randomUUID(),
        Buffer.alloc(29),
      ],
    );
    await admin.query(
      "INSERT INTO lzc.retirement_automations(id,retirement_id,tenant_id,organization_id,generation,operator_id,approval_session_id,control_grant_id,snapshot,snapshot_sha256) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'{}',$9)",
      [
        approval,
        entry.id,
        owner.tenantId,
        entry.organizationId,
        entry.generation,
        owner.userId,
        owner.id,
        grant,
        "0".repeat(64),
      ],
    );
  });
  await expect(
    runtime.query(
      "SELECT lzc_auth.retirement_platform_profile_for_tenant($1,$2)",
      [entry.id, owner.tenantId],
    ),
  ).rejects.toMatchObject({ code: "42501" });
  const claim = async () =>
    (
      await runtime.query(
        "SELECT lzc_auth.federated_retirement_automation_claim($1) AS value",
        ["a".repeat(43)],
      )
    ).rows[0].value;
  for (const mismatch of [
    "credential_profile_id='" + randomUUID() + "'",
    "generation=generation+1",
  ]) {
    await imported(async () => {
      await admin.query(
        `UPDATE lzc.retirement_control_grants SET ${mismatch} WHERE id=$1`,
        [grant],
      );
    });
    expect(await claim()).toBeNull();
    await imported(async () => {
      await admin.query(
        "UPDATE lzc.retirement_control_grants SET credential_profile_id=$2,generation=$3 WHERE id=$1",
        [grant, profile, entry.generation],
      );
    });
  }
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET federated_http=false WHERE state_key=$1",
      [f.stateKey],
    );
  });
  await expect(custody.open(owner, entry.id)).rejects.toBeDefined();
  expect(await claim()).toBeNull();
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET federated_http=true WHERE state_key=$1",
      [f.stateKey],
    );
  });
  expect(await claim()).toMatchObject({
    id: approval,
    retirement_id: entry.id,
  });
  expect(await claim()).toBeNull();
  // A federated platform's policy relay uses the applied writer profile, not
  // the obsolete stored-key predicate. Exercise the real SQL/RLS and envelope.
  const relayScope = randomUUID(),
    relayJob = randomUUID();
  const relayTicket = randomBytes(32).toString("base64url");
  const relayHash = createHash("sha256")
    .update(relayTicket)
    .digest("base64url");
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.retirement_execution_scopes(id,retirement_id,inventory_id,scope_key,stage,current_state_ciphertext,current_state_sha256,created_by) SELECT $1,retirement_id,id,scope_key,'private_workloads',state_ciphertext,state_sha256,$3 FROM lzc.retirement_inventories WHERE retirement_id=$2 AND scope_key=$4",
      [relayScope, entry.id, owner.userId, f.stateKey],
    );
    await admin.query(
      "UPDATE lzc.retirement_automations SET snapshot=jsonb_build_object('scopes',jsonb_build_array(jsonb_build_object('id',$2::text))),status='planning' WHERE id=$1",
      [approval, relayScope],
    );
    await admin.query(
      "INSERT INTO lzc.retirement_jobs(id,retirement_id,scope_id,tenant_id,generation,operator_id,issuer_session_id,control_grant_id,operation,phase,source_revision,provider_lock_sha256,variables_sha256,binding_sha256,input_ciphertext,state_version,before_state_ciphertext,ticket_hash,status,input_claimed_at,automation_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'plan','private_workloads',$9,$10,$10,$10,$11,1,$11,$12,'initializing',now(),$7)",
      [
        relayJob,
        entry.id,
        relayScope,
        owner.tenantId,
        entry.generation,
        owner.userId,
        approval,
        grant,
        "a".repeat(40),
        "b".repeat(64),
        Buffer.alloc(29),
        relayHash,
      ],
    );
  });
  try {
    const inventory = retirementInventory(doc);
    const template = {
      id: relayJob,
      operation: "plan",
      retirementId: entry.id,
      generation: entry.generation,
      scopeId: relayScope,
      phase: "private_workloads",
      sourceRevision: "a".repeat(40),
      providerLockSha256: "b".repeat(64),
      variables: {},
      variablesSha256: "b".repeat(64),
      baseline: inventory,
      before: inventory,
      beforeStateSha256: createHash("sha256")
        .update(JSON.stringify(doc))
        .digest("hex"),
      protectedServiceAccount: "retire@sa.stackit.cloud",
      protectedProjectIds: [randomUUID()],
      firewallAccess: {
        version: 1,
        policyEndpoint: "https://198.51.100.10",
        policyPeers: ["https://198.51.100.11"],
      },
    };
    await imported(async () => {
      await admin.query(
        "UPDATE lzc.retirement_jobs SET input_ciphertext=$2 WHERE id=$1",
        [
          relayJob,
          f.crypto.encrypt(
            Buffer.from(JSON.stringify(template)),
            owner.tenantId,
            entry.id,
            `retirement-job:${relayJob}:input`,
          ),
        ],
      );
    });
    const browserExecution = new RetirementExecution(
      runtime,
      f.crypto,
      { verifyForPreparation: vi.fn() },
      { get: vi.fn(), put: vi.fn(), remove: vi.fn() },
      { control: vi.fn(), targets: vi.fn(), folderChildren: vi.fn() },
      [randomUUID()],
      {
        retirementEnabled: true,
        supportsRetirement: () => true,
        supportsArtifact: () => true,
        preview: vi.fn(),
        isStopped: async () => true,
        start: vi.fn(),
        remove: vi.fn(),
      },
      "https://configurator.example.test",
      true,
      undefined,
      custody,
    );
    const relay = new FirewallRelay(runtime, undefined, f.crypto, true);
    const actor = {
      ...owner,
      id: approval,
      approvalId: approval,
      runnerTicket: relayHash,
    };
    const receiver = await FirewallRunAccessReceiver.create(
      relayJob,
      new Date(Date.now() + 60000).toISOString(),
    );
    await expect(
      relay.register(
        { ...actor, runnerTicket: "f".repeat(43) },
        relayJob,
        receiver.challenge,
      ),
    ).rejects.toThrow();
    await relay.register(actor, relayJob, receiver.challenge);
    await expect(
      browserExecution.firewallReview(owner, entry.id, relayJob),
    ).resolves.toMatchObject({ challenge: receiver.challenge });
    await expect(
      browserExecution.firewallReview(owner, entry.id, relayJob, true),
    ).resolves.toEqual({ requests: [] });
    await expect(
      browserExecution.firewallReview(outsider, entry.id, relayJob),
    ).rejects.toThrow();
    await expect(
      browserExecution.firewallReview(owner, entry.id, randomUUID()),
    ).rejects.toThrow();
    await expect(custody.open(owner, entry.id, relayJob)).rejects.toThrow();
    await expect(
      custody.open(actor, entry.id, relayJob),
    ).resolves.toMatchObject({ platformProfileId: profile });
    await expect(relay.challenge(owner, relayJob)).resolves.toEqual(
      receiver.challenge,
    );
    await expect(relay.challenge(outsider, relayJob)).rejects.toThrow();
    for (const mismatch of [
      "credential_profile_id='" + randomUUID() + "'",
      "credential_version=2",
      "credential_key_id='wif:" + randomUUID() + "'",
      "generation=generation+1",
    ]) {
      await imported(async () => {
        await admin.query(
          `UPDATE lzc.retirement_control_grants SET ${mismatch} WHERE id=$1`,
          [grant],
        );
      });
      await expect(relay.challenge(owner, relayJob)).rejects.toThrow();
      await imported(async () => {
        await admin.query(
          "UPDATE lzc.retirement_control_grants SET credential_profile_id=$2,credential_version=1,credential_key_id=$3,generation=$4 WHERE id=$1",
          [grant, profile, `wif:${profile}`, entry.generation],
        );
      });
    }
    await imported(async () => {
      await admin.query(
        "UPDATE lzc.platform_states SET federated_http=false WHERE state_key=$1",
        [f.stateKey],
      );
    });
    await expect(relay.challenge(owner, relayJob)).rejects.toThrow();
    await imported(async () => {
      await admin.query(
        "UPDATE lzc.platform_states SET federated_http=true WHERE state_key=$1",
        [f.stateKey],
      );
    });
    const access = {
      administration: {
        username: "fixture-admin",
        password: "federated-retirement-relay-only-secret",
      },
      carpPasswords: {},
      certificates: [],
    };
    const sealed = await sealFirewallRunAccess(receiver.challenge, access);
    await expect(
      browserExecution.provideFirewallInput(
        outsider,
        entry.id,
        relayJob,
        sealed,
      ),
    ).rejects.toThrow();
    await browserExecution.provideFirewallInput(
      owner,
      entry.id,
      relayJob,
      sealed,
    );
    const stored = (
      await admin.query(
        "SELECT sealed_payload FROM lzc.retirement_ephemeral_firewall_inputs WHERE run_id=$1",
        [relayJob],
      )
    ).rows[0].sealed_payload;
    expect(stored.toString("utf8")).not.toContain(
      access.administration.password,
    );
    const delivered = await relay.consume(
      actor,
      relayJob,
      receiver.challenge.id,
    );
    if (!delivered) throw Error("Missing sealed federated relay input");
    expect(await receiver.open(delivered)).toEqual(access);
    await expect(
      relay.consume(actor, relayJob, receiver.challenge.id),
    ).rejects.toThrow();
    await imported(async () => {
      await admin.query(
        "UPDATE lzc.retirement_jobs SET stopped_at=now() WHERE id=$1",
        [relayJob],
      );
    });
    await expect(relay.challenge(owner, relayJob)).rejects.toThrow();
    await runtime.query("SELECT lzc_auth.cleanup_ephemeral_firewall_inputs()");
    expect(
      (
        await admin.query(
          "SELECT count(*)::int AS n FROM lzc.retirement_ephemeral_firewall_inputs WHERE run_id=$1",
          [relayJob],
        )
      ).rows[0].n,
    ).toBe(0);
  } finally {
    await imported(async () => {
      await admin.query("DELETE FROM lzc.retirement_jobs WHERE id=$1", [
        relayJob,
      ]);
      await admin.query(
        "DELETE FROM lzc.retirement_execution_scopes WHERE id=$1",
        [relayScope],
      );
    });
  }
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.retirement_automations SET status='revoked' WHERE id=$1",
      [approval],
    );
  });
});

it("retires an applied platform without Application binding or contract outputs and freezes its native folders", async () => {
  const f = await standalonePlatform();
  expect(
    (await f.retirements.candidates(owner)).some(
      (c) => c.stateKey === f.stateKey,
    ),
  ).toBe(true);
  await expect(f.source.read(outsider, f.stateKey)).rejects.toMatchObject({
    code: "42501",
  });
  const entry = await f.retirements.start(owner, {
    stateKey: f.stateKey,
    reason: "Platform-only retirement",
    confirmRetirement: true,
  });
  expect(entry.applications).toEqual([]);
  expect(
    (await f.retirements.candidates(owner)).some(
      (c) => c.stateKey === f.stateKey,
    ),
  ).toBe(false);
  expect(
    (
      await admin.query(
        "SELECT identity FROM lzc.retirement_scopes WHERE retirement_id=$1 AND kind='parent'",
        [entry.id],
      )
    ).rows,
  ).toEqual([{ identity: f.folder }]);
  await expect(
    admin.query(
      "INSERT INTO lzc.application_platform_contracts(revision,tenant_id,organization_id,approved_by,credential_profile_id,credential_version,credential_key_id,credential_checked_at,document) SELECT $1,id,organization_id,$2,$3,1,'fixture',now(),$4 FROM lzc.tenants WHERE id=$5",
      [
        randomUUID(),
        owner.userId,
        randomUUID(),
        { targets: { public: { folder_id: f.folder } } },
        owner.tenantId,
      ],
    ),
  ).rejects.toMatchObject({ message: "retirement_admission_closed" });
  expect(
    await new RetirementCapture(runtime, f.crypto, f.backends).capture(
      owner,
      entry.id,
      entry.generation,
    ),
  ).toMatchObject({ scopeCount: 1 });
  expect(
    (
      await admin.query(
        "SELECT count(*)::int count FROM lzc.application_platform_sources WHERE state_key=$1",
        [f.stateKey],
      )
    ).rows[0].count,
  ).toBe(0);
});

it("accepts a verified completed S3 migration marker but rejects unproven or mismatched migrations", async () => {
  const f = await standalonePlatform(),
    backend = randomUUID();
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.state_backends(id,tenant_id,descriptor,identity_sha256,credentials_ciphertext) VALUES($1,$2,'{}',$3,$4)",
      [backend, owner.tenantId, randomUUID(), Buffer.alloc(29)],
    );
    await admin.query(
      "UPDATE lzc.platform_states SET backend_id=$2,pending_backend_id=$2,migration_run_id=$3,migration_version=0,migration_sha256=$4,ciphertext=NULL,remote_identity=$4 WHERE state_key=$1",
      [f.stateKey, backend, f.apply, "a".repeat(64)],
    );
  });
  const runner = vi
    .spyOn(f.backends, "runner")
    .mockResolvedValue({} as Awaited<ReturnType<Backends["runner"]>>);
  const remote = vi
    .spyOn(f.backends, "current")
    .mockResolvedValue({ bytes: f.document, identity: "version-1" } as Awaited<
      ReturnType<Backends["current"]>
    >);
  const entry = await f.retirements.start(owner, {
    stateKey: f.stateKey,
    reason: "Completed migration",
    confirmRetirement: true,
  });
  expect(runner).toHaveBeenCalledWith(expect.anything(), owner, backend);
  expect(remote).toHaveBeenCalledTimes(2);
  expect(
    await new RetirementCapture(runtime, f.crypto, f.backends).capture(
      owner,
      entry.id,
      entry.generation,
    ),
  ).toMatchObject({ scopeCount: 1 });
  const context = () =>
    withTenant(
      runtime,
      owner,
      async (client) =>
        (
          await client.query(
            "SELECT lzc_auth.retirement_capture_context($1,$2,$3) AS value",
            [owner.id, entry.id, entry.generation],
          )
        ).rows[0].value,
    );
  expect((await context()).root.backendId).toBe(backend);
  runner.mockRestore();
  remote.mockRestore();
  await imported(() =>
    admin
      .query(
        "UPDATE lzc.platform_states SET migration_sha256=NULL WHERE state_key=$1",
        [f.stateKey],
      )
      .then(() => {}),
  );
  await expect(context()).rejects.toMatchObject({
    message: "retirement_state_unavailable",
  });
  await imported(() =>
    admin
      .query(
        "UPDATE lzc.platform_states SET migration_sha256=$2,pending_backend_id=NULL WHERE state_key=$1",
        [f.stateKey, "a".repeat(64)],
      )
      .then(() => {}),
  );
  await expect(context()).rejects.toMatchObject({
    message: "retirement_state_unavailable",
  });
});

it("excludes failed, stale and locked Applies and revalidates the State after the server-side read", async () => {
  const f = await standalonePlatform();
  for (const change of ["status='failed'", "applied_state_version=2"]) {
    await imported(() =>
      admin
        .query(`UPDATE lzc.plan_runs SET ${change} WHERE id=$1`, [f.apply])
        .then(() => {}),
    );
    expect(
      (await f.retirements.candidates(owner)).some(
        (c) => c.stateKey === f.stateKey,
      ),
    ).toBe(false);
    await expect(f.source.read(owner, f.stateKey)).rejects.toMatchObject({
      message: "retirement_state_unavailable",
    });
    await imported(() =>
      admin
        .query(
          "UPDATE lzc.plan_runs SET status='succeeded',applied_state_version=1 WHERE id=$1",
          [f.apply],
        )
        .then(() => {}),
    );
  }
  await imported(() =>
    admin
      .query(
        "UPDATE lzc.platform_states SET lock_run_id=$2,lock_id='held' WHERE state_key=$1",
        [f.stateKey, f.apply],
      )
      .then(() => {}),
  );
  expect(
    (await f.retirements.candidates(owner)).some(
      (c) => c.stateKey === f.stateKey,
    ),
  ).toBe(false);
  await imported(() =>
    admin
      .query(
        "UPDATE lzc.platform_states SET lock_run_id=NULL,lock_id=NULL WHERE state_key=$1",
        [f.stateKey],
      )
      .then(() => {}),
  );
  const racing = new Retirements(runtime, {
    read: async (session, key) => {
      const result = await f.source.read(session, key);
      await imported(() =>
        admin
          .query(
            "UPDATE lzc.platform_states SET version=2 WHERE state_key=$1",
            [key],
          )
          .then(() => {}),
      );
      return result;
    },
  });
  await expect(
    racing.start(owner, {
      stateKey: f.stateKey,
      reason: "Racing writer",
      confirmRetirement: true,
    }),
  ).rejects.toMatchObject({ message: "retirement_state_unavailable" });
  expect(
    (
      await admin.query(
        "SELECT count(*)::int count FROM lzc.platform_retirements WHERE state_key=$1",
        [f.stateKey],
      )
    ).rows[0].count,
  ).toBe(0);
});
it("persists scope, seven-day notice and recipient; does not expose another workspace", async () => {
  const f = await fixture(),
    before = Date.now();
  const r = await service.start(owner, {
    stateKey: f.stateKey,
    reason: "Test",
    confirmRetirement: true,
  });
  expect(r.phase).toBe("RETIRING");
  expect(Date.parse(r.notBefore) - before).toBeGreaterThan(6.99 * 86400000);
  expect(r.applications).toEqual([
    {
      id: f.instance,
      name: "Disposable application",
      requestedBy: owner.userId,
    },
  ]);
  expect(
    (
      await admin.query(
        "SELECT count(*)::int count FROM lzc_auth.notifications WHERE event_key LIKE $1 AND kind='retirement-announced'",
        [`${r.id}:%`],
      )
    ).rows[0].count,
  ).toBe(1);
  const scheduled = await service.change(owner, r.id, {
    generation: r.generation,
    action: "reschedule",
    notBefore: new Date(Date.now() + 2 * 86400000).toISOString(),
  });
  expect(scheduled.generation).toBe(r.generation + 1);
  expect(Date.parse(scheduled.notBefore) - Date.now()).toBeLessThanOrEqual(
    2 * 86400000,
  );
  expect(
    (
      await admin.query(
        "SELECT count(*)::int count FROM lzc_auth.notifications WHERE event_key LIKE $1 AND kind='retirement-announced'",
        [`${r.id}:%`],
      )
    ).rows[0].count,
  ).toBe(2);
  await expect(
    service.change(owner, r.id, { generation: r.generation, action: "pause" }),
  ).rejects.toMatchObject({ code: "40001" });
  expect(await service.list(outsider)).toEqual([]);
  await expect(
    service.start(outsider, {
      stateKey: f.stateKey,
      reason: "Foreign",
      confirmRetirement: true,
    }),
  ).rejects.toMatchObject({ code: "42501" });
});
it("blocks new orders and platform jobs in SQL, without losing readable retirement records", async () => {
  const f = await fixture();
  await service.start(owner, {
    stateKey: f.stateKey,
    reason: "Freeze",
    confirmRetirement: true,
  });
  await expect(
    withTenant(runtime, owner, (c) =>
      c.query(
        "INSERT INTO lzc.application_instances(id,tenant_id,version_id,requested_by,idempotency_key,name,parameters,resolved_settings,qualification_blockers) VALUES($1,$2,$3,$4,$5,'New order','{}','{}',jsonb_build_array('fixture'))",
        [randomUUID(), owner.tenantId, f.version, owner.userId, randomUUID()],
      ),
    ),
  ).rejects.toMatchObject({ message: "retirement_admission_closed" });
  await expect(
    withTenant(runtime, owner, (c) =>
      c.query(
        "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,mode,state_key,state_version) VALUES($1,$2,$3,$4,$5,'platform-plan',$6,1)",
        [
          randomUUID(),
          owner.tenantId,
          owner.userId,
          f.preparation,
          randomUUID(),
          f.stateKey,
        ],
      ),
    ),
  ).rejects.toMatchObject({ message: "retirement_admission_closed" });
  expect(
    (await service.list(owner)).some((r) => r.stateKey === f.stateKey),
  ).toBe(true);
});
it("rejects stale generation and cancels only an undisturbed non-destructive retirement", async () => {
  const f = await fixture();
  let r = await service.start(owner, {
    stateKey: f.stateKey,
    reason: "Pause",
    confirmRetirement: true,
  });
  const original = r.generation;
  r = await service.change(owner, r.id, {
    generation: r.generation,
    action: "pause",
  });
  expect(r.phase).toBe("PAUSED");
  await expect(
    service.change(owner, r.id, { generation: original, action: "resume" }),
  ).rejects.toMatchObject({ message: "retirement_changed" });
  r = await service.change(owner, r.id, {
    generation: r.generation,
    action: "resume",
  });
  expect(r.phase).toBe("RETIRING");
  r = await service.change(owner, r.id, {
    generation: r.generation,
    action: "cancel",
  });
  expect(r.phase).toBe("CANCELLED");
});

it("blocks an old unclaimed Platform ticket and leaves the retirement draining until its runner outcome is reconciled", async () => {
  const f = await fixture(),
    run = randomUUID();
  await admin.query(
    "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,mode,state_key,state_version) VALUES($1,$2,$3,$4,$5,'platform-plan',$6,1)",
    [
      run,
      owner.tenantId,
      owner.userId,
      f.preparation,
      randomUUID(),
      f.stateKey,
    ],
  );
  let r = await service.start(owner, {
    stateKey: f.stateKey,
    reason: "Drain stale ticket",
    confirmRetirement: true,
  });
  await expect(
    withTenant(runtime, owner, (c) =>
      c.query(
        "UPDATE lzc.plan_runs SET input_claimed=true,status='initializing' WHERE id=$1",
        [run],
      ),
    ),
  ).rejects.toMatchObject({ message: "retirement_admission_closed" });
  r = await service.change(owner, r.id, {
    generation: r.generation,
    action: "inspect",
  });
  expect(r.phase).toBe("DRAINING");
  expect(r.blockers).toContain("retirement-platform-writer-unresolved");
  await expect(
    service.change(owner, r.id, { generation: r.generation, action: "cancel" }),
  ).rejects.toMatchObject({ message: "retirement_transition_unavailable" });
});

it("refuses a fresh imported contract for a captured folder, even without source provenance", async () => {
  const f = await fixture();
  await service.start(owner, {
    stateKey: f.stateKey,
    reason: "No import bypass",
    confirmRetirement: true,
  });
  const revision = randomUUID(),
    org = (
      await admin.query("SELECT organization_id FROM lzc.tenants WHERE id=$1", [
        owner.tenantId,
      ])
    ).rows[0].organization_id;
  await expect(
    withTenant(runtime, owner, (c) =>
      c.query(
        "INSERT INTO lzc.application_platform_contracts(revision,tenant_id,organization_id,approved_by,credential_profile_id,credential_version,credential_key_id,credential_checked_at,document) VALUES($1,$2,$3,$4,$5,1,'fixture',now(),$6)",
        [
          revision,
          owner.tenantId,
          org,
          owner.userId,
          randomUUID(),
          {
            tenant_id: owner.tenantId,
            revision,
            organization_id: org,
            targets: { renamed: { folder_id: f.folder } },
          },
        ],
      ),
    ),
  ).rejects.toMatchObject({ message: "retirement_admission_closed" });
});

it("refuses to merge two distinct States with the same exported folder into one retirement", async () => {
  const f = await fixture(),
    other = await fixture();
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.application_platform_contracts SET document=jsonb_set(document,'{targets,public,folder_id}',to_jsonb($2::text)) WHERE revision=$1",
      [other.revision, f.folder],
    );
  });
  await expect(
    service.start(owner, {
      stateKey: f.stateKey,
      reason: "Ambiguous ownership",
      confirmRetirement: true,
    }),
  ).rejects.toMatchObject({
    message: "retirement_shared_scope_requires_review",
  });
});

it("keeps the inbox notice after order archive and preserves an explicit email opt-out", async () => {
  const f = await fixture();
  await runtime.query(
    "SELECT lzc_auth.notification_preferences($1,$2,'en','{}'::text[])",
    [owner.id, owner.tenantId],
  );
  const r = await service.start(owner, {
    stateKey: f.stateKey,
    reason: "Retained notice",
    confirmRetirement: true,
  });
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.application_order_deletions(instance_id,tenant_id,deleted_by) VALUES($1,$2,$3)",
      [f.instance, owner.tenantId, owner.userId],
    );
  });
  const value = (
    await runtime.query("SELECT lzc_auth.notification_list($1,$2) AS value", [
      owner.id,
      owner.tenantId,
    ])
  ).rows[0].value;
  expect(
    value.items.some(
      (n: { kind: string; resourceId: string }) =>
        n.kind === "retirement-announced" && n.resourceId === r.id,
    ),
  ).toBe(true);
  const prefs = (
    await runtime.query(
      "SELECT lzc_auth.notification_preferences($1,$2) AS value",
      [owner.id, owner.tenantId],
    )
  ).rows[0].value;
  expect(prefs.emailTopics).toEqual([]);
});

it("does not invalidate a current generation merely by inspecting status", async () => {
  const f = await fixture();
  const r = await service.start(owner, {
    stateKey: f.stateKey,
    reason: "Read status",
    confirmRetirement: true,
  });
  const inspected = await service.change(owner, r.id, {
    generation: r.generation,
    action: "inspect",
  });
  expect(inspected.generation).toBe(r.generation);
});
it("keeps pre-retirement Application plans unusable after cancellation, including new Apply children and late credential release", async () => {
  const f = await fixture(),
    plan = randomUUID();
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.application_jobs(id,tenant_id,instance_id,owner_user_id,issuer_session_id,idempotency_key,operation,inputs,binding_sha256,expires_at) VALUES($1,$2,$3,$4,$5,$6,'plan',$7,$8,now()+interval '20 minutes')",
      [
        plan,
        owner.tenantId,
        f.instance,
        owner.userId,
        owner.id,
        randomUUID(),
        { purpose: "destroy" },
        "a".repeat(64),
      ],
    );
  });
  let r = await service.start(owner, {
    stateKey: f.stateKey,
    reason: "Invalidate old plans",
    confirmRetirement: true,
  });
  r = await service.change(owner, r.id, {
    generation: r.generation,
    action: "cancel",
  });
  expect(r.phase).toBe("CANCELLED");
  await expect(
    withTenant(runtime, owner, (c) =>
      c.query("SELECT lzc_auth.assert_retirement_job_release($1)", [plan]),
    ),
  ).rejects.toMatchObject({ message: "retirement_admission_closed" });
  await expect(
    withTenant(runtime, owner, (c) =>
      c.query(
        "INSERT INTO lzc.application_jobs(id,tenant_id,instance_id,owner_user_id,issuer_session_id,idempotency_key,operation,inputs,binding_sha256,expires_at,plan_id,artifact_sha256) VALUES($1,$2,$3,$4,$5,$6,'apply',$7,$8,now()+interval '20 minutes',$9,$8)",
        [
          randomUUID(),
          owner.tenantId,
          f.instance,
          owner.userId,
          owner.id,
          randomUUID(),
          { purpose: "destroy" },
          "a".repeat(64),
          plan,
        ],
      ),
    ),
  ).rejects.toMatchObject({ message: "retirement_admission_closed" });
});

it("orders the freeze against final Plan admission without deadlocking a State row already locked by that Plan", async () => {
  const f = await fixture(),
    client = await runtime.connect();
  let pending: ReturnType<typeof service.start> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT set_config('lzc.user_id',$1,true),set_config('lzc.tenant_id',$2,true)",
      [owner.userId, owner.tenantId],
    );
    await client.query(
      "SELECT * FROM lzc.platform_states WHERE state_key=$1 FOR UPDATE",
      [f.stateKey],
    );
    pending = service.start(owner, {
      stateKey: f.stateKey,
      reason: "Concurrent final admission",
      confirmRetirement: true,
    });
    const r = await Promise.race([
      pending,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Retirement waited on the Plan State lock")),
          3000,
        );
      }),
    ]);
    expect(r.phase).toBe("RETIRING");
    await expect(
      client.query(
        "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,mode,state_key,state_version) VALUES($1,$2,$3,$4,$5,'platform-plan',$6,1)",
        [
          randomUUID(),
          owner.tenantId,
          owner.userId,
          f.preparation,
          randomUUID(),
          f.stateKey,
        ],
      ),
    ).rejects.toMatchObject({ message: "retirement_admission_closed" });
  } finally {
    if (timer) clearTimeout(timer);
    await client.query("ROLLBACK");
    client.release();
    if (pending) await pending;
  }
});

it("captures an encrypted same-State inventory without granting execution, and keeps requester attribution", async () => {
  const scope = await fixture();
  const crypto = new ArtifactCrypto(randomBytes(32).toString("base64"));
  const document = Buffer.from(
    JSON.stringify({
      version: 4,
      lineage: randomUUID(),
      serial: 3,
      resources: [
        {
          module: "module.management",
          mode: "managed",
          type: "stackit_resourcemanager_project",
          name: "this",
          provider: 'provider["registry.opentofu.org/stackitcloud/stackit"]',
          instances: [
            {
              attributes: {
                project_id: randomUUID(),
                private_value: "PRIVATE_STATE_SENTINEL",
              },
            },
          ],
        },
      ],
    }),
  );
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET ciphertext=$2,stable_aad=true WHERE state_key=$1",
      [
        scope.stateKey,
        crypto.encrypt(
          document,
          owner.tenantId,
          scope.stateKey,
          `state:${scope.stateKey}`,
        ),
      ],
    );
    await admin.query(
      "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,status,mode,operation,plan_id,artifact_sha256,state_key,state_version,applied_state_version,cleaned,finished_at) VALUES($1,$2,$3,$4,$5,'succeeded','platform-apply','apply',$6,$7,$8,1,1,true,now())",
      [
        randomUUID(),
        owner.tenantId,
        owner.userId,
        scope.preparation,
        randomUUID(),
        scope.run,
        "a".repeat(64),
        scope.stateKey,
      ],
    );
  });
  const entry = await service.start(owner, {
    stateKey: scope.stateKey,
    reason: "Capture qualification",
    confirmRetirement: true,
  });
  const capture = new RetirementCapture(
    runtime,
    crypto,
    new Backends(runtime, crypto),
  );
  await expect(
    capture.capture(outsider, entry.id, entry.generation),
  ).rejects.toMatchObject({ code: "42501" });
  expect(await capture.capture(owner, entry.id, entry.generation)).toEqual({
    retirementId: entry.id,
    generation: entry.generation,
    scopeCount: 1,
  });
  await capture.capture(owner, entry.id, entry.generation);
  const rows = await admin.query(
    "SELECT * FROM lzc.retirement_inventories WHERE retirement_id=$1",
    [entry.id],
  );
  expect(rows.rowCount).toBe(1);
  const row = rows.rows[0];
  expect(row.captured_by).toBe(owner.userId);
  expect(row.instance_id).toBeNull();
  for (const key of [
    "state_ciphertext",
    "inventory_ciphertext",
    "source_ciphertext",
  ])
    expect(row[key].toString()).not.toContain("PRIVATE_STATE_SENTINEL");
  const aad = `retirement:${entry.id}:${entry.generation}:${scope.stateKey}`;
  expect(
    crypto.decrypt(
      row.state_ciphertext,
      owner.tenantId,
      entry.id,
      `${aad}:state`,
    ),
  ).toEqual(document);
  expect(
    crypto
      .decrypt(
        row.inventory_ciphertext,
        owner.tenantId,
        entry.id,
        `${aad}:inventory`,
      )
      .toString(),
  ).not.toContain("PRIVATE_STATE_SENTINEL");
  await expect(
    withTenant(runtime, owner, (client) =>
      client.query(
        "DELETE FROM lzc.retirement_inventories WHERE retirement_id=$1",
        [entry.id],
      ),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  await service.change(owner, entry.id, {
    generation: entry.generation,
    action: "pause",
  });
  await expect(
    capture.capture(owner, entry.id, entry.generation),
  ).rejects.toMatchObject({ code: "40001" });
  expect(
    (await service.list(owner)).find((r) => r.id === entry.id)?.phase,
  ).toBe("PAUSED");
});

it("transfers only a captured same-State scope to independent encrypted custody and keeps the old factory fenced", async () => {
  const scope = await fixture(),
    crypto = new ArtifactCrypto(randomBytes(32).toString("base64")),
    profile = randomUUID(),
    project = randomUUID(),
    control = randomUUID(),
    subject = randomUUID();
  const org = (
    await admin.query("SELECT organization_id FROM lzc.tenants WHERE id=$1", [
      owner.tenantId,
    ])
  ).rows[0].organization_id;
  const applicationProject = randomUUID(),
    applicationBackend = randomUUID(),
    applicationPlan = randomUUID(),
    applicationApply = randomUUID();
  const applicationDocument = Buffer.from(
    JSON.stringify({
      version: 4,
      lineage: randomUUID(),
      serial: 1,
      resources: [
        {
          mode: "managed",
          type: "terraform_data",
          name: "contract",
          provider: 'provider["terraform.io/builtin/terraform"]',
          instances: [
            {
              attributes: {
                id: randomUUID(),
                input: { secret: "not-public" },
                output: { secret: "not-public" },
              },
            },
          ],
        },
        {
          mode: "managed",
          type: "stackit_resourcemanager_project",
          name: "this",
          provider: 'provider["registry.opentofu.org/stackitcloud/stackit"]',
          module: "module.application",
          instances: [{ attributes: { project_id: applicationProject } }],
        },
      ],
    }),
  );
  const applicationDescriptor = {
    useLockfile: true,
    bucket: "retirement-fixture",
    key: `applications/${owner.tenantId}/${scope.instance}/terraform.tfstate`,
    region: "eu01",
    endpoint: "https://object.storage.eu01.onstackit.cloud",
  };
  const document = Buffer.from(
    JSON.stringify({
      version: 4,
      lineage: randomUUID(),
      serial: 1,
      resources: [
        {
          module: "module.governance",
          mode: "managed",
          type: "stackit_resourcemanager_folder",
          name: "this",
          provider: 'provider["registry.opentofu.org/stackitcloud/stackit"]',
          instances: [
            { index_key: "platform", attributes: { folder_id: scope.folder } },
          ],
        },
        {
          module: "module.management",
          mode: "managed",
          type: "stackit_resourcemanager_project",
          name: "this",
          provider: 'provider["registry.opentofu.org/stackitcloud/stackit"]',
          instances: [{ attributes: { project_id: project } }],
        },
        {
          module: "module.management",
          mode: "managed",
          type: "stackit_objectstorage_bucket",
          name: "tfstate",
          provider: 'provider["registry.opentofu.org/stackitcloud/stackit"]',
          instances: [
            {
              attributes: {
                id: `${project},eu01,fixture-state-bucket`,
                project_id: project,
                name: "fixture-state-bucket",
              },
            },
          ],
        },
      ],
    }),
  );
  const key = parseServiceAccountKey({
    projectId: control,
    credentials: {
      kid: "handoff-fixture-key",
      iss: "handoff-fixture@sa.stackit.cloud",
      sub: subject,
      aud: "https://accounts.stackit.cloud",
      privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 })
        .privateKey.export({ type: "pkcs8", format: "pem" })
        .toString(),
    },
  });
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET ciphertext=$2,stable_aad=true WHERE state_key=$1",
      [
        scope.stateKey,
        crypto.encrypt(
          document,
          owner.tenantId,
          scope.stateKey,
          `state:${scope.stateKey}`,
        ),
      ],
    );
    await admin.query(
      "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,status,mode,operation,plan_id,artifact_sha256,state_key,state_version,applied_state_version,cleaned,finished_at) VALUES($1,$2,$3,$4,$5,'succeeded','platform-apply','apply',$6,$7,$8,1,1,true,now())",
      [
        randomUUID(),
        owner.tenantId,
        owner.userId,
        scope.preparation,
        randomUUID(),
        scope.run,
        "a".repeat(64),
        scope.stateKey,
      ],
    );
    await admin.query(
      "INSERT INTO lzc.credential_profiles(id,tenant_id,owner_user_id,name,service_account,key_id,state) VALUES($1,$2,$3,'Cleanup fixture',$4,$5,'stored')",
      [
        profile,
        owner.tenantId,
        owner.userId,
        key.credentials.iss,
        key.credentials.kid,
      ],
    );
  });
  let configuration = createEditorConfiguration("standalone", randomUUID());
  configuration = editCommonInput(configuration, "organization_id", org);
  configuration = editCommonInput(configuration, "rm_folders", {
    platform: {
      name: "retirement-fixture",
      description: null,
      owner_emails: [],
      reader_emails: [],
    },
  });
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.deployment_preparations SET manifest=$2 WHERE id=$1",
      [
        scope.preparation,
        {
          organization: { id: org },
          accelerator: { commit: "a".repeat(40) },
          configuration,
        },
      ],
    );
  });
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.application_instances SET requested_by=$2 WHERE id=$1",
      [scope.instance, outsider.userId],
    );
    await admin.query(
      "INSERT INTO lzc.state_backends(id,tenant_id,descriptor,identity_sha256,credentials_ciphertext) VALUES($1,$2,$3,$4,$5)",
      [
        applicationBackend,
        owner.tenantId,
        applicationDescriptor,
        "b".repeat(64),
        crypto.encrypt(
          Buffer.from(
            JSON.stringify({
              accessKeyId: "fixture-access",
              secretAccessKey: "fixture-secret",
            }),
          ),
          owner.tenantId,
          applicationBackend,
          `backend:${applicationBackend}`,
        ),
      ],
    );
    const inputs = {
      acceleratorRevision: "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
      variables: {
        application: {
          name: "requester-application",
          instance_id: scope.instance,
          target_key: "public",
        },
        platform_contract: {
          organization_id: org,
          targets: { public: { region: "eu01", folder_id: scope.folder } },
        },
      },
    };
    for (const [id, operation, parent] of [
      [applicationPlan, "plan", null],
      [applicationApply, "apply", applicationPlan],
    ] as const) {
      await admin.query(
        "INSERT INTO lzc.application_jobs(id,tenant_id,instance_id,owner_user_id,issuer_session_id,idempotency_key,operation,inputs,binding_sha256,expires_at,plan_id,artifact_sha256) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '1 hour',$10,$11)",
        [
          id,
          owner.tenantId,
          scope.instance,
          outsider.userId,
          outsider.id,
          randomUUID(),
          operation,
          inputs,
          "a".repeat(64),
          parent,
          parent ? "c".repeat(64) : null,
        ],
      );
    }
    await admin.query(
      "INSERT INTO lzc.application_dispatches(job_id,tenant_id,instance_id,owner_user_id,approved_by,approval_session_id,status,finished_at) VALUES($1,$2,$3,$4,$5,$6,'succeeded',now())",
      [
        applicationApply,
        owner.tenantId,
        scope.instance,
        outsider.userId,
        owner.userId,
        owner.id,
      ],
    );
    await admin.query(
      "INSERT INTO lzc.application_job_backends(job_id,tenant_id,owner_user_id,approved_by,approval_session_id,backend_id,descriptor,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '1 hour')",
      [
        applicationApply,
        owner.tenantId,
        outsider.userId,
        owner.userId,
        owner.id,
        applicationBackend,
        applicationDescriptor,
      ],
    );
  });
  const capturedBackends = new Backends(
    runtime,
    crypto,
    async (_backend, path) =>
      path.endsWith(".tflock")
        ? null
        : { bytes: applicationDocument, identity: "fixture-state-1" },
  );
  const entry = await service.start(owner, {
    stateKey: scope.stateKey,
    reason: "Independent control qualification",
    notBefore: new Date(Date.now() + 1000).toISOString(),
    confirmRetirement: true,
  });
  const orgParent = {
    id: org,
    containerId: "org-fixture",
    type: "ORGANIZATION",
  };
  const nativeProject = {
    projectId: project,
    containerId: "project-fixture",
    parent: { id: scope.folder, containerId: "folder-fixture", type: "FOLDER" },
    lifecycleState: "ACTIVE",
  };
  const calls: { url: string; method: string }[] = [];
  let newForeignChild = false;
  const foreignProject = randomUUID();
  const cloud = new StackitRetirementCloud(async (address, init) => {
    const url = new URL(String(address));
    calls.push({ url: url.toString(), method: init?.method ?? "GET" });
    const value =
      url.hostname === "accounts.stackit.cloud"
        ? { access_token: "private-fixture-token", token_type: "Bearer" }
        : url.pathname === `/v2/organizations/${org}`
          ? { organizationId: org, lifecycleState: "ACTIVE" }
          : url.pathname === `/v2/projects/${control}`
            ? {
                projectId: control,
                containerId: "control-fixture",
                parent: orgParent,
                lifecycleState: "ACTIVE",
              }
            : [
                  `/v2/projects/${project}`,
                  `/v2/projects/${applicationProject}`,
                ].includes(url.pathname)
              ? {
                  ...nativeProject,
                  projectId: url.pathname.endsWith(applicationProject)
                    ? applicationProject
                    : project,
                }
              : url.pathname === `/v2/folders/${scope.folder}`
                ? {
                    folderId: scope.folder,
                    containerId: "folder-fixture",
                    parent: orgParent,
                  }
                : url.pathname.endsWith("/service-accounts")
                  ? {
                      items: [
                        {
                          id: subject,
                          email: key.credentials.iss,
                          projectId: control,
                        },
                      ],
                    }
                  : url.pathname === "/v2/projects"
                    ? {
                        items: [
                          ...(newForeignChild
                            ? [{ ...nativeProject, projectId: foreignProject }]
                            : []),
                          nativeProject,
                          { ...nativeProject, projectId: applicationProject },
                        ],
                        limit: 100,
                        offset: 0,
                      }
                    : null;
    if (!value) throw Error("Unexpected fixture request");
    return new Response(JSON.stringify(value), {
      headers: { "content-type": "application/json" },
    });
  });
  vi.spyOn(cloud, "projectComplianceLock").mockResolvedValue(false);
  vi.spyOn(cloud, "projectDeletion").mockImplementation(
    async ({ projectId, organizationId, retainedParent }) => {
      expect(projectId).toBe(applicationProject);
      expect(organizationId).toBe(org);
      expect(retainedParent).toBe(scope.folder);
      return {
        projectId,
        organizationId,
        parentFolderId: scope.folder,
        lifecycleState: "DELETED",
        proofKind: "project-marker",
        checkedAt: new Date().toISOString(),
      };
    },
  );
  const prepare = new RetirementPreparation(
    runtime,
    crypto,
    capturedBackends,
    {
      verifyForPreparation: async () => ({
        check: {
          status: "passed",
          organizationId: org,
          organizationName: "Fixture",
          checkedAt: new Date().toISOString(),
          code: "organization_readable",
        },
        version: 1,
        keyId: key.credentials.kid,
      }),
    },
    {
      get: async () => ({ key, version: 1 }),
      put: async () => {},
      remove: async () => {},
    },
    cloud,
    [control],
    { retirementEnabled: true, supportsRetirement: () => true },
  );
  const input = {
    generation: entry.generation,
    credentialProfileId: profile,
    confirmStateHandoff: true,
    confirmCleanupPermissionsSurvive: true,
  };
  await expect(prepare.prepare(owner, entry.id, input)).rejects.toMatchObject({
    code: "retirement_preparation_window",
  });
  expect(calls).toEqual([]);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  expect(
    await prepare.homeProject(owner, entry.id, {
      generation: entry.generation,
      credentialProfileId: profile,
    }),
  ).toMatchObject({ credentialProfileId: profile, projectId: control });
  await expect(
    prepare.homeProject(outsider, entry.id, {
      generation: entry.generation,
      credentialProfileId: profile,
    }),
  ).rejects.toMatchObject({ code: "42501" });
  await expect(
    prepare.prepare(owner, entry.id, {
      ...input,
      cleanupProjectId: randomUUID(),
    }),
  ).rejects.toMatchObject({ code: "retirement_cleanup_identity_unverified" });
  const result = await prepare.prepare(owner, entry.id, input);
  expect(result.scopeCount).toBe(2);
  const rows = await admin.query(
    "SELECT * FROM lzc.retirement_execution_scopes WHERE retirement_id=$1",
    [entry.id],
  );
  expect(rows.rowCount).toBe(2);
  const rootHandoff = rows.rows.find((row) => row.scope_key === scope.stateKey);
  expect(rootHandoff).toBeDefined();
  const applicationHandoff = rows.rows.find(
    (row) => row.instance_id === scope.instance,
  );
  expect(applicationHandoff.requested_by).toBe(outsider.userId);
  expect(applicationHandoff.created_by).toBe(owner.userId);
  expect(
    crypto.decrypt(
      rootHandoff.current_state_ciphertext,
      owner.tenantId,
      entry.id,
      `retirement-state:${rootHandoff.id}`,
    ),
  ).toEqual(document);
  await expect(
    service.change(owner, entry.id, {
      generation: entry.generation,
      action: "cancel",
    }),
  ).rejects.toMatchObject({
    code: "55000",
    message: "retirement_control_handoff_committed",
  });
  await expect(
    withTenant(runtime, outsider, (client) =>
      client.query("SELECT lzc_auth.retirement_execution_context($1,$2,$3)", [
        outsider.id,
        entry.id,
        entry.generation,
      ]),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  // Exercise the actual database authority, encrypted custody, runner broker,
  // saved-artifact approval and partial purge wait with a synthetic native driver.
  const tickets = new Map<string, string>(),
    pack = randomUUID();
  let nativePlan: unknown;
  let previewFailure: Error | undefined;
  let lastInspectionContext: unknown;
  const profiles = {
    verifyDelegated: async () => ({
      status: "passed" as const,
      organizationId: org,
      organizationName: "Fixture",
      checkedAt: new Date().toISOString(),
      code: "organization_readable" as const,
    }),
    verifyForPreparation: async () => ({
      check: {
        status: "passed" as const,
        organizationId: org,
        organizationName: "Fixture",
        checkedAt: new Date().toISOString(),
        code: "organization_readable" as const,
      },
      version: 1,
      keyId: key.credentials.kid,
    }),
  };
  const execution = new RetirementExecution(
    runtime,
    crypto,
    profiles,
    {
      get: async () => ({ key, version: 1 }),
      put: async () => {},
      remove: async () => {},
    },
    cloud,
    [control],
    {
      retirementEnabled: true,
      supportsRetirement: () => true,
      supportsArtifact: (id) => id === pack,
      isStopped: async () => true,
      preview: async (saved) => {
        lastInspectionContext = saved.retirement;
        expect(saved.retirement?.providerLockSha256).toMatch(/^[a-f0-9]{64}$/);
        expect(saved.retirement?.sourceRevision).toBeTruthy();
        expect([
          "private_workloads",
          "remove_application",
          "remove_projects",
          "finalize_folders",
        ]).toContain(saved.retirement?.phase);
        if (
          ["remove_projects", "finalize_folders"].includes(
            saved.retirement?.phase ?? "",
          )
        ) {
          expect(saved.retirement?.sourceRevision).toBe(
            retirementAdapterCommit,
          );
          expect(saved.retirement?.providerLockSha256).toBe(
            retirementProviderLockSha256,
          );
        }
        if (previewFailure) throw previewFailure;
        return nativePlan;
      },
      start: async (id, ticket, _origin, record) => {
        await record(randomUUID(), pack);
        tickets.set(id, ticket);
      },
      remove: async () => {},
    },
    "http://localhost:3000",
  );
  const captured = await execution.review(owner, entry.id);
  expect(captured.scopes).toHaveLength(2);
  expect(captured.prepared).toBe(true);
  expect(JSON.stringify(captured)).not.toMatch(
    /ciphertext|privateKey|handoff-fixture-key/,
  );
  let executionScope = captured.scopes.find((s) => s.instanceId === null)!.id;
  const rootScopeId = executionScope,
    applicationScopeId = captured.scopes.find(
      (s) => s.instanceId === scope.instance,
    )!.id;
  await expect(
    execution.plan(owner, entry.id, {
      generation: entry.generation,
      scopeId: rootScopeId,
    }),
  ).rejects.toMatchObject({ message: "retirement_applications_pending" });
  executionScope = applicationScopeId;
  newForeignChild = true;
  await expect(
    execution.plan(owner, entry.id, {
      generation: entry.generation,
      scopeId: executionScope,
    }),
  ).rejects.toMatchObject({ code: "retirement_foreign_child" });
  newForeignChild = false;

  const waitTicket = async (id: string) => {
    for (let i = 0; i < 50 && !tickets.has(id); i++)
      await new Promise((r) => setTimeout(r, 10));
    return tickets.get(id)!;
  };
  const artifact = Buffer.from("synthetic saved native plan"),
    artifactHash = createHash("sha256").update(artifact).digest("hex");
  const planFor = (state: unknown, phase: string) => ({
    format_version: "1.0",
    complete: true,
    errored: false,
    resource_changes: retirementInventory(state, {
      includePrivate: true,
    }).resources.map((resource) => ({
      address: resource.address,
      mode: "managed",
      type: resource.type,
      change: {
        actions: [
          phase === "remove_projects" &&
          resource.address.startsWith("module.governance.")
            ? "no-op"
            : "delete",
        ],
        before: {
          ...resource.selectors,
          [resource.type === "stackit_resourcemanager_folder"
            ? "folder_id"
            : resource.type === "stackit_resourcemanager_project"
              ? "project_id"
              : "id"]: resource.id,
        },
      },
    })),
  });
  const automation = new RetirementAutomation(runtime, execution);
  const automaticReview = await automation.review(owner, entry.id);
  expect(automaticReview.approval).toBeNull();
  expect(automaticReview.snapshot?.scopes).toHaveLength(2);
  await expect(
    automation.approve(owner, entry.id, {
      generation: entry.generation,
      snapshotSha256: "f".repeat(64),
      confirmAutomaticRetirement: true,
      confirmDestroyResources: true,
      confirmDataRetentionReviewed: true,
      confirmBucketContentsDeletion: true,
    }),
  ).rejects.toMatchObject({ code: "retirement_automation_scope_changed" });
  const overall = await automation.approve(owner, entry.id, {
    generation: entry.generation,
    snapshotSha256: automaticReview.snapshotSha256,
    confirmAutomaticRetirement: true,
    confirmDestroyResources: true,
    confirmDataRetentionReviewed: true,
    confirmBucketContentsDeletion: true,
  });
  expect(overall.approval?.status).toBe("scheduled");
  await expect(
    admin.query(
      "UPDATE lzc.retirement_automations SET snapshot_sha256=$2 WHERE id=$1",
      [overall.approval!.id, "b".repeat(64)],
    ),
  ).rejects.toMatchObject({
    message: "retirement_automation_evidence_immutable",
  });
  await expect(automation.review(outsider, entry.id)).rejects.toMatchObject({
    code: "42501",
  });
  await expect(
    execution.plan(owner, entry.id, {
      generation: entry.generation,
      scopeId: applicationScopeId,
    }),
  ).rejects.toMatchObject({ message: "retirement_automation_active" });
  // The durable grant does not create or extend a browser session.
  expect(
    (
      await admin.query(
        "SELECT count(*)::int AS count FROM lzc_auth.sessions WHERE id=$1",
        [overall.approval!.id],
      )
    ).rows[0].count,
  ).toBe(0);
  await expect(
    withTenant(runtime, owner, (c) =>
      c.query("SELECT lzc_auth.retirement_scope_context($1,$2,$3,$4)", [
        overall.approval!.id,
        entry.id,
        entry.generation,
        applicationScopeId,
      ]),
    ),
  ).rejects.toMatchObject({
    message: "retirement_automation_authority_changed",
  });
  // A forged marker cannot turn NULL (unclaimed or released) lease fields into authority.
  await expect(
    withRetirementActor(
      runtime,
      { ...owner, automationLease: "a".repeat(43) },
      (c) =>
        c.query("SELECT lzc_auth.retirement_scope_context($1,$2,$3,$4)", [
          overall.approval!.id,
          entry.id,
          entry.generation,
          applicationScopeId,
        ]),
    ),
  ).rejects.toMatchObject({
    message: "retirement_automation_authority_changed",
  });
  await expect(
    withTenant(runtime, owner, (c) =>
      c.query(
        "SELECT lzc_auth.retirement_automation_progress($1,'failed',now(),NULL)",
        [overall.approval!.id],
      ),
    ),
  ).rejects.toMatchObject({
    message: "retirement_automation_authority_changed",
  });
  // Only the explicit durable approval survives session expiry; never prolong the session.
  const originalExpiry = (
    await admin.query("SELECT expires_at FROM lzc_auth.sessions WHERE id=$1", [
      owner.id,
    ])
  ).rows[0].expires_at;
  await admin.query(
    "UPDATE lzc_auth.sessions SET expires_at=now()-interval '1 hour' WHERE id=$1",
    [owner.id],
  );
  await Promise.all([automation.tick(), automation.tick()]);
  await admin.query("UPDATE lzc_auth.sessions SET expires_at=$2 WHERE id=$1", [
    owner.id,
    originalExpiry,
  ]);
  let automatedJob = (
    await admin.query(
      "SELECT * FROM lzc.retirement_jobs WHERE automation_id=$1 ORDER BY created_at DESC LIMIT 1",
      [overall.approval!.id],
    )
  ).rows[0];
  expect(automatedJob.scope_id).toBe(applicationScopeId);
  expect(automatedJob.operation).toBe("plan");
  const autoTicket = await waitTicket(automatedJob.id);
  const autoInput = await execution.input(autoTicket);
  nativePlan = planFor(
    await execution.state(autoTicket, "read"),
    autoInput.phase,
  );
  await execution.stage(autoTicket, "validating");
  await execution.stage(autoTicket, "planning");
  await execution.artifact(autoTicket, {
    data: artifact.toString("base64"),
    sha256: artifactHash,
    projection: retirementPlanProjection(nativePlan),
    planSha256: verifyRetirementPlan(
      nativePlan,
      autoInput.before,
      autoInput.baseline,
      autoInput.phase,
    ).planSha256,
  });
  expect(lastInspectionContext).toEqual({
    phase: autoInput.phase,
    sourceRevision: autoInput.sourceRevision,
    providerLockSha256: autoInput.providerLockSha256,
  });
  await execution.result(autoTicket, { status: "succeeded" });
  await admin.query(
    "UPDATE lzc.retirement_automations SET next_attempt_at=now()-interval '1 second' WHERE id=$1",
    [overall.approval!.id],
  );
  await automation.tick();
  automatedJob = (
    await admin.query(
      "SELECT * FROM lzc.retirement_jobs WHERE automation_id=$1 ORDER BY created_at DESC LIMIT 1",
      [overall.approval!.id],
    )
  ).rows[0];
  expect(automatedJob.operation).toBe("apply");
  const revokedTicket = await waitTicket(automatedJob.id);
  await automation.revoke(owner, entry.id);
  await expect(execution.input(revokedTicket)).rejects.toMatchObject({
    message: "retirement_automation_authority_changed",
  });
  await execution.inspect(owner, entry.id, automatedJob.id, entry.generation);
  expect(
    (await execution.review(owner, entry.id)).scopes.find(
      (s) => s.id === applicationScopeId,
    )?.canPlan,
  ).toBe(true);
  const warmCleanup = async (jobId: string) => {
    const slotId = randomUUID(),
      spaceId = randomUUID(),
      origin = "https://configurator.example";
    const binding = (
      await admin.query(
        "SELECT runner_app_id,runner_package_id FROM lzc.retirement_jobs WHERE id=$1",
        [jobId],
      )
    ).rows[0];
    await admin.query(
      "INSERT INTO lzc.runner_pool_slots(id,pool_key,origin,space_id,source_droplet_id,app_id,status,job_id,expires_at) VALUES($1,'retirement-fixture',$2,$3,$4,$5,'consumed',$6,now()+interval '1 hour')",
      [
        slotId,
        origin,
        spaceId,
        binding.runner_package_id,
        binding.runner_app_id,
        jobId,
      ],
    );
    const retire = async (space = spaceId, address = origin) =>
      Number(
        (
          await runtime.query(
            "SELECT lzc_auth.retire_completed_retirement_runners($1,$2) AS count",
            [space, address],
          )
        ).rows[0].count,
      );
    const protectedRun = async () => expect(await retire()).toBe(0);
    await protectedRun();
    return {
      protectedRun,
      completed: async () => {
        expect(await retire(randomUUID())).toBe(0);
        expect(await retire(spaceId, "https://other.example")).toBe(0);
        await admin.query(
          "UPDATE lzc.runner_pool_slots SET source_droplet_id=$2 WHERE id=$1",
          [slotId, randomUUID()],
        );
        await protectedRun();
        await admin.query(
          "UPDATE lzc.runner_pool_slots SET source_droplet_id=$2 WHERE id=$1",
          [slotId, binding.runner_package_id],
        );
        await admin.query(
          "UPDATE lzc.runner_pool_slots SET app_id=$2 WHERE id=$1",
          [slotId, randomUUID()],
        );
        await protectedRun();
        await admin.query(
          "UPDATE lzc.runner_pool_slots SET app_id=$2 WHERE id=$1",
          [slotId, binding.runner_app_id],
        );
        const previousResult = (
          await admin.query(
            "SELECT result FROM lzc.retirement_jobs WHERE id=$1",
            [jobId],
          )
        ).rows[0].result;
        await admin.query(
          "UPDATE lzc.retirement_jobs SET result=jsonb_set(coalesce(result,'{}'),'{recoveryRequired}','true') WHERE id=$1",
          [jobId],
        );
        await protectedRun();
        await admin.query(
          "UPDATE lzc.retirement_jobs SET result=$2 WHERE id=$1",
          [jobId, previousResult],
        );
        expect(await retire()).toBe(1);
        expect(
          (
            await admin.query(
              "SELECT status FROM lzc.runner_pool_slots WHERE id=$1",
              [slotId],
            )
          ).rows[0].status,
        ).toBe("retiring");
        expect(await retire()).toBe(0);
        await admin.query("DELETE FROM lzc.runner_pool_slots WHERE id=$1", [
          slotId,
        ]);
      },
    };
  };
  let testedFirewallRelay = false;
  const createPlan = async () => {
    const job = await execution.plan(owner, entry.id, {
        generation: entry.generation,
        scopeId: executionScope,
      }),
      ticket = await waitTicket(job.id),
      input = await execution.input(ticket);
    if (!testedFirewallRelay) {
      testedFirewallRelay = true;
      const relayId = randomUUID(),
        relayTicket = randomBytes(32).toString("base64url");
      const ticketHash = createHash("sha256")
        .update(relayTicket)
        .digest("base64url");
      const originalStage = (
        await admin.query(
          "SELECT stage FROM lzc.retirement_execution_scopes WHERE id=$1",
          [rootScopeId],
        )
      ).rows[0].stage;
      await imported(async () => {
        await admin.query(
          "UPDATE lzc.retirement_jobs SET status='failed' WHERE id=$1",
          [job.id],
        );
        await admin.query(
          "UPDATE lzc.retirement_execution_scopes SET stage='private_workloads' WHERE id=$1",
          [rootScopeId],
        );
        await admin.query(
          `INSERT INTO lzc.retirement_jobs SELECT (jsonb_populate_record(NULL::lzc.retirement_jobs,to_jsonb(j)||jsonb_build_object('id',$2::text,'scope_id',$3::text,'phase','private_workloads','status','initializing','ticket_hash',$4::text))).* FROM lzc.retirement_jobs j WHERE j.id=$1`,
          [job.id, relayId, rootScopeId, ticketHash],
        );
      });
      try {
        const relay = new FirewallRelay(runtime, undefined, crypto, true);
        const actor = { ...owner, runnerTicket: ticketHash };
        const receiver = await FirewallRunAccessReceiver.create(
          relayId,
          new Date(Date.now() + 60000).toISOString(),
        );
        await expect(
          relay.register(
            { ...actor, runnerTicket: "f".repeat(64) },
            relayId,
            receiver.challenge,
          ),
        ).rejects.toThrow();
        await relay.register(actor, relayId, receiver.challenge);
        expect(await relay.challenge(owner, relayId)).toEqual(
          receiver.challenge,
        );
        await expect(relay.challenge(outsider, relayId)).rejects.toThrow();
        const access = {
          administration: {
            username: "fixture-admin",
            password: "retirement-relay-only-secret",
          },
          carpPasswords: {},
          certificates: [],
        };
        const sealed = await sealFirewallRunAccess(receiver.challenge, access);
        await relay.submit(owner, relayId, sealed);
        const ciphertext = (
          await admin.query(
            "SELECT sealed_payload FROM lzc.retirement_ephemeral_firewall_inputs WHERE run_id=$1",
            [relayId],
          )
        ).rows[0].sealed_payload;
        expect(ciphertext.toString("utf8")).not.toContain(
          access.administration.password,
        );
        const delivered = await relay.consume(
          actor,
          relayId,
          receiver.challenge.id,
        );
        expect(await receiver.open(delivered!)).toEqual(access);
        await expect(
          relay.consume(actor, relayId, receiver.challenge.id),
        ).rejects.toThrow();
        await expect(relay.submit(owner, relayId, sealed)).rejects.toThrow();
        await admin.query(
          "UPDATE lzc.retirement_jobs SET stopped_at=now() WHERE id=$1",
          [relayId],
        );
        await expect(relay.challenge(owner, relayId)).rejects.toThrow();
        await runtime.query(
          "SELECT lzc_auth.cleanup_ephemeral_firewall_inputs()",
        );
        expect(
          (
            await admin.query(
              "SELECT count(*)::int AS count FROM lzc.retirement_ephemeral_firewall_inputs WHERE run_id=$1",
              [relayId],
            )
          ).rows[0].count,
        ).toBe(0);
      } finally {
        await imported(async () => {
          await admin.query(
            "DELETE FROM lzc.retirement_ephemeral_firewall_inputs WHERE run_id=$1",
            [relayId],
          );
          await admin.query("DELETE FROM lzc.retirement_jobs WHERE id=$1", [
            relayId,
          ]);
          await admin.query(
            "UPDATE lzc.retirement_execution_scopes SET stage=$2 WHERE id=$1",
            [rootScopeId, originalStage],
          );
          await admin.query(
            "UPDATE lzc.retirement_jobs SET status='initializing' WHERE id=$1",
            [job.id],
          );
        });
      }
    }
    const cleanup = await warmCleanup(job.id);
    expect(input.key).toEqual(key);
    const nativeOutput = {
      text: "$ tofu init\nInitializing the backend...\n",
      truncated: false,
    };
    await execution.output(ticket, nativeOutput);
    expect(await execution.jobOutput(owner, entry.id, job.id)).toEqual(
      nativeOutput,
    );
    expect(await execution.jobOutputStream(owner, entry.id, job.id)).toEqual({
      ...nativeOutput,
      kind: "live",
    });
    await expect(
      execution.jobOutputStream(outsider, entry.id, job.id),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      execution.jobOutput(outsider, entry.id, job.id),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      execution.output(ticket, {
        text: "x".repeat(2 * 1024 * 1024 + 1),
        truncated: false,
      }),
    ).rejects.toThrow();
    expect(input.protectedProjectIds).toContain(control);
    const state = await execution.state(ticket, "read");
    nativePlan = planFor(state, input.phase);
    await execution.stage(ticket, "validating");
    await execution.stage(ticket, "planning");
    const submission = {
      data: artifact.toString("base64"),
      sha256: artifactHash,
      projection: retirementPlanProjection(nativePlan),
      planSha256: verifyRetirementPlan(
        nativePlan,
        input.before,
        input.baseline,
        input.phase,
      ).planSha256,
    };
    await expect(
      execution.artifact(ticket, {
        ...submission,
        retirement: {
          phase: "remove_projects",
          sourceRevision: "0".repeat(40),
          providerLockSha256: "0".repeat(64),
        },
      }),
    ).rejects.toThrow();
    previewFailure = Error("PRIVATE_INSPECTOR_SENTINEL");
    await expect(execution.artifact(ticket, submission)).rejects.toMatchObject({
      status: 503,
      code: "retirement_artifact_inspection_failed",
    });
    previewFailure = undefined;
    for (const [reason, code] of [
      ["busy", "busy"],
      ["integrity", "integrity_failed"],
      ["prepare", "prepare_failed"],
      ["initialize", "init_failed"],
      ["render", "show_failed"],
      ["disk", "disk_failed"],
      ["permission", "permission_failed"],
      ["providers", "providers_failed"],
      ["schema", "schema_failed"],
      ["engine", "engine_failed"],
      ["timeout", "timeout_failed"],
      ["output", "output_failed"],
      ["json", "json_failed"],
      ["terminated", "terminated_failed"],
    ] as const) {
      previewFailure = new PlanInspectionError(reason);
      await expect(
        execution.artifact(ticket, submission),
      ).rejects.toMatchObject({
        status: 503,
        code: `retirement_artifact_inspection_${code}`,
      });
    }
    previewFailure = undefined;
    const validNative = nativePlan;
    nativePlan = null;
    await expect(execution.artifact(ticket, submission)).rejects.toMatchObject({
      code: "retirement_artifact_verification_failed",
    });
    nativePlan = validNative;
    await expect(
      execution.artifact(ticket, { ...submission, planSha256: "f".repeat(64) }),
    ).rejects.toMatchObject({
      code: "retirement_artifact_changed",
    });
    await admin.query(
      "UPDATE lzc.retirement_execution_scopes SET lock_run_id=$2,lock_id='synthetic-lock' WHERE id=$1",
      [input.scopeId, job.id],
    );
    try {
      await expect(
        execution.artifact(ticket, submission),
      ).rejects.toMatchObject({
        code: "retirement_artifact_persistence_failed",
      });
    } finally {
      await admin.query(
        "UPDATE lzc.retirement_execution_scopes SET lock_run_id=NULL,lock_id=NULL WHERE id=$1",
        [input.scopeId],
      );
    }
    await execution.artifact(ticket, {
      data: artifact.toString("base64"),
      sha256: artifactHash,
      projection: retirementPlanProjection(nativePlan),
      planSha256: verifyRetirementPlan(
        nativePlan,
        input.before,
        input.baseline,
        input.phase,
      ).planSha256,
    });
    await execution.result(ticket, { status: "succeeded" });
    await expect(
      execution.output(ticket, {
        text: "late output must not replace evidence",
        truncated: false,
      }),
    ).rejects.toMatchObject({ code: "42501" });
    expect(await execution.jobOutput(owner, entry.id, job.id)).toEqual(
      nativeOutput,
    );
    expect(
      (await execution.review(owner, entry.id)).jobs.find(
        (j) => j.id === job.id,
      )?.canApply,
    ).toBe(false);
    await cleanup.protectedRun();
    await execution.inspect(owner, entry.id, job.id, entry.generation);
    await cleanup.completed();
    expect(
      (await execution.review(owner, entry.id)).jobs.find(
        (j) => j.id === job.id,
      )?.canApply,
    ).toBe(true);
    await expect(execution.input(ticket)).rejects.toMatchObject({
      code: "40001",
    });
    return job;
  };
  const runApply = async (planId: string, succeeded: boolean) => {
    const job = await execution.apply(owner, entry.id, planId, {
        generation: entry.generation,
        artifactSha256: artifactHash,
        confirmDestroyResources: true,
        confirmDataRetentionReviewed: true,
        confirmBucketContentsDeletion: true,
      }),
      ticket = await waitTicket(job.id),
      input = await execution.input(ticket);
    const cleanup = await warmCleanup(job.id);
    expect(input.plan?.sha256).toBe(artifactHash);
    await execution.stage(ticket, "validating");
    await execution.stage(ticket, "applying");
    const before = (await execution.state(ticket, "read")) as {
      serial: number;
      resources: Array<{ module?: string }>;
    };
    const after = succeeded
      ? {
          ...before,
          serial: before.serial + 1,
          resources:
            input.phase === "remove_projects"
              ? before.resources.filter((r) => r.module === "module.governance")
              : [],
        }
      : before;
    await execution.state(ticket, "lock", undefined, "retirement-fixture-lock");
    await expect(
      execution.state(ticket, "write", after, "wrong-lock"),
    ).rejects.toMatchObject({ code: "40001" });
    await execution.state(ticket, "write", after, "retirement-fixture-lock");
    await execution.state(
      ticket,
      "unlock",
      undefined,
      "retirement-fixture-lock",
    );
    const receipt = verifyRetirementApply(
      input.before,
      retirementInventory(after, { includePrivate: true }),
      verifyRetirementPlan(
        nativePlan,
        input.before,
        input.baseline,
        input.phase,
      ).deletes,
      succeeded,
    );
    await execution.result(ticket, {
      status: succeeded ? "succeeded" : "failed",
      stateSha256: retirementStateSha256(after),
      removed: receipt.removed,
      completedDeletes: receipt.removed.map((r) => r.address),
      errorCode: succeeded ? null : "retirement_folder_purge_pending",
    });
    expect(
      (
        await runtime.query(
          "SELECT lzc_auth.runner_cleanup_disposition($1,$2,'plan') AS result",
          [
            job.id,
            (
              await admin.query(
                "SELECT runner_app_id FROM lzc.retirement_jobs WHERE id=$1",
                [job.id],
              )
            ).rows[0].runner_app_id,
          ],
        )
      ).rows[0].result,
    ).toBe("protected");
    await cleanup.protectedRun();
    const inspected = await execution.inspect(
      owner,
      entry.id,
      job.id,
      entry.generation,
    );
    await cleanup.completed();
    return inspected;
  };
  const applicationRetirementPlan = await createPlan();
  const applicationRemoved = await runApply(applicationRetirementPlan.id, true);
  expect(
    applicationRemoved.scopes.find((s) => s.id === applicationScopeId)?.stage,
  ).toBe("complete");
  expect(
    (
      await admin.query(
        "SELECT deleted_by FROM lzc.application_order_deletions WHERE instance_id=$1",
        [scope.instance],
      )
    ).rows[0].deleted_by,
  ).toBe(owner.userId);
  expect(
    (
      await admin.query(
        "SELECT owner_user_id FROM lzc.application_jobs WHERE id=$1",
        [applicationApply],
      )
    ).rows[0].owner_user_id,
  ).toBe(outsider.userId);
  executionScope = rootScopeId;
  for (const cleanupStage of ["validating", "applying"] as const) {
    const cleanupBlockedPlan = await createPlan();
    const cleanupBlocked = await execution.apply(
      owner,
      entry.id,
      cleanupBlockedPlan.id,
      {
        generation: entry.generation,
        artifactSha256: artifactHash,
        confirmDestroyResources: true,
        confirmDataRetentionReviewed: true,
        confirmBucketContentsDeletion: true,
      },
    );
    const cleanupTicket = await waitTicket(cleanupBlocked.id);
    const cleanupInput = await execution.input(cleanupTicket);
    expect(
      cleanupInput.before.resources.some(
        (r) => r.type === "stackit_objectstorage_credential",
      ),
    ).toBe(false);
    await execution.stage(cleanupTicket, "validating");
    if (cleanupStage === "applying")
      await execution.stage(cleanupTicket, "applying");
    await execution.result(cleanupTicket, {
      status: "failed",
      stateSha256: cleanupInput.beforeStateSha256,
      removed: [],
      completedDeletes: [],
      errorCode: "retirement_bucket_cleanup_locked",
    });
    const cleanupClosed = await execution.inspect(
      owner,
      entry.id,
      cleanupBlocked.id,
      entry.generation,
    );
    expect(
      cleanupClosed.scopes.find((s) => s.id === rootScopeId),
    ).toMatchObject({
      stage: "remove_projects",
      canPlan: true,
    });
  }
  const stoppedPlan = await execution.plan(owner, entry.id, {
      generation: entry.generation,
      scopeId: executionScope,
    }),
    stoppedTicket = await waitTicket(stoppedPlan.id);
  await execution.input(stoppedTicket);
  const cleared = await execution.inspect(
    owner,
    entry.id,
    stoppedPlan.id,
    entry.generation,
  );
  expect(cleared.jobs.find((j) => j.id === stoppedPlan.id)).toMatchObject({
    status: "failed",
    nativeStatus: null,
    errorCode: "retirement_plan_outcome_unconfirmed",
  });
  await expect(
    execution.stage(stoppedTicket, "validating"),
  ).rejects.toMatchObject({ code: "40001" });
  await expect(execution.state(stoppedTicket, "read")).rejects.toMatchObject({
    code: "42501",
  });
  const interruptedPlan = await createPlan();
  await expect(
    execution.apply(owner, entry.id, interruptedPlan.id, {
      generation: entry.generation,
      artifactSha256: artifactHash,
      confirmDestroyResources: true,
      confirmDataRetentionReviewed: true,
    }),
  ).rejects.toMatchObject({
    code: "retirement_bucket_cleanup_confirmation_required",
  });
  const interrupted = await execution.apply(
    owner,
    entry.id,
    interruptedPlan.id,
    {
      generation: entry.generation,
      artifactSha256: artifactHash,
      confirmDestroyResources: true,
      confirmDataRetentionReviewed: true,
      confirmBucketContentsDeletion: true,
    },
  );
  const interruptedTicket = await waitTicket(interrupted.id),
    interruptedInput = await execution.input(interruptedTicket);
  await execution.stage(interruptedTicket, "validating");
  await execution.stage(interruptedTicket, "applying");
  const interruptedBefore = (await execution.state(
    interruptedTicket,
    "read",
  )) as { serial: number; resources: Array<{ module?: string }> };
  const interruptedState = {
    ...interruptedBefore,
    serial: interruptedBefore.serial + 1,
    resources: interruptedBefore.resources.filter(
      (r) => r.module === "module.governance",
    ),
  };
  await execution.result(interruptedTicket, {
    status: "failed",
    recoveryRequired: true,
    errorCode: "retirement_apply_outcome_unconfirmed",
  });
  await expect(
    execution.inspect(owner, entry.id, interrupted.id, entry.generation),
  ).rejects.toMatchObject({ code: "retirement_recovery_upload_pending" });
  const interruptedBytes = Buffer.from(JSON.stringify(interruptedState)),
    recoveryHash = createHash("sha256").update(interruptedBytes).digest("hex");
  expect(
    await execution.recovery(interruptedTicket, {
      data: interruptedBytes.toString("base64"),
      sha256: recoveryHash,
    }),
  ).toEqual({ accepted: true });
  // Recovery acknowledgements remain idempotent even when the input authority has expired.
  await admin.query(
    "UPDATE lzc.retirement_jobs SET expires_at=now()-interval '1 second' WHERE id=$1",
    [interrupted.id],
  );
  expect(
    await execution.recovery(interruptedTicket, {
      data: interruptedBytes.toString("base64"),
      sha256: recoveryHash,
    }),
  ).toEqual({ accepted: true });
  const recoveryPreview = await execution.recoveryReview(
    owner,
    entry.id,
    interrupted.id,
  );
  expect(recoveryPreview.removed.map((r) => r.type).sort()).toEqual([
    "stackit_objectstorage_bucket",
    "stackit_resourcemanager_project",
  ]);
  await expect(
    execution.adoptRecovery(owner, entry.id, interrupted.id, {
      generation: entry.generation,
      sha256: recoveryHash,
      confirmStoppedStateRecovery: true,
      confirmFreshPlanRequired: true,
    }),
  ).rejects.toMatchObject({ code: "retirement_reconciliation_required" });
  await expect(
    execution.inspect(owner, entry.id, interrupted.id, entry.generation),
  ).rejects.toMatchObject({ code: "retirement_reconciliation_required" });
  await expect(
    execution.adoptRecovery(owner, entry.id, interrupted.id, {
      generation: entry.generation,
      sha256: "0".repeat(64),
      confirmStoppedStateRecovery: true,
      confirmFreshPlanRequired: true,
    }),
  ).rejects.toMatchObject({ code: "retirement_state_changed" });
  const reconciled = await execution.adoptRecovery(
    owner,
    entry.id,
    interrupted.id,
    {
      generation: entry.generation,
      sha256: recoveryHash,
      confirmStoppedStateRecovery: true,
      confirmFreshPlanRequired: true,
    },
  );
  expect(
    reconciled.jobs.find((j) => j.id === interrupted.id)?.nativeStatus,
  ).toBe("failed");
  expect(reconciled.scopes.find((s) => s.id === rootScopeId)?.stage).toBe(
    "remove_projects",
  );
  expect(interruptedInput.before.resources).toHaveLength(3);
  const first = await createPlan();
  await expect(
    execution.apply(outsider, entry.id, first.id, {
      generation: entry.generation,
      artifactSha256: artifactHash,
      confirmDestroyResources: true,
      confirmDataRetentionReviewed: true,
      confirmBucketContentsDeletion: true,
    }),
  ).rejects.toMatchObject({ code: "42501" });
  const projectsRemoved = await runApply(first.id, true);
  expect(projectsRemoved.scopes.find((s) => s.id === rootScopeId)?.stage).toBe(
    "finalize_folders",
  );
  expect(
    (await service.list(owner)).find((r) => r.id === entry.id)?.phase,
  ).toBe("WAITING_FOR_PURGE");
  const folderPlan = await createPlan(),
    waiting = await runApply(folderPlan.id, false);
  expect(waiting.jobs.find((j) => j.operation === "apply")?.nativeStatus).toBe(
    "failed",
  );
  expect(
    (await service.list(owner)).find((r) => r.id === entry.id)?.phase,
  ).toBe("WAITING_FOR_PURGE");
  const folderReview = await automation.review(owner, entry.id);
  const automaticFolders = await automation.approve(owner, entry.id, {
    generation: entry.generation,
    snapshotSha256: folderReview.snapshotSha256,
    confirmAutomaticRetirement: true,
    confirmDestroyResources: true,
    confirmDataRetentionReviewed: true,
    confirmBucketContentsDeletion: true,
  });
  await automation.tick();
  let automaticRecord = (
    await admin.query("SELECT * FROM lzc.retirement_automations WHERE id=$1", [
      automaticFolders.approval!.id,
    ])
  ).rows[0];
  expect(automaticRecord.status).toBe("waiting");
  expect(automaticRecord.current_job_id).toBeNull();
  expect(automaticRecord.next_attempt_at.getTime()).toBeGreaterThan(
    Date.now() + 6.9 * 86400000,
  );
  // Only fixture time advances: no real cloud deletion or shortened production wait.
  await admin.query(
    "UPDATE lzc.retirement_jobs SET finished_at=now()-interval '8 days' WHERE retirement_id=$1 AND phase='remove_projects' AND operation='apply' AND status='succeeded'",
    [entry.id],
  );
  let previousFolderPlan = "";
  for (const succeeded of [false, true]) {
    await admin.query(
      "UPDATE lzc.retirement_automations SET next_attempt_at=now()-interval '1 second' WHERE id=$1",
      [automaticFolders.approval!.id],
    );
    await automation.tick();
    automaticRecord = (
      await admin.query(
        "SELECT * FROM lzc.retirement_automations WHERE id=$1",
        [automaticFolders.approval!.id],
      )
    ).rows[0];
    const planId = automaticRecord.current_job_id;
    expect(planId).not.toBe(previousFolderPlan);
    previousFolderPlan = planId;
    const planTicket = await waitTicket(planId),
      planInput = await execution.input(planTicket);
    nativePlan = planFor(
      await execution.state(planTicket, "read"),
      planInput.phase,
    );
    await execution.stage(planTicket, "validating");
    await execution.stage(planTicket, "planning");
    await execution.artifact(planTicket, {
      data: artifact.toString("base64"),
      sha256: artifactHash,
      projection: retirementPlanProjection(nativePlan),
      planSha256: verifyRetirementPlan(
        nativePlan,
        planInput.before,
        planInput.baseline,
        planInput.phase,
      ).planSha256,
    });
    await execution.result(planTicket, { status: "succeeded" });
    await admin.query(
      "UPDATE lzc.retirement_automations SET next_attempt_at=now()-interval '1 second' WHERE id=$1",
      [automaticFolders.approval!.id],
    );
    await automation.tick();
    const applyId = (
      await admin.query(
        "SELECT current_job_id FROM lzc.retirement_automations WHERE id=$1",
        [automaticFolders.approval!.id],
      )
    ).rows[0].current_job_id;
    const applyTicket = await waitTicket(applyId),
      applyInput = await execution.input(applyTicket);
    expect(applyInput.phase).toBe("finalize_folders");
    await execution.stage(applyTicket, "validating");
    await execution.stage(applyTicket, "applying");
    const currentState = (await execution.state(applyTicket, "read")) as {
      serial: number;
      resources: unknown[];
    };
    const nextState = succeeded
      ? { ...currentState, serial: currentState.serial + 1, resources: [] }
      : currentState;
    await execution.state(applyTicket, "lock", undefined, "auto-fixture");
    await execution.state(applyTicket, "write", nextState, "auto-fixture");
    await execution.state(applyTicket, "unlock", undefined, "auto-fixture");
    const receipt = verifyRetirementApply(
      applyInput.before,
      retirementInventory(nextState, { includePrivate: true }),
      verifyRetirementPlan(
        nativePlan,
        applyInput.before,
        applyInput.baseline,
        applyInput.phase,
      ).deletes,
      succeeded,
    );
    await execution.result(applyTicket, {
      status: succeeded ? "succeeded" : "failed",
      stateSha256: retirementStateSha256(nextState),
      removed: receipt.removed,
      completedDeletes: receipt.removed.map((r) => r.address),
      errorCode: succeeded ? null : "retirement_folder_purge_pending",
    });
    await admin.query(
      "UPDATE lzc.retirement_automations SET next_attempt_at=now()-interval '1 second' WHERE id=$1",
      [automaticFolders.approval!.id],
    );
    await automation.tick();
    automaticRecord = (
      await admin.query(
        "SELECT * FROM lzc.retirement_automations WHERE id=$1",
        [automaticFolders.approval!.id],
      )
    ).rows[0];
    expect(automaticRecord.status).toBe(succeeded ? "completed" : "waiting");
    if (!succeeded) {
      expect(automaticRecord.current_job_id).toBeNull();
      expect(automaticRecord.purge_attempts).toBe(1);
    }
  }
  expect(
    (
      await admin.query(
        "SELECT count(*)::int AS count FROM lzc_auth.notifications WHERE user_id=$1 AND event_key=$2",
        [owner.userId, entry.id + ":retirement-completed"],
      )
    ).rows[0].count,
  ).toBe(1);
  const finished = await execution.review(owner, entry.id);
  expect(finished.scopes.find((s) => s.id === rootScopeId)?.stage).toBe(
    "complete",
  );
  expect(
    (await service.list(owner)).find((r) => r.id === entry.id)?.phase,
  ).toBe("COMPLETE");
  expect(
    calls
      .filter((call) => call.method !== "GET")
      .every((call) => new URL(call.url).hostname === "accounts.stackit.cloud"),
  ).toBe(true);
});

it("keeps a retired platform configuration until its archived Application resources have actually been destroyed", async () => {
  const f = await fixture();
  const configurations = new Configurations(runtime);
  const saved = await configurations.create(
    owner,
    createEditorConfiguration("standalone", randomUUID()),
  );
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET configuration_id=$2 WHERE state_key=$1",
      [f.stateKey, saved.id],
    );
    await admin.query(
      "INSERT INTO lzc.platform_retirements(tenant_id,state_key,organization_id,created_by,name,reason,phase,not_before,applications) SELECT tenant_id,state_key,(SELECT organization_id FROM lzc.tenants WHERE id=$1),$3,'Completed fixture','Test','COMPLETE',now(),'[]' FROM lzc.platform_states WHERE state_key=$2",
      [owner.tenantId, f.stateKey, owner.userId],
    );
  });
  const pending = async (tenant = owner.tenantId) =>
    (
      await admin.query(
        "SELECT lzc_auth.retirement_has_pending_orders($1,$2) pending",
        [tenant, JSON.stringify([{ id: f.instance }])],
      )
    ).rows[0].pending;
  const apply = async (
    purpose: "standard" | "destroy",
    status: "failed" | "succeeded",
  ) => {
    const plan = randomUUID(),
      job = randomUUID();
    await imported(async () => {
      for (const [id, operation] of [
        [plan, "plan"],
        [job, "apply"],
      ] as const) {
        await admin.query(
          "INSERT INTO lzc.application_jobs(id,tenant_id,instance_id,owner_user_id,issuer_session_id,idempotency_key,operation,inputs,binding_sha256,expires_at,plan_id,artifact_sha256) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '1 hour',$10,$11)",
          [
            id,
            owner.tenantId,
            f.instance,
            owner.userId,
            owner.id,
            randomUUID(),
            operation,
            {
              purpose,
              variables: {
                application: { target_key: "public" },
                platform_contract: {
                  targets: { public: { folder_id: "folder-fixture" } },
                },
              },
            },
            "a".repeat(64),
            operation === "apply" ? plan : null,
            operation === "apply" ? "a".repeat(64) : null,
          ],
        );
      }
      await admin.query(
        "INSERT INTO lzc.application_job_grants(job_id,tenant_id,owner_user_id,instance_id,version_id,platform_revision,approved_by,organization_id,credential_profile_id,credential_version,credential_key_id,accelerator_revision,state_key,operation,binding_sha256,expires_at) SELECT $1,tenant_id,$2,$3,$4,revision,$2,organization_id,credential_profile_id,credential_version,credential_key_id,'08ac257de1548c8ec5e83dae1a79373711c3d644',$5,'apply',$6,now()-interval '1 minute' FROM lzc.application_platform_contracts WHERE revision=$7",
        [
          job,
          owner.userId,
          f.instance,
          f.version,
          `applications/${owner.tenantId}/${f.instance}/terraform.tfstate`,
          "a".repeat(64),
          f.revision,
        ],
      );
      await admin.query(
        "INSERT INTO lzc.application_dispatches(job_id,tenant_id,instance_id,owner_user_id,approved_by,approval_session_id,status,finished_at) VALUES($1,$2,$3,$4,$4,$5,$6,now())",
        [job, owner.tenantId, f.instance, owner.userId, owner.id, status],
      );
    });
  };
  await apply("standard", "failed");
  await imported(() =>
    admin
      .query(
        "INSERT INTO lzc.application_order_deletions(instance_id,tenant_id,deleted_by) VALUES($1,$2,$3)",
        [f.instance, owner.tenantId, owner.userId],
      )
      .then(() => {}),
  );
  expect((await configurations.get(owner, saved.id)).deletionBlocker).toBe(
    "instance_exists",
  );
  await expect(configurations.remove(owner, saved.id, 1)).rejects.toMatchObject(
    { code: "55000", message: "configuration_instance_exists" },
  );
  await apply("destroy", "failed");
  await expect(configurations.remove(owner, saved.id, 1)).rejects.toMatchObject(
    { code: "55000", message: "configuration_instance_exists" },
  );
  expect(await pending()).toBe(true);
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.application_namespaces(tenant_id,instance_id,platform_apply,binding,fingerprint,principal,phase) VALUES($1,$2,$3,$4,'fixture',$5,'removing')",
      [owner.tenantId, f.instance, f.run, randomUUID(), Buffer.alloc(29)],
    );
  });
  await apply("destroy", "succeeded");
  expect(await pending()).toBe(true);
  await admin.query(
    "UPDATE lzc.application_namespaces SET phase='removed' WHERE instance_id=$1",
    [f.instance],
  );
  expect(await pending()).toBe(false);
  const destroyedParents = async () =>
    (
      await admin.query(
        "SELECT lzc_auth.retirement_destroyed_parents($1,$2) parents",
        [owner.tenantId, JSON.stringify([{ id: f.instance }])],
      )
    ).rows[0].parents;
  expect(await destroyedParents()).toEqual({ [f.instance]: "folder-fixture" });
  expect(await pending(outsider.tenantId)).toBe(true);
  await apply("standard", "failed");
  expect(await destroyedParents()).toEqual({});
  expect(await pending()).toBe(true);
  await apply("destroy", "succeeded");
  expect(await pending()).toBe(false);
  expect((await configurations.get(owner, saved.id)).canDelete).toBe(true);
  await configurations.remove(owner, saved.id, 1);
  expect(
    (
      await admin.query(
        "SELECT id FROM lzc.application_instances WHERE id=$1",
        [f.instance],
      )
    ).rowCount,
  ).toBe(1);
});

it("retains the original credential binding for dependent orders through key revocation", async () => {
  const { f, profile, delegation } = await lifetimeFixture();
  const transition = (sql: string) =>
    withTenant(runtime, owner, (c) => c.query(sql, [profile, "expiry-key"]));
  const evidence = async () =>
    (
      await admin.query(
        `SELECT p.key_id,p.pending_revocation_key_id,o.binding_sha256=sha256(convert_to(jsonb_build_array(p.tenant_id,p.id,p.service_account,d.credential_key_id)::text,'UTF8')) AS origin_matches,o.tenant_id,
            d.credential_key_id AS delegation_key
       FROM lzc.credential_profiles p JOIN lzc.application_execution_delegations d
         ON d.id=$2 AND d.tenant_id=p.tenant_id AND d.credential_profile_id=p.id
       LEFT JOIN lzc.credential_federation_origins o ON o.profile_id=p.id
       WHERE p.id=$1`,
        [profile, delegation],
      )
    ).rows[0];
  // The generic lifetime fixture uses a dummy contract. Model the exact original
  // contract binding before performing a real profile cutover.
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.application_platform_contracts SET credential_profile_id=$2,credential_key_id='expiry-key' WHERE revision=$1",
      [f.revision, profile],
    );
  });
  const held = await admin.query(
    "SELECT credential_migration_hold FROM lzc.tenants WHERE id=$1",
    [owner.tenantId],
  );
  const current = async () =>
    (
      await admin.query(
        "SELECT lzc_auth.application_expiry_current(id) AS ok FROM lzc.application_expiry_authorities WHERE instance_id=$1",
        [f.instance],
      )
    ).rows[0].ok;
  expect((await evidence()).origin_matches).toBeNull();
  expect(
    (
      await transition(
        "SELECT lzc_auth.switch_profile_to_federation($1,$2) AS done",
      )
    ).rows[0].done,
  ).toBe(true);
  expect(
    (
      await transition(
        "SELECT lzc_auth.confirm_profile_key_revocation($1,$2) AS done",
      )
    ).rows[0].done,
  ).toBe(true);
  expect(await evidence()).toEqual({
    key_id: null,
    pending_revocation_key_id: null,
    origin_matches: true,
    tenant_id: owner.tenantId,
    delegation_key: "expiry-key",
  });
  try {
    await admin.query(
      "UPDATE lzc.tenants SET credential_migration_hold=true WHERE id=$1",
      [owner.tenantId],
    );
    await admin.query(
      "UPDATE lzc.application_expiry_authorities SET status='preparing' WHERE instance_id=$1",
      [f.instance],
    );
    expect(await current()).toBe(true);
    await admin.query(
      "UPDATE lzc.application_execution_delegations SET revoked_at=now() WHERE id=$1",
      [delegation],
    );
    expect(await current()).toBe(false);
  } finally {
    await admin.query(
      "UPDATE lzc.tenants SET credential_migration_hold=$2 WHERE id=$1",
      [owner.tenantId, held.rows[0].credential_migration_hold],
    );
  }
  await expect(
    withTenant(runtime, owner, (c) =>
      c.query(
        "DELETE FROM lzc.credential_federation_origins WHERE profile_id=$1",
        [profile],
      ),
    ),
  ).rejects.toMatchObject({ code: "42501" });
});

it("force-forgets an applied platform while retaining its Plan/Apply constraints", async () => {
  const f = await standalonePlatform();
  const configurations = new Configurations(runtime);
  const saved = await configurations.create(
    owner,
    createEditorConfiguration("standalone", randomUUID()),
  );
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET configuration_id=$2 WHERE state_key=$1",
      [f.stateKey, saved.id],
    );
  });
  const preview = await configurations.forgetPreview(owner, saved.id, 1);
  expect(preview.counts["lzc.plan_runs"]).toBe(2);
  await expect(
    imported(async () => {
      await admin.query("UPDATE lzc.plan_runs SET plan_id=NULL WHERE id=$1", [
        f.apply,
      ]);
    }),
  ).rejects.toMatchObject({ code: "23514", constraint: "execution_binding" });
  await configurations.forget(owner, saved.id, 1, preview.sha256, saved.name);
  expect(
    (
      await admin.query(
        "SELECT id FROM lzc.plan_runs WHERE id=ANY($1::uuid[])",
        [[f.run, f.apply]],
      )
    ).rowCount,
  ).toBe(0);
  expect(
    (await configurations.list(owner)).some((c) => c.id === saved.id),
  ).toBe(false);
});

it("force-forgets application Plan/Apply pairs without nulling their required plan binding", async () => {
  const subject = await user();
  const f = await fixture(subject);
  const configurations = new Configurations(runtime);
  const saved = await configurations.create(
    subject,
    createEditorConfiguration("standalone", randomUUID()),
  );
  const plan = randomUUID(),
    apply = randomUUID();
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET configuration_id=$2 WHERE state_key=$1",
      [f.stateKey, saved.id],
    );
    for (const [id, operation, parent] of [
      [plan, "plan", null],
      [apply, "apply", plan],
    ] as const) {
      await admin.query(
        "INSERT INTO lzc.application_jobs(id,tenant_id,instance_id,owner_user_id,issuer_session_id,idempotency_key,operation,inputs,binding_sha256,expires_at,plan_id,artifact_sha256) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '1 hour',$10,$11)",
        [
          id,
          subject.tenantId,
          f.instance,
          subject.userId,
          subject.id,
          randomUUID(),
          operation,
          {
            variables: { application: { name: "forget fixture" } },
            acceleratorRevision: "a".repeat(40),
          },
          "a".repeat(64),
          parent,
          parent ? "b".repeat(64) : null,
        ],
      );
    }
  });
  const preview = await configurations.forgetPreview(subject, saved.id, 1);
  expect(preview.counts["lzc.application_jobs"]).toBe(2);
  await configurations.forget(subject, saved.id, 1, preview.sha256, saved.name);
  expect(
    (
      await admin.query(
        "SELECT id FROM lzc.application_jobs WHERE id=ANY($1::uuid[])",
        [[plan, apply]],
      )
    ).rowCount,
  ).toBe(0);
});

it("force-forgets exactly one configuration and its descendants without cloud rights, retaining other configurations and shared parents", async () => {
  const subject = await user();
  const configurations = new Configurations(runtime);
  const saved = await configurations.create(
    subject,
    createEditorConfiguration("standalone", randomUUID()),
  );
  const other = await configurations.create(
    subject,
    createEditorConfiguration("standalone", randomUUID()),
  );
  const f = await fixture(subject),
    g = await fixture(subject);
  await imported(async () => {
    await admin.query("UPDATE lzc.plan_runs SET state_key=$2 WHERE id=$1", [
      f.run,
      f.stateKey,
    ]);
    await admin.query("UPDATE lzc.plan_runs SET state_key=$2 WHERE id=$1", [
      g.run,
      g.stateKey,
    ]);
  });
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET configuration_id=$2 WHERE state_key=$1",
      [f.stateKey, saved.id],
    );
    await admin.query(
      "UPDATE lzc.platform_states SET configuration_id=$2 WHERE state_key=$1",
      [g.stateKey, other.id],
    );
  });
  expect((await configurations.get(subject, saved.id)).deletionBlocker).toBe(
    "instance_exists",
  );
  await expect(
    configurations.forgetPreview(
      { ...outsider, tenantId: subject.tenantId },
      saved.id,
      1,
    ),
  ).rejects.toMatchObject({ code: "42501" });
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.memberships SET manage_members=false WHERE tenant_id=$1 AND user_id=$2",
      [subject.tenantId, subject.userId],
    );
  });
  await expect(
    configurations.forgetPreview(subject, saved.id, 1),
  ).rejects.toMatchObject({ code: "42501" });
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.memberships SET manage_members=true WHERE tenant_id=$1 AND user_id=$2",
      [subject.tenantId, subject.userId],
    );
    await admin.query(
      "UPDATE lzc.plan_runs SET status='starting' WHERE id=$1",
      [f.run],
    );
  });
  expect(
    (await configurations.forgetPreview(subject, saved.id, 1)).configurationId,
  ).toBe(saved.id);
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.plan_runs SET status='succeeded' WHERE id=$1",
      [f.run],
    );
    await admin.query(
      "INSERT INTO lzc.state_configuration_aliases VALUES($1,$2,$3)",
      [subject.tenantId, other.id, f.stateKey],
    );
  });
  await expect(
    configurations.forgetPreview(subject, saved.id, 1),
  ).rejects.toMatchObject({
    code: "55000",
    message: "configuration_forget_shared_state",
  });
  await imported(async () => {
    await admin.query(
      "DELETE FROM lzc.state_configuration_aliases WHERE tenant_id=$1 AND configuration_id=$2",
      [subject.tenantId, other.id],
    );
  });
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET migration_run_id=$2 WHERE state_key=$1",
      [g.stateKey, f.run],
    );
  });
  await expect(
    configurations.forgetPreview(subject, saved.id, 1),
  ).rejects.toMatchObject({
    code: "55000",
    message: "configuration_forget_shared_state",
  });
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET migration_run_id=NULL WHERE state_key=$1",
      [g.stateKey],
    );
  });
  const backend = randomUUID();
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.state_backends(id,tenant_id,descriptor,identity_sha256,credentials_ciphertext) VALUES($1,$2,'{}',$3,$4)",
      [backend, subject.tenantId, "a".repeat(64), Buffer.alloc(29)],
    );
    await admin.query(
      "UPDATE lzc.platform_states SET backend_id=$2,ciphertext=NULL WHERE state_key=$1",
      [f.stateKey, backend],
    );
    await admin.query(
      "INSERT INTO lzc_auth.notifications(tenant_id,user_id,event_key,topic,kind,resource_type,resource_id,email_status) VALUES($1,$2,$3,'execution-success','execution-succeeded','platform',$4,'suppressed')",
      [subject.tenantId, subject.userId, randomUUID(), f.run],
    );
  });
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET pending_backend_id=$2 WHERE state_key=$1",
      [g.stateKey, backend],
    );
  });
  expect(
    (await configurations.forgetPreview(subject, saved.id, 1)).counts[
      "lzc.state_backends"
    ],
  ).toBeUndefined();
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.platform_states SET pending_backend_id=NULL WHERE state_key=$1",
      [g.stateKey],
    );
    await admin.query(
      "UPDATE lzc_auth.notifications SET email_status='sending' WHERE resource_id=$1",
      [f.run],
    );
  });
  expect(
    (await configurations.forgetPreview(subject, saved.id, 1)).configurationId,
  ).toBe(saved.id);
  await imported(async () => {
    await admin.query(
      "UPDATE lzc_auth.notifications SET email_status='suppressed' WHERE resource_id=$1",
      [f.run],
    );
  });
  const preview = await configurations.forgetPreview(subject, saved.id, 1);
  expect(preview.counts["lzc.state_backends"]).toBe(1);
  expect(preview.counts["lzc_auth.notifications"]).toBe(1);
  expect(preview.counts["lzc.configurations"]).toBe(1);
  expect(preview.counts["lzc.platform_states"]).toBe(1);
  expect(preview.counts["lzc.application_instances"]).toBe(1);
  await expect(
    configurations.forget(subject, saved.id, 1, preview.sha256, "wrong name"),
  ).rejects.toMatchObject({ code: "40001" });
  await expect(
    configurations.forget(subject, saved.id, 1, "f".repeat(64), saved.name),
  ).rejects.toMatchObject({ code: "40001" });
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc_auth.notifications(tenant_id,user_id,event_key,topic,kind,resource_type,resource_id,email_status) VALUES($1,$2,$3,'execution-success','execution-succeeded','platform',$4,'suppressed')",
      [subject.tenantId, subject.userId, randomUUID(), f.run],
    );
  });
  await expect(
    configurations.forget(subject, saved.id, 1, preview.sha256, saved.name),
  ).rejects.toMatchObject({ code: "40001" });
  await configurations.update(
    subject,
    saved.id,
    1,
    createEditorConfiguration("standalone", randomUUID()),
  );
  await expect(
    configurations.forget(subject, saved.id, 1, preview.sha256, saved.name),
  ).rejects.toMatchObject({ code: "40001" });
  const current = await configurations.get(subject, saved.id);
  const fresh = await configurations.forgetPreview(subject, saved.id, 2);
  await configurations.forget(subject, saved.id, 2, fresh.sha256, current.name);
  await configurations.forget(subject, saved.id, 2, fresh.sha256, current.name);
  expect((await configurations.list(subject)).map((c) => c.id)).toEqual([
    other.id,
  ]);
  for (const [table, column, id] of [
    ["platform_states", "state_key", f.stateKey],
    ["plan_runs", "id", f.run],
    ["deployment_preparations", "id", f.preparation],
    ["application_instances", "id", f.instance],
    ["application_platform_contracts", "revision", f.revision],
    ["application_template_versions", "id", f.version],
  ])
    expect(
      (await admin.query(`SELECT 1 FROM lzc.${table} WHERE ${column}=$1`, [id]))
        .rowCount,
    ).toBe(0);
  expect(
    (
      await admin.query("SELECT 1 FROM lzc.state_backends WHERE id=$1", [
        backend,
      ])
    ).rowCount,
  ).toBe(0);
  expect(
    (
      await admin.query(
        "SELECT 1 FROM lzc_auth.notifications WHERE resource_id=$1",
        [f.run],
      )
    ).rowCount,
  ).toBe(0);
  expect(
    (
      await admin.query(
        "SELECT 1 FROM lzc.platform_states WHERE state_key=$1",
        [g.stateKey],
      )
    ).rowCount,
  ).toBe(1);
  expect(
    (
      await admin.query("SELECT 1 FROM lzc.application_instances WHERE id=$1", [
        g.instance,
      ])
    ).rowCount,
  ).toBe(1);
  expect(
    (
      await admin.query(
        "SELECT 1 FROM lzc.configuration_forget_receipts WHERE configuration_id=$1",
        [saved.id],
      )
    ).rowCount,
  ).toBe(1);
  expect(
    (await admin.query("SELECT 1 FROM lzc.configuration_forget_authorizations"))
      .rowCount,
  ).toBe(0);
  await expect(
    configurations.remove(subject, other.id, 1),
  ).rejects.toMatchObject({
    code: "55000",
    message: "configuration_instance_exists",
  });
});

for (const status of ["starting", "applying", "recovery_required", "failed"]) {
  it(`force-forgets ${status} execution without reconciliation, revoking its warm assignment and retaining only cleanup identifiers`, async () => {
    const subject = await user();
    const configurations = new Configurations(runtime);
    const saved = await configurations.create(
      subject,
      createEditorConfiguration("standalone", randomUUID()),
    );
    const f = await fixture(subject);
    const app = randomUUID(),
      slot = randomUUID(),
      space = randomUUID(),
      source = randomUUID();
    await imported(async () => {
      await admin.query(
        "UPDATE lzc.plan_runs SET state_key=$2,status=$3,input_claimed=true,cleaned=false,runner_app_id=$4 WHERE id=$1",
        [f.run, f.stateKey, status, app],
      );
      await admin.query(
        "UPDATE lzc.platform_states SET configuration_id=$2,lock_run_id=$3,lock_id='force-forget-test' WHERE state_key=$1",
        [f.stateKey, saved.id, f.run],
      );
      await admin.query(
        "INSERT INTO lzc.runner_pool_slots(id,pool_key,origin,space_id,source_droplet_id,app_id,token_hash,status,job_id,assignment,expires_at) VALUES($1,'forget-test','https://configurator.example',$2,$3,$4,$5,'assigned',$6,$7,now()+interval '1 hour')",
        [slot, space, source, app, "a".repeat(64), f.run, Buffer.alloc(29)],
      );
    });
    await expect(
      configurations.remove(subject, saved.id, 1),
    ).rejects.toMatchObject({ message: "configuration_execution_active" });
    const preview = await configurations.forgetPreview(subject, saved.id, 1);
    // Live progress and diagnostics must not make a reviewed scope impossible to confirm.
    await imported(async () => {
      await admin.query(
        "UPDATE lzc.plan_runs SET error_code='progress_changed' WHERE id=$1",
        [f.run],
      );
    });
    expect(
      (await configurations.forgetPreview(subject, saved.id, 1)).sha256,
    ).toBe(preview.sha256);
    await configurations.forget(
      subject,
      saved.id,
      1,
      preview.sha256,
      saved.name,
    );
    expect(
      (await configurations.list(subject)).some((c) => c.id === saved.id),
    ).toBe(false);
    expect(
      (await admin.query("SELECT id FROM lzc.plan_runs WHERE id=$1", [f.run]))
        .rowCount,
    ).toBe(0);
    expect(
      (
        await admin.query(
          "SELECT status,assignment,token_hash FROM lzc.runner_pool_slots WHERE id=$1",
          [slot],
        )
      ).rows,
    ).toEqual([{ status: "retiring", assignment: null, token_hash: null }]);
    expect(
      (
        await admin.query(
          "SELECT kind,runner_id,app_id FROM lzc.configuration_forget_runner_cleanup WHERE configuration_id=$1 ORDER BY kind",
          [saved.id],
        )
      ).rows,
    ).toEqual([
      { kind: "plan", runner_id: f.run, app_id: app },
      { kind: "recovery", runner_id: f.run, app_id: null },
      { kind: "warm", runner_id: slot, app_id: app },
    ]);
    await expect(
      withTenant(runtime, subject, (c) =>
        c.query(
          "INSERT INTO lzc.configuration_forget_runner_cleanup(kind,runner_id,configuration_id) VALUES('plan',$1,$2)",
          [randomUUID(), saved.id],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });
}

it("keeps forgotten-runner cleanup durable through late creation, leases and restarts without storing input payloads", async () => {
  const runner = randomUUID(),
    configuration = randomUUID();
  await admin.query(
    "INSERT INTO lzc.configuration_forget_runner_cleanup(kind,runner_id,configuration_id) VALUES('plan',$1,$2)",
    [runner, configuration],
  );
  const pending = async () =>
    (
      await runtime.query(
        "SELECT * FROM lzc_auth.pending_configuration_forget_runners()",
      )
    ).rows;
  expect(await pending()).toContainEqual({
    kind: "plan",
    runner_id: runner,
    app_id: null,
  });
  expect((await pending()).some((r) => r.runner_id === runner)).toBe(false);
  await runtime.query(
    "SELECT lzc_auth.confirm_configuration_forget_runner('plan',$1)",
    [runner],
  );
  expect(
    (
      await admin.query(
        "SELECT confirmed_at FROM lzc.configuration_forget_runner_cleanup WHERE runner_id=$1",
        [runner],
      )
    ).rows[0].confirmed_at,
  ).toBeNull();
  await admin.query(
    "UPDATE lzc.configuration_forget_runner_cleanup SET requested_at=now()-interval '2 hours',last_attempt_at=NULL WHERE runner_id=$1",
    [runner],
  );
  expect(await pending()).toContainEqual({
    kind: "plan",
    runner_id: runner,
    app_id: null,
  });
  await runtime.query(
    "SELECT lzc_auth.confirm_configuration_forget_runner('plan',$1)",
    [runner],
  );
  expect(
    (
      await admin.query(
        "SELECT confirmed_at FROM lzc.configuration_forget_runner_cleanup WHERE runner_id=$1",
        [runner],
      )
    ).rows[0].confirmed_at,
  ).not.toBeNull();
  expect((await pending()).some((r) => r.runner_id === runner)).toBe(false);
});

it("queues namespace work only after successful application completion and prevents stale reactivation", async () => {
  const f = await fixture();
  const binding = randomUUID();
  await admin.query(
    "INSERT INTO lzc.application_namespaces(tenant_id,instance_id,platform_apply,binding,fingerprint,principal) VALUES ($1,$2,$3,$4,'fixture','fixture')",
    [owner.tenantId, f.instance, f.run, binding],
  );
  const status = async () =>
    (
      await admin.query(
        "SELECT phase FROM lzc.application_namespaces WHERE instance_id=$1",
        [f.instance],
      )
    ).rows[0].phase;
  // Replay completion events against the migration trigger, without dispatching a runner.
  await admin.query(
    "CREATE TEMP TABLE namespace_events(job_id uuid,tenant_id uuid,instance_id uuid,status text,finished_at timestamptz)",
  );
  await admin.query(
    "CREATE TRIGGER namespace_events AFTER INSERT ON namespace_events FOR EACH ROW EXECUTE FUNCTION lzc_auth.namespace_after_apply()",
  );
  const event = async (operation: string, purpose: string, status: string) => {
    const id = randomUUID();
    await imported(async () => {
      await admin.query(
        "INSERT INTO lzc.application_jobs(id,tenant_id,instance_id,owner_user_id,issuer_session_id,idempotency_key,operation,inputs,binding_sha256,expires_at,plan_id,artifact_sha256) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '1 hour',$10,$11)",
        [
          id,
          owner.tenantId,
          f.instance,
          owner.userId,
          owner.id,
          randomUUID(),
          operation,
          { purpose },
          "a".repeat(64),
          operation === "apply" ? randomUUID() : null,
          operation === "apply" ? "a".repeat(64) : null,
        ],
      );
    });
    await admin.query(
      "INSERT INTO namespace_events VALUES($1,$2,$3,$4,now())",
      [id, owner.tenantId, f.instance, status],
    );
  };
  await event("plan", "standard", "succeeded");
  await event("apply", "standard", "failed");
  expect(await status()).toBe("waiting");
  await event("apply", "standard", "succeeded");
  expect(await status()).toBe("pending");
  await event("apply", "destroy", "failed");
  expect(await status()).toBe("pending");
  await event("apply", "destroy", "succeeded");
  expect(await status()).toBe("removing");
  await event("apply", "standard", "succeeded");
  expect(await status()).toBe("removing");
});

it("pins a native namespace binding to the applying workspace profile without a prior key", async () => {
  const f = await fixture(),
    profile = randomUUID(),
    apply = randomUUID();
  await imported(async () => {
    await admin.query(
      "INSERT INTO lzc.credential_profiles(id,tenant_id,owner_user_id,name,service_account,key_id,state) VALUES($1,$2,$3,'Namespace fixture','orders@sa.stackit.cloud',null,'federation_pending')",
      [profile, owner.tenantId, outsider.userId],
    );
    await admin.query(
      "UPDATE lzc.deployment_preparations SET credential_id=$1 WHERE id=$2",
      [profile, f.preparation],
    );
    await admin.query(
      "UPDATE lzc.platform_states SET stable_aad=true,federated_http=true WHERE state_key=$1",
      [f.stateKey],
    );
    await admin.query(
      "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,status,mode,operation,plan_id,artifact_sha256,state_key,state_version,applied_state_version,cleaned,finished_at) VALUES($1,$2,$3,$4,$5,'succeeded','platform-apply','apply',$6,$7,$8,1,1,true,now())",
      [
        apply,
        owner.tenantId,
        owner.userId,
        f.preparation,
        randomUUID(),
        f.run,
        "a".repeat(64),
        f.stateKey,
      ],
    );
    await admin.query(
      "UPDATE lzc.application_platform_contracts SET credential_profile_id=$1,credential_key_id=$2 WHERE revision=$3",
      [profile, "wif:" + profile, f.revision],
    );
    await admin.query(
      "UPDATE lzc.application_platform_sources SET credential_profile_id=$1,credential_key_id=$2,apply_run_id=$4 WHERE revision=$3",
      [profile, "wif:" + profile, f.revision, apply],
    );
  });
  const descriptor = {
    endpoint: "https://object.storage.eu01.onstackit.cloud",
    region: "eu01",
    bucket: "yxq-" + randomUUID() + "-tfstate",
    key: "terraform.tfstate",
    useLockfile: true,
  };
  const enable = (session: Session) =>
    withTenant(
      runtime,
      session,
      async (client) =>
        (
          await client.query(
            "SELECT lzc_auth.configure_native_application($1,$2,$3) AS id",
            [session.id, f.revision, descriptor],
          )
        ).rows[0].id,
    );
  await expect(enable(outsider)).rejects.toThrow();
  const id = await enable(owner);
  expect(await enable(owner)).toBe(id);
  const resolved = async () =>
    (
      await admin.query(
        "SELECT lzc_auth.application_federated_delegation($1,$2) AS id",
        [owner.tenantId, f.instance],
      )
    ).rows[0].id;
  expect(await resolved()).toBe(id);
  await imported(async () => {
    await admin.query(
      "UPDATE lzc.deployment_preparations SET credential_id=NULL WHERE id=$1",
      [f.preparation],
    );
  });
  expect(await resolved()).toBeNull();
  await expect(enable(owner)).rejects.toThrow();
});
