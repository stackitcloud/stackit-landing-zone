#!/usr/bin/env bash
# Isolated native mock-provider tests. Never load customer inputs or a backend.
set -euo pipefail
umask 077
app_dir="$(cd "$(dirname "$0")/.." && pwd)"
repo_dir="$(cd "$app_dir/../.." && pwd)"
tofu_bin="${LZC_TEST_TOFU_BIN:?Set LZC_TEST_TOFU_BIN to the pinned OpenTofu executable}"
case "$tofu_bin" in /*) ;; *) echo 'Use an absolute OpenTofu executable path.' >&2; exit 1 ;; esac
work_dir="$(mktemp -d "${TMPDIR:-/tmp}/lzc-application-test.XXXXXXXX")"
trap 'rm -rf "$work_dir"' EXIT
mkdir -p "$work_dir/src/application" "$work_dir/src/modules"
cp "$repo_dir/src/application/"*.tf "$work_dir/src/application/"
cp -R "$repo_dir/src/application/tests" "$work_dir/src/application/"
cp -R "$repo_dir/src/application/examples" "$work_dir/src/application/"
cp -R "$repo_dir/src/modules/." "$work_dir/src/modules/"
# No service-account, backend, TF_VAR, user CLI configuration or inherited CLI args.
# The checked-in fixtures mock every provider and run plan only.
env -i PATH="$PATH" TF_CLI_CONFIG_FILE=/dev/null TF_IN_AUTOMATION=true TF_INPUT=0 \
  "$tofu_bin" -chdir="$work_dir/src/application" init -backend=false -input=false -no-color
env -i PATH="$PATH" TF_CLI_CONFIG_FILE=/dev/null TF_IN_AUTOMATION=true TF_INPUT=0 \
  "$tofu_bin" -chdir="$work_dir/src/application" validate -no-color
env -i PATH="$PATH" TF_CLI_CONFIG_FILE=/dev/null TF_IN_AUTOMATION=true TF_INPUT=0 \
  "$tofu_bin" -chdir="$work_dir/src/application" test -json -verbose > "$work_dir/application-test.jsonl" || {
    node -e 'for (const line of require("node:fs").readFileSync(process.argv[1], "utf8").trim().split("\n")) { const event = JSON.parse(line); if (event.type === "diagnostic" || event.type === "test_summary") console.error(event["@message"]); }' "$work_dir/application-test.jsonl"
    exit 1
  }
node --input-type=module - "$work_dir/application-test.jsonl" <<'JS'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const events = readFileSync(process.argv[2], "utf8").trim().split("\n").map(line => JSON.parse(line));
function created(run) {
  const plan = events.find(event => event.type === "test_plan" && event["@testrun"] === run)?.test_plan;
  assert.ok(plan, `Missing application plan: ${run}`);
  return plan.resource_changes.filter(resource => resource.change.actions.includes("create")).map(resource => resource.address).sort();
}
const expectedRemoved = [
  "module.application.stackit_objectstorage_credential.this[0]",
  "module.application.stackit_service_account_key.automation[0]",
  "module.application.time_rotating.key_rotate[0]",
];
const original = created("public_project");
for (const resource of expectedRemoved) assert.ok(original.includes(resource), resource);
assert.deepEqual(created("application_without_static_credentials"), original.filter(address => !expectedRemoved.includes(address)));
JS
cp "$work_dir/src/application/.terraform.lock.hcl" "$work_dir/src/modules/landing-zone/.terraform.lock.hcl"
env -i PATH="$PATH" TF_CLI_CONFIG_FILE=/dev/null TF_IN_AUTOMATION=true TF_INPUT=0 \
  "$tofu_bin" -chdir="$work_dir/src/modules/landing-zone" init -backend=false -input=false -no-color
env -i PATH="$PATH" TF_CLI_CONFIG_FILE=/dev/null TF_IN_AUTOMATION=true TF_INPUT=0 \
  "$tofu_bin" -chdir="$work_dir/src/modules/landing-zone" test -no-color

# Exercise the exact source shipped in the Application Runner with compiler-produced
# Public/Corporate orders, both regions, optional networking and Observability.
application_commit="$(node --input-type=module -e 'import {applicationMvpAcceleratorCommit} from "./packages/contracts/dist/index.js"; process.stdout.write(applicationMvpAcceleratorCommit);')"
if ! git -C "$repo_dir" cat-file -e "$application_commit^{commit}" 2>/dev/null; then
  git -C "$repo_dir" fetch --no-tags https://github.com/stackitcloud/stackit-landing-zone.git "$application_commit"
fi
node "$app_dir/scripts/prepare-application-project-contract.ts" "$work_dir/pinned"
env -i PATH="$PATH" TF_CLI_CONFIG_FILE=/dev/null TF_IN_AUTOMATION=true TF_INPUT=0 \
  "$tofu_bin" -chdir="$work_dir/pinned/src/application" init -backend=false -lockfile=readonly -input=false -no-color
env -i PATH="$PATH" TF_CLI_CONFIG_FILE=/dev/null TF_IN_AUTOMATION=true TF_INPUT=0 \
  "$tofu_bin" -chdir="$work_dir/pinned/src/application" test -no-color

# Reuse the installed, checksum-locked Runner provider in a credential-free,
# local-only regression: mocks do not run the provider's IPv4 validator.
bash "$app_dir/scripts/test-application-network.sh" "$work_dir/pinned/src/application/.terraform/providers"

# Real pinned IAM provider against a loopback-only synthetic API: no cloud credentials.
LZC_TEST_TOFU_BIN="$tofu_bin" LZC_TEST_PROVIDER_MIRROR="$work_dir/pinned/src/application/.terraform/providers" \
  node "$app_dir/node_modules/vitest/vitest.mjs" run "$app_dir/tests/project-iam-native.test.ts"

# Validate the actual generated federation files alongside the pinned Application
# root. A standalone provider fixture cannot detect override-only declarations.
node --import tsx --input-type=module - "$work_dir/pinned/src/application" <<'JS'
import { writeApplicationFederationConfiguration } from "./apps/worker/src/application-audit.ts";
await writeApplicationFederationConfiguration(process.argv[2], true);
JS
env -i PATH="$PATH" TF_CLI_CONFIG_FILE=/dev/null TF_IN_AUTOMATION=true TF_INPUT=0 \
  "$tofu_bin" -chdir="$work_dir/pinned/src/application" validate -no-color
