import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  prepareNativeProviderLock,
  readNativeRuntime,
} from "../packages/contracts/src/recovery/native-runtime.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((p) => rm(p, { recursive: true, force: true })),
  );
});
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const lock = `provider "registry.opentofu.org/hashicorp/time" {
  version = "0.14.2"
  constraints = "0.14.2"
  hashes = [
    "zh:${"1".repeat(64)}",
  ]
}
`;
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "native-runtime-"));
  directories.push(root);
  const work = join(root, "job");
  const mirror = join(
    root,
    "providers/registry.opentofu.org/hashicorp/time/0.14.2/linux_amd64",
  );
  await Promise.all([
    mkdir(work),
    mkdir(join(root, "tools")),
    mkdir(mirror, { recursive: true }),
  ]);
  await writeFile(join(root, "tools/tofu"), "engine");
  await writeFile(join(mirror, "terraform-provider-time"), "provider");
  await writeFile(join(mirror, "LICENSE"), "license");
  await writeFile(join(work, ".terraform.lock.hcl"), lock);
  const manifest = {
    schemaVersion: 1,
    toolchain: "go1.27.5",
    recipeSha256: "2".repeat(64),
    engine: { version: "1.12.6", sha256: sha("engine") },
    providers: [
      {
        address: "registry.opentofu.org/hashicorp/time",
        version: "0.14.2",
        files: [
          { name: "terraform-provider-time", sha256: sha("provider") },
          { name: "LICENSE", sha256: sha("license") },
        ],
      },
    ],
  };
  await writeFile(
    join(root, "tools/native-runtime.json"),
    JSON.stringify(manifest),
  );
  return { root, work, mirror, manifest };
}
test("binds patched bytes without changing source versions or constraints", async () => {
  const { root, work } = await fixture();
  const result = await prepareNativeProviderLock(root, work);
  const effective = await readFile(join(work, ".terraform.lock.hcl"), "utf8");
  const expected = createHash("sha256")
    .update(
      `${sha("license")}  LICENSE\n${sha("provider")}  terraform-provider-time\n`,
    )
    .digest("base64");
  expect(effective).toContain(`"h1:${expected}"`);
  expect(effective).not.toContain('"zh:');
  expect(effective).toContain('constraints = "0.14.2"');
  expect(result?.sourceLockSha256).toBe(sha(lock));
  expect(result?.effectiveLockSha256).toBe(sha(effective));
  expect(
    JSON.parse(await readFile(join(work, "lzc-native-lock.json"), "utf8")),
  ).toEqual(result);
});
test("rejects a tampered provider before modifying the job lock", async () => {
  const { root, work, mirror } = await fixture();
  await writeFile(join(mirror, "terraform-provider-time"), "different");
  await expect(prepareNativeProviderLock(root, work)).rejects.toThrow(
    "checksum mismatch",
  );
  expect(await readFile(join(work, ".terraform.lock.hcl"), "utf8")).toBe(lock);
});
test("repeated initialization keeps the same effective lock and still checks binaries", async () => {
  const { root, work, mirror } = await fixture();
  const proof = await prepareNativeProviderLock(root, work);
  expect(await prepareNativeProviderLock(root, work)).toEqual(proof);
  await writeFile(
    join(mirror, "terraform-provider-time"),
    "tampered-after-init",
  );
  await expect(prepareNativeProviderLock(root, work)).rejects.toThrow(
    "checksum mismatch",
  );
});
test("a recorded lock proof cannot authorize other provider checksums", async () => {
  const { root, work } = await fixture();
  await prepareNativeProviderLock(root, work);
  const changed = (
    await readFile(join(work, ".terraform.lock.hcl"), "utf8")
  ).replace(/h1:[^"]+/, "h1:other");
  await writeFile(join(work, ".terraform.lock.hcl"), changed);
  const path = join(work, "lzc-native-lock.json");
  const proof = JSON.parse(await readFile(path, "utf8"));
  proof.effectiveLockSha256 = sha(changed);
  await writeFile(path, JSON.stringify(proof));
  await expect(prepareNativeProviderLock(root, work)).rejects.toThrow(
    "Native effective lock changed",
  );
});
test("rejects unrecorded mirror files", async () => {
  const { root, work, mirror } = await fixture();
  await writeFile(join(mirror, "extra"), "extra");
  await expect(prepareNativeProviderLock(root, work)).rejects.toThrow(
    "inventory mismatch",
  );
});
test("rejects provider version changes", async () => {
  const { root, work } = await fixture();
  await writeFile(
    join(work, ".terraform.lock.hcl"),
    lock.replaceAll("0.14.2", "0.14.1"),
  );
  await expect(prepareNativeProviderLock(root, work)).rejects.toThrow(
    "Unreviewed native provider",
  );
});
test("rejects a changed engine", async () => {
  const { root } = await fixture();
  await writeFile(join(root, "tools/tofu"), "wrong");
  await expect(readNativeRuntime(root)).rejects.toThrow(
    "engine checksum mismatch",
  );
});
test("rejects symlinked provider bytes", async () => {
  const { root, work, mirror } = await fixture();
  await rm(join(mirror, "terraform-provider-time"));
  await symlink(
    join(root, "tools/tofu"),
    join(mirror, "terraform-provider-time"),
  );
  await expect(prepareNativeProviderLock(root, work)).rejects.toThrow(
    "Invalid native runtime file",
  );
});
test("old immutable packages require no fabricated replacement lock", async () => {
  const root = await mkdtemp(join(tmpdir(), "native-runtime-"));
  directories.push(root);
  expect(await prepareNativeProviderLock(root, root)).toBeNull();
});
