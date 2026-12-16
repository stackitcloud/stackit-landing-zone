import { createHash, randomUUID } from "node:crypto";
import {
  retirementCredentialProjectRequestSchema,
  retirementCredentialProjectSchema,
} from "@lzc/contracts";
import {
  retirementAdapterCommit,
  retirementInventory,
  retirementInventorySchema,
  retirementPrivateTargets,
  retirementStateSha256,
  type StackitRetirementCloud,
} from "@lzc/contracts/recovery";
import type pg from "pg";
import { z } from "zod";
import {
  CredentialError,
  type PostgresCredentialProfiles,
} from "../credentials/profiles.js";
import type { CredentialSecrets } from "../credentials/secrets.js";
import type { Backends } from "../deployments/backends.js";
import type { PlanRunner } from "../plans/cloud-foundry.js";
import type { ArtifactCrypto } from "../plans/crypto.js";
import { type RetirementActor, withRetirementActor } from "./authority.js";
import { RetirementCapture } from "./capture.js";
import {
  applicationWriterStopped,
  supportsHostedRetirementPrivateTargets,
} from "./runtime.js";
import {
  privateRetirementRevision,
  retirementSourceInputs,
} from "./source-inputs.js";

export const retirementPrepareSchema = z.strictObject({
  generation: z.number().int().positive().refine(Number.isSafeInteger),
  credentialProfileId: z.uuid(),
  cleanupProjectId: z.uuid().optional(),
  confirmStateHandoff: z.literal(true),
  confirmCleanupPermissionsSurvive: z.literal(true),
});

import type {
  ApplicationRetirementCustody,
  CustomerStateAccess,
} from "./customer-state.js";

const contextSchema = z.object({
  retirementId: z.uuid(),
  generation: z.number().int().positive(),
  organizationId: z.uuid(),
  phase: z.string(),
  parentFolderIds: z.array(z.string().min(1).max(256)),
  destroyedParents: z.record(z.uuid(), z.string().min(1).max(256)).optional(),
  notBefore: z.iso.datetime({ offset: true }),
  scopes: z.array(
    z.object({
      id: z.uuid(),
      scopeKey: z.string(),
      instanceId: z.uuid().nullable(),
      inventoryId: z.uuid(),
      stateCiphertext: z.string(),
      stateSha256: z.string(),
      stateVersion: z.number().int().positive(),
      lockRunId: z.uuid().nullable(),
    }),
  ),
});
const snapshotSchema = z.object({
  id: z.uuid(),
  retirement_id: z.uuid(),
  generation: z.coerce.number().int().positive(),
  scope_key: z.string(),
  instance_id: z.uuid().nullable(),
  state_ciphertext: z.instanceof(Buffer),
  inventory_ciphertext: z.instanceof(Buffer),
  source_ciphertext: z.instanceof(Buffer),
  state_sha256: z.string(),
});
export class RetirementPreparation {
  constructor(
    private readonly pool: pg.Pool,
    private readonly crypto: ArtifactCrypto,
    private readonly backends: Backends,
    private readonly profiles: Pick<
      PostgresCredentialProfiles,
      "verifyForPreparation"
    > &
      Partial<Pick<PostgresCredentialProfiles, "retirementIdentity">>,
    private readonly secrets: CredentialSecrets,
    private readonly cloud: Pick<
      StackitRetirementCloud,
      "control" | "targets" | "folderChildren" | "homeProject"
    > &
      Partial<Pick<StackitRetirementCloud, "verifyApplicationAuditBinding">>,
    private readonly controlProjectIds: readonly string[],
    private readonly executionRunner: Pick<
      PlanRunner,
      | "retirementEnabled"
      | "supportsRetirement"
      | "supportsArtifact"
      | "firewallAccessEnabled"
      | "firewallPlansEnabled"
    >,
    private readonly applicationRunner?: PlanRunner,
    private readonly custody?: ApplicationRetirementCustody,
    private readonly retained: readonly PlanRunner[] = [],
    private readonly retainedApplications: readonly PlanRunner[] = [],
  ) {
    z.array(z.uuid()).min(1).max(32).parse(controlProjectIds);
    if (
      executionRunner.retirementEnabled !== true ||
      !executionRunner.supportsRetirement
    )
      throw Error("Retirement runner package required");
  }
  private async stopped(
    session: RetirementActor,
    id: string,
    generation: number,
  ) {
    const writers = await withRetirementActor(
      this.pool,
      session,
      async (client) =>
        z
          .array(
            z.object({
              jobId: z.uuid(),
              appId: z.uuid().nullable(),
              packageId: z.uuid().nullable(),
              status: z.string(),
            }),
          )
          .parse(
            (
              await client.query(
                "SELECT lzc_auth.retirement_writers($1,$2,$3) AS value",
                [session.id, id, generation],
              )
            ).rows[0].value,
          ),
    );
    for (const writer of writers) {
      if (
        !writer.appId ||
        !writer.packageId ||
        ![
          "succeeded",
          "failed",
          "cancelled",
          "reconciliation_required",
        ].includes(writer.status) ||
        !(await applicationWriterStopped(
          this.applicationRunner,
          this.retainedApplications,
          writer.jobId,
          writer.appId,
          writer.packageId,
        ))
      )
        throw new CredentialError(409, "retirement_writers_unresolved");
      await withRetirementActor(this.pool, session, (client) =>
        client.query(
          "SELECT lzc_auth.retirement_record_writer_stop($1,$2,$3,$4,$5,$6)",
          [
            session.id,
            id,
            generation,
            writer.jobId,
            writer.appId,
            writer.packageId,
          ],
        ),
      );
    }
  }
  private async verifiedIdentity(
    session: RetirementActor,
    profileId: string,
    organizationId: string,
  ) {
    const checked = await this.profiles.verifyForPreparation(
      session,
      profileId,
      organizationId,
    );
    if (
      checked.check.status !== "passed" ||
      checked.check.organizationId !== organizationId
    )
      throw new CredentialError(409, "retirement_cleanup_identity_unverified");
    if (checked.keyId === "wif:" + profileId) {
      if (!this.profiles.retirementIdentity)
        throw new CredentialError(
          409,
          "retirement_cleanup_identity_unverified",
        );
      return {
        identity: await this.profiles.retirementIdentity(session, profileId),
        version: checked.version,
        binding: checked.keyId,
      };
    }
    if (this.custody)
      throw new CredentialError(409, "retirement_cleanup_identity_unverified");
    const secret = await this.secrets.get(session, profileId);
    if (
      secret.version !== checked.version ||
      secret.key.credentials.kid !== checked.keyId
    )
      throw new CredentialError(409, "retirement_cleanup_identity_unverified");
    return {
      identity: secret.key,
      version: checked.version,
      binding: checked.keyId,
    };
  }
  async prepare(session: RetirementActor, id: string, raw: unknown) {
    const input = retirementPrepareSchema.parse(raw);
    z.uuid().parse(id);
    await this.stopped(session, id, input.generation);
    const customer = await this.custody?.open(session, id, undefined, true);
    if (
      customer &&
      "platformProfileId" in customer &&
      customer.platformProfileId !== input.credentialProfileId
    )
      throw new CredentialError(409, "retirement_cleanup_identity_unverified");
    return this.prepareWithState(
      session,
      id,
      input,
      customer?.crypto ?? this.crypto,
      customer && "read" in customer ? customer : undefined,
    );
  }
  private async prepareWithState(
    session: RetirementActor,
    id: string,
    input: z.infer<typeof retirementPrepareSchema>,
    crypto: ArtifactCrypto,
    customer?: CustomerStateAccess,
  ) {
    const context = await withRetirementActor(
      this.pool,
      session,
      async (client) =>
        contextSchema.parse(
          (
            await client.query(
              "SELECT lzc_auth.retirement_execution_context($1,$2,$3) AS value",
              [session.id, id, input.generation],
            )
          ).rows[0].value,
        ),
    );
    if (Date.parse(context.notBefore) > Date.now())
      throw new CredentialError(409, "retirement_preparation_window");
    if (context.scopes.some((scope) => scope.lockRunId))
      throw new CredentialError(409, "retirement_writers_unresolved");
    const capture = new RetirementCapture(
      this.pool,
      crypto,
      this.backends,
      async (binding) => {
        if (!this.cloud.verifyApplicationAuditBinding)
          throw new CredentialError(
            409,
            "retirement_shared_scope_requires_review",
          );
        const { identity } = await this.verifiedIdentity(
          session,
          input.credentialProfileId,
          context.organizationId,
        );
        await this.cloud.verifyApplicationAuditBinding(binding, identity);
      },
      customer,
      Boolean(this.custody && !customer),
    );
    if (!context.scopes.length)
      await capture.capture(session, id, input.generation);
    const rows = await withRetirementActor(this.pool, session, async (client) =>
      z
        .array(snapshotSchema)
        .parse(
          (
            await client.query(
              "SELECT * FROM lzc_auth.retirement_read_inventories($1,$2,$3)",
              [session.id, id, input.generation],
            )
          ).rows,
        ),
    );
    if (!rows.length)
      throw new CredentialError(409, "retirement_inventory_incomplete");
    const opened = rows.map((row) => {
      const aad = `retirement:${id}:${row.generation}:${row.scope_key}`;
      const state = crypto.decrypt(
        row.state_ciphertext,
        session.tenantId,
        id,
        `${aad}:state`,
      );
      if (createHash("sha256").update(state).digest("hex") !== row.state_sha256)
        throw new CredentialError(409, "retirement_inventory_changed");
      const inventory = retirementInventorySchema.parse(
        JSON.parse(
          crypto
            .decrypt(
              row.inventory_ciphertext,
              session.tenantId,
              id,
              `${aad}:inventory`,
            )
            .toString("utf8"),
        ),
      );
      if (
        retirementStateSha256(inventory) !==
        retirementStateSha256(
          retirementInventory(JSON.parse(state.toString("utf8")), {
            includePrivate: true,
          }),
        )
      )
        throw new CredentialError(409, "retirement_inventory_changed");
      const source = z
        .record(z.string(), z.unknown())
        .parse(
          JSON.parse(
            crypto
              .decrypt(
                row.source_ciphertext,
                session.tenantId,
                id,
                `${aad}:source`,
              )
              .toString("utf8"),
          ),
        );
      return { row, state, inventory, source };
    });
    if (
      new Set(opened.map((scope) => scope.inventory.lineage)).size !==
      opened.length
    )
      throw new CredentialError(409, "retirement_shared_scope_requires_review");
    for (const scope of opened) {
      if (
        scope.inventory.resources.some((resource) =>
          resource.provider.includes("registry.terraform.org/"),
        )
      )
        throw new CredentialError(409, "retirement_engine_migration_required");

      const source = retirementSourceInputs(
        scope.source,
        Boolean(scope.row.instance_id),
        scope.row.instance_id ? "remove_application" : "remove_projects",
      );
      if (
        !scope.row.instance_id &&
        source.variables.organization_id !== context.organizationId
      )
        throw new CredentialError(409, "retirement_source_inputs_unavailable");
      const revision = scope.row.instance_id
        ? z.string().parse(scope.source.sourceRevision)
        : retirementAdapterCommit;
      const phase = scope.row.instance_id
        ? "remove_application"
        : "remove_projects";
      const originalPackage = z
        .uuid()
        .optional()
        .parse(scope.source.runnerPackageId);
      const originalRunner = originalPackage
        ? [this.executionRunner, ...this.retained].find((r) =>
            r.supportsArtifact?.(originalPackage),
          )
        : this.executionRunner;
      const runner = originalRunner;
      if (!runner?.supportsRetirement?.(revision, phase))
        throw new CredentialError(409, "retirement_source_unavailable");
      const hasPrivateTargets =
        retirementPrivateTargets(scope.inventory).length > 0;
      const privateRevision =
        scope.row.instance_id || !hasPrivateTargets
          ? revision
          : privateRetirementRevision(
              z
                .object({ accelerator: z.object({ commit: z.string() }) })
                .parse(scope.source.manifest).accelerator.commit,
            );
      if (
        !supportsHostedRetirementPrivateTargets(
          runner,
          privateRevision,
          scope.inventory,
          JSON.parse(scope.state.toString("utf8")),
          Boolean(scope.row.instance_id),
        )
      )
        throw new CredentialError(409, "retirement_private_runner_required");
      if (
        !scope.row.instance_id &&
        retirementPrivateTargets(scope.inventory).length
      ) {
        const manifest = z
          .object({ accelerator: z.object({ commit: z.string() }) })
          .parse(scope.source.manifest);
        if (
          !originalRunner?.supportsRetirement?.(
            privateRetirementRevision(manifest.accelerator.commit),
            "private_workloads",
          )
        )
          throw new CredentialError(409, "retirement_source_unavailable");
      }
    }
    const identities = (type: string) =>
      opened.flatMap((scope) =>
        scope.inventory.resources
          .filter((resource) => resource.type === type)
          .map((resource) => z.uuid().parse(resource.id)),
      );
    const retiredApplicationProjectIds = opened.flatMap((scope) =>
      scope.row.instance_id
        ? []
        : z
            .array(z.uuid())
            .parse(scope.source.retiredApplicationProjectIds ?? []),
    );
    const retainedParents: Record<string, string> = {};
    for (const scope of opened.filter(
      (scope) =>
        scope.row.instance_id &&
        identities("stackit_resourcemanager_folder").length === 0,
    )) {
      const source = z
        .object({
          inputs: z.object({
            variables: z.object({
              application: z.object({ target_key: z.string() }),
              platform_contract: z.object({
                targets: z.record(
                  z.string(),
                  z.object({ folder_id: z.string().min(1).max(256) }),
                ),
              }),
            }),
          }),
        })
        .parse(scope.source);
      const expectedParent =
        source.inputs.variables.platform_contract.targets[
          source.inputs.variables.application.target_key
        ]?.folder_id;
      if (!expectedParent)
        throw new CredentialError(409, "retirement_inventory_incomplete");
      for (const resource of scope.inventory.resources.filter(
        (resource) => resource.type === "stackit_resourcemanager_project",
      ))
        retainedParents[z.uuid().parse(resource.id)] = expectedParent;
    }
    const projectIds = [
        ...identities("stackit_resourcemanager_project"),
        ...retiredApplicationProjectIds,
      ],
      folderIds = identities("stackit_resourcemanager_folder");

    if (
      new Set(projectIds).size !== projectIds.length ||
      new Set(folderIds).size !== folderIds.length
    )
      throw new CredentialError(409, "retirement_shared_scope_requires_review");
    const credential = await this.verifiedIdentity(
      session,
      input.credentialProfileId,
      context.organizationId,
    );
    const home = await this.cloud.homeProject(
      {
        organizationId: context.organizationId,
        ...(input.cleanupProjectId
          ? { projectIdHint: input.cleanupProjectId }
          : {}),
      },
      credential.identity,
    );
    if (input.cleanupProjectId && input.cleanupProjectId !== home.projectId)
      throw new CredentialError(409, "retirement_cleanup_identity_unverified");
    const control = await this.cloud.control(
      {
        organizationId: context.organizationId,
        cleanupProjectId: home.projectId,
        controlProjectIds: [...this.controlProjectIds],
        targetProjectIds: projectIds,
        targetFolderIds: folderIds,
      },
      credential.identity,
    );
    const ownership = !context.scopes.length
      ? await this.cloud.targets(
          {
            organizationId: context.organizationId,
            projectIds: identities("stackit_resourcemanager_project"),
            folderIds,
            ...(Object.keys(retainedParents).length ? { retainedParents } : {}),
          },
          credential.identity,
        )
      : null;
    const currentFolders = !context.scopes.length
      ? folderIds
      : context.scopes.flatMap((scope) =>
          retirementInventory(
            JSON.parse(
              crypto
                .decrypt(
                  Buffer.from(scope.stateCiphertext, "base64"),
                  session.tenantId,
                  id,
                  `retirement-state:${scope.id}`,
                )
                .toString("utf8"),
            ),
            { includePrivate: true },
          )
            .resources.filter(
              (resource) => resource.type === "stackit_resourcemanager_folder",
            )
            .map((resource) => z.uuid().parse(resource.id)),
        );
    const children: Awaited<
      ReturnType<StackitRetirementCloud["folderChildren"]>
    >[] = [];
    for (const folderId of currentFolders)
      children.push(
        await this.cloud.folderChildren(
          {
            organizationId: context.organizationId,
            folderId,
            projectIds,
            destroyedParents: context.destroyedParents ?? {},
          },
          credential.identity,
        ),
      );
    // Contracts use container IDs. Resolve aliases only via verified folder UUIDs.
    const parents = new Set([
      ...folderIds,
      ...children.map((child) => child.containerId),
    ]);
    if (context.parentFolderIds.some((id) => !parents.has(id)))
      throw new CredentialError(409, "retirement_shared_scope_requires_review");
    const pendingChildren: Record<string, string> = {};
    for (const child of children.flatMap((folder) => folder.projects)) {
      if (!child.destroyedInstanceId) continue;
      if (pendingChildren[child.destroyedInstanceId])
        throw new CredentialError(
          409,
          "retirement_shared_scope_requires_review",
        );
      pendingChildren[child.destroyedInstanceId] = child.projectId;
    }
    if (!context.scopes.length)
      await capture.capture(session, id, input.generation);
    const handoffs = context.scopes.length
      ? []
      : opened.map((scope) => {
          const scopeId = randomUUID();
          return {
            id: scopeId,
            inventoryId: scope.row.id,
            stage: scope.row.instance_id
              ? "remove_application"
              : retirementPrivateTargets(scope.inventory).length
                ? "private_workloads"
                : "remove_projects",
            stateCiphertext: crypto
              .encrypt(
                scope.state,
                session.tenantId,
                id,
                `retirement-state:${scopeId}`,
              )
              .toString("base64"),
            stateSha256: retirementStateSha256(
              JSON.parse(scope.state.toString("utf8")),
            ),
          };
        });
    const witness = crypto.encrypt(
      Buffer.from(
        JSON.stringify({
          control,
          ownership,
          children,
          destroyedParents: context.destroyedParents ?? {},
          pendingChildren,
          projectIds,
          folderIds,
          retainedParents,
        }),
      ),
      session.tenantId,
      id,
      `retirement-control:${input.generation}`,
    );
    const grant = await withRetirementActor(
      this.pool,
      session,
      async (client) =>
        (
          await client.query(
            "SELECT lzc_auth.retirement_prepare_control($1,$2,$3,$4,$5,$6,$7,$8,$9) AS id",
            [
              session.id,
              id,
              input.generation,
              input.credentialProfileId,
              credential.version,
              credential.binding,
              home.projectId,
              witness,
              JSON.stringify(handoffs),
            ],
          )
        ).rows[0].id,
    );
    return {
      id: z.uuid().parse(grant),
      retirementId: id,
      generation: input.generation,
      scopeCount: context.scopes.length || handoffs.length,
    };
  }
  async homeProject(session: RetirementActor, id: string, raw: unknown) {
    const input = retirementCredentialProjectRequestSchema.parse(raw);
    const context = await withRetirementActor(
      this.pool,
      session,
      async (client) =>
        contextSchema.parse(
          (
            await client.query(
              "SELECT lzc_auth.retirement_execution_context($1,$2,$3) AS value",
              [session.id, z.uuid().parse(id), input.generation],
            )
          ).rows[0].value,
        ),
    );
    const credential = await this.verifiedIdentity(
      session,
      input.credentialProfileId,
      context.organizationId,
    );
    const project = await this.cloud.homeProject(
      { organizationId: context.organizationId },
      credential.identity,
    );
    return retirementCredentialProjectSchema.parse({
      credentialProfileId: input.credentialProfileId,
      ...project,
    });
  }
}
