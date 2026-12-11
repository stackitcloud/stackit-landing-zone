import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";

const gate = new URL("./require-attestation.sh", import.meta.url);
const workflow = readFileSync(new URL("../../../.github/workflows/configurator-production.yml", import.meta.url), "utf8");
const check = (...outcomes) => spawnSync("bash", [gate.pathname, ...outcomes], { encoding: "utf8" }).status;

test("publication requires a real successful outcome, including after failed attempts", () => {
  for (const a of ["success", "failure", "skipped"])
    for (const b of ["success", "failure", "skipped"])
      for (const c of ["success", "failure", "skipped"])
        assert.equal(check(a, b, c), [a, b, c].includes("success") ? 0 : 1, [a,b,c].join(","));
});
test("missing, cancelled, neutral or unrecognized outcomes never authorize publication", () => {
  assert.notEqual(check(), 0);
  assert.notEqual(check("success"), 0);
  for (const value of ["", "cancelled", "neutral", "true", "SUCCESS"])
    assert.notEqual(check("success", value, "skipped"), 0);
});
test("both mandatory attestations retry the same pinned action and subjects before publication", () => {
  const publish = workflow.indexOf("      - name: Publish versioned release");
  for (const prefix of ["attest_assets", "attest_admission"]) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const at = workflow.indexOf(`        id: ${prefix}_${attempt}\n`);
      assert(at > 0 && at < publish);
      const block = workflow.slice(at, workflow.indexOf("      - name:", at));
      assert.match(block, /continue-on-error: true/);
      assert.match(block, /uses: actions\/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8/);
      assert.match(block, prefix === "attest_assets" ? /subject-path: \|\n            landing-zone-configurator\/\.local\/configurator-release.tar.gz\n            landing-zone-configurator\/\.local\/production-release.json\n            landing-zone-configurator\/\.local\/inventory.json/ : /subject-path: \|\n            landing-zone-configurator\/\.local\/security-review.json/);
      if (prefix === "attest_admission") assert.match(block, /if: inputs.security_review/);
      for (let prior = 1; prior < attempt; prior++)
        assert(block.includes(`steps.${prefix}_${prior}.outcome == 'failure'`));
    }
    const at = workflow.indexOf(`      - name: Require successful ${prefix} attestation`);
    assert(at > workflow.indexOf(`        id: ${prefix}_3`) && at < publish);
    const block = workflow.slice(at, workflow.indexOf("      - name:", at + 10));
    assert.match(block, /if: always\(\) && !cancelled\(\)/);
    if (prefix === "attest_admission") assert.match(block, /&& inputs.security_review/);
    assert(!block.includes("continue-on-error"));
    assert.match(block, /bash infra\/ci\/require-attestation.sh/);
    for (let i=1;i<=3;i++) assert(block.includes(`steps.${prefix}_${i}.outcome`));
  }
  assert.equal((workflow.match(/run: sleep 20/g) ?? []).length, 4);
  const publishing = workflow.slice(publish, workflow.indexOf("\n  source:", publish));
  assert(!publishing.includes("if: always()"));
  assert(!publishing.includes("continue-on-error"));
});
