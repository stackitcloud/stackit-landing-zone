import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import {
  type S3BackendDescriptor,
  s3BackendDescriptorSchema,
} from "@lzc/contracts";
import {
  type StackitRetirementCloud,
  withFederatedStateBucket,
} from "@lzc/contracts/recovery";
import type pg from "pg";
import { z } from "zod";
import {
  CredentialError,
  type PostgresCredentialProfiles,
} from "../credentials/profiles.js";
import { contentHash, readBackendObject } from "../deployments/backends.js";
import type { ArtifactCrypto } from "../plans/crypto.js";
import { withRetirementActor } from "./authority.js";

const failure = () => Error("retirement_customer_state_unverified");
const shareSchema = z.strictObject({
  id: z.uuid(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export type CustomerShare = z.infer<typeof shareSchema>;

/** All names come from a verified applied backend and the authorized retirement scope. */
export function applicationCustodyLocation(
  raw: S3BackendDescriptor,
  tenantId: string,
  instanceId: string,
  retirementId: string,
) {
  const descriptor = s3BackendDescriptorSchema.parse(raw);
  for (const id of [tenantId, instanceId, retirementId]) z.uuid().parse(id);
  const prefix = `applications/${tenantId}/${instanceId}`;
  if (descriptor.key !== prefix + "/terraform.tfstate") throw failure();
  const projectId = descriptor.bucket.match(/-([0-9a-f-]{36})-tfstate$/)?.[1];
  if (!projectId || !z.uuid().safeParse(projectId).success) throw failure();
  return {
    descriptor,
    tenantId,
    instanceId,
    retirementId,
    projectId,
    sharePrefix: prefix + "/.lzc/retirements/" + retirementId + "/",
  };
}
type Location = ReturnType<typeof applicationCustodyLocation>;
type Client = Pick<S3Client, "send">;
const digest = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");

/** Each attempted handoff writes to a new name. The DB commits the reference for the winning attempt.
 * An interrupted put cannot overwrite the key used by a previous plan or a concurrently prepared scope. */
export async function createCustomerShare(
  client: Client,
  location: Location,
): Promise<CustomerShare> {
  const id = randomUUID();
  const share = randomBytes(32);
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: location.descriptor.bucket,
        Key: location.sharePrefix + id,
        Body: share,
        ServerSideEncryption: "AES256",
        ContentLength: 32,
        ContentMD5: createHash("md5").update(share).digest("base64"),
        ContentType: "application/octet-stream",
      }),
      { abortSignal: AbortSignal.timeout(15000) },
    );
    return { id, sha256: digest(share) };
  } finally {
    share.fill(0);
  }
}

export async function openCustomerStateCipher(
  client: Client,
  location: Location,
  raw: CustomerShare,
  operator: ArtifactCrypto,
) {
  const ref = shareSchema.parse(raw);
  const response = await client.send(
    new GetObjectCommand({
      Bucket: location.descriptor.bucket,
      Key: location.sharePrefix + ref.id,
    }),
    { abortSignal: AbortSignal.timeout(15000) },
  );
  if (!response.Body) throw failure();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    if (response.ContentLength !== 32) throw failure();
    for await (const part of response.Body as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > 32) throw failure();
      chunks.push(Buffer.from(part));
    }
    const share = Buffer.concat(chunks);
    try {
      if (share.length !== 32 || digest(share) !== ref.sha256) throw failure();
      return operator.forCustomerState(
        share,
        location.tenantId,
        location.instanceId,
        location.retirementId,
      );
    } finally {
      share.fill(0);
    }
  } finally {
    for (const chunk of chunks) chunk.fill(0);
    if (
      "destroy" in response.Body &&
      typeof response.Body.destroy === "function"
    )
      response.Body.destroy();
  }
}

type CustodyActor = Parameters<typeof withRetirementActor>[1] & { id?: string };
const bindingSchema = z.strictObject({
  organizationId: z.uuid(),
  instanceId: z.uuid(),
  projectId: z.uuid(),
  profileId: z.uuid(),
  appliedJobId: z.uuid(),
  backendId: z.uuid(),
  descriptor: s3BackendDescriptorSchema,
  share: shareSchema.nullable(),
});

export type CustomerStateAccess = {
  crypto: ArtifactCrypto;
  read: (
    backendId: string,
    descriptor: unknown,
  ) => Promise<{ bytes: Buffer; identity: string }>;
};

export class ApplicationRetirementCustody {
  constructor(
    private readonly pool: pg.Pool,
    private readonly operator: ArtifactCrypto,
    private readonly profiles: Pick<
      PostgresCredentialProfiles,
      "retirementIdentity"
    >,
    private readonly cloud: Pick<StackitRetirementCloud, "stateProject">,
    private readonly protectedProjects: readonly string[],
    private readonly access = withFederatedStateBucket,
  ) {}

  async open(
    actor: CustodyActor,
    id: string,
    jobId?: string,
    create = false,
  ): Promise<
    CustomerStateAccess | { platformProfileId: string; crypto: ArtifactCrypto }
  > {
    const binding = await withRetirementActor(this.pool, actor, async (c) =>
      z
        .union([bindingSchema, z.strictObject({ platformProfileId: z.uuid() })])
        .parse(
          (
            await c.query(
              "SELECT lzc_auth.application_retirement_custody($1,$2,$3) AS binding",
              [actor.id ?? null, jobId ?? null, id],
            )
          ).rows[0].binding,
        ),
    );
    if ("platformProfileId" in binding)
      return { ...binding, crypto: this.operator };
    const location = applicationCustodyLocation(
      binding.descriptor,
      actor.tenantId,
      binding.instanceId,
      id,
    );
    if (
      location.projectId === binding.projectId ||
      this.protectedProjects.includes(location.projectId)
    )
      throw failure();
    const identity = await this.profiles.retirementIdentity(
      actor,
      binding.profileId,
    );
    await this.cloud.stateProject(
      binding.organizationId,
      location.projectId,
      identity,
    );
    const bucket = {
      projectId: location.projectId,
      region: location.descriptor.region,
      name: location.descriptor.bucket,
      address: location.descriptor.key,
    };
    const use = <T>(fn: (client: Client) => Promise<T>) =>
      this.access(bucket, id, identity.exchange, fn);
    const crypto = await use(async (client) => {
      if (!binding.share) {
        if (!create || jobId || !actor.applicationExpiryLease) throw failure();
        const ref = await createCustomerShare(client, location);
        // Verify retrieval before committing the reference.
        const cipher = await openCustomerStateCipher(
          client,
          location,
          ref,
          this.operator,
        );
        await withRetirementActor(this.pool, actor, (c) =>
          c.query(
            "SELECT lzc_auth.bind_application_retirement_custody($1,$2,$3,$4,$5)",
            [actor.id, id, binding, ref.id, ref.sha256],
          ),
        );
        return cipher;
      }
      return openCustomerStateCipher(
        client,
        location,
        binding.share,
        this.operator,
      );
    });
    return {
      crypto,
      read: async (backendId, descriptor) => {
        if (
          backendId !== binding.backendId ||
          contentHash(s3BackendDescriptorSchema.parse(descriptor)) !==
            contentHash(binding.descriptor)
        )
          throw failure();
        return use(async (client) => {
          const read = (key: string) =>
            readBackendObject(client, bucket.name, key);
          const lock = bucket.address + ".tflock";
          if (await read(lock)) throw new CredentialError(423, "state_locked");
          const remote = await read(bucket.address);
          if (!remote) throw new CredentialError(409, "backend_state_missing");
          if (await read(lock)) throw new CredentialError(423, "state_locked");
          return remote;
        });
      },
    };
  }
}
