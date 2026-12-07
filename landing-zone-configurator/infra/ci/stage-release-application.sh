#!/usr/bin/env bash
set -euo pipefail
# A running API can scale out during staging. New replicas must inherit its
# live settings until activation. Only a fresh/stopped app needs the staging manifest.
if [[ -f "$LZC_PRIVATE/api-live" ]]; then
  app_id="$(cf app landing-zone-configurator --guid)"
  test "$app_id" = "$(cat "$LZC_PRIVATE/api-live")"
  # stage-package reads the app lifecycle. Pin the new buildpack without applying
  # the suspended environment to processes which the autoscaler could start.
  lifecycle="$(jq -ce '{lifecycle:{type:"buildpack",data:{stack:"cflinuxfs4",buildpacks:[.LZC_IMAGE_BUILDPACK]}}}' "$LZC_PRIVATE/app-stage-vars.json")"
  cf curl "/v3/apps/$app_id" -X PATCH -d "$lifecycle" >/dev/null
else
  cf apply-manifest -f deploy/cloud-foundry/manifest.yml --vars-file "$LZC_PRIVATE/app-stage-vars.json" --redact-env
  if [[ -d .local/ui ]]; then
    count="$(node --input-type=module -e 'import { scalingBounds } from "./infra/ci/autoscaling.mjs"; console.log(scalingBounds("api").min)')"
    cf scale landing-zone-configurator -i "$count"
  fi
fi
cf create-package landing-zone-configurator -p .local/release
app_id="$(cf app landing-zone-configurator --guid)"
package_id="$(cf curl "/v3/packages?app_guids=$app_id&order_by=-created_at&per_page=1" | jq -er '.resources | if length == 1 and .[0].state == "READY" then .[0].guid else error("Expected a ready application package") end')"
if ! cf stage-package landing-zone-configurator --package-guid "$package_id"; then
  [[ -f .local/release/inspection/dev-provider-transport.json ]] || exit 1
  (cd .local && sha256sum --check release.sha256)
  mkdir .local/full-release
  tar -xzf .local/release.tar.gz -C .local/full-release
  rm -rf -- .local/full-release/public
  if [[ -f .local/release/retained-runners.json ]]; then
    cp -a .local/release/retained-runners.json .local/full-release/
    cp -a .local/release/retained-inspection .local/full-release/
  fi
  echo "Dev application: retry staging with full verified package" >> "$GITHUB_STEP_SUMMARY"
  cf create-package landing-zone-configurator -p .local/full-release
  package_id="$(cf curl "/v3/packages?app_guids=$app_id&order_by=-created_at&per_page=1" | jq -er '.resources | if length == 1 and .[0].state == "READY" then .[0].guid else error("Expected ready fallback package") end')"
  cf stage-package landing-zone-configurator --package-guid "$package_id"
fi
cf curl "/v3/builds?app_guids=$app_id&order_by=-created_at&per_page=1" | jq -ce --arg package "$package_id" --arg app "$app_id" '.resources | if length == 1 and .[0].state == "STAGED" and .[0].package.guid == $package then {app: $app, package: $package, build: .[0].guid, droplet: .[0].droplet.guid} else error("Application build does not match the release package") end' > "$LZC_PRIVATE/app-stage.json"
# No set-droplet/start/restart here. Activation is gated on ALL lane results.
