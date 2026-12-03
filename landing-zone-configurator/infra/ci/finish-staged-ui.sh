#!/usr/bin/env bash
set -euo pipefail
if [[ -f "$LZC_PRIVATE/ui-stage.json" ]]; then
  node infra/ci/activate-release.mjs ui
fi
node infra/ci/deploy-components.mjs ready
