# Private STACKIT Git runner qualification

[English](README.md) | [Deutsch](README.de.md) | [Architecture](../docs/private-runner-concept.md)

This isolated OpenTofu root provisions one persistent Ubuntu AMD64 host on an
existing routed SNA network. It creates a private NIC, a security group and
one key pair. It does not create public IPs, routes, service accounts or Git
instances. Keep this state separate from the services that run on the host.

## Before provisioning

- Use a dedicated automation project in the intended SNA. Provide private
  management access from one RFC1918 host and controlled DNS and egress for
  Ubuntu packages and STACKIT Git. Block job access to metadata and unrelated
  networks at the host/network boundary. Workloads receive no VM credentials.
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
