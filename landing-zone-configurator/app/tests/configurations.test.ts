import { randomUUID } from "node:crypto";
import {
  createEditorConfiguration,
  UnsupportedTemplateRevisionError,
} from "@lzc/domain";
import type pg from "pg";
import { expect, it, vi } from "vitest";
import { buildApp } from "../apps/api/src/app.js";
import type { AuthServices } from "../apps/api/src/auth/routes.js";
import type { Session } from "../apps/api/src/auth/store.js";
import { Configurations } from "../apps/api/src/configurations/service.js";

it("protects database configurations without requiring GitHub, rejects CSRF and identity injection", async () => {
  const session: Session = {
    id: randomUUID(),
    userId: randomUUID(),
    tenantId: randomUUID(),
    githubId: "",
    login: "alice",
    csrfToken: "a".repeat(43),
    expiresAt: new Date(Date.now() + 3600000),
  };
  const auth: AuthServices = {
    origin: "https://configurator.example",
    clientId: "",
    githubEnabled: false,
    primaryStackit: true,
    store: {
      resolveSession: vi.fn(async () => session),
      beginLogin: vi.fn(),
      consumeLogin: vi.fn(),
      createSession: vi.fn(),
      deleteSession: vi.fn(),
    },
    github: { authorize: vi.fn() },
    tokens: { put: vi.fn(), get: vi.fn(), remove: vi.fn() },
  };
  const configurations = {
    list: vi.fn(async () => []),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    forgetPreview: vi.fn(),
    forget: vi.fn(async () => {}),
    importPreview: vi.fn(async () => ({ issues: [] })),
  };
  const app = buildApp({ auth, configurations });
  const loggedFailure = vi.fn();
  app.addHook("onRequest", async (request) => {
    request.log.error = loggedFailure;
  });
  const headers = {
    cookie: `__Host-lzc-session=${"b".repeat(43)}`,
    origin: auth.origin,
    "x-lzc-csrf": session.csrfToken,
  };
  const draft = createEditorConfiguration("standalone", randomUUID());
  try {
    const previewInput = {
      content: 'company_name = "MCP"',
      format: "hcl",
      name: "Imported",
    };
    const previewUrl = "/api/v1/configurations/import/preview";
    for (const [requestHeaders, status] of [
      [{}, 401],
      [{ ...headers, origin: "https://attacker.example" }, 403],
      [{ ...headers, "x-lzc-csrf": "wrong" }, 403],
    ] as const) {
      expect(
        (
          await app.inject({
            method: "POST",
            url: previewUrl,
            headers: requestHeaders,
            payload: previewInput,
          })
        ).statusCode,
      ).toBe(status);
    }
    expect(configurations.importPreview).not.toHaveBeenCalled();
    expect(
      (
        await app.inject({
          method: "POST",
          url: previewUrl,
          headers,
          payload: { ...previewInput, tenantId: randomUUID() },
        })
      ).statusCode,
    ).toBe(400);
    const importResponse = await app.inject({
      method: "POST",
      url: previewUrl,
      headers,
      payload: previewInput,
    });
    expect(importResponse.statusCode).toBe(200);
    expect(importResponse.headers["cache-control"]).toBe("no-store");
    expect(configurations.importPreview).toHaveBeenCalledExactlyOnceWith(
      session,
      previewInput,
    );
    expect(configurations.create).not.toHaveBeenCalled();
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/configurations",
          payload: { draft },
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/configurations",
          headers: { ...headers, origin: "https://attacker.example" },
          payload: { draft },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/configurations",
          headers: { ...headers, "x-lzc-csrf": "wrong" },
          payload: { draft },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/configurations",
          headers,
          payload: { draft, tenantId: randomUUID() },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/configurations",
          headers,
          payload: { draft },
        })
      ).statusCode,
    ).toBe(201);
    expect(configurations.create).toHaveBeenCalledExactlyOnceWith(
      session,
      draft,
    );
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/api/v1/configurations",
          headers,
        })
      ).statusCode,
    ).toBe(200);
    const id = randomUUID();
    const url = `/api/v1/configurations/${id}`;
    configurations.get.mockRejectedValueOnce(
      new UnsupportedTemplateRevisionError(),
    );
    const unsupported = await app.inject({ method: "GET", url, headers });
    expect(unsupported.statusCode).toBe(409);
    expect(unsupported.json()).toEqual({
      error: "configuration_template_revision_unsupported",
    });
    expect(
      (
        await app.inject({
          method: "DELETE",
          url,
          headers: { ...headers, "x-lzc-csrf": "invalid" },
          payload: { revision: 1 },
        })
      ).statusCode,
    ).toBe(403);
    expect(configurations.remove).not.toHaveBeenCalled();
    for (const code of [
      "configuration_execution_active",
      "configuration_instance_exists",
    ]) {
      configurations.remove.mockRejectedValueOnce(
        Object.assign(new Error(code), { code: "55000" }),
      );
      const response = await app.inject({
        method: "DELETE",
        url,
        headers,
        payload: { revision: 1 },
      });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: code });
    }
    expect(
      (
        await app.inject({
          method: "DELETE",
          url,
          headers,
          payload: { revision: 0 },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: "DELETE",
          url,
          headers,
          payload: { revision: 1 },
        })
      ).statusCode,
    ).toBe(204);
    const preview = {
      configurationId: id,
      revision: 1,
      sha256: "a".repeat(64),
      counts: { "lzc.configurations": 1 },
    };
    configurations.forgetPreview.mockResolvedValue(preview);
    expect(
      (await app.inject({ method: "GET", url: url + "/forget?revision=1" }))
        .statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: "GET",
          url: url + "/forget?revision=1",
          headers,
        })
      ).json(),
    ).toEqual(preview);
    expect(configurations.forgetPreview).toHaveBeenCalledWith(session, id, 1);
    const confirmation = {
      revision: 1,
      sha256: preview.sha256,
      name: "Training",
      confirmLocalDeletion: true,
      confirmCloudUnchanged: true,
    };
    expect(
      (
        await app.inject({
          method: "POST",
          url: url + "/forget",
          headers: { ...headers, "x-lzc-csrf": "wrong" },
          payload: confirmation,
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: url + "/forget",
          headers,
          payload: { ...confirmation, confirmCloudUnchanged: false },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url: url + "/forget",
          headers,
          payload: { ...confirmation, tenantId: randomUUID() },
        })
      ).statusCode,
    ).toBe(400);
    expect(configurations.forget).not.toHaveBeenCalled();
    expect(
      (
        await app.inject({
          method: "POST",
          url: url + "/forget",
          headers,
          payload: confirmation,
        })
      ).statusCode,
    ).toBe(204);
    expect(configurations.forget).toHaveBeenCalledExactlyOnceWith(
      session,
      id,
      1,
      preview.sha256,
      "Training",
    );
    for (const [code, status, publicCode] of [
      ["23514", 500, "configuration_operation_failed"],
      ["57014", 504, "configuration_operation_timeout"],
      ["ECONNREFUSED", 503, "configuration_operation_unavailable"],
    ] as const) {
      loggedFailure.mockClear();
      const privateValue =
        "private-rsa-key-and-customer-state-must-never-be-logged";
      configurations.forget.mockRejectedValueOnce(
        Object.assign(new Error(privateValue), {
          code,
          schema: "lzc",
          table: "plan_runs",
          constraint: "execution_binding",
          detail: privateValue,
          hint: privateValue,
          where: privateValue,
          query: privateValue,
          parameters: [privateValue],
        }),
      );
      const failed = await app.inject({
        method: "POST",
        url: url + "/forget",
        headers,
        payload: confirmation,
      });
      expect(failed.statusCode).toBe(status);
      const body = failed.json();
      expect(body.error).toBe(publicCode);
      expect(body.diagnosticReference).toMatch(/^[a-f0-9-]{36}$/);
      expect(failed.headers["x-lzc-diagnostic-reference"]).toBe(
        body.diagnosticReference,
      );
      expect(loggedFailure).toHaveBeenCalledExactlyOnceWith(
        {
          event: "configuration_operation_failed",
          operation: "configuration.forget",
          diagnosticReference: body.diagnosticReference,
          sqlState: code === "ECONNREFUSED" ? undefined : code,
          schema: "lzc",
          table: "plan_runs",
          constraint: "execution_binding",
        },
        "Operation failed",
      );
      expect(JSON.stringify(loggedFailure.mock.calls)).not.toContain(
        privateValue,
      );
      expect(failed.body).not.toContain(privateValue);
      expect(failed.body).not.toContain("execution_binding");
    }
    session.tenantKind = "organisation";
    session.productRoles = ["application-owner"];
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/api/v1/configurations",
          headers,
        })
      ).statusCode,
    ).toBe(403);
  } finally {
    await app.close();
  }
});

it("validates drafts before database access and rolls back stale revision updates", async () => {
  const query = vi.fn(async (sql: string) => ({
    rows: sql.startsWith("SELECT id FROM") ? [{ id: randomUUID() }] : [],
    rowCount: sql.startsWith("SELECT id FROM") ? 1 : 0,
  }));
  const release = vi.fn();
  const pool = {
    connect: vi.fn(async () => ({ query, release })),
  } as unknown as pg.Pool;
  const service = new Configurations(pool);
  const session = {
    id: randomUUID(),
    userId: randomUUID(),
    tenantId: randomUUID(),
  } as Session;
  expect(() => service.create(session, {})).toThrow(
    "invalid_configuration_document",
  );
  expect(pool.connect).not.toHaveBeenCalled();
  const draft = createEditorConfiguration("standalone", randomUUID());
  await expect(
    service.update(session, randomUUID(), 1, draft),
  ).rejects.toMatchObject({ status: 409, code: "configuration_changed" });
  expect(query).toHaveBeenCalledWith("ROLLBACK");
  expect(release).toHaveBeenCalledWith(false);
});

it("opens a saved supported legacy template even when execution blocks deletion, without updating the row", async () => {
  const draft = createEditorConfiguration(
    "hub-and-spoke-firewall",
    randomUUID(),
  );
  draft.origin.sha256 =
    "79352e9384ddf09a38c6742a3be08c4030d57b047daafd62c883361cb3bf91f5";
  const row = {
    id: randomUUID(),
    name: draft.name,
    revision: 19,
    updated_at: new Date(),
    document: structuredClone(draft),
    deletion_blocker: "execution_active",
  };
  const query = vi.fn(async (sql: string) => ({
    rows: sql.startsWith("SELECT *,") ? [row] : [],
    rowCount: sql.startsWith("SELECT *,") ? 1 : 0,
  }));
  const release = vi.fn();
  const pool = {
    connect: vi.fn(async () => ({ query, release })),
  } as unknown as pg.Pool;
  const service = new Configurations(pool);
  const session = {
    id: randomUUID(),
    userId: randomUUID(),
    tenantId: randomUUID(),
  } as Session;
  const loaded = await service.get(session, row.id);
  expect(loaded.revision).toBe(19);
  expect(loaded.draft).toEqual(draft);
  expect(loaded.canDelete).toBe(false);
  expect(row.document).toEqual(draft);
  expect(
    query.mock.calls.some(([sql]) => /^\s*(UPDATE|INSERT|DELETE)\b/i.test(sql)),
  ).toBe(false);
  expect(query).toHaveBeenCalledWith("COMMIT");
  expect(release).toHaveBeenCalledWith(false);
});
