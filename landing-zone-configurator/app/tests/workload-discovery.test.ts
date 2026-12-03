import { generateKeyPairSync } from "node:crypto";
import Fastify from "fastify";
import { expect, it } from "vitest";
import {
  registerWorkloadDiscovery,
  workloadDiscovery,
} from "../apps/api/src/credentials/workload-discovery.js";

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
