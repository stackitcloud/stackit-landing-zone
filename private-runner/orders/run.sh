#!/usr/bin/env bash
# Launch a single worker using a verified local OCI image and a short-lived token.
set -euo pipefail
set +x
umask 077
: "${LZC_BINDING:?}" "${LZC_EXECUTION:?}" "${LZC_ORIGIN:?}" "${KUBE_ORIGIN:?}" "${LZC_IMAGE:?}"
[[ $LZC_IMAGE =~ ^sha256:[a-f0-9]{64}$ && $LZC_BINDING =~ ^[0-9a-f-]{36}$ ]]
[[ $LZC_EXECUTION == private || $LZC_EXECUTION == hosted ]]
[[ $(findmnt -no FSTYPE /run) == tmpfs ]]
dir=$(mktemp -d /run/lza-orders.XXXXXXXX)
trap 'rm -f "$dir/worker-token" "$dir/kube-token" "$dir/ca.pem"; rmdir "$dir"' EXIT
base=/etc/lza-orders/$LZC_BINDING
install -m 400 "$base/worker-token" "$dir/worker-token"
install -m 400 "$base/ca.pem" "$dir/ca.pem"
kubectl --kubeconfig="$base/issuer" --request-timeout=10s -n lza-automation create token namespace-worker --duration=10m > "$dir/kube-token"
chown 10001:10001 "$dir" "$dir/"*
docker run --rm --pull never --user 10001:10001 --read-only --cap-drop ALL --security-opt no-new-privileges \
  --mount "type=bind,src=$dir,dst=/run/secrets/lzc-namespace,readonly" \
  --mount "type=bind,src=$(realpath "$(dirname "$0")/reconcile.mjs"),dst=/run/lza-orders/reconcile.mjs,readonly" \
  -e LZC_BINDING -e LZC_EXECUTION -e LZC_ORIGIN -e KUBE_ORIGIN \
  --entrypoint /home/vcap/app/runtime/bin/node "$LZC_IMAGE" /run/lza-orders/reconcile.mjs
