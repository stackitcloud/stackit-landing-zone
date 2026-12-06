import { randomBytes, randomUUID } from "node:crypto";
import {
  type ApplicationCostObservation,
  applicationGovernancePolicySchema,
  s3BackendDescriptorSchema,
  s3RunnerBackendSchema,
} from "@lzc/contracts";
import {
  applicationBudgetWindow,
  applicationCostReportableThrough,
} from "@lzc/domain";
import type pg from "pg";
import { z } from "zod";
import type { CredentialSecrets } from "../credentials/secrets.js";
import type { WorkloadFederation } from "../credentials/workload-federation.js";
import type { Backends } from "../deployments/backends.js";
import type { ArtifactCrypto } from "../plans/crypto.js";
import { StackitApplicationCosts } from "./costs.js";
import type { FederatedApplicationState } from "./federated-state.js";

const contextSchema = z.object({
  instanceId: z.uuid(),
  tenantId: z.uuid(),
  operatorId: z.uuid(),
  revision: z.number().int().nonnegative(),
  policy: applicationGovernancePolicySchema,
  projectId: z.uuid().nullable(),
  startedAt: z.iso.datetime({ offset: true }).nullable(),
  deadline: z.iso.datetime({ offset: true }).nullable(),
  stateLineage: z.string().nullable(),
  stateSerial: z.string().nullable(),
  organizationId: z.uuid(),
  credentialProfileId: z.uuid(),
  credentialVersion: z.number().int().positive(),
  credentialKeyId: z.string().min(1),
  serviceAccount: z.string().min(1),
  backendId: z.uuid(),
  backendDescriptor: s3BackendDescriptorSchema,
  backendCiphertext: z
    .string()
    .regex(/^[a-f0-9]+$/)
    .nullable(),
});

// Observation must also work after a partial initial Apply. Other tainted or
// incomplete resources do not erase an already-created project's lifetime.
export function applicationGovernanceProject(
  bytes: Buffer,
  instanceId: string,
) {
  if (!bytes.length || bytes.length > 16 * 1024 * 1024)
    throw new Error("Invalid state");
  const state = z
    .object({
      version: z.literal(4),
      lineage: z
        .string()
        .regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/),
      serial: z.number().int().nonnegative().refine(Number.isSafeInteger),
      resources: z
        .array(
          z.object({
            module: z.string().optional(),
            mode: z.string(),
            type: z.string(),
            name: z.string(),
            instances: z
              .array(
                z.object({
                  attributes: z.record(z.string(), z.unknown()),
                  deposed: z.string().optional(),
                }),
              )
              .max(2000),
          }),
        )
        .max(2000),
    })
    .parse(JSON.parse(bytes.toString("utf8")));
  const roots = state.resources.filter(
    (resource) =>
      resource.module === undefined &&
      resource.mode === "managed" &&
      resource.type === "terraform_data" &&
      resource.name === "contract",
  );
  const input = roots[0]?.instances[0]?.attributes.input;
  const contractId =
    typeof input === "string"
      ? input
      : input &&
          typeof input === "object" &&
          !Array.isArray(input) &&
          "value" in input
        ? input.value
        : null;
  if (
    roots.length !== 1 ||
    roots[0]?.instances.length !== 1 ||
    contractId !== z.uuid().parse(instanceId)
  )
    throw new Error("Invalid state binding");
  const projects = state.resources.filter(
    (resource) =>
      resource.module === "module.application" &&
      resource.mode === "managed" &&
      resource.type === "stackit_resourcemanager_project" &&
      resource.name === "this",
  );
  if (!projects.length) return null;
  const resource = projects[0];
  if (
    projects.length !== 1 ||
    resource?.instances.length !== 1 ||
    resource.instances[0]?.deposed
  )
    throw new Error("Ambiguous project");
  const attributes = z
    .object({
      project_id: z.uuid(),
      creation_time: z.iso.datetime({ offset: true }),
    })
    .parse(resource.instances[0]?.attributes);
  return {
    id: attributes.project_id,
    startedAt: attributes.creation_time,
    lineage: state.lineage,
    serial: state.serial,
  };
}

/** Read-only billing and lifecycle observation; deletion uses separate authority. */
export class ApplicationGovernanceMonitor {
  constructor(
    private readonly pool: pg.Pool,
    private readonly dependencies: (
      | {
          secrets: Pick<CredentialSecrets, "get">;
          crypto: ArtifactCrypto;
          backends: Pick<Backends, "read">;
        }
      | {
          state: FederatedApplicationState;
          federation: Pick<WorkloadFederation, "exchange">;
        }
    ) & {
      costs?: Pick<StackitApplicationCosts, "read">;
      now?: () => Date;
    },
  ) {}

  async tick() {
    // One instance per tick bounds external API use independently of workspace size.
    const lease = randomBytes(32).toString("base64url");
    const claimed = await this.pool.query<{ context: unknown }>(
      "federation" in this.dependencies
        ? "SELECT lzc_auth.federated_application_monitor_claim($1) AS context"
        : "SELECT lzc_auth.application_governance_monitor_claim($1) AS context",
      [lease],
    );
    if (!claimed.rows[0]?.context) return false;
    const context = contextSchema.parse(claimed.rows[0].context);
    const now = this.dependencies.now?.() ?? new Date();
    let project: {
      id: string;
      startedAt: string;
      lineage: string;
      serial: number;
    } | null = null;
    let status = "state-unavailable";
    const observations: ApplicationCostObservation[] = [];
    try {
      const stateKey = `applications/${context.tenantId}/${context.instanceId}/terraform.tfstate`;
      if (context.backendDescriptor.key !== stateKey)
        throw new Error("Invalid state binding");
      const deps = this.dependencies;
      const snapshot = await (async () => {
        if ("federation" in deps) {
          if (context.backendCiphertext !== null)
            throw new Error("Unverified federated observation");
          const value = await deps.state.transfer(
            {
              tenantId: context.tenantId,
              instanceId: context.instanceId,
              userId: context.operatorId,
              organizationId: context.organizationId,
              profileId: context.credentialProfileId,
              serviceAccount: context.serviceAccount,
              descriptor: context.backendDescriptor,
              operation: "plan",
            },
            randomUUID(),
            "read",
          );
          return value ? { bytes: Buffer.from(JSON.stringify(value)) } : null;
        }
        const backend = s3RunnerBackendSchema.parse({
          kind: "s3",
          descriptor: context.backendDescriptor,
          credentials: JSON.parse(
            deps.crypto
              .decrypt(
                Buffer.from(z.string().parse(context.backendCiphertext), "hex"),
                context.tenantId,
                context.backendId,
                `backend:${context.backendId}`,
              )
              .toString("utf8"),
          ),
        });
        return deps.backends.read(backend, stateKey);
      })();
      if (!snapshot) {
        status = "state-pending";
      } else {
        project = applicationGovernanceProject(
          snapshot.bytes,
          context.instanceId,
        );
        if (!project) {
          status = "state-pending";
        } else {
          if (
            (context.projectId && context.projectId !== project.id) ||
            (context.startedAt &&
              Date.parse(context.startedAt) !==
                Date.parse(project.startedAt)) ||
            (context.stateLineage &&
              context.stateLineage !== project.lineage) ||
            (context.stateSerial &&
              BigInt(context.stateSerial) > BigInt(project.serial))
          ) {
            project = null;
            status = "project-changed";
          } else {
            const authority = await (async () => {
              if ("federation" in deps)
                return {
                  exchange: () =>
                    deps.federation.exchange(context.tenantId, {
                      id: context.credentialProfileId,
                      serviceAccount: context.serviceAccount,
                    }),
                };
              const secret = await deps.secrets.get(
                { tenantId: context.tenantId, userId: context.operatorId },
                context.credentialProfileId,
              );
              return secret.version === context.credentialVersion &&
                secret.key.credentials.kid === context.credentialKeyId &&
                secret.key.credentials.iss === context.serviceAccount
                ? { key: secret.key }
                : undefined;
            })();
            if (!authority) {
              status = "credential-unavailable";
            } else {
              status = "observed";
              const through = applicationCostReportableThrough(
                now.toISOString(),
              );
              for (const period of ["monthly", "yearly", "total"] as const) {
                if (!context.policy.budgets[period]) continue;
                const window = applicationBudgetWindow(
                  period,
                  project.startedAt,
                  now.toISOString(),
                );
                const to = new Date(
                  Math.max(Date.parse(window.from), Date.parse(through)),
                ).toISOString();
                if (Date.parse(window.from) >= Date.parse(through)) {
                  observations.push({
                    period,
                    from: window.from,
                    to,
                    chargeCents: null,
                    observedAt: now.toISOString(),
                    coverage: "pending",
                  });
                  continue;
                }
                try {
                  const report = await (
                    this.dependencies.costs ?? new StackitApplicationCosts()
                  ).read({
                    ...authority,
                    organizationId: context.organizationId,
                    projectId: project.id,
                    from: window.from.slice(0, 10),
                    through: new Date(Date.parse(to) - 86_400_000)
                      .toISOString()
                      .slice(0, 10),
                  });
                  observations.push({
                    period,
                    from: window.from,
                    to,
                    chargeCents: report.chargeCents,
                    observedAt: report.observedAt,
                    coverage: "complete",
                  });
                } catch {
                  status = "cost-unavailable";
                  observations.push({
                    period,
                    from: window.from,
                    to,
                    chargeCents: null,
                    observedAt: now.toISOString(),
                    coverage: "unavailable",
                  });
                }
              }
            }
          }
        }
      }
    } catch {
      status = "state-unavailable";
    }
    // The database rechecks live authority, lease, policy generation and the exact
    // billing windows; a rotated/revoked credential cannot publish stale results.
    await this.pool.query(
      "SELECT lzc_auth.application_governance_monitor_result($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)",
      [
        context.instanceId,
        lease,
        context.revision,
        project?.id ?? null,
        project?.startedAt ?? null,
        project?.lineage ?? null,
        project?.serial ?? null,
        JSON.stringify(observations),
        status,
      ],
    );
    return true;
  }
}
