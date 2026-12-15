#!/usr/bin/env bash
# Run as root on a dedicated VM after pausing dispatch in the repository.
set -euo pipefail
[[ $EUID == 0 && $# == 1 ]]
exec 9>/run/lza-maintenance.lock
flock -n 9
gate=/etc/lza-runner/drained
clear_host(){
    local ids
    ids=$(docker ps -aq)
    if [[ -n "$ids" || -e /var/lib/lza-private-state/busy ]]; then
        echo 'A job or residue exists. Keep this VM out of service and reconcile it.' >&2
        return 1
    fi
}
case "$1" in
    drain)
        # Never terminate a known running container. The systemd unit lets an
        # assignment racing the stop finish using Forgejo's shutdown timeout.
        clear_host
        touch "$gate"
        systemctl stop lza-runner.service
        clear_host
        echo 'Drained. Check Git and the last job result before maintenance.'
        ;;
    resume)
        test -f "$gate"
        clear_host
        /usr/local/lib/lza-runner/check-image
        systemctl start lza-prepare.service
        test -S /run/lza-cycle/token.sock || test -S /run/lza-ske/token.sock
        unlink "$gate"
        if ! systemctl start lza-runner.service || ! systemctl is-active --quiet lza-runner.service; then
            touch "$gate"
            exit 1
        fi
        ;;
    *) exit 2 ;;
esac
