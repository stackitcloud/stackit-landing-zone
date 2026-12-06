import {
  applicationAuditReceipt,
  verifyFederatedPlan,
  verifyFederatedState,
} from "@lzc/contracts";
import { describe, expect, it, vi } from "vitest";
import {
  auditReplacement,
  openApplicationAudit,
} from "../apps/worker/src/application-audit.js";

const scope = {
  instance: "c9777149-3441-4eaa-ab62-cefe01ec087a",
  template: "0a3acc1b-3e52-4b13-b568-abafccd0654b",
  folder: "apps",
  region: "eu01" as const,
  router: "0595742a-d3eb-4835-9512-5980bde21009",
  routerProject: "aea8ca51-8fe1-4e09-a523-54b90fa134af",
};
const token = "8c315a0c-5f84-4651-9cce-b9f3ad7b873f",
  project = "bc99d2bb-21d1-40d2-8d81-39b212a10fab";
const routerPath = `/v1/projects/${scope.routerProject}/regions/eu01/telemetry-routers/${scope.router}/access-tokens`,
  linkPath = `/v1/projects/${project}/regions/eu01/telemetry-link`;
const name = scope.instance.replaceAll("-", ""),
  description = `Ingestion for Application ${scope.instance}`,
  secret = "synthetic-ingest-token";
const linkBody = {
  description: `Central audit routing for Application ${scope.instance}`,
  displayName: name,
  telemetryRouterId: scope.router,
  enabled: true,
};
const receipt = applicationAuditReceipt(scope.instance, token);
const routerType = "stackit_telemetryrouter_access_token",
  linkType = "stackit_telemetrylink";
describe("federated Application audit", () => {
  it("binds the write-only link to the issued token and drops secrets from every response", async () => {
    let received = "";
    const api = vi.fn<typeof fetch>(async (url, init) => {
      if (String(url).includes("?pageSize"))
        return Response.json({ accessTokens: [] });
      if (String(url).endsWith(routerPath))
        return Response.json({
          id: token,
          creatorId: scope.instance,
          displayName: name,
          description,
          status: "active",
          accessToken: secret,
        });
      if (String(url).startsWith("https://resource-manager."))
        return Response.json({
          projectId: project,
          parent: { containerId: scope.folder },
          labels: {
            lzc_instance: scope.instance,
            application_template: scope.template,
            managed_by: "landing-zone-configurator",
          },
        });
      received = JSON.parse(String(init?.body)).accessToken;
      return Response.json({
        ...linkBody,
        regionId: "eu01",
        createTime: "2026-01-01T10:00:00Z",
        id: project,
        status: "active",
        accessToken: secret,
      });
    });
    const adapter = await openApplicationAudit(scope, true, api);
    const send = (path: string, method: string, body: unknown) =>
      fetch(adapter.endpoint + path, {
        method,
        headers: { authorization: "Bearer synthetic", "if-none-match": "*" },
        body: JSON.stringify(body),
      });
    try {
      const response = await send(routerPath, "POST", {
        description,
        displayName: name,
        ttl: null,
      });
      expect(response.status).toBe(201);
      const text = await response.text();
      expect(text).not.toContain(secret);
      expect(JSON.parse(text).accessToken).toBe(receipt);
      expect(
        (
          await send(linkPath, "PUT", {
            ...linkBody,
            accessToken: scope.router,
          })
        ).status,
      ).toBe(409);
      const result = await send(linkPath, "PUT", {
        ...linkBody,
        accessToken: receipt,
      });
      expect(result.status).toBe(200);
      expect(await result.text()).not.toContain(secret);
      expect(received).toBe(secret);
      expect(
        (await send(linkPath, "PUT", { ...linkBody, accessToken: receipt }))
          .status,
      ).toBe(409);
    } finally {
      await adapter.close();
    }
  });
  it("never issues an audit token during planning", async () => {
    const api = vi.fn<typeof fetch>();
    const adapter = await openApplicationAudit(scope, false, api);
    try {
      expect(
        (
          await fetch(adapter.endpoint + routerPath, {
            method: "POST",
            headers: { authorization: "Bearer synthetic" },
          })
        ).status,
      ).toBe(403);
      expect(api).not.toHaveBeenCalled();
    } finally {
      await adapter.close();
    }
  });
  const provider = "registry.opentofu.org/stackitcloud/stackit";
  it.each([secret, applicationAuditReceipt(scope.template, token), ""])(
    "rejects usable or unrelated values in either state or plan",
    (value) => {
      const attributes = { access_token_id: token, access_token: value };
      for (const credential of [receipt, value]) {
        const attrs = { ...attributes, access_token: credential };
        const identity = { mode: "managed", type: routerType, name: "audit" };
        const state = () =>
          verifyFederatedState(
            {
              version: 4,
              outputs: {},
              resources: [
                {
                  ...identity,
                  provider: `provider["${provider}"]`,
                  instances: [{ index_key: 0, attributes: attrs }],
                },
              ],
            },
            scope.instance,
          );
        const plan = () =>
          verifyFederatedPlan(
            {
              resource_changes: [
                {
                  ...identity,
                  provider_name: provider,
                  index: 0,
                  address: routerType + ".audit[0]",
                  change: {
                    before: null,
                    after: attrs,
                    before_sensitive: false,
                    after_sensitive: { access_token: true },
                  },
                },
              ],
            },
            scope.instance,
          );
        for (const check of [state, plan]) {
          if (credential === receipt) expect(check).not.toThrow();
          else expect(check).toThrow();
        }
      }
    },
  );
  it.each([
    ["no-op", "create", routerType],
    ["create", "no-op", linkType],
    ["create", "create", undefined],
    ["delete", "delete", undefined],
  ])("replans partial pairs for explicit approval", (a, b, replace) => {
    const rows = [
      { address: routerType + ".audit[0]", change: { actions: [a] } },
      { address: linkType + ".audit[0]", change: { actions: [b] } },
    ];
    expect(auditReplacement({ resource_changes: rows })).toBe(
      replace ? replace + ".audit[0]" : undefined,
    );
  });
});
