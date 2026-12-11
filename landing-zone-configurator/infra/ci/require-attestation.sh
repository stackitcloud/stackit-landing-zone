#!/usr/bin/env bash
# A successful action outcome is required; continue-on-error conclusions do not qualify.
set -eu
[[ $# == 3 ]] || exit 2
attested=false
for outcome in "$@"; do
  case "$outcome" in
    success) attested=true ;;
    failure|skipped) : ;;
    *) exit 1 ;;
  esac
done
[[ "$attested" == true ]]
