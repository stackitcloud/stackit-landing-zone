#!/bin/bash
# Dedicated VM, restricted issuer profile provisioned independently.
set -euo pipefail
[[ $EUID == 0 && $# == 1 && ( $1 == cycle || $1 == standalone ) ]]
cd "$(dirname "$0")"
dir=/run/lza-cycle
[[ $1 == cycle ]] || dir=/run/lza-ske
test -x /usr/local/bin/kubectl
test -S "$dir/api.sock"
test "$(stat -c '%u:%a' /etc/lza-issuer/config)" = 0:600
install -D -m 755 issue-token /usr/local/lib/lza-runner/issue-token
cat >/run/systemd/system/lza-token.socket <<UNIT
[Socket]
ListenStream=$dir/token.sock
# Container UID has no account on the VM. Set ownership after binding.
ExecStartPost=/usr/bin/chown 10001 $dir/token.sock
SocketMode=0600
Accept=yes
MaxConnections=1
RemoveOnStop=yes
UNIT
cat >/run/systemd/system/lza-token@.service <<'UNIT'
[Service]
ExecStart=/usr/local/lib/lza-runner/issue-token
StandardInput=socket
StandardOutput=inherit
StandardError=null
RuntimeMaxSec=15
PrivateTmp=true
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
Environment=HOME=/tmp
UNIT
chmod 644 /run/systemd/system/lza-token{.socket,@.service}
systemctl daemon-reload
systemctl restart lza-token.socket
