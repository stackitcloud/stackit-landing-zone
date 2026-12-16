#!/usr/bin/env bash
# Dev upload only. Both the Runner and API buildpack restore the pinned Node
# executable before any Node code runs. No manifest-supplied paths or commands.
set -euo pipefail
export LC_ALL=C
cd "${2:?package directory required}"
payload=dev-native-payloads
case "$1" in
  pack) mkdir "$payload" ;;
  restore) [[ -d "$payload" && ! -L "$payload" ]] ;;
  *) exit 2 ;;
esac
files=(runtime/bin/node)
prefix=
if [[ -f inspection/platform-source.json ]]; then
  prefix=inspection/
  files+=(inspection/runtime/bin/node)
fi
for name in tofu tofu-1.12.5 tofu-1.12.6; do
  files+=("${prefix}tools/$name")
done
index=0
for file in "${files[@]}"; do
  parent=$(dirname "$file")
  while [[ "$parent" != . ]]; do
    [[ ! -L "$parent" ]]
    parent=$(dirname "$parent")
  done
  descriptor="$payload/file-$index"
  index=$((index+1))
  if [[ "$1" == pack ]]; then
    [[ -f "$file" && ! -L "$file" && -x "$file" ]]
    mode=$(stat -c %a "$file")
    [[ "$mode" =~ ^[57][015][015]$ ]]
    hash=$(sha256sum "$file" | cut -d' ' -f1)
    if [[ ! -f "$payload/$hash.00" ]]; then
      split -b 8M -d "$file" "$payload/$hash."
    fi
    printf '%s %s\n' "$hash" "$mode" > "$descriptor"
    unlink "$file"
  else
    [[ -f "$descriptor" && ! -L "$descriptor" && ! -e "$file" && ! -L "$file" ]]
    read -r hash mode < "$descriptor"
    [[ "$hash" =~ ^[0-9a-f]{64}$ && "$mode" =~ ^[57][015][015]$ ]]
    mkdir -p "$(dirname "$file")"
    parts=("$payload/$hash."[0-9][0-9])
    for part in "${parts[@]}"; do
      [[ -f "$part" && ! -L "$part" && $(stat -c %s "$part") -le 8388608 ]]
    done
    tmp=$(mktemp "$payload/restore.XXXXXXXX")
    trap 'rm -f -- "$tmp"' EXIT
    cat "${parts[@]}" > "$tmp"
    [[ "$(sha256sum "$tmp" | cut -d' ' -f1)" == "$hash" ]]
    chmod "$mode" "$tmp"
    ln "$tmp" "$file"
    unlink "$tmp"
    trap - EXIT
  fi
done
if [[ "$1" == restore ]]; then
  rm -- "$payload"/file-[0-9] "$payload"/*.[0-9][0-9]
  rmdir "$payload"
fi
