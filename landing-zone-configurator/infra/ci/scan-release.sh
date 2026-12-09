#!/usr/bin/env bash
# Scan both payloads of the same bundle that the publication job attests.
set -euo pipefail
umask 077
script_directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
bundle=$(realpath "${1:?release archive required}")
report=$(realpath -m "${2:?inventory destination required}")
private_report=""
metadata=""
if [[ -n ${4:-} ]]; then
  metadata=$(realpath -m "$4")
fi
if [[ -n ${3:-} ]]; then
  private_report=$(realpath -m "$3")
  mkdir -m 700 -- "$private_report"
fi
scratch=$(mktemp -d)
cleanup() {
  find "$scratch" -type d -exec chmod u+rwx {} +
  rm -rf -- "$scratch"
}
trap cleanup EXIT
cd "$scratch"
install_tool() {
  local name=$1 version=$2 digest=$3
  local archive="${name}_${version}_linux_amd64.tar.gz"
  curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location --retry 3 \
    "https://github.com/anchore/$name/releases/download/v$version/$archive" -o "$archive"
  echo "$digest  $archive" | sha256sum --check --status
  tar -xzf "$archive" "$name"
}
install_tool syft 1.57.2 ad92bd3ec1b94a3df01d4d0aec199afa9c42b72e86da436ff5f837914d32706b
install_tool grype 0.122.1 f1ba7e2917ee1395618de20a98da0aa7c0fb1788927797651047c50502a37538
tar -xzf "$bundle" release.tar.gz runner.tar.gz
mkdir payload
for part in release runner; do
  mkdir "payload/$part"
  tar --no-same-owner -xzf "$part.tar.gz" -C "payload/$part"
done
./syft scan dir:payload --quiet -o syft-json=inventory.json
# Publish only package identities. Paths, package metadata and findings stay local.
jq -e --arg sha "$(sha256sum "$bundle" | cut -d' ' -f1)" '
  {release_sha256:$sha, packages:([.artifacts[] | {name,version,type,purl}] | unique)}
  | select(.packages | length > 0)' inventory.json > inventory.public.json
result=0
./grype sbom:inventory.json --quiet --fail-on high -o json > findings.json || result=$?
if [[ $result != 0 && $result != 2 ]]; then
  echo "Release vulnerability scan could not complete" >&2
  exit "$result"
fi
jq -e '.matches | group_by(.vulnerability.severity) | map({severity:.[0].vulnerability.severity,count:length})' findings.json
if [[ -n $private_report ]]; then
  install -m 600 findings.json "$private_report/findings.json"
fi
if [[ $result == 0 || -n $metadata ]]; then
  install -m 600 inventory.public.json "$report"
fi
if [[ -n $metadata ]]; then
  node "$script_directory/scan-review-digest.mjs" findings.json "$bundle" inventory.public.json "$metadata"
fi
exit "$result"
