import { createHash, createHmac, X509Certificate } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type FirewallRunAccess,
  FirewallRunAccessReceiver,
  sealedFirewallRunAccessSchema,
} from "@lzc/contracts";

export async function receiveFirewallAccess(
  runId: string,
  report: (path: string, body: unknown) => Promise<unknown>,
  deadline: number,
): Promise<FirewallRunAccess> {
  const until = Math.min(deadline, Date.now() + 5 * 60000);
  const receiver = await FirewallRunAccessReceiver.create(
    runId,
    new Date(until).toISOString(),
  );
  try {
    await report("firewall-access", {
      action: "register",
      challenge: receiver.challenge,
    });
    while (Date.now() < until) {
      const value = await report("firewall-access", {
        action: "consume",
        challengeId: receiver.challenge.id,
      });
      if (
        value &&
        typeof value === "object" &&
        "sealed" in value &&
        value.sealed
      )
        return await receiver.open(
          sealedFirewallRunAccessSchema.parse(value.sealed),
        );
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw Error("firewall_access_expired");
  } finally {
    receiver.cancel();
  }
}

export async function firewallRuntimeEnvironment(
  access: FirewallRunAccess,
  areas: readonly string[],
  context: string,
  work: string,
) {
  if (
    !/^[a-f0-9]{64}$/.test(context) ||
    areas.length > 16 ||
    new Set(areas).size !== areas.length
  )
    throw Error("firewall_access_invalid");
  if (Object.keys(access.carpPasswords).some((area) => !areas.includes(area)))
    throw Error("firewall_access_invalid");
  const carp = Object.fromEntries(
    areas.map((area) => [
      area,
      access.carpPasswords[area] ??
        createHmac("sha256", access.administration.password)
          .update(JSON.stringify(["lzc/carp/v1", context, area]))
          .digest("hex")
          .slice(0, 24),
    ]),
  );
  const environment: Record<string, string> = {
    TF_VAR_firewall_admin_username: access.administration.username,
    TF_VAR_firewall_admin_password: access.administration.password,
    TF_VAR_firewall_carp_passwords: JSON.stringify(carp),
  };
  {
    const directory = join(work, "appliance-pins");
    await mkdir(directory, { mode: 0o700 });
    const endpoints = new Set<string>();
    for (const entry of access.certificates) {
      const endpoint = entry.endpoint.replace(/\/$/, "");
      if (
        endpoints.has(endpoint) ||
        !/^(?:-----BEGIN CERTIFICATE-----)[\r\nA-Za-z0-9+/=]+-----END CERTIFICATE-----\s*$/.test(
          entry.pem,
        )
      )
        throw Error("firewall_access_invalid");
      endpoints.add(endpoint);
      const certificate = new X509Certificate(entry.pem);
      await writeFile(
        join(
          directory,
          createHash("sha256").update(endpoint).digest("hex") + ".pem",
        ),
        certificate.toString(),
        { mode: 0o600, flag: "wx" },
      );
    }
    environment.OPNSENSE_PIN_DIRECTORY = directory;
  }
  return {
    environment,
    secrets: [access.administration.password, ...Object.values(carp)],
  };
}
