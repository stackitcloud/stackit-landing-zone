#!/usr/bin/env bash
# Synthetic data only. No mounts, credentials, cloud accounts or external services.
set -euo pipefail
[[ $# == 1 && $1 =~ ^[a-f0-9]{64}$ ]] || exit 2
image=$(docker image inspect --format '{{.Id}}' "lzc-runner:$1")
[[ $(docker image inspect --format '{{index .Config.Labels "cloud.stackit.lzc.runner.sha256"}}' "$image") == "$1" ]]
job() {
    docker run --rm -i --network none --read-only --cap-drop ALL \
        --security-opt no-new-privileges --tmpfs /tmp:rw,exec,nosuid,nodev,size=2g \
        "$image" bash -euo pipefail -c "$1"
}
job '
    test "$(id -u)" = 10001
    test ! -w /home/vcap/app
    test ! -w /home/vcap/app/tools/tofu
    test -s "$SSL_CERT_FILE"
    test -d /home/vcap/app/providers
    ./runtime/bin/node --input-type=module -e "import { runWorker } from \"./apps/worker/dist/runner.js\"; if (await runWorker({root:process.cwd()}) !== \"failed\") process.exit(1)"
    ./tools/python3 -c "import gzip, lzma, ssl, xml.etree.ElementTree"
    ./runtime/bin/node --check apps/worker/dist/main.js
    ./runtime/bin/node tools/verify-native-runtime.mjs accelerator application-src/application retirement-src/retirement
'
# Exercise a real provider from the shipped mirror without any cloud access.
setup='
    export PATH="/home/vcap/app/tools:$PATH" TF_CLI_CONFIG_FILE=/home/vcap/app/runner.tfrc
    cp accelerator/.terraform.lock.hcl /tmp/
    ./runtime/bin/node --input-type=module -e "import { prepareNativeProviderLock } from \"./tools/native-runtime.mjs\"; await prepareNativeProviderLock(process.cwd(), \"/tmp\")"
    cd /tmp
    # Only the random provider belongs to this synthetic root.
    sed -n "/^provider .*hashicorp\/random\" {/,/^}/p" .terraform.lock.hcl > random.lock
    test -s random.lock
    mv random.lock .terraform.lock.hcl
    test ! -e previous-job
    touch previous-job
    echo "resource \"random_uuid\" \"test\" {}" > main.tf
    tofu init -lockfile=readonly -input=false -no-color >&2
'
job "$setup"'
    tofu plan -input=false -out=plan >&2
    cat plan
' | job "$setup"'
    cat >plan
    tofu apply -input=false plan >&2
    test "$(tofu state list)" = random_uuid.test
    cat terraform.tfstate
' | job "$setup"'
    cat >terraform.tfstate
    tofu plan -input=false -detailed-exitcode
    tofu plan -destroy -input=false -out=destroy
    tofu apply -input=false destroy
    remaining=$(tofu state list)
    test -z "$remaining"
'
