import { randomUUID } from "node:crypto";
import {
  createFirewallJobChallenge,
  sealFirewallJobCredentials,
} from "@lzc/contracts/firewall-job";
import { expect, it, vi } from "vitest";
import { receiveFirewallJobCredentials } from "../apps/worker/src/firewall-handoff.js";

it("delivers the password to one runner, bound to the workspace, operation and plan", async () => {
  const binding = {
    workspace: randomUUID(),
    profile: randomUUID(),
    run: randomUUID(),
    operation: "apply" as const,
    digest: "a".repeat(64),
  };
  const secret = { username: "root", password: randomUUID() };
  const first = await createFirewallJobChallenge(binding, Date.now() + 60_000);
  const other = await createFirewallJobChallenge(binding, Date.now() + 60_000);
  await expect(
    sealFirewallJobCredentials(
      first.challenge,
      { ...binding, workspace: randomUUID() },
      secret,
    ),
  ).rejects.toThrow();
  const sealed = await sealFirewallJobCredentials(
    first.challenge,
    binding,
    secret,
  );
  expect(sealed).not.toContain(secret.password);
  await expect(other.open(sealed)).rejects.toThrow();
  await expect(first.open(sealed)).resolves.toEqual(secret);
  await expect(first.open(sealed)).rejects.toThrow("consumed");
  await expect(
    createFirewallJobChallenge(binding, Date.now() - 1),
  ).rejects.toThrow();
});

it("rejects a response after expiry, including one sealed before the deadline", async () => {
  const binding = {
    workspace: randomUUID(),
    profile: randomUUID(),
    run: randomUUID(),
    operation: "plan" as const,
    digest: "b".repeat(64),
  };
  vi.useFakeTimers();
  try {
    const job = await createFirewallJobChallenge(binding, Date.now() + 10_000);
    const credentials = { username: "root", password: randomUUID() };
    for (const mismatch of [
      { profile: randomUUID() },
      { run: randomUUID() },
      { operation: "apply" as const },
      { digest: "c".repeat(64) },
    ]) {
      await expect(
        sealFirewallJobCredentials(
          job.challenge,
          { ...binding, ...mismatch },
          credentials,
        ),
      ).rejects.toThrow("firewall_challenge_invalid");
    }
    const sealed = await sealFirewallJobCredentials(
      job.challenge,
      binding,
      credentials,
    );
    vi.advanceTimersByTime(10_000);
    await expect(job.open(sealed)).rejects.toThrow(
      "firewall_challenge_invalid",
    );
    await expect(job.open(sealed)).rejects.toThrow(
      "firewall_challenge_consumed",
    );
  } finally {
    vi.useRealTimers();
  }
});

it("stops a waiting worker on cancellation and rejects a late response", async () => {
  const binding = {
    workspace: randomUUID(),
    profile: randomUUID(),
    run: randomUUID(),
    operation: "apply" as const,
    digest: "c".repeat(64),
  };
  const cancel = new AbortController();
  const calls: string[] = [];
  await expect(
    receiveFirewallJobCredentials(
      async (path) => {
        calls.push(path);
        if (path === "firewall-challenge") return {};
        cancel.abort();
        return { sealed: "late-response" };
      },
      binding,
      Date.now() + 60_000,
      cancel.signal,
    ),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(calls).toEqual(["firewall-challenge", "firewall-claim"]);
});
