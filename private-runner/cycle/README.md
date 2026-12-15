# Private Kubernetes plan, apply and teardown

[Deutsch](README.de.md) · [VM pool](../README.md)

[Install the pool and manage a separate namespace](../namespace/README.md)

The instructions below describe the default ConfigMap test.

This opt-in API test by default manages the ConfigMap `lza-runner-test/lza-check`.
It uses an isolated state per target. Existing platform and application orders
continue to use their existing execution path. The local test uses K3s.
The [standalone test](../standalone/README.md) covers private SKE.
The hosted Configurator callback route still requires verification.

## Repeat locally

Use a dedicated Linux AMD64 Docker host with the verified runner image,
Python 3.11+, OpenSSL, Node and the Configurator dependencies installed
(`npm ci` in `landing-zone-configurator/app`). Put `k3s` v1.37.3,
`forgejo-17.0.3-linux-amd64` and `forgejo-runner-12.13.3-linux-amd64` in
one directory. The scripts verify all three binaries. Docker needs
`postgres:17-alpine` and `ubuntu:22.04`. From this directory run

```bash
python3 -B -m unittest test_register.py test_placement.py test_boot.py
node --test ../ske/bridge.test.mjs namespace-identity.test.mjs
bash test.sh /path/to/binaries "$RUNNER_SHA256"
```

The test initializes PostgreSQL, a synthetic Configurator session, private
Forgejo repository, runner and agentless K3s. It checks creation, no changes,
drift repair and deletion with seven jobs. A missing pool, wrong role, competing
request, wrong digest and replay must fail. The test removes its own lab on exit.

## Prepare a dedicated pool for a managed test

1. Follow the [VM prerequisites](../README.md). Use one private repository
   and pool per target. Only trusted operators can write any ref or run jobs.
   Every job on this host can use the mounted credentials. Keep shared runners
   away from this label. Put [cycle.yml](cycle.yml) at
   `.forgejo/workflows/cycle.yml` and record the full commit SHA.
2. Apply [rbac.yml](rbac.yml) only to a disposable cluster with a fresh
   namespace. Creation covers ConfigMaps in this namespace. Reads, changes
   and deletion are limited to `lza-check`. Keep the admin kubeconfig off the VM.
3. Set `LZC_PRIVATE_CYCLE_TARGETS` on the test API to an array of bindings.
   Save one object as `binding.json` for registration. Use UUIDs for
   `workspace`, `organization`, `area` (SNA) and a unique stable `target`.
   Set `pool` to the object from `tofu output -json pool`, `host` to the Git
   hostname, `repository` to `owner/name`, `repositoryId` to its numeric ID,
   `commit` to the SHA, `package` to the runner package SHA-256 and `ca` to
   the SHA-256 of the cluster CA PEM normalized by `openssl x509`.
   Mount a repository API token at `/run/secrets/lzc-cycle-<target>-git` and
   32 random bytes encoded as lowercase hex at `/run/secrets/lzc-cycle-<target>-claim`.
   Keep the binding stable until teardown. Provide TLS access to the API's
   `/api/internal/private-cycle/` route only from the test infrastructure.
4. Load the verified image. Copy `forgejo/` with the checked runner binary,
   `cycle/` and `ske/` into root-owned `/opt/lza/` on each VM. As root run
   `/opt/lza/cycle/prepare.sh KUBE_IP KUBE_HOST KUBE_CA API_IP API_HOST API_CA TARGET PACKAGE`.
   Both IPs use port 443. Supply absolute CA file paths. Pipe two lines over
   verified SSH, the claim secret followed by the output of
   `kubectl -n lza-runner-test create token cycle --duration=15m`.
   Repeat while idle after reboot or token expiry. Jobs have loopback and two
   TLS pass-through sockets. Secrets reside in host tmpfs.
5. Verify SSH host keys independently and configure the management user for each
   private IP. Pipe the Git registration API credential to
   `python3 register.py binding.json "$IMAGE_ID"` from the management host.
   Check runner names and status in Git. Drain and unregister before VM removal.

## API sequence

A platform engineer in the verified workspace uses GET for status and POST
with session and CSRF protection at `/api/v1/plans/private-cycle/<target>`.
Send `{"action":"plan"}` or `{"action":"destroy"}` to plan. Review `change`,
then submit `{"action":"apply","request":"<plan UUID>","digest":"<SHA-256>"}`
within 15 minutes. Git receives only a request ID. The API checks the pinned
workflow, active job, inventory and session before releasing work. Claims expire
after five minutes. Plans and state are encrypted in PostgreSQL with the
Configurator artifact key. The target stays locked during execution.

Use `{"action":"cancel","request":"<UUID>"}` to discard queued work, a plan
or its pending review. After an uncertain dispatch check status first. A claimed
apply with a missing result stays locked for manual reconciliation. Never retry
blindly or redirect to a public runner.

## Use the Apply tab

To display this test in the Configurator, add a `platform` object to the
target binding before its first use. Set `apply` to the successful platform
Apply UUID and `cluster` to the cluster name. Verify the cluster, CA, SNA
and project together before enabling the binding. The display name comes
from the operator. The API checks the workspace, verified organization,
role, current state version and retirement status both before submission
and when the runner claims the job. A binding without `platform` is for
the isolated API test only and has no UI entry.

Open **Apply → Check private cluster**. Select **Plan check**. Review the
cluster name and proposed action. Select **Create test data** or **Repair
test data** to approve the saved plan. A matching configuration needs no
approval. To clean up, select **Plan test data removal**, then **Delete
test data**. This only removes the test ConfigMap. Finish cleanup before
changing the platform or starting retirement. An outdated binding cannot
start jobs. Rebinding an existing state requires operator reconciliation.

To exercise the Apply tab locally, install the project's Playwright Chromium
and run `CYCLE_BROWSER=1 bash test.sh /path/to/binaries "$RUNNER_SHA256"`.
The harness supplies a synthetic platform Apply, session and plan list. It
runs the React panel in Chromium against the test API and PostgreSQL.

Run `node editor.mjs` to check the editor with synthetic data in Chromium
in German and English. The preview lists planned VMs under the automation
project. The Apply check shows Git availability for its bound pool when
idle. Only a job can verify access to the private cluster.

## Hosted API

Set `LZC_PRIVATE_RUNNER_TARGET_IDS` on the API to a JSON array of unique target UUIDs instead of local file configuration. In the operator Secrets Manager, `configurator/private-runners/<UUID>` contains `binding` (including `platform.apply` and `platform.cluster`), `git` and `claim`. Use a unique claim secret per target. [Application namespace orders](../orders/README.md) use separate bindings.
