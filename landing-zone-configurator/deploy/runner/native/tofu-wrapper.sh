#!/usr/bin/env bash
# Compatibility profiles keep their original Worker; native init still receives
# the reviewed job-only checksums. exec preserves OpenTofu's signal/PID behavior.
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")/.." && pwd)
work=$PWD
initializing=false
for argument in "$@"; do
  case "$argument" in
    -chdir=*) work="${argument#-chdir=}" ;;
    -*) ;;
    init) initializing=true; break ;;
    *) break ;;
  esac
done
if [[ "$initializing" == true && -f "$work/.terraform.lock.hcl" ]]; then
  work=$(cd -- "$work" && pwd)
  case "$work" in "$root"|"$root/"*) echo 'Native initialization requires a private job directory' >&2; exit 1 ;; esac
  "$root/runtime/bin/node" "$root/tools/native-lock.mjs" "$root" "$work"
fi
exec "$root/tools/tofu-native" "$@"
