import { setTimeout as delay } from "node:timers/promises";
import {
  createFirewallJobChallenge,
  type firewallJobBindingSchema,
} from "@lzc/contracts/firewall-job";
import { z } from "zod";

type Report = (path: string, data: unknown) => Promise<unknown>;

const claimSchema = z.strictObject({
  sealed: z.string().min(1).max(16384).nullable(),
});

export async function receiveFirewallJobCredentials(
  report: Report,
  binding: z.infer<typeof firewallJobBindingSchema>,
  deadline: number,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const job = await createFirewallJobChallenge(binding, deadline);
  await report("firewall-challenge", job.challenge);
  for (;;) {
    signal.throwIfAborted();
    if (Date.now() >= job.challenge.expiresAt)
      throw new Error("firewall_handoff_expired");
    const { sealed } = claimSchema.parse(await report("firewall-claim", {}));
    signal.throwIfAborted();
    if (sealed !== null) return job.open(sealed);
    await delay(
      Math.min(2000, Math.max(0, job.challenge.expiresAt - Date.now())),
      undefined,
      { signal },
    );
  }
}
