#!/usr/bin/env bash
# First installation on a dedicated VM. Pass only the repository registration
# token on stdin via a verified private management connection.
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && ( $# == 3 || ( $# == 4 && ( $4 == ske-read || $4 == cycle || $4 == standalone ) ) ) && ! -t 0 ]] || exit 2
instance=$1 package=$2 image=$3
[[ "$instance" =~ ^https://[a-z0-9][a-z0-9-]*\.git\.onstackit\.cloud$ ]]
[[ "$package" =~ ^[a-f0-9]{64}$ && "$image" =~ ^sha256:[a-f0-9]{64}$ ]]
cd "$(dirname "$0")"
bin=/usr/local/lib/lza-runner
state=/var/lib/lza-runner
test ! -e "$state/.runner"
test ! -e /etc/systemd/system/lza-runner.service
file=forgejo-runner-12.13.3-linux-amd64
echo "7f3cce915b922e6567272bf706d35c3b9cec6b69ed4d27340ace5cf52abdeefe  $file" | sha256sum --check
if ! id lza-runner >/dev/null 2>&1; then
    useradd --system --user-group --home-dir "$state" --shell /usr/sbin/nologin lza-runner
fi
install -d -m 755 "$bin" /etc/lza-runner
install -d -o lza-runner -g lza-runner -m 700 "$state"
install -m 755 "$file" "$bin/forgejo-runner"
install -m 755 check-image "$bin/"
printf '%s %s\n' "$package" "$image" > /etc/lza-runner/image
sed "s/@PACKAGE@/$package/g" runner.yml.in > /etc/lza-runner/runner.yml
if [[ ${4:-} == ske-read ]]; then
    test -S /run/lza-ske/api.sock
    test -s /run/lza-ske/token
    sed -i -e 's/lza-private-test:/lza-private-ske:/' \
        -e 's|^  valid_volumes: .*$|  valid_volumes: ["/run/lza-ske"]|' \
        -e 's|^  options: |  options: --volume /run/lza-ske:/run/lza-ske:ro |' /etc/lza-runner/runner.yml
elif [[ ${4:-} == standalone ]]; then
    test -S /run/lza-ske/api.sock
    test -s /run/lza-ske/token || test -S /run/lza-ske/token.sock
    test -s /run/lza-ske/standalone.mjs
    test "$(cat /run/lza-ske/package)" = "$package"
    install -d -o 10001 -g 10001 -m 700 /var/lib/lza-private-state
    sed -i -e 's/lza-private-test:/lza-private-standalone:/' \
        -e 's|^  valid_volumes: .*$|  valid_volumes: ["/run/lza-ske", "/var/lib/lza-private-state"]|' \
        -e 's|^  options: |  options: --volume /run/lza-ske:/run/lza-cycle:ro --volume /var/lib/lza-private-state:/var/lib/lza-private-state:rw |' /etc/lza-runner/runner.yml
elif [[ ${4:-} == cycle ]]; then
    test -S /run/lza-cycle/api.sock
    test -S /run/lza-cycle/configurator.sock
    test -s /run/lza-cycle/token || test -S /run/lza-cycle/token.sock
    test "$(cat /run/lza-cycle/package)" = "$package"
    sed -i -e 's/lza-private-test:/lza-private-cycle:/' \
        -e 's|^  valid_volumes: .*$|  valid_volumes: ["/run/lza-cycle"]|' \
        -e 's|^  options: |  options: --volume /run/lza-cycle:/run/lza-cycle:ro |' /etc/lza-runner/runner.yml
fi
chmod 644 /etc/lza-runner/{image,runner.yml}
"$bin/check-image"
unit=$(realpath lza-runner.service)
cd "$state"
IFS= read -rs token || test -n "$token"
[[ "$token" =~ ^[a-zA-Z0-9_-]+$ ]]
printf '%s\n' "$instance" "$token" "$(hostname)" | runuser -u lza-runner -- "$bin/forgejo-runner" register --config /etc/lza-runner/runner.yml
unset token
test -s .runner
chmod 600 .runner
install -m 644 "$unit" /etc/systemd/system/lza-runner.service
systemctl daemon-reload
systemctl enable --now lza-runner.service
systemctl is-active --quiet lza-runner.service
