# Private Kubernetes qualification without the Configurator

[Deutsch](README.de.md) · [Host and repository requirements](../README.md)

[Install the pool and manage a separate namespace](../namespace/README.md)

The instructions below describe the default ConfigMap test.

Use one dedicated host and one trusted, private STACKIT Git repository. This
workflow by default manages the test ConfigMap `lza-runner-test/lza-check`. Restrict
all workflow and repository write access to operators trusted with the host.
A workflow author can access the mounted state and test credentials.
Keep the state directory on an encrypted persistent disk. Never share this
local backend across VMs. It stores a test plan for review and local state,
including backups. Clean up after verifying destruction.

## Private SKE test

On 15 December 2026, two complete cycles ran in EU01 using STACKIT Git, one
private runner VM and SKE with `access_scope = "SNA"`. An independent
Kubernetes read confirmed the ConfigMap after plan and apply, then confirmed
its removal after destroy plan and apply. Before the second cycle the VM
was drained, rebooted and returned to service. Hosted Configurator callbacks
and namespace orders were outside this test.

## Procedure

1. Provision the pool, verify the host and job image, and load the image per
   the host guide. Copy the reviewed private-runner tree to the VM. Install
   [test RBAC](../cycle/rbac.yml) on an isolated test cluster.
2. Pipe a short-lived token for that test identity on stdin to
   `sudo -n ./prepare.sh PRIVATE_API_IPV4 TLS_HOSTNAME CA_FILE PACKAGE_SHA256`
   in this directory. The private endpoint uses port 443. Repeat after reboot
   or token expiry on a drained host. The token stays under /run.
3. Put [standalone.yml](standalone.yml) in `.forgejo/workflows/` on protected
   main. From the forgejo directory pipe the registration token to
   `sudo -n ./install.sh https://example.git.onstackit.cloud PACKAGE_SHA256 IMAGE_ID standalone`.
4. Dispatch `plan` on main. Check the target, action and plan SHA-256 in the
   job output. Dispatch `apply` with that digest within 15 minutes. To remove
   the object, dispatch `destroy` and approve its new plan via `apply`.
   Every new plan invalidates the previous one. After interruption verify
   the job stopped and reconcile local state and cluster before removing a
   stale busy directory and planning again. Remove test RBAC last.

For isolated local testing, use the [cycle test](../cycle/README.md) with
`STANDALONE=1`. It runs Forgejo, a private K3s endpoint and the job container
without the Configurator or PostgreSQL.
