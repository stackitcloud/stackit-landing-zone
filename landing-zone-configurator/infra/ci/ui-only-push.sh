#!/usr/bin/env bash
# A shallow checkout can lack the base of a multi-commit push. Use the full build then.
set -eu
if [[ "${PUSH_BASE:-}" =~ ^[0-9a-f]{40}$ && "${GITHUB_SHA:-}" =~ ^[0-9a-f]{40}$ ]] &&
   git merge-base --is-ancestor "$PUSH_BASE" "$GITHUB_SHA" &&
   git diff --quiet "$PUSH_BASE" "$GITHUB_SHA" -- ':/' ':(top,exclude)landing-zone-configurator/app/apps/web/src/**'; then
  # Only a real change within the allowlisted tree qualifies.
  if git diff --quiet "$PUSH_BASE" "$GITHUB_SHA" -- ':(top)landing-zone-configurator/app/apps/web/src/**'; then
    echo false
  elif [[ $? == 1 ]]; then
    echo true
  else
    echo false
  fi
else
  echo false
fi
