import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { link, lstat, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";

export function retainedImageUrl(value: string) {
  if (value.length > 2048) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.search &&
      !url.hash &&
      /^[a-z0-9.-]+\.object\.storage\.eu0[12]\.onstackit\.cloud$/.test(
        url.hostname,
      )
    );
  } catch {
    return false;
  }
}

/** Restore public inspection bytes after staging, before accepting any jobs. */
export async function restoreRetainedImage(
  root: string,
  image: { sha256: string; url?: string | undefined },
  request: typeof fetch = fetch,
  shared?: { path: string; sha256: string },
) {
  if (!/^[a-f0-9]{64}$/.test(image.sha256))
    throw new Error("Invalid retained image checksum");
  const directory = join(root, "accelerator");
  const parent = await lstat(directory);
  if (!parent.isDirectory() || parent.isSymbolicLink())
    throw new Error("Invalid retained image directory");
  const target = join(directory, "firewall-image.qcow2");
  const existing = await lstat(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (existing) {
    if (
      !existing.isFile() ||
      existing.isSymbolicLink() ||
      !existing.size ||
      existing.size > 1024 ** 3
    )
      throw new Error("Invalid retained image file");
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(target)) hash.update(chunk);
    if (hash.digest("hex") !== image.sha256)
      throw new Error("Retained image checksum changed");
    return;
  }
  if (shared?.sha256 === image.sha256) {
    const source = await lstat(shared.path);
    if (
      !source.isFile() ||
      source.isSymbolicLink() ||
      !source.size ||
      source.size > 1024 ** 3 ||
      (source.mode & 0o022) !== 0
    )
      throw new Error("Invalid shared image file");
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(shared.path)) hash.update(chunk);
    if (hash.digest("hex") !== image.sha256)
      throw new Error("Shared image checksum changed");
    await link(shared.path, target);
    const linked = await lstat(target);
    if (
      !linked.isFile() ||
      linked.isSymbolicLink() ||
      linked.dev !== source.dev ||
      linked.ino !== source.ino
    ) {
      await rm(target, { force: true });
      throw new Error("Shared image changed during restoration");
    }
    return;
  }
  if (!image.url || !retainedImageUrl(image.url))
    throw new Error("Retained image URL unavailable");
  const part = join(directory, `.retained-image-${randomUUID()}.part`);
  try {
    const response = await request(image.url, {
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(180000),
    });
    if (!response.ok || !response.body)
      throw new Error("Retained image download failed");
    const length = response.headers.get("content-length");
    if (
      length !== null &&
      (!/^[0-9]+$/.test(length) ||
        Number(length) > 1024 ** 3 ||
        Number(length) === 0)
    )
      throw new Error("Retained image exceeds size limit");
    const hash = createHash("sha256");
    let size = 0;
    await pipeline(
      Readable.fromWeb(response.body as ReadableStream),
      new Transform({
        transform(chunk, _encoding, done) {
          size += chunk.length;
          if (size > 1024 ** 3)
            return done(new Error("Retained image exceeds size limit"));
          hash.update(chunk);
          done(null, chunk);
        },
      }),
      createWriteStream(part, { flags: "wx", mode: 0o600 }),
    );
    if (!size || hash.digest("hex") !== image.sha256)
      throw new Error("Retained image checksum changed");
    await rename(part, target);
  } finally {
    await rm(part, { force: true });
  }
}
