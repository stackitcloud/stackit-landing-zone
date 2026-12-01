# Application Landing Zone budgets and lifetime

[English](application-budget-lifetime-concept.md) | [Deutsch](application-budget-lifetime-concept.de.md)

## 1. Status and purpose

**Design and acceptance criteria.** Configurator implementation and operator switches are described in the [operating guide](../landing-zone-configurator/docs/application-governance.md). The examples below express the design; the accepted metadata contract uses `governancePolicy`, integer `limitCents`, `durationHours`, and `retire-project`. These are not OpenTofu inputs. Dev cloud qualification is recorded with the implementation review before activation.

An Application template can define financial and lifetime limits for each
Application Landing Zone created from it. Training environments are one use case;
temporary tests and longer-lived development projects use the same feature.
Notification-only actions permit observation before enforcement is enabled.

The design builds on [Application templates](../landing-zone-configurator/docs/project-template-drafts.md),
[execution](../landing-zone-configurator/docs/application-execution-lifecycle.md),
[notifications](../landing-zone-configurator/docs/notifications.md) and
[retirement](../landing-zone-configurator/docs/retirement.md). Native Accelerator
operation remains independent of the Configurator; see section 10.

## 2. Product contract

| Template setting | Meaning | Actions |
| --- | --- | --- |
| Monthly maximum in EUR | Costs in the current calendar month | Notify only; restrict growth |
| Annual maximum in EUR | Costs in the current calendar year | Notify only; restrict growth |
| Total maximum in EUR | Costs since this instance's first project creation | Notify only; restrict growth |
| Maximum lifetime in hours or days | Elapsed time since project creation | Notify only; automatically retire the project |

Each limit is optional and has its own action. Several enabled budgets apply
simultaneously; any restrictive rule reaching its threshold restricts that
instance. The amounts are not added together. Reaching a limit means
`reported_cost >= limit`, including exact equality.

Budgets belong to the concrete instance/project, not the template's entire user
base or workspace. One student's overrun must not block other students' projects.
New projects from the same template receive independent counters. A shared course
budget or workspace budget would be a separate feature. Replacement projects within
the same instance retain its cost history and lifetime origin. Rebinding or copying
an existing project/State must resolve the same canonical policy record, not create
fresh counters or a second weaker policy.

Restriction permits deletion and proven downsizing through the Configurator.
Existing resources continue running. Budget overrun does not automatically delete
a project. Lifetime notification alone does not freeze or delete anything;
automatic retirement freezes new mutations when the deadline is reached.

**A reported-cost budget is not a guaranteed spending cap.** Existing resources
can continue accruing charges, and direct cloud changes are outside the
Configurator's admission controls. An automatic lifetime action starts teardown;
it does not promise immediate physical deletion or zero further charges.

## 3. Template policy and versioning

The Platform Owner defines the policy when publishing a template. Requesters see
its effective limits before ordering. They cannot directly raise a maximum, extend a
lifetime or weaken an action; they can request an increase or extension in the
Configurator for a Platform Owner to approve. A later extension or exception requires an
authorized Platform Owner, a reason and an auditable policy revision. A template
may later offer requester-selected lower limits within an approved envelope.

Illustrative metadata, **not an existing input format**:

```yaml
governance:
  schema_version: 1
  budgets:
    currency: EUR
    monthly:
      amount_cents: 5000
      on_exceeded: restrict_growth
    yearly:
      amount_cents: 30000
      on_exceeded: notify
    total:
      amount_cents: 10000
      on_exceeded: restrict_growth
  lifetime:
    value: 24
    unit: hours
    on_expired: retire_project
```

An omitted/null limit is disabled; enabled amounts are positive integer cents.
The UI accepts euros with at most two decimal places. Lifetime values are positive
integers; a day is exactly 24 elapsed hours. A typical training template needs
only a total budget and lifetime; the example shows all independent settings.

Orders snapshot the template policy and its hash. Publishing a new template
version never silently changes existing deadlines, budgets or deletion consent.
Policy updates for existing instances use an explicit reviewed transition and
new generation. Tightening a policy can cause immediate enforcement and requires
an impact preview. Missing policy metadata means disabled, preserving old orders.
Adding a policy to an existing project requires verified creation time and cost
history; missing history must not silently become a zero starting balance.

## 4. Cost measurement and evaluation

Use the STACKIT Cost API with a customer-authorized read-only service account,
normally `Cost Management Cost Reader`. Bind organization and actual project UUID
server-side. Do not use the SaaS operator account to read customer costs or use
PIM list prices as actual expenditure. See [retrieving costs](https://docs.stackit.cloud/platform/cost-and-billing/retrieve-cost-data/).

The [Cost Dashboard documentation](https://docs.stackit.cloud/platform/cost-and-billing/cost-dashboard/)
states that current-day costs are unavailable, yesterday's data becomes available
after 07:30 UTC, windows use UTC and reported amounts can be revised. Responses
provide `Last-Modified`. Consequently, even an eight-hour training may finish
before its costs become reportable. Lifetime control works independently.

Recommended accounting rules:

- Calendar months and years use UTC billing boundaries, not rolling 30/365-day
  windows. The first partial month/year is not prorated. Total never resets on
  Apply, template change, workspace move or application upgrade.
- Count all project expenditure across products and regions, including resources
  created outside OpenTofu. Shared platform costs are excluded unless the provider
  actually allocates them to this project. A multi-project instance requires a
  verified project set and summed costs; shared-project allocation is out of scope.
- Use one explicitly named EUR cost metric from the API consistently. Before
  implementation, qualify its discount, credit and tax semantics and display the
  basis. Do not claim invoice equivalence or invent a net/gross conversion. Other
  currencies require a separate conversion contract.
- Preserve source precision using decimal arithmetic; compare against the
  cent-denominated limit before display rounding. Monthly, annual and total views
  are overlapping windows on the same ledger, not three additive charges.
- Store coverage, source timestamps, retrieval time and revisions. Replace a
  normalized interval snapshot on correction; never add a new month-to-date total
  to the old one. Reconcile current-month data and periodically older intervals.
  Durable history supports cumulative costs beyond an API's retention window.

Proposed polling: hourly with jitter and bounded backoff, including a collection
after the documented daily publication time. Check freshness against expected
reportable periods, not against nonexistent same-day data. An authenticated,
complete no-cost response can mean zero; a timeout, 403, missing page or incomplete
history cannot. A new project awaiting its first reportable day is shown as
**Awaiting billing data**, with only its already approved initial provisioning
scope eligible; additional growth needs usable coverage or an explicit exception.

If expected coverage is stale or access fails, show **Cost data unavailable**.
For `notify`, raise an operational notice. For `restrict_growth`, block additional
growth until valid data or an authorized exception is available; deletion and
verifiably safe reduction remain possible. A missing cost feed never triggers
project deletion. Expiry continues to be evaluated independently.

At a new month/year, re-evaluate that window. Release its budget hold only if no
other budget, expiry, retirement or recovery hold applies. Historical corrections
may update totals; they must not recreate a past month's hold in a new month.
Verified corrections below a current limit may clear that rule. A total-budget
hold otherwise needs a budget increase or explicit exception, not a calendar reset.

## 5. Restricting growth without preventing cleanup

Enforce in API/database admission and execution gates, not just disabled buttons.
Resolve the policy from the persisted instance, project and State binding.

| Operation while budget-restricted | Decision |
| --- | --- |
| Inspect, export, cost view, read-only drift | Allow with existing permissions |
| Add resources, enable products, expand capacity or add a region | Reject |
| Further resource orders targeting this instance | Reject; unrelated ALZ projects remain unaffected |
| Delete managed resources or request project retirement | Allow through the normal scoped cleanup flow |
| In-place reduction with verified non-increasing resource/cost characteristics | Allow after fresh Plan review |
| Unknown pricing/effects, replacement, create-before-destroy or mixed growth/reduction | Block in the initial scope; require a reviewed exception or a narrower plan |
| Retry, restore, source/template upgrade or imported configuration | Judge actual Plan effects; the operation name does not grant an exception |

Downsizing must be derived from the native Plan and supported product facts, not
from an Assistant's description or a smaller-looking flavor name. Start with a
small qualified reduction allowlist; unsupported changes get a clear explanation.
Deletion/reduction can still incur transfer, retention or final billing charges.

Check on order submission, Plan/Apply approval, queued dispatch, credential release
and actual execution. A new hold invalidates unused growth approvals. A Plan
created before the hold cannot bypass it. Bind the decision to policy generation,
instance, State and artifact. For a running Apply, reconcile/safely drain the
writer rather than killing OpenTofu blindly; already issued cloud calls can finish.
Keep existing recovery and State locks intact.

These gates cannot prevent a directly authorized cloud owner using the Portal,
another pipeline or a service API. Organization-wide enforcement would also need
controlled write access and appropriately supported cloud controls. This feature
does not silently rewrite IAM or claim a provider-wide financial stop.

## 6. Lifetime and automatic project retirement

Persist `project_created_at` from verified cloud evidence, `expires_at` in UTC
and a monotonic policy generation. Start at the instance's first actual project creation, including a
partially failed initial Apply, so abandoned provisioning cannot avoid expiry.
Before a UUID exists, show the configured duration; afterwards show the exact
deadline in the user's time zone. Re-Apply, scaling, ownership transfer, archive,
restart, project replacement and downtime do not reset or pause the clock.
If initial provisioning has no trustworthy project UUID/State receipt, reconcile
the orphaned outcome and notify the owner; never find deletion targets by prefix.

For `notify`, send the expiry notice and retain the instance. For `retire_project`:

1. Atomically mark the instance **Expired — retirement pending** and fence new
   orders/changes. Claim a durable task against the exact project and generation.
2. Verify surviving cleanup access, current inventory, source/package support,
   State custody and stopped/reconciled writers. Uncertain State blocks execution.
3. Use fresh scoped OpenTofu destruction Plans and saved artifacts, cleaning
   private-provider workloads before removing their control planes and projects.
4. Verify the project deletion outcome and track provider purge separately. Never
   report permanent deletion merely because an API request returned success or a
   project disappeared from a list. Keep cost reconciliation for late charges.
5. Notify requesters and responsible Platform Owners of success or required action.

Reuse the [retirement execution contract](../landing-zone-configurator/docs/retirement.md)
and [lifecycle design](destroy-lifecycle-concept.md). Do not retire the parent
Platform Landing Zone, shared folders, shared services or other customers' projects.
An ALZ normally needs no parent-folder deletion. Technical purge waits still apply
where relevant; there is **no extra seven-day announcement window after expiry**.
The deadline was announced when ordering. Notify before expiry, for example 24 h,
1 h and 15 min beforehand, skipping lead times not shorter than the lifetime.

**Automatic deletion needs a new, explicit policy delegation.** Today's automatic
retirement approval is bound to an already prepared, captured inventory. It must
not be reused as blanket permission for a project that will be created or changed
later. Proposed delegation:

- Platform Owner approves automatic expiry deletion in the template policy;
  the order shows and acknowledges that the entire bound project, including data
  and manually added resources, is the intended deletion scope.
- Bind the authority to tenant, organization, template/order revision and policy
  hash, then the verified created project UUID/State lineage. Never select targets
  by name, labels or a caller-supplied UUID alone.
- A separate workspace-controlled technical cleanup identity survives the target.
  No end-user session must remain open. Every phase still needs fresh inventory,
  Plan checks, current authority, source support and bounded execution grants.
  Credential revocation/rotation, authority loss or unreviewed scope changes stop
  automatic dispatch and notify owners; stale approvals cannot be revived.
- Bound delegation through a defined cleanup window after expiry (proposal:
  30 days), with finite retries and an actionable escalation. It is not perpetual
  destructive authority. The ordinary retirement snapshot approval remains separate.

Template publication must reject automatic deletion if independent credentials,
State survival, an eligible Runner or source/product cleanup support are missing.
Expiry does not remove legal holds or Object Lock. Missing private control-plane
reachability, unsupported resources, non-empty retained storage or API conflicts
produce **Action required**, retaining the freeze and exact evidence.

Training participants often create resources outside the Accelerator. **Being absent
from OpenTofu State alone must not exclude them from the intended project cleanup.**
Capture both managed State resources and current cloud inventory. First qualify
whether official project deletion covers the remaining products; where it does not,
use supported project-scoped cleanup adapters with exact resource IDs and durable
results. Do not silently import arbitrary resources into State or execute untracked
cleanup scripts. The new whole-project delegation must cover these actions.

Define an explicit support matrix for the initial training profile, including
manually created VMs, volumes, public IPs, networks and bucket objects/versions.
These are required qualification targets, not claims of existing support.
Unknown products or ownership remain blockers; a generic claim to delete every
possible service is not justified. A State-only Destroy is not acceptance of
complete training-project cleanup.

An approved extension before dispatch changes the deadline and generation and
invalidates old jobs. Once a destructive Apply starts, extension/cancellation is
not an undo operation. Offer stop-and-reconcile/manual recovery instead.

## 7. User experience and notifications

Template editor: **Budget and lifetime**, with independent switches for monthly,
annual, total and lifetime limits; EUR / hours / days; and explicit action choices.
Defaults are disabled for existing templates and **Notify only** when adding a
new rule. Automatic deletion has a separate, plainly worded destructive confirmation.

Before ordering, summarize amounts, actions, the billing delay and lifetime start.
Instance details show current spend/limit per period, coverage through date,
last update, remaining lifetime, next check and one primary action. Examples:
**Budget reached — deletion and downsizing available**,
**Expires today at …**, **Retirement running**, **Action required: cleanup access
expired**. Keep old attempts under History rather than scattering active cards.

### Budget and lifetime bars

The instance overview has a **Budget and lifetime** card, also available from the
Application Landing Zone detail view. Show one labeled progress bar for every
active monthly, annual and total budget: actual reported EUR, approved limit,
percentage and remaining/overrun amount. For example **EUR 40 / EUR 50 · 80% ·
EUR 10 remaining**. Include the billing period, cost coverage and last update.
Unknown data is explicitly unknown, never an empty bar implying zero spend.
Clamp the visual fill at 100%, while text still shows an overrun such as 130%.
Use labels/icons as well as color, accessible value descriptions and mobile layouts.

The lifetime bar shows elapsed versus approved total lifetime, the exact approved
expiry date/time and time remaining or overdue. An approved extension moves the
end of the timeline; it does not reset elapsed time or the original creation date.
Disabled limits appear as **No limit configured**, separately from missing data.
Approved instance-specific increases are identifiable against the original template.

### Requests and Platform Owner decisions — Configurator only

Application Owners can choose **Request budget increase** on the relevant budget
or **Request lifetime extension** on the time card. The dialog shows the current
limit/deadline, desired new EUR limit or extra hours/days/new deadline, and a
required reason. The server resolves the affected instance and checks current
access. Requests may cover several limits together; no change takes effect on
submission. Pending requests remain visible with their requested values.

Platform Owners can **Adjust limit / Extend lifetime** directly or decide a
request in the approval inbox or instance card. Show old, requested and approved
values plus the consequence, including whether another budget still blocks growth.
They may approve, approve explicitly adjusted values with a reason, or reject with
a reason. The requester can withdraw an undecided request. A decision changes
only this instance, never the template or other students' instances. Monthly/yearly
limit changes are recurring instance-policy changes and the dialog must say so;
a temporary single-period waiver is a separate, explicitly scoped future option.

Persist pending/approved/rejected/withdrawn/superseded states, requester/approver,
reason, base policy revision and the effective decision. Recheck authority and base
revision transactionally on decision. Stale or duplicate approvals cannot overwrite
a newer limit or deadline. An application user cannot approve their own request
without separately holding current Platform Owner authority. The Assistant cannot
approve or silently apply one.

A pending request does not stop budget enforcement or the lifetime clock. Notify
about an approaching expiry even if an extension is awaiting approval. A granted
increase preserves all historical costs; recalculate every applicable hold. A
lifetime grant advances the approved deadline from the existing lifetime origin
and invalidates old scheduled generations. Granting it must serialize with cleanup
admission. Once teardown has crossed an irreversible handover or destructive step,
normal approval cannot reopen the instance or restore deleted resources; show the
current teardown status and route to explicit recovery review instead.

Budget/time displays and this request/decision workflow are Configurator features.
Pure Accelerator/OpenTofu operation does not supply their UI, inbox or approval
service. External organizational/manual arrangements remain possible, as described
in section 10, without a claim to the same product experience.

Use the existing workspace inbox and transactional outbox. Proposed new email
topics are **Budgets** and **Lifetime**, with personal language/preferences.
Email is optional; in-app visibility and enforcement are not. Notify the requester
and currently responsible Platform Owners, not arbitrary supplied email addresses.
Request submission, approval, adjustment, rejection and withdrawal are visible
in the relevant request history and inbox. Notify the responsible Platform Owners
of a new request and the Application Owner of the decision, using the matching
budget/lifetime email preference. Warnings at 80% and 100%, expiry reminders and
cleanup success/failure are bounded
and deduplicated by instance, rule/window, threshold and generation. Email failures
must neither rerun deletion nor postpone the policy. Provide an observation/test
preview without overwriting real costs or granting execution.

## 8. Runtime and persistent state

```mermaid
flowchart TD
  T[Published template policy] --> O[Versioned order and project binding]
  O --> C[Cost reconciler]
  O --> D[Deadline controller]
  C --> G[Persistent admission decision]
  D --> G
  C --> N[Inbox and optional email]
  D --> N
  G --> P[Fresh Plan and execution recheck]
  D --> A[Verified expiry delegation and preparation]
  A --> R[Scoped retirement Plans and Applies]
  R --> V[Deletion and purge verification]
  V --> N
```

Store policy snapshots/revisions, project identities, verified creation/deadline,
normalized cost intervals and coverage, evaluation decisions/holds, delegation,
change requests/decisions with base revisions, durable tasks and append-only
action evidence in the existing database outside
the target project. States such as `ACTIVE`, `BUDGET_RESTRICTED`, `EXPIRED`,
`RETIRING`, `ACTION_REQUIRED` and `RETIRED` are derived from independent reasons:
clearing one budget does not clear a retirement/recovery hold.

Replica-safe task claims, leases, generation checks and idempotent event keys
prevent duplicate actions. A restarted controller catches up missed deadlines.
Proposed sweep interval: one minute, an operational target rather than a deletion
SLA. A lost callback is an uncertain outcome to reconcile, not permission to
retry destructive execution. Use exact source/artifact/State bindings throughout.

Feature flags are proposed, not implemented: separate monitoring and destructive
expiry execution, with Dev observation first. A kill switch stops further automatic
dispatch but never silently clears persisted holds. Restrictive templates cannot
be published on an instance lacking their enforcement capability. Disabling email
does not disable governance.

## 9. Lifecycle interactions and permissions

Policy changes require template/policy administration; requesting a project does
not grant that permission. The Assistant may explain or propose values but cannot
approve an exception, extend a deadline or authorize deletion. Current membership,
cloud authority and immutable execution provenance remain authoritative.

At expiry, lifetime retirement takes precedence over budget growth restrictions;
cleanup remains allowed. Recovery takes precedence over dispatch. Parent-platform
retirement and child expiry must join the same target lock and produce one cleanup,
not competing States/jobs. Removing a user, configuration or workspace must not
erase policy obligations, State custody, scheduled work or independent audit data;
existing live-instance deletion protections continue to apply. An unsupported
or withdrawn cleanup package requires reviewed recovery, never arbitrary source HEAD.

## 10. Boundary: native Accelerator without the Configurator

The graphical budget/lifetime view and Application Owner request / Platform Owner
approval workflow belong exclusively to the Configurator feature. No matching UI
or approval API is promised in the pure Accelerator.

For optional organizational integration, keep governance policy as a separate versioned sidecar next to native `.tfvars`,
with project UUID, creation/deadline, State/backend reference and public policy
settings. Export it when appropriate; do not silently add unsupported metadata to
native inputs or write credentials into it.

One-off `tofu apply` cannot monitor later spending or execute on a future date.
Without the Configurator, use either a documented manual cost/deadline review or
an external scheduled coordinator (operator host timer or customer CI/private
runner). No customer Git service or Configurator database is mandatory. The
coordinator needs durable locking/evidence, Cost API access, notifications and
independent cleanup credentials; it uses fresh `tofu plan` / reviewed saved Plans
and the [native retirement runbook](../src/retirement/README.md).

With organizational single-writer rules, a manual checklist is a valid initial
native path. Automated deletion additionally needs explicit project-bound standing
authorization. Without a running coordinator or disciplined manual process,
sidecar metadata is documentation, not enforced protection. The native runbook
also distinguishes State-managed resources from manually created project contents;
complete cleanup needs verified project-deletion semantics or explicit supported
resource cleanup, not just an empty State. Native OpenTofu
execution and provider modules remain usable without any hosted service.

## 11. Delivery and acceptance

1. **Capability spike:** qualify the Cost API's EUR metric, permissions, pagination,
   corrections, history range and deleted-project access with synthetic/disposable
   data. Inventory existing Application cleanup coverage and delegation gaps.
2. **Observation:** versioned template metadata, order snapshots, cost/deadline UI,
   accessible budget/time bars, request/decision workflow, inbox/email and simulation;
   no automatic cloud mutations.
3. **Restriction:** authoritative admission gates, fresh-data handling, old-job
   invalidation and a qualified reduction classifier.
4. **Automatic expiry:** explicit standing delegation, surviving State/identity,
   fresh Plans, bounded teardown, reconciliation and notification.
5. **Native boundary:** document manual/organizational options and optional sidecar
   export. A standalone scheduler or approval application is outside this feature;
   it must not become a prerequisite of native Accelerator use.

Acceptance includes visible limits and accessible bar values, overruns/missing data,
requester/approver authorization, direct Owner adjustments, stale/duplicate decisions,
withdrawal, no automatic approval and request-versus-expiry races, combined limits, EUR precision, UTC month/year and leap-year
boundaries, corrections, first-day missing data versus 403/outage, multiple projects
and workspaces, manual cloud expenditure, denied old approvals and mixed Plans,
safe shrinking, partial initial provisioning, clock/DST, extension-versus-dispatch
races, duplicate workers, restarts, revoked identity, unknown State, private endpoints,
bucket contents/versions/retention, manually added training VMs/volumes/IPs and
unsupported resources, API failures and late costs.
Qualify new disposable Dev instances for notify-only, restriction and real expiry
deletion. Existing customer/demo projects are not test targets. Production activation
is a separate approval after Dev evidence; this concept authorizes no deletion.

## 12. Recommended initial decisions

Adopt per-instance budgets with independent per-rule actions, UTC billing windows,
project-creation-based lifetime and notification-only defaults. Keep the financial
limit's delayed nature explicit. Enforce only through authoritative gates, qualify
downsizing conservatively, and implement deadline deletion as a scoped extension
of existing retirement rather than an untracked API delete. Finish the API/accounting
spike and standing-delegation contract before enabling restrictive/destructive modes.
