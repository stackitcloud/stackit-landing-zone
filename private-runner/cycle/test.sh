#!/usr/bin/env bash
# Dedicated Linux Docker host only. No STACKIT credentials or published ports.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
export APP="$PWD/landing-zone-configurator/app"
d=$(realpath "${1:?directory with pinned Forgejo, runner and k3s binaries}")
sha=${2:?package SHA-256}
[[ "$sha" =~ ^[0-9a-f]{64}$ ]]
echo "08ff1663d3e1aa392785c3d8928a33b296ccb6753037e00b490ce35a9810ec3c  $d/k3s" | sha256sum --check
docker image inspect "lzc-runner:$sha" >/dev/null
if [[ ${STANDALONE:-0} != 1 ]]; then (cd "$APP"; node_modules/.bin/tsc -b apps/api); fi
w=$(mktemp -d)
net=lza-cycle-${w##*.}
export KUBE_NAME=$net-kube
cleanup(){
  set +e
  touch "$w/stop"
  if [[ -n ${git_pid:-} ]]; then wait "$git_pid" || true; fi
  for id in "${kube_id:-}" "${pg_id:-}"; do
    if [[ -n "$id" ]]; then docker stop -t 5 "$id" >/dev/null; fi
  done
  if [[ -n ${network:-} ]]; then docker network rm "$network" >/dev/null; fi
  if [[ -d "$w/state" ]]; then
    docker run --rm --network none -v "$w/state:/state" ubuntu:22.04 chown -R "$(id -u):$(id -g)" /state
  fi
  rm -rf -- "$w"
}
trap cleanup EXIT
mkdir "$w/pg"
if [[ ${STANDALONE:-0} != 1 ]]; then
pg_id=$(docker run -d --rm --network none -e POSTGRES_HOST_AUTH_METHOD=trust -v "$w/pg:/var/run/postgresql" postgres:17-alpine)
fi
network=$(docker network create --internal "$net")
pg(){ docker exec -i "$pg_id" psql -X -v ON_ERROR_STOP=1 -U postgres "$@"; }
ip=$(docker network inspect "$net" --format '{{(index .IPAM.Config 0).Subnet}}'|sed 's/\.0\/[0-9]*$/.5/')
echo "$ip" > "$w/ip"
kube_id=$(docker run --name "$KUBE_NAME" --network "$net" --ip "$ip" -d --rm -v "$d/k3s:/k3s:ro" ubuntu:22.04 /k3s server --node-ip "$ip" --advertise-address "$ip" --bind-address "$ip" --disable-agent --https-listen-port 6443 --tls-san api.test.internal --disable traefik,servicelb,metrics-server,coredns,local-storage --disable-network-policy)
ip=$(cat "$w/ip"); k(){ docker exec -i "$KUBE_NAME" /k3s kubectl --kubeconfig=/etc/rancher/k3s/k3s.yaml --server=https://"$ip":6443 "$@"; };
for i in {1..90}; do
  if k get --raw=/readyz >/dev/null 2>&1 && { [[ ${STANDALONE:-0} == 1 ]] || pg -c 'SELECT 1' >/dev/null 2>&1; }; then break; fi
  sleep 1
done
k create -f - <private-runner/cycle/rbac.yml
mkdir "$w/share"
chmod 755 "$w/share"
cp private-runner/ske/bridge.mjs private-runner/cycle/{main.tf,job.mjs} "$w/share/"
docker exec "$KUBE_NAME" cat /var/lib/rancher/k3s/server/tls/server-ca.crt > "$w/share/ca.pem"
if [[ ${NAMESPACE_TEST:-0} == 1 ]]; then
  k create -f - <private-runner/namespace/lab.yml
  # Restricted to this disposable, isolated k3s fixture.
  k create clusterrole order-lab --verb=create,get,delete --resource=namespaces,rolebindings.rbac.authorization.k8s.io
  k create clusterrole order-view --verb=bind --resource=clusterroles.rbac.authorization.k8s.io --resource-name=view
  k create serviceaccount order -n lza-runner-test
  for role in order-lab order-view; do
    k create clusterrolebinding "$role" --clusterrole="$role" --serviceaccount=lza-runner-test:order
  done
  for attempt in {1..20}; do if k auth can-i get namespaces --as=system:serviceaccount:lza-runner-test:order >/dev/null; then break; fi; sleep 1; done
  k create token order -n lza-runner-test --duration=10m | node private-runner/orders/lab.mjs "$ip" "$w/share/ca.pem"
  cp private-runner/cycle/namespace-identity.mjs private-runner/namespace/main.tf "$w/share/"
  echo lza-private-demo > "$w/share/namespace"
fi
echo api.test.internal > "$w/share/hostname"
k create -f - <private-runner/cycle/issuer-rbac.yml
if k --as=lza-issuer create token default -n lza-runner-test >/dev/null 2>&1; then exit 1; fi
echo "$sha" > "$w/share/package"
chmod 444 "$w/share/"*
if [[ ${STANDALONE:-0} == 1 ]]; then
  cp private-runner/standalone/standalone.mjs "$w/share/"
  chmod 444 "$w/share/standalone.mjs" "$w/share/job.mjs"
  mkdir -m 700 "$w/state"
  docker run --rm --network none -v "$w/state:/state" ubuntu:22.04 chown 10001:10001 /state
else
echo configurator.test.internal > "$w/share/api-host"
cat /proc/sys/kernel/random/uuid > "$w/share/target"
openssl rand -hex 32 > "$w/share/claim-token"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=configurator.test.internal' -addext 'subjectAltName=DNS:configurator.test.internal' -keyout "$w/api.key" -out "$w/share/api-ca.pem" 2>/dev/null
chmod 444 "$w/share/"*
pg -c 'CREATE ROLE configurator_migration LOGIN; CREATE ROLE configurator_app LOGIN;'
pg -c 'CREATE DATABASE cycle OWNER configurator_migration'

(cd landing-zone-configurator/app; PGHOST="$w/pg" PGUSER=configurator_migration PGDATABASE=cycle node --input-type=module -e 'import {migrate} from "./apps/api/dist/storage/migrations.js";import pg from "pg";const client=new pg.Client();await client.connect();try{await migrate(client,"apps/api/db",n=>console.log(n));console.log("migration ok")}finally{await client.end()}' >/dev/null)
pg -d cycle -qAt <<'SQL' > "$w/identity"
begin;
insert into lzc_auth.users(github_id,github_login) values(717171,'cycle') returning id as uid \gset
insert into lzc.tenants(name,kind,organization_verified,organization_id) values ('cycle','organisation',true,gen_random_uuid()) returning id as tid,organization_id as org \gset
insert into lzc.memberships(tenant_id,user_id,role,product_roles) values(:'tid',:'uid','admin',array['platform-engineer']);
insert into lzc.stackit_identities(user_id,issuer,subject,email,verification_method,valid_until)
values(:'uid','https://accounts.stackit.cloud',gen_random_uuid(),'owner@stackit.cloud','device-grant-userinfo',now()+interval '1 hour');
insert into lzc.stackit_organization_access(tenant_id,user_id,organization_id,organization_name,valid_until)
values(:'tid',:'uid',:'org','cycle',now()+interval '1 hour');
insert into lzc_auth.sessions(id,token_hash,user_id,tenant_id,csrf_token,expires_at) values(gen_random_uuid(),repeat('x',43),:'uid',:'tid',repeat('y',43),now()+interval '1 hour') returning id as sid \gset
select gen_random_uuid() as prep,gen_random_uuid() as plan,gen_random_uuid() as applied,gen_random_uuid() as state_key \gset
insert into lzc.deployment_preparations(id,tenant_id,owner_user_id,name,manifest)
values(:'prep',:'tid',:'uid','fixture',jsonb_build_object('organization',jsonb_build_object('id',:'org')));
insert into lzc.platform_states(state_key,tenant_id,owner_user_id,version,ciphertext,stable_aad,federated_http)
values(:'state_key',:'tid',:'uid',1,'fixture',true,true);
insert into lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,mode,status)
values(:'plan',:'tid',:'uid',:'prep',repeat('p',43),'platform-plan','succeeded');
insert into lzc.plan_runs(id,tenant_id,owner_user_id,preparation_id,ticket_hash,mode,status,operation,plan_id,artifact_sha256,state_key,state_version,applied_state_version,finished_at)
values(:'applied',:'tid',:'uid',:'prep',repeat('a',43),'platform-apply','succeeded','apply',:'plan',repeat('a',64),:'state_key',0,1,now());
select json_build_object('apply',:'applied','id',:'sid','userId',:'uid','tenantId',:'tid','organization',:'org');
commit;
SQL
test -s "$w/identity" && echo seeded
if [[ ${NAMESPACE_TEST:-0} == 1 ]]; then k create token order -n lza-runner-test --duration=10m | (cd "$w"; node "$APP/../../private-runner/orders/integration.mjs"); fi
cat /proc/sys/kernel/random/uuid > "$w/area"
cat /proc/sys/kernel/random/uuid > "$w/target-project"
openssl rand -base64 32 > "$w/dbkey"
fi
python3 private-runner/forgejo/test_dispatch.py "$d/forgejo-17.0.3-linux-amd64" "$d/forgejo-runner-12.13.3-linux-amd64" "$sha" "$w" &
git_pid=$!
for i in {1..60}; do
  if [[ -s "$w/git.json" ]]; then break; fi
  kill -0 "$git_pid"
  sleep 1
done
test -s "$w/git.json"
sleep 3
if [[ ${STANDALONE:-0} == 1 ]]; then
  (cd "$w"; node "$APP/../../private-runner/standalone/test.mjs")
else
  (cd "$w"; node "$APP/../../private-runner/cycle/test.mjs")
fi
remaining=$(k get configmap -n lza-runner-test lza-check --ignore-not-found -o name)
test -z "$remaining"
if [[ ${NAMESPACE_TEST:-0} == 1 ]]; then
  remaining=$(k get namespace lza-private-demo --ignore-not-found -o name)
  test -z "$remaining"
fi
echo "Private cycle complete"
