import { createHash } from "node:crypto";
import { createReadStream, type BigIntStats } from "node:fs";
import { link, lstat, rm } from "node:fs/promises";
import { join } from "node:path";
import { materializeFirewallImage } from "@lzc/contracts/recovery";

export { retainedImageUrl } from "@lzc/contracts/recovery";

export function restoreRetainedImage(
  root: string,
  image: { sha256: string; url?: string | undefined },
  request: typeof fetch = fetch,
  shared?: { path: string; sha256: string },
  startup?: StartupImages,
) {
  if (startup && shared?.sha256 === image.sha256)
    return startup.link(shared.path, root, image.sha256);

  return materializeFirewallImage(
    join(root, "accelerator"),
    image,
    request,
    shared,
  );
}

// One serial catalogue load only. Each package still hashes every byte (including
// the image) against its own immutable ID before executing the engine probe.
export class StartupImages {
  #verified = new Map<string, BigIntStats>();

  async verify(path: string, sha: string) {
    const before = await lstat(path, { bigint: true });
    if (!before.isFile() || before.size <= 0n || before.size > 1024n ** 3n)
      throw new Error("Invalid packaged firewall image");
    if (this.#matches(before, sha)) return;
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(path, {
      highWaterMark: 1024 * 1024,
    }))
      hash.update(chunk);
    if (hash.digest("hex") !== sha)
      throw new Error("Packaged firewall image checksum mismatch");
    const after = await lstat(path, { bigint: true });
    if (!sameFile(before, after) || before.ctimeNs !== after.ctimeNs)
      throw new Error("Packaged firewall image changed during verification");
    this.#verified.set(sha, after);
  }

  #matches(file: BigIntStats, sha: string) {
    const prior = this.#verified.get(sha);
    return prior && sameFile(prior, file) && prior.ctimeNs === file.ctimeNs;
  }

  async link(source: string, root: string, sha: string) {
    const directory = join(root, "accelerator");
    if (!(await lstat(directory)).isDirectory())
      throw new Error("Invalid retained image directory");
    const target = join(directory, "firewall-image.qcow2");
    await this.verify(source, sha);
    const before = this.#verified.get(sha)!;
    if ((before.mode & 0o022n) !== 0n)
      throw new Error("Invalid shared image file");
    try {
      await link(source, target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      return this.verify(target, sha);
    }
    // A hard link changes ctime and the link count but never the file contents.
    const linked = await lstat(target, { bigint: true });
    if (!sameFile(before, linked) || linked.nlink !== before.nlink + 1n) {
      await rm(target, { force: true });
      throw new Error("Shared image changed during restoration");
    }
    this.#verified.set(sha, linked);
  }
}
function sameFile(a: BigIntStats, b: BigIntStats) {
  return (
    a.dev === b.dev &&
    a.ino === b.ino &&
    a.size === b.size &&
    a.mode === b.mode &&
    a.mtimeNs === b.mtimeNs
  );
}
