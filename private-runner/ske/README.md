# Private Kubernetes read check

[Deutsch](README.de.md) · [Runner](../README.md)

This opt-in check uses the Kubernetes provider in the verified job image to
read only `default/kube-root-ca.crt`. The pod network is unnecessary. The job
has loopback only. A host socket forwards TLS to one private IPv4 address on
port 443. The provider verifies the API hostname and the cluster CA.

Use the API hostname and CA from the SKE credentials and the API address
reachable from the SNA. The local CONNECT proxy accepts only that hostname on
port 443 and connects through a fixed socket. This preserves the hostname
in both TLS and the HTTP Host header. A loopback provider host can cause
HTTP 404 even with a valid TLS connection.

In addition to RFC1918, installation accepts addresses in `100.64.0.0/10` only
for SKE API names matching `api.<cluster>.<id>.s.ske.eu01.onstackit.cloud`
or the equivalent EU02 format. VM management still requires RFC1918.
Request PrivateCluster enablement if needed. See the
[standalone test](../standalone/README.md) for the verified workflow.

## Dedicated test host

1. Follow the [host prerequisites](../README.md). Use a dedicated private
   repository with a protected default branch and trusted writers only.
   Put the exact [workflow](qualification.yml) at
   `.forgejo/workflows/qualification.yml`. Record the full commit SHA.
2. On the trusted administration machine verify the target context and apply
   [rbac.yml](rbac.yml) to the disposable cluster. Independently verify the
   API address, TLS hostname and CA. Copy only the CA and this directory to
   the dedicated VM. Never copy the administrative kubeconfig.
3. Pipe `kubectl -n default create token lza-private-probe --duration=15m`
   over authenticated SSH to
   `sudo -n /opt/lza-install/ske/prepare.sh PRIVATE_IP TLS_HOSTNAME /path/to/ca.pem`.
   Use a single PEM CA certificate. The token stays in host tmpfs. Repeat
   preparation only while idle after reboot or expiration.
4. Follow the runner installation instructions, appending `ske-read` as the
   fourth argument to `install.sh`. This profile permits one directory mount
   and uses the label `lza-private-ske`. Every job on this runner can read
   the temporary token. Keep the runner exclusive to this test repository.
5. For a manual run supply a new UUID as the request input. For the API
   check, use the configuration below. When finished, drain the runner,
   remove its Git registration, revoke the repository token, delete the
   test RBAC manifest and tear down the disposable host.

## Configurator API

Disabled by default. Mount a dedicated repository-only Git token with
repository read/write permission at `/run/secrets/lzc-private-ske-git` in
the API process. Set `LZC_PRIVATE_SKE_CHECK` to a JSON object with
`workspace` (workspace UUID), `host` (instance hostname), `repository`
(owner/name), `repositoryId` (positive integer) and `commit` (full SHA).
This test binding supports one workspace per API installation.

A signed-in platform engineer in that workspace can POST to
`/api/v1/plans/private-ske-check` with the usual Origin and CSRF header,
without body or query parameters. The API checks the private repository and
workflow digest, dispatches by commit and matches the request UUID, run,
commit, job and runner label. A timeout leaves the outcome unknown. Inspect
Git before retrying. This is a connectivity check only. It cannot authorize
or dispatch customer plans or applies.
