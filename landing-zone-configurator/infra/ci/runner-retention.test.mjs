import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const script = new URL("./stage-release-runner.sh", import.meta.url).pathname;
const digest = "a".repeat(64);

for (const mode of ["new", "reuse", "wrong-droplet", "lookup-error"]) {
  test(`staging a retained runner: ${mode}`, (t) => {
    const dir = mkdtempSync(join(tmpdir(), "lzc-runner-retention-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(join(dir, ".local"));
    writeFileSync(join(dir, ".local/runner.sha256"), `${digest}  runner.tar.gz\n`);
    writeFileSync(join(dir, "node"), '#!/bin/sh\necho "publish $LZC_RUNNER_DROPLET_ID" >> "$CALLS"\n', {mode: 0o700});
    writeFileSync(join(dir, "cf"), `#!/bin/bash
echo "$*" >> "$CALLS"
case "$1 $2" in
  'org '* ) echo org;;
  'space '* ) echo space;;
  'app '* ) echo app;;
  'curl /v3/apps?'*)
    case "$MODE" in
      lookup-error) exit 1;;
      new) echo '{"pagination":{"total_results":0},"resources":[]}';;
      *) echo '{"pagination":{"total_results":1},"resources":[{"guid":"app"}]}';;
    esac;;
  'curl /v3/apps/app/droplets/current')
    echo '{"state":"STAGED","guid":"droplet"}';;
  'curl /v3/apps/app')
    approved=droplet
    if [[ "$MODE" == wrong-droplet ]]; then approved=obsolete; fi
    printf '{"metadata":{"annotations":{"lzc-qualified-runtime":"app:%s:%s"}}}\\n' "$approved" "$DIGEST";;
esac
`, {mode: 0o700});
    const calls = join(dir, "calls");
    const result = spawnSync("bash", [script], {cwd: dir, encoding: "utf8", env: {
      PATH: dir + ":" + process.env.PATH,
      MODE: mode, DIGEST: digest, CALLS: calls, LZC_PRIVATE: dir,
      LZC_RUNNER_ORG_NAME: "test", LZC_RUNNER_ORG_ID: "org", LZC_RUNNER_SPACE_ID: "space",
      LZC_RUNNER_CF_USERNAME: "test", LZC_RUNNER_CF_PASSWORD: "test", CF_API_URL: "test",
      GITHUB_RUN_ID: "run", GITHUB_STEP_SUMMARY: join(dir, "summary"),
    }});
    const log = readFileSync(calls, "utf8");
    assert.equal(result.status === 0, ["new", "reuse"].includes(mode), result.stderr);
    assert.equal(log.includes("push --task"), mode === "new");
    assert.equal(log.includes("publish droplet"), ["new", "reuse"].includes(mode));
    if (mode === "new") {
      assert.ok(log.includes(`LZC_RUNNER_TEMPLATE_NAME=lzc-plan-template-${digest}`));
      assert.ok(log.indexOf("publish droplet") > log.indexOf("--name application-engine-run"));
    }
  });
}
