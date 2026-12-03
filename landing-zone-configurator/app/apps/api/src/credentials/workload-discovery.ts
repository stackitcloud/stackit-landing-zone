import { createPublicKey } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

const issuerPath = "/auth/workloads";
const publicRsaKey = z.strictObject({
  kty: z.literal("RSA"),
  alg: z.literal("RS256"),
  use: z.literal("sig"),
  kid: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  n: z.string().regex(/^[A-Za-z0-9_-]{342,1366}$/),
  e: z.literal("AQAB"),
});

export function workloadDiscovery(origin: string, publicJwks: string) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.origin !== origin)
    throw new Error("Invalid workload issuer origin");

  let keys: z.infer<typeof publicRsaKey>[];
  try {
    keys = z
      .strictObject({ keys: z.array(publicRsaKey).min(1).max(8) })
      .parse(JSON.parse(publicJwks)).keys;
    if (new Set(keys.map((key) => key.kid)).size !== keys.length)
      throw new Error();
    for (const key of keys) {
      const pub = createPublicKey({ key, format: "jwk" });
      if ((pub.asymmetricKeyDetails?.modulusLength ?? 0) < 2048)
        throw new Error();
    }
  } catch {
    // Configuration errors must never include the supplied key material.
    throw new Error("Invalid public workload signing keys");
  }
  return { issuer: origin + issuerPath, keys };
}

export function registerWorkloadDiscovery(
  app: FastifyInstance,
  config: ReturnType<typeof workloadDiscovery>,
) {
  app.get(issuerPath + "/.well-known/openid-configuration", async () => ({
    issuer: config.issuer,
    jwks_uri: config.issuer + "/jwks",
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["RS256"],
    claims_supported: ["iss", "sub", "aud", "iat", "exp", "jti"],
  }));
  app.get(issuerPath + "/jwks", async () => ({ keys: config.keys }));
}
