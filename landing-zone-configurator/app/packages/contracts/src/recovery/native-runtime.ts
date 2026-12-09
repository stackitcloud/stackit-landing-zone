import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const sha = z.string().regex(/^[a-f0-9]{64}$/);
const version = z.string().regex(/^\d+\.\d+\.\d+$/);
const fileSchema = z.strictObject({
  name: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}$/),
  sha256: sha,
});
export const nativeRuntimeSchema = z.strictObject({
  schemaVersion: z.literal(1),
  toolchain: z.string().regex(/^go\d+\.\d+\.\d+$/),
  recipeSha256: sha,
  engine: z.strictObject({
    version,
    sha256: sha,
    file: z.literal("tofu-native").optional(),
  }),
  providers: z
    .array(
      z.strictObject({
        address: z
          .string()
          .regex(/^registry\.opentofu\.org\/[a-z0-9-]+\/[a-z0-9-]+$/),
        version,
        files: z.array(fileSchema).min(1).max(16),
      }),
    )
    .min(1)
    .max(32),
});
type NativeRuntime = z.infer<typeof nativeRuntimeSchema>;
const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");

async function fileHash(path: string) {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink())
    throw Error("Invalid native runtime file");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** The manifest is inside tools/, and therefore inside both inspection identities. */
export async function readNativeRuntime(
  root: string,
): Promise<NativeRuntime | null> {
  const path = join(root, "tools/native-runtime.json");
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  // Old, exactly bound packages remain readable until explicitly migrated.
  if (!info) return null;
  if (!info.isFile() || info.isSymbolicLink() || info.size > 256 * 1024)
    throw Error("Invalid native runtime manifest");
  const manifest = nativeRuntimeSchema.parse(
    JSON.parse(await readFile(path, "utf8")),
  );
  const identities = manifest.providers.map((p) => `${p.address}/${p.version}`);
  if (new Set(identities).size !== identities.length)
    throw Error("Duplicate native provider");
  if (
    (await fileHash(join(root, "tools", manifest.engine.file ?? "tofu"))) !==
    manifest.engine.sha256
  )
    throw Error("Native engine checksum mismatch");
  return manifest;
}

/** Derive a job-only lock from the verified source lock; never mutate source roots. */
export async function prepareNativeProviderLock(root: string, work: string) {
  const manifest = await readNativeRuntime(root);
  if (!manifest) return null;
  const lockPath = join(work, ".terraform.lock.hcl");
  const info = await lstat(lockPath);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 1024 * 1024)
    throw Error("Invalid native source lock");
  const original = await readFile(lockPath, "utf8");
  const proofPath = join(work, "lzc-native-lock.json");
  const previous = await lstat(proofPath).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    },
  );
  const manifestSha256 = digest(
    await readFile(join(root, "tools/native-runtime.json")),
  );
  if (previous) {
    if (!previous.isFile() || previous.isSymbolicLink() || previous.size > 4096)
      throw Error("Invalid native lock proof");
    const proof = z
      .strictObject({
        schemaVersion: z.literal(1),
        sourceLockSha256: sha,
        effectiveLockSha256: sha,
        manifestSha256: sha,
      })
      .parse(JSON.parse(await readFile(proofPath, "utf8")));
    if (
      proof.effectiveLockSha256 !== digest(original) ||
      proof.manifestSha256 !== manifestSha256
    )
      throw Error("Native lock proof changed");
    // Recheck binaries below even when the effective lock is already present.
  }
  const matches = [
    ...original.matchAll(/^provider "([^"]+)" \{\n([\s\S]*?)^\}/gm),
  ];
  if (!matches.length) throw Error("Missing native provider lock");
  let effective = original;
  const seen = new Set<string>();
  for (const match of matches) {
    const address = match[1]!;
    const selected = /^\s*version\s*=\s*"(\d+\.\d+\.\d+)"\s*$/m.exec(
      match[2]!,
    )?.[1];
    const provider = manifest.providers.find(
      (p) => p.address === address && p.version === selected,
    );
    if (!provider || seen.has(address))
      throw Error("Unreviewed native provider selection");
    seen.add(address);
    const directory = join(
      root,
      "providers",
      address,
      provider.version,
      "linux_amd64",
    );
    const directoryInfo = await lstat(directory);
    if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink())
      throw Error("Invalid native provider directory");
    const names = provider.files.map((file) => file.name).sort();
    if (
      new Set(names).size !== names.length ||
      JSON.stringify((await readdir(directory)).sort()) !==
        JSON.stringify(names)
    )
      throw Error("Native provider inventory mismatch");
    const hash = createHash("sha256");
    for (const name of names) {
      const actual = await fileHash(join(directory, name));
      if (actual !== provider.files.find((file) => file.name === name)!.sha256)
        throw Error("Native provider checksum mismatch");
      // OpenTofu's h1 directory hash (Go dirhash.Hash1), including license files.
      hash.update(`${actual}  ${name}\n`);
    }
    const hashes = `  hashes = [\n    "h1:${hash.digest("base64")}",\n  ]`;
    const block = match[0];
    if ((block.match(/\bhashes\s*=\s*\[/g) ?? []).length !== 1)
      throw Error("Invalid native provider hashes");
    effective = effective.replace(
      block,
      block.replace(/^\s*hashes\s*=\s*\[[^\]]*\]/m, `\n${hashes}`),
    );
  }
  if (previous && effective !== original)
    throw Error("Native effective lock changed");
  if (previous)
    return JSON.parse(await readFile(proofPath, "utf8")) as {
      schemaVersion: number;
      sourceLockSha256: string;
      effectiveLockSha256: string;
      manifestSha256: string;
    };
  const proof = {
    schemaVersion: 1,
    sourceLockSha256: digest(original),
    effectiveLockSha256: digest(effective),
    manifestSha256,
  };
  await writeFile(lockPath, effective, { mode: 0o600 });
  await writeFile(join(work, "lzc-native-lock.json"), JSON.stringify(proof), {
    mode: 0o600,
    flag: "wx",
  });
  return proof;
}
