import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type pg from "pg";
import { describe, expect, it, vi } from "vitest";
import { ArtifactCrypto } from "../apps/api/src/plans/crypto.js";
import {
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
