import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type FirewallRunChallenge,
  sealFirewallRunAccess,
} from "@lzc/contracts";
import { expect, it } from "vitest";
import {
  firewallRuntimeEnvironment,
  receiveFirewallAccess,
} from "../apps/worker/src/firewall-access.js";

const id = "11111111-2222-4333-a444-555555555555";
const access = {
  administration: {
    username: "fixture-admin",
    password: "fixture-only-password",
  },
  carpPasswords: {},
  certificates: [],
};
it("hands browser-sealed credentials to the selected worker before native execution", async () => {
  let challenge: FirewallRunChallenge | undefined;
  const result = await receiveFirewallAccess(
    id,
    async (_path, raw) => {
      const request = raw as {
        action: string;
        challenge?: FirewallRunChallenge;
        challengeId?: string;
      };
      if (request.action === "register") {
        challenge = request.challenge;
        return {};
      }
      expect(request.challengeId).toBe(challenge?.id);
      return { sealed: await sealFirewallRunAccess(challenge!, access) };
    },
    Date.now() + 60000,
  );
  expect(result).toEqual(access);
});
it("fails before native execution when the cancelled job rejects further broker access", async () => {
  let registered = false;
  await expect(
    receiveFirewallAccess(
      id,
      async () => {
        if (!registered) {
          registered = true;
          return {};
        }
        throw Error("fixture-job-cancelled");
      },
      Date.now() + 60000,
    ),
  ).rejects.toThrow("fixture-job-cancelled");
});
it("reuses runtime-only CARP values across retries without writing credentials to a file", async () => {
  const work = await mkdtemp(join(tmpdir(), "lzc-runtime-firewall-test-"));
  try {
    for (const name of ["first", "retry", "other"])
      await mkdir(join(work, name));
    const first = await firewallRuntimeEnvironment(
      access,
      ["default"],
      "a".repeat(64),
      join(work, "first"),
    );
    const retry = await firewallRuntimeEnvironment(
      access,
      ["default"],
      "a".repeat(64),
      join(work, "retry"),
    );
    const other = await firewallRuntimeEnvironment(
      access,
      ["default"],
      "b".repeat(64),
      join(work, "other"),
    );
    expect(first.environment.TF_VAR_firewall_carp_passwords).toEqual(
      retry.environment.TF_VAR_firewall_carp_passwords,
    );
    expect(first.environment.TF_VAR_firewall_carp_passwords).not.toEqual(
      other.environment.TF_VAR_firewall_carp_passwords,
    );
    expect(
      JSON.parse(first.environment.TF_VAR_firewall_carp_passwords!),
    ).toEqual({ default: expect.stringMatching(/^[a-f0-9]{24}$/) });
    await expect(
      firewallRuntimeEnvironment(
        { ...access, carpPasswords: { other: "fixture" } },
        ["default"],
        "a".repeat(64),
        work,
      ),
    ).rejects.toThrow();
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});
