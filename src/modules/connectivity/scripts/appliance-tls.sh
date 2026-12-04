# Source after setting ENDPOINT. Pins are provisioned by the caller through an
# authenticated channel; each certificate belongs to one exact appliance URL.
tls_opts=(--proto '=https')
if [[ -n "${OPNSENSE_PIN_DIRECTORY:-}" ]]; then
  endpoint_hash="$(printf '%s' "$ENDPOINT" | openssl dgst -sha256 -r)"
  cert_file="$OPNSENSE_PIN_DIRECTORY/${endpoint_hash%% *}.pem"
  [[ -f "$cert_file" ]] || { echo 'Missing appliance certificate' >&2; exit 1; }
elif [[ -n "${OPNSENSE_PINNED_CERT_FILE:-}" ]]; then
  [[ "$ENDPOINT" == "${OPNSENSE_PINNED_ENDPOINT:?missing pinned endpoint}" && "$ENDPOINT" == https://* ]] || exit 1
  cert_file="$OPNSENSE_PINNED_CERT_FILE"
else
  cert_file=""
fi
if [[ -n "$cert_file" ]]; then
  fingerprint="$(openssl x509 -in "$cert_file" -pubkey -noout |
    openssl pkey -pubin -outform DER | openssl dgst -sha256 -binary | openssl base64 -A)"
  [[ "$fingerprint" =~ ^[A-Za-z0-9+/]{43}=$ ]] || exit 1
  # The appliance has a self-signed certificate with no public IP SAN. curl
  # checks the pinned public key during every connection, before sending data.
  tls_opts+=(--insecure --pinnedpubkey "sha256//$fingerprint" --noproxy '*')
elif [[ -n "${OPNSENSE_CA_FILE:-}" ]]; then
  tls_opts+=(--cacert "$OPNSENSE_CA_FILE")
elif [[ "${STACKIT_USE_OIDC:-}" != "true" ]]; then
  tls_opts+=(--insecure)
fi
