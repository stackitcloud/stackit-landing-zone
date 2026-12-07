import { createHash, randomUUID } from "node:crypto";
import { platformUpgradeAcceleratorCommit } from "@lzc/contracts";
import {
  catalogue,
  configurationValues,
  createDraft,
  createEditorConfiguration,
  createPlatformDraftCopy,
  editCommonInput,
  exportCommonTfvars,
  type JsonValue,
  migrateCommonConfiguration,
  recordValues,
  savedDraft,
  serializeTfvars,
  type Template,
} from "@lzc/domain";
import { expect, it, vi } from "vitest";
import { buildApp } from "../apps/api/src/app.js";
import type { AuthServices } from "../apps/api/src/auth/routes.js";
import type { Session } from "../apps/api/src/auth/store.js";
import {
  acceleratorCommit,
  preparationManifest,
  preparationTfvars,
} from "../apps/api/src/deployments/preparations.js";

import { privateRetirementRevision } from "../apps/api/src/retirements/source-inputs.js";

it("keeps the historically qualified retirement provider update pinned", () => {
  expect(
    privateRetirementRevision("0158273593f9c99ec7bc34b46b85facf3e1f7f21"),
  ).toBe("a15aa0e94d4e0dba5e1ac1075b063240bbaafb41");
  expect(privateRetirementRevision(platformUpgradeAcceleratorCommit)).toBe(
    platformUpgradeAcceleratorCommit,
  );
});

it("requires a version-bound administration capability before preparing HA without exporting secrets", () => {
  const id = randomUUID();
  let document = createEditorConfiguration("hub-and-spoke-firewall", id);
  const organizationId = randomUUID();
  document = editCommonInput(document, "organization_id", organizationId);
  document = editCommonInput(document, "owner_email", "owner@stackit.cloud");
  document = editCommonInput(document, "connectivity", {
    network_area: {
      ranges: ["10.0.0.0/16"],
      transfer_network: "10.255.0.0/24",
    },
    firewall: {
      name: "firewall",
      flavor: "c1.2",
      zone: "eu01-1",
      lan_network_range: "10.0.0.0/24",
      wan_network_range: "10.0.1.0/24",
      ha: { backup_zone: "eu01-2" },
    },
  });
  const input = {
    source: "database" as const,
    configurationId: id,
    revision: 1,
    credentialId: randomUUID(),
  };
  const snapshot = {
    document,
    head: "1",
    tfvars: serializeTfvars(recordValues(document)),
  };
  const checked = {
    version: 3,
    keyId: "ha-key",
    check: {
      status: "passed" as const,
      code: "organization_readable" as const,
      organizationId,
      organizationName: "HA test",
      checkedAt: new Date().toISOString(),
    },
  };
  expect(() => preparationManifest(input, snapshot, checked)).toThrow(
    "firewall_administration_required",
  );
  const manifest = preparationManifest(input, snapshot, {
    ...checked,
    firewallAdministrationConfigured: true,
  });
  expect(manifest.credential).toEqual({
    id: input.credentialId,
    secretVersion: 3,
    keyId: "ha-key",
    firewallAdministration: true,
  });
  expect(preparationTfvars(manifest)).toBe(snapshot.tfvars);
  expect(preparationTfvars(manifest)).not.toContain("firewall_admin_");
  expect(JSON.stringify(manifest)).not.toContain("password");
});

it("binds initial service plans to the exact saved inputs and organization proof", () => {
  let document = createEditorConfiguration("standalone", randomUUID());
  const organization = randomUUID();
  document = editCommonInput(document, "organization_id", organization);
  document = editCommonInput(document, "owner_email", "owner@stackit.cloud");
  for (const [key, value] of [
    ["audit_logs", { s3_object_lock: false }],
    ["observability", { logs_retention_days: 14 }],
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
  const input = {
    source: "database",
    configurationId: document.id,
    revision: 7,
    credentialId: randomUUID(),
  } as const;
  const tfvars = serializeTfvars(recordValues(document));
  const snapshot = { document, head: "7", tfvars };
  const checked = {
    version: 2,
    keyId: "service-plan-key",
    check: {
      status: "passed",
      code: "organization_readable",
      organizationId: organization,
      organizationName: "Test organization",
      checkedAt: new Date().toISOString(),
    },
  } as const;
  const manifest = preparationManifest(input, snapshot, checked);
  expect(preparationTfvars(manifest)).toBe(tfvars);
  expect(manifest.tfvarsSha256).toBe(
    createHash("sha256").update(tfvars).digest("hex"),
  );
  expect(manifest.credential).toEqual({
    id: input.credentialId,
    secretVersion: 2,
    keyId: checked.keyId,
  });
  expect(manifest.limitations).toEqual(
    expect.arrayContaining(["plan-not-created", "apply-not-approved"]),
  );
  expect(() =>
    preparationManifest(
      input,
      { ...snapshot, document: editCommonInput(document, "devops", null) },
      checked,
    ),
  ).toThrow("preparation_not_verified");
  expect(() =>
    preparationManifest(input, snapshot, {
      ...checked,
      check: { ...checked.check, organizationId: randomUUID() },
    }),
  ).toThrow("preparation_not_verified");
  expect(() =>
    preparationManifest(input, { ...snapshot, head: "8" }, checked),
  ).toThrow("preparation_not_verified");
});

it("binds a preparation to the saved configuration, code revision, secret version and exact organization", () => {
  const template = catalogue.templates.find(
    (item) => item.id === "standalone",
  ) as Template;
  const draft = createDraft(template);
  draft.organization = randomUUID();
  draft.owner = "owner@stackit.cloud";
  for (const project of draft.projects) project.owner = draft.owner;
  for (const sandbox of draft.sandboxes) sandbox.owner = draft.owner;
  const document = savedDraft(randomUUID(), draft);
  const input = {
    target: { id: 123, owner: "alice", name: "accelerator" },
    head: "a".repeat(40),
    configurationId: document.id,
    credentialId: randomUUID(),
  };
  const snapshot = {
    document,
    head: input.head,
    tfvars: serializeTfvars(configurationValues(document)),
  };
  const checked = {
    version: 2,
    keyId: "key-1",
    check: {
      status: "passed" as const,
      code: "organization_readable" as const,
      organizationId: draft.organization,
      organizationName: "Customer",
      checkedAt: new Date().toISOString(),
    },
  };
  const manifest = preparationManifest(input, snapshot, checked);
  const common = migrateCommonConfiguration(document);
  const commonManifest = preparationManifest(
    input,
    { ...snapshot, document: common, tfvars: exportCommonTfvars(common) },
    checked,
  );
  expect(commonManifest.configuration.schemaVersion).toBe(3);
  expect(commonManifest.organization.id).toBe(draft.organization);
  expect(commonManifest.tfvarsSha256).toBe(manifest.tfvarsSha256);
  const platform = createPlatformDraftCopy(common, randomUUID());
  const platformExport = exportCommonTfvars(platform);
  const platformManifest = preparationManifest(
    { ...input, configurationId: platform.id },
    { document: platform, head: input.head, tfvars: platformExport },
    checked,
  );
  expect(platformManifest.configuration).toEqual(platform);
  expect(platformManifest.tfvarsSha256).not.toBe(manifest.tfvarsSha256);
  expect(platformExport).toContain("landing_zones = {}\n");
  expect(platformExport).toContain("sandboxes = []\n");
  expect(platformExport).not.toContain("project_name");

  for (const configuration of [document, common, platform]) {
    const values = recordValues(configuration);
    expect(values.labels).toMatchObject({
      landing_zone_accelerator: "true",
      landing_zone_configurator: "true",
    });
    const boundInput = { ...input, configurationId: configuration.id };
    const validSnapshot = {
      document: configuration,
      head: input.head,
      tfvars: serializeTfvars(values),
    };
    expect(
      preparationManifest(boundInput, validSnapshot, checked).configuration,
    ).toEqual(configuration);
    for (const labels of [
      { managed_by: "opentofu" },
      { landing_zone_accelerator: "true" },
      { landing_zone_accelerator: "true", landing_zone_configurator: "false" },
    ]) {
      expect(() =>
        preparationManifest(
          boundInput,
          {
            ...validSnapshot,
            tfvars: serializeTfvars({ ...values, labels }),
          },
          checked,
        ),
      ).toThrow("preparation_not_verified");
    }
  }

  expect(manifest.accelerator.commit).toBe(acceleratorCommit);
  expect("repository" in manifest.source && manifest.source.commit).toBe(
    input.head,
  );
  expect(manifest.configuration).toEqual(document);
  expect(manifest.credential).toEqual({
    id: input.credentialId,
    secretVersion: 2,
    keyId: "key-1",
  });
  expect(manifest.tfvarsSha256).toMatch(/^[a-f0-9]{64}$/);
  expect(manifest.limitations).toContain("plan-not-created");
  const databaseManifest = preparationManifest(
    {
      source: "database",
      configurationId: document.id,
      revision: 2,
      credentialId: input.credentialId,
    },
    { ...snapshot, head: "2" },
    checked,
  );
  expect(databaseManifest.source).toMatchObject({
    kind: "database",
    configurationId: document.id,
    revision: 2,
  });
  const tenantId = randomUUID();
  const upgradeInput = {
    ...input,
    platformUpgrade: {
      confirm: true,
      acceleratorCommit: platformUpgradeAcceleratorCommit,
    } as const,
  };
  expect(() => preparationManifest(upgradeInput, snapshot, checked)).toThrow(
    "platform_upgrade_unavailable",
  );
  const upgraded = preparationManifest(
    upgradeInput,
    snapshot,
    checked,
    tenantId,
  );
  expect(upgraded.accelerator.commit).toBe(platformUpgradeAcceleratorCommit);
  expect(upgraded.platformContractNamespace).toBe(tenantId);
  expect(upgraded.configuration).toEqual(manifest.configuration);
  expect(upgraded.source).toEqual(manifest.source);
  expect(upgraded.credential).toEqual(manifest.credential);
  expect(upgraded.organization).toEqual(manifest.organization);
  expect(upgraded.tfvarsSha256).not.toBe(manifest.tfvarsSha256);
  for (const commit of [
    "aad5071ef50309735e7e133dded8da9b8ae8e163",
    "28762d435a4b1dd12124d3ef3761f2a01c0d40fc",
    "da973687eb8966e407e575b1531e0c23a27a1737",
  ]) {
    expect(
      preparationTfvars({
        ...upgraded,
        accelerator: { ...upgraded.accelerator, commit },
      }),
    ).toBe(preparationTfvars(upgraded));
  }
  expect(preparationTfvars(upgraded)).toContain(tenantId);
  expect(
    preparationTfvars({
      ...upgraded,
      accelerator: {
        ...upgraded.accelerator,
        commit: "6398834bf20a4f24ea81c1f7dd0627025b4a81ce",
      },
    }),
  ).toBe(preparationTfvars(upgraded));
  expect(
    preparationTfvars({
      ...upgraded,
      accelerator: {
        ...upgraded.accelerator,
        commit: "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
      },
    }),
  ).toBe(preparationTfvars(upgraded));
  expect(preparationTfvars(manifest)).toBe(snapshot.tfvars);
  expect(manifest.accelerator.commit).toBe(acceleratorCommit);
  expect(manifest.platformContractNamespace).toBeUndefined();
  expect(
    "documentSha256" in databaseManifest.source &&
      databaseManifest.source.documentSha256,
  ).toMatch(/^[a-f0-9]{64}$/);
  expect(() =>
    preparationManifest(
      {
        source: "database",
        configurationId: document.id,
        revision: 3,
        credentialId: input.credentialId,
      },
      { ...snapshot, head: "2" },
      checked,
    ),
  ).toThrow();
  expect(() =>
    preparationManifest(input, { ...snapshot, head: "b".repeat(40) }, checked),
  ).toThrow();
  expect(() =>
    preparationManifest(input, snapshot, { ...checked, version: 0 }),
  ).toThrow();
  expect(() =>
    preparationManifest(input, snapshot, {
      ...checked,
      check: { ...checked.check, organizationId: randomUUID() },
    }),
  ).toThrow();
  expect(() =>
    preparationManifest(input, snapshot, {
      ...checked,
      check: { ...checked.check, status: "failed" },
    }),
  ).toThrow();
});
it("requires session and CSRF, rejects caller-supplied organization/code and forwards only the user's GitHub token", async () => {
  const session: Session = {
    id: randomUUID(),
    userId: randomUUID(),
    tenantId: randomUUID(),
    githubId: "101",
    login: "alice",
    csrfToken: "a".repeat(43),
    expiresAt: new Date(Date.now() + 3600000),
  };
  const auth: AuthServices = {
    origin: "https://configurator.example",
    clientId: "test",
    store: {
      resolveSession: vi.fn(async () => session),
      beginLogin: vi.fn(),
      consumeLogin: vi.fn(),
      createSession: vi.fn(),
      deleteSession: vi.fn(),
    },
    github: { authorize: vi.fn() },
    tokens: {
      get: vi.fn(async () => "ghu_only_this_user"),
      put: vi.fn(),
      remove: vi.fn(),
    },
  };
  const preparations = {
    capabilities: vi.fn(() => ({
      platformUpgradeEnabled: true,
      runnerAcceleratorCommit: platformUpgradeAcceleratorCommit,
    })),
    list: vi.fn(async () => []),
    create: vi.fn(async () => ({ id: randomUUID() })),
    remove: vi.fn(async () => {}),
  };
  const app = buildApp({ auth, preparations });
  try {
    const headers = {
      cookie: `__Host-lzc-session=${"b".repeat(43)}`,
      origin: auth.origin,
      "x-lzc-csrf": session.csrfToken,
    };
    const payload = {
      target: { id: 123, owner: "alice", name: "accelerator" },
      head: "a".repeat(40),
      configurationId: randomUUID(),
      credentialId: randomUUID(),
    };
    expect((await app.inject("/api/v1/preparations")).statusCode).toBe(401);
    const available = await app.inject({
      url: "/api/v1/preparations",
      headers,
    });
    expect(available.statusCode).toBe(200);
    expect(available.json().capabilities).toEqual(preparations.capabilities());
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/preparations",
          payload,
          headers: { ...headers, origin: "https://attacker.example" },
        })
      ).statusCode,
    ).toBe(403);
    for (const extra of [
      { organizationId: randomUUID() },
      { acceleratorCommit: "b".repeat(40) },
      { tenantId: randomUUID() },
      {
        platformUpgrade: {
          confirm: false,
          acceleratorCommit: platformUpgradeAcceleratorCommit,
        },
      },
      { platformUpgrade: { confirm: true, acceleratorCommit: "b".repeat(40) } },
      {
        platformUpgrade: {
          confirm: true,
          acceleratorCommit: platformUpgradeAcceleratorCommit,
          tenantId: randomUUID(),
        },
      },
    ])
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/v1/preparations",
            payload: { ...payload, ...extra },
            headers,
          })
        ).statusCode,
      ).toBe(400);
    const result = await app.inject({
      method: "POST",
      url: "/api/v1/preparations",
      payload,
      headers,
    });
    expect(result.statusCode).toBe(201);
    expect(preparations.create).toHaveBeenCalledExactlyOnceWith(
      session,
      "ghu_only_this_user",
      payload,
    );
    auth.tokens.get = vi.fn(async () => {
      throw new Error("GitHub must not be used");
    });
    const databaseInput = {
      source: "database",
      configurationId: randomUUID(),
      revision: 1,
      credentialId: payload.credentialId,
    };
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/preparations",
          headers,
          payload: databaseInput,
        })
      ).statusCode,
    ).toBe(201);
    expect(auth.tokens.get).not.toHaveBeenCalled();
    expect(preparations.create).toHaveBeenLastCalledWith(
      session,
      null,
      databaseInput,
    );
    const upgradeInput = {
      ...databaseInput,
      platformUpgrade: {
        confirm: true,
        acceleratorCommit: platformUpgradeAcceleratorCommit,
      },
    };
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/preparations",
          headers,
          payload: upgradeInput,
        })
      ).statusCode,
    ).toBe(201);
    expect(preparations.create).toHaveBeenLastCalledWith(
      session,
      null,
      upgradeInput,
    );
    expect(result.body).not.toContain("ghu_");
    expect(
      (await app.inject({ url: "/api/v1/preparations", headers })).json(),
    ).toEqual({ preparations: [], capabilities: preparations.capabilities() });
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/preparations/${randomUUID()}`,
          headers: { ...headers, "x-lzc-csrf": "" },
        })
      ).statusCode,
    ).toBe(403);
    expect(preparations.remove).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});
