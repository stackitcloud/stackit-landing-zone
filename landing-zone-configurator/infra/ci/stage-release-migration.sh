#!/usr/bin/env bash
set -euo pipefail
export CF_HOME="$LZC_PRIVATE/cf-migration"
cf api "$CF_API_URL"
cf auth
cf target -o "${LZC_CF_ORG_NAME:-lzc-dev}" -s configurator
test "$(cf space configurator --guid)" = "$LZC_CF_SPACE_ID"
trap 'cf delete landing-zone-configurator-migrate -f' EXIT
# Successors contain public code identities only. The privileged migration task
# installs them after the new immutable runner templates have been qualified.
node --input-type=module -e '
 import {readFileSync,writeFileSync,existsSync} from "node:fs";
 const base=process.env.LZC_PRIVATE; const path=base+"/migration-vars.json";
 const vars=JSON.parse(readFileSync(path,"utf8"));
 vars.LZC_NATIVE_RUNTIME_SUCCESSORS=existsSync(base+"/native-successors.json")?readFileSync(base+"/native-successors.json","utf8"):"[]";
 writeFileSync(path,JSON.stringify(vars),{mode:0o600});
'
cf push --task -f deploy/cloud-foundry/migration-manifest.yml -p .local/migration --vars-file "$LZC_PRIVATE/migration-vars.json" --redact-env
migration_status=0
timeout --signal=TERM --kill-after=15s 300 cf run-task landing-zone-configurator-migrate --command "./runtime/bin/node apps/api/dist/migrate.js $GITHUB_RUN_ID" --name "migrate-$GITHUB_RUN_ID" -m 128M -k 4096M --wait || migration_status=$?
evidence_status=1
for attempt in 1 2 3; do
  if cf logs landing-zone-configurator-migrate --recent | node infra/ci/migration-evidence.mjs "$GITHUB_RUN_ID" > "$LZC_PRIVATE/migration-evidence.json"; then
    cat "$LZC_PRIVATE/migration-evidence.json"
    evidence_status=0
    break
  fi
  if [ -s "$LZC_PRIVATE/migration-evidence.json" ]; then
    cat "$LZC_PRIVATE/migration-evidence.json"
    break
  fi
  if [ "$attempt" -lt 3 ]; then sleep 5; fi
done
test "$migration_status" = 0
test "$evidence_status" = 0
# Explicit cleanup failure is a failed lane; EXIT remains a second cleanup attempt.
cf delete landing-zone-configurator-migrate -f
trap - EXIT
