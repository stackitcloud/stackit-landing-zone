# Application namespaces on shared SKE

[Deutsch](README.de.md) · [Platform runners](../README.md)

An Application Landing Zone template can request **a dedicated namespace on the platform cluster**. The project still has a separate OpenTofu lifecycle. This option creates no application cluster. The advanced native namespace services remain separate and cannot be published with this option.

For federated platform runs, the Configurator enables STACKIT identity on SKE and omits the admin kubeconfig from the plan and state. Register each namespace worker separately. Standalone OpenTofu keeps the module’s original authentication settings.

| Application target | Required cluster | Worker |
| --- | --- | --- |
| Corporate | SNA endpoint, same region and SNA ID | Private runner with connectivity to that SNA |
| Public | Public endpoint, same region, no SNA | Hosted worker with network access to the endpoint |

Apply the platform first. The approved output must contain exactly one matching cluster. Earlier contracts without cluster information remain valid for ordinary orders. Register the worker before publishing. The API checks its binding and requires a heartbeat within five minutes at publication and order time.

## Requester access

Open the order overview in My Landing Zones. It shows the name, cluster, region, endpoint and status. After the project Apply the worker creates `lza-<order UUID>`. When SKE reports the STACKIT IDP enabled, the worker creates a RoleBinding to `view` in this namespace for the verified STACKIT email at order time. Other existing permissions remain effective. Without that IDP the namespace has no automatic user grant. Private endpoints require a network path from the user's workstation too.

Use the commands shown in the overview with your own STACKIT identity. The [SKE IDP kubeconfig](https://docs.stackit.cloud/products/runtime/kubernetes-engine/getting-started/access-cluster/) requires `ske.cluster.kubeconfig.idp.create` in the cluster project for download. Alternatively obtain the IDP kubeconfig from the platform team. Use `--idp`. The admin variants are inappropriate for this role. The Configurator does not grant project IAM access to the cluster project or distribute worker credentials.

## Operator setup

1. Configure the API with `LZC_NAMESPACE_BINDING_IDS`, a JSON array of unique UUIDs. For each UUID store a KV v2 document at `configurator/namespaces/<id>` in the operator Secrets Manager. Restart API instances after changes. Keep old bindings until cleanup. Each document has exactly these fields.
   - `id`, `workspace`, `apply` (successful platform Apply ID), `project` (cluster project ID), `cluster` (name), `region`, `area` (SNA UUID or null), `execution` (private or hosted), `idp` (boolean matching the applied STACKIT IDP status).
   - `endpoint` (canonical HTTPS origin without a trailing slash), `ca` (lowercase SHA-256 of exact CA PEM bytes) and `tokenHash` (lowercase SHA-256 of a unique random 64-character lowercase hex worker token without newline). Verify both endpoint and CA independently.
2. Use a dedicated Kubernetes service account. Limit namespace get, create and delete to managed namespaces through RBAC and admission policy. Limit RoleBinding get and create to `lza-requester` with one verified User and bind only `view`. Do not deploy the disposable lab permissions. Protect the issuer and restrict egress to the configured API and cluster.
3. Run [reconcile.mjs](reconcile.mjs) every two minutes in a fresh container. Mount `worker-token`, `ca.pem` and a short-lived `kube-token` under `/run/secrets/lzc-namespace` read-only. Set `LZC_BINDING`, `LZC_ORIGIN` (Configurator HTTPS origin), `KUBE_ORIGIN` and `LZC_EXECUTION`. [orders.yml](orders.yml) targets a dedicated STACKIT Git pool with this environment and the script mounted read-only. Never run untrusted workflows there. A hosted scheduler can invoke the same Node program for Public. [run.sh](run.sh) is an alternative Docker launcher using a verified local image ID in `LZC_IMAGE` and a restricted kubeconfig at `/etc/lza-orders/<id>/issuer` next to the CA and worker token. It requests a token for `lza-automation/namespace-worker`. Scheduling, issuer provisioning and container mounts are operator tasks.
4. The worker checks namespace creation access, claims at most one job for two minutes and reports the observed UID. The API encrypts the order identity. Projections exclude credentials. A failed operation becomes eligible again after one minute. Never adopt an existing namespace with an unknown UID. Investigate lost acknowledgements and cluster changes before manual recovery.
5. A successful application destroy or completed retirement scope queues removal including the contents of the namespace. Platform teardown waits for confirmed absence. Keep the worker, cluster and network available until then. Check the namespace status separately from project Apply and retirement.

For the local K3s and PostgreSQL test use `NAMESPACE_TEST=1` with the [cycle test](../cycle/README.md). It exercises both worker modes with simulated project phase changes. It does not qualify hosted deployment or STACKIT IDP login.
