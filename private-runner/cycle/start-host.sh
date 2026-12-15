#!/usr/bin/env bash
set -euo pipefail
set +x
mapfile -t settings < /etc/lza-pool/settings
export LZA_ISSUER=socket LZA_NAMESPACE="${settings[1]}"
case "${settings[0]}" in
    cycle) exec bash /opt/lza/cycle/prepare.sh "${settings[@]:2}" < "$CREDENTIALS_DIRECTORY/claim" ;;
    standalone) exec bash /opt/lza/standalone/prepare.sh "${settings[@]:2}" < /dev/null ;;
    *) exit 2 ;;
esac
