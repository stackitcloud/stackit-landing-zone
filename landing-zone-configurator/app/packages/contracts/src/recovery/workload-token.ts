import { z } from "zod";

export async function exchangeWorkloadAssertion(
  serviceAccount: string,
  assertion: string,
  request: typeof fetch = fetch,
) {
  const response = await request(
    "https://accounts.stackit.cloud/oauth/v2/token",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_assertion_type:
          "urn:schwarz:params:oauth:client-assertion-type:workload-jwt",
        client_id: serviceAccount,
        client_assertion: assertion,
      }),
    },
  );
  if (!response.ok) {
    await response.body?.cancel();
    if ([400, 401, 403].includes(response.status)) return null;
    throw new Error("Workload token service unavailable");
  }
  const token = z
    .object({
      access_token: z.string().min(1).max(32768),
      token_type: z.string().regex(/^bearer$/i),
      expires_in: z.number().int().positive(),
    })
    .safeParse(await response.json());
  if (!token.success) throw new Error("Invalid workload token response");
  return token.data.access_token;
}

export const workerWorkloadIdentitySchema = z.strictObject({
  serviceAccount: z
    .email()
    .max(254)
    .regex(/@sa\.stackit\.cloud$/),
  assertion: z
    .string()
    .max(16384)
    .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/),
});
