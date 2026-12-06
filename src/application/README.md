# Separate Application Landing Zone root

[English](README.md) | [Deutsch](README.de.md)

This root plans **one new application instance**, reusing `../modules/landing-zone`.
It does not create platform folders, SNAs, platform services or other applications.
It works with manually resolved CLI inputs or Configurator-generated inputs.
No Configurator API, database, session, job grant or template engine is required
for direct CLI use. Do not migrate existing combined state by changing directories
or deleting its `landing_zones` entries: that can plan destructive changes.

When the platform enables `audit_logs.managed_resources`, each published target
includes non-secret `audit_router.project_id` and `audit_router.instance_id`
references. This root adds a project Telemetry Link and a dedicated ingestion
token in that central project, using the deployment identity. Keep the State
backend inaccessible to workload identities because it contains this token.
Historical contracts without these references remain unchanged. Existing orders
use an approved platform upgrade and a fresh reviewed Plan/Apply; see
[audit coverage](../../docs/architecture.md#audit-coverage).

The Configurator resolves templates and checks its own identity/approval policies.
CLI users supply the resolved values directly, including owner and service
settings. In either mode, STACKIT IAM and backend policy enforce permissions;
input metadata, template versions and provenance labels are not an IAM boundary.

The reused module creates a project, an automation service account and its key,
Object Storage buckets/credentials, plus the selected Secrets Manager and
Observability services. Corporate instances reference a platform-owned SNA and
create their project network/routing. Public instances can optionally create a
local project network using `network_enabled`, with an optional
`network_prefix_length`. This network is not SNA-routed; legacy public inputs
without the option continue to create no network. Schema 2 templates fix these
values rather than allowing order overrides. The root exposes a non-secret
`project_network` reference, not service credentials. A local network does not
qualify its private CIDR as an Observability ACL source. This scope must appear in template
publication and plan review. Generated credentials remain in the protected
application state; they are not exposed by the root outputs.

For Corporate projects, a null `network_prefix_length` inherits the current
SNA-region default through a read-only provider query during Plan. Explicit
prefixes are preserved and configured DNS is retained. The credential needs SNA
region read access. A changed SNA default may produce a network replacement in a
later Plan; review that change before Apply. This works with existing platform
contracts and does not require a new contract field or State migration.


The application root accepts `provision_static_credentials = false` for projects that use federation. The automation service account and its permissions remain in the project. OpenTofu skips its long-lived key and the managed Object Storage access key. For an existing application, review their removal in the plan and migrate any consumers before applying. Audit routing credentials have a separate lifecycle.

## Project ownership and workload automation

`application.owner_email` records the responsible requester. By default it is
also the initial project owner, preserving existing inputs. An explicitly supplied
`application.initial_owner_email` instead creates the project with the reviewed
central user or service-account subject. Grant the requester their intended
project roles through `role_assignments`; this does not create an owner-less
project. `application.automation_role` independently selects the automation
service account's project role, including a project custom role declared in
`custom_roles`. The default remains `owner` for compatibility. The existing
`sa_owner` resource address is retained even when its selected role changes.

Review any change to these fields for an existing deployment as an IAM migration;
no existing grant is silently removed. Custom role creation precedes its automation
binding. A restricted role does not cancel direct/group/inherited owner grants.
Users who can retrieve a privileged automation key may gain that identity's
permissions, so protect State and credentials separately. These inputs are native
capabilities; Configurator publication requires its separately reviewed source,
identity and approval contracts. No live IAM least-privilege acceptance is implied
by a successful mock Plan.

## Independent two-phase CLI workflow

### Phase 1: Platform

Use the normal [Accelerator bootstrap procedure](../../docs/getting-started.md).
For a **new** platform-only installation, explicitly configure `landing_zones = {}`,
`sandboxes = []` and `landing_zone_namespace_services = {}` before the first Apply.
Retain the required platform services and governance folders. The existing root
remains compatible with combined installations; a separate physical platform root
and existing-state migration are not introduced here.

After reviewing and applying the platform plan, export only the non-secret handoff:

```sh
tofu -chdir=src output -json platform_contract > platform-contract.json
```

This contains organization, folder, region, SNA, next-hop and nameserver references,
not complete platform state or credentials. Its revision is a deterministic UUID
derived from the namespace and exported references. Changed references change the
revision; retain the reviewed artifact with the application configuration.
`tenant_id` is a logical namespace, defaulting to the organization UUID. Optional
`platform_contract_namespace` allows another stable UUID, for example the intended
Configurator workspace. No Configurator-issued UUID is required for CLI use.
Public targets are `public-eu01`/`public-eu02`; corporate target keys contain a stable
hash of the area key, so arbitrary area names cannot create invalid/colliding
normalized target names. Only present governance folders/SNAs are exported.
An exported target is a resource reference, not permission to deploy there.

### Phase 2: Application

Start with [the resolved JSON example](examples/application.tfvars.json.example).
All example IDs are fictitious. Replace `platform_contract` with the Phase 1
artifact and fill in the application values manually. No template rendering is
needed. Set `application.tenant_id` and `application.platform_revision` exactly
from that artifact; choose one of its target keys. Allocate `instance_id` once
(for example `uuidgen | tr '[:upper:]' '[:lower:]'`) and keep it stable.
`template_id`/`template_version` record your chosen baseline; they do not require a
published Configurator template. Owner, roles, network and service settings must
be reviewed under your organization's deployment policy.

Provision an application-state bucket **before** the first Application Plan.
Use [the backend example](examples/backend.hcl.example), replace its bucket/key,
and keep the key `applications/<namespace>/<instance>/terraform.tfstate` unique
and unchanged. Use appropriately restricted backend credentials, not credentials
that give an Application Owner access to platform state. Supply S3 credentials
through `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, and provider credentials through
the standard STACKIT provider environment. Do not put secrets into either artifact.
The project's own tfstate bucket cannot bootstrap its own first plan.

With reviewed files named `application.tfvars.json` and `backend.hcl` under the
Application directory, run from the repository root:

```sh
tofu -chdir=src/application init -backend-config=backend.hcl
tofu -chdir=src/application validate
tofu -chdir=src/application plan -var-file=application.tfvars.json -out=application.tfplan
tofu -chdir=src/application apply application.tfplan
tofu -chdir=src/application plan -var-file=application.tfvars.json
```

Review the saved plan before explicitly applying it. Keep state, saved plans and
credentials private. Never disable locking to work around another active job.
Use a separate initialized working copy per instance; do not switch instance
keys casually in one working directory. Upgrades require a reviewed new Plan,
not automatic changes when a template or platform contract is published.

## Provenance

Resources that support labels receive `landing_zone_accelerator = "true"`.
Direct CLI use does not claim Configurator execution. The Configurator sets
`application.configurator_execution = true`, adding
`landing_zone_configurator = "true"` and retaining its legacy `lzc_*` labels.
Labels are descriptive and can be inspected/changed by authorized cloud users;
they are not tamper-proof execution evidence. Existing pinned runner sources are
not rewritten or activated by these source changes.

Offline checks (no customer credentials or resources):

```sh
tofu -chdir=src/application init -backend=false
tofu -chdir=src/application validate
tofu -chdir=src/application test
```

The Configurator release CI also runs these checks through `npm run test:plan` in an
isolated temporary copy with an empty credential environment and disabled backend.

Tests use mock providers and plan commands only. Mock UUIDs are fixture data.
Known provider deprecation warnings originate from existing Observability outputs
in the shared module. The root/provider lock file should be retained when this
prototype is promoted into the reviewed runner revision.

The checked-in manual example is included in the mock tests. The independent
platform-only export test runs without the Configurator:

```sh
LZC_TEST_TOFU_BIN="$(command -v tofu)" bash src/tests/check-cli-contract.sh
```

The helper also requires Node.js for structured JSON assertions. It evaluates the
actual Standalone example and checks the reviewed provider's folder schema in
addition to the credential-free native mock tests.

Remaining acceptance: real separately authorized two-phase CLI Plan/Apply,
backend lock/recovery, least-privilege credentials, explicit existing-state
migration and completed Configurator dispatch. Mock tests are not cloud acceptance.

<!-- BEGIN_TF_DOCS -->
## Requirements

| Name | Version |
| ---- | ------- |
| <a name="requirement_terraform"></a> [terraform](#requirement\_terraform) | >= 1.11 |
| <a name="requirement_stackit"></a> [stackit](#requirement\_stackit) | 0.114.0 |
| <a name="requirement_time"></a> [time](#requirement\_time) | 0.14.1 |

## Providers

| Name | Version |
| ---- | ------- |
| <a name="provider_stackit"></a> [stackit](#provider\_stackit) | 0.114.0 |
| <a name="provider_terraform"></a> [terraform](#provider\_terraform) | n/a |

## Modules

| Name | Source | Version |
| ---- | ------ | ------- |
| <a name="module_application"></a> [application](#module\_application) | ../modules/landing-zone | n/a |

## Resources

| Name | Type |
| ---- | ---- |
| [stackit_telemetrylink.audit](https://registry.terraform.io/providers/stackitcloud/stackit/0.114.0/docs/resources/telemetrylink) | resource |
| [stackit_telemetryrouter_access_token.audit](https://registry.terraform.io/providers/stackitcloud/stackit/0.114.0/docs/resources/telemetryrouter_access_token) | resource |
| [terraform_data.contract](https://registry.terraform.io/providers/hashicorp/terraform/latest/docs/resources/data) | resource |

## Inputs

| Name | Description | Type | Default | Required |
| ---- | ----------- | ---- | ------- | :------: |
| <a name="input_application"></a> [application](#input\_application) | Resolved application instance supplied manually or by the Configurator. Identity and deployment authorization are enforced by the caller's IAM permissions. | <pre>object({<br/>    configurator_execution = optional(bool, false)<br/>    tenant_id              = string<br/>    instance_id            = string<br/>    platform_revision      = string<br/>    template_id            = string<br/>    template_version       = number<br/>    name                   = string<br/>    env                    = optional(string, null)<br/>    owner_email            = string<br/>    initial_owner_email    = optional(string, null)<br/>    automation_role        = optional(string, "owner")<br/>    target_key             = string<br/>    network_enabled        = optional(bool, false)<br/>    network_prefix_length  = optional(number, null)<br/>    secretsmanager_enabled = bool<br/>    git = optional(object({<br/>      enabled = optional(bool, false)<br/>      flavor  = optional(string, "git-10")<br/>      acl     = optional(list(string), [])<br/>    }), {})<br/>    custom_roles = optional(list(object({<br/>      name        = string<br/>      description = string<br/>      permissions = list(string)<br/>    })), [])<br/>    role_assignments = optional(list(object({<br/>      role    = string<br/>      subject = string<br/>    })), [])<br/>    observability = object({<br/>      enabled       = bool<br/>      plan_name     = string<br/>      acl           = list(string)<br/>      access_source = optional(string, "explicit-cidrs")<br/>    })<br/>  })</pre> | n/a | yes |
| <a name="input_bucket_naming"></a> [bucket\_naming](#input\_bucket\_naming) | Object Storage bucket naming scheme: legacy preserves existing names; project-id includes the complete owning project UUID for STACKIT-wide uniqueness. Changing this for existing buckets requires a reviewed migration. | `string` | `"project-id"` | no |
| <a name="input_platform_contract"></a> [platform\_contract](#input\_platform\_contract) | Reviewed non-secret platform references supplied as a CLI artifact or by the Configurator. No remote-state access. | <pre>object({<br/>    schema_version  = number<br/>    tenant_id       = string<br/>    revision        = string<br/>    organization_id = string<br/>    targets = map(object({<br/>      audit_router = optional(object({<br/>        project_id  = string<br/>        instance_id = string<br/>      }), null)<br/>      folder_id            = string<br/>      region               = string<br/>      corporate            = bool<br/>      network_area_id      = optional(string, null)<br/>      firewall_next_hop_ip = optional(string, null)<br/>      ipv4_nameservers     = optional(list(string), null)<br/>    }))<br/>  })</pre> | n/a | yes |
| <a name="input_provision_static_credentials"></a> [provision\_static\_credentials](#input\_provision\_static\_credentials) | Create an automation service account key and an Object Storage access key in this application project. Disabling this on an existing project plans removal of its managed keys. | `bool` | `true` | no |

## Outputs

| Name | Description |
| ---- | ----------- |
| <a name="output_application_resources"></a> [application\_resources](#output\_application\_resources) | Non-secret resource references; never publish service credentials or complete state. |
<!-- END_TF_DOCS -->
[State coordination](../../docs/state-locking.md).
