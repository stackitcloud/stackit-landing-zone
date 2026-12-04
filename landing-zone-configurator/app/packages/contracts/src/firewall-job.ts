import {
  CompactEncrypt,
  compactDecrypt,
  exportJWK,
  generateKeyPair,
  importJWK,
} from "jose";
import { z } from "zod";
import {
  type FirewallAdministration,
  firewallAdministrationSchema,
} from "./index.js";

const algorithm = "ECDH-ES";
const encryption = "A256GCM";
const purpose = "lzc-firewall-job+jwe";

export const firewallJobBindingSchema = z.strictObject({
  workspace: z.uuid(),
  profile: z.uuid(),
  run: z.uuid(),
  operation: z.enum(["plan", "apply"]),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
});
type Binding = z.infer<typeof firewallJobBindingSchema>;
const coordinate = z.base64url().length(43);
export const firewallJobChallengeSchema = z.strictObject({
  binding: firewallJobBindingSchema,
  expiresAt: z.number().int().positive(),
  key: z.strictObject({
    kty: z.literal("EC"),
    crv: z.literal("P-256"),
    x: coordinate,
    y: coordinate,
  }),
});
type Challenge = z.infer<typeof firewallJobChallengeSchema>;

function validate(challenge: Challenge, expected: Binding, now: number) {
  const { binding, expiresAt } = firewallJobChallengeSchema.parse(challenge);
  if (
    expiresAt <= now ||
    expiresAt > now + 300_000 ||
    JSON.stringify(binding) !==
      JSON.stringify(firewallJobBindingSchema.parse(expected))
  )
    throw new Error("firewall_challenge_invalid");
}

export async function createFirewallJobChallenge(
  binding: Binding,
  deadline: number,
) {
  const { publicKey, privateKey } = await generateKeyPair(algorithm, {
    crv: "P-256",
    extractable: false,
  });
  const challenge = firewallJobChallengeSchema.parse({
    key: await exportJWK(publicKey),
    binding,
    expiresAt: Math.min(deadline, Date.now() + 300_000),
  });
  validate(challenge, binding, Date.now());
  let consumed = false;
  return {
    challenge,
    async open(ciphertext: string) {
      if (consumed) throw new Error("firewall_challenge_consumed");
      consumed = true;
      validate(challenge, binding, Date.now());
      if (ciphertext.length > 16384)
        throw new Error("firewall_challenge_invalid");
      const { plaintext, protectedHeader } = await compactDecrypt(
        ciphertext,
        privateKey,
        {
          keyManagementAlgorithms: [algorithm],
          contentEncryptionAlgorithms: [encryption],
        },
      );
      try {
        if (
          protectedHeader.typ !== purpose ||
          protectedHeader.kid !== binding.run
        )
          throw new Error("firewall_challenge_invalid");
        const content = z
          .strictObject({
            challenge: firewallJobChallengeSchema,
            credentials: firewallAdministrationSchema,
          })
          .parse(JSON.parse(new TextDecoder().decode(plaintext)));
        if (JSON.stringify(content.challenge) !== JSON.stringify(challenge))
          throw new Error("firewall_challenge_invalid");
        return content.credentials;
      } finally {
        plaintext.fill(0);
      }
    },
  };
}

export async function sealFirewallJobCredentials(
  challenge: Challenge,
  expected: Binding,
  credentials: FirewallAdministration,
) {
  validate(challenge, expected, Date.now());
  const key = await importJWK(challenge.key, algorithm);
  const bytes = new TextEncoder().encode(
    JSON.stringify({
      challenge,
      credentials: firewallAdministrationSchema.parse(credentials),
    }),
  );
  try {
    return await new CompactEncrypt(bytes)
      .setProtectedHeader({
        alg: algorithm,
        enc: encryption,
        typ: purpose,
        kid: expected.run,
      })
      .encrypt(key);
  } finally {
    bytes.fill(0);
  }
}
