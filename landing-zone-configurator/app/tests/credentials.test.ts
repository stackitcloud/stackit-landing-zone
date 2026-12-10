import { generateKeyPairSync, randomUUID } from "node:crypto";
import {
  copyFile,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import { buildApp } from "../apps/api/src/app.js";
import type { AuthServices } from "../apps/api/src/auth/routes.js";
import type { Session } from "../apps/api/src/auth/store.js";
import { parseServiceAccountKey } from "../apps/api/src/credentials/key.js";
import { LocalCredentialSecrets } from "../apps/api/src/credentials/local-secrets.js";
import {
  MigrationGuardedSecrets,
  VaultCredentialSecrets,
} from "../apps/api/src/credentials/secrets.js";
import { KeyInventoryError } from "../apps/api/src/credentials/workload-federation.js";
import { VaultConnection } from "../apps/api/src/storage/vault.js";

const privateKey = generateKeyPairSync("rsa", { modulusLength: 2048 })
  .privateKey.export({ format: "pem", type: "pkcs8" })
  .toString();
const key = {
  active: true,
  credentials: {
    kid: randomUUID(),
    iss: "test@sa.stackit.cloud",
    sub: randomUUID(),
    aud: "https://service-account.api.stackit.cloud",
    privateKey,
  },
};
const session: Session = {
  id: randomUUID(),
  userId: randomUUID(),
  tenantId: randomUUID(),
  githubId: "101",
  login: "alice",
  csrfToken: "a".repeat(43),
  expiresAt: new Date(Date.now() + 3600000),
};
const settings = {
  address: "https://prod.sm.eu01.stackit.cloud",
  instance: randomUUID(),
  username: "test-user",
  password: "test-password",
};
const apps: ReturnType<typeof buildApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});
it("persists local keys encrypted, create-only, owner-bound and removable across restarts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lzc-secrets-"));
  try {
    const secrets = await LocalCredentialSecrets.open(directory);
    const id = randomUUID();
    await secrets.put(session, id, parseServiceAccountKey(key));
    await expect(
      secrets.put(session, id, parseServiceAccountKey(key)),
    ).rejects.toThrow();
    const filename = (await readdir(directory)).find((name) =>
      name.endsWith(".sealed"),
    );
    if (!filename) throw new Error("Encrypted secret missing");
    const path = join(directory, filename);
    const sealed = await readFile(path);
    expect(sealed.includes(Buffer.from(privateKey))).toBe(false);
    expect(sealed.includes(Buffer.from(key.credentials.iss))).toBe(false);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    const restarted = await LocalCredentialSecrets.open(directory);
    expect(await restarted.get(session, id)).toEqual({ key, version: 1 });
    const other = { ...session, tenantId: randomUUID(), userId: randomUUID() };
    await expect(restarted.get(other, id)).rejects.toThrow();
    await copyFile(
      path,
      join(directory, `${other.tenantId}_${other.userId}_${id}.sealed`),
    );
    await expect(restarted.get(other, id)).rejects.toThrow();
    sealed.writeUInt8(sealed.readUInt8(12) ^ 1, 12);
    await writeFile(path, sealed);
    await expect(restarted.get(session, id)).rejects.toThrow();
    await restarted.remove(session, id);
    await restarted.remove(session, id);
    await expect(restarted.get(session, id)).rejects.toThrow();
    await expect(restarted.remove(session, "../master.key")).rejects.toThrow();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it("accepts generated RSA keys but rejects malformed, inactive, expired and mismatched keys", () => {
  expect(parseServiceAccountKey({ ...key, unexpected: "discard" })).toEqual(
    key,
  );
  for (const invalid of [
    { ...key, active: false },
    { ...key, validUntil: "2020-01-01T00:00:00Z" },
    { ...key, id: "other" },
    { ...key, credentials: { ...key.credentials, privateKey: "not a key" } },
    {
      ...key,
      credentials: { ...key.credentials, aud: "https://attacker.example" },
    },
    {
      ...key,
      credentials: {
        ...key.credentials,
        privateKey: generateKeyPairSync("ed25519")
          .privateKey.export({ format: "pem", type: "pkcs8" })
          .toString(),
      },
    },
  ])
    expect(() => parseServiceAccountKey(invalid)).toThrow();
});
it("encrypts and restores appliance administration with the same immutable owner-bound profile", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lzc-firewall-secrets-"));
  const administration = {
    username: "fixture-admin",
    password: "fixture-only-private-password",
  };
  const id = randomUUID();
  try {
    const secrets = await LocalCredentialSecrets.open(directory);
    await secrets.put(session, id, parseServiceAccountKey(key), administration);
    const filename = (await readdir(directory)).find((name) =>
      name.endsWith(".sealed"),
    );
    if (!filename) throw new Error("Encrypted profile missing");
    const sealed = await readFile(join(directory, filename));
    for (const value of [administration.username, administration.password])
      expect(sealed.includes(Buffer.from(value))).toBe(false);
    const reopened = await LocalCredentialSecrets.open(directory);
    expect(await reopened.get(session, id)).toEqual({
      key,
      version: 1,
      firewallAdministration: administration,
    });
    await expect(
      reopened.get({ ...session, tenantId: randomUUID() }, id),
    ).rejects.toThrow();
    await expect(
      secrets.put(session, randomUUID(), parseServiceAccountKey(key), {
        ...administration,
        password: "invalid\npassword",
      }),
    ).rejects.toThrow();
    await reopened.remove(session, id);
    await expect(reopened.get(session, id)).rejects.toThrow();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it("stores appliance administration only in the owner-bound Vault secret and validates it on read", async () => {
  const id = randomUUID();
  const administration = {
    username: "fixture-admin",
    password: "fixture-only-private-password",
  };
  let stored: object | undefined;
  const request = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).includes("auth/userpass"))
      return Response.json({ auth: { client_token: "fixture-vault-token" } });
    if (String(url).includes("/data/")) {
      if (init?.method === "POST") {
        stored = JSON.parse(String(init.body)).data;
        return new Response(null, { status: 204 });
      }
      return Response.json({
        data: { metadata: { version: 1 }, data: stored },
      });
    }
    return new Response(null, { status: 204 });
  });
  const secrets = new VaultCredentialSecrets(
    new VaultConnection(settings, request),
  );
  await secrets.put(session, id, parseServiceAccountKey(key), administration);
  expect(stored).toMatchObject({
    tenantId: session.tenantId,
    userId: session.userId,
    profileId: id,
    firewallAdministration: administration,
  });
  expect(await secrets.get(session, id)).toEqual({
    key,
    version: 1,
    firewallAdministration: administration,
  });
  stored = {
    ...stored,
    firewallAdministration: { ...administration, extra: "not-allowed" },
  };
  await expect(secrets.get(session, id)).rejects.toThrow();
});
it("uses owner-scoped secret paths, create-only CAS and permanent deletion of all versions", async () => {
  const request = vi.fn<typeof fetch>(async (url, init) => {
    expect(String(url).startsWith(`${settings.address}/v1/`)).toBe(true);
    expect(init?.redirect).toBe("error");
    if (String(url).includes("auth/userpass"))
      return Response.json({ auth: { client_token: "vault-test-token" } });
    return new Response(null, { status: 204 });
  });
  const secrets = new VaultCredentialSecrets(
    new VaultConnection(settings, request),
  );
  const id = randomUUID();
  await secrets.put(session, id, parseServiceAccountKey(key));
  const write = request.mock.calls[1];
  expect(write?.[0]).toBe(
    `${settings.address}/v1/${settings.instance}/data/configurator/tenants/${session.tenantId}/users/${session.userId}/credentials/${id}`,
  );
  expect(JSON.parse(String(write?.[1]?.body))).toMatchObject({
    options: { cas: 0 },
    data: {
      profileId: id,
      userId: session.userId,
      tenantId: session.tenantId,
      key,
    },
  });
  await secrets.remove(session, id);
  expect(request.mock.calls[4]?.[0]).toContain(
    `/${settings.instance}/metadata/`,
  );
  expect(request.mock.calls[4]?.[1]?.method).toBe("DELETE");
  expect(
    request.mock.calls.filter(([url]) => String(url).endsWith("revoke-self")),
  ).toHaveLength(2);
  request.mockClear();
  await expect(secrets.remove(session, "../other")).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
it("protects credential routes with the session and CSRF, rejects identity injection and never returns a key", async () => {
  const resolve = vi.fn(async () => session as Session | null);
  const auth: AuthServices = {
    origin: "https://configurator.example",
    clientId: "test",
    store: {
      resolveSession: resolve,
      beginLogin: vi.fn(),
      consumeLogin: vi.fn(),
      createSession: vi.fn(),
      deleteSession: vi.fn(),
    },
    github: { authorize: vi.fn() },
    tokens: { put: vi.fn(), get: vi.fn(), remove: vi.fn() },
  };
  const profiles = {
    check: vi.fn(),
    list: vi.fn(async () => []),
    create: vi.fn(async () => "11111111-2222-4333-8444-555555555555"),
    remove: vi.fn(async () => {}),
  };
  const createFederated = vi.fn(async () => randomUUID());
  const federation = { registration: vi.fn(), verifyTrust: vi.fn() };
  const federatedApp = buildApp({
    auth,
    credentials: {
      ...profiles,
      createFederated,
      checkRevocation: vi.fn(async () => {
        throw new KeyInventoryError(403, "credential_revocation_access_denied");
      }),
    },
    workloadFederation: federation,
  });
  apps.push(federatedApp);
  const headers = {
    cookie: `__Host-lzc-session=${"b".repeat(43)}`,
    origin: auth.origin,
    "x-lzc-csrf": session.csrfToken,
  };
  const denial = await federatedApp.inject({
    method: "POST",
    url: `/api/v1/credentials/${randomUUID()}/check-revocation`,
    headers,
    payload: { projectId: randomUUID() },
  });
  expect(denial.statusCode).toBe(403);
  expect(denial.json()).toEqual({
    error: "credential_revocation_access_denied",
  });
  const verificationUrl = `/api/v1/credentials/${randomUUID()}/federation`;
  expect(
    (
      await federatedApp.inject({
        method: "POST",
        url: verificationUrl,
        headers,
      })
    ).statusCode,
  ).toBe(404);
  expect(
    (
      await federatedApp.inject({
        method: "POST",
        url: verificationUrl,
        headers: { ...headers, "x-lzc-csrf": "" },
      })
    ).statusCode,
  ).toBe(403);
  expect(
    (
      await federatedApp.inject({
        method: "POST",
        url: verificationUrl,
        headers,
        payload: { tenantId: randomUUID() },
      })
    ).statusCode,
  ).toBe(400);
  expect(federation.verifyTrust).not.toHaveBeenCalled();
  // The missing profile and the invalid request body each consumed an attempt.
  for (let attempt = 2; attempt < 10; attempt++) {
    const response = await federatedApp.inject({
      method: "POST",
      url: verificationUrl,
      headers,
    });
    expect(response.statusCode).toBe(404);
  }
  const lookups = profiles.list.mock.calls.length;
  const limited = await federatedApp.inject({
    method: "POST",
    url: `/api/v1/credentials/${randomUUID()}/federation`,
    headers,
  });
  expect(limited.statusCode).toBe(429);
  expect(limited.headers["retry-after"]).toBeDefined();
  expect(profiles.list).toHaveBeenCalledTimes(lookups);
  expect(federation.verifyTrust).not.toHaveBeenCalled();
  const identity = { name: "New", serviceAccount: "fixture@sa.stackit.cloud" };
  const submit = (body: object) =>
    federatedApp.inject({
      method: "POST",
      url: "/api/v1/credentials",
      headers,
      payload: body,
    });
  expect(
    (await submit({ ...identity, serviceAccountKey: key })).statusCode,
  ).toBe(400);
  expect(
    (await submit({ ...identity, serviceAccount: "person@example.com" }))
      .statusCode,
  ).toBe(400);
  expect((await submit(identity)).statusCode).toBe(201);
  expect(createFederated).toHaveBeenCalledExactlyOnceWith(
    session,
    identity.name,
    identity.serviceAccount,
  );
  expect(profiles.create).not.toHaveBeenCalled();
  const app = buildApp({ auth, credentials: profiles });
  apps.push(app);
  const payload = { name: "My profile", serviceAccountKey: key };
  expect(
    (await app.inject({ method: "POST", url: "/api/v1/credentials", payload }))
      .statusCode,
  ).toBe(401);
  expect(
    (
      await app.inject({
        method: "POST",
        url: "/api/v1/credentials",
        headers: { ...headers, origin: "https://attacker.example" },
        payload,
      })
    ).statusCode,
  ).toBe(403);
  expect(
    (
      await app.inject({
        method: "POST",
        url: "/api/v1/credentials",
        headers,
        payload: { ...payload, tenantId: randomUUID() },
      })
    ).statusCode,
  ).toBe(400);
  const result = await app.inject({
    method: "POST",
    url: "/api/v1/credentials",
    headers,
    payload,
  });
  expect(result.statusCode).toBe(201);
  expect(result.json()).toEqual({
    stored: true,
    profileId: "11111111-2222-4333-8444-555555555555",
  });
  expect(result.body).not.toContain(privateKey);
  expect(profiles.create).toHaveBeenCalledExactlyOnceWith(
    session,
    "My profile",
    key,
  );
  const administration = {
    username: "fixture-admin",
    password: "fixture-only-private-password",
  };
  const withAdministration = await app.inject({
    method: "POST",
    url: "/api/v1/credentials",
    headers,
    payload: { ...payload, firewallAdministration: administration },
  });
  expect(withAdministration.statusCode).toBe(201);
  expect(withAdministration.body).not.toContain(administration.password);
  expect(withAdministration.body).not.toContain(administration.username);
  expect(profiles.create).toHaveBeenLastCalledWith(
    session,
    "My profile",
    key,
    administration,
  );
  for (const invalid of [
    { ...administration, password: "" },
    { ...administration, username: "not a username" },
    { ...administration, endpoint: "https://untrusted.example" },
  ]) {
    const result = await app.inject({
      method: "POST",
      url: "/api/v1/credentials",
      headers,
      payload: { ...payload, firewallAdministration: invalid },
    });
    expect(result.statusCode).toBe(400);
    expect(result.body).not.toContain(administration.password);
  }
  const organizationId = randomUUID();
  profiles.check.mockResolvedValueOnce({
    status: "passed",
    organizationId,
    organizationName: "Test",
    code: "organization_readable",
    checkedAt: new Date().toISOString(),
  });
  expect(
    (
      await app.inject({
        method: "POST",
        url: `/api/v1/credentials/${session.id}/check`,
        headers: { ...headers, "x-lzc-csrf": "" },
        payload: { organizationId },
      })
    ).statusCode,
  ).toBe(403);
  const check = await app.inject({
    method: "POST",
    url: `/api/v1/credentials/${session.id}/check`,
    headers,
    payload: { organizationId },
  });
  expect(check.statusCode).toBe(200);
  expect(check.json().check.status).toBe("passed");
  expect(profiles.check).toHaveBeenCalledExactlyOnceWith(
    session,
    session.id,
    organizationId,
  );
  expect(auth.tokens.get).not.toHaveBeenCalled();
  const list = await app.inject({ url: "/api/v1/credentials", headers });
  expect(list.headers["cache-control"]).toBe("no-store");
  expect(list.json()).toEqual({ profiles: [] });
  expect(
    (await app.inject({ url: `/api/v1/credentials/${randomUUID()}`, headers }))
      .statusCode,
  ).toBe(404);
  profiles.create.mockRejectedValueOnce(new Error(privateKey));
  const failure = await app.inject({
    method: "POST",
    url: "/api/v1/credentials",
    headers,
    payload,
  });
  expect(failure.statusCode).toBe(503);
  expect(failure.body).not.toContain("PRIVATE KEY");
  const id = randomUUID();
  expect(
    (
      await app.inject({
        method: "DELETE",
        url: `/api/v1/credentials/${id}`,
        headers: { ...headers, "x-lzc-csrf": "" },
      })
    ).statusCode,
  ).toBe(403);
  expect(
    (
      await app.inject({
        method: "DELETE",
        url: `/api/v1/credentials/${id}`,
        headers,
      })
    ).statusCode,
  ).toBe(204);
  expect(profiles.remove).toHaveBeenCalledExactlyOnceWith(session, id);
});

it("preserves the current STACKIT Accounts audience and token endpoint through upload", async () => {
  const current = {
    ...key,
    credentials: {
      ...key.credentials,
      aud: "https://accounts.stackit.cloud",
      tokenEndpoint: "https://accounts.stackit.cloud/oauth/v2/token",
    },
  };
  const parsed = parseServiceAccountKey(current);
  expect(parsed).toEqual(current);
  const request = vi.fn<typeof fetch>(async (url) =>
    String(url).includes("auth/userpass")
      ? Response.json({ auth: { client_token: "test-token" } })
      : new Response(null, { status: 204 }),
  );
  const secrets = new VaultCredentialSecrets(
    new VaultConnection(settings, request),
  );
  await secrets.put(session, randomUUID(), parsed);
  const saved = JSON.parse(String(request.mock.calls[1]?.[1]?.body));
  expect(saved.data.key.credentials).toEqual(current.credentials);
  for (const tokenEndpoint of [
    "https://attacker.example/token",
    "http://accounts.stackit.cloud/oauth/v2/token",
    "https://accounts.stackit.cloud.attacker.example/oauth/v2/token",
    "https://accounts.stackit.cloud/oauth/v2/token?redirect=other",
  ]) {
    expect(() =>
      parseServiceAccountKey({
        ...current,
        credentials: { ...current.credentials, tokenEndpoint },
      }),
    ).toThrow();
  }
});

it("checks every secret identity field and exposes only a validated key with its Vault version internally", async () => {
  const id = randomUUID();
  const data = {
    tenantId: session.tenantId,
    userId: session.userId,
    profileId: id,
    kind: "stackit-service-account",
    key,
  };
  for (const change of [
    { tenantId: randomUUID() },
    { userId: randomUUID() },
    { profileId: randomUUID() },
    { kind: "github" },
    {},
  ]) {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ auth: { client_token: "private" } }),
      )
      .mockResolvedValueOnce(
        Response.json({
          data: { metadata: { version: 2 }, data: { ...data, ...change } },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const store = new VaultCredentialSecrets(
      new VaultConnection(settings, request),
    );
    if (Object.keys(change).length)
      await expect(store.get(session, id)).rejects.toThrow();
    else expect(await store.get(session, id)).toEqual({ key, version: 2 });
    expect(request.mock.calls[2]?.[0]).toContain("revoke-self");
  }
});

it("disables legacy Vault reads and uploads in federation-only mode while permitting purge", async () => {
  const pool = new Pool();
  const store = { get: vi.fn(), put: vi.fn(), remove: vi.fn() };
  const secrets = new MigrationGuardedSecrets(pool, store, true);
  try {
    const id = randomUUID();
    await expect(secrets.get(session, id)).rejects.toThrow(
      "Legacy credential access disabled",
    );
    await expect(
      secrets.put(session, id, parseServiceAccountKey(key)),
    ).rejects.toThrow("Legacy credential access disabled");
    expect(store.get).not.toHaveBeenCalled();
    expect(store.put).not.toHaveBeenCalled();
    await secrets.remove(session, id);
    expect(store.remove).toHaveBeenCalledWith(session, id);
  } finally {
    await pool.end();
  }
});

it.each(["userpass", "token"])(
  "copies and verifies firewall credentials with %s and retries without overwriting",
  async (mode) => {
    const instance = randomUUID();
    const id = randomUUID();
    const administration = {
      username: "fixture-admin",
      password: "fixture & only",
    };
    let destination: unknown;
    let writes = 0;
    const customerLogin = {
      username: "customer-user",
      password: "example temporary password",
    };
    const revoked: string[] = [];
    let sourceOwner = session.userId;
    const request = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith("/auth/userpass/login/customer-user")) {
        expect(JSON.parse(String(init?.body))).toEqual({
          password: customerLogin.password,
        });
        return Response.json({ auth: { client_token: "customer-token" } });
      }
      if (path.includes("auth/userpass"))
        return Response.json({ auth: { client_token: "source-token" } });
      if (path.endsWith("auth/token/revoke-self")) {
        revoked.push(new Headers(init?.headers).get("X-Vault-Token")!);
        return new Response(null, { status: 204 });
      }
      const token = new Headers(init?.headers).get("X-Vault-Token");
      if (path.includes(settings.instance)) {
        expect(token).toBe("source-token");
        return Response.json({
          data: {
            data: {
              tenantId: session.tenantId,
              userId: sourceOwner,
              profileId: id,
              kind: "stackit-service-account",
              key,
              firewallAdministration: administration,
            },
          },
        });
      }
      expect(token).toBe("customer-token");
      expect(path).toBe(
        `/v1/${instance}/data/configurator/firewalls/${session.tenantId}/${id}`,
      );
      if (init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({
          options: { cas: 0 },
          data: administration,
        });
        writes++;
        destination = administration;
        return new Response(null, { status: 204 });
      }
      return destination
        ? Response.json({ data: { data: destination } })
        : new Response(null, { status: 404 });
    });
    const store = new VaultCredentialSecrets(
      new VaultConnection(settings, request),
    );
    const transfer = () =>
      store.transferFirewall(
        session,
        id,
        instance,
        mode === "userpass" ? customerLogin : "customer-token",
      );
    await transfer();
    await transfer();
    destination = { ...administration, password: "different" };
    await expect(transfer()).rejects.toThrow();
    sourceOwner = randomUUID();
    await expect(transfer()).rejects.toThrow();
    expect(writes).toBe(1);
    expect(revoked.filter((token) => token === "customer-token")).toHaveLength(
      mode === "userpass" ? 3 : 0,
    );
  },
);

it("generates one customer-held password and recovers a successful write after a lost response", async () => {
  const instance = randomUUID(),
    profile = randomUUID();
  let copy: { username: string; password: string } | undefined;
  const store = new VaultCredentialSecrets(
    new VaultConnection(settings, async (url, init) => {
      expect(String(url)).toBe(
        `${settings.address}/v1/${instance}/data/configurator/firewalls/${session.tenantId}/${profile}`,
      );
      expect(new Headers(init?.headers).get("X-Vault-Token")).toBe(
        "test-token",
      );
      if (init?.method === "POST") {
        expect(copy).toBeUndefined();
        const request = JSON.parse(String(init.body));
        expect(request.options).toEqual({ cas: 0 });
        expect(request.data.username).toBe("root");
        expect(request.data.password).toMatch(/^[a-zA-Z0-9_-]{43}$/);
        copy = request.data;
        throw new Error("test connection interrupted");
      }
      return copy
        ? Response.json({ data: { data: copy } })
        : new Response(null, { status: 404 });
    }),
  );
  const setup = () =>
    store.customerFirewall(session, profile, instance, "test-token");
  await expect(setup()).rejects.toThrow("test connection interrupted");
  await expect(setup()).resolves.toBeUndefined();
});
