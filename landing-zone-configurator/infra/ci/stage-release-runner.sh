#!/usr/bin/env bash
set -euo pipefail
export CF_HOME="$LZC_PRIVATE/cf-runner"
cf api "$CF_API_URL"
CF_USERNAME="$LZC_RUNNER_CF_USERNAME" CF_PASSWORD="$LZC_RUNNER_CF_PASSWORD" cf auth
cf target -o "${LZC_RUNNER_ORG_NAME:-lzc-dev-runners}" -s plans
test "$(cf org "${LZC_RUNNER_ORG_NAME:-lzc-dev-runners}" --guid)" = "$LZC_RUNNER_ORG_ID"
test "$(cf space plans --guid)" = "$LZC_RUNNER_SPACE_ID"
# Only the Dev pipeline emits this fingerprint after verifying the immutable release.
fingerprint_file="$LZC_PRIVATE/dev-runner.sha256"
if [[ -f "$fingerprint_file" && "${LZC_RUNNER_ORG_NAME:-}" == lzc-dev-runners ]]; then
  fingerprint=$(cat "$fingerprint_file")
  [[ "$fingerprint" =~ ^[0-9a-f]{64}$ ]]
  if app_id=$(cf app lzc-plan-template --guid); then
    # The receipt binds successful qualification to this exact app and current droplet.
    if receipt=$(cf curl "/v3/apps/$app_id" | jq -r '.metadata.annotations["lzc-dev-runner"] // empty') &&
       droplet=$(cf curl "/v3/apps/$app_id/droplets/current" | jq -r 'select(.state=="STAGED") | .guid // empty') &&
       [[ -n "$droplet" && "$receipt" == "$app_id:$droplet:$fingerprint" ]]; then
      export LZC_RUNNER_TEMPLATE_ID="$app_id" LZC_RUNNER_DROPLET_ID="$droplet"
      node infra/ci/prepare-release.mjs runner
      echo "Dev runner: reused qualified droplet" >> "$GITHUB_STEP_SUMMARY"
      exit 0
    fi
  fi
fi
if ! cf push --task -f deploy/runner/manifest.yml -p .local/runner --vars-file "$LZC_PRIVATE/runner-vars.json" --redact-env; then
  [[ -f .local/runner/dev-provider-transport.json ]] || exit 1
  (cd .local && sha256sum --check runner.sha256)
  mkdir .local/full-runner
  tar -xzf .local/runner.tar.gz -C .local/full-runner
  echo "Dev runner: retry staging with full verified package" >> "$GITHUB_STEP_SUMMARY"
  cf push --task -f deploy/runner/manifest.yml -p .local/full-runner --vars-file "$LZC_PRIVATE/runner-vars.json" --redact-env
fi
export LZC_RUNNER_TEMPLATE_ID="$(cf app lzc-plan-template --guid)"
export LZC_RUNNER_DROPLET_ID="$(cf curl "/v3/apps/$LZC_RUNNER_TEMPLATE_ID/droplets/current" | jq -er '.guid')"
node infra/ci/prepare-release.mjs runner
cf run-task lzc-plan-template --command "./runtime/bin/node --input-type=module -e 'import { platformFirewallImage } from \"@lzc/contracts\"; console.log(platformFirewallImage.sha256 + \"  accelerator/firewall-image.qcow2\");' | sha256sum --check" --name "image-$GITHUB_RUN_ID" -m 128M -k 4096M --wait
cf run-task lzc-plan-template --command 'TF_CLI_CONFIG_FILE=/home/vcap/app/runner.tfrc ./tools/tofu -chdir=accelerator init -backend=false -input=false -lockfile=readonly -no-color && ./tools/tofu -chdir=accelerator validate -no-color' --name "engine-$GITHUB_RUN_ID" -m 1024M -k 4096M --wait
cf run-task lzc-plan-template --command 'TF_CLI_CONFIG_FILE=/home/vcap/app/runner.tfrc ./tools/tofu -chdir=application-src/application init -backend=false -input=false -lockfile=readonly -no-color && ./tools/tofu -chdir=application-src/application validate -no-color' --name "application-engine-$GITHUB_RUN_ID" -m 1024M -k 4096M --wait

if [[ -n "${fingerprint:-}" ]]; then
  metadata=$(jq -nc --arg receipt "$LZC_RUNNER_TEMPLATE_ID:$LZC_RUNNER_DROPLET_ID:$fingerprint" '{metadata:{annotations:{"lzc-dev-runner":$receipt}}}')
  cf curl "/v3/apps/$LZC_RUNNER_TEMPLATE_ID" -X PATCH -d "$metadata" >/dev/null
  echo "Dev runner: staged and qualified new droplet" >> "$GITHUB_STEP_SUMMARY"
fi
