#!/usr/bin/env bash
set -euo pipefail
directory=$(realpath "${1:?release directory required}")
archive=$(realpath -m "${2:?archive path required}")
# Keep both executable paths, but store their verified identical bytes once.
cmp "$directory/runtime/bin/node" "$directory/inspection/runtime/bin/node"
ln -f "$directory/runtime/bin/node" "$directory/inspection/runtime/bin/node"
if [[ -f "$directory/apps/api/dist/plans/local.js" ]]; then
  node "$(dirname "$0")/inspection-catalogue.mjs" "$directory"
fi
cd "$directory"
# UI-only promotions extract runtime without inspection: write its regular file
# first, so that only the inspection copy becomes a tar hard link.
{
  printf '%s\0' ./runtime
  find . -mindepth 1 -maxdepth 1 ! -name runtime -print0
} | tar --exclude='./inspection/accelerator/firewall-image.qcow2' -czf "$archive" --null --files-from=-
