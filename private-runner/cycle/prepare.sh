#!/usr/bin/env bash
# On a dedicated VM. Read the claim secret and short-lived Kubernetes JWT on stdin.
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && $# == 8 && ! -t 0 ]]
cd "$(dirname "$0")"
[[ $(findmnt -no FSTYPE /run) == tmpfs ]]
[[ $7 =~ ^[0-9a-f-]{36}$ && $8 =~ ^[0-9a-f]{64}$ ]]
python3 - "$1" "$4" "$2" "$5" <<'PY'
import ipaddress, re, sys
cluster, api = map(ipaddress.IPv4Address, sys.argv[1:3])
def internal(ip):
    return any(ip in ipaddress.ip_network(cidr) for cidr in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16"))
if not internal(cluster) or not (api.is_global or internal(api)) or api.is_multicast:
    raise SystemExit("Require private cluster and fixed Configurator IPv4 addresses")
for host in sys.argv[3:]:
    if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,251}[a-z0-9]",host):
        raise SystemExit("Invalid TLS hostname")
PY
dir=/run/lza-cycle
install -d -m 755 "$dir"
if [[ -f "$dir/target" ]]; then
    [[ $(cat "$dir/target") == "$7" && $(cat "$dir/package") == "$8" ]]
fi
install -m 444 main.tf job.mjs "$dir/"
for cert in "$3" "$6"; do openssl x509 -in "$cert" -noout -checkend 0 >/dev/null; done
openssl x509 -in "$3" > "$dir/ca.pem"
openssl x509 -in "$6" > "$dir/api-ca.pem"
printf '%s\n' "$2" > "$dir/hostname"
printf '%s\n' "$5" > "$dir/api-host"
printf '%s\n' "$7" > "$dir/target"
printf '%s\n' "$8" > "$dir/package"
chmod 444 "$dir"/{hostname,api-host,target,package,ca.pem,api-ca.pem}
names=(claim-token token)
if [[ ${LZA_ISSUER:-} == socket ]]; then
    test ! -e "$dir/token"
    names=(claim-token)
fi
for name in "${names[@]}"; do
    IFS= read -rs value || test -n "$value"
    if [[ $name == token ]]; then
        [[ "$value" =~ ^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$ ]]
    else
        [[ "$value" =~ ^[a-f0-9]{64}$ ]]
    fi
    printf '%s' "$value" > "$dir/$name.new"
    unset value
    chmod 400 "$dir/$name.new"
    chown 10001 "$dir/$name.new"
    mv "$dir/$name.new" "$dir/$name"
done
for name in api configurator; do
    ip=$1
    if [[ $name == configurator ]]; then ip=$4; fi
    unit="lza-cycle-$name"
    sed -e "s|lza-ske/api|lza-cycle/$name|" -e '/SocketMode/a SocketUser=10001' ../ske/lza-ske.socket > "/run/systemd/system/$unit.socket"
    sed "s/@PRIVATE_IP@/$ip/g" ../ske/lza-ske.service.in > "/run/systemd/system/$unit.service"
    chmod 644 "/run/systemd/system/$unit".{service,socket}
done
systemctl daemon-reload
systemctl stop lza-cycle-{api,configurator}.{socket,service}
systemctl start lza-cycle-{api,configurator}.socket
if [[ ${LZA_ISSUER:-} == socket ]]; then bash enable-issuer.sh cycle; fi
dir=/run/lza-cycle
if [[ -f $dir/namespace ]]; then [[ $(cat "$dir/namespace") == "${LZA_NAMESPACE:-}" ]]; fi
if [[ -n ${LZA_NAMESPACE:-} ]]; then
    [[ $LZA_NAMESPACE =~ ^lza-[a-z0-9][a-z0-9-]{0,57}[a-z0-9]$ && $LZA_NAMESPACE != lza-runner-test ]]
    install -m 444 ../namespace/main.tf ../cycle/namespace-identity.mjs "$dir/"
    printf '%s\n' "$LZA_NAMESPACE" > "$dir/namespace"
    chmod 444 "$dir/namespace"
fi
