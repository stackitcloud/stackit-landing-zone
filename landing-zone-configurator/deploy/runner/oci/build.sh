#!/usr/bin/env bash
# Only consume a previously authenticated full release package.
set -euo pipefail
umask 077
[[ $# == 2 && $2 =~ ^[a-f0-9]{64}$ ]] || { echo "Usage: build.sh RUNNER_ARCHIVE TRUSTED_SHA256" >&2; exit 2; }
context=$(mktemp -d)
trap 'chmod -R u+w "$context" && rm -rf -- "$context"' EXIT
cp -- "$1" "$context/runner.tar.gz"
cp -- "$(dirname "$0")/Dockerfile" "$context/"
(cd "$context" && printf '%s  runner.tar.gz\n' "$2" | sha256sum --check)
# Normalize owner-only release files before COPY. Forgejo needs a writable
# workspace, but its non-root job must not be able to modify the runtime.
mkdir "$context/runner"
tar --no-same-owner -xzf "$context/runner.tar.gz" -C "$context/runner"
chmod -R a+rX,go-w "$context/runner"
unlink "$context/runner.tar.gz"
docker build --platform linux/amd64 --network=none --label "cloud.stackit.lzc.runner.sha256=$2" \
    --tag "lzc-runner:$2" "$context"
