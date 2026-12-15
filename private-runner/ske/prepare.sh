#!/usr/bin/env bash
# Dedicated test host only. Read a short-lived, read-only SA token from stdin.
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && $# == 3 && ! -t 0 ]] || exit 2
cd "$(dirname "$0")"
python3 - "$1" "$2" <<'PY'
import ipaddress, re, sys
ip = ipaddress.IPv4Address(sys.argv[1])
if not any(ip in ipaddress.ip_network(cidr) for cidr in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")):
    raise SystemExit("Require a private SNA address")
if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,251}[a-z0-9]",sys.argv[2]):
    raise SystemExit("Require the TLS hostname")
PY
openssl x509 -in "$3" -noout -checkend 0 >/dev/null
test "$(findmnt -no FSTYPE /run)" = tmpfs
dir=/run/lza-ske
install -d -m 755 "$dir"
install -m 444 probe.tf probe.mjs "$dir/"
openssl x509 -in "$3" > "$dir/ca.pem"
printf '%s\n' "$2" > "$dir/hostname"
chmod 444 "$dir/hostname" "$dir/ca.pem"
install -m 644 lza-ske.socket /run/systemd/system/
sed "s/@PRIVATE_IP@/$1/g" lza-ske.service.in > /run/systemd/system/lza-ske.service
chmod 644 /run/systemd/system/lza-ske.service
systemctl daemon-reload
systemctl stop lza-ske.socket lza-ske.service
systemctl start lza-ske.socket
chown 10001 "$dir/api.sock"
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
