import { createPrivateKey, createPublicKey, randomUUID } from "node:crypto";
import { exchangeWorkloadAssertion } from "@lzc/contracts/recovery";
import { SignJWT } from "jose";
import { z } from "zod";
import { StackitAccessCheck } from "./check.js";
import type { workloadDiscovery } from "./workload-discovery.js";

const audience = "sts.accounts.stackit.cloud";

export class KeyInventoryError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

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

  async verifyFirewallInstance(
    workspaceId: string,
    profile: { id: string; serviceAccount: string },
    project: string,
    instance: string,
  ) {
    const token = await this.exchange(workspaceId, profile);
    if (!token) return false;
    const response = await this.request(
      `https://secrets-manager.api.stackit.cloud/v1/projects/${z.uuid().parse(project)}/instances`,
      {
        headers: { Authorization: `Bearer ${token}` },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      return false;
    }
    const inventory = z
      .object({ instances: z.array(z.object({ id: z.uuid() })) })
      .safeParse(await response.json());
    return (
      inventory.success &&
      inventory.data.instances.some((v) => v.id === instance)
    );
  }

  async verifyFirewallDestination(
    workspaceId: string,
    profile: { id: string; serviceAccount: string },
    buckets: string[],
    instance: string,
  ) {
    const candidates = buckets.flatMap((bucket) => {
      const match = /-([0-9a-f-]{36})-tfstate$/.exec(bucket);
      const project = z.uuid().safeParse(match?.[1]);
      return project.success ? [{ project: project.data, bucket }] : [];
    });
    if (!candidates.length) return false;
    const token = await this.exchange(workspaceId, profile);
    if (!token) return false;
    const inventory = async (url: string) => {
      const response = await this.request(url, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return null;
      }
      return response.json();
    };
    for (const { project, bucket } of candidates) {
      const storage = z
        .object({
          project: z.literal(project),
          buckets: z.array(z.object({ name: z.string(), region: z.string() })),
        })
        .safeParse(
          await inventory(
            `https://object-storage.api.stackit.cloud/v2/project/${project}/regions/eu01/buckets`,
          ),
        );
      if (
        !storage.success ||
        !storage.data.buckets.some(
          (b) => b.name === bucket && b.region === "eu01",
        )
      )
        continue;
      const vaults = z
        .object({ instances: z.array(z.object({ id: z.uuid() })) })
        .safeParse(
          await inventory(
            `https://secrets-manager.api.stackit.cloud/v1/projects/${project}/instances`,
          ),
        );
      if (
        vaults.success &&
        vaults.data.instances.some((v) => v.id === instance)
      )
        return true;
    }
    return false;
  }

  async verifyKeyRemoval(
    workspaceId: string,
    profile: { id: string; serviceAccount: string },
    projectId: string,
    oldKey: string,
  ) {
    const token = await this.exchange(workspaceId, profile);
    if (!token) throw new KeyInventoryError(409, "federation_unverified");
    const url =
      "https://service-account.api.stackit.cloud/v2/projects/" +
      z.uuid().parse(projectId) +
      "/service-accounts";
    const read = async (path: string) => {
      let result: Response;
      try {
        result = await this.request(path, {
          headers: { Authorization: `Bearer ${token}` },
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        });
      } catch {
        throw new KeyInventoryError(503, "credential_revocation_unavailable");
      }
      if (result.status !== 200) {
        await result.body?.cancel();
        if (result.status === 403)
          throw new KeyInventoryError(
            403,
            "credential_revocation_access_denied",
          );
        if (result.status === 401)
          throw new KeyInventoryError(409, "federation_unverified");
        if (result.status === 404)
          throw new KeyInventoryError(
            409,
            "credential_revocation_account_not_found",
          );
        throw new KeyInventoryError(503, "credential_revocation_unavailable");
      }
      try {
        return await result.json();
      } catch {
        throw new KeyInventoryError(
          503,
          "credential_revocation_inventory_incomplete",
        );
      }
    };
    const accounts = z
      .strictObject({
        items: z.array(z.object({ email: z.string(), projectId: z.uuid() })),
      })
      .safeParse(await read(url));
    if (!accounts.success)
      throw new KeyInventoryError(
        503,
        "credential_revocation_inventory_incomplete",
      );
    if (
      !accounts.data.items.some(
        (account) =>
          account.projectId === projectId &&
          account.email === profile.serviceAccount,
      )
    )
      throw new KeyInventoryError(
        409,
        "credential_revocation_account_not_found",
      );
    const keys = z
      .strictObject({ items: z.array(z.object({ id: z.string().min(1) })) })
      .safeParse(
        await read(
          url + "/" + encodeURIComponent(profile.serviceAccount) + "/keys",
        ),
      );
    if (!keys.success)
      throw new KeyInventoryError(
        503,
        "credential_revocation_inventory_incomplete",
      );
    return !keys.data.items.some((key) => key.id === oldKey);
  }

  async exchange(
    workspaceId: string,
    profile: { id: string; serviceAccount: string },
  ) {
    const assertion = await this.issueAssertion(workspaceId, profile.id);
    return exchangeWorkloadAssertion(
      profile.serviceAccount,
      assertion,
      this.request,
    );
  }
}
