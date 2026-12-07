import { createHash } from "node:crypto";
import { verifyFederatedState } from "@lzc/contracts";
import { retirementInventory } from "@lzc/contracts/recovery";
import type pg from "pg";
import { z } from "zod";
import { CredentialError } from "../credentials/profiles.js";
import { type Backends, contentHash } from "../deployments/backends.js";
import type { ArtifactCrypto } from "../plans/crypto.js";
import { canonicalJson, stateLimit } from "../plans/execution.js";
import { applicationAuditTokenBinding } from "./application-audit.js";
import { type RetirementActor, withRetirementActor } from "./authority.js";

import type { CustomerStateAccess } from "./customer-state.js";

const scopeSchema = z.object({
  runnerPackageId: z.uuid().optional(),
  scopeKey: z.string().min(1).max(1024),
  backendId: z.uuid().nullable(),
  instanceId: z.uuid().optional(),
  requestedBy: z.uuid().optional(),
  descriptor: z.unknown().optional(),
  projectId: z.uuid().optional(),
});
const contextSchema = z.object({
  retirementId: z.uuid(),
  generation: z.number().int().positive(),
  organizationId: z.uuid(),
  root: scopeSchema
    .extend({
      stateVersion: z.number().int().nonnegative(),
      stateCiphertext: z.string().nullable(),
      stateIdentity: z.string().nullable(),
      manifest: z.record(z.string(), z.unknown()),
      appliedRunId: z.uuid(),
      retiredApplicationProjectIds: z.array(z.uuid()).optional(),
    })
    .nullable(),
  applications: z
    .array(
      scopeSchema.extend({
        backendId: z.uuid(),
        inputs: z.record(z.string(), z.unknown()),
        appliedRunId: z.uuid(),
        sourceRevision: z.string().regex(/^[a-f0-9]{40}$/),
      }),
    )
    .max(1000),
});
const digest = (value: Buffer) =>
  createHash("sha256").update(value).digest("hex");
/** Captures preparation evidence only. It neither migrates authority nor dispatches Destroy. */
export class RetirementCapture {
  constructor(
    private readonly pool: pg.Pool,
    private readonly crypto: ArtifactCrypto,
    private readonly backends: Backends,
    private readonly verifyAuditBinding?: (
      binding: NonNullable<ReturnType<typeof applicationAuditTokenBinding>>,
    ) => Promise<void>,
    private readonly customer?: CustomerStateAccess,
    private readonly federatedPlatform = false,
  ) {}
  async capture(session: RetirementActor, id: string, generation: number) {
    const snapshot = await withRetirementActor(
      this.pool,
      session,
      async (client) => {
        const row = (
          await client.query(
            "SELECT lzc_auth.retirement_runtime_context($1,$2,$3) AS context,lzc_auth.retirement_capture_digest($1,$2,$3) AS digest",
            [
              session.id,
              z.uuid().parse(id),
              z.number().int().positive().parse(generation),
            ],
          )
        ).rows[0];
        return {
          context: contextSchema.parse(row.context),
          digest: z
            .string()
            .regex(/^[a-f0-9]{64}$/)
            .parse(row.digest),
        };
      },
    );
    const scopes = [
      ...(snapshot.context.root ? [snapshot.context.root] : []),
      ...snapshot.context.applications,
    ];
    const captured: {
      scope: z.infer<typeof scopeSchema>;
      identity: string;
      stateSha256: string;
      state: Buffer;
      inventory: Buffer;
      source: Buffer;
    }[] = [];
    let totalBytes = 0;
    for (const scope of scopes) {
      const backendId = scope.backendId;
      if (
        this.federatedPlatform &&
        (backendId || scope.instanceId || scope !== snapshot.context.root)
      )
        throw new CredentialError(409, "retirement_backend_changed");
      const registered =
        backendId && !this.customer
          ? await withRetirementActor(this.pool, session, (client) =>
              this.backends.runner(client, session, backendId),
            )
          : undefined;
      // Application jobs bind their own object key when they use the platform's
      // registered bucket. Reconstruct the binding from the trusted scope first.
      const applicationKey = scope.instanceId
        ? `applications/${session.tenantId}/${scope.instanceId}/terraform.tfstate`
        : undefined;
      if (
        applicationKey &&
        (scope.scopeKey !== applicationKey ||
          (!registered && !this.customer) ||
          !scope.descriptor)
      )
        throw new CredentialError(409, "retirement_backend_changed");
      const backend =
        registered && applicationKey
          ? {
              ...registered,
              descriptor: {
                ...registered.descriptor,
                key: applicationKey,
                useLockfile: true as const,
              },
            }
          : registered;
      if (
        backend &&
        scope.descriptor !== undefined &&
        contentHash(backend.descriptor) !== contentHash(scope.descriptor)
      )
        throw new CredentialError(409, "retirement_backend_changed");
      const read = async () => {
        if (this.customer) {
          if (
            !backendId ||
            !applicationKey ||
            scope.scopeKey !== applicationKey
          )
            throw new CredentialError(409, "retirement_backend_changed");
          return this.customer.read(backendId, scope.descriptor);
        }

        if (backend) {
          const remote = await this.backends.current(backend, true);
          return { bytes: remote.bytes, identity: remote.identity };
        }
        const root = snapshot.context.root;
        if (!root || scope.scopeKey !== root.scopeKey || !root.stateCiphertext)
          throw new CredentialError(409, "retirement_state_unavailable");
        const bytes = this.crypto.decrypt(
          Buffer.from(root.stateCiphertext, "base64"),
          session.tenantId,
          scope.scopeKey,
          `state:${scope.scopeKey}`,
        );
        return {
          bytes,
          identity: `bootstrap:${root.stateVersion}:${digest(bytes)}`,
        };
      };
      const first = await read();
      if (first.bytes.length > stateLimit)
        throw new CredentialError(409, "retirement_state_too_large");
      const state: unknown = JSON.parse(first.bytes.toString("utf8"));
      if (this.federatedPlatform) verifyFederatedState(state);
      const inventory = retirementInventory(state, { includePrivate: true });
      const projectId = scope.projectId;
      if (projectId) {
        const projects = inventory.resources.filter(
          (resource) => resource.type === "stackit_resourcemanager_project",
        );
        const external = inventory.resources.filter(
          (r) => r.selectors.project_id && r.selectors.project_id !== projectId,
        );
        if (external.length) {
          const binding =
            scope.instanceId &&
            "inputs" in scope &&
            applicationAuditTokenBinding(
              state,
              scope.inputs,
              session.tenantId,
              scope.instanceId,
              projectId,
            );
          if (
            !binding ||
            external.length !== 1 ||
            external[0]?.address !==
              "stackit_telemetryrouter_access_token.audit[0]" ||
            !this.verifyAuditBinding
          )
            throw new CredentialError(
              409,
              "retirement_shared_scope_requires_review",
            );
          await this.verifyAuditBinding(binding);
        }
        if (
          projects.length !== 1 ||
          projects[0]?.id !== scope.projectId ||
          inventory.resources.some(
            (resource) =>
              resource.type === "stackit_resourcemanager_folder" ||
              ([
                "stackit_authorization_project_role_assignment",
                "stackit_telemetrylink",
              ].includes(resource.type) &&
                resource.selectors.resource_id !== projectId),
          )
        )
          throw new CredentialError(
            409,
            "retirement_shared_scope_requires_review",
          );
      }
      const repeated = await read();
      if (
        first.identity !== repeated.identity ||
        digest(first.bytes) !== digest(repeated.bytes)
      )
        throw new CredentialError(409, "retirement_state_changed");
      totalBytes +=
        first.bytes.length +
        Buffer.byteLength(canonicalJson(inventory)) +
        Buffer.byteLength(canonicalJson(scope));
      if (totalBytes > 64 * 1024 * 1024)
        throw new CredentialError(
          409,
          "retirement_scope_requires_batch_review",
        );
      const aad = `retirement:${id}:${generation}:${scope.scopeKey}`;
      captured.push({
        scope,
        identity: first.identity,
        stateSha256: digest(first.bytes),
        state: this.crypto.encrypt(
          first.bytes,
          session.tenantId,
          id,
          `${aad}:state`,
        ),
        inventory: this.crypto.encrypt(
          Buffer.from(canonicalJson(inventory)),
          session.tenantId,
          id,
          `${aad}:inventory`,
        ),
        source: this.crypto.encrypt(
          Buffer.from(canonicalJson(scope)),
          session.tenantId,
          id,
          `${aad}:source`,
        ),
      });
    }
    // Every scope commits together under the same generation/context comparison.
    // Slow S3 reads never hold the admission lock or a database transaction open.
    await withRetirementActor(this.pool, session, async (client) => {
      for (const item of captured)
        await client.query(
          "SELECT lzc_auth.retirement_save_inventory($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
          [
            session.id,
            id,
            generation,
            snapshot.digest,
            item.scope.scopeKey,
            item.stateSha256,
            item.identity,
            item.state,
            item.inventory,
            item.source,
          ],
        );
    });
    return { retirementId: id, generation, scopeCount: captured.length };
  }
}
