import { z } from "zod";
import { readNamedAuditTokens } from "./audit-tokens.js";
import {
  parseServiceAccountKey,
  type ServiceAccountKey,
  serviceAccountTokenEndpoints,
  signedAssertion,
} from "./service-account.js";

const uuid = z.uuid(),
  text = z.string().min(1).max(256);
const parent = z.object({
  id: uuid,
  containerId: text,
  type: z.enum(["ORGANIZATION", "FOLDER", "PROJECT"]),
});
const project = z.object({
  projectId: uuid,
  containerId: text,
  parent,
  lifecycleState: z.string().min(1),
  labels: z.record(z.string(), z.unknown()).nullish(),
});
const folder = z.object({ folderId: uuid, containerId: text, parent });
export class RetirementCloudError extends Error {
  constructor(
    readonly code:
      | "retirement_cloud_unavailable"
      | "retirement_cloud_access_unverified"
      | "retirement_control_inside_target"
      | "retirement_cleanup_identity_unverified"
      | "retirement_foreign_child"
      | "retirement_cloud_inventory_incomplete",
    readonly status?: number,
  ) {
    super(code);
  }
}
/** Constructed by the authorized profile store. The callback never crosses a broker boundary. */
export type FederatedRetirementIdentity = {
  profileId: string;
  serviceAccount: string;
  exchange: () => Promise<string | null>;
};
type RetirementIdentity = ServiceAccountKey | FederatedRetirementIdentity;
const accountEmail = (identity: RetirementIdentity) =>
  "exchange" in identity ? identity.serviceAccount : identity.credentials.iss;

function matchesAccount(
  identity: RetirementIdentity,
  account: { id: string; email: string },
) {
  return (
    account.email === accountEmail(identity) &&
    ("exchange" in identity || account.id === identity.credentials.sub)
  );
}
/** Fixed STACKIT read APIs only. A 403/404 is an observation failure, never a purge receipt. */
export class StackitRetirementCloud {
  constructor(private readonly request: typeof fetch = fetch) {}
  private async json(
    url: string,
    init: RequestInit,
    deadline: number,
  ): Promise<unknown> {
    if (Date.now() >= deadline)
      throw new RetirementCloudError("retirement_cloud_inventory_incomplete");
    const response = await this.request(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(
        Math.max(1, Math.min(10000, deadline - Date.now())),
      ),
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new RetirementCloudError(
        [401, 403, 404].includes(response.status)
          ? "retirement_cloud_access_unverified"
          : "retirement_cloud_unavailable",
        response.status,
      );
    }
    const reader = response.body.getReader(),
      parts: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 4 * 1024 * 1024)
          throw new RetirementCloudError(
            "retirement_cloud_inventory_incomplete",
          );
        parts.push(value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  }
  private async keyToken(raw: ServiceAccountKey, deadline: number) {
    const key = parseServiceAccountKey(raw);
    const token = z
      .object({
        access_token: z.string().min(1).max(32768),
        token_type: z.string().refine((v) => v.toLowerCase() === "bearer"),
      })
      .parse(
        await this.json(
          key.credentials.tokenEndpoint ??
            serviceAccountTokenEndpoints[key.credentials.aud],
          {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
              assertion: signedAssertion(key),
            }).toString(),
          },
          deadline,
        ),
      );
    return token.access_token;
  }
  private async authenticated(raw: RetirementIdentity, deadline: number) {
    const accessToken =
      "exchange" in raw
        ? await raw.exchange()
        : await this.keyToken(raw, deadline);
    if (!accessToken)
      throw new RetirementCloudError("retirement_cloud_access_unverified");
    const get = (
      path: string,
      service:
        | "resource-manager"
        | "service-account"
        | "telemetry-router"
        | "telemetry-link"
        | "authorization" = "resource-manager",
    ) =>
      this.json(
        `https://${service}.api.stackit.cloud${path}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${accessToken}` },
        },
        deadline,
      );
    // Token claims guide discovery only. Fixed read APIs independently prove
    // the account identity, project ownership and organization before use.
    let projectIdHint: string | undefined;
    try {
      const parts = accessToken.split(".");
      if (parts.length === 3) {
        const claims = z
          .object({ "stackit/project/project.id": uuid.optional() })
          .safeParse(
            JSON.parse(
              Buffer.from(parts[1] ?? "", "base64url").toString("utf8"),
            ),
          );
        if (claims.success)
          projectIdHint = claims.data["stackit/project/project.id"];
      }
    } catch {
      /* Opaque tokens fall back to bounded API discovery. */
    }
    return Object.assign(get, { projectIdHint });
  }
  async verifyApplicationAuditBinding(
    input: {
      projectId: string;
      routerId: string;
      routerProjectId: string;
      tokenId: string;
      region: string;
      name: string;
    },
    raw: RetirementIdentity,
  ) {
    const b = z
      .object({
        projectId: uuid,
        routerId: uuid,
        routerProjectId: uuid,
        tokenId: uuid,
        region: z.enum(["eu01", "eu02"]),
        name: z.string().regex(/^[0-9a-f]{32}$/),
      })
      .parse(input);
    const get = await this.authenticated(raw, Date.now() + 30_000);
    const [link, tokens] = await Promise.all([
      get(
        `/v1/projects/${b.projectId}/regions/${b.region}/telemetry-link`,
        "telemetry-link",
      ),
      readNamedAuditTokens(b.name, (query) =>
        get(
          `/v1/projects/${b.routerProjectId}/regions/${b.region}/telemetry-routers/${b.routerId}/access-tokens?${query}`,
          "telemetry-router",
        ),
      ),
    ]);
    if (
      !z
        .object({
          displayName: z.literal(b.name),
          telemetryRouterId: z.literal(b.routerId),
          regionId: z.literal(b.region),
        })
        .safeParse(link).success ||
      tokens.length !== 1 ||
      tokens[0]?.id !== b.tokenId
    )
      throw new RetirementCloudError("retirement_foreign_child");
  }
  private async verifiedProject(
    get: (path: string) => Promise<unknown>,
    organizationId: string,
    id: string,
  ) {
    const home = project
      .extend({ name: z.string().min(1).max(256).nullish() })
      .parse(await get(`/v2/projects/${id}`));
    if (home.projectId !== id || home.lifecycleState !== "ACTIVE")
      throw new RetirementCloudError("retirement_cleanup_identity_unverified");
    let ancestor = home.parent;
    const seen = new Set<string>();
    for (let depth = 0; depth < 64; depth++) {
      if (ancestor.type === "ORGANIZATION") {
        if (ancestor.id !== organizationId) break;
        return { projectId: id, name: home.name ?? id };
      }
      if (ancestor.type !== "FOLDER" || seen.has(ancestor.id)) break;
      seen.add(ancestor.id);
      const parentFolder = folder.parse(
        await get(`/v2/folders/${ancestor.id}`),
      );
      if (
        parentFolder.folderId !== ancestor.id ||
        parentFolder.containerId !== ancestor.containerId
      )
        break;
      ancestor = parentFolder.parent;
    }
    throw new RetirementCloudError("retirement_cleanup_identity_unverified");
  }
  async stateProject(
    organizationId: string,
    projectId: string,
    identity: FederatedRetirementIdentity,
  ) {
    const get = await this.authenticated(identity, Date.now() + 60000);
    return this.verifiedProject(
      get,
      uuid.parse(organizationId),
      uuid.parse(projectId),
    );
  }
  async homeProject(
    input: { organizationId: string; projectIdHint?: string },
    raw: RetirementIdentity,
  ) {
    const organizationId = uuid.parse(input.organizationId);
    const deadline = Date.now() + 60000,
      get = await this.authenticated(raw, deadline);
    const accountSchema = z.object({
      id: uuid,
      email: z.email(),
      projectId: uuid,
    });
    const accounts = async (id: string) => {
      const result = z
        .object({ items: z.array(accountSchema).max(10000) })
        .parse(
          await get(`/v2/projects/${id}/service-accounts`, "service-account"),
        );
      const matches = result.items.filter((a) => matchesAccount(raw, a));
      if (matches.length > 1 || matches.some((a) => a.projectId !== id))
        throw new RetirementCloudError(
          "retirement_cleanup_identity_unverified",
        );
      return matches.length === 1;
    };
    const verified = (id: string) =>
      this.verifiedProject(get, organizationId, id);
    const hints = [
      ...new Set(
        [
          "projectId" in raw ? raw.projectId : undefined,
          get.projectIdHint,
          input.projectIdHint,
        ].filter((v): v is string => !!v),
      ),
    ];
    for (const hint of hints) {
      uuid.parse(hint);
      try {
        if (await accounts(hint)) return verified(hint);
      } catch (error) {
        if (
          !(error instanceof RetirementCloudError) ||
          ![403, 404].includes(error.status ?? 0)
        )
          throw error;
      }
    }
    // Legacy stored profiles lack the key's optional projectId. Discover only
    // projects visible to this account; no names or key strings are guessed.
    const seen = new Set<string>();
    for (let offset = 0; offset < 10000; ) {
      const query = new URLSearchParams({
        member: accountEmail(raw),
        limit: "100",
        offset: String(offset),
      });
      const page = z
        .object({
          items: z.array(project).max(100),
          limit: z.number().int().positive().max(100),
          offset: z.number().int().nonnegative(),
        })
        .parse(await get(`/v2/projects?${query}`));
      if (
        page.offset !== offset ||
        page.items.length > page.limit ||
        page.items.some((p) => seen.has(p.projectId)) ||
        new Set(page.items.map((p) => p.projectId)).size !== page.items.length
      )
        throw new RetirementCloudError("retirement_cloud_inventory_incomplete");
      for (const item of page.items) seen.add(item.projectId);
      for (let first = 0; first < page.items.length; first += 4) {
        const matches = await Promise.all(
          page.items.slice(first, first + 4).map(async (p) => {
            try {
              return (await accounts(p.projectId)) ? p.projectId : null;
            } catch (error) {
              if (
                error instanceof RetirementCloudError &&
                [403, 404].includes(error.status ?? 0)
              )
                return null;
              throw error;
            }
          }),
        );
        const found = matches.filter((v): v is string => v !== null);
        if (found.length > 1)
          throw new RetirementCloudError(
            "retirement_cleanup_identity_unverified",
          );
        if (found[0] !== undefined) return verified(found[0]);
      }
      if (page.items.length < page.limit) break;
      offset += page.items.length;
    }
    throw new RetirementCloudError("retirement_cleanup_identity_unverified");
  }
  async control(
    input: {
      organizationId: string;
      cleanupProjectId: string;
      controlProjectIds: string[];
      targetProjectIds: string[];
      targetFolderIds: string[];
    },
    raw: RetirementIdentity,
  ) {
    const value = z
      .strictObject({
        organizationId: uuid,
        cleanupProjectId: uuid,
        controlProjectIds: z.array(uuid).min(1).max(32),
        targetProjectIds: z.array(uuid).max(2000),
        targetFolderIds: z.array(uuid).max(1000),
      })
      .parse(input);
    const targets = new Set(value.targetProjectIds),
      folders = new Set(value.targetFolderIds);
    const controls = [
      ...new Set([value.cleanupProjectId, ...value.controlProjectIds]),
    ];
    if (controls.some((id) => targets.has(id)))
      throw new RetirementCloudError("retirement_control_inside_target");
    const deadline = Date.now() + 60000,
      get = await this.authenticated(raw, deadline);
    const org = z
      .object({ organizationId: uuid, lifecycleState: z.literal("ACTIVE") })
      .parse(await get(`/v2/organizations/${value.organizationId}`));
    if (org.organizationId !== value.organizationId)
      throw new RetirementCloudError("retirement_cloud_access_unverified");
    // Operator projects are trusted deployment bindings. A customer's cleanup
    // key must neither need nor receive access to the SaaS operator organization.
    // Their immutable IDs are excluded above; verify only the customer's own
    // surviving cleanup home and its ancestry using that customer's credentials.
    for (const id of [value.cleanupProjectId]) {
      const control = project.parse(await get(`/v2/projects/${id}`));
      if (control.projectId !== id || control.lifecycleState !== "ACTIVE")
        throw new RetirementCloudError("retirement_cloud_access_unverified");
      let ancestor = control.parent;
      const visited = new Set<string>();
      let verified = false;
      for (let depth = 0; depth < 64; depth++) {
        if (ancestor.type === "ORGANIZATION") {
          verified = ancestor.id === value.organizationId;
          break;
        }
        if (ancestor.type !== "FOLDER" || visited.has(ancestor.id)) break;
        visited.add(ancestor.id);
        if (folders.has(ancestor.id))
          throw new RetirementCloudError("retirement_control_inside_target");
        const scope = folder.parse(await get(`/v2/folders/${ancestor.id}`));
        if (
          scope.folderId !== ancestor.id ||
          scope.containerId !== ancestor.containerId
        )
          break;
        ancestor = scope.parent;
      }
      if (!verified)
        throw new RetirementCloudError("retirement_cloud_access_unverified");
    }
    const accounts = z
      .object({
        items: z
          .array(z.object({ id: uuid, email: z.email(), projectId: uuid }))
          .max(10000),
      })
      .parse(
        await get(
          `/v2/projects/${value.cleanupProjectId}/service-accounts`,
          "service-account",
        ),
      );
    const matching = accounts.items.filter(
      (a) => matchesAccount(raw, a) && a.projectId === value.cleanupProjectId,
    );
    if (matching.length !== 1)
      throw new RetirementCloudError("retirement_cleanup_identity_unverified");
    return {
      organizationId: value.organizationId,
      cleanupProjectId: value.cleanupProjectId,
      controlProjectIds: controls,
      controlProjectProof: "operator-deployment-binding" as const,
      cleanupSubject: matching[0]!.id,
      cleanupKeyId:
        "exchange" in raw
          ? "wif:" + uuid.parse(raw.profileId)
          : raw.credentials.kid,
      checkedAt: new Date().toISOString(),
    };
  }
  async targets(
    input: {
      organizationId: string;
      projectIds: string[];
      folderIds: string[];
      retainedParents?: Record<string, string>;
    },
    raw: RetirementIdentity,
  ) {
    const value = z
      .strictObject({
        organizationId: uuid,
        projectIds: z.array(uuid).max(2000),
        folderIds: z.array(uuid).max(1000),
        retainedParents: z.record(uuid, text).optional(),
      })
      .parse(input);
    const deadline = Date.now() + 60000,
      get = await this.authenticated(raw, deadline);
    const parents = new Map<string, string>();
    for (const id of value.folderIds) {
      const item = folder.parse(await get(`/v2/folders/${id}`));
      if (
        item.folderId !== id ||
        item.parent.type !== "ORGANIZATION" ||
        item.parent.id !== value.organizationId
      )
        throw new RetirementCloudError("retirement_cloud_access_unverified");
      parents.set(item.folderId, item.containerId);
    }
    for (const id of value.projectIds) {
      const item = project.parse(await get(`/v2/projects/${id}`));
      const retainedParent = value.retainedParents?.[id];
      if (retainedParent !== undefined) {
        if (
          item.projectId !== id ||
          item.lifecycleState !== "ACTIVE" ||
          item.parent.type !== "FOLDER" ||
          (item.parent.id !== retainedParent &&
            item.parent.containerId !== retainedParent)
        )
          throw new RetirementCloudError("retirement_cloud_access_unverified");
        const owner = folder.parse(await get(`/v2/folders/${item.parent.id}`));
        if (
          owner.folderId !== item.parent.id ||
          owner.containerId !== item.parent.containerId ||
          owner.parent.type !== "ORGANIZATION" ||
          owner.parent.id !== value.organizationId
        )
          throw new RetirementCloudError("retirement_cloud_access_unverified");
        continue;
      }
      if (
        item.projectId !== id ||
        item.lifecycleState !== "ACTIVE" ||
        !(
          item.parent.type === "FOLDER" &&
          parents.get(item.parent.id) === item.parent.containerId
        )
      )
        throw new RetirementCloudError("retirement_cloud_access_unverified");
    }
    return {
      organizationId: value.organizationId,
      projectIds: value.projectIds,
      folderIds: value.folderIds,
      checkedAt: new Date().toISOString(),
    };
  }
  async projectComplianceLock(
    projectId: string,
    region: string,
    identity: RetirementIdentity,
  ) {
    uuid.parse(projectId);
    z.enum(["eu01", "eu02"]).parse(region);
    const deadline = Date.now() + 60000;
    const token =
      "exchange" in identity
        ? await identity.exchange()
        : await this.keyToken(identity, deadline);
    if (!token)
      throw new RetirementCloudError("retirement_cloud_access_unverified");
    // Only the documented absence response is permission to proceed.
    try {
      const result = await this.json(
        `https://object-storage.api.${region}.stackit.cloud/v1/project/${projectId}/compliance-lock`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
        },
        deadline,
      );
      if (z.object({ project: uuid }).parse(result).project !== projectId)
        throw new RetirementCloudError("retirement_cloud_access_unverified");
      return true;
    } catch (error) {
      if (error instanceof RetirementCloudError && error.status === 404)
        return false;
      throw error;
    }
  }

  async projectDeletion(
    input: {
      organizationId: string;
      projectId: string;
      retainedParent: string;
    },
    raw: RetirementIdentity,
  ) {
    const value = z
      .strictObject({
        organizationId: uuid,
        projectId: uuid,
        retainedParent: text,
      })
      .parse(input);
    const get = await this.authenticated(raw, Date.now() + 60_000);
    const organization = z
      .object({
        organizationId: uuid,
        containerId: text.optional(),
        lifecycleState: z.literal("ACTIVE"),
      })
      .parse(await get(`/v2/organizations/${value.organizationId}`));
    if (organization.organizationId !== value.organizationId)
      throw new RetirementCloudError("retirement_cloud_access_unverified");
    const resource = organization.containerId ?? organization.organizationId;
    const permissionQuery = new URLSearchParams({
      resourceType: "organization",
      resource,
    });
    const permissions = z
      .object({
        items: z
          .array(
            z.object({
              resourceId: text,
              resourceType: z.literal("organization"),
              permissions: z.array(z.object({ name: text })).max(4096),
            }),
          )
          .length(1),
      })
      .parse(
        await get(
          `/v2/users/${encodeURIComponent(accountEmail(raw))}/permissions?${permissionQuery}`,
          "authorization",
        ),
      );
    const roles = z
      .object({
        resourceId: text,
        resourceType: z.literal("organization"),
        roles: z
          .array(
            z.object({
              name: text,
              permissions: z.array(z.object({ name: text })).max(4096),
            }),
          )
          .max(128),
      })
      .parse(
        await get(
          `/v2/organization/${encodeURIComponent(resource)}/roles`,
          "authorization",
        ),
      );
    const owners = roles.roles.filter((role) => role.name === "owner");
    const effective = permissions.items[0];
    if (
      roles.resourceId !== resource ||
      effective?.resourceId !== resource ||
      owners.length !== 1 ||
      !owners[0]?.permissions.length ||
      !owners[0].permissions.every((permission) =>
        effective.permissions.some((item) => item.name === permission.name),
      )
    )
      throw new RetirementCloudError("retirement_cloud_access_unverified");
    const owner = folder.parse(
      await get(`/v2/folders/${encodeURIComponent(value.retainedParent)}`),
    );
    if (
      owner.folderId !== value.retainedParent &&
      owner.containerId !== value.retainedParent
    )
      throw new RetirementCloudError("retirement_cloud_access_unverified");
    let ancestor = owner.parent;
    const visited = new Set([owner.folderId]);
    for (let depth = 0; ancestor.type === "FOLDER" && depth < 64; depth++) {
      if (visited.has(ancestor.id))
        throw new RetirementCloudError("retirement_cloud_access_unverified");
      visited.add(ancestor.id);
      const current = folder.parse(await get(`/v2/folders/${ancestor.id}`));
      if (
        current.folderId !== ancestor.id ||
        current.containerId !== ancestor.containerId
      )
        throw new RetirementCloudError("retirement_cloud_access_unverified");
      ancestor = current.parent;
    }
    if (
      ancestor.type !== "ORGANIZATION" ||
      ancestor.id !== value.organizationId
    )
      throw new RetirementCloudError("retirement_cloud_access_unverified");
    let item: z.infer<typeof project> | null = null;
    let missing = false;
    try {
      item = project.parse(await get(`/v2/projects/${value.projectId}`));
    } catch (error) {
      if (
        !(error instanceof RetirementCloudError) ||
        ![403, 404].includes(error.status ?? 0)
      )
        throw error;
      missing = error.status === 404;
    }
    let proofKind: "project-marker" | "owner-parent-absence" = "project-marker";
    if (!item) {
      const query = new URLSearchParams({
        containerParentId: owner.folderId,
        containerIds: value.projectId,
        offset: "0",
        limit: "100",
      });
      const listed = z
        .object({
          items: z.array(project).max(1),
          offset: z.literal(0),
          limit: z.number().int().min(1).max(100),
        })
        .parse(await get(`/v2/projects?${query}`));
      item = listed.items[0] ?? null;
      if (!item) {
        // Composite proof: fresh full organization ownership, the exact retained
        // parent, successful exact enumeration AND a specific 404. A 403 alone,
        // a filtered list or the provider's successful waiter is not evidence.
        if (!missing)
          throw new RetirementCloudError("retirement_cloud_access_unverified");
        proofKind = "owner-parent-absence";
      }
    }
    if (
      item &&
      (item.projectId !== value.projectId ||
        item.parent.type !== "FOLDER" ||
        item.parent.id !== owner.folderId ||
        item.parent.containerId !== owner.containerId ||
        !["DELETING", "DELETED"].includes(item.lifecycleState))
    )
      throw new RetirementCloudError("retirement_cloud_access_unverified");
    return {
      organizationId: value.organizationId,
      projectId: value.projectId,
      proofKind,
      lifecycleState: (item?.lifecycleState ?? "DELETED") as
        | "DELETING"
        | "DELETED",
      parentFolderId: owner.folderId,
      checkedAt: new Date().toISOString(),
    };
  }

  async folderChildren(
    input: {
      organizationId: string;
      folderId: string;
      projectIds: string[];
      destroyedParents?: Record<string, string>;
      pendingChildren?: Record<string, string>;
    },
    raw: RetirementIdentity,
  ) {
    const value = z
      .strictObject({
        organizationId: uuid,
        folderId: uuid,
        projectIds: z.array(uuid).max(2000),
        destroyedParents: z.record(uuid, text).optional(),
        pendingChildren: z.record(uuid, uuid).optional(),
      })
      .parse(input);
    const deadline = Date.now() + 60000,
      get = await this.authenticated(raw, deadline);
    const org = z
      .object({ organizationId: uuid, lifecycleState: z.literal("ACTIVE") })
      .parse(await get(`/v2/organizations/${value.organizationId}`));
    if (org.organizationId !== value.organizationId)
      throw new RetirementCloudError("retirement_cloud_access_unverified");
    const scope = folder.parse(await get(`/v2/folders/${value.folderId}`));
    if (
      scope.folderId !== value.folderId ||
      scope.parent.type !== "ORGANIZATION" ||
      scope.parent.id !== value.organizationId
    )
      throw new RetirementCloudError("retirement_cloud_access_unverified");
    const known = new Set(value.projectIds),
      seen = new Set<string>();
    const projects: {
      projectId: string;
      lifecycleState: string;
      destroyedInstanceId?: string;
    }[] = [];
    const observed = new Set<string>();
    for (let offset = 0; offset < 10000; ) {
      const query = new URLSearchParams({
        containerParentId: scope.containerId,
        limit: "100",
        offset: String(offset),
      });
      const page = z
        .object({
          items: z.array(project).max(100),
          limit: z.number().int().positive().max(100),
          offset: z.number().int().nonnegative(),
        })
        .parse(await get(`/v2/projects?${query}`));
      if (page.offset !== offset || page.items.length > page.limit)
        throw new RetirementCloudError("retirement_cloud_inventory_incomplete");
      for (const child of page.items) {
        if (
          child.parent.id !== scope.folderId ||
          child.parent.containerId !== scope.containerId ||
          child.parent.type !== "FOLDER" ||
          seen.has(child.projectId)
        )
          throw new RetirementCloudError(
            "retirement_cloud_inventory_incomplete",
          );
        let destroyedInstanceId: string | undefined;
        if (!known.has(child.projectId)) {
          // A tombstone never extends the set of projects we may mutate.
          const instance = child.labels?.lzc_instance;
          const expected =
            typeof instance === "string"
              ? value.destroyedParents?.[instance]
              : undefined;
          if (
            child.lifecycleState !== "DELETING" ||
            typeof instance !== "string" ||
            child.labels?.application_instance !== instance ||
            child.labels?.managed_by !== "landing-zone-configurator" ||
            (expected !== scope.folderId && expected !== scope.containerId) ||
            observed.has(instance) ||
            (value.pendingChildren &&
              value.pendingChildren[instance] !== child.projectId)
          )
            throw new RetirementCloudError("retirement_foreign_child");
          observed.add(instance);
          destroyedInstanceId = instance;
        }
        seen.add(child.projectId);
        projects.push({
          projectId: child.projectId,
          lifecycleState: child.lifecycleState,
          ...(destroyedInstanceId ? { destroyedInstanceId } : {}),
        });
      }
      if (page.items.length < page.limit)
        return {
          folderId: scope.folderId,
          containerId: scope.containerId,
          projects,
          checkedAt: new Date().toISOString(),
          purgeConfirmed: false as const,
        };
      offset += page.items.length;
    }
    throw new RetirementCloudError("retirement_cloud_inventory_incomplete");
  }
}
