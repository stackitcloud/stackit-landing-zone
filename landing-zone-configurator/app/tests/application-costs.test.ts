import { generateKeyPairSync, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { StackitApplicationCosts } from "../apps/api/src/applications/costs.js";

const key = {
  active: true as const,
  credentials: {
    kid: randomUUID(),
    iss: "cost-test@sa.stackit.cloud",
    sub: randomUUID(),
    aud: "https://service-account.api.stackit.cloud" as const,
    privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 })
      .privateKey.export({ format: "pem", type: "pkcs8" })
      .toString(),
  },
};
const organizationId = randomUUID(),
  projectId = randomUUID();
const input = {
  key,
  organizationId,
  projectId,
  from: "2026-11-01",
  through: "2026-11-30",
};
function client(response: Response) {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({ access_token: "test-token", token_type: "Bearer" }),
    )
    .mockResolvedValueOnce(response);
  return { request, costs: new StackitApplicationCosts(request) };
}
describe("STACKIT project actual-cost adapter", () => {
  it("preserves numeric precision, uses inclusive UTC dates and checks both project and organization", async () => {
    const { request, costs } = client(
      new Response(
        `{"customerAccountId":"${organizationId}","projectId":"${projectId}","totalCharge":9999.999999999999}`,
        {
          headers: {
            "content-type": "application/json",
            "last-modified": "Tue, 01 Dec 2026 07:30:00 GMT",
          },
        },
      ),
    );
    expect(await costs.read(input)).toMatchObject({
      chargeCents: "9999.999999999999",
      lastModified: "Tue, 01 Dec 2026 07:30:00 GMT",
    });
    const [url, options] = request.mock.calls[1]!;
    expect(String(url)).toBe(
      `https://cost.api.stackit.cloud/v3/costs/${organizationId}/projects/${projectId}?from=2026-11-01&to=2026-11-30&depth=project&granularity=none&includeZeroCosts=true`,
    );
    expect(options).toMatchObject({
      redirect: "error",
      headers: { Accept: "application/json" },
    });
  });
  it("never turns permission errors, missing projects or invalid reports into zero", async () => {
    for (const response of [
      new Response("denied", { status: 403 }),
      new Response("absent", { status: 404 }),
      Response.json({
        customerAccountId: organizationId,
        projectId: randomUUID(),
        totalCharge: 0,
      }),
      Response.json({
        customerAccountId: randomUUID(),
        projectId,
        totalCharge: 0,
      }),
      Response.json({ customerAccountId: organizationId, projectId }),
      Response.json({
        customerAccountId: organizationId,
        projectId,
        totalCharge: "0",
      }),
      new Response("{}"),
    ]) {
      const { costs } = client(response);
      await expect(costs.read(input)).rejects.toThrow(/^cost_/);
    }
  });
  it("bounds report sizes and rejects invalid windows before releasing credentials", async () => {
    const { costs, request } = client(new Response(" ".repeat(1_048_577)));
    await expect(costs.read({ ...input, from: "2026-12-01" })).rejects.toThrow(
      "cost_invalid_report",
    );
    expect(request).not.toHaveBeenCalled();
    await expect(costs.read(input)).rejects.toThrow("cost_invalid_report");
  });
  it("does not return bearer tokens or upstream response details in errors", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response("private upstream details", { status: 401 }),
      );
    await expect(
      new StackitApplicationCosts(request).read(input),
    ).rejects.toThrow("cost_authentication_failed");
  });
});
