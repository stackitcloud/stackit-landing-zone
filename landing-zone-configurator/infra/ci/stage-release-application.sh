#!/usr/bin/env bash
set -euo pipefail
# Staging uses a private snapshot with execution disabled and no Runner binding.
# Existing processes keep their previous environment; no new process starts.
# push --no-start stops an already started app in CF CLI v8.17.0.
# Apply configuration and upload independently to keep its current droplet serving.
cf apply-manifest -f deploy/cloud-foundry/manifest.yml --vars-file "$LZC_PRIVATE/app-stage-vars.json" --redact-env
cf create-package landing-zone-configurator -p .local/release
app_id="$(cf app landing-zone-configurator --guid)"
package_id="$(cf curl "/v3/packages?app_guids=$app_id&order_by=-created_at&per_page=1" | jq -er '.resources | if length == 1 and .[0].state == "READY" then .[0].guid else error("Expected a ready application package") end')"
if ! cf stage-package landing-zone-configurator --package-guid "$package_id"; then
  [[ -f .local/release/inspection/dev-provider-transport.json ]] || exit 1
  (cd .local && sha256sum --check release.sha256)
  mkdir .local/full-release
  tar -xzf .local/release.tar.gz -C .local/full-release
  echo "Dev application: retry staging with full verified package" >> "$GITHUB_STEP_SUMMARY"
  cf create-package landing-zone-configurator -p .local/full-release
  package_id="$(cf curl "/v3/packages?app_guids=$app_id&order_by=-created_at&per_page=1" | jq -er '.resources | if length == 1 and .[0].state == "READY" then .[0].guid else error("Expected ready fallback package") end')"
  cf stage-package landing-zone-configurator --package-guid "$package_id"
fi
cf curl "/v3/builds?app_guids=$app_id&order_by=-created_at&per_page=1" | jq -ce --arg package "$package_id" --arg app "$app_id" '.resources | if length == 1 and .[0].state == "STAGED" and .[0].package.guid == $package then {app: $app, package: $package, build: .[0].guid, droplet: .[0].droplet.guid} else error("Application build does not match the release package") end' > "$LZC_PRIVATE/app-stage.json"
# No set-droplet/start/restart here. Activation is gated on ALL lane results.
