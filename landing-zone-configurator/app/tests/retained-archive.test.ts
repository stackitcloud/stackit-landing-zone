import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { restoreRetainedArchive } from "../apps/api/src/plans/retained-archive.js";

const codec = fileURLToPath(
  new URL("../apps/api/assets/retained-runtime.py", import.meta.url),
);
async function fixture(encoding: "gzip" | "xz" = "gzip") {
  const root = await mkdtemp(join(tmpdir(), "lzc-runtime-archive-"));
  const inspection = join(root, "current"),
    prefix = join(inspection, "runtime/python/usr");
  const system = JSON.parse(
    execFileSync(
      "python3",
      ["-c", "import sys,json;print(json.dumps([sys.executable,sys.prefix]))"],
      { encoding: "utf8" },
    ),
  );
  await mkdir(join(prefix, "bin"), { recursive: true });
  await chmod(inspection, 0o700);
  await symlink(join(system[1], "lib"), join(prefix, "lib"));
  await symlink(system[0], join(prefix, "bin/python3.10"));
  const source = join(root, "source");
  await mkdir(source);
  await writeFile(join(source, "engine"), "original qualified engine");
  await chmod(join(source, "engine"), 0o555);
  const destination = join(root, "kept"),
    archive = `${destination}.tar.${encoding === "xz" ? "xz" : "gz"}`;
  const sha = execFileSync(
    "python3",
    [codec, "pack", source, archive, encoding],
    {
      encoding: "utf8",
    },
  ).trim();
  return { root, inspection, destination, archive, sha };
}
it("restores exact archived runtime bytes before inspection and reuses a complete root", async () => {
  const f = await fixture();
  try {
    await restoreRetainedArchive(f.destination, f.sha, f.inspection);
    expect(await readFile(join(f.destination, "engine"), "utf8")).toBe(
      "original qualified engine",
    );
    expect((await lstat(join(f.destination, "engine"))).mode & 0o111).toBe(
      0o111,
    );
    expect((await lstat(f.destination)).mode & 0o022).toBe(0);
    await restoreRetainedArchive(f.destination, f.sha, f.inspection);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
it("rejects corrupted archives without a partial root and retries after a clean source is provided", async () => {
  const f = await fixture();
  try {
    const original = await readFile(f.archive);
    await writeFile(f.archive, "incomplete compressed bytes");
    await expect(
      restoreRetainedArchive(f.destination, f.sha, f.inspection),
    ).rejects.toBeDefined();
    const damaged = createHash("sha256")
      .update("incomplete compressed bytes")
      .digest("hex");
    await expect(
      restoreRetainedArchive(f.destination, damaged, f.inspection),
    ).rejects.toBeDefined();
    expect(
      (await readdir(f.root)).some((name) => name.startsWith(".restore-")),
    ).toBe(false);
    await expect(lstat(f.destination)).rejects.toMatchObject({
      code: "ENOENT",
    });
    await writeFile(f.archive, original);
    await restoreRetainedArchive(f.destination, f.sha, f.inspection);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
it("rejects linked archives and destinations", async () => {
  const f = await fixture();
  try {
    await rm(f.archive);
    await symlink(join(f.root, "source/engine"), f.archive);
    await expect(
      restoreRetainedArchive(f.destination, f.sha, f.inspection),
    ).rejects.toThrow("Invalid retained archive");
    await symlink(join(f.root, "source"), f.destination);
    await expect(
      restoreRetainedArchive(f.destination, f.sha, f.inspection),
    ).rejects.toThrow("Unsafe retained archive destination");
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

it("restores checksum-pinned XZ archives using the qualified Python environment", async () => {
  const f = await fixture("xz");
  try {
    await restoreRetainedArchive(f.destination, f.sha, f.inspection, "xz");
    expect(await readFile(join(f.destination, "engine"), "utf8")).toBe(
      "original qualified engine",
    );
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

it("shares only verified byte-identical engine files without granting write permission", async () => {
  const f = await fixture();
  try {
    const donor = join(f.inspection, "engine");
    await writeFile(donor, "original qualified engine");
    await chmod(donor, 0o555);
    await restoreRetainedArchive(f.destination, f.sha, f.inspection);
    const result = await lstat(join(f.destination, "engine"));
    expect(result.ino).toBe((await lstat(donor)).ino);
    expect(result.mode & 0o222).toBe(0);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
