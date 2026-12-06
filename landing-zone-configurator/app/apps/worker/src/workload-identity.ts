import { rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { workerWorkloadIdentitySchema } from "@lzc/contracts/recovery";
import type { z } from "zod";

export async function openWorkloadIdentity(
  directory: string,
  identity: z.infer<typeof workerWorkloadIdentitySchema>,
  deadline: number,
  renew: () => Promise<unknown>,
  redact: (value: string) => void,
) {
  const file = join(directory, "workload.jwt");
  const nextFile = file + ".next";
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> | undefined;
  const privateFile = { mode: 0o600, flag: "wx" };
  redact(identity.assertion);
  await writeFile(file, identity.assertion, privateFile);
  async function refresh() {
    try {
      const next = workerWorkloadIdentitySchema.parse(await renew());
      if (next.serviceAccount !== identity.serviceAccount)
        throw Error("Workload identity changed");
      redact(next.assertion);
      await writeFile(nextFile, next.assertion, privateFile);
      await rename(nextFile, file);
    } catch {
      await rm(file, { force: true });
      await rm(nextFile, { force: true });
    }
  }
  function schedule() {
    if (closed || Date.now() >= deadline) return;
    timer = setTimeout(() => {
      pending = refresh().finally(schedule);
    }, 60000);
    timer.unref();
  }
  schedule();
  return {
    env: {
      STACKIT_USE_OIDC: "true",
      STACKIT_SERVICE_ACCOUNT_EMAIL: identity.serviceAccount,
      STACKIT_FEDERATED_TOKEN_FILE: file,
    },
    async close() {
      closed = true;
      clearTimeout(timer);
      await pending;
      await rm(file, { force: true });
    },
  };
}
