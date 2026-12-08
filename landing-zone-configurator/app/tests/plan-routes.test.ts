import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { buildApp } from "../apps/api/src/app.js";
import type { AuthServices } from "../apps/api/src/auth/routes.js";
import type { Session } from "../apps/api/src/auth/store.js";
import { CloudFoundryPlanRunner } from "../apps/api/src/plans/cloud-foundry.js";

it("requires session, CSRF and explicit new-deployment confirmation; exposes no apply endpoint", async () => {
  const session: Session = {
    id: randomUUID(),
    userId: randomUUID(),
    tenantId: randomUUID(),
    githubId: "101",
    login: "alice",
    csrfToken: "c".repeat(43),
    expiresAt: new Date(Date.now() + 3600000),
  };
  const auth: AuthServices = {
    origin: "https://configurator.example",
    clientId: "test",
    store: {
      resolveSession: vi.fn(async () => session),
      beginLogin: vi.fn(),
      consumeLogin: vi.fn(),
      createSession: vi.fn(),
      deleteSession: vi.fn(),
    },
    github: { authorize: vi.fn() },
    tokens: {
      get: vi.fn(async () => "ghu_personal"),
      put: vi.fn(),
      remove: vi.fn(),
    },
  };
  const plans = {
    list: vi.fn(async () => []),
    output: vi.fn(async () => ({
      text: 'resource "stackit_project" "example" {}',
      kind: "saved-plan" as const,
      truncated: false,
    })),
    start: vi.fn(async () => ({ id: randomUUID() })),
    cancel: vi.fn(),
    cancelFirewallAccess: vi.fn(async () => {}),
    input: vi.fn(),
    stage: vi.fn(),
    result: vi.fn(),
  };
  const app = buildApp({ auth, plans });
  const headers = {
    cookie: `__Host-lzc-session=${"b".repeat(43)}`,
    origin: auth.origin,
    "x-lzc-csrf": session.csrfToken,
  };
  const payload = { preparationId: randomUUID(), confirmNewDeployment: true };
  try {
    const rateRunId = randomUUID();
    for (let attempt = 0; attempt < 11; attempt++) {
      const response = await app.inject({
        method: "POST",
        url: `/api/v1/plans/${rateRunId}/firewall-access/cancel`,
        headers: { ...headers, "x-lzc-tenant": session.tenantId },
        payload: {},
      });
      expect(response.statusCode).toBe(attempt < 10 ? 204 : 429);
      if (attempt === 10)
        expect(response.json()).toMatchObject({
          error: "firewall_access_rate_limited",
        });
    }
    expect(plans.cancelFirewallAccess).toHaveBeenCalledTimes(10);
    expect((await app.inject("/api/v1/plans")).statusCode).toBe(401);
    const outputId = randomUUID();
    expect(
      (await app.inject(`/api/v1/plans/${outputId}/output`)).statusCode,
    ).toBe(401);
    expect(plans.output).not.toHaveBeenCalled();
    const output = await app.inject({
      method: "GET",
      url: `/api/v1/plans/${outputId}/output`,
      headers,
    });
    expect(output.statusCode).toBe(200);
    expect(output.headers["cache-control"]).toContain("no-store");
    expect(output.json().text).toContain("stackit_project");
    expect(plans.output).toHaveBeenCalledExactlyOnceWith(session, outputId);
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/api/v1/plans/invalid/output",
          headers,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/plans",
          payload,
          headers: { ...headers, origin: "https://evil.example" },
        })
      ).statusCode,
    ).toBe(403);
    for (const bad of [
      { ...payload, confirmNewDeployment: false },
      { ...payload, command: "apply" },
      { ...payload, tenantId: randomUUID() },
    ])
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/v1/plans",
            payload: bad,
            headers,
          })
        ).statusCode,
      ).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/plans",
          payload,
          headers,
        })
      ).statusCode,
    ).toBe(202);
    expect(plans.start).toHaveBeenCalledExactlyOnceWith(
      session,
      expect.any(Function),
      payload.preparationId,
    );
    expect(auth.tokens.get).not.toHaveBeenCalled();
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/plans",
          headers,
          payload: {
            preparationId: payload.preparationId,
            confirmStateBinding: true,
          },
        })
      ).statusCode,
    ).toBe(202);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/plans/${randomUUID()}/apply`,
          headers,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/runner/input",
          payload: {},
        })
      ).statusCode,
    ).toBe(401);
    expect(plans.input).not.toHaveBeenCalled();
    for (const code of [
      "state_locked",
      "state_backend_already_managed",
      "state_backend_binding_invalid",
    ]) {
      plans.start.mockRejectedValueOnce(
        Object.assign(new Error(code), { code: "40001" }),
      );
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/plans",
        headers,
        payload,
      });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: code });
    }
    plans.start.mockRejectedValueOnce(
      Object.assign(new Error("private-sql-details"), { code: "40001" }),
    );
    const hidden = await app.inject({
      method: "POST",
      url: "/api/v1/plans",
      headers,
      payload,
    });
    expect(hidden.statusCode).toBe(503);
    expect(hidden.body).not.toContain("private-sql-details");
  } finally {
    await app.close();
  }
});
it.each(["platform", "application"] as const)(
  "creates a separate route-free %s runner app with only its own capability and a fixed command",
  async (broker) => {
    const spaceId = randomUUID(),
      templateId = randomUUID(),
      appId = randomUUID(),
      source = randomUUID(),
      dropletId = randomUUID();
    const responses = [
      { access_token: "operator-token" },
      {
        name: "lzc-plan-template",
        relationships: { space: { data: { guid: spaceId } } },
      },
      { guid: source, state: "STAGED" },
      { guid: appId },
      { guid: dropletId },
      { state: "STAGED" },
      {},
      {},
    ];
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const mock = vi.fn(async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify(responses.shift()), { status: 200 });
    });
    vi.stubGlobal("fetch", mock);
    try {
      const runner = new CloudFoundryPlanRunner({
        username: "operator-user",
        password: "operator-password",
        spaceId,
        templateId,
        broker,
      });
      const record = vi.fn(async () => {}),
        id = randomUUID();
      await runner.start(
        id,
        "job-ticket",
        "https://configurator.example",
        record,
      );
      expect(record).toHaveBeenCalledWith(appId, source);
      const body = JSON.parse(
        String(calls.find((c) => c.url.endsWith("/v3/apps"))?.init?.body),
      );
      expect(body.environment_variables).toEqual({
        LZC_RUN_TICKET: "job-ticket",
        LZC_BROKER_ORIGIN: "https://configurator.example",
        LZC_RUN_ID: id,
        ...(broker === "application"
          ? { LZC_RUNNER_BROKER: "application" }
          : {}),
      });
      expect(JSON.stringify(body)).not.toContain("operator-");
      expect(calls.some((c) => c.url.includes("routes"))).toBe(false);
      const task = JSON.parse(String(calls.at(-1)?.init?.body));
      expect(task).toMatchObject({ memory_in_mb: 1024, disk_in_mb: 4096 });
      expect(task.command).toBe("./runtime/bin/node apps/worker/dist/main.js");
      expect(task.command).not.toContain("job-ticket");
      expect(calls.every((c) => c.init?.redirect === "error")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);

it("binds hosted preview to the exact droplet and isolated inspection package", async () => {
  const dropletId = randomUUID();
  const packageId = randomUUID();
  const preview = vi.fn(async () => ({ resource_changes: [] }));
  const output = vi.fn(async () => ({
    text: "safe plan",
    truncated: false,
    kind: "saved-plan" as const,
  }));
  const runner = new CloudFoundryPlanRunner({
    username: "operator-user",
    password: "operator-password",
    spaceId: randomUUID(),
    templateId: randomUUID(),
    broker: "application",
    dropletId,
    inspection: {
      packageId,
      acceleratorCommit: "57ad1f6a651c1787694b74ff8aa8b241a3dcd16f",
      applicationMaintenanceEnabled: true,
      preview,
      output,
      start: vi.fn(),
      remove: vi.fn(),
    },
  });
  const saved = {
    bytes: Buffer.from("saved plan"),
    sha256: "a".repeat(64),
    identity: dropletId,
  };
  expect(runner.applicationMaintenanceEnabled).toBe(true);
  expect(runner.supportsArtifact(dropletId)).toBe(true);
  expect(runner.supportsArtifact(packageId)).toBe(false);
  await expect(runner.preview?.(saved)).resolves.toEqual({
    resource_changes: [],
  });
  expect(preview).toHaveBeenCalledWith({ ...saved, identity: packageId });
  await expect(
    runner.preview?.({ ...saved, identity: randomUUID() }),
  ).rejects.toThrow("Runner package changed");
  expect(preview).toHaveBeenCalledTimes(1);
  const id = randomUUID();
  await expect(runner.output?.(id, randomUUID(), saved)).resolves.toMatchObject(
    { kind: "saved-plan" },
  );
  expect(output).toHaveBeenCalledWith(id, id, {
    ...saved,
    identity: packageId,
  });
});

it("rejects a changed hosted droplet before creating a job app", async () => {
  const spaceId = randomUUID();
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ access_token: "operator-token" }))
    .mockResolvedValueOnce(
      Response.json({
        name: "lzc-plan-template",
        relationships: { space: { data: { guid: spaceId } } },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ guid: randomUUID(), state: "STAGED" }),
    );
  vi.stubGlobal("fetch", fetchMock);
  try {
    const runner = new CloudFoundryPlanRunner({
      username: "operator-user",
      password: "operator-password",
      spaceId,
      templateId: randomUUID(),
      dropletId: randomUUID(),
    });
    await expect(
      runner.start(
        randomUUID(),
        "job-ticket",
        "https://configurator.example",
        vi.fn(),
      ),
    ).rejects.toThrow("Runner package changed");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("removes the isolated runner app when droplet dispatch fails", async () => {
  const spaceId = randomUUID(),
    templateId = randomUUID(),
    appId = randomUUID();
  const calls: { url: string; method: string }[] = [];
  let runnerName = "";
  const mock = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input),
      method = init?.method ?? "GET";
    calls.push({ url, method });
    if (url.endsWith("/oauth/token"))
      return Response.json({ access_token: "operator-token" });
    if (url.endsWith(`/v3/apps/${templateId}`))
      return Response.json({
        name: "lzc-plan-template",
        relationships: { space: { data: { guid: spaceId } } },
      });
    if (url.endsWith(`/v3/apps/${templateId}/droplets/current`))
      return Response.json({ guid: randomUUID(), state: "STAGED" });
    if (url.endsWith("/v3/apps") && method === "POST") {
      runnerName = JSON.parse(String(init?.body)).name;
      return Response.json({ guid: appId });
    }
    if (url.includes("/v3/droplets?source_guid="))
      return Response.json({ error: "copy failed" }, { status: 500 });
    if (url.includes("/v3/apps?space_guids="))
      return Response.json({ resources: [{ guid: appId, name: runnerName }] });
    if (url.endsWith(`/v3/apps/${appId}`) && method === "DELETE")
      return new Response(null, { status: 204 });
    throw new Error("Unexpected runner request");
  });
  vi.stubGlobal("fetch", mock);
  try {
    const runner = new CloudFoundryPlanRunner({
      username: "operator-user",
      password: "operator-password",
      spaceId,
      templateId,
    });
    await expect(
      runner.probe("https://configurator.example", randomUUID()),
    ).rejects.toMatchObject({ operation: "POST droplets", status: 500 });
    expect(runnerName).toMatch(/^lzc-plan-[0-9a-f-]{36}$/);
    expect(calls).toContainEqual({
      url: `https://api.system.01.cf.eu01.stackit.cloud/v3/apps/${appId}`,
      method: "DELETE",
    });
  } finally {
    vi.unstubAllGlobals();
  }
});
