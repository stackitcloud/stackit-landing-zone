import { createHash, randomBytes, randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { isIP } from "node:net";
import {
  federatedPlatformRevisions,
  namespacedPlatformRevisions,
  planResultSchema,
  planStageSchema,
  platformApplySchema,
  platformProviderLock,
  platformUpgradeAcceleratorCommit,
  retainedOpenTofuVersionSchema,
  runnerArtifactSchema,
  sealedFirewallRunAccessSchema,
  verifyFederatedState,
} from "@lzc/contracts";
import {
  firewallHaAreaKeys,
  initialPlanIssues,
  initialPlanRequiresFirewallAdministration,
  initialPlanRequiresFirewallImage,
  platformContractSchema,
  readConfigurationRecord,
  readEditorDraft,
  recordOrganization,
  recordValues,
  saveEditorDraft,
  serializeTfvars,
} from "@lzc/domain";
import type pg from "pg";
import { z } from "zod";
import { type Session, tokenHash } from "../auth/store.js";
import {
  CredentialError,
  type PostgresCredentialProfiles,
} from "../credentials/profiles.js";
import type { CredentialSecrets } from "../credentials/secrets.js";
import type { WorkloadFederation } from "../credentials/workload-federation.js";
import { stateDocument, stateForSource } from "../deployments/backends.js";
import { platformWriterRuntime } from "../deployments/platform-runtime.js";
import {
  acceleratorCommit,
  type PreparationManifest,
  preparationTfvars,
} from "../deployments/preparations.js";
import type { Repositories } from "../github/repositories.js";
import { withTenant } from "../storage/database.js";
import {
  acknowledgePlatformApplicationImpact,
  lockPlatformApplicationImpact,
  platformApplicationHasDependencies,
  platformApplicationImpactError,
  readPlatformApplicationImpact,
} from "./application-impact.js";
import type { PlanRunner } from "./cloud-foundry.js";
import { canonicalBase64 } from "./crypto.js";
import {
  canonicalJson,
  executionLive,
  manifestBinding,
  type PlatformExecution,
  sha256,
} from "./execution.js";
import { FirewallRelay } from "./firewall-relay.js";

const live = executionLive;

const invalid = (code: string, status = 409) =>
  new CredentialError(status, code);
export class Plans {
  private readonly outputUpdates = new EventEmitter();

  async waitForOutput(id: string, signal: AbortSignal) {
    try {
      await once(this.outputUpdates, id, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(1000)]),
      });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) throw error;
    }
  }

  constructor(
    private readonly pool: pg.Pool,
    private readonly profiles: Pick<
      PostgresCredentialProfiles,
      "verifyForPreparation"
    >,
    private readonly secrets: CredentialSecrets,
    private readonly repos: Pick<Repositories, "prepareSnapshot">,
    private readonly runner: PlanRunner,
    private readonly origin: string,
    private readonly execution?: PlatformExecution,
    private readonly repositoryToken?: (session: Session) => Promise<string>,
    private readonly federation?: Pick<WorkloadFederation, "issueAssertion">,
    private readonly retainedRunners: readonly PlanRunner[] = [],
  ) {}
  private runnerFor(identity?: string): PlanRunner {
    const runner = this.historicalRunner(identity);
    if (runner.executionRetired) throw invalid("runner_package_changed");
    return runner;
  }
  private preparationRunner(identity?: string): PlanRunner {
    const successor =
      identity &&
      this.retainedRunners.find(
        (entry) =>
          !entry.executionRetired &&
          entry.maintenancePredecessors?.includes(identity),
      );
    return successor || this.runnerFor(identity);
  }
  private historicalRunner(identity?: string): PlanRunner {
    if (!identity || this.runner.supportsArtifact?.(identity))
      return this.runner;
    const retained = this.retainedRunners.find((entry) =>
      entry.supportsArtifact?.(identity),
    );
    if (!retained) throw invalid("runner_package_changed");
    return retained;
  }
  private async checkRuntime(
    client: pg.PoolClient,
    session: Session,
    manifest: PreparationManifest,
    key: string,
    version: string,
  ) {
    const bound = await platformWriterRuntime(client, session.tenantId, key);
    const expected = manifest.runtime ?? manifest.upgradeFromRuntime;
    if (
      bound &&
      !expected &&
      bound.revision === manifest.accelerator.commit &&
      bound.lock === platformProviderLock(bound.revision) &&
      this.runner.supportsArtifact?.(bound.droplet)
    )
      return;
    if (expected || bound) {
      if (
        !bound ||
        !expected ||
        canonicalJson(bound) !== canonicalJson(expected)
      )
        throw invalid("runner_package_changed");
    } else if (Number(version) > 0 && !manifest.backend) {
      throw invalid("runner_package_changed");
    }
  }
  get acceleratorCommit() {
    return this.runner.acceleratorCommit ?? acceleratorCommit;
  }
  applicationImpact(session: Session, id: string) {
    return readPlatformApplicationImpact(this.pool, session, id);
  }
  acknowledgeApplicationImpact(session: Session, id: string, input: unknown) {
    return acknowledgePlatformApplicationImpact(this.pool, session, id, input);
  }
  async list(session: Session) {
    const rows = await withTenant(
      this.pool,
      session,
      async (client) =>
        (
          await client.query(
            'SELECT r.id,r.preparation_id AS "preparationId",r.status,r.summary,r.error_code AS "errorCode",r.created_at AS "createdAt",r.finished_at AS "finishedAt",r.operation,r.plan_id AS "planId",r.artifact_sha256 AS "artifactSha256",a.expires_at AS "expiresAt",b.descriptor AS "stateBackend",(s.lock_run_id IS NOT NULL OR s.pending_backend_id IS NOT NULL OR s.migration_run_id IS NOT NULL OR r.status=\'recovery_required\') AS "retryCheckpointRequired",(r.status=\'cancelled\' AND NOT r.cleaned) AS "cleanupPending",EXISTS(SELECT 1 FROM lzc.plan_ephemeral_firewall_inputs f WHERE f.run_id=r.id AND f.expires_at>now() AND f.consumed_at IS NULL AND f.purpose=\'credentials\') AS "firewallAccessRequired",EXISTS(SELECT 1 FROM lzc.plan_ephemeral_firewall_inputs f WHERE f.run_id=r.id AND f.expires_at>now() AND f.consumed_at IS NULL AND f.purpose=\'certificates\') AS "firewallCertificateRequired",lzc_auth.platform_run_retired(r.id) AS "retirementBlocked" FROM lzc.plan_runs r LEFT JOIN lzc.plan_artifacts a ON a.run_id=r.id LEFT JOIN lzc.platform_states s ON s.state_key=r.state_key LEFT JOIN lzc.state_backends b ON b.id=s.backend_id ORDER BY r.created_at DESC LIMIT 100',
          )
        ).rows,
    );
    for (const row of rows) {
      row.applyAllowed = false;
      row.applicationImpactEnabled = true;
      row.applyBlocker = null;
      if (row.operation !== "plan" || row.status !== "succeeded") continue;
      if (row.retirementBlocked) {
        row.applyBlocker = { code: "retirement_admission_closed" };
        continue;
      }
      if (!this.execution) {
        row.applyBlocker = { code: "execution_disabled" };
        continue;
      }
      if (!row.artifactSha256) {
        row.applyBlocker = { code: "artifact_invalid" };
        continue;
      }
      try {
        const manifest = await this.preparation(session, row.preparationId);
        const issues = initialPlanIssues(
          manifest.configuration,
          "apply",
          this.interactiveFirewall(manifest),
        );
        if (issues.length) {
          row.applyBlocker = {
            code: "configuration_apply_not_supported",
            issues,
          };
          continue;
        }
        await this.verifySource(session, manifest);
        await this.verify(session, manifest);
        await withTenant(this.pool, session, async (client) => {
          await lockPlatformApplicationImpact(client, session.tenantId);
          const impact = (
            await client
              .query(
                "SELECT lzc_auth.platform_application_impact($1,$2) AS impact",
                [session.id, row.id],
              )
              .catch(platformApplicationImpactError)
          ).rows[0]?.impact;
          if (
            !impact ||
            impact.classification === "blocked" ||
            impact.blockers?.length ||
            (impact.classification === "sensitive" && !impact.acknowledged)
          )
            throw invalid("platform_application_impact_required");
          const run = (
            await client.query("SELECT * FROM lzc.plan_runs WHERE id=$1", [
              row.id,
            ])
          ).rows[0];
          if (!run) throw invalid("plan_not_found", 404);
          await this.checkCurrent(client, session, manifest);
          const artifact = await this.execution!.approved(
            client,
            run,
            manifest,
            row.artifactSha256,
            session,
          );
          this.runnerFor(artifact.runner_droplet_id);
          this.execution!.bytes(session, artifact);
        });
        row.applyAllowed = true;
      } catch (error) {
        if (!(error instanceof CredentialError)) throw error;
        row.applyAllowed = false;
        row.applyBlocker = { code: error.code };
      }
    }
    return rows;
  }
  private async checkCheckpointBackend(client: pg.PoolClient, id: string) {
    const { rows } = await client.query(
      `SELECT s.federated_http, s.stable_aad, s.backend_id, s.pending_backend_id,
              s.runner_key_ciphertext IS NOT NULL AS has_runner_key,
              p.manifest#>>'{credential,keyId}' = 'wif:' || (p.manifest#>>'{credential,id}') AS federated_profile,
              r.runner_app_id,r.runner_droplet_id,r.cleaned
       FROM lzc.plan_runs r
       JOIN lzc.platform_states s ON s.tenant_id=r.tenant_id AND s.state_key=r.state_key
       JOIN lzc.deployment_preparations p ON p.tenant_id=r.tenant_id AND p.id=r.preparation_id
       WHERE r.id=$1 FOR SHARE OF s`,
      [id],
    );
    const state = rows[0];
    if (!state || state.federated_http !== Boolean(this.federation))
      throw invalid("legacy_state_migration_required");
    if (!this.federation) return;
    if (
      !state.stable_aad ||
      !state.federated_profile ||
      state.backend_id ||
      state.pending_backend_id ||
      state.has_runner_key
    )
      throw invalid("legacy_state_migration_required");
    if (
      !state.cleaned &&
      (!state.runner_app_id ||
        !state.runner_droplet_id ||
        !(await this.historicalRunner(state.runner_droplet_id).isStopped?.(
          id,
          state.runner_app_id,
          state.runner_droplet_id,
        )))
    )
      throw invalid("runner_not_stopped");
  }

  async checkpoint(session: Session, id: string) {
    z.uuid().parse(id);
    const execution = this.execution;
    if (!execution) throw invalid("checkpoint_unavailable", 503);
    return withTenant(this.pool, session, async (client) => {
      const roles = await client.query(
        "SELECT lzc.deployment_role() AS allowed",
      );
      if (!roles.rows[0]?.allowed)
        throw invalid("credential_role_required", 403);
      const run = (
        await client.query(
          "SELECT * FROM lzc.plan_runs WHERE id=$1 AND owner_user_id=$2 FOR SHARE",
          [id, session.userId],
        )
      ).rows[0];
      if (!run) throw invalid("plan_not_found", 404);
      if (run.operation !== "apply" || run.status !== "recovery_required")
        throw invalid("checkpoint_not_available");
      await this.checkCheckpointBackend(client, id);
      const state = (
        await client.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1 FOR SHARE",
          [run.state_key],
        )
      ).rows[0];
      if (!state || (!state.backend_id && !state.ciphertext))
        throw invalid("checkpoint_not_available");
      const remote = state.backend_id
        ? await this.remoteCheckpoint(client, session, run, state)
        : undefined;
      const bytes = remote?.bytes ?? execution.bootstrap(session, state);
      const document = stateDocument(bytes);
      if (this.federation) verifyFederatedState(document);
      const resources = new Map<
        string,
        {
          mode: string;
          type: string;
          instances: number;
          deposedInstances: number;
        }
      >();
      for (const resource of document.resources) {
        const { mode, type, instances } = resource;
        if (
          (mode !== "managed" && mode !== "data") ||
          typeof type !== "string" ||
          !/^[a-z][a-z0-9_]{0,127}$/.test(type) ||
          !instances
        )
          throw invalid("checkpoint_invalid");
        const key = `${mode}:${type}`;
        const summary = resources.get(key) ?? {
          mode,
          type,
          instances: 0,
          deposedInstances: 0,
        };
        summary.instances += instances.length;
        summary.deposedInstances += instances.filter(
          (instance) => instance.deposed,
        ).length;
        resources.set(key, summary);
        if (resources.size > 1024) throw invalid("checkpoint_invalid");
      }
      const recovery = await client.query(
        "SELECT EXISTS(SELECT 1 FROM lzc.state_recoveries WHERE run_id=$1) AS available",
        [id],
      );
      const migration =
        run.error_code === "state_failed" &&
        run.input_claimed === true &&
        run.finished_at &&
        state.pending_backend_id &&
        !state.lock_run_id &&
        recovery.rows[0]?.available === false
          ? await execution.inspectMigration(
              client,
              session,
              state.state_key,
              id,
            )
          : undefined;
      return {
        ...(migration ? { migration } : {}),
        ...(remote ? { remoteIdentity: remote.identity } : {}),
        stateVersion: String(state.version),
        checkpointSha256: sha256(bytes),
        serial: document.serial,
        lockHeld: Boolean(state.lock_run_id),
        pendingMigration: Boolean(state.pending_backend_id && !remote),
        recoveryAvailable: recovery.rows[0]?.available === true,
        canResume:
          run.error_code === "apply_failed" &&
          run.input_claimed === true &&
          Boolean(run.finished_at) &&
          BigInt(state.version) > 0n &&
          !state.lock_run_id &&
          (!state.pending_backend_id ||
            (Boolean(remote) &&
              state.pending_backend_id === state.backend_id)) &&
          recovery.rows[0]?.available === false,
        resources: [...resources.values()].sort((left, right) =>
          `${left.mode}:${left.type}`.localeCompare(
            `${right.mode}:${right.type}`,
          ),
        ),
      };
    });
  }
  private async remoteCheckpoint(
    client: pg.PoolClient,
    session: Session,
    run: {
      id: string;
      error_code: string;
      input_claimed: boolean;
      finished_at: unknown;
      runner_app_id: string | null;
      runner_droplet_id: string | null;
      cleaned: boolean;
    },
    state: Parameters<PlatformExecution["current"]>[2],
  ) {
    if (
      !state.backend_id ||
      state.ciphertext ||
      (state.pending_backend_id &&
        state.pending_backend_id !== state.backend_id) ||
      state.lock_run_id ||
      run.error_code !== "apply_failed" ||
      !run.input_claimed ||
      !run.finished_at
    )
      throw invalid("reconciliation_not_available");
    const recovery = await client.query(
      "SELECT 1 FROM lzc.state_recoveries WHERE run_id=$1",
      [run.id],
    );
    if (recovery.rowCount) throw invalid("reconciliation_not_available");
    if (
      !run.cleaned &&
      (!run.runner_app_id ||
        !run.runner_droplet_id ||
        !this.runner.isStopped ||
        !(await this.runner.isStopped(
          run.id,
          run.runner_app_id,
          run.runner_droplet_id,
        )))
    )
      throw invalid("runner_not_stopped");
    const backends = this.execution?.backends;
    if (!backends) throw invalid("backend_service_unavailable", 503);
    const backend = await backends.runner(client, session, state.backend_id);
    return backends.current(backend, true);
  }
  async reconcile(session: Session, id: string, raw: unknown) {
    z.uuid().parse(id);
    const input = z
      .union([
        z.strictObject({
          confirmRetainState: z.literal(true),
          stateVersion: z.string().regex(/^[1-9][0-9]*$/),
          checkpointSha256: z.string().regex(/^[a-f0-9]{64}$/),
        }),
        z.strictObject({
          confirmRemoteState: z.literal(true),
          stateVersion: z.string().regex(/^[1-9][0-9]*$/),
          checkpointSha256: z.string().regex(/^[a-f0-9]{64}$/),
          remoteIdentity: z.string().min(1).max(512),
        }),
        z.strictObject({
          confirmCompleteMigration: z.literal(true),
          stateVersion: z.string().regex(/^[1-9][0-9]*$/),
          checkpointSha256: z.string().regex(/^[a-f0-9]{64}$/),
          remoteIdentity: z.string().min(1).max(512),
        }),
      ])
      .parse(raw);
    const execution = this.execution;
    if (!execution) throw invalid("checkpoint_unavailable", 503);
    if (this.federation && !("confirmRetainState" in input))
      throw invalid("legacy_state_migration_required");
    const completingMigration = "confirmCompleteMigration" in input;
    return withTenant(this.pool, session, async (client) => {
      const roles = await client.query(
        "SELECT lzc.deployment_role() AS allowed",
      );
      if (!roles.rows[0]?.allowed)
        throw invalid("credential_role_required", 403);
      const run = (
        await client.query(
          "SELECT * FROM lzc.plan_runs WHERE id=$1 AND owner_user_id=$2 FOR UPDATE",
          [id, session.userId],
        )
      ).rows[0];
      if (!run) throw invalid("plan_not_found", 404);
      await this.checkCheckpointBackend(client, id);
      const receipt = (
        await client.query(
          "SELECT state_version,checkpoint_sha256 FROM lzc.platform_reconciliations WHERE run_id=$1",
          [id],
        )
      ).rows[0];
      if (receipt) {
        if (
          run.operation !== "apply" ||
          run.status !== (completingMigration ? "succeeded" : "failed")
        )
          throw invalid("reconciliation_not_available");
        if (
          String(receipt.state_version) !== input.stateVersion ||
          receipt.checkpoint_sha256 !== input.checkpointSha256
        )
          throw invalid("checkpoint_changed");
        if (
          "confirmCompleteMigration" in input &&
          run.applied_state_version === null
        ) {
          const state = (
            await client.query(
              "SELECT * FROM lzc.platform_states WHERE state_key=$1 FOR UPDATE",
              [run.state_key],
            )
          ).rows[0];
          if (
            !state ||
            state.lock_run_id ||
            state.ciphertext !== null ||
            !state.backend_id ||
            state.backend_id !== state.pending_backend_id ||
            state.migration_run_id !== id ||
            String(state.migration_version) !== String(receipt.state_version) ||
            String(state.version) !==
              (BigInt(receipt.state_version) + 1n).toString() ||
            !state.migration_sha256 ||
            state.remote_identity !== input.remoteIdentity ||
            state.owner_user_id !== session.userId ||
            !run.input_claimed ||
            !run.finished_at
          )
            throw invalid("checkpoint_changed");
          await execution.current(client, session, state);
          await client.query(
            "UPDATE lzc.plan_runs SET applied_state_version=$2 WHERE id=$1 AND applied_state_version IS NULL",
            [id, state.version],
          );
        }
        return { id, reconciled: true };
      }
      if (
        run.operation !== "apply" ||
        run.status !== "recovery_required" ||
        run.error_code !==
          (completingMigration ? "state_failed" : "apply_failed") ||
        !run.input_claimed ||
        !run.finished_at
      )
        throw invalid("reconciliation_not_available");
      const state = (
        await client.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1 FOR UPDATE",
          [run.state_key],
        )
      ).rows[0];
      const recoveries = await client.query(
        "SELECT run_id FROM lzc.state_recoveries WHERE run_id=$1",
        [id],
      );
      if ("confirmRemoteState" in input) {
        if (!state || recoveries.rowCount)
          throw invalid("reconciliation_not_available");
        const remote = await this.remoteCheckpoint(client, session, run, state);
        if (
          String(state.version) !== input.stateVersion ||
          remote.identity !== input.remoteIdentity ||
          sha256(remote.bytes) !== input.checkpointSha256
        )
          throw invalid("checkpoint_changed");
        // Re-read before committing. A State written since the user's inspection
        // invalidates this confirmation; never write, restore or unlock S3 here.
        const current = await this.remoteCheckpoint(
          client,
          session,
          run,
          state,
        );
        if (
          current.identity !== remote.identity ||
          sha256(current.bytes) !== input.checkpointSha256
        )
          throw invalid("checkpoint_changed");
        if (state.remote_identity !== current.identity)
          await client.query(
            "UPDATE lzc.platform_states SET version=version+1,remote_identity=$2 WHERE state_key=$1",
            [state.state_key, current.identity],
          );
      } else {
        if (
          !state ||
          state.backend_id ||
          state.lock_run_id ||
          (!completingMigration && state.pending_backend_id) ||
          !state.ciphertext ||
          recoveries.rowCount
        )
          throw invalid("reconciliation_not_available");
        const bytes = execution.bootstrap(session, state);
        const document = stateDocument(bytes);
        if (this.federation) verifyFederatedState(document);
        if (
          String(state.version) !== input.stateVersion ||
          sha256(bytes) !== input.checkpointSha256
        )
          throw invalid("checkpoint_changed");
        if ("confirmCompleteMigration" in input) {
          const preparation = (
            await client.query(
              "SELECT manifest FROM lzc.deployment_preparations WHERE id=$1",
              [run.preparation_id],
            )
          ).rows[0];
          if (!preparation) throw invalid("input_invalid");
          await execution.migration(
            client,
            session,
            run,
            "complete",
            preparation.manifest.organization.id,
            input,
          );
        }
      }
      await client.query(
        "INSERT INTO lzc.platform_reconciliations(run_id,tenant_id,owner_user_id,session_id,state_key,state_version,checkpoint_sha256) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          id,
          session.tenantId,
          session.userId,
          session.id,
          state.state_key,
          state.version,
          input.checkpointSha256,
        ],
      );
      await client.query(
        "UPDATE lzc.plan_runs SET status=$2,error_code=CASE WHEN $2='succeeded' THEN NULL ELSE error_code END,applied_state_version=CASE WHEN $2='succeeded' THEN (SELECT version FROM lzc.platform_states WHERE state_key=lzc.plan_runs.state_key) ELSE applied_state_version END WHERE id=$1",
        [id, completingMigration ? "succeeded" : "failed"],
      );
      return { id, reconciled: true };
    });
  }
  async output(session: Session, id: string) {
    z.uuid().parse(id);
    const input = await withTenant(this.pool, session, async (client) => {
      const roles = await client.query(
        "SELECT lzc.deployment_role() AS allowed",
      );
      if (!roles.rows[0]?.allowed)
        throw invalid("credential_role_required", 403);
      const run = (
        await client.query(
          "SELECT runner_app_id,status,operation,artifact_sha256,output_ciphertext,output_truncated FROM lzc.plan_runs WHERE id=$1 AND owner_user_id=$2",
          [id, session.userId],
        )
      ).rows[0];
      if (!run) throw invalid("plan_not_found", 404);
      if (run.output_ciphertext) {
        if (!this.execution) throw invalid("plan_output_unavailable", 503);
        const bytes = this.execution.crypto.decrypt(
          run.output_ciphertext,
          session.tenantId,
          session.userId,
          `output:${id}`,
        );
        try {
          return {
            appId: run.runner_app_id as string | null,
            recorded: {
              text: bytes.toString("utf8"),
              truncated: Boolean(run.output_truncated),
              kind: [
                "starting",
                "initializing",
                "validating",
                "planning",
                "applying",
              ].includes(run.status)
                ? ("live" as const)
                : ("execution" as const),
            },
          };
        } finally {
          bytes.fill(0);
        }
      }
      if (run.status !== "succeeded" || run.operation !== "plan")
        return { appId: run.runner_app_id as string | null };
      if (!this.execution) throw invalid("plan_output_unavailable", 503);
      const artifact = (
        await client.query("SELECT * FROM lzc.plan_artifacts WHERE run_id=$1", [
          id,
        ])
      ).rows[0];
      if (!artifact || artifact.sha256 !== run.artifact_sha256)
        throw invalid("plan_output_unavailable", 404);
      return {
        appId: run.runner_app_id as string | null,
        saved: {
          bytes: this.execution.bytes(session, artifact),
          sha256: artifact.sha256 as string,
          identity: artifact.runner_droplet_id as string,
        },
      };
    });
    if (input.recorded) return input.recorded;
    const runner = this.runnerFor(input.saved?.identity);
    if (!runner.output) throw invalid("plan_output_unavailable", 503);
    try {
      return await runner.output(id, input.appId, input.saved);
    } catch {
      throw invalid("plan_output_unavailable", 503);
    } finally {
      input.saved?.bytes.fill(0);
    }
  }

  async recordOutput(ticket: string, raw: unknown) {
    const { session, id } = await this.resolve(ticket);
    const output = z
      .strictObject({
        text: z.string().max(2 * 1024 * 1024),
        truncated: z.boolean(),
      })
      .parse(raw);
    if (!this.execution || Buffer.byteLength(output.text) > 2 * 1024 * 1024)
      throw invalid("plan_output_unavailable", 503);
    const ciphertext = this.execution.crypto.encrypt(
      Buffer.from(output.text),
      session.tenantId,
      session.userId,
      `output:${id}`,
    );
    await withTenant(this.pool, session, async (client) => {
      const updated = await client.query(
        `UPDATE lzc.plan_runs SET output_ciphertext=$2,output_truncated=$3 WHERE id=$1 AND status IN ${live} AND input_claimed AND expires_at>now()`,
        [id, ciphertext, output.truncated],
      );
      if (!updated.rowCount) throw invalid("invalid_runner_transition");
    });
    this.outputUpdates.emit(id);
  }

  private async preparation(session: Session, id: string) {
    return withTenant(this.pool, session, async (c) => {
      const roles = await c.query("SELECT lzc.deployment_role() AS allowed");
      if (!roles.rows[0]?.allowed)
        throw invalid("credential_role_required", 403);
      const row = (
        await c.query(
          "SELECT manifest,credential_id FROM lzc.deployment_preparations WHERE id=$1",
          [id],
        )
      ).rows[0];
      if (!row?.credential_id) throw invalid("credential_not_found", 404);
      const manifest = row.manifest as PreparationManifest;
      const runner = this.preparationRunner(manifest.runtime?.droplet);
      const revision = manifest.accelerator.commit;
      if (
        (manifest.runtime &&
          (manifest.runtime.revision !== revision ||
            manifest.runtime.lock !== platformProviderLock(revision))) ||
        (!manifest.runtime &&
          revision !== acceleratorCommit &&
          revision !== platformUpgradeAcceleratorCommit) ||
        (namespacedPlatformRevisions.includes(revision) &&
          (manifest.platformContractNamespace !== session.tenantId ||
            runner.supportsAccelerator?.(revision) !== true)) ||
        (runner.supportsAccelerator && !runner.supportsAccelerator(revision))
      )
        throw invalid("preparation_accelerator_mismatch");
      if (manifest.credential.id !== row.credential_id)
        throw invalid("credential_changed");
      const configuration = readConfigurationRecord(manifest.configuration);
      if (recordOrganization(configuration) !== manifest.organization.id)
        throw invalid("preparation_organization_mismatch");
      if (
        initialPlanIssues(
          configuration,
          "plan",
          !!this.federation && runner.firewallAccessEnabled === true,
        ).length
      )
        throw invalid("configuration_execution_not_supported");
      if (
        initialPlanRequiresFirewallImage(configuration) &&
        runner.firewallPlansEnabled !== true
      )
        throw invalid("runner_firewall_image_unavailable");
      return { ...manifest, configuration };
    });
  }
  private interactiveFirewall(manifest: PreparationManifest) {
    return (
      !!this.federation &&
      manifest.credential.keyId === `wif:${manifest.credential.id}` &&
      initialPlanRequiresFirewallImage(manifest.configuration) &&
      this.preparationRunner(manifest.runtime?.droplet)
        .firewallAccessEnabled === true
    );
  }
  private async firewallAppliances(session: Session, id: string) {
    const appliances = this.execution
      ? await withTenant(this.pool, session, async (client) => {
          const state = (
            await client.query(
              "SELECT s.* FROM lzc.platform_states s JOIN lzc.plan_runs r ON r.state_key=s.state_key AND r.tenant_id=s.tenant_id WHERE r.id=$1",
              [id],
            )
          ).rows[0];
          if (!state?.ciphertext || !state.federated_http || !state.stable_aad)
            return [];
          const bytes = this.execution!.bootstrap(session, state);
          try {
            const document = stateDocument(bytes);
            const policy = document.resources.some(
              (resource) =>
                resource.mode === "managed" &&
                resource.type?.startsWith("opnsense_") &&
                resource.module === "module.firewall_config[0]" &&
                resource.instances?.length,
            );
            return document.resources
              .filter(
                (resource) =>
                  resource.mode === "managed" &&
                  resource.type === "stackit_public_ip" &&
                  /^module\.connectivity(?:\[\d+\])?$/.test(
                    resource.module ?? "",
                  ) &&
                  ["wan-ip", "wan-ip_backup"].includes(String(resource.name)),
              )
              .flatMap((resource) =>
                (resource.instances ?? []).flatMap((instance) =>
                  typeof instance.attributes?.ip === "string" &&
                  isIP(instance.attributes.ip) === 4
                    ? [
                        {
                          endpoint: "https://" + instance.attributes.ip,
                          primary: resource.name === "wan-ip",
                          policy,
                        },
                      ]
                    : [],
                ),
              );
          } finally {
            bytes.fill(0);
          }
        })
      : [];
    return appliances;
  }
  async firewallChallenge(session: Session, id: string) {
    const challenge = await new FirewallRelay(this.pool).challenge(
      session,
      z.uuid().parse(id),
    );
    return {
      challenge,
      appliances: await this.firewallAppliances(session, id),
    };
  }
  private async firewallPolicyBinding(
    session: Session,
    id: string,
    manifest: PreparationManifest,
  ) {
    const appliances = await this.firewallAppliances(session, id);
    if (
      recordValues(manifest.configuration).firewall_config == null &&
      !appliances.some((item) => item.policy)
    )
      return {};
    const primary = appliances.filter((item) => item.primary);
    if (primary.length !== 1)
      throw invalid("firewall_policy_requires_existing_appliance");
    return {
      policyEndpoint: primary[0]!.endpoint,
      policyPeers: appliances
        .filter((item) => !item.primary)
        .map((item) => item.endpoint),
    };
  }
  async provideFirewallAccess(session: Session, id: string, input: unknown) {
    await new FirewallRelay(this.pool).submit(
      session,
      z.uuid().parse(id),
      input,
    );
  }
  async cancelFirewallAccess(session: Session, id: string) {
    await new FirewallRelay(this.pool).cancel(session, z.uuid().parse(id));
  }
  async runnerFirewallAccess(ticket: string, input: unknown) {
    const { session, id } = await this.resolve(ticket);
    const request = z
      .discriminatedUnion("action", [
        z.strictObject({
          action: z.literal("register"),
          challenge: z.unknown(),
        }),
        z.strictObject({ action: z.literal("consume"), challengeId: z.uuid() }),
      ])
      .parse(input);
    const row = await withTenant(
      this.pool,
      session,
      async (client) =>
        (
          await client.query(
            "SELECT preparation_id FROM lzc.plan_runs WHERE id=$1",
            [id],
          )
        ).rows[0],
    );
    const manifest = await this.preparation(session, row.preparation_id);
    if (!this.interactiveFirewall(manifest))
      throw invalid("firewall_access_unavailable");
    const relay = new FirewallRelay(this.pool);
    if (request.action === "register") {
      await relay.register(session, id, request.challenge);
      return {};
    }
    return { sealed: await relay.consume(session, id, request.challengeId) };
  }
  private async trustedFirewallCertificates(
    session: Session,
    id: string,
    configurationId: string,
  ) {
    if (!this.execution) return [];
    const endpoints = (await this.firewallAppliances(session, id)).map(
      (appliance) => appliance.endpoint,
    );
    return withTenant(this.pool, session, async (client) => {
      const rows = (
        await client.query(
          "SELECT endpoint,ciphertext FROM lzc.firewall_certificate_pins WHERE configuration_id=$1 AND endpoint=ANY($2::text[])",
          [configurationId, endpoints],
        )
      ).rows;
      return rows.map((row) => {
        const bytes = this.execution!.crypto.decrypt(
          row.ciphertext,
          session.tenantId,
          configurationId,
          `firewall-pin:${configurationId}:${row.endpoint}`,
        );
        try {
          return {
            endpoint: row.endpoint as string,
            pem: bytes.toString("utf8"),
          };
        } finally {
          bytes.fill(0);
        }
      });
    });
  }
  async firewallCertificates(session: Session, id: string) {
    z.uuid().parse(id);
    const requests = await new FirewallRelay(
      this.pool,
      { purpose: "certificates", key: "" },
      this.execution?.crypto,
    ).pending(session, id);
    return { requests };
  }
  async provideFirewallCertificates(
    session: Session,
    id: string,
    raw: unknown,
  ) {
    const request = z
      .strictObject({
        endpoint: z.string().max(512),
        sealed: sealedFirewallRunAccessSchema,
        confirmFingerprint: z.literal(true),
      })
      .parse(raw);
    if (
      !(await this.firewallAppliances(session, id)).some(
        (appliance) => appliance.endpoint === request.endpoint,
      )
    )
      throw invalid("firewall_access_unavailable");
    const relay = new FirewallRelay(
      this.pool,
      { purpose: "certificates", key: request.endpoint },
      this.execution?.crypto,
    );
    const pending = await relay.pending(session, id);
    const reviewed = pending.find(
      (item) =>
        item.endpoint === request.endpoint &&
        item.challenge.id === request.sealed.challengeId,
    );
    if (!reviewed || !this.execution)
      throw invalid("firewall_access_unavailable");
    await relay.submit(
      session,
      z.uuid().parse(id),
      request.sealed,
      async (client) => {
        const source = (
          await client.query(
            "SELECT p.manifest#>>'{source,configurationId}' AS id FROM lzc.deployment_preparations p JOIN lzc.plan_runs r ON r.preparation_id=p.id AND r.tenant_id=p.tenant_id WHERE r.id=$1",
            [id],
          )
        ).rows[0];
        if (!source?.id) throw invalid("firewall_access_unavailable");
        const configurationId = z.uuid().parse(source.id);
        const hint = z
          .strictObject({
            pem: z.string().max(16384),
            sha256: z.string().regex(/^[a-f0-9]{64}$/),
          })
          .parse(reviewed.hint);
        const encrypted = this.execution!.crypto.encrypt(
          Buffer.from(hint.pem),
          session.tenantId,
          configurationId,
          `firewall-pin:${configurationId}:${request.endpoint}`,
        );
        await client.query(
          `INSERT INTO lzc.firewall_certificate_pins(tenant_id,configuration_id,endpoint,ciphertext,fingerprint,approved_by) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(tenant_id,configuration_id,endpoint) DO UPDATE SET ciphertext=excluded.ciphertext,fingerprint=excluded.fingerprint,approved_by=excluded.approved_by,approved_at=now()`,
          [
            session.tenantId,
            configurationId,
            request.endpoint,
            encrypted,
            hint.sha256,
            session.userId,
          ],
        );
      },
    );
  }
  async runnerFirewallCertificates(ticket: string, raw: unknown) {
    const { session, id } = await this.resolve(ticket);
    const request = z
      .discriminatedUnion("action", [
        z.strictObject({
          action: z.literal("register"),
          endpoint: z.string().max(512),
          challenge: z.unknown(),
          hint: z.unknown(),
        }),
        z.strictObject({
          action: z.literal("consume"),
          endpoint: z.string().max(512),
          challengeId: z.uuid(),
        }),
      ])
      .parse(raw);
    const row = await withTenant(
      this.pool,
      session,
      async (client) =>
        (
          await client.query(
            "SELECT preparation_id FROM lzc.plan_runs WHERE id=$1",
            [id],
          )
        ).rows[0],
    );
    const manifest = await this.preparation(session, row.preparation_id);
    if (
      !this.interactiveFirewall(manifest) ||
      !(await this.firewallAppliances(session, id)).some(
        (appliance) => appliance.endpoint === request.endpoint,
      )
    )
      throw invalid("firewall_access_unavailable");
    const relay = new FirewallRelay(
      this.pool,
      { purpose: "certificates", key: request.endpoint },
      this.execution?.crypto,
    );
    if (request.action === "register") {
      await relay.register(session, id, request.challenge, request.hint);
      return {};
    }
    return { sealed: await relay.consume(session, id, request.challengeId) };
  }
  private async verify(session: Session, manifest: PreparationManifest) {
    const requiresAdministration = initialPlanRequiresFirewallAdministration(
      manifest.configuration,
    );
    if (
      requiresAdministration &&
      manifest.credential.firewallAdministration !== true
    )
      throw invalid("firewall_administration_required");
    const checked = await this.profiles.verifyForPreparation(
      session,
      manifest.credential.id,
      manifest.organization.id,
    );
    if (
      checked.check.status !== "passed" ||
      checked.check.organizationId !== manifest.organization.id
    )
      throw invalid("access_check_failed", 422);
    if (
      checked.version !== manifest.credential.secretVersion ||
      checked.keyId !== manifest.credential.keyId
    )
      throw invalid("credential_changed");
    if (
      requiresAdministration &&
      !this.interactiveFirewall(manifest) &&
      checked.firewallAdministrationConfigured !== true
    )
      throw invalid("firewall_administration_required");
  }
  private async verifyDatabaseSource(
    session: Session,
    manifest: PreparationManifest,
  ) {
    if ("repository" in manifest.source) return;
    const source = manifest.source;
    await withTenant(this.pool, session, async (client) => {
      const row = (
        await client.query(
          "SELECT * FROM lzc_auth.read_execution_configuration($1)",
          [source.configurationId],
        )
      ).rows[0];
      if (!row) throw invalid("configuration_not_found", 404);
      if (row.revision !== source.revision)
        throw invalid("configuration_changed");
      const document = saveEditorDraft(
        source.configurationId,
        readEditorDraft(row.document),
      );
      const hash = createHash("sha256")
        .update(JSON.stringify(document))
        .digest("hex");
      if (hash !== source.documentSha256) throw invalid("input_invalid");
    });
  }
  private async verifySource(
    session: Session,
    manifest: PreparationManifest,
    token?: string | (() => Promise<string>),
  ) {
    if (!("repository" in manifest.source))
      return this.verifyDatabaseSource(session, manifest);
    const access =
      token === undefined
        ? await this.repositoryToken?.(session)
        : typeof token === "string"
          ? token
          : await token();
    if (!access) throw invalid("github_connection_required", 401);
    const snapshot = await this.repos.prepareSnapshot(
      access,
      manifest.source.repository,
      manifest.source.configurationId,
      manifest.source.commit,
    );
    if (
      snapshot.head !== manifest.source.commit ||
      snapshot.document.id !== manifest.source.configurationId ||
      snapshot.tfvars !==
        serializeTfvars(recordValues(manifest.configuration)) ||
      canonicalJson(snapshot.document) !== canonicalJson(manifest.configuration)
    )
      throw invalid("configuration_changed");
  }
  private async checkCurrent(
    client: pg.PoolClient,
    session: Session,
    manifest: PreparationManifest,
  ) {
    const credential = (
      await client.query(
        "SELECT CASE WHEN state='federation_pending' AND key_id IS NULL THEN 'wif:' || id::text ELSE key_id END AS key_id FROM lzc.credential_profiles WHERE id=$1 AND state=CASE WHEN $2 THEN 'federation_pending' ELSE 'stored' END FOR SHARE",
        [manifest.credential.id, Boolean(this.federation)],
      )
    ).rows[0];
    if (credential?.key_id !== manifest.credential.keyId)
      throw invalid("credential_changed");
    const role = await client.query("SELECT lzc.deployment_role() AS allowed");
    if (!role.rows[0]?.allowed) throw invalid("credential_role_required", 403);
    if (!("repository" in manifest.source)) {
      const source = manifest.source;
      const row = (
        await client.query(
          "SELECT * FROM lzc_auth.read_execution_configuration($1)",
          [source.configurationId],
        )
      ).rows[0];
      if (!row || row.revision !== source.revision)
        throw invalid("configuration_changed");
      const document = saveEditorDraft(
        source.configurationId,
        readEditorDraft(row.document),
      );
      if (
        sha256(JSON.stringify(document)) !== source.documentSha256 ||
        canonicalJson(document) !== canonicalJson(manifest.configuration)
      )
        throw invalid("configuration_changed");
    }
    if (sha256(preparationTfvars(manifest)) !== manifest.tfvarsSha256)
      throw invalid("input_invalid");
  }
  private async requireEmptyInitialState(
    client: pg.PoolClient,
    session: Session,
    manifest: PreparationManifest,
  ) {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [`state-source:${session.tenantId}:${manifest.source.configurationId}`],
    );
    const legacy = await client.query(
      "SELECT lzc_auth.has_legacy_state($1) AS present",
      [manifest.source.configurationId],
    );
    if (legacy.rows[0]?.present)
      throw invalid("legacy_state_migration_required");
    if (
      manifest.backend ||
      (await stateForSource(client, manifest.source.configurationId))
    )
      throw invalid("initial_plan_requires_empty_state");
  }

  async start(
    session: Session,
    token: string | (() => Promise<string>),
    preparationId: string,
  ) {
    const manifest = await this.preparation(session, preparationId);
    const engine = retainedOpenTofuVersionSchema.parse(
      this.preparationRunner(manifest.runtime?.droplet).engineVersion ??
        "1.12.6",
    );
    if (manifest.runtime && manifest.runtime.engine !== engine)
      throw invalid("runner_package_changed");
    await this.verifySource(session, manifest, token);
    await this.verify(session, manifest);
    const id = randomUUID(),
      ticket = randomBytes(32).toString("base64url");
    await withTenant(this.pool, session, async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
        `plans:${session.tenantId}`,
      ]);
      const active = await c.query(
        `SELECT id FROM lzc.plan_runs WHERE status IN ${live} OR status='recovery_required'`,
      );
      if (active.rowCount) throw invalid("plan_already_running");
      const recent = await c.query(
        "SELECT count(*)::int AS count FROM lzc.plan_runs WHERE created_at>now()-interval '1 day'",
      );
      if (recent.rows[0].count >= 20) throw invalid("plan_daily_limit");
      const execution = this.execution;
      if (!execution) await this.requireEmptyInitialState(c, session, manifest);
      const state = execution
        ? await execution.capture(c, session, manifest)
        : undefined;
      if (state)
        await this.checkRuntime(c, session, manifest, state.key, state.version);
      if (execution) await this.checkCurrent(c, session, manifest);
      await c.query(
        "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,mode,state_key,state_version,provider_lock_sha256,engine_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          id,
          session.tenantId,
          session.userId,
          preparationId,
          tokenHash(ticket),
          execution ? "platform-plan" : "initial-plan-only",
          state?.key ?? null,
          state?.version ?? null,
          platformProviderLock(manifest.accelerator.commit),
          engine,
        ],
      );
      await this.issueCredentialGrant(c, session, id, manifest);
    });
    this.dispatch(
      session,
      id,
      ticket,
      this.preparationRunner(manifest.runtime?.droplet),
    );
    return { id };
  }
  private async issueCredentialGrant(
    client: pg.PoolClient,
    session: Session,
    runId: string,
    manifest: PreparationManifest,
  ) {
    await client.query(
      "INSERT INTO lzc.plan_credential_grants(run_id,tenant_id,owner_user_id,preparation_id,organization_id,credential_profile_id,credential_version,credential_key_id,binding_sha256,operation,expires_at) SELECT run.id,run.tenant_id,run.owner_user_id,run.preparation_id,$2,$3,$4,$5,$6,run.operation,least(run.expires_at,$7) FROM lzc.plan_runs run JOIN lzc.deployment_preparations preparation ON preparation.id=run.preparation_id WHERE run.id=$1",
      [
        runId,
        manifest.organization.id,
        manifest.credential.id,
        manifest.credential.secretVersion,
        manifest.credential.keyId,
        manifestBinding(manifest),
        session.expiresAt,
      ],
    );
  }
  private dispatch(
    session: Session,
    id: string,
    ticket: string,
    runner: PlanRunner,
  ) {
    void runner
      .start(id, ticket, this.origin, async (appId, sourceDropletId) => {
        await withTenant(this.pool, session, async (c) => {
          const run = (
            await c.query(
              `SELECT r.operation,r.plan_id,r.engine_version,p.manifest#>>'{runtime,droplet}' AS pinned_droplet
               FROM lzc.plan_runs r JOIN lzc.deployment_preparations p
                 ON p.id=r.preparation_id AND p.tenant_id=r.tenant_id WHERE r.id=$1`,
              [id],
            )
          ).rows[0];
          if (run?.pinned_droplet && run.pinned_droplet !== sourceDropletId) {
            // The preparation still describes the last writer. Only a qualified
            // dependency-maintenance successor may execute its fresh Plan.
            // Apply additionally requires that fresh Plan's exact artifact below.
            if (
              !runner.maintenancePredecessors?.includes(run.pinned_droplet) ||
              !runner.supportsArtifact?.(sourceDropletId) ||
              !(
                await c.query(
                  "SELECT 1 FROM lzc.native_runtime_successors s JOIN lzc.plan_runs r ON r.id=$3 JOIN lzc.deployment_preparations p ON p.id=r.preparation_id AND p.tenant_id=r.tenant_id WHERE s.predecessor=$1 AND s.successor=$2 AND s.engine_version=r.engine_version AND s.platform_revision=p.manifest#>>'{accelerator,commit}' AND s.provider_lock_sha256=r.provider_lock_sha256",
                  [run.pinned_droplet, sourceDropletId, id],
                )
              ).rowCount
            )
              throw invalid("runner_package_changed");
          }
          if (run && run.engine_version !== (runner.engineVersion ?? "1.12.6"))
            throw invalid("runner_package_changed");
          if (run?.operation === "apply") {
            const artifact = (
              await c.query(
                "SELECT runner_droplet_id FROM lzc.plan_artifacts WHERE run_id=$1 AND expires_at>now()",
                [run.plan_id],
              )
            ).rows[0];
            if (!artifact || artifact.runner_droplet_id !== sourceDropletId)
              throw invalid("artifact_invalid");
          }
          const row = await c.query(
            `UPDATE lzc.plan_runs SET runner_app_id=$2,runner_droplet_id=$3 WHERE id=$1 AND runner_app_id IS NULL AND status IN ${live} AND expires_at>now()`,
            [id, appId, sourceDropletId],
          );
          if (!row.rowCount) throw invalid("runner_unavailable");
        });
      })
      .catch(async () => {
        await withTenant(this.pool, session, async (c) => {
          await c.query(
            `UPDATE lzc.plan_runs SET status=CASE WHEN operation='apply' THEN 'recovery_required' ELSE 'failed' END,error_code='runner_unavailable',finished_at=now() WHERE id=$1 AND status IN ${live}`,
            [id],
          );
        });
      })
      .catch(() => {});
  }
  async apply(
    session: Session,
    token: () => Promise<string>,
    planId: string,
    raw: unknown,
  ) {
    if (!this.execution) throw invalid("execution_disabled", 503);
    const request = platformApplySchema.parse(raw);
    const plan = await withTenant(
      this.pool,
      session,
      async (client) =>
        (
          await client.query(
            "SELECT * FROM lzc.plan_runs WHERE id=$1 AND operation='plan'",
            [z.uuid().parse(planId)],
          )
        ).rows[0],
    );
    if (!plan) throw invalid("plan_not_found", 404);
    const manifest = await this.preparation(session, plan.preparation_id);
    if (
      initialPlanIssues(
        manifest.configuration,
        "apply",
        this.interactiveFirewall(manifest),
      ).length
    )
      throw invalid("configuration_apply_not_supported");
    if (request.organizationId !== manifest.organization.id)
      throw invalid("organization_mismatch", 403);
    await this.verifySource(session, manifest, token);
    await this.verify(session, manifest);
    const id = randomUUID(),
      ticket = randomBytes(32).toString("base64url");
    await withTenant(this.pool, session, async (client) => {
      await lockPlatformApplicationImpact(client, session.tenantId);
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        [`plans:${session.tenantId}`],
      );
      const current = (
        await client.query(
          "SELECT * FROM lzc.plan_runs WHERE id=$1 FOR UPDATE",
          [plan.id],
        )
      ).rows[0];
      if (!current) throw invalid("plan_not_found", 404);
      await this.checkCurrent(client, session, manifest);
      const artifact = await this.execution!.approved(
        client,
        current,
        manifest,
        request.artifactSha256,
        session,
      );
      if (
        (this.runnerFor(artifact.runner_droplet_id).engineVersion ??
          "1.12.6") !== artifact.engine_version
      )
        throw invalid("runner_package_changed");
      await this.checkRuntime(
        client,
        session,
        manifest,
        artifact.state_key,
        String(artifact.state_version),
      );
      this.execution!.bytes(session, artifact);
      const active = await client.query(
        `SELECT id FROM lzc.plan_runs WHERE status IN ${live} OR status='recovery_required'`,
      );
      if (active.rowCount) throw invalid("plan_already_running");
      await client.query(
        "INSERT INTO lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,mode,operation,plan_id,artifact_sha256,state_key,state_version,provider_lock_sha256,engine_version) VALUES($1,$2,$3,$4,$5,'platform-apply','apply',$6,$7,$8,$9,$10,$11)",
        [
          id,
          session.tenantId,
          session.userId,
          current.preparation_id,
          tokenHash(ticket),
          current.id,
          request.artifactSha256,
          current.state_key,
          current.state_version,
          current.provider_lock_sha256,
          current.engine_version,
        ],
      );
      await this.issueCredentialGrant(client, session, id, manifest);
    });
    this.dispatch(session, id, ticket, this.runnerFor(plan.runner_droplet_id));
    return { id };
  }
  private async resolve(ticket: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticket))
      throw invalid("invalid_runner_ticket", 401);
    const row = (
      await this.pool.query("SELECT * FROM lzc_auth.resolve_plan_ticket($1)", [
        tokenHash(ticket),
      ])
    ).rows[0];
    if (!row) throw invalid("invalid_runner_ticket", 401);
    // Internal job identity, authorized by the one-job capability; never a browser session.
    const session: Session = {
      id: row.id,
      userId: row.owner_user_id,
      tenantId: row.tenant_id,
      githubId: "",
      login: "",
      csrfToken: "",
      expiresAt: new Date(),
    };
    return { session, id: row.id as string };
  }
  async workloadIdentity(ticket: string) {
    const federation = this.federation;
    if (!federation) throw invalid("credential_grant_unavailable", 403);
    const { session, id } = await this.resolve(ticket);
    return withTenant(this.pool, session, async (c) => {
      const row = (
        await c.query<{ id: string; service_account: string }>(
          `
        SELECT p.id,p.service_account FROM lzc.plan_runs r
        JOIN lzc.plan_credential_grants g ON g.run_id=r.id AND g.preparation_id=r.preparation_id
        JOIN lzc.credential_profiles p ON p.id=g.credential_profile_id AND p.tenant_id=g.tenant_id
        WHERE r.id=$1 AND r.ticket_hash=$2 AND r.input_claimed
          AND g.tenant_id=r.tenant_id AND g.owner_user_id=r.owner_user_id
          AND lzc_auth.require_legacy_credential_access(r.tenant_id)
          AND r.operation=g.operation AND ((r.mode IN ('initial-plan-only','platform-plan') AND r.operation='plan') OR (r.mode='platform-apply' AND r.operation='apply' AND r.artifact_sha256 IS NOT NULL))
          AND (r.mode='initial-plan-only' OR EXISTS (SELECT 1 FROM lzc.platform_states s WHERE s.state_key=r.state_key AND s.tenant_id=r.tenant_id AND s.federated_http))
          AND r.status IN ('initializing','validating','planning','applying') AND r.expires_at>now()
          AND g.revoked_at IS NULL AND g.consumed_at IS NOT NULL AND g.expires_at>now()
          AND p.state='federation_pending' AND p.key_id IS NULL
          AND g.credential_key_id=('wif:' || p.id::text) AND g.credential_version=1
          AND lzc.deployment_role()
        FOR SHARE OF r,g,p`,
          [id, tokenHash(ticket)],
        )
      ).rows[0];
      if (!row) throw invalid("credential_grant_unavailable", 403);
      await c.query("SELECT lzc_auth.assert_retirement_platform_release($1)", [
        id,
      ]);
      return {
        serviceAccount: row.service_account,
        assertion: await federation.issueAssertion(session.tenantId, row.id),
      };
    });
  }
  async input(ticket: string) {
    const { session, id } = await this.resolve(ticket);
    const run = await withTenant(this.pool, session, async (c) => {
      const row = (
        await c.query(
          `UPDATE lzc.plan_runs SET input_claimed=true,status='initializing' WHERE id=$1 AND NOT input_claimed AND status='starting' AND expires_at>now() RETURNING *`,
          [id],
        )
      ).rows[0];
      if (!row) throw invalid("invalid_runner_ticket", 401);
      return row;
    });
    const manifest = await this.preparation(session, run.preparation_id);
    if (
      run.operation === "apply" &&
      initialPlanIssues(
        manifest.configuration,
        "apply",
        this.interactiveFirewall(manifest),
      ).length
    )
      throw invalid("configuration_apply_not_supported");
    await withTenant(this.pool, session, async (client) => {
      const grant = await client.query(
        "UPDATE lzc.plan_credential_grants SET consumed_at=now() WHERE run_id=$1 AND preparation_id=$2 AND organization_id=$3 AND credential_profile_id=$4 AND credential_version=$5 AND credential_key_id=$6 AND binding_sha256=$7 AND operation=$8 AND expires_at>now() AND revoked_at IS NULL AND consumed_at IS NULL RETURNING run_id",
        [
          id,
          run.preparation_id,
          manifest.organization.id,
          manifest.credential.id,
          manifest.credential.secretVersion,
          manifest.credential.keyId,
          manifestBinding(manifest),
          run.operation,
        ],
      );
      if (grant.rowCount !== 1)
        throw invalid("credential_grant_unavailable", 403);
    });
    if (this.execution) await this.verifySource(session, manifest);
    else await this.verifyDatabaseSource(session, manifest);
    await this.verify(session, manifest);
    if (this.federation) {
      if (
        !federatedPlatformRevisions.includes(manifest.accelerator.commit) ||
        (initialPlanRequiresFirewallImage(manifest.configuration) &&
          !this.interactiveFirewall(manifest)) ||
        manifest.credential.keyId !== `wif:${manifest.credential.id}` ||
        (initialPlanRequiresFirewallAdministration(manifest.configuration) &&
          !this.interactiveFirewall(manifest))
      )
        throw invalid("credential_migration_required");
    }
    const secret = this.federation
      ? undefined
      : await this.secrets.get(session, manifest.credential.id);
    if (
      secret &&
      (secret.version !== manifest.credential.secretVersion ||
        secret.key.credentials.kid !== manifest.credential.keyId)
    )
      throw invalid("credential_changed");
    if (
      initialPlanRequiresFirewallAdministration(manifest.configuration) &&
      !this.interactiveFirewall(manifest) &&
      (manifest.credential.firewallAdministration !== true ||
        !secret?.firewallAdministration)
    )
      throw invalid("firewall_administration_required");
    const tfvars = preparationTfvars(manifest);
    if (
      createHash("sha256").update(tfvars).digest("hex") !==
      manifest.tfvarsSha256
    )
      throw invalid("input_invalid");
    const artifact = await withTenant(this.pool, session, async (c) => {
      const valid = await c.query(
        `SELECT r.* FROM lzc.plan_runs r WHERE r.id=$1 AND r.status='initializing' AND r.expires_at>now() AND lzc.deployment_role()`,
        [id],
      );
      if (!valid.rowCount) throw invalid("invalid_runner_ticket", 401);
      if (!this.execution) {
        if (run.mode !== "initial-plan-only")
          throw invalid("execution_disabled");
        await this.requireEmptyInitialState(c, session, manifest);
        return undefined;
      }
      if (!valid.rows[0].runner_droplet_id) throw invalid("artifact_invalid");
      await this.checkCurrent(c, session, manifest);
      const state = (
        await c.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1 FOR UPDATE",
          [run.state_key],
        )
      ).rows[0];
      if (
        !state ||
        state.lock_run_id ||
        String(state.version) !== String(run.state_version)
      )
        throw invalid("state_changed");
      await this.execution.current(c, session, state);
      if (run.operation === "apply") {
        const saved = (
          await c.query(
            "SELECT * FROM lzc.plan_artifacts WHERE run_id=$1 AND sha256=$2 AND expires_at>now()",
            [run.plan_id, run.artifact_sha256],
          )
        ).rows[0];
        if (
          !saved ||
          saved.binding_sha256 !== manifestBinding(manifest) ||
          saved.state_key !== run.state_key ||
          String(saved.state_version) !== String(run.state_version) ||
          saved.engine_version !== run.engine_version ||
          saved.provider_lock_sha256 !== run.provider_lock_sha256 ||
          saved.runner_droplet_id !== valid.rows[0].runner_droplet_id
        )
          throw invalid("artifact_invalid");
        return {
          data: this.execution.bytes(session, saved).toString("base64"),
          sha256: saved.sha256,
        };
      }
      return undefined;
    });
    let runnerKey = secret?.key;
    const backend = this.execution
      ? await withTenant(this.pool, session, async (client) => {
          const state = (
            await client.query(
              "SELECT * FROM lzc.platform_states WHERE state_key=$1",
              [run.state_key],
            )
          ).rows[0];
          if (!state) throw invalid("state_failed");
          await client.query(
            "SELECT lzc_auth.require_legacy_credential_access($1)",
            [session.tenantId],
          );
          if (state.federated_http !== Boolean(this.federation))
            throw invalid("legacy_state_migration_required");
          if (secret)
            runnerKey = this.execution!.runnerKey(session, state) ?? secret.key;
          if (state.backend_id) {
            if (!this.execution!.backends)
              throw invalid("backend_service_unavailable", 503);
            return this.execution!.backends.runner(
              client,
              session,
              state.backend_id,
            );
          }
          return {
            kind: state.federated_http
              ? ("federated-http" as const)
              : ("bootstrap" as const),
            address: `${this.origin}/api/runner/state`,
            lockAddress: `${this.origin}/api/runner/state/lock`,
            unlockAddress: `${this.origin}/api/runner/state/unlock`,
            username: "runner",
            password: ticket,
          };
        })
      : undefined;
    await withTenant(this.pool, session, async (client) => {
      await client.query(
        "SELECT lzc_auth.assert_retirement_platform_release($1)",
        [id],
      );
      const grant = await client.query(
        "SELECT credential_grant.run_id FROM lzc.plan_credential_grants credential_grant JOIN lzc.plan_runs run ON run.id=credential_grant.run_id WHERE credential_grant.run_id=$1 AND credential_grant.consumed_at IS NOT NULL AND credential_grant.revoked_at IS NULL AND credential_grant.expires_at>now() AND run.input_claimed AND run.status='initializing' AND run.expires_at>now() AND lzc_auth.require_legacy_credential_access(run.tenant_id)",
        [id],
      );
      if (grant.rowCount !== 1)
        throw invalid("credential_grant_unavailable", 403);
    });
    const assessApplicationDependencies =
      run.mode === "platform-plan" &&
      (await platformApplicationHasDependencies(this.pool, session, id));
    return {
      id,
      mode: run.mode,
      ...(assessApplicationDependencies
        ? { assessApplicationDependencies: true }
        : {}),
      acceleratorCommit: manifest.accelerator.commit,
      engineVersion: run.engine_version,
      lockHash: platformProviderLock(manifest.accelerator.commit),
      tfvars,
      tfvarsSha256: manifest.tfvarsSha256,
      ...(this.interactiveFirewall(manifest)
        ? {
            ephemeralFirewallAccess: {
              version: 1,
              haAreas: firewallHaAreaKeys(manifest.configuration),
              context: run.state_key,
              ...(await this.firewallPolicyBinding(session, id, manifest)),
              knownCertificates: await this.trustedFirewallCertificates(
                session,
                id,
                manifest.source.configurationId,
              ),
            },
          }
        : {}),
      ...(initialPlanRequiresFirewallImage(manifest.configuration)
        ? { firewallInfrastructure: true }
        : {}),
      ...(initialPlanRequiresFirewallAdministration(manifest.configuration) &&
      secret?.firewallAdministration
        ? { firewallAdministration: secret.firewallAdministration }
        : {}),
      key: runnerKey,
      ...(this.federation
        ? { workloadIdentity: await this.workloadIdentity(ticket) }
        : {}),
      ...(backend ? { backend } : {}),
      ...(artifact ? { plan: artifact } : {}),
    };
  }
  async stage(ticket: string, raw: unknown) {
    const { session, id } = await this.resolve(ticket);
    const stage = planStageSchema.parse(raw);
    const previous = {
      initializing: "initializing",
      validating: "initializing",
      planning: "validating",
      applying: "validating",
    }[stage];
    await withTenant(this.pool, session, async (c) => {
      const row = await c.query(
        "UPDATE lzc.plan_runs SET status=$2 WHERE id=$1 AND status=$3 AND input_claimed AND expires_at>now() AND (($2='planning' AND operation='plan') OR ($2='applying' AND operation='apply') OR $2 IN ('initializing','validating'))",
        [id, stage, previous],
      );
      if (!row.rowCount) throw invalid("invalid_runner_transition");
    });
  }
  async result(ticket: string, raw: unknown) {
    const { session, id } = await this.resolve(ticket);
    const result = planResultSchema.parse(raw);
    await withTenant(this.pool, session, async (c) => {
      const run = (
        await c.query("SELECT * FROM lzc.plan_runs WHERE id=$1 FOR UPDATE", [
          id,
        ])
      ).rows[0];
      if (!run) throw invalid("invalid_runner_transition");
      let summary: unknown = null;
      let outcome: string = result.status;
      let appliedStateVersion: string | null = null;
      if (run.operation === "apply") {
        if (
          result.status === "succeeded" &&
          (result.summary || result.artifactSha256)
        )
          throw invalid("invalid_runner_transition");
        const state = (
          await c.query(
            "SELECT * FROM lzc.platform_states WHERE state_key=$1 FOR UPDATE",
            [run.state_key],
          )
        ).rows[0];
        if (
          result.status === "succeeded" &&
          (!state ||
            state.lock_run_id ||
            (state.federated_http
              ? !this.federation ||
                !state.ciphertext ||
                Number(state.version) < Number(run.state_version)
              : !state.backend_id))
        )
          throw invalid("state_failed");
        if (result.status === "succeeded") {
          const current = await this.execution!.current(
            c,
            session,
            state,
            true,
          );
          appliedStateVersion = String(current.version);
        }
        if (result.status === "failed") outcome = "recovery_required";
      } else if (result.status === "succeeded") {
        if (!result.summary) throw invalid("invalid_runner_transition");
        summary = result.summary;
        if (run.mode === "platform-plan") {
          const artifact = (
            await c.query(
              "SELECT sha256,summary FROM lzc.plan_artifacts WHERE run_id=$1 AND expires_at>now()",
              [id],
            )
          ).rows[0];
          if (
            !artifact ||
            artifact.sha256 !== result.artifactSha256 ||
            canonicalJson(artifact.summary) !== canonicalJson(result.summary)
          )
            throw invalid("artifact_invalid");
          summary = artifact.summary;
        } else if (result.artifactSha256) throw invalid("artifact_invalid");
      }
      const row = await c.query(
        `UPDATE lzc.plan_runs SET status=$2,summary=$3,error_code=$4,artifact_sha256=COALESCE($5,artifact_sha256),applied_state_version=$6,finished_at=now() WHERE id=$1 AND status IN ${result.status === "succeeded" ? (run.operation === "apply" ? "('applying')" : "('planning')") : live} AND expires_at>now()`,
        [
          id,
          outcome,
          summary === null ? null : JSON.stringify(summary),
          result.status === "failed" ? result.errorCode : null,
          result.status === "succeeded"
            ? (result.artifactSha256 ?? null)
            : null,
          appliedStateVersion,
        ],
      );
      if (!row.rowCount) throw invalid("invalid_runner_transition");
    });
  }
  async cancel(session: Session, id: string) {
    await withTenant(this.pool, session, async (c) => {
      const row = await c.query(
        `UPDATE lzc.plan_runs SET status='cancelled',error_code='cancelled',finished_at=now() WHERE id=$1 AND operation='plan' AND status IN ${live}`,
        [z.uuid().parse(id)],
      );
      if (!row.rowCount) throw invalid("plan_not_active", 404);
      await c.query(
        "UPDATE lzc.plan_credential_grants SET revoked_at=coalesce(revoked_at,now()) WHERE run_id=$1 AND consumed_at IS NULL",
        [id],
      );
    });
  }
  async revokeCredentialGrant(session: Session, id: string, input: unknown) {
    z.strictObject({ confirmCredentialGrantRevocation: z.literal(true) }).parse(
      input,
    );
    return withTenant(this.pool, session, async (client) => {
      const grant = (
        await client.query(
          "SELECT * FROM lzc.plan_credential_grants WHERE run_id=$1 FOR UPDATE",
          [z.uuid().parse(id)],
        )
      ).rows[0];
      if (!grant) throw invalid("credential_grant_not_found", 404);
      if (grant.consumed_at)
        throw invalid("credential_grant_already_consumed", 409);
      const revoked = (
        await client.query(
          "UPDATE lzc.plan_credential_grants SET revoked_at=coalesce(revoked_at,now()) WHERE run_id=$1 RETURNING revoked_at",
          [id],
        )
      ).rows[0];
      return {
        runId: id,
        revokedAt: revoked.revoked_at.toISOString() as string,
      };
    });
  }
  async artifact(ticket: string, raw: unknown) {
    if (!this.execution) throw invalid("execution_disabled", 503);
    const { session, id } = await this.resolve(ticket);
    const request = runnerArtifactSchema.parse(raw);
    return withTenant(this.pool, session, async (client) => {
      const run = (
        await client.query(
          "SELECT * FROM lzc.plan_runs WHERE id=$1 AND expires_at>now() FOR UPDATE",
          [id],
        )
      ).rows[0];
      if (!run) throw invalid("invalid_runner_transition");
      const preparation = (
        await client.query(
          "SELECT manifest FROM lzc.deployment_preparations WHERE id=$1",
          [run.preparation_id],
        )
      ).rows[0];
      if (!preparation) throw invalid("input_invalid");
      await this.checkCurrent(client, session, preparation.manifest);
      return this.execution!.artifact(
        client,
        session,
        run,
        preparation.manifest,
        request.data,
        request.summary,
      );
    });
  }
  async state(
    ticket: string,
    action: "read" | "write" | "lock" | "unlock",
    raw?: unknown,
    lockId?: string,
  ) {
    if (!this.execution) throw invalid("execution_disabled", 503);
    const { session, id } = await this.resolve(ticket);
    return withTenant(this.pool, session, async (client) => {
      const run = (
        await client.query(
          `SELECT * FROM lzc.plan_runs WHERE id=$1 AND status IN ${live} AND expires_at>now() FOR UPDATE`,
          [id],
        )
      ).rows[0];
      if (!run) throw invalid("invalid_runner_ticket", 401);
      return this.execution!.state(client, session, run, action, raw, lockId);
    });
  }
  async migration(ticket: string, raw: unknown) {
    if (this.federation) throw invalid("legacy_state_migration_required");
    const request = z
      .strictObject({ phase: z.enum(["prepare", "complete"]) })
      .parse(raw);
    if (!this.execution) throw invalid("execution_disabled", 503);
    const { session, id } = await this.resolve(ticket);
    return withTenant(this.pool, session, async (client) => {
      const run = (
        await client.query(
          "SELECT * FROM lzc.plan_runs WHERE id=$1 AND expires_at>now() AND lzc.deployment_role() FOR UPDATE",
          [id],
        )
      ).rows[0];
      if (!run) throw invalid("invalid_runner_ticket", 401);
      const preparation = (
        await client.query(
          "SELECT manifest FROM lzc.deployment_preparations WHERE id=$1",
          [run.preparation_id],
        )
      ).rows[0];
      if (!preparation) throw invalid("input_invalid");
      return this.execution!.migration(
        client,
        session,
        run,
        request.phase,
        preparation.manifest.organization.id,
      );
    });
  }
  async recovery(ticket: string, raw: unknown) {
    const request = z
      .strictObject({
        data: z
          .string()
          .min(4)
          .max(22 * 1024 * 1024),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
      })
      .parse(raw);
    try {
      canonicalBase64(request.data, 16 * 1024 * 1024);
    } catch {
      throw invalid("recovery_invalid", 400);
    }
    if (!this.execution) throw invalid("execution_disabled", 503);
    const { session, id } = await this.resolve(ticket);
    return withTenant(this.pool, session, async (client) => {
      const run = (
        await client.query(
          "SELECT * FROM lzc.plan_runs WHERE id=$1 AND expires_at>now() AND lzc.deployment_role() FOR UPDATE",
          [id],
        )
      ).rows[0];
      if (!run) throw invalid("invalid_runner_ticket", 401);
      return this.execution!.recovery(
        client,
        session,
        run,
        request.data,
        request.sha256,
      );
    });
  }
  async outputs(session: Session, id: string, withSource = false) {
    if (!this.execution) throw invalid("execution_disabled", 503);
    return withTenant(this.pool, session, async (client) => {
      const run = (
        await client.query(
          "SELECT * FROM lzc.plan_runs WHERE id=$1 AND operation='apply' AND status='succeeded'",
          [z.uuid().parse(id)],
        )
      ).rows[0];
      if (!run) throw invalid("apply_not_succeeded", 404);
      const state = (
        await client.query(
          "SELECT * FROM lzc.platform_states WHERE state_key=$1",
          [run.state_key],
        )
      ).rows[0];
      const preparation = (
        await client.query(
          "SELECT manifest FROM lzc.deployment_preparations WHERE id=$1",
          [run.preparation_id],
        )
      ).rows[0];
      if (
        !state ||
        state.lock_run_id ||
        !preparation ||
        state.federated_http !== Boolean(this.federation) ||
        String(state.version) !== String(run.applied_state_version)
      )
        throw invalid("platform_contract_unavailable");
      let raw: unknown;
      let managementBucket: string | undefined;
      try {
        const current = await this.execution!.current(client, session, state);
        const document =
          current.remote?.document ??
          JSON.parse(
            this.execution!.bootstrap(session, state).toString("utf8"),
          );
        const output =
          document.outputs?.platform_contract ??
          document.outputs?.application_platform_contract;
        if (output?.sensitive === true)
          throw invalid("platform_contract_unavailable");
        raw = output?.value;
        if (state.federated_http && withSource) {
          managementBucket = applicationBucket(document);
        }
      } catch {
        throw invalid("state_failed");
      }
      const parsed = platformContractSchema.safeParse(raw);
      if (
        !parsed.success ||
        parsed.data.tenant_id !== session.tenantId ||
        parsed.data.organization_id !== preparation.manifest.organization.id
      )
        throw invalid("platform_contract_unavailable");
      if (
        Object.keys(parsed.data.targets).length > 100 ||
        Object.values(parsed.data.targets).some(
          (target) =>
            (target.firewall_next_hop_ip !== null &&
              isIP(target.firewall_next_hop_ip) !== 4) ||
            (target.ipv4_nameservers !== null &&
              (target.ipv4_nameservers.length > 16 ||
                target.ipv4_nameservers.some(
                  (address) => isIP(address) !== 4,
                ))),
        )
      )
        throw invalid("platform_contract_unavailable");
      return {
        applicationPlatformContract: parsed.data,
        ...(managementBucket ? { managementBucket } : {}),
        ...(withSource
          ? {
              source: {
                applyRunId: run.id as string,
                stateKey: run.state_key as string,
                stateVersion: String(state.version),
                contractRevision: parsed.data.revision,
                documentSha256: sha256(canonicalJson(parsed.data)),
              },
            }
          : {}),
      };
    });
  }
  async maintain() {
    await this.pool.query(
      "SELECT lzc_auth.cleanup_ephemeral_firewall_inputs()",
    );
    let retirementError: unknown;
    if (this.runner.stopReportedFailure && this.runner.isStopped) {
      const failed = (
        await this.pool.query(
          "SELECT * FROM lzc_auth.reported_s3_apply_runners()",
        )
      ).rows;
      for (const run of failed) {
        try {
          await this.runner.stopReportedFailure(
            run.id,
            run.runner_app_id,
            run.runner_droplet_id,
          );
          if (
            await this.runner.isStopped(
              run.id,
              run.runner_app_id,
              run.runner_droplet_id,
            )
          )
            await this.pool.query(
              "SELECT lzc_auth.record_reported_s3_runner_stopped($1,$2,$3)",
              [run.id, run.runner_app_id, run.runner_droplet_id],
            );
        } catch (error) {
          retirementError ??= error;
        }
      }
    }
    const rows = (
      await this.pool.query("SELECT * FROM lzc_auth.expire_plan_runs()")
    ).rows;
    for (const row of rows) {
      await this.runner.remove(row.id, row.runner_app_id);
      await this.pool.query("SELECT lzc_auth.mark_plan_cleaned($1)", [row.id]);
    }
    if (retirementError) throw retirementError;
  }
}

export function applicationBucket(document: unknown) {
  const result = z
    .object({
      outputs: z.object({
        management_bucket_name_tfstate: z.object({ value: z.string() }),
        management_project_id: z.object({ value: z.uuid() }),
      }),
      resources: z.array(z.unknown()),
    })
    .safeParse(document);
  if (!result.success) return;
  const { outputs, resources } = result.data;
  const bucket = outputs.management_bucket_name_tfstate.value;
  const project = outputs.management_project_id.value;
  const matches = resources.filter(
    (r) =>
      z
        .object({
          mode: z.literal("managed"),
          module: z.literal("module.management"),
          type: z.literal("stackit_objectstorage_bucket"),
          name: z.literal("tfstate"),
        })
        .safeParse(r).success,
  );
  if (
    matches.length === 1 &&
    bucket.endsWith("-" + project + "-tfstate") &&
    z
      .object({
        instances: z.tuple([
          z.object({
            deposed: z.undefined().optional(),
            attributes: z.object({
              name: z.literal(bucket),
              project_id: z.literal(project),
              region: z.literal("eu01"),
            }),
          }),
        ]),
      })
      .safeParse(matches[0]).success
  )
    return bucket;
}
