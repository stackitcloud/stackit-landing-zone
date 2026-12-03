import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PostgresAuthStore } from "../apps/api/src/auth/store.js";
import { PostgresCredentialProfiles } from "../apps/api/src/credentials/profiles.js";
import { MigrationGuardedSecrets } from "../apps/api/src/credentials/secrets.js";
import { Invitations } from "../apps/api/src/organisation/invitations.js";
import { PostgresOrganisations } from "../apps/api/src/organisation/service.js";
import { withTenant } from "../apps/api/src/storage/database.js";
import { migrate } from "../apps/api/src/storage/migrations.js";

const address = new URL(process.env.LZC_TEST_DATABASE_URL ?? "");
if (
  !["localhost", "127.0.0.1"].includes(address.hostname) ||
  address.pathname !== "/configurator_test"
)
  throw Error("Refusing non-local/non-test database");
const admin = new pg.Client({ connectionString: address.href });
const connection = {
  host: address.hostname,
  port: Number(address.port),
  database: "configurator_test",
};
const migration = new pg.Client({
  ...connection,
  user: "configurator_migration",
  password: "migration-test-only",
});
const pool = new pg.Pool({
  ...connection,
  user: "configurator_app",
  password: "runtime-test-only",
  max: 2,
});
const store = new PostgresAuthStore(pool);
const workspaces = new PostgresOrganisations(pool);
const directory = fileURLToPath(new URL("../apps/api/db/", import.meta.url));
beforeAll(async () => {
  await admin.connect();
  await admin.query(
    "DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='configurator_migration') THEN CREATE ROLE configurator_migration LOGIN PASSWORD 'migration-test-only'; END IF; IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='configurator_app') THEN CREATE ROLE configurator_app LOGIN PASSWORD 'runtime-test-only'; END IF; END $$; ALTER DATABASE configurator_test OWNER TO configurator_migration",
  );
  await migration.connect();
  await migrate(migration, directory);
}, 30000);
afterAll(async () => {
  await Promise.all([pool.end(), migration.end(), admin.end()]);
});
async function login() {
  const token = randomBytes(32).toString("base64url");
  const session = await store.createStackitSession({
    id: randomUUID(),
    hash: (await import("../apps/api/src/auth/store.js")).tokenHash(token),
    csrfToken: randomBytes(32).toString("base64url"),
    expiresAt: new Date(Date.now() + 3600000),
    identity: {
      issuer: "https://accounts.stackit.cloud",
      subject: randomUUID(),
      email: "onboarding@example.test",
      emailVerified: true,
      verificationMethod: "signed-id-token-and-userinfo",
      tokenExpiresAt: new Date(Date.now() + 3600000).toISOString(),
      organization: null,
    },
  });
  return { session, token };
}
it("creates only an unprivileged login context, selects a workspace explicitly and returns to selection after revocation", async () => {
  const { session, token } = await login();
  expect(await store.resolveSession(token)).toMatchObject({
    tenantKind: "account",
    productRoles: [],
    manageMembers: false,
  });
  expect(await workspaces.overview(session)).toMatchObject({
    activeTenantId: null,
    tenants: [],
    members: [],
  });
  await expect(
    workspaces.switch(session, session.tenantId),
  ).rejects.toMatchObject({ code: "42501" });
  await expect(
    withTenant(pool, session, (c) =>
      c.query(
        "INSERT INTO lzc.configurations(tenant_id,created_by,name,document) VALUES($1,$2,'forbidden','{}')",
        [session.tenantId, session.userId],
      ),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  const tenantId = await workspaces.create(
    session,
    "Platform team",
    randomUUID(),
  );
  expect((await store.resolveSession(token))?.tenantKind).toBe("account");
  await workspaces.switch(session, tenantId);
  const selected = await store.resolveSession(token);
  if (!selected) throw Error("Selected session missing");
  expect(selected).toMatchObject({
    tenantId,
    tokenTenantId: session.tenantId,
    tenantKind: "organisation",
    productRoles: ["platform-engineer"],
  });
  expect((await workspaces.overview(selected)).tenants[0]).toMatchObject({
    id: tenantId,
    organizationVerified: false,
  });
  const second = await login();
  const invitations = new Invitations(pool);
  const invitation = await invitations.create(
    selected,
    ["platform-engineer"],
    true,
  );
  await invitations.use(second.session, invitation.token, true);
  const manager = await store.resolveSession(second.token);
  if (!manager) throw Error("Invited manager missing");
  await workspaces.editMember(manager, session.userId, [], false, true);
  expect(await store.resolveSession(token)).toMatchObject({
    tenantId: session.tenantId,
    tokenTenantId: session.tenantId,
    tenantKind: "account",
    productRoles: [],
    manageMembers: false,
  });
  expect((await workspaces.overview(session)).tenants).toEqual([]);
});

it("upgrades empty personal homes to hidden accounts and retains used homes as ordinary unverified workspaces without changing data IDs", async () => {
  const empty = await login();
  const used = await login();
  const configurationId = randomUUID();
  const profileId = randomUUID();
  await migration.query("BEGIN");
  try {
    await migration.query(
      "ALTER TABLE lzc.tenants DROP CONSTRAINT tenants_kind_check; ALTER TABLE lzc.tenants DROP CONSTRAINT tenant_kind; ALTER TABLE lzc.tenants ADD CONSTRAINT tenants_kind_check CHECK(kind IN ('account','personal','organisation')); ALTER TABLE lzc.tenants ADD CONSTRAINT tenant_kind CHECK(true)",
    );
    await migration.query(
      "UPDATE lzc.tenants SET kind='personal',name='Persönlicher Arbeitsbereich' WHERE id=ANY($1::uuid[])",
      [[empty.session.tenantId, used.session.tenantId]],
    );
    await migration.query(
      "UPDATE lzc.memberships SET role='admin' WHERE tenant_id=ANY($1::uuid[])",
      [[empty.session.tenantId, used.session.tenantId]],
    );
    await migration.query(
      "INSERT INTO lzc.configurations(id,tenant_id,created_by,name,document) VALUES($1,$2,$3,'Existing draft','{}')",
      [configurationId, used.session.tenantId, used.session.userId],
    );
    await migration.query(
      "INSERT INTO lzc.credential_profiles(id,tenant_id,owner_user_id,name,service_account,key_id) VALUES($1,$2,$3,'Existing profile','synthetic@sa.stackit.cloud','synthetic-key')",
      [profileId, used.session.tenantId, used.session.userId],
    );
    await migration.query(
      "INSERT INTO lzc.application_groups(tenant_id,name,is_default) VALUES($1,'Application Owners',true) ON CONFLICT DO NOTHING",
      [empty.session.tenantId],
    );
    const before = (
      await migration.query(
        "SELECT to_jsonb(c) AS value FROM lzc.credential_profiles c WHERE id=$1",
        [profileId],
      )
    ).rows[0].value;
    await migration.query(
      await readFile(directory + "/097_explicit_workspaces.sql", "utf8"),
    );
    expect(
      (
        await migration.query("SELECT kind,name FROM lzc.tenants WHERE id=$1", [
          empty.session.tenantId,
        ])
      ).rows[0],
    ).toEqual({ kind: "account", name: "account" });
    expect(
      (
        await migration.query(
          "SELECT kind,owner_user_id,organization_id,organization_verified FROM lzc.tenants WHERE id=$1",
          [used.session.tenantId],
        )
      ).rows[0],
    ).toEqual({
      kind: "organisation",
      owner_user_id: null,
      organization_id: null,
      organization_verified: false,
    });
    expect(
      (
        await migration.query(
          "SELECT to_jsonb(c) AS value FROM lzc.credential_profiles c WHERE id=$1",
          [profileId],
        )
      ).rows[0].value,
    ).toEqual(before);
    expect(
      (
        await migration.query(
          "SELECT id,tenant_id FROM lzc.configurations WHERE id=$1",
          [configurationId],
        )
      ).rows[0],
    ).toEqual({ id: configurationId, tenant_id: used.session.tenantId });
    const overview = (
      await migration.query(
        "SELECT lzc_auth.organisation_overview($1) AS value",
        [used.session.id],
      )
    ).rows[0].value;
    expect(overview).toMatchObject({
      activeTenantId: null,
      tenants: [
        {
          id: used.session.tenantId,
          kind: "organisation",
          organizationVerified: false,
        },
      ],
    });
    await migration.query("SELECT lzc_auth.switch_organisation($1,$2)", [
      used.session.id,
      used.session.tenantId,
    ]);
    const org = randomUUID();
    await migration.query(
      "SELECT lzc_auth.assign_workspace_organization($1,$2,$3)",
      [used.session.id, used.session.tenantId, org],
    );
    expect(
      (
        await migration.query(
          "SELECT organization_id,organization_verified FROM lzc.tenants WHERE id=$1",
          [used.session.tenantId],
        )
      ).rows[0],
    ).toEqual({ organization_id: org, organization_verified: false });
  } finally {
    await migration.query("ROLLBACK");
  }
});

it("blocks legacy credentials and execution for a held workspace while leaving other workspaces available", async () => {
  const { session } = await login();
  const held = await workspaces.create(
    session,
    "Migrating workspace",
    randomUUID(),
  );
  const unaffected = await workspaces.create(
    session,
    "Other workspace",
    randomUUID(),
  );
  await migration.query(
    "UPDATE lzc.tenants SET credential_migration_hold=true WHERE id=$1",
    [held],
  );
  const insertProfile = (tenantId: string) =>
    migration.query(
      "INSERT INTO lzc.credential_profiles(id,tenant_id,owner_user_id,name,service_account,key_id) VALUES($1,$2,$3,'Test','fixture@sa.stackit.cloud','fixture')",
      [randomUUID(), tenantId, session.userId],
    );
  await expect(insertProfile(held)).rejects.toMatchObject({
    message: "credential_migration_required",
  });
  expect((await insertProfile(unaffected)).rowCount).toBe(1);
  const unexpected = async (): Promise<never> => {
    throw Error("Unexpected secret store access");
  };
  const profiles = new PostgresCredentialProfiles(pool, {
    get: unexpected,
    put: unexpected,
    remove: unexpected,
  });
  const owner = { ...session, tenantId: held };
  const guarded = new MigrationGuardedSecrets(pool, {
    get: unexpected,
    put: unexpected,
    remove: unexpected,
  });
  await expect(guarded.get(owner, randomUUID())).rejects.toMatchObject({
    message: "credential_migration_required",
  });
  await expect(
    guarded.get({ ...owner, tenantId: unaffected }, randomUUID()),
  ).rejects.toThrow("Unexpected secret store access");
  await expect(
    withTenant(pool, owner, (c) =>
      c.query("SELECT lzc_auth.require_legacy_credential_access($1)", [
        unaffected,
      ]),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  const id = await profiles.createFederated(
    owner,
    "Migrating",
    "fixture@sa.stackit.cloud",
  );
  expect(await profiles.list(owner)).toEqual([
    expect.objectContaining({ id, keyId: null, state: "federation_pending" }),
  ]);
  await expect(profiles.check(owner, id, randomUUID())).rejects.toMatchObject({
    code: "credential_not_stored",
  });
  await profiles.remove(owner, id);
  expect(await profiles.list(owner)).toEqual([]);
  for (const table of [
    "plan_runs",
    "application_jobs",
    "retirement_jobs",
    "application_state_recovery_tasks",
  ]) {
    await expect(
      migration.query(`INSERT INTO lzc.${table}(tenant_id) VALUES($1)`, [held]),
    ).rejects.toMatchObject({ message: "credential_migration_required" });
  }
  await expect(
    withTenant(pool, { ...session, tenantId: held }, (c) =>
      c.query(
        "UPDATE lzc.tenants SET credential_migration_hold=false WHERE id=$1",
        [held],
      ),
    ),
  ).rejects.toMatchObject({ code: "42501" });
});

it("waits for legacy reads to finish before activating the migration hold", async () => {
  const { session } = await login();
  const id = await workspaces.create(
    session,
    "Cutover concurrency",
    randomUUID(),
  );
  const owner = { ...session, tenantId: id };
  const read = (client: pg.PoolClient) =>
    client.query("SELECT lzc_auth.require_legacy_credential_access($1)", [id]);
  const activate = () =>
    migration.query(
      "UPDATE lzc.tenants SET credential_migration_hold=true WHERE id=$1",
      [id],
    );
  await withTenant(pool, owner, async (client) => {
    await read(client);
    await migration.query("BEGIN");
    try {
      await migration.query("SET LOCAL lock_timeout='200ms'");
      await expect(activate()).rejects.toMatchObject({ code: "55P03" });
    } finally {
      await migration.query("ROLLBACK");
    }
  });
  await activate();
  await expect(withTenant(pool, owner, read)).rejects.toMatchObject({
    message: "credential_migration_required",
  });
});
