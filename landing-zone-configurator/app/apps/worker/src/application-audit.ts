import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import {
  applicationAuditReceipt,
  applicationContractKeySchema,
} from "@lzc/contracts";
import { readNamedAuditTokens } from "@lzc/contracts/recovery";
import { z } from "zod";

export function applicationAuditScope(
  variables: unknown,
  instance: string,
  tenant: string,
) {
  const { application, platform_contract } = z
    .object({
      application: z.object({
        instance_id: z.literal(instance),
        tenant_id: z.literal(tenant),
        template_id: applicationContractKeySchema,
        target_key: z.string(),
      }),
      platform_contract: z.object({
        tenant_id: z.literal(tenant),
        targets: z.record(z.string(), z.unknown()),
      }),
    })
    .parse(variables);
  const target = z
    .object({
      region: z.enum(["eu01", "eu02"]),
      folder_id: z.string().min(1),
      audit_router: z
        .object({ project_id: z.uuid(), instance_id: z.uuid() })
        .nullish(),
    })
    .parse(platform_contract.targets[application.target_key]);
  if (!target.audit_router) return undefined;
  return {
    instance,
    template: application.template_id,
    folder: target.folder_id,
    region: target.region,
    router: target.audit_router.instance_id,
    routerProject: target.audit_router.project_id,
  };
}

type Scope = NonNullable<ReturnType<typeof applicationAuditScope>>;
class CloudStatus extends Error {
  constructor(readonly status: number) {
    super("Telemetry request failed");
  }
}

const tokenInfo = z.object({
  id: z.uuid(),
  creatorId: z.string(),
  displayName: z.string(),
  description: z.string().nullish(),
  status: z.string(),
  expirationTime: z.string().nullish(),
});
const linkInfo = z.object({
  id: z.string(),
  createTime: z.string(),
  displayName: z.string(),
  description: z.string().nullish(),
  enabled: z.boolean(),
  regionId: z.string(),
  status: z.string(),
  telemetryRouterId: z.uuid(),
});

const origins = {
  router: "https://telemetry-router.api.stackit.cloud",
  link: "https://telemetry-link.api.stackit.cloud",
  project: "https://resource-manager.api.stackit.cloud",
} as const;

function serviceUrl(
  service: keyof typeof origins,
  path: string,
  query?: URLSearchParams,
) {
  const url = new URL(origins[service]);
  url.pathname = path;
  if (query) url.search = query.toString();
  return url;
}

// The pinned provider's router resource retains the create response in state.
// Give it an ID receipt and pass the actual ingest credential directly to the
// matching link. The only destinations are these three STACKIT APIs.
export async function openApplicationAudit(
  scope: Scope,
  applying: boolean,
  request: typeof fetch = fetch,
) {
  const capability = randomUUID();
  const base = `/v1/projects/${scope.routerProject}/regions/${scope.region}/telemetry-routers/${scope.router}/access-tokens`;
  const name = scope.instance.replaceAll("-", "");
  let pending: { receipt: string; token: string } | undefined;
  const server = createServer(async (req, res) => {
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    try {
      const prefix = `/${capability}`;
      if (
        !req.url?.startsWith(prefix + "/") ||
        !req.headers.authorization?.startsWith("Bearer ")
      )
        throw new CloudStatus(403);
      const path = req.url.slice(prefix.length);
      const method = req.method ?? "";
      if (!applying && method !== "GET") throw new CloudStatus(403);
      const headers = {
        authorization: req.headers.authorization,
        "content-type": "application/json",
      };
      const cloud = async (
        url: URL,
        verb: string,
        body?: unknown,
        createOnly = false,
      ) => {
        const response = await request(url, {
          method: verb,
          headers: {
            ...headers,
            ...(createOnly ? { "if-none-match": "*" } : {}),
          },
          redirect: "error",
          signal: AbortSignal.timeout(20000),
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        if (!response.ok) {
          await response.body?.cancel();
          throw new CloudStatus(response.status);
        }
        if (verb === "DELETE" || response.status === 204) {
          await response.body?.cancel();
          return undefined;
        }
        return response.json();
      };
      let data = "";
      for await (const part of req) {
        data += part.toString();
        if (data.length > 8192) throw new CloudStatus(413);
      }
      const body: unknown = data ? JSON.parse(data) : undefined;
      if (path === base && method === "POST") {
        const payload = z
          .strictObject({
            displayName: z.literal(name),
            description: z.literal(
              `Ingestion for Application ${scope.instance}`,
            ),
            ttl: z.null().optional(),
          })
          .parse(body);
        if (pending) throw new CloudStatus(409);
        const existing = await readNamedAuditTokens(name, (query) =>
          cloud(serviceUrl("router", base, query), "GET"),
        );
        if (existing.length) throw new CloudStatus(409);
        const raw = await cloud(serviceUrl("router", base), method, payload);
        const info = tokenInfo.parse(raw);
        if (
          info.displayName !== name ||
          info.description !== payload.description
        )
          throw new CloudStatus(409);
        const receipt = applicationAuditReceipt(scope.instance, info.id);
        pending = {
          receipt,
          token: z.object({ accessToken: z.string().min(1) }).parse(raw)
            .accessToken,
        };
        send(201, { ...info, accessToken: receipt });
        return;
      }
      if (path.startsWith(base + "/") && ["GET", "DELETE"].includes(method)) {
        const id = z.uuid().parse(path.slice(base.length + 1));
        const url = serviceUrl("router", `${base}/${encodeURIComponent(id)}`);
        const info = tokenInfo.parse(await cloud(url, "GET"));
        if (
          info.id !== id ||
          info.displayName !== name ||
          info.description !== `Ingestion for Application ${scope.instance}`
        )
          throw new CloudStatus(409);
        if (method === "DELETE") {
          await cloud(url, method);
          send(204);
        } else send(200, info);
        return;
      }
      const parts = path.split("/");
      const project = z.uuid().parse(parts[3]);
      if (
        path !==
          `/v1/projects/${project}/regions/${scope.region}/telemetry-link` ||
        !["GET", "PUT", "DELETE", "PATCH"].includes(method)
      )
        throw new CloudStatus(403);
      const projectInfo = z.object({
        projectId: z.literal(project),
        parent: z.object({ containerId: z.literal(scope.folder) }),
        labels: z.object({
          lzc_instance: z.literal(scope.instance),
          application_template: z.literal(scope.template),
          managed_by: z.literal("landing-zone-configurator"),
        }),
      });
      projectInfo.parse(
        await cloud(
          serviceUrl("project", `/v2/projects/${encodeURIComponent(project)}`),
          "GET",
        ),
      );
      const url = serviceUrl(
        "link",
        `/v1/projects/${encodeURIComponent(project)}/regions/${scope.region}/telemetry-link`,
      );
      const owned = async () => {
        const info = linkInfo.parse(await cloud(url, "GET"));
        if (
          info.displayName !== name ||
          info.telemetryRouterId !== scope.router
        )
          throw new CloudStatus(409);
        return info;
      };
      if (method === "GET") {
        send(200, await owned());
        return;
      }
      if (method === "DELETE") {
        await owned();
        await cloud(url, "DELETE");
        send(204);
        return;
      }
      const common = {
        displayName: z.literal(name),
        description: z.literal(
          `Central audit routing for Application ${scope.instance}`,
        ),
        telemetryRouterId: z.literal(scope.router),
        enabled: z.boolean(),
      };
      if (method === "PATCH") {
        await owned();
        const payload = z.strictObject(common).partial().parse(body);
        send(200, linkInfo.parse(await cloud(url, method, payload)));
        return;
      }
      const payload = z
        .strictObject({ ...common, accessToken: z.string() })
        .parse(body);
      if (
        req.headers["if-none-match"] !== "*" ||
        !pending ||
        payload.accessToken !== pending.receipt
      )
        throw new CloudStatus(409);
      const info = linkInfo.parse(
        await cloud(
          url,
          method,
          { ...payload, accessToken: pending.token },
          true,
        ),
      );
      pending = undefined;
      send(200, info);
    } catch (error) {
      send(error instanceof CloudStatus ? error.status : 502, {
        message: "Application audit request could not be completed",
      });
    }
  });
  await new Promise<void>((ok, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", ok);
  });
  return {
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/${capability}`,
    async close() {
      pending = undefined;
      const closing = new Promise<void>((ok) => server.close(() => ok()));
      server.closeAllConnections();
      await closing;
    },
  };
}

// A token secret cannot be fetched again after the issuing Apply exits. If a
// refresh finds just one side of the pair, show its replacement for approval.
export function auditReplacement(plan: unknown) {
  const change = z.object({
    address: z.string(),
    change: z.object({ actions: z.array(z.string()) }),
  });
  const rows = z
    .object({ resource_changes: z.array(change) })
    .parse(plan).resource_changes;
  const token = "stackit_telemetryrouter_access_token.audit[0]";
  const link = "stackit_telemetrylink.audit[0]";
  const actions = (address: string) =>
    rows.find((r) => r.address === address)?.change.actions;
  const tokenActions = actions(token),
    linkActions = actions(link);
  if (!tokenActions || !linkActions) return undefined;
  if (linkActions.includes("create") && !tokenActions.includes("create"))
    return token;
  if (tokenActions.includes("create") && !linkActions.includes("create"))
    return link;
  return undefined;
}

export async function writeApplicationFederationConfiguration(
  work: string,
  audit: boolean,
) {
  // OpenTofu override files can only modify declarations from primary files.
  if (audit)
    await writeFile(
      resolve(work, "lzc_audit_endpoint.tf.json"),
      JSON.stringify({
        variable: { lzc_audit_endpoint: { type: "string", ephemeral: true } },
      }),
      { flag: "wx", mode: 0o600 },
    );
  await writeFile(
    resolve(work, "lzc_federation_override.tf.json"),
    JSON.stringify({
      module: { application: { provision_static_credentials: false } },
      ...(audit
        ? {
            provider: {
              stackit: {
                telemetryrouter_custom_endpoint: "${var.lzc_audit_endpoint}",
                telemetrylink_custom_endpoint: "${var.lzc_audit_endpoint}",
              },
            },
            resource: {
              stackit_telemetrylink: {
                audit: {
                  access_token: null,
                  access_token_wo:
                    "${stackit_telemetryrouter_access_token.audit[0].access_token}",
                  access_token_wo_version: 1,
                },
              },
            },
          }
        : {}),
    }),
    { flag: "wx", mode: 0o600 },
  );
}
