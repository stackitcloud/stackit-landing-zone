// Dev transport only. Release artifacts retain their complete, qualified provider mirror.
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, link, lstat, mkdir, readdir, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import { createGunzip, createGzip } from "node:zlib";

const pathPattern = /^registry\.opentofu\.org\/[a-z0-9-]+\/[a-z0-9-]+\/\d+\.\d+\.\d+\/linux_amd64\/terraform-provider-[a-zA-Z0-9._-]+$/;
const manifest = "dev-provider-transport.json";
const blobs = "dev-provider-payloads";
const hashPattern = /^[a-f0-9]{64}$/;
const maxBytes = 8 * 1024 ** 3;

async function digest(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
async function directory(root, path, create = false) {
  let current = root;
  for (const part of path.split("/")) {
    current = join(current, part);
    let stat = await lstat(current).catch(error => {
      if (!create || error.code !== "ENOENT") throw error;
      return null;
    });
    if (stat === null) {
      // CF's file-only ZIP/resource uploads omit directories emptied by pack().
      // Create one component at a time and inspect it; recursive mkdir could
      // follow an existing symlink outside the provider mirror.
      await mkdir(current, {mode: 0o755}).catch(error => {
        if (error.code !== "EEXIST") throw error;
      });
      stat = await lstat(current);
    }
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error("Unsafe provider directory");
  }
  return current;
}
function descriptor(raw) {
  if (!raw || typeof raw !== "object" || Object.keys(raw).sort().join() !== "entries,version" || raw.version !== 2 || !Array.isArray(raw.entries) || !raw.entries.length || raw.entries.length > 256)
    throw Error("Unsupported provider transport; use the full qualified package");
  const seen = new Set();
  let total = 0;
  for (const e of raw.entries) {
    if (!e || typeof e !== "object" || Object.keys(e).sort().join() !== "compressedSha256,mode,path,sha256,size" || typeof e.path !== "string" || !pathPattern.test(e.path) || !hashPattern.test(e.sha256) || !hashPattern.test(e.compressedSha256) || !Number.isSafeInteger(e.size) || e.size < 1 || !Number.isInteger(e.mode) || e.mode < 0 || e.mode > 0o777 || !(e.mode & 0o111) || seen.has(e.path))
      throw Error("Invalid provider transport descriptor");
    seen.add(e.path);
    total += e.size;
    if (!Number.isSafeInteger(total) || total > maxBytes) throw Error("Provider transport exceeds budget");
  }
  return raw.entries;
}

export async function pack(value) {
  const root = resolve(value), mirror = join(root, "providers");
  await directory(root, "providers");
  const entries = [];
  for (const path of (await readdir(mirror, {recursive: true})).sort()) {
    if (!pathPattern.test(path)) continue;
    await directory(root, `providers/${path.split("/").slice(0, -1).join("/")}`);
    const file = join(mirror, path), stat = await lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || !(stat.mode & 0o111)) throw Error("Invalid provider executable");
    entries.push({path, sha256: await digest(file), size: stat.size, mode: stat.mode & 0o777});
  }
  if (!entries.length) throw Error("Expected qualified Linux providers");
  // Payloads contain the qualified bytes, including locally rebuilt providers.
  // Registry packages need not have the same executable name or binary hash.
  await mkdir(join(root, blobs));
  const created = new Set();
  for (const entry of entries) {
    const blob = join(root, blobs, `${entry.sha256}.gz`);
    if (!created.has(entry.sha256)) {
      const observed = createHash("sha256"); let size = 0;
      await pipeline(createReadStream(join(mirror, entry.path)), async function* (source) {
        for await (const chunk of source) { size += chunk.length; observed.update(chunk); yield chunk; }
      }, createGzip({level: 6}), createWriteStream(blob, {flags: "wx", mode: 0o600}));
      if (size !== entry.size || observed.digest("hex") !== entry.sha256) throw Error("Qualified provider changed during packing");
      created.add(entry.sha256);
    }
    entry.compressedSha256 = await digest(blob);
  }
  descriptor({version: 2, entries});
  await writeFile(join(root, manifest), JSON.stringify({version: 2, entries}), {flag: "wx", mode: 0o600});
  // Do not remove qualified executables until every payload is safely materialized.
  for (const entry of entries) {
    const file = join(mirror, entry.path);
    await chmod(join(file, ".."), 0o755);
    await unlink(file);
  }
  console.log(`Prepared compact Dev transport for ${entries.length} qualified provider executables`);
}

export async function restore(value) {
  const root = resolve(value);
  const metadata = await lstat(join(root, manifest)).catch(e => {
    if (e.code !== "ENOENT") throw e;
    return null;
  });
  if (metadata === null) return;
  if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size > 1024 * 1024) throw Error("Invalid provider transport descriptor");
  const raw = await readFile(join(root, manifest), "utf8");
  const entries = descriptor(JSON.parse(raw));
  await directory(root, blobs);
  for (const e of entries) {
    const blob = join(root, blobs, `${e.sha256}.gz`), stat = await lstat(blob);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxBytes || await digest(blob) !== e.compressedSha256) throw Error("Provider payload digest mismatch");
  }
  for (const e of entries) {
    await directory(root, `providers/${e.path.split("/").slice(0, -1).join("/")}`, true);
    const file = join(root, "providers", e.path), temporary = `${file}.restore-${randomUUID()}`;
    let written = 0;
    try {
      await pipeline(createReadStream(join(root, blobs, `${e.sha256}.gz`)), createGunzip(), async function* (source) {
        for await (const chunk of source) {
          written += chunk.length;
          if (written > e.size) throw Error("Provider payload exceeds qualified size");
          yield chunk;
        }
      }, createWriteStream(temporary, {flags: "wx", mode: 0o600}));
      if (written !== e.size || await digest(temporary) !== e.sha256) throw Error("Restored executable differs from the qualified release");
      await chmod(temporary, e.mode);
      // Exclusive publication never overwrites an existing provider executable.
      await link(temporary, file);
    } finally { await unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error; }); }
  }
  for (const e of entries) await chmod(join(root, "providers", e.path, ".."), 0o555);
  for (const hash of new Set(entries.map(e => e.sha256))) await unlink(join(root, blobs, `${hash}.gz`));
  await rmdir(join(root, blobs));
  await unlink(join(root, manifest));
  console.log("Restored and verified all qualified Dev provider executables without registry downloads");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await ({pack,restore})[process.argv[2]](process.argv[3]);
