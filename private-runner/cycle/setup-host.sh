#!/usr/bin/env bash
# First installation on a dedicated host. Persist only public connection
# settings and a host-encrypted claim. Never persist Kubernetes job tokens.
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && ! -t 0 ]]
mode=$1
namespace=$2
shift 2
[[ ($mode == standalone && $# == 4) || ($mode == cycle && $# == 8) ]]
[[ -z $namespace || ($namespace =~ ^lza-[a-z0-9][a-z0-9-]{0,57}[a-z0-9]$ && $namespace != lza-runner-test) ]]
test ! -e /etc/systemd/system/lza-runner.service
test ! -e /var/lib/lza-runner/.runner
test "$(stat -c '%u:%a' /etc/lza-issuer/config)" = 0:600
install -d -m 700 /etc/lza-pool
printf '%s\n' "$mode" "$namespace" "$@" > /etc/lza-pool/settings
unit=/etc/systemd/system/lza-prepare.service
cat > "$unit" <<'UNIT'
[Unit]
Description=Rebuild private runner transports before Git registration
After=network-online.target docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
UMask=0077
ExecStart=/bin/bash /opt/lza/cycle/start-host.sh
UNIT
if [[ $mode == cycle ]]; then
    IFS= read -rs claim
    [[ $claim =~ ^[a-f0-9]{64}$ ]]
    printf '%s\n' "$claim" | systemd-creds encrypt --with-key=host --name=claim - /etc/lza-pool/claim.cred
    unset claim
    echo 'LoadCredentialEncrypted=claim:/etc/lza-pool/claim.cred' >> "$unit"
fi
install -d -m 755 /etc/systemd/system/lza-runner.service.d
cat >/etc/systemd/system/lza-runner.service.d/prepare.conf <<'UNIT'
[Unit]
ConditionPathExists=!/etc/lza-runner/drained
Requires=lza-prepare.service
After=lza-prepare.service
[Service]
TimeoutStopSec=infinity
ExecStartPre=/usr/bin/test -S /run/lza-cycle/token.sock
UNIT
if [[ $mode == standalone ]]; then
    sed -i 's|/run/lza-cycle/|/run/lza-ske/|' /etc/systemd/system/lza-runner.service.d/prepare.conf
fi
chmod 644 "$unit" /etc/systemd/system/lza-runner.service.d/prepare.conf
systemctl daemon-reload
systemctl restart lza-prepare.service
