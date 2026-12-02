#!/usr/bin/env bash
set -eu -o pipefail
# Only a successful push validation of the identical commit on protected main qualifies.
# Missing, expired or inaccessible evidence falls back to the full browser suite.
[[ "$GITHUB_REF" == refs/heads/main ]] || exit 0
runs=$(gh api --method GET "repos/$GITHUB_REPOSITORY/actions/workflows/validate-configurator.yml/runs" \
  -f event=push -f branch=main -f head_sha="$GITHUB_SHA" -f status=success -F per_page=5) || exit 0
run=$(jq -r --arg sha "$GITHUB_SHA" --arg repo "$GITHUB_REPOSITORY" \
  '[.workflow_runs[] | select(.head_sha==$sha and .head_branch=="main" and .event=="push" and .conclusion=="success" and .head_repository.full_name==$repo)][0].id // empty' <<< "$runs")
[[ "$run" =~ ^[0-9]+$ ]] || exit 0
jobs=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run/jobs?per_page=100") || exit 0
if jq -e '([.jobs[] | select(.conclusion=="success") | .name] | contains(["browser-desktop","browser-mobile"]))' <<< "$jobs" >/dev/null; then
  echo "run=$run" >> "$GITHUB_OUTPUT"
  echo "Browser qualification from validated main commit: run $run" >> "$GITHUB_STEP_SUMMARY"
fi
