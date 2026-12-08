import { z } from "zod";
import { firewallAdministrationSchema } from "./firewall-administration.js";

const base64 = (bytes: number) =>
  z
    .string()
    .max(Math.ceil(bytes / 3) * 4)
    .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
const endpoint = z
  .string()
  .max(512)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        url.pathname === "/" &&
        (!url.port || url.port === "443")
      );
    } catch {
      return false;
    }
  });
export const firewallRunAccessSchema = z.strictObject({
  administration: firewallAdministrationSchema,
  carpPasswords: z
    .record(
      z.string().regex(/^[a-z][a-z0-9-]{0,47}(?:\/[a-z][a-z0-9-]{0,47})?$/),
      z.string().min(1).max(64),
    )
    .refine((value) => Object.keys(value).length <= 16),
  certificates: z
    .array(z.strictObject({ endpoint, pem: z.string().min(64).max(16384) }))
    .max(32),
});
export const firewallCertificateAccessSchema = z.strictObject({
  certificates: firewallRunAccessSchema.shape.certificates.min(1),
});
export type FirewallCertificateAccess = z.infer<
  typeof firewallCertificateAccessSchema
>;
export type FirewallRunAccess = z.infer<typeof firewallRunAccessSchema>;
export const firewallRunChallengeSchema = z.strictObject({
  runId: z.uuid(),
  id: z.uuid(),
  publicKey: base64(1024),
  purpose: z.enum(["credentials", "certificates"]),
  expiresAt: z.iso.datetime(),
});
export type FirewallRunChallenge = z.infer<typeof firewallRunChallengeSchema>;
export const sealedFirewallRunAccessSchema = z.strictObject({
  runId: z.uuid(),
  challengeId: z.uuid(),
  purpose: z.enum(["credentials", "certificates"]),
  encryptedKey: base64(384),
  nonce: base64(12),
  ciphertext: base64(600 * 1024),
});
export type SealedFirewallRunAccess = z.infer<
  typeof sealedFirewallRunAccessSchema
>;
function encode(bytes: ArrayBuffer) {
  const value = new Uint8Array(bytes);
  let encoded = "";
  for (let offset = 0; offset < value.length; offset += 32768)
    encoded += String.fromCharCode(...value.subarray(offset, offset + 32768));
  return btoa(encoded);
}
function decode(value: string) {
  const bytes = Uint8Array.from(atob(value), (character) =>
    character.charCodeAt(0),
  );
  if (encode(bytes.buffer) !== value) throw Error("firewall_access_invalid");
  return bytes;
}
function aad(runId: string, challengeId: string, purpose: string) {
  return new TextEncoder().encode(
    JSON.stringify(["lzc/firewall-run/v1", runId, challengeId, purpose]),
  );
}

// Runs in the browser. The API receives neither the AES key nor plaintext.
async function sealRunAccess(
  rawChallenge: FirewallRunChallenge,
  rawAccess: unknown,
): Promise<SealedFirewallRunAccess> {
  const challenge = firewallRunChallengeSchema.parse(rawChallenge);
  if (Date.parse(challenge.expiresAt) <= Date.now())
    throw Error("firewall_access_expired");
  const access = (
    challenge.purpose === "credentials"
      ? firewallRunAccessSchema
      : firewallCertificateAccessSchema
  ).parse(rawAccess);
  const recipient = await crypto.subtle.importKey(
    "spki",
    decode(challenge.publicKey),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
  if ((recipient.algorithm as RsaHashedKeyAlgorithm).modulusLength !== 3072)
    throw Error("firewall_access_invalid");
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt"],
  );
  const rawKey = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  const plaintext = new TextEncoder().encode(JSON.stringify(access));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  try {
    const [encryptedKey, ciphertext] = await Promise.all([
      crypto.subtle.encrypt({ name: "RSA-OAEP" }, recipient, rawKey),
      crypto.subtle.encrypt(
        {
          name: "AES-GCM",
          iv: nonce,
          additionalData: aad(challenge.runId, challenge.id, challenge.purpose),
          tagLength: 128,
        },
        key,
        plaintext,
      ),
    ]);
    return sealedFirewallRunAccessSchema.parse({
      runId: challenge.runId,
      challengeId: challenge.id,
      purpose: challenge.purpose,
      encryptedKey: encode(encryptedKey),
      nonce: encode(nonce.buffer),
      ciphertext: encode(ciphertext),
    });
  } finally {
    rawKey.fill(0);
    plaintext.fill(0);
  }
}

export async function sealFirewallRunAccess(
  challenge: FirewallRunChallenge,
  access: FirewallRunAccess,
) {
  if (challenge.purpose !== "credentials")
    throw Error("firewall_access_mismatch");
  return sealRunAccess(challenge, access);
}
export async function sealFirewallCertificates(
  challenge: FirewallRunChallenge,
  access: FirewallCertificateAccess,
) {
  if (challenge.purpose !== "certificates")
    throw Error("firewall_access_mismatch");
  return sealRunAccess(challenge, access);
}

// One instance per one-shot worker. Its private key is never exported or saved.
export class FirewallRunAccessReceiver {
  private key: CryptoKey | undefined;
  private constructor(
    privateKey: CryptoKey,
    readonly challenge: FirewallRunChallenge,
  ) {
    this.key = privateKey;
  }
  static async create(
    runId: string,
    expiresAt: string,
    purpose: "credentials" | "certificates" = "credentials",
  ) {
    z.uuid().parse(runId);
    const pair = await crypto.subtle.generateKey(
      {
        name: "RSA-OAEP",
        modulusLength: 3072,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      false,
      ["encrypt", "decrypt"],
    );
    const challenge = firewallRunChallengeSchema.parse({
      runId,
      id: crypto.randomUUID(),
      expiresAt,
      purpose,
      publicKey: encode(await crypto.subtle.exportKey("spki", pair.publicKey)),
    });
    return new FirewallRunAccessReceiver(pair.privateKey, challenge);
  }
  cancel() {
    this.key = undefined;
  }
  private async decrypt(raw: SealedFirewallRunAccess): Promise<unknown> {
    const envelope = sealedFirewallRunAccessSchema.parse(raw);
    const key = this.key;
    if (!key || Date.parse(this.challenge.expiresAt) <= Date.now())
      throw Error("firewall_access_expired");
    if (
      envelope.runId !== this.challenge.runId ||
      envelope.challengeId !== this.challenge.id ||
      envelope.purpose !== this.challenge.purpose
    )
      throw Error("firewall_access_mismatch");
    if (
      decode(envelope.encryptedKey).length !== 384 ||
      decode(envelope.nonce).length !== 12
    )
      throw Error("firewall_access_invalid");
    const unwrapped = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "RSA-OAEP" },
        key,
        decode(envelope.encryptedKey),
      ),
    );
    let plaintext: Uint8Array<ArrayBuffer> | undefined;
    try {
      const aes = await crypto.subtle.importKey(
        "raw",
        unwrapped,
        "AES-GCM",
        false,
        ["decrypt"],
      );
      plaintext = new Uint8Array(
        await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: decode(envelope.nonce),
            additionalData: aad(
              envelope.runId,
              envelope.challengeId,
              envelope.purpose,
            ),
            tagLength: 128,
          },
          aes,
          decode(envelope.ciphertext),
        ),
      );
      this.cancel();
      return JSON.parse(new TextDecoder().decode(plaintext));
    } finally {
      unwrapped.fill(0);
      plaintext?.fill(0);
    }
  }
  async open(raw: SealedFirewallRunAccess): Promise<FirewallRunAccess> {
    if (this.challenge.purpose !== "credentials")
      throw Error("firewall_access_mismatch");
    return firewallRunAccessSchema.parse(await this.decrypt(raw));
  }
  async openCertificates(
    raw: SealedFirewallRunAccess,
  ): Promise<FirewallCertificateAccess> {
    if (this.challenge.purpose !== "certificates")
      throw Error("firewall_access_mismatch");
    return firewallCertificateAccessSchema.parse(await this.decrypt(raw));
  }
}
