import { applicationCostAmountSchema } from "@lzc/contracts";
import {
  serviceAccountTokenEndpoints,
  signedAssertion,
} from "@lzc/contracts/recovery";
import { z } from "zod";
import {
  parseServiceAccountKey,
  type ServiceAccountKey,
} from "../credentials/key.js";

export class ApplicationCostError extends Error {
  constructor(
    readonly code:
      | "cost_authentication_failed"
      | "cost_access_denied"
      | "cost_unavailable"
      | "cost_invalid_report",
  ) {
    super(code);
  }
}

// Node 24 supplies the original number token to JSON.parse's reviver. Preserve
// fractional cents before JavaScript can round them; only totalCharge is used.
function parseCostReport(text: string): unknown {
  try {
    return JSON.parse(
      text,
      (key: string, value: unknown, context?: { source?: string }) => {
        if (key !== "totalCharge") return value;
        if (typeof value !== "number" || !context?.source)
          throw new Error("Missing numeric cost");
        return applicationCostAmountSchema.parse(context.source);
      },
    );
  } catch {
    throw new ApplicationCostError("cost_invalid_report");
  }
}

export class StackitApplicationCosts {
  constructor(private readonly request: typeof fetch = fetch) {}

  async read(
    input: (
      | { key: ServiceAccountKey }
      | { exchange: () => Promise<string | null> }
    ) & {
      organizationId: string;
      projectId: string;
      // Both inclusive UTC billing dates. The caller excludes unreportable days.
      from: string;
      through: string;
    },
  ): Promise<{
    chargeCents: string;
    observedAt: string;
    lastModified: string | null;
  }> {
    const organization = z.uuid().parse(input.organizationId);
    const project = z.uuid().parse(input.projectId);
    const date = z.iso.date();
    const from = date.parse(input.from);
    const to = date.parse(input.through);
    if (from > to) throw new ApplicationCostError("cost_invalid_report");
    try {
      const token =
        "exchange" in input
          ? await input.exchange()
          : await this.token(input.key);
      if (!token) throw new ApplicationCostError("cost_authentication_failed");
      const query = new URLSearchParams({
        from,
        to,
        depth: "project",
        granularity: "none",
        includeZeroCosts: "true",
      });
      const response = await this.request(
        `https://cost.api.stackit.cloud/v3/costs/${organization}/projects/${project}?${query}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
          redirect: "error",
          signal: AbortSignal.timeout(15000),
        },
      );
      if ([401, 403].includes(response.status))
        throw new ApplicationCostError("cost_access_denied");
      if (!response.ok) throw new ApplicationCostError("cost_unavailable");
      // No zero fallback for an empty body, a mismatched project or access error.
      const reader = response.body?.getReader();
      if (!reader) throw new ApplicationCostError("cost_invalid_report");
      let bytes = 0;
      const chunks: Uint8Array[] = [];
      try {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > 1_048_576)
            throw new ApplicationCostError("cost_invalid_report");
          chunks.push(chunk.value);
        }
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      const report = z
        .object({
          customerAccountId: z.uuid(),
          projectId: z.uuid(),
          totalCharge: applicationCostAmountSchema,
        })
        .parse(parseCostReport(Buffer.concat(chunks).toString("utf8")));
      if (
        report.customerAccountId !== organization ||
        report.projectId !== project
      )
        throw new ApplicationCostError("cost_invalid_report");
      return {
        chargeCents: report.totalCharge,
        observedAt: new Date().toISOString(),
        lastModified: response.headers.get("last-modified"),
      };
    } catch (error) {
      if (error instanceof ApplicationCostError) throw error;
      throw new ApplicationCostError("cost_unavailable");
    }
  }
  private async token(raw: ServiceAccountKey) {
    const key = parseServiceAccountKey(raw);

    const tokenResponse = await this.request(
      key.credentials.tokenEndpoint ??
        serviceAccountTokenEndpoints[key.credentials.aud],
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion: signedAssertion(key),
        }).toString(),
      },
    );
    if (!tokenResponse.ok)
      throw new ApplicationCostError("cost_authentication_failed");
    return z
      .object({
        access_token: z.string().min(1).max(32768),
        token_type: z
          .string()
          .refine((value) => value.toLowerCase() === "bearer"),
      })
      .parse(await tokenResponse.json()).access_token;
  }
}
