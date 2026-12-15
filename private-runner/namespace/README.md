# Install a private pool and test a namespace

[Deutsch](README.de.md) · [Platform infrastructure](../README.md)

Use a fresh disposable cluster. One binding manages one new namespace with a
separate OpenTofu state. Omitting `namespace` selects the ConfigMap test.
Existing platform resources, Helm releases and Application orders stay on
their current paths. Never import an existing namespace into this test.

## Select a pool from platform state

Prepare the binding described below without `area` and `pool`. Read only
the named output from the corresponding platform. Use the key from
`platform_kubernetes` and the SKE project ID. The script selects a unique
pool in the same region and SNA. Add `--pool POOL_KEY` for multiple matches.
Review the result before installation. It contains private IP addresses.

```bash
umask 077
tofu -chdir=src output -json private_runner_routes |
  python3 -B private-runner/cycle/placement.py template.json "$CLUSTER_KEY" "$SKE_PROJECT_ID" > binding.json
```

## Prepare the target

1. Create the [pool](../README.md) and a dedicated private repository. Protect
   every ref and restrict workflow execution to trusted operators. Any job
   on this pool can reach the token socket. Treat Docker access as host
   administration. Keep the approved workflow on main.
2. Follow the [binding format](../cycle/README.md). Add
   `"namespace": "lza-private-demo"` before first use. With the Configurator,
   include `platform.apply` and `platform.cluster`, configure the API secrets
   and use `.forgejo/workflows/cycle.yml`. For [standalone](../standalone/README.md)
   use `.forgejo/workflows/standalone.yml`, one VM and a fresh encrypted disk
   at `/var/lib/lza-private-state`. Keep target, area, pool, Git, CA and
   package fields in the installer file. No Configurator API is required.
3. Create namespace `lza-runner-test` and service account `cycle` inside it.
   Grant creation of namespaces with an admission policy restricting the name,
   plus get, patch, update and delete on the exact name. [lab.yml](lab.yml)
   is for disposable K3s only. RBAC alone permits creation under other names.
   [Issuer RBAC](../cycle/issuer-rbac.yml) grants user `lza-issuer` permission
   to request a token for that service account. Install its restricted kubeconfig
   as root at `/etc/lza-issuer/config` (0600) and kubectl at
   `/usr/local/bin/kubectl`. Verify cluster identity and CA independently.
   Keep the cluster administrator credentials off the VM.
4. Verify SSH host keys, private routing, cloud-init, Docker and passwordless
   sudo for the management host. Run from the repository root on that host.
   Use the verified Docker save archive, image ID and pinned runner binary.
   Supply the Git API token on line one of a protected input stream. Only
   Configurator mode needs line two, the matching 64-character hex claim.

```bash
python3 -B private-runner/cycle/bootstrap.py binding.json runner.tar "$IMAGE_ID" \
  /trusted/forgejo-runner-12.13.3-linux-amd64 \
  --cluster "$PRIVATE_IP" "$CLUSTER_HOST" cluster.pem \
  --api "$API_IP" "$API_HOST" api.pem < /run/secrets/pool-input
```

Omit the entire `--api` option for standalone. Both endpoints use port 443.
Installation runs separately after infrastructure Apply. Existing registrations
are skipped. Check each VM in Git. The host retains the Git registration,
issuer profile and, in Configurator mode, a host-encrypted claim. On boot
systemd recreates sockets and runtime files. Each job requests a fresh
15-minute Kubernetes token. Host administrators remain trusted.

## Operate and remove

Use Platform Apply or the standalone workflow to plan, review and approve
within 15 minutes. Plan again to detect drift. The Configurator shows Git
availability and the expected package. Verify connectivity with a plan.
Standalone binds its local state to hostname, CA and namespace. Reconcile
older unbound volumes before use. If the namespace UID changes, disappears
or is terminating, stop and reconcile. Avoid concurrent cluster changes.

**Namespace deletion removes everything inside it.** Inspect its contents
before approval. Confirm the name in the Configurator or approve the exact
destroy plan digest in standalone. Finish before replacing the platform,
starting retirement or removing the pool.

In the Configurator, select the platform under **Retire** to see outstanding
private work. Review the removal plan, confirm deletion and refresh the
platform list before announcing retirement. If the binding is unavailable,
ask the operator to check the original Apply and runner mapping. The database
links the encrypted job to its Apply ID and records whether cleanup is due.

Pause dispatch and wait for jobs to finish. Run as root on a dedicated host
`bash /opt/lza/forgejo/maintenance.sh drain`. Verify the last result before
maintenance. Use `resume` after maintenance or unregister the host in Git
before removing it. Never replay an interrupted Apply without reconciliation.

## Local verification

From [cycle](../cycle/README.md), prefix the test command with
`NAMESPACE_TEST=1` and optionally one of `CYCLE_BROWSER=1`, `STANDALONE=1`
or `HANDOVER_TEST=1`. Handover uses two registrations on one machine between
plan and apply. These tests use K3s and a test issuer. They do not verify
VM boot, independent failure domains, hosted callbacks or private SKE.
