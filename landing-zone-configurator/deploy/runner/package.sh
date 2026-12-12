#!/usr/bin/env bash
# Run in CI from landing-zone-configurator/app after the ordinary application build.
set -euo pipefail
if [[ "${LZC_HOSTED_EXECUTION_PACKAGE:-false}" == true ]]; then
	test -n "${LZC_NATIVE_BUILDS:-}" || { echo 'Reviewed native security builds are required for hosted runners' >&2; exit 1; }
fi
tofu_bin=${LZC_PACKAGE_TOFU_BIN:-$(command -v tofu)}
package_engine=${LZC_PACKAGE_TOFU_VERSION:-1.12.6}
case "$package_engine" in 1.12.5|1.12.6) ;; *) echo 'Unqualified Runner engine' >&2; exit 1 ;; esac
"$tofu_bin" version -json | node --input-type=module -e 'let input=""; for await (const chunk of process.stdin) input+=chunk; if (JSON.parse(input).terraform_version !== process.argv[1]) throw new Error("Runner package engine mismatch");' "$package_engine"
if [[ "${LZC_PACKAGE_APPLICATION_ROOT:-false}" == "true" ]]; then
	test "${LZC_LOCAL_RUNNER_PACKAGE:-false}" == "true" || test "${LZC_HOSTED_EXECUTION_PACKAGE:-false}" == "true"
fi
if [[ "${LZC_PACKAGE_PLATFORM_UPGRADE_ROOT:-false}" == "true" ]]; then
	test "${LZC_LOCAL_RUNNER_PACKAGE:-false}" == "true" || test "${LZC_HOSTED_EXECUTION_PACKAGE:-false}" == "true"
fi
runner_dir=../.local/runner
provider_platform=linux_amd64
if [[ "${LZC_LOCAL_RUNNER_PACKAGE:-false}" == "true" ]]; then
	runner_dir=${LZC_RUNNER_PACKAGE_DIR:-../.local/runner-local}
	test ! -e "$runner_dir"
	case "$(uname -s):$(uname -m)" in
		Darwin:arm64) provider_platform=darwin_arm64 ;;
		Darwin:x86_64) provider_platform=darwin_amd64 ;;
		Linux:x86_64) provider_platform=linux_amd64 ;;
		Linux:aarch64) provider_platform=linux_arm64 ;;
		*) exit 1 ;;
	esac
fi
mkdir -p "$runner_dir/apps/worker" "$runner_dir/packages/contracts" "$runner_dir/tools" "$runner_dir/providers" "$runner_dir/accelerator"
chmod 700 "$runner_dir"
cp package.json package-lock.json "$runner_dir/"
cp apps/worker/package.json "$runner_dir/apps/worker/"
cp -R apps/worker/dist "$runner_dir/apps/worker/"
cp packages/contracts/package.json "$runner_dir/packages/contracts/"
cp -R packages/contracts/dist "$runner_dir/packages/contracts/"
(cd "$runner_dir" && npm ci --omit=dev --ignore-scripts --workspace=@lzc/worker --workspace=@lzc/contracts)
if [[ "${LZC_LOCAL_RUNNER_PACKAGE:-false}" == "true" ]]; then
	mkdir -p "$runner_dir/runtime/bin"
	cp "$(node -p 'process.execPath')" "$runner_dir/runtime/bin/node"
else
	cp -R ../.local/release/runtime "$runner_dir/"
fi
cp "$tofu_bin" "$runner_dir/tools/tofu"
if [[ "${LZC_LOCAL_RUNNER_PACKAGE:-false}" != "true" ]]; then
	node --use-system-ca ../deploy/runner/package-python.mjs "$runner_dir"
fi
cp ../deploy/runner/run-plan.sh ../deploy/runner/runner.tfrc "$runner_dir/"
platform_commit=a256f6896d11134fdc351786f1be5eba4e56b2e2
if [[ "${LZC_PACKAGE_PLATFORM_UPGRADE_ROOT:-false}" == "true" ]]; then
	platform_commit=$(node --input-type=module -e 'import {platformUpgradeAcceleratorCommit} from "./packages/contracts/dist/index.js"; process.stdout.write(platformUpgradeAcceleratorCommit)')
else
	git fetch --no-tags https://github.com/stackitcloud/stackit-landing-zone.git "$platform_commit"
fi
if [[ "${LZC_HOSTED_EXECUTION_PACKAGE:-false}" == "true" && "${LZC_PACKAGE_PLATFORM_UPGRADE_ROOT:-false}" == "true" ]]; then
	git fetch --no-tags https://github.com/stackitcloud/stackit-landing-zone.git "$platform_commit"
fi
git -C "$(git rev-parse --show-toplevel)" archive "$platform_commit" src | tar -x --strip-components=1 -C "$runner_dir/accelerator"
if [[ "${LZC_LOCAL_RUNNER_PACKAGE:-false}" != "true" && -f "$runner_dir/accelerator/tests/test_firewall_initialization.py" ]]; then
	"$runner_dir/tools/python3" "$runner_dir/accelerator/tests/test_firewall_initialization.py"
fi
if [[ "${LZC_HOSTED_EXECUTION_PACKAGE:-false}" == true || "${LZC_LOCAL_ON_DEMAND_IMAGE:-false}" == true ]]; then
    node ../../bin/opnsense-image.mjs select "$runner_dir/tools/opnsense.lock.json"
    node scripts/verify-image-selection.mjs "$runner_dir/tools/opnsense.lock.json" "$platform_commit"
    cp ../deploy/runner/check-image.mjs "$runner_dir/tools/"
fi
node scripts/prepare-firewall-image.mjs "$(cd "$runner_dir/accelerator" && pwd)"
node --input-type=module -e 'import {writeFileSync} from "node:fs"; import {platformFirewallImage,platformRunnerSourceSchema,platformUpgradeAcceleratorCommit} from "./packages/contracts/dist/index.js"; writeFileSync(process.argv[1], JSON.stringify(platformRunnerSourceSchema.parse({schemaVersion:1,acceleratorCommit:process.argv[2],firewallImageSha256:platformFirewallImage.sha256,...(process.argv[2]===platformUpgradeAcceleratorCommit?{ephemeralFirewallAccess:1}:{})})), {flag:"wx",mode:0o600})' "$runner_dir/platform-source.json" "$platform_commit"
if [[ "${LZC_PACKAGE_PLATFORM_UPGRADE_ROOT:-false}" != "true" ]]; then
  cp ../deploy/runner/accelerator.lock.hcl "$runner_dir/accelerator/.terraform.lock.hcl"
fi
node --input-type=module -e 'import {readFileSync} from "node:fs"; import {createHash} from "node:crypto"; import {platformProviderLock} from "./packages/contracts/dist/index.js"; if (createHash("sha256").update(readFileSync(process.argv[1])).digest("hex") !== platformProviderLock(process.argv[2])) process.exit(1)' "$runner_dir/accelerator/.terraform.lock.hcl" "$platform_commit"
"$tofu_bin" -chdir="$runner_dir/accelerator" init -backend=false -input=false -lockfile=readonly -no-color
"$tofu_bin" -chdir="$runner_dir/accelerator" validate -no-color
"$tofu_bin" -chdir="$runner_dir/accelerator" providers mirror -platform="$provider_platform" "$(cd "$runner_dir/providers" && pwd)"
# Providers are installed per task from the immutable mirror; exclude build metadata/state.
rm -rf "$runner_dir/accelerator/.terraform"
test ! -e "$runner_dir/accelerator/terraform.tfstate"
test ! -e "$runner_dir/accelerator/terraform.auto.tfvars"
test -z "$(find "$runner_dir/accelerator" -type f \( -name '*.tfstate' -o -name '*.tfstate.*' -o -name '.terraform.tfstate.lock.info' -o -name '*.tfplan' -o -name 'plan.bin' -o -name 'saved-plan.bin' -o -name 'credential.json' -o -name '*.log' \) -print -quit)"
# The deletion adapter is immutable and independent of the active Platform root.
retirement_commit=$(node --input-type=module -e 'import {retirementAdapterCommit} from "./packages/contracts/dist/recovery/index.js"; process.stdout.write(retirementAdapterCommit)')
git cat-file -e "$retirement_commit^{commit}" 2>/dev/null || git fetch --no-tags https://github.com/stackitcloud/stackit-landing-zone.git "$retirement_commit"
mkdir -p "$runner_dir/retirement-src"
git -C "$(git rev-parse --show-toplevel)" archive "$retirement_commit" src/retirement src/modules/governance | tar -x --strip-components=1 -C "$runner_dir/retirement-src"
node --input-type=module -e 'import {writeFileSync,readFileSync} from "node:fs"; import {createHash} from "node:crypto"; import {applicationSourcePayloadSha256,retirementSourceSchema,retirementAdapterCommit,retirementProviderLockSha256} from "./packages/contracts/dist/recovery/index.js"; const root=process.argv[1]; if(createHash("sha256").update(readFileSync(`${root}/retirement-src/retirement/.terraform.lock.hcl`)).digest("hex")!==retirementProviderLockSha256)throw Error("Retirement provider lock changed"); const metadata=retirementSourceSchema.parse({schemaVersion:1,revision:retirementAdapterCommit,providerLockSha256:retirementProviderLockSha256,payloadSha256:await applicationSourcePayloadSha256(`${root}/retirement-src`)}); writeFileSync(`${root}/retirement-source.json`,JSON.stringify(metadata),{flag:"wx",mode:0o600});' "$runner_dir"
application_sources=()
if [[ "${LZC_PACKAGE_APPLICATION_ROOT:-false}" == "true" ]]; then
	mkdir -p "$runner_dir/application-src"
	application_commit=5de44ce892fe7fb2900b9adf5d51f522eff12059
	if [[ "${LZC_HOSTED_EXECUTION_PACKAGE:-false}" == "true" ]]; then
		git fetch --no-tags https://github.com/stackitcloud/stackit-landing-zone.git "$application_commit"
	fi
	node --input-type=module -e 'import {writeFileSync} from "node:fs"; writeFileSync(process.argv[1], JSON.stringify({schemaVersion:1,acceleratorCommit:process.argv[2],maintenanceEnabled:true}), {flag:"wx",mode:0o600})' "$runner_dir/application-source.json" "$application_commit"
	git -C "$(git rev-parse --show-toplevel)" archive "$application_commit" src/application src/modules/landing-zone | tar -x --strip-components=1 -C "$runner_dir/application-src"
	cp ../deploy/runner/application.lock.hcl "$runner_dir/application-src/application/.terraform.lock.hcl"
	node --input-type=module -e 'import {readFileSync} from "node:fs"; import {createHash} from "node:crypto"; if (createHash("sha256").update(readFileSync(process.argv[1])).digest("hex") !== "d40debbff204aee590c2a76d09f6ad3234643329b438fd5c6497de60687f6fa5") process.exit(1)' "$runner_dir/application-src/application/.terraform.lock.hcl"
	"$tofu_bin" -chdir="$runner_dir/application-src/application" init -backend=false -input=false -lockfile=readonly -no-color
	"$tofu_bin" -chdir="$runner_dir/application-src/application" validate -no-color
	"$tofu_bin" -chdir="$runner_dir/application-src/application" providers mirror -platform="$provider_platform" "$(cd "$runner_dir/providers" && pwd)"
	rm -rf "$runner_dir/application-src/application/.terraform"
	test -z "$(find "$runner_dir/application-src" -type f \( -name '*.tfstate' -o -name '*.tfstate.*' -o -name '.terraform.tfstate.lock.info' -o -name '*.tfplan' -o -name 'plan.bin' -o -name 'saved-plan.bin' -o -name 'credential.json' -o -name '*.log' -o -name 'terraform.auto.tfvars' -o -name 'terraform.auto.tfvars.json' \) -print -quit)"
	application_sources+=("$runner_dir/application-src/application")
	# Bundle native roots, never historical Worker binaries. Git is used only at build time.
	while IFS= read -r historical_commit; do
		test "$historical_commit" != "$application_commit" || continue
		git cat-file -e "$historical_commit^{commit}" 2>/dev/null || git fetch --no-tags https://github.com/stackitcloud/stackit-landing-zone.git "$historical_commit"
		historical_source="$runner_dir/application-sources/$historical_commit"
		mkdir -p "$historical_source"
		git -C "$(git rev-parse --show-toplevel)" archive "$historical_commit" src/application src/modules/landing-zone | tar -x --strip-components=1 -C "$historical_source"
		cp ../deploy/runner/application.lock.hcl "$historical_source/application/.terraform.lock.hcl"
		application_sources+=("$historical_source/application")
	done < <(node --input-type=module -e 'import {applicationExecutionProfiles} from "./packages/contracts/dist/index.js"; console.log(applicationExecutionProfiles.filter(p=>p.status==="supported").map(p=>p.revision).join("\n"))')
fi
# Every bundled native root must pass the same readonly lock and unpacked provider mirror.
bash ../deploy/runner/prepare-provider-mirror.sh "$tofu_bin" "$runner_dir/providers" "$runner_dir/accelerator" "$runner_dir/retirement-src/retirement" "${application_sources[@]}"
cp ../deploy/runner/verify-native-runtime.mjs "$runner_dir/tools/verify-native-runtime.mjs"
cp packages/contracts/dist/recovery/native-runtime.js "$runner_dir/tools/native-runtime.mjs"
if [[ -n "${LZC_NATIVE_BUILDS:-}" ]]; then
	test "$provider_platform" = linux_amd64
	python3 ../deploy/runner/native/install.py "$runner_dir" "$LZC_NATIVE_BUILDS" "$package_engine"
	tofu_bin="$(cd "$runner_dir/tools" && pwd)/tofu"
	checks=(accelerator retirement-src/retirement)
	for source in "${application_sources[@]}"; do checks+=("${source#"$runner_dir/"}"); done
	node "$runner_dir/tools/verify-native-runtime.mjs" "${checks[@]}"
fi
if [[ "${LZC_PACKAGE_APPLICATION_ROOT:-false}" == "true" ]]; then
	node scripts/package-application-execution.mjs "$runner_dir"
	LZC_TEST_TOFU_BIN="$(cd "$(dirname "$tofu_bin")" && pwd)/$(basename "$tofu_bin")" \
		LZC_TEST_PROVIDER_MIRROR="$(cd "$runner_dir/providers" && pwd)" \
		LZC_TEST_NATIVE_RUNTIME_ROOT="$(cd "$runner_dir" && pwd)" \
		bash scripts/test-application-execution-sources.sh
fi
LZC_TEST_RUNNER_ROOT="$(cd "$runner_dir" && pwd)" bash scripts/test-initial-plan-contract.sh
if [[ "${LZC_HOSTED_EXECUTION_PACKAGE:-false}" == true || "${LZC_LOCAL_ON_DEMAND_IMAGE:-false}" == true ]]; then
        test "${LZC_PACKAGE_PLATFORM_UPGRADE_ROOT:-false}" == true
        node --input-type=module - "$runner_dir" <<'JS'
import {readFileSync,writeFileSync,unlinkSync} from "node:fs";
import {platformRunnerSourceSchema} from "./packages/contracts/dist/index.js";
const root = process.argv[2];
const path = root + "/platform-source.json";
const metadata = platformRunnerSourceSchema.parse({
  ...JSON.parse(readFileSync(path, "utf8")), firewallImageDelivery: "on-demand-v1"
});
unlinkSync(root + "/accelerator/firewall-image.qcow2");
writeFileSync(path, JSON.stringify(metadata));
JS
fi
if [[ "${LZC_LOCAL_RUNNER_PACKAGE:-false}" == "true" ]]; then
	tar -czf "$runner_dir.tar.gz" -C "$runner_dir" .
	shasum -a 256 "$runner_dir.tar.gz" > "$runner_dir.sha256"
else
	tar --exclude='./accelerator/firewall-image.qcow2' -czf ../.local/runner.tar.gz -C "$runner_dir" .
	(cd ../.local && sha256sum runner.tar.gz > runner.sha256)
fi
