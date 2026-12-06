# Application budgets and lifetime

[English](application-governance.md) | [Deutsch](application-governance.de.md)

Application Landing Zone templates can set optional monthly, yearly and total EUR budgets and a maximum lifetime. Each order receives its own immutable policy snapshot. Template changes apply to future orders; increases for an existing project are approved separately. These controls belong to the Configurator and introduce no dependency or new input in the native Accelerator.

Select a published version in **Application Landing Zones → Catalogue** to see its budget limits, maximum lifetime and the action for each limit before ordering.

## Configure a template

In the template editor, open **Budget and lifetime**. Leave a budget empty to disable it. Enter euros with at most two decimal places and choose **Notify** or **Restrict growth** separately for each period. Set a lifetime in whole hours or days and choose a reminder or automatic project retirement. The shortest lifetime is one hour.

Automatic retirement requires an explicitly enabled operator feature, a qualified retirement Runner, and an active platform execution delegation. The publisher and delegated operator must retain Platform Engineer permission. The selected cleanup service account must remain outside the project being retired. The requester must explicitly accept whole-project deletion when ordering. This includes resources and data added through the portal or other tools.

## Read project progress

Open **Application Landing Zones → Orders → Overview**. Budget bars show the configured limit, observed costs, percentage and remaining amount or overrun. The lifetime bar shows the creation date, expiry date and remaining time. Unknown costs are shown as unavailable rather than zero. No policy means no progress card.

Costs are project-wide, including resources created outside the Configurator. The adapter uses the fixed STACKIT Cost API v3 and its `totalCharge` in decimal cents, including discounts. Monthly and yearly windows use UTC calendar boundaries; total spend starts with the project's creation billing day. The clock starts on the first actual project creation, including a partially failed initial Apply. A retry or configuration edit does not restart it.

STACKIT normally makes yesterday's costs available after 07:30 UTC. Current-day costs are excluded. The Configurator polls approximately hourly, retains observations and displays their coverage and timestamp. Costs can be corrected later. Budgets therefore cannot guarantee a hard spending cap. Missing access, missing expected reports or an identity mismatch never becomes a zero-cost report.

## Request or grant an increase

An Application Owner can request higher configured budget limits or a later expiry date and provide a reason. The pending request does not change the limits or pause expiry. The requester can withdraw it. A Platform Engineer can approve or reject it with a reason, or increase the limits directly. Decisions recheck the current policy revision; concurrent changes require a refresh.

Increases affect only this order, preserving the original creation date and policy actions. They cannot introduce a previously disabled limit or remove an action. Once retirement takes custody of the State, extending the deadline cannot silently undo deletion. Inbox notifications and optional emails cover requests, decisions, budget thresholds, expiry reminders and retirement results. Budget and lifetime emails can be selected independently in personal preferences.

## Growth restrictions

A restrictive budget stops new growth when any configured threshold is reached or required cost evidence is unavailable. The same check runs again at dispatch and credential release, so an earlier approval cannot bypass a newly reached limit. Before the first reportable day, only the approved initial variables and source revision may reconcile.

Deletion remains possible before retirement takes custody. Removing an optional service is a supported reduction when the full saved native Plan contains only deletion, reads, unchanged resources and the built-in `terraform_data.contract` configuration update. A server-side receipt binds that classification to the exact saved Plan checksum. Browser counts cannot grant this exception. Provider-managed updates, unknown sizing changes, replacements and mixed growth are blocked; there is no generic assumption that a smaller flavor name is cheaper. Request an increased limit before such a change.

The restriction controls Configurator execution, not direct portal or external OpenTofu operations. Existing workloads are not stopped or deleted because of budget consumption. A notification-only budget does not restrict changes.

## Automatic expiry

The expiry scheduler creates a fresh, application-only retirement using the existing capture, independent State custody, native Plan/Apply and reconciliation engine. A standing template policy is distinct from the ordinary bounded retirement snapshot approval. No browser session is created or kept alive. Only the exact ordered project and State lineage are eligible; parent folders and sibling projects are retained.

For an order with central audit routing, retirement includes the ingestion token created for that order. Before handoff, the Configurator matches the applied target and State with the live project link and the token list on the selected router. The token must be uniquely associated with the order. The router and its other tokens remain in the management project. An ambiguous match stops preparation.

The scheduler waits for confirmed writers to finish. Revoked roles, changed credentials, unknown native outcomes or unexpected scope require operator review. It does not blindly repeat destructive operations. After native project removal, a separate read verifies the deletion marker; where the API returns 404, fresh organization Owner permissions, the retained parent and an exact successful project listing must jointly prove absence. A 403/404 alone is not success. Once the runner stop is recorded, subsequent checks use that durable record even after Cloud Foundry removes the runner. Confirmed deletion-in-progress is polled without another Apply, at 15-minute intervals while approval is valid. Preparation retries are finite and authority expires after 30 days. Success and intervention-required outcomes create notifications.

A later parent-platform retirement retains the known deleted project identity for its folder purge checks and does not start a second State owner for the already completed Application retirement.

After a restart the scheduler picks up overdue projects while their authorization is valid. Platform Engineers can choose **Budget and lifetime → Plan retirement again** to repeat preparation. After a partially failed federated Apply, this action becomes available once the runner has stopped and the saved partial state has been verified. Resolve the cause shown in the OpenTofu output first. The Configurator rechecks authorization and creates a fresh plan for the remaining resources in the same project. The view indicates when the instance has no active lifetime retirement worker.

New full-project plans use the STACKIT Resource Manager cascade. The project deletion includes servers, networks, buckets and data created outside OpenTofu. OpenTofu relinquishes management of project-owned resources and explicitly removes approved external resources such as the central audit token. The captured State and original plan remain available as evidence until project deletion is verified. An active project Compliance Lock pauses the automatic operation and triggers a notification. The scheduler checks the lock again hourly while the approval is valid. The Configurator never disables the lock. Previously saved plans retain their original execution strategy.

The preparation checks the exact state object bound to the application order. An active writer or state lock delays preparation. Changed scope or missing permissions require review. The lifetime view shows the recorded reason when available.

## Operator switches

| CF variable | Meaning | Default |
| --- | --- | --- |
| `LZC_APPLICATION_GOVERNANCE_ENABLED` | Publish governed templates and run project/cost observation | `false` |
| `LZC_APPLICATION_LIFETIME_RETIREMENT_ENABLED` | Permit and run automatic lifetime retirement | `false` |

Governance needs Application execution and the deployment artifact key. Lifetime retirement additionally needs governance and the existing retirement feature. Staging disables both. Deployment preserves existing operator choices; setting a variable requires the normal CF restart/restart rollout to become effective. Disabling monitoring does not erase policies or make stale costs safe. Disabling lifetime execution prevents new expiry preparation and automatic credential release; existing work needs reconciliation.

Use a new disposable Dev order for qualification. Do not change the clock or creation date of real projects to force expiry. Verify a real Cost API read, both language variants, an increase request/decision, a restrictive budget, and a complete expiry including a disposable manually created resource. Production enablement is a separate operator decision.

## Native OpenTofu users

Use the Accelerator normally. Financial monitoring, background expiry and approval requests require the Configurator. For independent deployments, assign an owner to review costs and dates and follow the existing [staged retirement guide](retirement.md); no automatic enforcement is claimed.

See the [design and acceptance criteria](../../docs/application-budget-lifetime-concept.md), [notifications](notifications.md) and [retirement](retirement.md).
