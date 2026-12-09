#!/usr/bin/env bash
set -euo pipefail
export CF_HOME="$LZC_PRIVATE/cf-runner"
cf api "$CF_API_URL"
CF_USERNAME="$LZC_RUNNER_CF_USERNAME" CF_PASSWORD="$LZC_RUNNER_CF_PASSWORD" cf auth
cf target -o "${LZC_RUNNER_ORG_NAME:-lzc-dev-runners}" -s plans
test "$(cf org "${LZC_RUNNER_ORG_NAME:-lzc-dev-runners}" --guid)" = "$LZC_RUNNER_ORG_ID"
test "$(cf space plans --guid)" = "$LZC_RUNNER_SPACE_ID"
# A released template keeps its current droplet for jobs bound to that runtime.
# Dev fingerprints normalize archive metadata. Other releases use the verified archive digest.
if [[ -f "$LZC_PRIVATE/dev-runner.sha256" && "${LZC_RUNNER_ORG_NAME:-}" == lzc-dev-runners ]]; then
  fingerprint=$(cat "$LZC_PRIVATE/dev-runner.sha256")
else
  read -r fingerprint archive < .local/runner.sha256
  [[ "$archive" == runner.tar.gz ]]
fi
[[ "$fingerprint" =~ ^[0-9a-f]{64}$ ]]
template="lzc-plan-template-$fingerprint"
printf '%s\n' "$template" > "$LZC_PRIVATE/staged-template-name"
# A failed lookup must not be interpreted as permission to overwrite an existing template.
app_id=$(cf curl "/v3/apps?space_guids=$LZC_RUNNER_SPACE_ID&names=$template" | jq -er '
  if .pagination.total_results == 0 then "" elif .pagination.total_results == 1 then .resources[0].guid else error("ambiguous runner template") end')
if [[ -n "$app_id" ]]; then
  receipt=$(cf curl "/v3/apps/$app_id" | jq -r '.metadata.annotations["lzc-qualified-runtime"] // empty')
  if [[ -n "$receipt" ]]; then
    droplet=$(cf curl "/v3/apps/$app_id/droplets/current" | jq -er 'select(.state=="STAGED") | .guid')
    [[ "$receipt" == "$app_id:$droplet:$fingerprint" ]]
    export LZC_RUNNER_TEMPLATE_ID="$app_id" LZC_RUNNER_DROPLET_ID="$droplet"
    node infra/ci/prepare-release.mjs runner
    echo "Reused qualified runner droplet" >> "$GITHUB_STEP_SUMMARY"
    exit 0
  fi
fi
if ! cf push --task -f deploy/runner/manifest.yml -p .local/runner --var "LZC_RUNNER_TEMPLATE_NAME=$template" --vars-file "$LZC_PRIVATE/runner-vars.json" --redact-env; then
  [[ -f .local/runner/dev-provider-transport.json ]] || exit 1
  (cd .local && sha256sum --check runner.sha256)
  mkdir .local/full-runner
  tar -xzf .local/runner.tar.gz -C .local/full-runner
  echo "Dev runner: retry staging with full verified package" >> "$GITHUB_STEP_SUMMARY"
  cf push --task -f deploy/runner/manifest.yml -p .local/full-runner --var "LZC_RUNNER_TEMPLATE_NAME=$template" --vars-file "$LZC_PRIVATE/runner-vars.json" --redact-env
fi
LZC_RUNNER_TEMPLATE_ID="$(cf app "$template" --guid)"
LZC_RUNNER_DROPLET_ID="$(cf curl "/v3/apps/$LZC_RUNNER_TEMPLATE_ID/droplets/current" | jq -er 'select(.state=="STAGED") | .guid')"
export LZC_RUNNER_TEMPLATE_ID LZC_RUNNER_DROPLET_ID
cf run-task "$template" --command "./runtime/bin/node --input-type=module -e 'import { platformFirewallImage } from \"@lzc/contracts\"; console.log(platformFirewallImage.sha256 + \"  accelerator/firewall-image.qcow2\");' | sha256sum --check" --name "image-$GITHUB_RUN_ID" -m 128M -k 4096M --wait
cf run-task "$template" --command './tools/python3 -c "import gzip, lzma, ssl, xml.etree.ElementTree" && TF_CLI_CONFIG_FILE=/home/vcap/app/runner.tfrc ./tools/tofu -chdir=accelerator init -backend=false -input=false -lockfile=readonly -no-color && ./tools/tofu -chdir=accelerator validate -no-color' --name "engine-$GITHUB_RUN_ID" -m 1024M -k 4096M --wait
cf run-task "$template" --command 'TF_CLI_CONFIG_FILE=/home/vcap/app/runner.tfrc ./tools/tofu -chdir=application-src/application init -backend=false -input=false -lockfile=readonly -no-color && ./tools/tofu -chdir=application-src/application validate -no-color' --name "application-engine-$GITHUB_RUN_ID" -m 1024M -k 4096M --wait

metadata=$(jq -nc --arg receipt "$LZC_RUNNER_TEMPLATE_ID:$LZC_RUNNER_DROPLET_ID:$fingerprint" '{metadata:{annotations:{"lzc-qualified-runtime":$receipt}}}')
cf curl "/v3/apps/$LZC_RUNNER_TEMPLATE_ID" -X PATCH -d "$metadata" >/dev/null
node infra/ci/prepare-release.mjs runner
echo "Staged and qualified new runner droplet" >> "$GITHUB_STEP_SUMMARY"
