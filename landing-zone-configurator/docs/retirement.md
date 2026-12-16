# Staged landing-zone retirement

[English](retirement.md) | [Deutsch](retirement.de.md)

## Forget a configuration without cloud access

Workspace managers with the Platform Engineer role use **Permanently forget
configuration** in the saved configuration list or editor. This is a local data
deletion, for example after a training organization has been removed separately.
It requires no current STACKIT organization permission proof or operator ticket.
It makes no claim that cloud resources have been deleted.

Review the counts of associated local records, enter the configuration name and
confirm both irreversible deletion and responsibility for separate cloud cleanup.
The transaction removes the draft, chat, states, plans/applies, uniquely linked
publications and application orders, retirement attempts and their notifications.
An exclusively referenced backend registration is removed; shared backend and
credential profiles, the workspace and users remain. External state objects,
cloud resources and provider-side history are not changed. The currently loaded
draft is cleared in this browser when it belongs to the forgotten configuration.
A minimal deletion receipt retains IDs, actor, time, counts and a review hash,
without configuration contents or State.

Running or unresolved executions and scheduler/delivery leases do not block
this explicit local deletion. Their stored execution permissions, tickets and
scheduled jobs are removed in the same transaction. Warm-runner assignments are
revoked. The Configurator queues shutdown of its own associated one-shot runners;
the queue survives API restarts and temporary Cloud Foundry failures. It contains
only technical runner/configuration IDs and timestamps, no State or credentials.
Shutdown is asynchronous: an already running cloud operation or an email already
being sent can finish before the runner stops; deletion does not undo its effects.
Already issued short-lived STACKIT tokens are not revoked by local deletion.

Shared States remain protected so another configuration is not damaged. A changed
configuration revision or a changed set of associated records requires a fresh
preview; output/status updates alone do not invalidate it. Ordinary Delete and
its retirement checks remain unchanged.

Unexpected deletion errors show a translated explanation, HTTP status, public
error code and diagnostic ID directly in the dialog, including on mobile. Share
that ID with the operator; it identifies the matching structured server event
without exposing database details or configuration contents. Your confirmation
input remains available. A connection failure can leave the outcome unknown:
refresh the configuration list before submitting another deletion. The API does
not automatically retry destructive requests.

Applied Plan/Apply pairs are deleted together. Their required Plan bindings and
the database's CHECK/FK rules remain intact until the atomic deletion completes.

## Retry completion verification

A successful native Apply can remain pending when its final cloud verification
fails. The retirement view shows the verification error beside that execution.
For lifetime retirement, the original operator uses **Restart completion
verification** when the current snapshot approval is still valid. This requeues
only confirmation of the stopped, successful application deletion; it does not
start another Plan or Apply or extend the approval. The existing State checksum,
scope, credential authority and runner stop evidence are checked again. Pending
STACKIT project deletion is checked later by the scheduler. Failed native Applies
and interrupted States need their existing reconciliation/replanning workflow.

The [lifecycle concept](../../docs/destroy-lifecycle-concept.md) defines the ownership
and staged teardown policy. The Configurator implementation is opt-in through
`LZC_RETIREMENTS_ENABLED`; its default is `false`. Enable it only with a qualified
Runner package and surviving control infrastructure. The authorized qualification
uses a new disposable Dev landing zone. Local tests are not a production acceptance
receipt, and production activation is a separate decision.

For a platform applied through workload federation, the retirement uses the access profile that wrote its encrypted HTTP state. Open **Retire** in the platform workspace. An associated Application Landing Zone with an outstanding retirement prevents a standalone platform retirement from starting. The platform remains available while you review its dependent orders.

## Waiting for final project deletion

After a successful application Destroy, STACKIT can still report the project as
`DELETING`. The Configurator shows **Project deleted – awaiting final confirmation**,
**No action required**, and the next automatic check. The deletion itself has
already run; the remaining work is a read-only confirmation. No further deletion
phase follows for an Application Landing Zone. Platform retirement instead retains
its separate folder-removal phase after the final project deletion is confirmed.
The original approval, ownership proof and State checks remain required.

A failed status refresh retains the last confirmed view and its check time.
**Refresh display** retries the status read; it does not start another Destroy.


## Native runtime and resource checks

Each saved retirement Plan and its Apply use the same immutable Runner package.
A fresh platform project/folder Plan can use the maintained worker when its
OpenTofu version, reviewed retirement source and provider lock match the original
runtime exactly. Private control-plane cleanup keeps its original source and
qualified firewall capabilities; a newer default source does not invalidate an
older supported HA installation. A change of engine requires separate review.

Preparation accepts an OPNsense policy on the platform's reviewed public
firewall pair when its original Runner supports one-time access and policy
execution for that source. Cleanup requests fresh credentials and confirms
the appliance certificates through the same job-scoped relay as Plan/Apply.
It does not store a reusable firewall password. Kubernetes, Helm, unrelated
OPNsense modules and unqualified Runner packages remain blocked before State
handover; their control planes require a separately qualified execution path.
For a federated platform, this access relay is bound to the applied platform's
federation profile and the current retirement grant; it requires no stored
service-account private key.

Boot volumes are created before their servers. Refresh can therefore first reveal
the computed attachment to an already reviewed server in the same project. This
metadata update is accepted without changing the approved volume identity or
resource scope. An unreviewed server, changed attachment, project or volume ID
remains a blocker. Detachment is accepted only after the reviewed server has
already been removed from the authoritative State during a partial teardown.

## Owner workflow

Retirement is available directly after a successful platform Apply. It requires
neither an Application platform binding nor published Application templates.
The selection uses the current, unlocked State and its successful Apply in the
active workspace. Native folders are read from that State before the announcement
and fenced with the existing Application scopes. A verified completed S3 backend
switch remains valid even though its migration markers are retained as evidence;
open, mismatched or unproven switches remain blocked. Reading this evidence does
not run another Plan/Apply or change cloud resources.

1. Open **Deployments → Retire** (`/deployments/retire`), select the exact applied
   platform and announce retirement. This dedicated tab contains retirement
   announcements, execution approvals and purge-wait status; history remains separate.
   A reason and deletion date are required. The preparation window defaults to seven
   days; the Platform Owner may change the date before State handover. Requesters
   receive the announcement and date changes in their workspace inbox. They can
   export data or clean up their Applications; their consent or prior deletion is
   not required. Email follows each recipient's `retirement` topic preference.
2. New orders, publications, expansions, source upgrades and stale execution
   capabilities are fenced immediately. Inspect and reconcile existing writers.
   Pause does not reopen admissions; resume invalidates earlier generations.
3. After the preparation window, use the automatically opened current retirement and choose the
   acting owner's saved cleanup credential profile. The project in which the account was created is resolved
   automatically and shown under optional service-account project details after verifying the service-account
   identity against STACKIT. Existing profiles without project metadata are discovered
   using the authenticated account context and verified API responses; no re-upload or manual project ID is
   needed. Failed verification blocks handover and can be retried in place.
   Confirm surviving access,
   retention/export review and State handover. The Configurator checks organization,
   resource ownership, known children, source availability, writer stops and that
   its trusted operator project IDs and cleanup identity are outside all captured
   targets. Operator project IDs come from the deployment binding; a customer
   credential never needs access to the SaaS operator organization. The cleanup
   account, its project and its ancestry are checked with that customer credential.
4. Explicitly hand over each original Platform/Application State to encrypted
   custody in the existing Configurator database. This is one authority transfer,
   not an additional live State. Original source/backend identities and immutable
   snapshots remain recorded. Old factories and backend grants remain fenced.
   Ordinary cancellation is unavailable after this handover.
5. Remove dependent Applications first. The acting Platform Owner approves each
   source-bound native Plan with a visible list of resource addresses and IDs.
   Only the exact saved artifact can be applied, using the same Runner package,
   source revision, provider lock, State version, operator and generation. A Plan
   expires for approval after 30 minutes. Retention/export and deletion confirmations
   are required separately for every Apply.
6. For the platform, remove private-provider workloads using the original applied
   source and reachable control planes, then remove platform resources/projects
   through the reduced native retirement root. Folders and shared organization IAM
   remain managed. Requesters' never-executed orders are archived with the owner's
   reviewed platform Apply; completed Application teardown is attributed to that
   owner without impersonating the requester.
7. Wait for real STACKIT project purge. A new folder Plan and explicit Apply are
   required. Folder-delete HTTP 409 remains a failed native execution; after stop
   and State/result review, the retirement returns to `WAITING_FOR_PURGE`. Neither
   elapsed time nor an empty list proves purge. Fresh finalization must succeed
   with the expected native delete receipts. Shared organization IAM remains.
8. Completion records and requester notices persist outside the destroyed landing
   zone. There is no automatic rollback or re-creation of deleted resources.

## Optional automatic execution

After the preparation window and verified State handover, choose either **Manual**
(the default) or **Automatic**. Existing retirements remain manual. The overall
automatic approval lists all remaining resources, including dependent Applications,
and explicitly confirms destruction, data-retention/export review and permanent
bucket-content/version deletion. It is bound to the retirement generation,
organization, cleanup profile/key version, exact resource identities, State lineage
and native source/provider/input hashes. It expires after 30 days.

The app then processes dependent Applications, private-provider cleanup, project
removal and final folders in order. Every phase receives a fresh native Plan and
only its verified saved artifact is applied. The current phase, next check, native
output and history remain visible. No further browser session is needed. Delegation
does not extend a login session: each credential release and Apply rechecks current
workspace membership, the credential binding and independent cloud access.

The first automatic folder attempt is scheduled seven days after the successful
project-removal execution, including when automation is enabled on an existing
partial retirement. STACKIT projects can remain hidden for up to seven days after
deletion ([upstream issue](https://github.com/stackitcloud/terraform-provider-stackit/issues/1075)).
Elapsed time or an empty list is not proof of purge; only successful native folder
deletion completes retirement. A known child-project HTTP 409 is reconciled as a
failed native attempt, then retried with a new Plan once daily, with at most eight
folder Applies under one approval. Other failures stop automation and notify the
approver. Interrupted or uncertain State always requires human recovery review.

**Stop automation and continue manually** revokes further automatic execution.
Already-started deletions may still complete and persist their State; completed
deletions cannot be undone. Manual continuation requires a new Plan and approval.
Pausing/cancelling retirement, changing its generation, losing membership, rotating
credentials or changing the approved scope invalidates automatic execution. The
success/failure notice uses the existing inbox and personal `retirement` email
preference. Automatic execution never bypasses object retention or legal holds.

## State, credentials and interrupted execution

Migrations 103–106 and 113–114 retain intent, exact State/folder/revision scopes, affected
requesters, generations, append-only events, encrypted snapshots, control grants,
HTTP-State custody and separate retirement jobs. Runtime has no direct mutation
grant on this ledger. A short transaction advisory fence orders admissions and
late credential release; it is never held throughout the multi-day purge wait.

Actual execution retains its dedicated Cloud Foundry job broker and Retirement
worker. It shares prepared one-shot Runner capacity with Platform and Application
jobs, falling back to a cold Runner only when no reserve is available. The encrypted
assignment selects the worker, keeps the immutable package/root and is consumed
exactly once. It does not widen or borrow requester-bound Application capability. Migration 112 retires consumed reserves only after exact app/source matching, a
confirmed process stop and durable reconciliation; unresolved State recovery remains
protected. Every credential
release rechecks the real approving owner/session (or the explicit automatic delegation), profile/key version, organization
access, current generation and source/package identity. Native State reads/writes use
an application-controlled, per-job HTTP backend and database lock. Plan jobs cannot
write State. A stopped-runner receipt can release only that job's own HTTP lease.

A callback alone is not a stopped-runner receipt or completion proof. Inspect the
actual matching CF app/package before progressing a scope. A stopped Plan or an
Apply stopped before its applying stage can be cleared for a new Plan if the State
version is unchanged; its missing native outcome is retained as unknown. An Apply
that entered its applying stage remains blocked without trustworthy State/result
reconciliation. A failed native Apply remains failed even if later reconciliation permits
a new Plan. A worker with an interrupted `errored.tfstate` keeps its CF task alive
until encrypted recovery upload is acknowledged; do not stop it while upload is
pending. Duplicate recovery uploads are acknowledged without repeating cloud work.
After an actual stop, the owner may review its identity/removals and explicitly
adopt that State. This requires a new Plan and never reuses the old artifact. If no
trustworthy State/receipt is available, retain the freeze and resolve recovery
instead of changing a database phase or discarding State entries.

### Bucket contents and existing partial retirements

Original S3 objects are frozen evidence after handover, not active backends. The
State bucket is usually non-empty even when nobody uploaded application data:
it contains the original State and possibly older versions. Export required data
and retain independent database backups before confirming deletion.

A fresh Plan lists the buckets scheduled for deletion but does not create S3
credentials or change contents. The existing Apply review requires an additional
confirmation to permanently delete **all contents and versions** of those exact
buckets. That approval is enforced by the API and bound to the job's encrypted
input policy; older Plans need a fresh Plan and approval.

Before native Apply, the Runner uses the independent cleanup service account to
create a separate credential group and a one-hour access key in each target
project. Its account needs Object Storage credential create/delete permissions
and S3 access allowed by the bucket policies. It does not use the original
Automation service account, original S3 credentials or the deleted Vault secrets.
Only exact bucket project/region/name identities in the verified deletion list
are eligible; protected control projects are rejected.

The Runner inventories versions, delete markers and multipart uploads and checks
retention/legal hold before content removal. It deletes selected versions/markers
in batches, aborts uploads, confirms that all target buckets are empty and revokes
its temporary keys/groups **before** starting the unchanged saved OpenTofu Apply.
It never bypasses governance/compliance retention or clears legal hold. Progress
shows bucket names and counts, not private object names, credentials or contents.

Cleanup is bounded by the job deadline and 50,000 inventory entries across its
buckets. Stop external writers as part of the retirement freeze. New writes,
protection, access errors, partial S3 errors or failed credential revocation stop
the operation before native Apply; no unbounded drain or blind native retry runs.
If cleanup itself partially succeeded, those content deletions remain. A confirmed
unchanged State is reported for a cleanup-only failure, so a fresh Plan can be
created after completion inspection. Large inventories require separately reviewed
cleanup. Temporary keys expire after one hour even if a process is lost; inspect
any remaining `lzc-retire-…` groups after an interrupted cleanup.

For an existing failed retirement that already removed the original S3 credentials:
reload the app, open **Retire**, reconcile the previous execution (or its displayed
State recovery if necessary), renew the independent credential grant when prompted,
and create a **new Plan for the same retirement**. Confirm bucket-content deletion
in that Plan's Apply review. Previously removed resources remain absent; no import,
new landing zone, manual database phase change or reuse of the old Plan is required.
The remaining buckets and project are removed after successful content cleanup;
folder finalization still waits for the actual project purge.

### Progress and failure diagnostics

The current retirement is shown separately from cancelled and completed attempts.
Each Landing Zone has its own current workflow; an older attempt never replaces
an unresolved active one. **Retirement history** is collapsed by default and loads
execution details only when an attempt is opened. Historical attempts are read-only:
they offer output and evidence, not Plan, Apply, credential or recovery actions.

Each current scope groups its phase, next action, latest run, native output and
exact deletion approval together. Completed steps and superseded runs move into
collapsed run history. Unresolved execution and State recovery stay visible even
when a newer run exists. Application scopes are shown before the platform they
block. A prepared credential grant is not requested again while it remains valid.
Pause, cancellation and explicit status checks are under **Manage retirement**;
a paused retirement presents **Resume retirement** as its primary action. Its
status, output and unresolved work remain visible, with execution and automatic
completion checks suspended until resume. Credential renewal remains available
under collapsed optional details. If a reported run predates a pause/resume,
its owner can explicitly check its completion. It is never reconciled automatically
across generations, and its old Plan is not offered for deletion approval; create
a fresh Plan after the unresolved run has been closed.

Keep the retirement steps open to follow the active job. Status and OpenTofu
output refresh automatically. Output uses the same live NDJSON transport as
Platform and Application Plan/Apply, including reconnects and access checks during
the stream. A cold runner may need up to five minutes to copy its package before
OpenTofu starts; observing that copy does not retry or start a second job. A
startup failure has no native execution receipt and is shown separately from
an OpenTofu failure. Each job retains its own bounded, redacted output;
raw State and machine-readable saved-plan JSON are never displayed. Older jobs
created before output capture was available can have no retained output.

A native Plan can succeed while its server-side acceptance fails. The technical
failure code distinguishes saved-plan inspection, scope verification, a changed
artifact and persistence. These checks remain mandatory before Apply; diagnostic
codes contain no native error text, credentials or State values.
Inspection failures additionally distinguish capacity, package integrity,
initialization, rendering, storage permissions and native schema/provider/engine
compatibility. The underlying native exception is never returned.

Inspection uses the source and immutable provider lock bound to the job's phase:
the dedicated adapter for project/folder removal, the versioned Application root
for Application removal and the applied Platform root for control-plane cleanup.
It uses the job's bound OpenTofu engine. A newer normal Platform provider schema
is never substituted for the saved retirement Plan's schema.

The step list shows service/control-plane cleanup, project removal and deferred
folder deletion. Review the actual deletion list from the successful native Plan
before approving Apply; technical source and provider evidence is available under
optional details. While the steps are open, the app automatically verifies the
matching runner and result after your job reports completion. A temporarily
unavailable completion check is retried and shown as pending; deletion approval
stays disabled until the existing server-side checks succeed. No extra runner-stop
action is required, and this check never starts a Plan or Apply. Runs without a
native outcome and interrupted State recovery still need an explicit status or
recovery review; pending recovery uploads are never stopped automatically.

Snapshot checks use the exact authoritative HTTP State document. `tofu state pull`
can normalize or reorder `check_results`; that representation is used for inventory
verification, not as a byte-equivalent witness. The same authoritative document
check binds post-Apply receipts, and State version/locking and deletion approvals
remain enforced.

## API and deployment contract

Browser APIs require one resolved session, the explicit workspace header and
CSRF/origin checks for mutations. Application Owners see only affected notices;
execution controls require the platform role and fresh verified organization access.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/retirements`, `/candidates` | Scoped status and exact applied platform selection |
| `POST /api/v1/retirements` | Announce intent, date, notifications and durable admission freeze |
| `POST /api/v1/retirements/:id` | Generation-bound inspect, pause, resume, pre-handover cancel or reschedule |
| `GET /api/v1/retirements/:id/execution` | Safe scope/job summaries; no credentials, raw State or raw Plan |
| `GET /api/v1/retirements/:id/jobs/:jobId/output` | Read workspace-authorized, redacted native output for one job |
| `POST /api/retirement-runner/output` | Publish bounded progress under the one-job runner capability |
| `POST /api/v1/retirements/:id/credential-project` | Resolve and verify the selected profile's account project; no State handover or execution |
| `POST /api/v1/retirements/:id/prepare` | Verify independent control and explicitly hand over State |
| `GET` / `POST /api/v1/retirements/:id/automation` | Review remaining scope / give explicit overall approval after handover |
| `POST /api/v1/retirements/:id/automation/revoke` | Stop further automatic execution; preserve completed deletions and evidence |
| `POST /api/v1/retirements/:id/plans` | Source-bound native Plan for an eligible scope |
| `GET .../:id/jobs/:jobId/preview` | Exact resource deletion list |
| `POST .../:id/jobs/:jobId/apply` | Explicit saved-artifact approval |
| `POST .../:id/jobs/:jobId/inspect` | Verify runner stop, persisted State and result before progression |
| `GET` / `POST .../:id/jobs/:jobId/recovery` | Review / explicitly adopt interrupted State after stop |

`/api/retirement-runner/*` is a separate one-job capability API; browser cookies do
not authorize it. HTTP-State credentials are scoped to that job and State only.
Source/artifact/State changes, additional resources and refresh-time disappearance
are rejected. Public responses and logs exclude raw native plans and private State.

The release workflow carries `LZC_RETIREMENTS_ENABLED` from the environment's
explicit variable and binds `LZC_RETIREMENT_CONTROL_PROJECT_IDS` to the operator's
`LZC_PROJECT_ID`. Staging always disables retirement. Startup rejects missing execution dependencies or invalid catalogue signatures. Native package verification runs during deployment and before inspection. Production remains disabled
unless separately enabled and approved; no automatic production rollout is implied.

## Limits and qualification

The initial automatic capture is bounded to 100 dependent Applications and 64 MiB
aggregate plaintext evidence. Larger or shared/ambiguous scopes need separate batch
review. Unknown provider profiles, unavailable historical source revisions, projects
outside captured folders, unknown child projects or missing control-plane reachability
block execution instead of broadening the scope. Before State handover, the hosted
CF profile refuses Kubernetes/Helm workloads, unrelated OPNsense modules and
unqualified Runner packages. Clean those up with their original reachable environment
first. Hosted private-provider cleanup supports the packaged Vault/Grafana profiles
and the reviewed public platform OPNsense pair with its original qualified Runner,
one-time credentials and independently confirmed certificates, as described in
[Native runtime and resource checks](#native-runtime-and-resource-checks). Original
Terraform registry identities require a separately reviewed OpenTofu migration before
handover. Frozen inputs must also be reconstructible before custody changes.
Private SNA-only control planes still require an original reachable execution environment; Cloud Foundry does not
become an SNA runner through this feature.

The independent [OpenTofu runbook](../../src/retirement/README.md) applies to landing
zones created without the Configurator. It needs no import, Configurator database
or extra backend service; use the same original State and a surviving backend.
Its organizational single-writer procedure replaces the Configurator admission fence.

Local verification includes offline guards, real pinned-provider loopback tests,
PostgreSQL authority/custody/approval/recovery journeys and desktop/mobile UI review.
CI also initializes the worker's generated HTTP backend with pinned OpenTofu and
applies a saved synthetic Plan using a fresh job credential. This verifies State
locking, credential rotation and deletion without cloud access.
These checks do not mutate real STACKIT resources. Record real Dev results separately,
including any outstanding project-purge wait; never describe a waiting retirement as
completed. Preserve all existing demo environments during that qualification.
