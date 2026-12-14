import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../apps/api/src/app.js";
import type { AuthServices } from "../apps/api/src/auth/routes.js";
import { privateSkeCheck } from "../apps/api/src/plans/private-ske.js";

const binding = {
  workspace: crypto.randomUUID(),
  host: "fixture.git.onstackit.cloud",
  repository: "team/probe",
  repositoryId: 7,
  commit: "a".repeat(40),
};
const workflow = readFileSync(
  new URL("../../../private-runner/ske/qualification.yml", import.meta.url),
).toString("base64");
function fixture(change = "") {
  let correlation = "";
  const request = vi.fn(
    async (url: RequestInfo | URL, options?: RequestInit) => {
      expect(options?.redirect).toBe("error");
      const path = String(url).split("/team/probe")[1];
      if (!path)
        return Response.json({
          id: 7,
          private: change !== "public",
          full_name: binding.repository,
          has_actions: true,
        });
      if (path.includes("/contents/"))
        return Response.json({
          type: "file",
          encoding: "base64",
          content: change === "modified" ? "abcd" : workflow,
        });
      if (path.endsWith("dispatches")) {
        const body = JSON.parse(String(options?.body));
        expect(body).toEqual({
          ref: binding.commit,
          inputs: { request: expect.any(String) },
        });
        correlation = body.inputs.request;
        return new Response(null, { status: 204 });
      }
      if (path.endsWith("/runs")) {
        const run = {
          repository: { id: 7 },
          id: 8,
          commit_sha: binding.commit,
          trigger_event: "workflow_dispatch",
          workflow_id: "qualification.yml",
          status: "success",
          event_payload: JSON.stringify({ inputs: { request: correlation } }),
        };
        return Response.json({
          workflow_runs: [
            { ...run, id: 10, commit_sha: "b".repeat(40) },
            { ...run, id: 9, event_payload: "{}" },
            run,
            ...(change === "duplicate" ? [run] : []),
          ],
        });
      }
      expect(path).toBe("/actions/runs/8/jobs");
      return Response.json([
        {
          name: "read",
          run_id: 8,
          runs_on: [change === "pool" ? "other" : "lza-private-ske"],
          status: "success",
        },
      ]);
    },
  );
  return {
    check: privateSkeCheck(binding, async () => "fixture", request),
    request,
  };
}
describe("private Kubernetes check", () => {
  it("does not allow a non-STACKIT destination", () => {
    expect(() =>
      privateSkeCheck(
        { ...binding, host: "fixture.git.onstackit.cloud.example.org" },
        async () => "fixture",
      ),
    ).toThrow();
  });
  it("does not retry a dispatch with uncertain outcome", async () => {
    const { check, request } = fixture();
    const handler = request.getMockImplementation();
    if (!handler) throw Error("missing fixture");
    request.mockImplementation(async (url, options) => {
      if (options?.method === "POST") throw Error("transport failure");
      return handler(url, options);
    });
    await expect(check.execute()).rejects.toThrow("transport failure");
    expect(
      request.mock.calls.filter(([, o]) => o?.method === "POST"),
    ).toHaveLength(1);
  });
  it("rejects concurrent checks on the same adapter and releases after completion", async () => {
    const { check } = fixture();
    const current = check.execute();
    await expect(check.execute()).rejects.toThrow("busy");
    await current;
    expect((await check.execute()).status).toBe("success");
  });
  it("selects only the requested commit, dispatch and job", async () => {
    expect(await fixture().check.execute()).toMatchObject({
      runId: 8,
      status: "success",
    });
  });
  it.each(["modified", "public", "duplicate", "pool"])(
    "rejects %s",
    async (change) => {
      const { check, request } = fixture(change);
      await expect(check.execute()).rejects.toThrow();
      if (change === "modified" || change === "public")
        expect(request.mock.calls.some(([, o]) => o?.method === "POST")).toBe(
          false,
        );
    },
  );
  it("restricts dispatch to the bound workspace and role with CSRF protection", async () => {
    const { check, request } = fixture();
    const origin = "https://test.invalid",
      csrfToken = "x".repeat(43);
    const session = {
      tenantKind: "organisation",
      tenantId: crypto.randomUUID(),
      productRoles: ["platform-engineer"],
      csrfToken,
    };
    const auth = {
      origin,
      githubEnabled: false,
      store: { resolveSession: async () => session },
    } as unknown as AuthServices;
    const app = buildApp({ auth, privateSkeCheck: check });
    const send = (csrf = csrfToken, payload?: object) =>
      app.inject({
        method: "POST",
        url: "/api/v1/plans/private-ske-check",
        headers: {
          origin,
          cookie: `__Host-lzc-session=${csrfToken}`,
          "x-lzc-csrf": csrf,
        },
        ...(payload ? { payload } : {}),
      });
    try {
      expect((await send()).statusCode).toBe(403);
      session.tenantId = binding.workspace;
      session.productRoles = [];
      expect((await send()).statusCode).toBe(403);
      session.productRoles = ["platform-engineer"];
      expect((await send("bad")).statusCode).toBe(403);
      expect((await send(csrfToken, { ref: "main" })).statusCode).toBe(400);
      expect(request).not.toHaveBeenCalled();
      expect((await send()).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});
