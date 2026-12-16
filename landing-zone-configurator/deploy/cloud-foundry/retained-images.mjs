// Historical images travel by immutable URL and checksum, like the current image.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { link, lstat, readFile, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { prepareFirewallImage } from "./firewall-image.mjs";

const digest = /^[a-f0-9]{64}$/;
export async function omitHistoricalImage(root, expected) {
  if (!digest.test(expected)) throw Error("Invalid historical image digest");
  const file = resolve(root, "accelerator/firewall-image.qcow2");
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || !info.size || info.size > 1024**3)
    throw Error("Invalid historical image file");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  if (hash.digest("hex") !== expected) throw Error("Historical image checksum mismatch");
  await unlink(file);
}

export async function restoreHistoricalImages(build, cache, prepare = prepareFirewallImage) {
  const raw = await readFile(resolve(build, "retained-runners.json"), "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (raw === null) return;
  const entries = JSON.parse(raw);
  if (!Array.isArray(entries) || entries.length > 32) throw Error("Invalid historical image catalogue");
  const seen = new Map();
  const images = new Map();
  for (const entry of entries) {
    const key = entry.inspectionArchiveKey ?? entry.archiveSha256;
    if (!digest.test(entry.archiveSha256) || !digest.test(key))
      throw Error("Invalid historical package path");
    const descriptor = JSON.stringify([entry.platformInspectionId,entry.applicationInspectionId,entry.engineVersion,entry.firewallImageSha256,entry.firewallImageDelivery]);
    if(seen.has(key)){if(seen.get(key)!==descriptor)throw Error("Conflicting historical package identity");continue;}
    seen.set(key,descriptor);
    if (entry.firewallImageDelivery === "on-demand-v1" && digest.test(entry.firewallImageSha256)) continue;
    if (!entry.firewallImageSha256) continue;
    if (!digest.test(entry.firewallImageSha256)) throw Error("Invalid historical image digest");
    const root = resolve(build, "retained-inspection", key);
    const info = await lstat(root);
    if (!info.isDirectory() || info.isSymbolicLink()) throw Error("Invalid historical package directory");
    const present = await lstat(resolve(root,"accelerator/firewall-image.qcow2")).catch(error => {
      if (error.code !== "ENOENT") throw error; return null;
    });
    if (present) continue; // Full fingerprint validation follows in the release verifier.
    const { platformFirewallImage } = await import(pathToFileURL(resolve(root, "packages/contracts/dist/index.js")));
    const source = JSON.parse(await readFile(resolve(root, "platform-source.json"), "utf8"));
    if (platformFirewallImage?.sha256 !== entry.firewallImageSha256 || source.firewallImageSha256 !== entry.firewallImageSha256)
      throw Error("Historical image does not match the retained source");
    const target = resolve(root, "accelerator/firewall-image.qcow2");
    const verified = images.get(entry.firewallImageSha256);
    // consume moves the cache entry. Share the verified file for this isolated
    // capture only. Each package still undergoes its full native fingerprint.
    if (verified) {
      if (!(await lstat(verified)).isFile()) throw Error("Invalid historical image source");
      await link(verified, target);
    } else {
      await prepare(platformFirewallImage, resolve(cache, "lzc-firewall-images"), target, { consume: true });
      images.set(entry.firewallImageSha256, target);
    }
  }
}
