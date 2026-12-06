import { PutObjectCommand } from "@aws-sdk/client-s3";
import {
  s3BackendDescriptorSchema,
  verifyFederatedState,
} from "@lzc/contracts";
import {
  type StackitRetirementCloud,
  withFederatedStateBucket,
} from "@lzc/contracts/recovery";
import { z } from "zod";
import type { WorkloadFederation } from "../credentials/workload-federation.js";
import {
  contentHash,
  readBackendObject,
  stateDocument,
} from "../deployments/backends.js";

export const federatedApplicationContext = z.strictObject({
  tenantId: z.uuid(),
  instanceId: z.uuid(),
  organizationId: z.uuid(),
  profileId: z.uuid(),
  userId: z.uuid(),
  serviceAccount: z.string().email(),
  descriptor: s3BackendDescriptorSchema,
  operation: z.enum(["plan", "apply"]),
});
export type FederatedApplicationContext = z.infer<
  typeof federatedApplicationContext
>;

export class FederatedApplicationState {
  constructor(
    private readonly federation: Pick<WorkloadFederation, "exchange">,
    private readonly cloud: Pick<StackitRetirementCloud, "stateProject">,
    private readonly protectedProjects: readonly string[],
    private readonly access = withFederatedStateBucket,
  ) {}

  async transfer(
    binding: FederatedApplicationContext,
    jobId: string,
    action: "read" | "write",
    raw?: unknown,
  ) {
    const { tenantId, instanceId, descriptor, profileId } = binding;
    const projectId = z
      .uuid()
      .parse(descriptor.bucket.match(/-([0-9a-f-]{36})-tfstate$/)?.[1]);
    if (
      this.protectedProjects.includes(projectId) ||
      descriptor.key !==
        `applications/${tenantId}/${instanceId}/terraform.tfstate`
    )
      throw new Error("Unverified application state");
    const identity = {
      profileId,
      serviceAccount: binding.serviceAccount,
      exchange: () =>
        this.federation.exchange(tenantId, {
          id: profileId,
          serviceAccount: binding.serviceAccount,
        }),
    };
    await this.cloud.stateProject(binding.organizationId, projectId, identity);
    const bucket = {
      projectId,
      region: descriptor.region,
      name: descriptor.bucket,
      address: descriptor.key,
    };
    return this.access(bucket, jobId, identity.exchange, async (client) => {
      if (
        await readBackendObject(client, bucket.name, bucket.address + ".tflock")
      )
        throw new Error("Customer state locked");
      const remote = await readBackendObject(
        client,
        bucket.name,
        bucket.address,
      );
      const before = remote
        ? JSON.parse(remote.bytes.toString("utf8"))
        : undefined;
      if (before) verifyFederatedState(before, instanceId);
      if (action === "read") return before;
      if (binding.operation !== "apply")
        throw new Error("Application state write denied");
      verifyFederatedState(raw, instanceId);
      const bytes = Buffer.from(JSON.stringify(raw));
      const next = stateDocument(bytes);
      if (remote) {
        const previous = stateDocument(remote.bytes);
        if (previous.lineage !== next.lineage || previous.serial > next.serial)
          throw new Error("Stale application state");
        if (previous.serial === next.serial) {
          if (contentHash(raw) !== contentHash(before))
            throw new Error("Conflicting application state");
          return;
        }
      }
      await client.send(
        new PutObjectCommand({
          Bucket: bucket.name,
          Key: bucket.address,
          Body: bytes,
          ContentLength: bytes.length,
          ContentType: "application/json",
          ServerSideEncryption: "AES256",
        }),
        { abortSignal: AbortSignal.timeout(15000) },
      );
    });
  }
}
