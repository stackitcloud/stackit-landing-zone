import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveRelease } from "../../../bin/opnsense/image.mjs";
import {
  platformFirewallImage,
  platformUpgradeAcceleratorCommit,
} from "../packages/contracts/dist/index.js";

// The standalone selector checks the source tree and provider lock. Bind its
// result to the archived native revision and the worker's compiled descriptor.
const directory = new URL("../../../bin/opnsense/", import.meta.url);
const snapshot = JSON.parse(
  await readFile(new URL("snapshot.json", directory)),
);
const lock = JSON.parse(await readFile(process.argv[2]));
assert.equal(process.argv[3], platformUpgradeAcceleratorCommit);
const { manifest } = resolveRelease(
  Buffer.from(snapshot.catalogue, "base64"),
  Buffer.from(snapshot.signature, "base64"),
  await readFile(new URL("release-key.pem", directory)),
  {
    accelerator: platformUpgradeAcceleratorCommit,
    contract: 1,
    stackitProvider: "0.124.0",
    opnsenseProvider: "0.26.0",
  },
  lock,
);
assert.equal(manifest.source, platformFirewallImage.url);
assert.equal(manifest.sha256, platformFirewallImage.sha256);
assert.ok(manifest.bytes <= 1024 ** 3);
