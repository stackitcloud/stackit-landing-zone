import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolveRelease } from "../../../bin/opnsense/image.mjs";
import {
  platformFirewallImage,
  platformUpgradeAcceleratorCommit,
  previousHaAddressPlatform,
} from "../packages/contracts/dist/index.js";

// The standalone selector checks the source tree and provider lock. Bind its
// result to the archived native revision and the worker's compiled descriptor.
const directory = new URL("../../../bin/opnsense/", import.meta.url);
const snapshot = JSON.parse(
  await readFile(new URL("snapshot.json", directory)),
);
const lock = JSON.parse(await readFile(process.argv[2]));
assert.equal(process.argv[3], platformUpgradeAcceleratorCommit);
// Only the platform outside the signed firewall boundary has changed.
// Require identical Git trees, provider lock and bootstrap before reusing it.
assert.equal(snapshot.accelerator, previousHaAddressPlatform);
execFileSync(
  "git",
  [
    "diff",
    "--exit-code",
    "--quiet",
    previousHaAddressPlatform,
    platformUpgradeAcceleratorCommit,
    "--",
    "src/modules/connectivity",
    "src/modules/firewall-config",
    "src/_firewall-bootstrap.tf",
    "src/.terraform.lock.hcl",
    "src/providers.tf",
    "src/main.tf",
  ],
  { cwd: new URL("../../../", import.meta.url) },
);
const { manifest } = resolveRelease(
  Buffer.from(snapshot.catalogue, "base64"),
  Buffer.from(snapshot.signature, "base64"),
  await readFile(new URL("release-key.pem", directory)),
  {
    accelerator: previousHaAddressPlatform,
    contract: 1,
    stackitProvider: "0.124.0",
    opnsenseProvider: "0.26.0",
  },
  lock,
);
assert.equal(manifest.source, platformFirewallImage.url);
assert.equal(manifest.sha256, platformFirewallImage.sha256);
assert.ok(manifest.bytes <= 1024 ** 3);
