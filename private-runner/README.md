# Private STACKIT Git runner qualification

[English](README.md) | [Deutsch](README.de.md) | [Architecture](../docs/private-runner-concept.md)

[Install the pool and manage a separate namespace](namespace/README.md)

The instructions below describe the default ConfigMap test.

## Runner pools in the Platform Landing Zone

Configure **Platform → Private runners** or set `private_runner_pools` in
`src`. For each pool the Accelerator creates an automation project under the
platform folder, attaches it to the selected SNA and provisions the hosts.
Use `tofu output -json private_runner_pools` for registration. Use the separate
`vm` root below only when supplying an existing project.

SKE provisioning uses the STACKIT API. Create the cluster and pool first,
register the VMs in a dedicated STACKIT Git repository and test DNS, routing,
TLS and Kubernetes permissions from the job. Then add namespace services.
Match both region and SNA by area key or explicit ID. A registered runner can
still lack API access. Standalone operators can use a connected execution host
when the native check warns. The Configurator tests a ConfigMap by default.
[Application namespace orders](orders/README.md) require a registered worker. Remove consumers before
retiring the cluster and pool. Never put tokens or private keys in tfvars.

```hcl
private_runner_pools = {
  ops = {
    region           = "eu01"
    network_area_key = "default"
    pool_size        = 2
    management_ip    = "10.10.1.2"
    image_id         = "<Ubuntu AMD64 UUID>"
    ssh_public_key   = "ssh-ed25519 <public key>"
  }
}
```

[Standalone Git workflow for a private Kubernetes test](standalone/README.md)

## Existing project

This isolated OpenTofu root provisions a pool of 1–16 persistent Ubuntu AMD64 hosts.
Use an existing routed SNA subnet (`network_id`) or create one with
`network_prefix`. Each host has a private NIC. The pool shares a security group
and a key pair. Drain the highest numbered hosts before reducing `pool_size`.
See the [Configurator integration test](cycle/README.md) for private jobs.
Deleting the host also deletes its dedicated boot volume. It does not create public IPs, routes, service accounts or Git
instances. Keep this state separate from the services that run on the host.

## Before provisioning

- Use a dedicated automation project in the intended SNA. Provide private
  management access from one RFC1918 host and controlled DNS and egress for
  Ubuntu packages and STACKIT Git. Block job access to metadata and unrelated
  networks at the host/network boundary. Workloads receive no VM credentials.
- Check the runner network's public egress address before creating Git.
  With SNAT, Git sees the router address even when SSH uses a separate jump
  host. Allow the runner and operator egress addresses. ACL changes can
  replace the Git instance. Review the plan first and avoid replacing an
  existing instance.
- Create a **private, dedicated qualification repository** in STACKIT Git.
  Enable Actions, restrict writes to trusted operators and allow only the
  reviewed manual workflow. Do not reuse a repository accepting untrusted
  branches, pull requests or arbitrary jobs. Labels select machines, they do
  not authorize code. The daemon controls Docker and must be trusted as root.
- Build and verify the [job image](../docs/private-runner-concept.md#local-job-image-test)
  on a trusted Linux AMD64 build host. Record the package SHA-256 and the image
  ID from `docker image inspect --format '{{.Id}}' "lzc-runner:$RUNNER_SHA256"`.
  Keep both values independent of the transfer channel.

## Setup

1. From `private-runner/vm` run `tofu init`, `tofu validate` and `tofu test`.
   Set the [inputs](vm/variables.tf) in a private file outside Git.
   Run `tofu plan -var-file=/private/runner.tfvars -out=runner.tfplan`.
   Review the project, SNA, subnet, source IP and costs before
   `tofu apply runner.tfplan`. Use a protected backend with one writer.
2. On the returned private address verify the SSH host key independently and
   wait for `cloud-init status --wait`. Transfer the image using `docker save`
   and `docker load` over the authenticated management channel. Copy the
   reviewed `forgejo/` directory into a root-controlled location. Place
   [Forgejo Runner 12.13.3](https://code.forgejo.org/forgejo/runner/releases/tag/v12.13.3)
   there as `forgejo-runner-12.13.3-linux-amd64`.
3. Put [qualification.yml](forgejo/qualification.yml) on the protected default
   branch under `.forgejo/workflows/`. Obtain the repository registration token
   from [Settings → Actions → Runners](https://docs.stackit.cloud/products/developer-platform/git/how-tos/pipelines-custom-runner/).
   Pipe that token once to the following command on the VM through the private
   management channel. Do not include it in arguments, user data or state.

   ```bash
   sudo -n ./install.sh https://example.git.onstackit.cloud "$RUNNER_SHA256" "$IMAGE_ID"
   ```

4. Verify `systemctl is-active lza-runner` and the repository's runner list.
   Start the manual workflow. Require both jobs to pass on this runner.
   The first checks native tools and all three OpenTofu roots. The second
   checks that the first container's marker is absent. This proves dispatch
   and job isolation checks only. Private service access, Configurator
   approval and customer deployments remain outside this test.
5. Before teardown disable dispatch, drain the active job, stop the service
   and remove the registration in Git. Review `tofu plan -destroy` with the
   same inputs and backend and apply only that saved plan. Retain the shared
   Git instance, network and project.

## Local integration test

On an isolated Docker host with Python 3.11+, use the verified image above and
the official Linux AMD64 binaries of [Forgejo 17.0.3](https://codeberg.org/forgejo/forgejo/releases/tag/v17.0.3)
and Runner 12.13.3. From this directory run

```bash
python3 forgejo/test_dispatch.py /path/to/forgejo /path/to/forgejo-runner "$RUNNER_SHA256"
```

The test verifies both binaries, creates a temporary loopback Forgejo instance,
registers the runner for one private repository and verifies both job results.
Job networking is disabled on the VM as well. Only the daemon connects to Git. No STACKIT login is used. Managed STACKIT
Git can run a different server version and needs its own qualification.

## Managed STACKIT Git test

On 14 December 2026, two manual runs passed on STACKIT Git (Forgejo 16.0.6)
with Runner 12.13.3 on a private Ubuntu 24.04 VM in an SNA. The host used
Docker 29.1.3 and the job image contained the v2.6.11 runner package with
OpenTofu 1.12.6. Only the temporary SSH jump host had a public VM address.

To repeat the persistence check, let both jobs finish and check that Docker
has removed their containers. On the dedicated host, restart the idle daemon
with `sudo systemctl restart lza-runner`. Run the same workflow again without
registering a second time. Both `verify` and `clean` must succeed on each run.
The jobs ran offline. Access to a private service API and dispatch from the
Configurator require separate tests.

[Private Kubernetes read check](ske/README.md)
