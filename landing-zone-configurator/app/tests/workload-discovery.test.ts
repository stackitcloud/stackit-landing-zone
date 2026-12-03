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
