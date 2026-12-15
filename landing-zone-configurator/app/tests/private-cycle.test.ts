import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type pg from "pg";
import { describe, expect, it, vi } from "vitest";
import { ArtifactCrypto } from "../apps/api/src/plans/crypto.js";
import {
  hostedCycles,
  namespaceSource,
  privateClaimSchema,
  privateCycles,
  source,
  workflow,
} from "../apps/api/src/plans/private-cycle.js";

const area = randomUUID();
const binding = {
  workspace: randomUUID(),
  organization: randomUUID(),
  area,
  target: randomUUID(),
  host: "fixture.git.onstackit.cloud",
  repository: "team/probe",
  repositoryId: 7,
  commit: "a".repeat(40),
  ca: "c".repeat(64),
  package: "d".repeat(64),
  pool: {
    network_area_id: area,
    project_id: randomUUID(),
    region: "eu01",
    hosts: { runner: "10.1.1.1" },
  },
};
const secret = vi.fn(async () => "s".repeat(64));
const build = (raw: unknown) =>
  privateCycles(
    raw,
    {} as pg.Pool,
    new ArtifactCrypto(Buffer.alloc(32).toString("base64")),
    secret,
  );
describe("private qualification", () => {
  it("accepts the exact job scope, including a missing namespace for ConfigMap jobs", () => {
    const job = { source, ca: binding.ca, package: binding.package };
    const namespace = "lza-sample";
    const plain = privateClaimSchema(binding);
    const target = privateClaimSchema({ ...binding, namespace });
    expect(plain.safeParse(job).success).toBe(true);
    expect(plain.safeParse({ ...job, namespace }).success).toBe(false);
    expect(target.safeParse({ ...job, source: namespaceSource }).success).toBe(
      false,
    );
    expect(
      target.safeParse({ ...job, namespace, source: namespaceSource }).success,
    ).toBe(true);
    expect(
      target.safeParse({
        ...job,
        namespace: "lza-other",
        source: namespaceSource,
      }).success,
    ).toBe(false);
  });
  it("pins the executable inputs", () => {
    for (const [file, expected] of [
      ["main.tf", source],
      ["../namespace/main.tf", namespaceSource],
      ["cycle.yml", workflow],
    ]) {
      const bytes = readFileSync(
        new URL(`../../../private-runner/cycle/${file}`, import.meta.url),
      );
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(expected);
    }
  });
  it("rejects reserved and malformed namespace targets", () => {
    for (const namespace of [
      "lza-runner-test",
      "default",
      "kube-system",
      "lza-../escape",
      "lza-demo-",
    ]) {
      expect(() => build([{ ...binding, namespace }])).toThrow();
    }
    expect(() =>
      build([{ ...binding, namespace: "lza-private-demo" }]),
    ).not.toThrow();
  });
  it("denies ambiguous, public or mismatched pools before credential use", () => {
    expect(() => build([binding])).not.toThrow();
    expect(() => build([binding, binding])).toThrow();
    for (const patch of [
      { hosts: {} },
      { network_area_id: randomUUID() },
      { hosts: { runner: "203.0.113.1" } },
      { hosts: { a: "10.1.1.1", b: "10.1.1.1" } },
    ]) {
      expect(() =>
        build([{ ...binding, pool: { ...binding.pool, ...patch } }]),
      ).toThrow();
    }
    expect(secret).not.toHaveBeenCalled();
  });
  it("rejects foreign targets and bad claim tokens without dispatch", async () => {
    const cycle = build([binding]);
    await expect(
      cycle.runner(randomUUID(), randomUUID(), "claim", "", {}),
    ).rejects.toThrow("unbound");
    await expect(
      cycle.runner(binding.target, randomUUID(), "claim", "Bearer wrong", {}),
    ).rejects.toThrow("forbidden");
  });
});

describe("hosted private runner bindings", () => {
  const crypto = new ArtifactCrypto(Buffer.alloc(32).toString("base64"));
  const record = {
    binding: {
      ...binding,
      platform: { apply: randomUUID(), cluster: "central" },
    },
    claim: "c".repeat(64),
    git: "fixture-token",
  };
  const load = async (input: unknown, ids = [binding.target]) => {
    const { VaultConnection } = await import(
      "../apps/api/src/storage/vault.js"
    );
    const instance = randomUUID();
    const requests: string[] = [];
    const vault = new VaultConnection(
      {
        address: "https://prod.sm.eu01.stackit.cloud",
        instance,
        username: "test",
        password: "test",
      },
      async (url) => {
        requests.push(String(url));
        if (String(url).endsWith("/login/test"))
          return Response.json({ auth: { client_token: "test" } });
        if (String(url).endsWith("/revoke-self"))
          return new Response(null, { status: 204 });
        return Response.json({ data: { data: input } });
      },
    );
    const cycle = await hostedCycles(
      JSON.stringify(ids),
      vault,
      {} as pg.Pool,
      crypto,
    );
    expect(requests.map((url) => new URL(url).pathname)).toEqual([
      "/v1/auth/userpass/login/test",
      `/v1/${instance}/data/configurator/private-runners/${binding.target}`,
      "/v1/auth/token/revoke-self",
    ]);
    return cycle;
  };
  it("loads a bound target and closes the Vault session before accepting callbacks", async () => {
    const cycles = await load(record);
    await expect(
      cycles.runner(binding.target, randomUUID(), "claim", "Bearer wrong", {}),
    ).rejects.toThrow("forbidden");
  });
  it("rejects foreign, missing or malformed bindings without printing secrets", async () => {
    for (const input of [
      { ...record, binding },
      { ...record, claim: "secret-value" },
      { ...record, binding: { ...record.binding, target: randomUUID() } },
    ]) {
      await expect(load(input)).rejects.toThrow(
        /^Private runner binding unavailable$/,
      );
    }
    await expect(
      load(record, [binding.target, binding.target]),
    ).rejects.toThrow("binding unavailable");
  });
});
