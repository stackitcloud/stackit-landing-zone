import { createPrivateKey, createPublicKey, randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { z } from "zod";
import { StackitAccessCheck } from "./check.js";
import type { workloadDiscovery } from "./workload-discovery.js";

const audience = "sts.accounts.stackit.cloud";
const exchangeUrl = "https://accounts.stackit.cloud/oauth/v2/token";

export class WorkloadFederation {
  private readonly signer;
  private readonly kid: string;

  constructor(
    private readonly discovery: ReturnType<typeof workloadDiscovery>,
    signingPem: string,
    private readonly request: typeof fetch = fetch,
  ) {
    try {
      this.signer = createPrivateKey(signingPem);
      const publicKey = createPublicKey(this.signer).export({ format: "jwk" });
      const matches = discovery.keys.filter(
        (key) => key.n === publicKey.n && key.e === publicKey.e,
      );
      if (this.signer.asymmetricKeyType !== "rsa" || matches.length !== 1)
        throw new Error();
      this.kid = matches[0]!.kid;
    } catch {
      throw new Error("Workload signer must match a published RSA key");
    }
  }

  registration(workspaceId: string, profileId: string) {
    return {
      issuer: this.discovery.issuer,
      audience,
      subject: `lzc:workspace:${z.uuid().parse(workspaceId)}:profile:${z.uuid().parse(profileId)}`,
    };
  }

  async issueAssertion(workspaceId: string, profileId: string) {
    const { issuer, subject } = this.registration(workspaceId, profileId);
    // The target account and profile come from the session-scoped profile store.
    return new SignJWT({})
      .setProtectedHeader({ alg: "RS256", kid: this.kid, typ: "JWT" })
      .setIssuer(issuer)
      .setSubject(subject)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime("2m")
      .setJti(randomUUID())
      .sign(this.signer);
  }

  async verifyTrust(
    workspaceId: string,
    profile: { id: string; serviceAccount: string },
  ) {
    return (await this.exchange(workspaceId, profile)) !== null;
  }

  checkOrganization(
    workspaceId: string,
    profile: { id: string; serviceAccount: string },
    organizationId: string,
  ) {
    return new StackitAccessCheck(this.request).checkOrganization(
      organizationId,
      () => this.exchange(workspaceId, profile),
    );
  }

  async exchange(
    workspaceId: string,
    profile: { id: string; serviceAccount: string },
  ) {
    const assertion = await this.issueAssertion(workspaceId, profile.id);
    const response = await this.request(exchangeUrl, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_assertion_type:
          "urn:schwarz:params:oauth:client-assertion-type:workload-jwt",
        client_id: profile.serviceAccount,
        client_assertion: assertion,
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if ([400, 401, 403].includes(response.status)) return null;
      throw new Error("Workload token service unavailable");
    }
    const token = z
      .object({
        access_token: z.string().min(1).max(32768),
        token_type: z.string().regex(/^bearer$/i),
        expires_in: z.number().int().positive(),
      })
      .safeParse(await response.json());
    if (!token.success) throw new Error("Invalid workload token response");
    return token.data.access_token;
  }
}
