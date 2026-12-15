#!/usr/bin/env bash
# Run only on a dedicated standalone qualification VM.
set -euo pipefail
umask 077
[[ $EUID == 0 && $# == 4 && $4 =~ ^[a-f0-9]{64}$ && ! -t 0 ]]
cd "$(dirname "$0")"
if [[ -f /run/lza-ske/package ]]; then test "$(cat /run/lza-ske/package)" = "$4"; fi
bash ../ske/prepare.sh "$1" "$2" "$3"
install -m 444 ../cycle/{main.tf,job.mjs} standalone.mjs /run/lza-ske/
printf '%s\n' "$4" >/run/lza-ske/package
chmod 444 /run/lza-ske/package
dir=/run/lza-ske
if [[ -f $dir/namespace ]]; then [[ $(cat "$dir/namespace") == "${LZA_NAMESPACE:-}" ]]; fi
if [[ -n ${LZA_NAMESPACE:-} ]]; then
    [[ $LZA_NAMESPACE =~ ^lza-[a-z0-9][a-z0-9-]{0,57}[a-z0-9]$ && $LZA_NAMESPACE != lza-runner-test ]]
    install -m 444 ../namespace/main.tf ../cycle/namespace-identity.mjs "$dir/"
    printf '%s\n' "$LZA_NAMESPACE" > "$dir/namespace"
    chmod 444 "$dir/namespace"
fi
