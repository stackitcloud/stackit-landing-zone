#!/usr/bin/env bash
# Dedicated test host only. Read a short-lived, read-only SA token from stdin.
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && $# == 3 && ! -t 0 ]] || exit 2
cd "$(dirname "$0")"
python3 -B endpoint.py "$1" "$2"
openssl x509 -in "$3" -noout -checkend 0 >/dev/null
test "$(findmnt -no FSTYPE /run)" = tmpfs
dir=/run/lza-ske
install -d -m 755 "$dir"
install -m 444 probe.tf probe.mjs bridge.mjs "$dir/"
openssl x509 -in "$3" > "$dir/ca.pem"
printf '%s\n' "$2" > "$dir/hostname"
chmod 444 "$dir/hostname" "$dir/ca.pem"
install -m 644 lza-ske.socket /run/systemd/system/
sed "s/@PRIVATE_IP@/$1/g" lza-ske.service.in > /run/systemd/system/lza-ske.service
chmod 644 /run/systemd/system/lza-ske.service
systemctl daemon-reload
systemctl stop lza-ske.socket lza-ske.service
systemctl start lza-ske.socket
if [[ ${LZA_ISSUER:-} == socket ]]; then
    test ! -e "$dir/token"
    bash ../cycle/enable-issuer.sh standalone
    exit 0
fi
IFS= read -rs token || test -n "$token"
[[ "$token" =~ ^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$ ]]
printf '%s' "$token" > "$dir/token.new"
unset token
chmod 400 "$dir/token.new"
chown 10001 "$dir/token.new"
mv "$dir/token.new" "$dir/token"
