import { generateKeyPairSync, randomUUID } from "node:crypto";
import Fastify from "fastify";
import { jwtVerify } from "jose";
import { expect, it, vi } from "vitest";
import {
  registerWorkloadDiscovery,
  workloadDiscovery,
} from "../apps/api/src/credentials/workload-discovery.js";
import { WorkloadFederation } from "../apps/api/src/credentials/workload-federation.js";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const key = {
  ...publicKey.export({ format: "jwk" }),
  alg: "RS256",
  use: "sig",
  kid: "k1",
};
const origin = "https://dev.example.org";

it("publishes only operator-configured keys and ignores forwarded hosts", async () => {
  const app = Fastify();
  try {
    registerWorkloadDiscovery(
      app,
      workloadDiscovery(origin, JSON.stringify({ keys: [key] })),
    );
    const path = "/auth/workloads";
    const discovery = await app.inject({
      url: path + "/.well-known/openid-configuration",
      headers: { host: "wrong.example.org" },
    });
    expect(discovery.json()).toMatchObject({
      issuer: origin + path,
      jwks_uri: origin + path + "/jwks",
    });
    expect((await app.inject({ url: path + "/jwks" })).json()).toEqual({
      keys: [key],
    });
  } finally {
    await app.close();
  }
});

it("rejects private material and ambiguous signing keys at startup", () => {
  for (const keys of [
    [{ ...key, ...privateKey.export({ format: "jwk" }) }],
    [key, key],
    [],
  ]) {
    expect(() => workloadDiscovery(origin, JSON.stringify({ keys }))).toThrow(
      "Invalid public workload signing keys",
    );
  }
  expect(() =>
    workloadDiscovery(
      "http://dev.example.org",
      JSON.stringify({ keys: [key] }),
    ),
  ).toThrow("Invalid workload issuer origin");
});

it("verifies scoped trust with STACKIT's workload client assertion flow", async () => {
  const tenant = randomUUID();
  const profile = {
    id: randomUUID(),
    serviceAccount: "customer@sa.stackit.cloud",
  };
  const discovery = workloadDiscovery(origin, JSON.stringify({ keys: [key] }));
  const signingPem = privateKey
    .export({ format: "pem", type: "pkcs8" })
    .toString();
  const request = vi.fn<typeof fetch>(async (url, init) => {
    expect(url).toBe("https://accounts.stackit.cloud/oauth/v2/token");
    expect(init?.redirect).toBe("error");
    const params = init?.body as URLSearchParams;
    expect(params.get("client_assertion_type")).toBe(
      "urn:schwarz:params:oauth:client-assertion-type:workload-jwt",
    );
    expect(params.get("client_id")).toBe(profile.serviceAccount);
    expect(params.get("grant_type")).toBe("client_credentials");
    const verified = await jwtVerify(
      params.get("client_assertion")!,
      publicKey,
      {
        algorithms: ["RS256"],
        issuer: origin + "/auth/workloads",
        audience: "sts.accounts.stackit.cloud",
        subject: `lzc:workspace:${tenant}:profile:${profile.id}`,
      },
    );
    expect(verified.protectedHeader.kid).toBe(key.kid);
    expect(verified.payload.exp! - verified.payload.iat!).toBe(120);
    return Response.json({
      access_token: "test-only",
      expires_in: 300,
      token_type: "Bearer",
    });
  });
  const federation = new WorkloadFederation(discovery, signingPem, request);
  expect(await federation.verifyTrust(tenant, profile)).toBe(true);
  request.mockResolvedValueOnce(new Response(null, { status: 403 }));
  expect(await federation.verifyTrust(tenant, profile)).toBe(false);
  request.mockResolvedValueOnce(Response.json({}));
  await expect(federation.verifyTrust(tenant, profile)).rejects.toThrow(
    "Invalid workload token response",
  );
});

it("refuses an unpublished signing key", () => {
  const another = generateKeyPairSync("rsa", { modulusLength: 2048 });
  expect(
    () =>
      new WorkloadFederation(
        workloadDiscovery(origin, JSON.stringify({ keys: [key] })),
        another.privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
      ),
  ).toThrow("must match");
});

it("checks effective organization access with the federated identity", async () => {
  const org = randomUUID();
  const workspace = randomUUID();
  const profile = { id: randomUUID(), serviceAccount: "test@sa.stackit.cloud" };
  const request = vi.fn<typeof fetch>();
  const federation = new WorkloadFederation(
    workloadDiscovery(origin, JSON.stringify({ keys: [key] })),
    privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    request,
  );
  const token = () =>
    Response.json({
      access_token: "test-only",
      token_type: "Bearer",
      expires_in: 300,
    });
  request.mockResolvedValueOnce(token()).mockResolvedValueOnce(
    Response.json({
      organizationId: org,
      name: "Test organization",
      lifecycleState: "ACTIVE",
    }),
  );
  const result = await federation.checkOrganization(workspace, profile, org);
  expect(result).toMatchObject({ status: "passed", organizationId: org });
  expect(JSON.stringify(result)).not.toContain("test-only");
  expect(request.mock.calls[1]).toEqual([
    "https://resource-manager.api.stackit.cloud/v2/organizations/" + org,
    expect.objectContaining({
      redirect: "error",
      headers: { Authorization: "Bearer test-only" },
    }),
  ]);
  request
    .mockResolvedValueOnce(token())
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  expect(
    (await federation.checkOrganization(workspace, profile, org)).code,
  ).toBe("organization_access_denied");
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  expect(
    (await federation.checkOrganization(workspace, profile, org)).code,
  ).toBe("authentication_failed");
  expect(request).toHaveBeenCalledTimes(5);
});

it("requires a matching project account and a complete key inventory to confirm key removal", async () => {
  const project = randomUUID(),
    profile = { id: randomUUID(), serviceAccount: "dev@sa.stackit.cloud" },
    tenant = randomUUID();
  const request = vi.fn<typeof fetch>();
  const service = new WorkloadFederation(
    workloadDiscovery(origin, JSON.stringify({ keys: [key] })),
    privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    request,
  );
  const verify = () =>
    service.verifyKeyRemoval(tenant, profile, project, "old");
  const token = () =>
    request.mockResolvedValueOnce(
      Response.json({
        access_token: "test-only",
        token_type: "bearer",
        expires_in: 300,
      }),
    );
  const account = () =>
    request.mockResolvedValueOnce(
      Response.json({
        items: [{ projectId: project, email: profile.serviceAccount }],
      }),
    );
  token();
  account();
  request.mockResolvedValueOnce(Response.json({ items: [{ id: "old" }] }));
  expect(await verify()).toBe(false);
  token();
  account();
  request.mockResolvedValueOnce(new Response(null, { status: 403 }));
  await expect(verify()).rejects.toMatchObject({
    status: 403,
    code: "credential_revocation_access_denied",
  });
  token();
  request.mockResolvedValueOnce(Response.json({ items: [] }));
  await expect(verify()).rejects.toMatchObject({
    code: "credential_revocation_account_not_found",
  });
  token();
  account();
  request.mockResolvedValueOnce(
    Response.json({ items: [], next: "another-page" }),
  );
  await expect(verify()).rejects.toMatchObject({
    code: "credential_revocation_inventory_incomplete",
  });
  token();
  account();
  request.mockResolvedValueOnce(
    Response.json({ items: [{ id: "another-key" }] }),
  );
  expect(await verify()).toBe(true);
  token();
  account();
  request.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(verify()).rejects.toMatchObject({
    status: 503,
    code: "credential_revocation_unavailable",
  });
  token();
  account();
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await expect(verify()).rejects.toMatchObject({
    code: "federation_unverified",
  });
  token();
  account();
  request.mockRejectedValueOnce(new Error("private upstream URL or token"));
  await expect(verify()).rejects.toMatchObject({
    message: "credential_revocation_unavailable",
  });
  expect(request.mock.lastCall?.[0]).toBe(
    `https://service-account.api.stackit.cloud/v2/projects/${project}/service-accounts/dev%40sa.stackit.cloud/keys`,
  );
});

it("checks the applied management bucket and the destination instance in the same project before transfer", async () => {
  const project = randomUUID(),
    instance = randomUUID(),
    tenant = randomUUID();
  const bucket = `lzc-${project}-tfstate`;
  const profile = { id: randomUUID(), serviceAccount: "dev@sa.stackit.cloud" };
  const request = vi.fn<typeof fetch>();
  const service = new WorkloadFederation(
    workloadDiscovery(origin, JSON.stringify({ keys: [key] })),
    privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    request,
  );
  expect(
    await service.verifyFirewallDestination(tenant, profile, [], instance),
  ).toBe(false);
  expect(request).not.toHaveBeenCalled();
  const token = () =>
    request.mockResolvedValueOnce(
      Response.json({
        access_token: "test-only",
        token_type: "bearer",
        expires_in: 300,
      }),
    );
  const verify = () =>
    service.verifyFirewallDestination(tenant, profile, [bucket], instance);
  token();
  request.mockResolvedValueOnce(
    Response.json({
      project: randomUUID(),
      buckets: [{ name: bucket, region: "eu01" }],
    }),
  );
  expect(await verify()).toBe(false);
  for (const id of [randomUUID(), instance]) {
    token();
    request.mockResolvedValueOnce(
      Response.json({ project, buckets: [{ name: bucket, region: "eu01" }] }),
    );
    request.mockResolvedValueOnce(Response.json({ instances: [{ id }] }));
    expect(await verify()).toBe(id === instance);
    expect(request.mock.lastCall?.[0]).toBe(
      `https://secrets-manager.api.stackit.cloud/v1/projects/${project}/instances`,
    );
  }
});
