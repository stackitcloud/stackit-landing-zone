// One transient CF task per newly staged template checks Object Storage access.
import assert from "node:assert/strict";
import { lstat, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { platformFirewallImage, platformRunnerSourceSchema, platformUpgradeAcceleratorCommit } from "@lzc/contracts";
import { materializeFirewallImage } from "@lzc/contracts/recovery";

const source = platformRunnerSourceSchema.parse(JSON.parse(await readFile("platform-source.json")));
const lock = JSON.parse(await readFile("tools/opnsense.lock.json"));
assert.equal(source.firewallImageDelivery, "on-demand-v1");
assert.equal(source.acceleratorCommit, platformUpgradeAcceleratorCommit);
assert.equal(source.firewallImageSha256, platformFirewallImage.sha256);
assert.equal(lock.sha256, source.firewallImageSha256);
await assert.rejects(lstat("accelerator/firewall-image.qcow2"), { code: "ENOENT" });
const work = await mkdtemp(join(tmpdir(), "lzc-image-check-"));
try {
  await materializeFirewallImage(work, platformFirewallImage);
  console.log("Verified OPNsense", lock.release, lock.sha256);
} finally {
  await rm(work, { recursive: true, force: true });
}
