import { createHash, X509Certificate } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  FirewallRunAccessReceiver,
  sealedFirewallRunAccessSchema,
} from "@lzc/contracts";

export function watchFirewallCertificates(
  runId: string,
  directory: string,
  report: (path: string, body: unknown) => Promise<unknown>,
  deadline: number,
) {
  const stopped = new AbortController();
  const started = new Set<string>();
  const pending = new Set<Promise<void>>();
  async function processRequest(name: string) {
    let receiver:
      | Awaited<ReturnType<typeof FirewallRunAccessReceiver.create>>
      | undefined;
    const failed = join(directory, name.replace(/\.request\.json$/, ".failed"));
    try {
      const content = await readFile(join(directory, name));
      if (content.length > 20000) throw Error();
      const hint = JSON.parse(content.toString("utf8"));
      if (
        typeof hint.endpoint !== "string" ||
        typeof hint.pem !== "string" ||
        typeof hint.sha256 !== "string" ||
        createHash("sha256").update(hint.endpoint).digest("hex") +
          ".request.json" !==
          name
      )
        throw Error();
      const certificate = new X509Certificate(hint.pem);
      if (
        certificate.fingerprint256.replaceAll(":", "").toLowerCase() !==
        hint.sha256
      )
        throw Error();
      const until = Math.min(deadline, Date.now() + 290000);
      receiver = await FirewallRunAccessReceiver.create(
        runId,
        new Date(until).toISOString(),
        "certificates",
      );
      let registered = false;
      for (
        let attempt = 0;
        attempt < 15 && !stopped.signal.aborted;
        attempt++
      ) {
        try {
          await report("firewall-certificate", {
            action: "register",
            endpoint: hint.endpoint,
            challenge: receiver.challenge,
            hint: { pem: certificate.toString(), sha256: hint.sha256 },
          });
          registered = true;
          break;
        } catch {}
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      if (!registered) throw Error();
      while (Date.now() < until && !stopped.signal.aborted) {
        const result = await report("firewall-certificate", {
          action: "consume",
          endpoint: hint.endpoint,
          challengeId: receiver.challenge.id,
        });
        if (
          result &&
          typeof result === "object" &&
          "sealed" in result &&
          result.sealed
        ) {
          const approved = await receiver.openCertificates(
            sealedFirewallRunAccessSchema.parse(result.sealed),
          );
          if (
            approved.certificates.length !== 1 ||
            approved.certificates[0]?.endpoint !== hint.endpoint
          )
            throw Error();
          const accepted = new X509Certificate(approved.certificates[0]!.pem);
          if (
            !accepted.raw.equals(certificate.raw) ||
            Date.parse(accepted.validFrom) > Date.now() ||
            Date.parse(accepted.validTo) <= Date.now()
          )
            throw Error();
          await writeFile(
            join(directory, name.replace(/\.request\.json$/, ".pem")),
            accepted.toString(),
            { mode: 0o600 },
          );
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      throw Error();
    } catch {
      await writeFile(failed, "certificate-approval-unavailable", {
        mode: 0o600,
      }).catch(() => {});
    } finally {
      receiver?.cancel();
    }
  }
  const loop = (async () => {
    while (!stopped.signal.aborted) {
      for (const name of await readdir(directory))
        if (/^[a-f0-9]{64}\.request\.json$/.test(name) && !started.has(name)) {
          if (started.size >= 32) continue;
          started.add(name);
          const task = processRequest(name);
          pending.add(task);
          void task.finally(() => pending.delete(task));
        }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  })();
  return async () => {
    stopped.abort();
    await loop;
    await Promise.allSettled([...pending]);
  };
}
