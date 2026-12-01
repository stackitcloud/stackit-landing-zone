import type pg from "pg";
import type { Session } from "../auth/store.js";
import { withTenant } from "../storage/database.js";

/** A delegated execution has its own approval identity; it is never an app session. */
export type RetirementActor =
  | Session
  | {
      id: string;
      tenantId: string;
      userId: string;
      approvalId: string;
      automationLease?: string;
      runnerTicket?: string;
      applicationExpiryLease?: string;
    };
export function withRetirementActor<T>(
  pool: pg.Pool,
  actor: {
    tenantId: string;
    userId: string;
    automationLease?: string;
    runnerTicket?: string;
    applicationExpiryLease?: string;
  },
  work: (client: pg.PoolClient) => Promise<T>,
) {
  return withTenant(pool, actor, async (client) => {
    await client.query(
      "SELECT set_config('lzc.retirement_auto_lease',$1,true),set_config('lzc.retirement_runner_ticket',$2,true),set_config('lzc.application_expiry_lease',$3,true)",
      [
        actor.automationLease ?? "",
        actor.runnerTicket ?? "",
        actor.applicationExpiryLease ?? "",
      ],
    );
    return work(client);
  });
}
