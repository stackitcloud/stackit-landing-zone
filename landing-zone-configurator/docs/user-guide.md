# Configurator user guide

[English](user-guide.md) | [Deutsch](user-guide.de.md)

## Navigation

Open **Platform Landing Zones → All landing zones** or **Application Landing
Zones → My Landing Zones**. The sidebar lists the steps under the name of the
open Landing Zone. Select a list above it or use the breadcrumb to return.
Switching between areas keeps the last selection available within the workspace.

**Configuration** opens the editor for a platform and shows effective template
settings for an order. Budget and lifetime remain on **Overview**. Other entries
depend on your roles and the features enabled for the workspace.

## Application retirement notices

Open **Application Landing Zones → Retirement** to see announced retirements,
preparation deadlines, affected Landing Zones and their current status. The
notices stay in this section while you use the catalogue, orders or My Landing Zones.
Links from a Landing Zone's lifetime information open the relevant retirement
notice directly. Platform Owners manage platform retirement under **Platform Landing Zones → Retirement**; moving the notices does not change permissions or execution approvals.

## Delete configurations and workspaces

Delete a saved configuration from **Platform Landing Zones → All landing zones → Delete** or use **Delete
configuration** beside the save controls in the editor. Confirm the configuration
name in the dialog. Its saved contents and associated Assistant conversation are
removed; the currently open draft remains available as an unsaved draft.

A configuration can only be deleted after its deployed Landing Zone has been
fully retired. Running executions, unresolved recovery and possible resources
from a failed Apply also prevent deletion. The check covers the entire workspace,
including deployments started by other Platform Engineers and State aliases.
A saved draft, a completed Plan or historical execution evidence alone does not
prevent deletion.

Workspace managers can delete a workspace from **Workspaces** after all Platform
and Application Landing Zones have been fully retired and executions have ended.
All saved configurations and their conversations are deleted together. Members
lose access and pending invitations are revoked. Organization verification,
additional members, unused credentials and unpublished drafts do not prevent
this action. State and immutable execution evidence remain retained for audit;
deleting a configuration or workspace never destroys STACKIT resources.

## Access and roles

Sign in with STACKIT. Authentication does not by itself grant access to an
organization or permission to provision infrastructure. Select the verified
working environment for your organization.

There is no personal workspace. After signing in, choose a workspace you belong
to, create one with its STACKIT organization ID, or open an invitation. Workspace
creation does not grant cloud permissions or verify the organization. If you have
no workspace yet, the workspace list offers creation; configuration, catalogue
and deployment features become available only after selecting a workspace.

- **Platform Engineers** configure the shared platform and prepare project templates.
- **Application Owners** use the templates and instances they are authorized to access.
- Membership administration, credential use and execution approvals are separate
  capabilities. A role in one environment grants nothing in another.

Connect GitHub separately if you want repository and fork features. A GitHub
connection is not a replacement for STACKIT login or cloud permissions.

## Create and review a configuration

To start from an existing native variable file, use **Platform Landing Zones → All landing zones → Import
configuration**. Review the preview before saving a new configuration; see
[Import configurations](configuration-import.md).

Choose **New landing zone** for a new draft. Open an existing Landing Zone
from the list and switch between Configuration, Plan, Apply and History under
its name. Saving alone starts no deployment.

Start from a platform template or an existing configuration. Templates are
starting points, not a recommendation to enable every optional service.
Use the editor to inspect foundations, governance, networking and platform services.
Review inherited values as well as the fields you change.

The editor validates native Accelerator inputs. An unset override, an explicit
`null` and a configured value can have different meanings; removing an override
returns to native defaults. Validation does not prove regional product
availability, network reachability, service-account permissions or capacity.

Save changes explicitly. If you use a fork, saving to the repository is a separate
action. Exports support the independent Terraform/OpenTofu workflow.

Saved configurations belong to the selected workspace. Its Platform Engineers
can open, edit and delete them, including configurations saved by another member.
Unsaved drafts stay in the current browser. If another member saves first, reload
the newer revision and review your changes before saving; an outdated revision
cannot overwrite their work. New Assistant conversations belong to the saved
configuration: authorized Platform Engineers can read and continue the same
conversation. Switching workspace or configuration loads its own history; messages
show their author, and concurrent replies require a refresh instead of overwriting
newer messages. Deleting a shared conversation removes it for the team. Existing
private histories remain visible only to their author, who can explicitly share
one when no shared conversation exists. Credential profiles and consultations
before creating a configuration remain personal. Sharing a configuration grants
no cloud execution permissions. Proposals still require explicit acceptance and
configuration changes require saving.

**Save configuration** writes a new database revision. **Save and create plan**
opens the Plan dialog for the current draft; the draft is saved when you confirm
and start the Plan. A saved, unchanged configuration uses **Create plan** and keeps
its revision. Downloading an example uses the local draft without saving it.
Starting from a stored configuration while its local draft has unsaved changes
requires an explicit choice of the saved version.

For a self-managed Accelerator deployment, **Platform Landing Zones → All landing zones → Review → Download
Accelerator example** exports the platform and one native example project per
Application template, including resolved project rights. Replace example subjects
and project details before use. This differs from saving the platform draft or
starting a hosted platform Plan, which keeps templates separate. Continue with
[the Accelerator export workflow](../../docs/getting-started.md#use-a-configurator-export).

## Assistant proposals

The Assistant explains reviewed service knowledge and proposes supported editor
changes. State requirements and concrete choices; it must ask when information
is missing rather than invent network addresses, product availability or credentials.

1. Review the proposed field-by-field differences.
2. Accept only the changes you want in the current draft.
3. Save the draft separately.
4. Review Plan and authorize Apply separately if deployment is intended.

**Discard proposal** closes only the current proposal. It preserves the conversation,
unsaved draft, saved configuration and its binding, including after reloading. No model
request, saving or cloud execution is involved. A discarded selection is no longer an
open follow-up; ask explicitly if you want a new proposal. **Delete conversation**
remains a separate action. This applies in the configuration and template-draft chat.

Folder-role proposals require an explicitly selected existing folder or an explicit
all-folders scope. If the target is missing, the Assistant asks you to select it.
Existing folder names and closed earlier requests do not authorize a folder choice.

Proposals do not save, publish templates, grant roles or provision infrastructure.
The server checks your authorization and the draft revision again on acceptance.
Refresh and review a new proposal if the underlying configuration has changed.
Never enter passwords, API tokens, VPN keys, kubeconfigs, state or raw plans in chat.
Use the separate authorized credential workflow.

For DNS, `primary` and `secondary` describe authoritative zone roles, not
public/private visibility. The native Secondary setup is incomplete; do not
assume that choosing the role configures primary-server replication.

## Templates and Application instances

Platform Engineers prepare, review and publish project template versions.
Published versions are immutable. Application Owners choose a permitted version
and provide its exposed parameters. A template draft is not an Application
instance, and publishing does not deploy one. Existing instances are not silently
upgraded when a new version is published.


### Platform Owner workflow

Under **Application Landing Zones**, use **Templates**, **Catalogue** and **Orders**:

1. **Templates:** choose the platform configuration, edit its templates and explicitly save. **Make templates available** remains disabled while changes are unsaved.
2. **Make template available:** choose a saved template. The guided review offers deployed platforms belonging to the persisted configuration ID. It preselects a platform, access profile, state storage or compatible target only when the choice is unique. Names are never used to match configurations; unrelated platforms are not selected automatically. Missing access profiles can be created here without leaving the workflow.
3. **Review and approve:** check the platform revision, target area, technical access, requester groups and approval policy. One explicit approval carries out the existing contract approval, execution setup and template publication in order. It starts no Plan or Apply. Existing orders retain their pinned versions and bindings. After publication, the existing optional upgrade-offer flow remains available.
4. **Catalogue / Orders:** check what requesters can order and manage existing landing zones.

**Advanced** exposes the full platform-binding, publication and archive controls, including imported contracts, explicit execution bindings, state storage and technical revisions. Use it for exceptional assignments and support diagnostics. Returning to the guided workflow does not change those bindings. If a platform is missing or has no compatible target, apply the required platform changes first; the guided workflow cannot publish an unbound executable template.

Configurations and template editing use the same controlled draft. Saving remains explicit; guided approval does not bypass server-side authorization, state/version checks or execution gates. A failed intermediate step does not roll back an already approved contract or execution binding; check the displayed result before trying again. Application Owners enter the catalogue directly and do not receive platform administration capabilities. The order quota remains workspace-wide.

### Choose the deployed Application project permissions

These are **STACKIT IAM permissions created by Apply**, not IDP roles. The IDP
verifies login identity; Platform Engineer/Application Owner are Configurator
membership roles. The privileged execution credential is separate from both.

New Public/Corporate drafts recommend **Granular: workload operations**. Set a central
initial project owner (user or service account) who differs from the requester.
The platform service account runs deployment and can be selected as the central project owner; the signed-in user is an alternative. The future requester is an individual, not a team. The application service account is created in the new project during deployment. New profiles give requester and application service account the same initial reviewed permission selection; you can adjust both independently.

The editor groups permissions into virtual machines; volumes, snapshots and backups; networking and security groups; images, SSH keys and project information; Object Storage; Observability; and Secrets Manager. Each collapsible group shows selected/total counts. Search matches permission identifiers or group names. Select/deselect actions affect only the permissions currently shown in that group, leaving other groups and the other identity unchanged. The groups organize the editor; they do not create cloud user groups or change existing selections.
The requester still needs the STACKIT organization-access prerequisites (normally
`organization.viewer`); a Configurator workspace invitation does not assign that
cloud role. See [STACKIT access control](https://docs.stackit.cloud/platform/resource-manager/basics/access-control/). The current
reviewed selection covers VM, volume, key, security-group, Object Storage,
Observability and Secrets Manager permissions; it excludes IAM, project deletion, central routing,
service-account administration and direct Floating-IP attachment. The explicitly requested VM-only preset is narrower. This is not a claim that
every workload workflow has already passed live IAM acceptance. The editor uses the live permission catalogue
when available and otherwise the reviewed static snapshot; neither proves a
particular user's effective permissions.

The Assistant can add service permissions to both Public and Corporate drafts in one proposal, for example: “Let the requester and application service account manage Kubernetes in the Public and Corporate templates.” It retains each identity's existing permissions and each template's central owner. If several templates of one kind exist, select the intended template first. An unfinished owner field does not prevent preparing permission additions; publication still requires a valid central owner. Review and accept the proposal before saving or publishing. This adds SKE project permissions; it does not create a cluster or configure Kubernetes RBAC.

**Full project owner rights** remains an explicit customer choice for requester
and the application service account. Those identities can administer IAM/project settings;
do not claim centrally immutable audit/routing rules against owner rights.
Inherited/group/direct grants are additive and must be reviewed separately.

The Platform Engineer fixes the complete profile at publication. The order page
shows its mode; requesters cannot override the initial owner or role definitions.
The server checks the exact profile again before creating a job. Login after an
order completes only the verified requester assignment, never the central owner
or chosen permissions. Existing drafts without a profile retain legacy behavior;
existing published versions, instances and State bindings are not changed.
Switching a legacy draft requires explicitly removing conflicting custom roles,
role assignments and the role context binding, then configuring a new profile and
publishing a new version. Updates of existing deployed IAM need a separately
reviewed migration. A new publication alone never changes existing resources.

### Retire, archive and delete versions

The catalogue shows active versions. Platform Engineers can retire a version after
confirmation; it moves to **Archive** and no longer accepts new orders. Existing
orders and their State bindings remain available. Application Owners see active
versions permitted for their groups.

In **Archive**, an unused version can be deleted after a separate confirmation.
Deletion is allowed only if nobody has ever ordered that version; even deleted
or archived orders prevent deletion. Deletion removes the version from the UI,
while immutable publication and deletion evidence and version numbers are retained.
Publishing again creates a new version and does not reuse deleted version numbers.

### Bind published templates to an applied platform

For routine publication, use the guided workflow above. The following details describe the expert controls under **Advanced**.

Open the saved platform configuration as Platform Engineer in the same workspace.
Publication reads its template drafts from this open configuration; platform contracts
and State backends are loaded independently. For an already bound workspace, personal
**STACKIT organization proof** is checked automatically at login and during the session.
Missing permissions and provider failures appear as explicit errors. A technical
service account does not replace that proof. Only successful Applies matching current,
unlocked State appear. Review the selected Apply's outputs and folders and approve its
platform contract using the technical credential profile. Contract selectors show the
applied configuration name, its revision and Apply date. Imported contracts show their
approval date instead. The selected contract lists targets and audit integration; its
UUID is available under technical contract details. The same labels appear in platform
execution setup, Template publication and platform upgrade paths.

Under **Advanced → Publication**, select the template, approved contract, matching target and
permitted Application Owner groups. Publish a new immutable version; existing versions
and orders are not rebound. The invited owner selects that version in the same workspace.
Public projects support optional local networking; Corporate projects use the approved
SNA target. Both support optional Secrets Manager and Observability. Accelerator Namespace
services target **Platform Kubernetes only** and are excluded from current Application
project orders. Namespaces in a cluster within an Application Landing Zone belong to the workload.
Possible future Building Blocks built on Application Landing Zones are a separate,
later product decision. Private/SNA access to Platform Kubernetes remains tracked in
[#37](https://github.com/stackitcloud/stackit-landing-zone/issues/37).
Symbolic Observability network ACL
bindings remain blocked until their effective egress source is qualified. Existing
versions on older Runner sources retain their previous execution scope. Each order uses
its own State key; publication and ordering do not approve an infrastructure Apply.

### Corporate IPv4 network size

Leave **Network size (IPv4 prefix length)** empty for **Automatic**. Corporate
networks inherit the default prefix of their attached regional SNA: the native
module reads that value during Plan/Apply and passes it explicitly to the STACKIT
provider while retaining DNS settings. Public automatic sizing remains managed
by the provider. An explicit prefix overrides the default; review capacity and
the resulting Plan before Apply. Automatic does not guarantee free addresses.

The correction requires a new template version using the corrected Runner
revision. Existing versions and orders keep their immutable source/settings;
create an order from the corrected version. No existing State is reset or moved.
A failed Plan creates no cloud resources. Human-readable provider diagnostics
include their explanation, without forwarding structured snippets or expressions.
The Assistant explains inheritance and proposes null for requested Automatic or
the explicitly requested numeric override, without publishing or executing it.

## Plan and Apply

Application order details show **Execution logs** on the **Plan**, **Drift** and
**Destroy** steps as well as during Apply. The user who requested the job can read
its redacted progress and retained failure output and refresh it without starting
another execution. A code such as `plan_failed` identifies the failed phase;
the OpenTofu error in the logs is needed to diagnose its cause. Logs do not grant
Plan/Apply permission and are not shared with another requester.

If an Application Plan stops progressing after its Runner was stopped, keep the
same order. In **Plan**, choose **Check and complete interrupted Plan**. The
server verifies the exact Runner app and immutable source, its stopped process
or terminal task, and the order-bound State and lock. Only then is that Plan
recorded as failed and **Start Cloud Plan** becomes available again. This needs
no further Platform Owner approval. A missing State is accepted only before any
Apply attempt for this order; existing State must match the order. Active or
unverifiable Runners, changed or locked State, saved Plan artifacts and recovery
State remain blocked. The action neither stops a Runner nor writes State, clears
a lock, starts a new Plan or authorizes Apply. Review the separately started new
Plan before applying it. This path applies exclusively to Plan jobs.

If an Application Apply stops progressing without a completion report, use
**Apply → Check interrupted Apply** on the same order. The server independently
checks the exact Runner and its immutable source. A verified stopped Runner
allows the Apply to be recorded as **unresolved**, with an immutable receipt.
This action does not inspect or change infrastructure, State or a lock. It does
not authorize a new Plan or Apply. A stopped Runner alone cannot establish
whether all cloud changes were persisted. Operator reconciliation of cloud
resources, the exact State, any separate recovery State and a possible orphaned
lock remains necessary. Active or unverifiable Runners remain blocked. Keep the
existing order and do not replay its old saved Plan.

After a normally reported Application Apply failure (`apply_failed`), keep the
existing order. In its **Apply** step, choose **Check Application checkpoint**.
The server verifies the exact order-bound S3 state, checks for a lock and separate
recovery evidence, and verifies the Runner's terminal report. Confirm that you
want to replan the same order, then switch to **Plan** and start a new Cloud Plan.
The Application Owner can do this without another Platform Owner approval and
without waiting for the old grant to expire. Existing credentials and the
original source, order and State binding are preserved. No Apply starts from
this action, and the old saved Plan cannot be reused.

A new Plan refreshes cloud resources; review its complete changes before another
Apply. A service timeout can leave an asynchronous cloud operation unresolved,
so a readable checkpoint alone does not prove that every cloud resource matches
State. Missing Apply completion reports, State write failures, separate recovery State,
locks or mismatched checkpoints remain blocked. For eligible uncertain
completion, the originally approving Platform Owner can separately attest an
external Runner/cloud reconciliation after the old execution credentials expire;
this is not an automatic cloud verification or State repair.

From the current configuration choose **Create plan**, or **Save and create plan**
for an edited draft. The dialog uses that configuration directly. Select a deployment
credential; if none is available, choose **Add credentials** and create it inside the
dialog. A single stored profile is preselected. Confirm the target organization and
State binding, then start the Plan. The saved revision and currently approved
execution source are bound internally; no separate Preparation screen or version
selector is required. State binding and execution metadata remain under details.

The internal immutable preparation still records the exact configuration, credential
version, target and State identity. Apply inherits these bindings from the reviewed
Plan and requires separate approval. Changes by another editor are rejected instead
of silently planning a different revision. Failed Plans leave **Create new plan**
visible so the corrected configuration can be planned again.

After a failed platform Apply choose **Retry Apply**. The action retains the same
configuration and State identity and preselects the previous credential if it is
still available. It creates a fresh Plan against the current State; it never
replays a consumed saved Plan. If a checkpoint/recovery hold exists, inspect and
explicitly reconcile it first. Active or uncertain Runners, changed checkpoints,
State locks and unresolved migrations remain subject to the normal recovery rules.
Review the new Plan and approve Apply again. Configuration changes saved since the
failure must also be reviewed in that Plan.

For Firewall HA, create a credential profile with the optional OPNsense
administration username and password for both appliances, either under **Credentials**
or through **Add credentials** in the Plan dialog. These credentials are protected separately from configuration and
must match the appliances; saving them does not change their passwords. Existing
HA Plans without this credential binding need a new Plan with the matching profile.
Single-node Firewall infrastructure does not require this additional credential.
Firewall policy/bootstrap and VPN PSKs remain outside this execution contract.
See [deployment credentials](deployment-credentials.md#optional-firewall-ha-administration).

Active platform jobs stream **OpenTofu output** as it becomes available, including
native Plan progress before the final diff. **Follow output** can be switched off
to inspect earlier lines. Collapse the console to disconnect; reopening shows
the latest captured output without restarting the job. The final normal Plan
text remains available after completion and reload. Output is limited to 2 MiB;
truncation and connection errors are shown. OpenTofu may remain quiet during a
long operation: phase and elapsed time are not an estimated percentage.

Apply uses the reviewed saved Plan and requires its own authorization.
Changed inputs, source, State or an expired approval require a fresh checked Plan.
Do not start parallel infrastructure writes to the same state.
The UI job status and diagnostic ID help an operator investigate failures;
retrying is not a substitute for resolving an expired or inconsistent preparation.

Destroy, upgrades and drift checks are distinct operations with their own
authorization. A successful configuration validation or Plan is not proof that
private endpoints will be reachable during Apply.

See [MVP scope and limits](mvp-scope.md) for deliberate exclusions and
[architecture](architecture.md) for components and state boundaries.


## Complete a missing order identity after login

An order may be created before its owner's valid STACKIT login proof is available.
After logging in, the owner can check that same order's Plan inputs. If the verified
owner binding was missing and the order has no approval or job yet, the server
completes the binding once and derives only the template's declared owner-context
roles. The original settings and completion are retained in an immutable audit.
The order ID, template/version, parameters and State key stay unchanged; no cloud
Plan or Apply runs as part of this completion. A duplicate order is unnecessary.

A different email on an already bound order remains blocked. Sign in with the
identity originally used. An order with approval or execution evidence is not
rebound automatically; ask the Platform Owner to review its existing binding and
evidence rather than changing the State or silently replacing the order.

### Guided recovery after an interrupted Application Apply

Keep the **same order**. In its **Apply** tab, choose **Request recovery**.
The request contains no credentials or State files. The original Application Owner can perform the complete workflow for their own
order while the platform execution delegation remains active. The originally
approving Platform Owner can also perform it. Sign in again if necessary and choose
**Start cloud reconciliation**. Old execution grants must have expired, the
original Runner must independently be stopped, and the exact checkpoint must
be readable. A separate recovery State or an unverifiable Runner blocks this path.

The service reads the bound project, resource inventories and key metadata.
A dedicated Runner imports uniquely identified existing resources into a private
**local copy** of the original State and runs a diagnostic Plan. The proposal
lists the exact imports, State checksums/serials and remaining creates. Existing
resource instances, provider-private fields and lineage must be preserved;
updates, replacement or deletion in this preview block repair. This preview is
not an approved infrastructure Plan.

After reviewing the proposal, the Application Owner explicitly approves
**Run reviewed state repair**, including release of the checked orphan lock and
fresh replanning. A separate, single-use Runner rechecks the proposal, releases
only that lock and publishes the candidate through native OpenTofu with
serial/lineage checks under the Configurator database reservation. The S3 lockfile
is an additional signal; it does not provide atomic exclusion at the tested endpoint. It never runs an infrastructure Apply. The service then
independently verifies the resulting remote State and absence of a lock before
allowing a **new Cloud Plan on the same order**. Review that Plan before Apply.
The old saved Plan remains unusable.

If dispatch, publication or its response is interrupted, use **Inspect interrupted
recovery** as the original Application Owner or Platform Owner. It verifies task termination and the
actual remote result; it does not replay a native write. An unproved outcome
remains blocked. Expired read-only proposals can be replaced by a new assessment.

The catalogue covers every managed resource type reachable from the pinned
Application root: Public/Corporate networks and routing, projects, custom roles
and assignments, automation Service Accounts, buckets and credential groups,
Secrets Manager and Observability. Local contract/rotation resources are handled
by normal native planning. DNS zones and platform Kubernetes namespaces are not
orderable through this Application root.

If an automation key or S3 credential exists but its secret was never saved,
the proposal lists its exact identity. A separate checkbox explicitly approves
revoking only those lost credentials before State publication. A fresh normal
Plan/Apply creates replacements; credentials already in State remain intact.
No credential is revoked during assessment. A lost deletion response is inspected,
never blindly repeated. If State publication has not begun, a stopped recovery
can be closed after checking unchanged State/lock and the permitted key removals;
a fresh assessment then uses the actual inventory.

Self-service does not grant access to platform credential profiles, other orders,
or manual operator attestations. Expired/revoked delegation, changed bindings,
ambiguous resources, incomplete inventory and foreign locks remain blockers.
See [the recovery execution contract](plan-execution.md#guided-application-state-recovery).

## Application order quotas

The Platform Owner can manage **Order quota** on the Application Landing Zones
page. This is one workspace-wide limit on durable order reservations, across all
requesters and published template versions. It is not a STACKIT project/service
quota, a spending limit or a restriction on resources created directly in the
portal/API. In particular, customer-selected Cloud Owner rights remain effective
outside the Configurator.

The default is **unlimited**, preserving existing behavior. Choose an integer
from 0 to 1000000 and explicitly confirm it; 0 blocks new orders. Lowering the
limit never revokes existing orders, their Plan/Apply/recovery access or their
State. Retrying the same immutable order request does not consume another slot.
Conflicting or concurrent settings changes require a reload and review.

Pending approvals and failed orders reserve capacity too. Deleting an order that
has never had an Apply releases its slot. Archiving a failed or partial Apply does
**not** release it because resources can remain. After a successful saved-plan
Destroy, archiving closes the order and releases its slot. A destroyed but still
open order keeps its reservation because it can be executed again. Recovery
receipts, historical orders and State bindings are retained.

Application Owners see only the aggregate reserved count and limit, without
other users' order details. Only an authorized Platform Owner can change the
limit. Admission is serialized and enforced by PostgreSQL, including direct
runtime inserts; browser counts are not authoritative. This does not yet prove
provider-side cloud quota handling, tenant-wide Runner concurrency limits or
real-cloud retry/no-duplicate acceptance (#93).

### Moving a legacy template to an access profile

Open the existing template draft and choose **Configure a new access profile**.
The first step only previews the exact custom roles, role assignments, automation
role, initial-owner override and role-context/parameter rule that would be
replaced. Cancel keeps the draft unchanged. Review and explicitly confirm the
replacement, then choose **Switch draft to the new access profile**. This applies
one atomic draft change; unrelated template settings, parameter policies and
namespace metadata are preserved. Editing the template invalidates the previous
confirmation. The central initial project owner starts blank.

For that owner, select the currently verified STACKIT user or an accessible
stored service-account profile, or enter an email manually. Stored profiles
successfully checked for the configuration's organization are marked accordingly;
unchecked profiles are labeled as unverified. Profiles exactly bound to a saved platform preparation for this configuration and organization are offered separately, matching the accessible profile and key identifiers. If a later check failed or concerned another organization, the saved identity remains available with a warning. Other profiles with failed/foreign checks are not offered. This reads only identity, profile and preparation metadata, never keys, and starts no access check. A saved preparation is not proof of a successful deployment or currently valid execution permissions. Selecting an option copies its displayed email into the draft and
makes that contextual value read-only; choose manual entry to edit it. As options
arrive or the session, workspace, organization or profiles change, the saved email
is retained and never silently rebound to another identity.

The central initial owner must differ from the later requester for granular
rights. Save the configuration and publish a **new template version** for future
orders. Changing the profile alone needs no new Platform Apply if the existing
platform contract and target are usable. Existing published versions, orders,
project grants and State are unchanged; this is not an upgrade of existing
Application instances. A real execution still needs its own reviewed Plan and
explicit Apply approval.

## Updates for existing Applications

Open an existing order and select **Updates**. Execution source, template version
and platform contract have separate desired bindings. A Platform Owner publishes
the permitted upgrade paths; the requester compares and confirms one without
creating another order. Existing State/backend identity and parameter answers
are retained. Then create a fresh Plan and release Apply separately. Standard
upgrades block deletions, replacements and unknown evidence.

Shared platform changes affect dependent Applications when Platform Apply runs;
they cannot be delayed per Application. See [template and platform upgrades](application-upgrades.md)
for impact acknowledgement, sensitive-change policies and Recovery.

## Notifications

Use the header bell to open your workspace inbox and personally select email topics
and German/English under **Email notifications**. The inviter can optionally email
a recipient-bound invitation. See [Notifications and email](notifications.md) for
events, delivery states and retained access checks.

[State coordination and external access](../../docs/state-locking.md).
