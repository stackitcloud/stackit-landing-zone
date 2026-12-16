# Initial provisioning plans

[English](plan-execution.md) | [Deutsch](plan-execution.de.md)

[Private cluster check after a successful platform Apply](../../private-runner/cycle/README.md)

<a id="erstbereitstellungspläne"></a>

As of: 2026-10-02. Implementation on `feature/landing-zone-configurator`.

<a id="was-der-benutzer-testen-kann-nach-erfolgreichem-release"></a>
## What the user can test (after a successful release)

1. Open the current configuration and choose **Create plan**, or **Save and create plan** for an edited draft.
2. Select the deployment credential in the dialog; **Add credentials** creates a missing profile in place. Review the target organization and State binding.
3. Confirm and start the Plan. The server records an immutable preparation internally and checks the saved revision, credential, execution source and State identity. Apply remains a separate approval.
4. Follow Runner initialization, validation and planning. Reloading retains the job and its result. After a failed Plan, **Create new plan** stays directly available.
5. After a failed Apply, **Retry Apply** creates a new Plan for the same configuration and State using the previous credential where available. A held checkpoint requires explicit reconciliation first. No consumed saved Plan or ambiguous cloud operation is blindly replayed.
6. Cancel a running Plan if needed. Cancellation revokes broker access; cleanup independently stops the Runner.

An operator can enable prepared, one-shot Runners through the manual release's
`runner_pool_size` input. A ready Runner takes one authorized job without creating
another CF container; when no fresh reserve is available, dispatch uses the cold
path. The Runner is removed after that job, never shared between tenants. This
shortens preparation, not OpenTofu's per-job backend initialization, state locking,
validation or planning. It changes neither the saved preparation nor Apply
approval. Pool capacity defaults to zero; see
[the deployment controls](../deploy/cloud-foundry/README.md).

A concurrent readiness heartbeat can briefly lock a ready slot. Before falling
back, dispatch makes at most four further reservation attempts, 50 ms apart, and
only while a fresh candidate in the same source-bound pool remains visible.
A missing, stale or already assigned reserve still uses the cold path. This
bounded wait never replays a recorded assignment or an ambiguous database error.

Application Runner cleanup requires a durably saved `succeeded` or `failed`
dispatch and the exact job/app/source-droplet binding. Pool maintenance then
removes the one-shot CF app, including completed runners left by an older release. Running jobs and
`reconciliation_required` cases are retained; lease expiry alone never makes a
consumed Application Runner safe to delete. `runner_pool_size` counts standby
capacity, not concurrently executing jobs. Keep CF memory headroom for active
jobs and the additional 1 GiB required for template staging.

For a stopped Application Plan that never reported completion, the requesting
owner can explicitly complete it as failed. `POST
/api/v1/applications/jobs/{id}/complete-interrupted-plan` requires the current
tenant, Origin, CSRF and `{"confirmPlanCompletion":true}`. Short tenant
transactions authorize the owner and bind app/source/backend; CF and S3 reads
run outside database transactions so checking a live Plan cannot block its
reports. Exact app ownership, source SHA-256, stopped warm-process stats or
terminal one-shot tasks, repeated unlocked State observations and final
reauthorization precede an immutable receipt and terminal `failed/cancelled`
transition. Missing State is allowed only with no Apply history. The old broker
report gates close; historical tickets, records and State remain intact. A new
Plan is a separate authorized action. Unknown/missing apps or stats, active
processes/tasks, saved artifacts, recovery evidence and every Apply job fail
closed. Expiry alone is never proof of termination.

For an interrupted standard Application Apply, the owner can explicitly call
`POST /api/v1/applications/jobs/{id}/inspect-interrupted-apply` with
`{"confirmInterruptedApply":true}` and the same session/tenant/Origin/CSRF guards.
Short transactions bind the exact order, original saved Plan, backend and claimed
Runner; independent CF stop/source checks run outside those transactions. A
fresh observation and final binding revalidation create an immutable receipt and
set `reconciliation_required/cancelled`. This closes broker input/report gates
without pretending the worker reported `apply_failed`. It neither reads nor
changes State/locks, revokes or extends historical grants, stops/deletes a Runner,
or grants replan/Apply permission. Existing operator review and expiry conditions
remain required. The receipt explicitly records State and lock as unchecked.

**No customer execution in this acceptance.** The user explicitly requires fresh approval before every customer Apply; infrastructure approvals do not cover this. The older initial-provisioning plan remains Plan-only. The new platform path has a gated Apply endpoint: only with execution enabled, matching immutable plan artifact/hash, confirmed target organization and rechecked access, source and state bindings. Export is not Apply approval. No Destroy path.

A successful Plan is not automatically eligible for Apply. For blocked approval, the server returns an error code and, for unsupported components, the affected fields with reasons. Plan and Apply pages show this block; the Apply button remains visible but disabled. An eligible Plan still shows explicit review confirmation and requires the exact UUID of the target organization. All conditions are checked again server-side before Apply.

Firewall infrastructure and native HA can use the platform saved-plan Apply path.
HA additionally requires an explicitly supplied OPNsense administration credential
bound to the preparation's credential profile and secret version. Without this
binding, preparation is rejected with `firewall_administration_required`; old HA
Plans require a new credential profile, preparation and Plan. Single-node Firewall
infrastructure does not need appliance administration credentials. Policy/API-key
bootstrap and VPN PSKs remain separately blocked and are never silently omitted.
See [credential setup](deployment-credentials.md#optional-firewall-ha-administration).
The broker and native HA administration contract have local execution tests; real
appliance reachability and HA failover still require separately authorized cloud
qualification. A successful Plan alone proves neither.

<a id="plattformentwürfe-mit-projekt-templates"></a>
## Platform drafts with project templates

New editor configurations contain project template drafts instead of concrete application projects. Their tfvars export, and thus their initial-provisioning plan, contain **only the platform**, no instances of these templates. Old combined configurations retain their previous projects. [Details and legacy protection](project-template-drafts.md).

<a id="application-plan-input-und-plattformvertrag"></a>
## Application Plan input and platform contract

The locally enabled Application catalogue has its own approval and ordering path. It **does not yet start a CF task** or create state. `Check Plan input` is renewed server-side qualification and shows Terraform variables, entry point and execution block, not a calculated resource result.

A Platform Engineer can load a JSON contract from already applied, checked platform outputs in the Application catalogue. The document is not Terraform state and contains no credentials. Minimal import contract:

```json
{
  "schema_version": 1,
  "organization_id": "00000000-0000-4000-8000-000000000001",
  "targets": {
    "public": {
      "folder_id": "00000000-0000-4000-8000-000000000002",
      "region": "eu01",
      "corporate": false,
      "network_area_id": null,
      "firewall_next_hop_ip": null,
      "ipv4_nameservers": null
    }
  }
}
```

The UUIDs are placeholders and must come from the actually applied platform. Approval is a deliberate PE review of outputs, **not automatic confirmation that a specified folder exists or belongs to the organization**. This resource check remains necessary before future job/credential release.

- GET/POST `/api/v1/applications/platform-contracts`: current tenant membership; POST additionally requires PE role, valid human STACKIT identity, Origin/CSRF, `confirmApproval: true` and stored SA access. Optional `credentialProfileId`; automatic selection if exactly one profile is stored. Organization access is checked technically without requiring a second human OAuth login.
- Tenant and revision are determined server-side. Migration 014 persists immutable contract versions with Forced RLS and technical verification/version evidence. An access test or contract is not Apply approval.
- POST `/api/v1/applications/templates` can jointly bind `platformRevision` and `targetKey`. Region and project type must match the contract target; cross-tenant contract IDs are not visible. A change creates a new version.
- POST `/api/v1/applications/instances/:id/plan-input` accepts only `{}`. Owner is determined from session and order; other people's orders and client identity/backend overrides are rejected. Identity expiry, revocation, role removal and changed requester email are checked again.
- The compiler uses exactly the order's contract and template versions, fixed parameter rules and own instance state key. The current reviewed Application source supports Public projects with or without a local network and Corporate projects attached to the selected platform target, with optional Secrets Manager and Observability. Accelerator Namespace services belong exclusively to Platform Kubernetes and remain excluded from Application project orders. Namespaces in clusters within Application Landing Zones belong to the workload; possible later Building Blocks are outside this execution contract. Private/SNA Platform Kubernetes execution remains deferred under #37. Older immutable source versions retain their previous Public-with-local-network restriction. The response explicitly reports `cloudPlanExecuted: false` and `executionEnabled: false`; no keys are delivered to the browser. Immutable version/order policy is adopted as `applyPolicy` (`approval-required` or `direct`); `requiresExplicitApplyApproval: true` remains set for both. Direct policy is not execution approval.

Actual Application Plan/Apply uses the separately packaged immutable Application root, instance-specific S3 State and job-bound server-side credential grants. Runtime capabilities report whether the configured Application Runner is enabled; `executionEnabled: false` on compiler/preview responses means those calls did not execute a cloud operation, not that the entire runtime is disabled. A saved-plan Apply remains separately confirmed and bound to the exact artifact. Source merge does not enable or deploy this runtime.

Application execution output is an encrypted, bounded progress snapshot. Migration
063 permits replacement of output content/hash/truncation only while the exact
bound dispatch is active, through the existing session/delegation/claim/ticket
checks. Artifact, recovery and binding metadata remain immutable; terminal output
cannot be rewritten. The requester can read retained Plan failure details in the
UI without starting another job. Previously rejected log updates cannot be
reconstructed from the first stored snapshot.


Application Plan, Apply and Destroy use the same authenticated NDJSON channel,
bounded reconnection and follow/pause console as Platform execution. The endpoint
is `GET /api/v1/applications/jobs/:id/output`; JSON snapshots remain compatible.
Encrypted output is `live` while the job is active, including after the first
stored snapshot; `execution` denotes a terminal job. Session, workspace and
requester authorization are rechecked during streaming. Committed updates notify
local subscribers; other instances recheck within one second. Collapse, navigation
and logout close the channel; viewing output never grants execution permission.

A Platform Plan that affects dependent Applications may require an impact
acknowledgement before Apply. The Plan view explains this prerequisite and links
to **Apply → Review platform impact**. Acknowledge the exact saved Plan there,
then separately review and approve Apply. Unknown effects, destructive shared
changes and active dependent executions remain blocked; acknowledgement does not
override those checks or extend Plan validity.

<a id="gemeinsamer-editor-und-ausführungsumfang"></a>
## Common editor and execution scope

Schema v3 is supported for a conservative standalone subset: eu01, organization owner/auditor, folders with names and owner/read permissions, optional parent folder (UUID), explicit Public projects in existing combined configurations, sandbox projects, basic settings and the previous Secrets Manager option. Empty or unset folder descriptions are permitted; populated descriptions are specifically rejected until #82 is fixed because the Accelerator does not adopt them. Supported connectivity includes SNA and Firewall/HA infrastructure under the protected execution contract above. Kubernetes, regional connectivity, firewall policy/bootstrap, VPN connections requiring PSKs and other unsupported services remain blocked for this Runner. Checking uses the effective configuration, not the template name. UI, preparation and broker use `initialPlanIssues`; checking is repeated before handing credentials to the Runner. JSON and tfvars remain bound to the same Git revision and unchanged export hash. Legacy documents remain supported.

Organization-tenant blocks still apply. The older initial-provisioning plan uses empty state. In the new platform path, existing state is used exclusively through the checked backend binding; missing or contradictory bindings must not trigger a silent restart with empty state. Extended execution: [#89](https://github.com/stackitcloud/stackit-landing-zone/issues/89).

<a id="ablauf-und-grenzen"></a>
## Workflow and limitations

**Private Kubernetes APIs:** The current CF Runner has no demonstrated access to customer SNAs. A successful STACKIT access test does not demonstrate this network path. Even Plan/Refresh with Kubernetes/Helm providers can need it. Two-stage execution from [#37](https://github.com/stackitcloud/stackit-landing-zone/issues/37) remains open and is implemented separately. Requirements for execution guards when extending the existing standalone contract are in the [limitations register](accelerator-limitations.md#private-kubernetes-api-ausführungsgrenze).

- POST `/api/v1/plans` requires session, exact Origin, CSRF token and `confirmNewDeployment: true`. Only one's own preparation with one's own stored credential and admin/deployer role is accepted.
- GitHub fork access, recorded head and generated tfvars export are checked again with the GitHub user token. A changed fork head requires new preparation; another version is not silently adopted.
- SQL 004/005 persists jobs with Forced RLS, preparation, status, engine/provider lock version and CF droplet reference. One active job per user/tenant, at most 20 starts in 24 hours; list shows the latest 100.
- Dispatcher manages exclusively the separate organization `lzc-dev-runners`, space `plans`, SSH disabled. For every job, it creates an app without route/service bindings and copies the checked Runner droplet. CF manager credentials remain in the trusted API backend/release.
- Runner receives three app variables: job ID, fixed broker URL, random 256-bit ticket. Only its hash is stored in PostgreSQL. Validity at most 25 minutes. A narrowly scoped SECURITY-DEFINER function resolves the ticket to exactly one active job; owner/tenant RLS and role checking apply afterwards.
- Inputs are issued once, after renewed role, profile, version and organization checking. Other profiles or tenants cannot be selected. Terraform subprocesses receive an explicit environment without the broker ticket.
- Fixed Accelerator commit `a256f6896d11134fdc351786f1be5eba4e56b2e2`, OpenTofu 1.12.6, provider-lock SHA-256 `a52433c424472d6e618caa3a94579bbcd19b60b759d053cf0d5caf9ac6872888`. CI builds only upstream code of this commit and a Linux provider mirror.
- OpenTofu 1.12.6 does not export Terraform's `complete` field in saved-plan JSON 1.2. For this exact format, the worker may confirm completeness only after checking the pinned engine and its fixed complete Plan command without targeting. The summary parser requires this explicit engine context; missing context, unknown versions/formats or deferred metadata remain `not-reported`, a reported partial plan remains `incomplete`. Error status, open/failed checks and all artifact/state/approval bindings continue to block Apply. Previously saved summaries are not rewritten.
- Direct commands in `deploy/runner/run-plan.sh`: init with readonly lock, validate, plan with detailed exit code and show. No freely selectable command. The new platform path may execute Apply only with the approved saved plan.
- Result projection contains only counts, status and fixed error codes; no addresses, attribute values, output names, raw diagnostics or secrets. Even values not marked sensitive are not exported into this summary. Separately, under **OpenTofu output**, Runner shows the authorized Plan owner normal CLI text: live logs from the private active job or `tofu show -no-color` of the exactly hash/package-bound, encrypted saved plan artifact. Session, deployment role and owner/tenant RLS are checked before every access; responses are `no-store`. Resource addresses and normal attribute values are visible there; sensitive values remain masked by OpenTofu. Known credential fields are additionally removed from live logs. Plan binary and `show -json` remain server-side. No new cloud Plan, Apply or backend init runs; inspection uses only backend-free init and show without inherited secrets. Apply expiry remains independent of the read-only display as long as the encrypted artifact exists.
- Active platform jobs open an NDJSON live channel at `GET /api/v1/plans/:id/output` with `Accept: application/x-ndjson`. JSON snapshots remain for history and existing clients. Worker reads complete log lines every 500 ms and transmits only changed, redacted transcripts. After encrypted commit, the API notifies its local subscribers; other API instances recheck within one second at the latest. Unchanged output creates only a heartbeat, not a new transcript. Session, workspace, deployment role and ownership are rechecked during the connection, not only at opening. Connections end after at most 35 seconds and reopen if the job is still active. Collapse, navigation and logout abort them. Per owner/tenant, each API instance permits at most eight connections; slow readers cause backpressure rather than unbounded queues.
- Plan uses OpenTofu's native `-json` UI events for actual progress messages, even before the completed diff exists. Only human-readable messages of the supported UI protocol are projected; raw events, metadata and output values are not sent to the browser. Incomplete lines are withheld; invalid events receive a visible fixed error notice. Afterwards `tofu show -no-color plan.bin` adds the complete normal plan text. Init, Validate, Apply and migration retain native CLI output. No estimated percentages: if OpenTofu produces no message during an operation, phase and elapsed time remain visible.
- During the run and before the terminal result, worker saves the redacted CLI transcript of Init/Validate/Plan/Apply/migration through `POST /api/runner/output`. The job-specific ticket must be valid and input already claimed; text may be updated until completion, then is frozen. Migration 020 creates private output columns under existing owner/tenant RLS. Broker encrypts at most 2 MiB with AEAD and job-specific AAD. Success and failure output remains readable after cleanup and reload without a running Runner. Truncation is marked. A hard process abort or failed upload can still lose historical output; best-effort saving neither triggers an Apply retry nor replaces the durable state-recovery receipt. Apply evidence shows the exact plan, SHA-256, target organization, job's state backend and completion time. An incompatible native Runner package blocks Apply before dispatch; a new Plan with renewed review and approval is required.
- Task: 1 GiB RAM, 4 GiB disk, 18-minute engine deadline, bounded private files. SQL deadline: 25 minutes. Maintenance every 30 seconds, cleanup after at least 30 seconds in terminal status. Jobs are cleaned up even after API restart. CF/network errors can delay cleanup; ticket expiry remains independent.
- No automatic dispatch retry. Process loss before start leads to cancellation/expiry rather than silent re-execution. No general queue scheduler or durable Runner heartbeat monitoring yet. The new platform path stores plan artifacts encrypted and binds them to source, engine and state version. CF quotas additionally limit overall capacity.
- Preparations with Plan evidence are not deleted. Archiving and metadata retention periods are a subsequent step.

<a id="state-lebenszyklus-gemäß-lza"></a>
## State lifecycle according to LZA

User decision: adopt existing [LZA bootstrap](https://github.com/stackitcloud/stackit-landing-zone/blob/main/docs/getting-started.md). Stored access is the bootstrap service account; project and account are not recreated. A Plan creates neither management project nor bucket. In the new platform path, the durable encrypted HTTP backend serves only bootstrap, not as a permanent replacement for customer S3 state.

At the separately approved first Apply, the management module creates the customer state bucket with credentials. Afterwards Runner migrates with `tofu init -migrate-state`; the API confirms migration only after comparing state hash and remote version/ETag and bound state version. Only then is the HTTP primary state removed. The verified management service account is used subsequently. The S3 backend uses `use_lockfile = true`. Application instances each receive their own keys `applications/<tenant-id>/<instance-id>/terraform.tfstate`; platform, Application and Configurator infrastructure states remain separate.

Legacy state mappings are blocked with `legacy_state_migration_required` and require explicit mapping/migration, not new empty state. For `state_failed` or unconfirmed migration, explicit state reconciliation is required before resumption; a completed S3 copy can be confirmed without another Apply as described below. Other recovery cases still need a protected export. Runner transmits checked, encrypted recovery evidence and removes local error states only after matching durable receipt confirmation. This does not guarantee automatic complete restoration after every hard Runner loss; reconciliation and operational recovery remain necessary. The independent EU01 test found conditional S3 writes ineffective; see the linked State coordination contract. No customer Apply was executed in this implementation.

<a id="konfiguration-nach-fehlgeschlagenem-bootstrap-apply-korrigieren"></a>
## Correcting configuration after a failed bootstrap Apply

Migration `034_platform_reconciliation.sql` adds explicit, audited UI reconciliation. In the Apply view, only **Check checkpoint** reads the encrypted bootstrap checkpoint of one's own failed Apply. The response contains only state version, SHA256, serial, lock/migration status and resource counts by type; no attributes, outputs or raw states.

**Allow replanning** requires separate confirmation to preserve state unchanged. The API rechecks the displayed version and checksum in a transaction. Only an already started Apply regularly terminated with `apply_failed`, with readable bootstrap checkpoint, positive state version, no held lock, open migration or separate recovery state, is eligible. Immutable tenant/owner-bound audit evidence binds Apply, real session, state key, version and checksum. Concurrent identical confirmations create only one record. The run is completed as failed; state, version, lock and backend remain unchanged. No cloud access or automatic Plan/Apply occurs.

The user can then save the corrected configuration and start a new Plan directly from it against the same existing state. Apply again requires separate review and approval of the new saved plan. The old plan remains consumed. If the checkpoint has changed meanwhile, a new check is required. Ambiguous Runner aborts, unverifiable migrations and separate recovery states remain blocked and need separate operational reconciliation. No automatic unblocking, state deletion, import or Destroy action. The migration must be enabled before using the new API.

### Replanning after a failed Apply using S3

A completed bootstrap migration retains `pending_backend_id` as evidence. When it matches the active backend and bootstrap ciphertext has been removed, it is a completed migration, not an open migration. A different pending backend or retained bootstrap State remains blocked.

After a reported S3 `apply_failed`, background maintenance stops the exact verified
Runner after a short completion grace period. The app remains stopped for inspection;
normal cleanup follows reconciliation. This neither reconciles the run nor changes
State. Timeouts, ambiguous failures, separate recovery State and open migrations are
excluded. A maintenance timestamp only avoids repeated stop requests; checkpoint and
confirmation always independently verify current CF app, task and process status.

For an existing S3 backend, recovery inspects the registered remote State rather
than a bootstrap checkpoint. Only the owner of a reported `apply_failed` run may
confirm replanning. The exact Runner must be stopped or already cleaned; local
locks, pending migrations and separate recovery states prevent reconciliation.
The S3 lock is checked before and after each read. The response contains only
resource counts, serial, State version, content hash and remote object identity.

Confirmation rechecks the version, hash and object identity with a second unlocked
read. A changed object invalidates confirmation. The transaction records immutable
evidence, updates the local remote identity and version when necessary, and marks
the run failed. It does not modify S3, restore State, unlock anything, start a Runner
or repeat Apply. A fresh Plan against the same configuration and State is required.
Ambiguous interruptions remain blocked. Independent external writers remain outside
the application's serialization boundary.

### Globally unique bucket names

Object Storage bucket names are STACKIT-wide. `bucket_naming = "project-id"` is
the default for management and workload buckets. Names include the complete owning
project UUID and a purpose suffix (`default`, `tfstate`, `audit-logs` where used).
Only the readable prefix is truncated to keep names within 63 characters.

Before upgrading an installation that already owns legacy-named buckets, explicitly
set `bucket_naming = "legacy"` in the root (or child module). Otherwise OpenTofu
will plan replacements; this change does not migrate bucket contents or backend
configuration. Keep existing state and review the full Plan. A partial bootstrap
with no bucket instances can use the new default with its existing project ID.
Configurator execution additionally requires a reviewed Runner pin containing
this native contract; a source change alone does not update a hosted Runner.
See [the tracked naming defect](https://github.com/stackitcloud/stackit-landing-zone/issues/127).

### Multiple errors during a partial bootstrap Apply

Independent branches can fail after other resources were created. Keep the same
configuration identity and bootstrap checkpoint. Check the checkpoint before
allowing replanning; do not repeat the consumed saved plan or confirm a new empty
deployment. After corrections, inspect the new plan for unexpected replacement
or deletion before separately approving Apply.

A Monitoring service plan cannot accept logs/traces retention. Omit these fields
or explicitly set them to null; the root and management module preserve null and
reject explicit Monitoring overrides before Apply. Other plans use their service
defaults when these values are omitted; existing explicit retention is preserved.

An Object Storage `bucket.name_conflict` is not proof that a bucket belongs to
this deployment. Compare the checkpoint with an authorized lookup in the exact
management project before considering import or a targeted naming correction.
Do not change `company_code` to resolve it: that affects many existing resources.
A sensitive HA provisioner can hide its error output; resource creation alone
proves neither appliance authentication nor completed HA configuration.

<a id="erfolgreichen-apply-mit-offener-s3-bestaetigung-abschliessen"></a>
### Completing a successful Apply with pending S3 confirmation

OpenTofu 1.12.6 uses a new lineage and serial 1 for HTTP-to-S3 migration. This is reproduced with the real pinned Runner binary and exclusively synthetic local HTTP/S3 endpoints, even after multiple writes to source state. The former requirement for identical overall hash, lineage and serial rejected this successful copy. Besides an exact full copy, `migrationStateMatches` accepts only this demonstrated transformation: source version 1.12.6, new lineage, target serial 1 and otherwise exactly identical canonical state content. Resources, attributes, outputs, format, version and all other fields remain fully checked. Only ordering of the top-level `check_results` list is normalized in the pinned native migration comparison. All complete check entries, including nested content and duplicate entries, are retained; nothing is removed or reduced to successful status values. This ordering change is reproduced with real OpenTofu validations. Global state hashes, source backup evidence and other array orders remain unchanged. Changed check results or resources remain blocked. Unknown versions or arbitrary serial/content changes are not approved. The host binary must not be assumed to be the Runner version; the native test uses `LZC_NATIVE_TOFU_BINARY` and checks the real version.

For a regularly terminated `state_failed` with a bound open migration, **Check checkpoint** reads encrypted bootstrap state and already registered S3 state on explicit click. Only aggregated metadata is shown, including S3 check status, serial and the boolean indicating whether lineage was retained. Without lock, separate recovery or differing content, users can **Confirm backend migration** themselves.

This confirmation binds source version, source SHA and exact remote object version. All evidence is rechecked before completion. In the same transaction, the existing CAS backend switch, immutable audit evidence and completion of Apply as `succeeded` take place. Only after successful S3 reconciliation is temporary bootstrap primary state removed. Identical concurrent confirmations are idempotent. This starts no Runner, Apply, S3 write, import, unlock or Destroy. If check status changes, bootstrap backup and recovery block are retained. No new schema migration is required.

<a id="lokale-aktivierung-am-2026-10-06"></a>
### Local activation on 2026-10-06

After explicit approval, the running customer DB was privately backed up, the full dump restored in a separate loopback-bound PostgreSQL 17 instance and upgraded there to migration 034 with the real migrator. Row counts and hashes of all 32 existing tables in `lzc` and `lzc_auth` remained unchanged. Only then was the API restarted with no running customer jobs. The same comparison also passed after live migration.

The live DB now contains migrations 001 through 034; the new audit table is empty and has enforced RLS. The failed Apply remains `recovery_required`. The previous immutable platform Runner package remains active; Application execution remains explicitly disabled. API and UI proxy answer health checks with 200, new checkpoint/approval routes without login with 401 and disabled Application Runner with 404. The UI serves the qualified current build. The temporary restore instance and its own volume were removed; private dump and hash evidence remain for recovery.

This activation checked only backup, schema, data preservation and access guards. The customer checkpoint was neither decrypted nor approved. The real checkpoint check and confirmation are performed by the user in their authenticated UI. No cloud Plan/Apply was started.

<a id="aktivierung-des-s3-abschluss-fixes-am-2026-10-06"></a>
### Activation of the S3 completion fix on 2026-10-06

After the user reported successful Apply and `init -migrate-state`, current DB state was privately backed up again. No platform or Application jobs were running before the code-only restart. Row counts and hashes of all 33 existing tables, now including recovery evidence, remained unchanged after restart. Migrations 001 through 034, bound native platform package and disabled Application execution remain. API and UI proxy `/healthz` return 200; checkpoint/approval routes without login 401 and disabled Application Runner 404.

The current build passes the canonical gate with 376 unit tests and all 42 isolated PostgreSQL broker cases, 16 backend tests including real local OpenTofu 1.12.6 migration and 12 affected desktop/mobile browser cases. Browser and broker cases use controlled test data; they do not demonstrate successful S3 reconciliation of the customer run. This was neither read nor confirmed during activation and remains an explicit UI step for the user. No customer Apply was repeated.

<a id="nachgewiesene-check-reihenfolge-und-korrektur-am-2026-10-06"></a>
### Demonstrated check ordering and correction on 2026-10-06

After explicit approval, exactly the open migration case was decrypted locally and its bound S3 state compared read-only. Only masked structural paths and equality/count metadata were output, no values, keys or raw states. All 36 complete check entries were equal but differently ordered; resources, attributes and outputs were identical. The corrected comparison also passes for this state. The previous comparison was reproduced as a failing native regression case with 24 real local OpenTofu validations.

After a fresh private backup and zero active jobs, only the API was restarted with unchanged platform package. All 30 non-authentication tables, particularly states, backends, plans, artifacts and recovery evidence, remained unchanged. In parallel, an additional session and changes to identity/access metadata were observed; these three tables are therefore not reported as unchanged and were not reset. No schema migration or S3 write was performed; actual backend confirmation remains a separate user UI step. The gate passes with 387 unit tests, 27 backend tests including native migration and all 42 isolated PostgreSQL broker cases.

<a id="portabler-github-export"></a>
## Portable GitHub export

Export atomically writes `landing-zone.json`, `landing-zone.tfvars` and a short CLI guide under `src/config/custom/<configuration-id>/`. For server-verified S3 binding, it adds `backend.tf.json`: complete standard Terraform backend configuration without AWS/SA keys or state file. Only `backend_not_found` allows a new bootstrap export without backend; service and permission errors abort saving. An existing backend file must exactly match the deterministic Git blob hash of the checked descriptor. Otherwise `backend_configuration_changed` applies; if binding is absent, `backend_configuration_missing` applies instead of metadata loss.

At first DB-to-GitHub export, configuration ID is retained. An already opened Git configuration keeps its own ID. For a differing source ID, the server exports the bound descriptor without alias or state mutation; new preparation must explicitly select the registered backend ID. For independent CLI operation: use checked Accelerator code, disable the original backend block in `src/backend.tf`, copy the exported backend file to `src/backend.tf.json` and retain exactly one active backend block. Load AWS access from management Secrets Manager into the environment according to LZA, then `tofu init` and `tofu plan -var-file=config/custom/<configuration-id>/landing-zone.tfvars`. Without S3 binding, first complete LZA bootstrap and verified state migration.

<a id="abnahme"></a>
## Acceptance

- [x] API: session/CSRF, strict input schema, initial-provisioning confirmation, personal GitHub token and no Apply endpoint tested.
- [x] PostgreSQL: foreign jobs, concurrent start, ticket replay, status ordering, expiry and targeted cleanup tested.
- [x] CF client: own app, fixed commands, only three job variables and no route.
- [x] Desktop/mobile: Plan start, running status, result after reload, no Apply.
- [x] Local real OpenTofu contract test without cloud access and without Apply.
- [x] Separate CF organization with manager created through platform IaC.
- [x] Runner space/roles successfully applied through runtime IaC.
- [x] Linux package, provider mirror and CF engine test successful.
- [x] Live app: check separate Runner without service bindings, invalid ticket must not execute a customer job; remove probe app.
- [ ] First personal customer Plan by the user.

<a id="live-abnahme-vom-2026-09-30"></a>
## Live acceptance on 2026-09-30

[Release 36727211809](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36727211809) for `b5686ef` successful: CF engine init/validate, database migrations, PostgreSQL/Secrets Manager connections, separate probe app and public route. Runner management identity has no access to the Configurator app; probe app without routes or service bindings. A random unregistered ticket caused a failed task. This is an infrastructure/isolation probe, not yet a successful personal customer Plan.

Measured from dispatch to task creation: **3.907 ms**; to observed task completion: **12.244 ms**. A single value, not a latency guarantee. The probe uses the prestaged template, not `cf push` per job. Regular job execution additionally includes input/access checking and OpenTofu runtime. No customer Apply.

<a id="quellen"></a>
## Sources

[OpenTofu JSON format](https://opentofu.org/docs/internals/json-format/),
[Plan exit codes](https://opentofu.org/docs/cli/commands/plan/),
[CF V3 droplet copy](https://v3-apidocs.cloudfoundry.org/version/3.199.0/index.html#copy-a-droplet),
[CF V3 tasks](https://v3-apidocs.cloudfoundry.org/version/3.199.0/index.html#create-a-task).

<a id="release-des-v3-standalone-planpfads-2026-10-01"></a>
## Release of the v3 standalone Plan path (2026-10-01)

Commit `9aa3322`, [release 36849188406](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36849188406) and [validation 36849188417](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36849188417) successful. Locally 123 unit, 22 PostgreSQL and 38 browser checks; real OpenTofu Plan summary test and four native Application root contracts with 1.12.6. Database checking covers legacy/v3 and renewed broker blocking checks. Live app serves the new bundle, health 200 and anonymously protected APIs 401. This is neither personal customer Plan acceptance nor customer Apply.

<a id="governance-qualifikation-und-service-account-föderation-2026-10-01"></a>
## Governance qualification and service-account federation (2026-10-01)

Governance input approval is additionally checked with the actually used governance module: `npm run test:plan` calls separate `test-governance-contract.sh`. Source hashes bind checking to the Accelerator pin. OpenTofu 1.12.6 plans with mock providers in a cleaned environment, without cloud credentials or Apply. Checks cover organization roles `owner`/`organization.auditor`, folder roles `owner`/`auditor`, omission of duplicate folder assignments for organization owners, both parent variants and rejection of non-empty folder descriptions. This local qualification does not replace a Plan against the specific customer organization.

The reviewed source receipt is `app/integration/fixtures/governance/source.json`.
When updating the platform Runner pin, review the root and governance file hashes
against that exact commit and rerun all existing governance plans. Preserve the
strict revision/hash checks and role/ownership assertions. PR validation runs the
complete `npm run test:plan` flow, including this qualification; release builds
repeat it before packaging the isolated Runner.

**Service-account federation for CI/CD** is an optional editor component. It controls which external pipeline OIDC tokens may use the management service account; it is not user login to the Configurator. `issuer` is the trusted issuer, `aud` the token audience and `sub`, for example, the specific GitHub repository with branch. Conditions use comparison `equals` supported by the pinned provider; `aud` is required. The GitHub template limits `sub` to a specified branch and does not apply unchanged to jobs with GitHub environments.

The component sets up neither workflow nor token exchange and removes no existing keys. It is not required for the current Configurator Runner or a small initial-provisioning plan. Its execution remains blocked until separate Runner qualification; saving and editing configuration remain possible.

Source: [STACKIT Provider 0.114.0 – Service Account Federated Identity Provider](https://registry.terraform.io/providers/stackitcloud/stackit/0.114.0/docs/resources/service_account_federated_identity_provider).

<a id="release-nachweis"></a>
### Release evidence

- Source `64e33cb`, [release 36856248765](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36856248765) and [validation 36856248770](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36856248770) successful.
- Local: 140 unit tests, desktop/mobile browser checks including overflow checking, three governance mock plans and existing OpenTofu Plan/Application contract tests successful.
- Live: SPA and assets HTTP 200 (`index-CnPzJNzo.js`, `index-DoULK2fp.css`), `/healthz` HTTP 200, anonymous session HTTP 401. Release connection tests successful.
- No customer Apply, no acceptance of a real customer Plan and no merge to main.

<a id="begrenzte-plattform-credential-grants"></a>
## Limited platform credential grants

Implemented locally on 2026-10-05, not yet enabled in the running customer API: migration `025_plan_credential_grants.sql` creates a grant in the same transaction at explicit Plan start or existing explicit Apply approval. No general credential delegation and no automatic retrofitting of old waiting jobs.

Immutable evidence binds job, tenant, user, preparation, organization, credential profile, secret version, key ID, manifest hash and operation (`plan` or `apply`). Its validity ends no later than the job ticket or issuing session. It contains no keys or tokens. SQL checks binding to the real job and its preparation data; RLS limits access to the currently authorized deployment user who owns it.

Runner claims the grant once before technical credential checking or secret retrieval. Missing, expired, revoked or mismatching grants block this use. Before returning key, backend and, if applicable, saved plan, grant, expiry and initiating job are checked again. A failed claim is not reset; a new job requires new explicit approval. Concurrent input requests can receive credentials only once.

`POST /api/v1/plans/{id}/credential-grant/revoke` requires Origin, CSRF, current `x-lzc-tenant` and exclusively `{"confirmCredentialGrantRevocation":true}`. Repeated revocation returns the same evidence. Normal Plan cancellation also revokes an unused grant. Already claimed grants return `credential_grant_already_consumed`; credentials already transferred cannot be retrieved from a Runner. Running worker, cloud IAM key rotation and recovery must be handled separately in such an incident. Ticket-bound result/recovery endpoints remain unchanged and are not another credential issuance.

This boundary limits credential retrieval, not cloud IAM permissions of the key or an already running operation. Least-privilege qualification, Application root/instance dispatch with own state and grant, and real two-organization/revocation acceptance remain #91/#93. This step gives AOs no access to platform credentials. 31 real isolated PostgreSQL broker/grant cases and the canonical overall check pass.

<a id="lokaler-application-runner-root-2026-10-05"></a>
## Local Application Runner root (2026-10-05)

The intermediate feature status is saved locally as `4ad9367`. The separate Application source pin is `4d15d7870afa323badd93559d8b37c5a8d138dcf`; backend, provider and version requirements are in separate files. The previous platform pin `a256f6896d11134fdc351786f1be5eba4e56b2e2` and already bound Runner packages remain unchanged.

With `LZC_LOCAL_RUNNER_PACKAGE=true` and `LZC_PACKAGE_APPLICATION_ROOT=true`, the build script additionally packages exclusively `src/application` and `src/modules/landing-zone` from the fixed Git pin as `application-src`. Use a new, not-yet-existing `LZC_RUNNER_PACKAGE_DIR`. Its own provider lock pins STACKIT 0.114.0 and time 0.14.1, with checked checksums for Darwin ARM64 and Linux AMD64. Its SHA-256 is `d40debbff204aee590c2a76d09f6ad3234643329b438fd5c6497de60687f6fa5`. Application packaging is deliberately blocked for production builds.

New worker modes `application-plan` and `application-apply` require the fixed Application pin/lock and strict binding of `tenantId` and `instanceId`. S3 key must be exactly `applications/<tenantId>/<instanceId>/terraform.tfstate`; lockfile is mandatory. Bootstrap/platform state and arbitrary root paths are rejected. Working directory retains the relative module path but is separate from the platform root. Apply uses only the saved plan, without replan or bootstrap migration. If recovery transfer fails, only the private Application recovery state and its directories are retained.

This is not yet Application broker dispatch or cloud IAM scope: `executionEnabled: false` remains. Instance jobs, own real locks, PE-authorized credential grants, expiry/revocation, quotas and explicit upgrades still need connecting. The new source pin needs explicit new template publication; stored versions/plans are not rebound. No active package was replaced and no customer operation started. Worker tests use a controlled engine, while package init/validate and native mock contract tests use real OpenTofu.

<a id="vorbereitete-application-jobs-und-grant-belege-2026-10-05"></a>
## Prepared Application jobs and grant evidence (2026-10-05)

The term source pin means a fixed Git commit ID of Accelerator Terraform code, not credentials or a personal PIN. New publications can explicitly set `acceleratorRevision` to qualified Application commit `4d15d7870afa323badd93559d8b37c5a8d138dcf`. This creates a new immutable template version; the previous default and all old versions remain unchanged. Other commits are rejected. API pin selection is not yet connected as an additional UI publication step.

Migration 026 stores jobs with status `prepared` and SQL-derived grant evidence. `POST /api/v1/applications/instances/{id}/jobs` requires exactly `{"idempotencyKey":"<uuid>","confirmPlan":true}`. Session, current tenant, Origin and CSRF are checked; role, verified requester identity, ownership, version/policy and compiler inputs are reread from stored records. Only the qualified Application source revision is accepted. A transactional lock serializes the idempotency key. Repetition returns the same valid job; an expired or revoked grant is not renewed by retry. A fresh job needs a new key and renewed explicit confirmation.

The SQL trigger checks real session, verified organization, current PE membership of the contract approver and current requester identity. It derives organization, profile/secret version/key ID, requester, instance, template/contract version, source revision, compiler hash, operation and state key. Expiry is bounded by real session, human token and at most 25 minutes. The app role may not insert grants directly or change bindings; tenant/owner RLS and immutable evidence remain enforced.

`POST /api/v1/applications/jobs/{id}/credential-grant/revoke` requires exactly `{"confirmCredentialGrantRevocation":true}` with the same HTTP boundaries. Requester or contract-approving current PE may revoke within the tenant. Repetition returns the same timestamped evidence; revocation cannot be reset.

The job response contains only ID, instance, status and expiry plus `executionEnabled:false` and `cloudPlanExecuted:false`. No credentials, ticket or Runner start. Grant evidence is not yet one-time credential handover, state file or cloud operation. One-time issuance under renewed authority/profile checking and real instance-bound S3 state/lock access must be further integrated before dispatch.

<a id="explizite-application-backend-freigabe-2026-10-05"></a>
## Explicit Application backend approval (2026-10-05)

Migration 027 adds immutable backend evidence for a valid prepared Application job. `POST /api/v1/applications/jobs/{id}/backend-approval` requires exactly `{"stateBackendId":"<uuid>","confirmBackendApproval":true}` with session/Origin/CSRF/tenant checking. Only the current PE who approved the platform contract may confirm. SQL rechecks job and grant expiry, revocation, requester session, memberships, organization and both current human identities. The backend record must belong to the same tenant.

The S3 descriptor is derived from the registered backend; its key must be `applications/<tenantId>/<instanceId>/terraform.tfstate`, lockfile remains mandatory. Approval session and backend binding are immutable. Lifetime is the minimum of grant, real PE session and PE identity. Concurrent identical approvals are idempotent; backend switch returns 409. Expired or no-longer-active approval sessions are not renewed even with a new session.

The response contains only job/backend ID, state key, expiry and `executionEnabled:false`. AO can read non-secret evidence, but still no backend credentials. The SQL function reads neither credentials nor real S3 state. The API validates the saved descriptor using the existing S3 contract. Approval evidence replaces neither one-time credential issuance, real S3 access/locking checks, Runner ticket nor cloud Plan/Apply.

<a id="interner-einmaliger-application-claim-2026-10-05"></a>
## Internal one-time Application claim (2026-10-05)

Migration 028 provides the atomic consumption stage. Internal `claimJobGrant` requires the actual still-valid PE backend approval session, not a reconstructed PE identity from the AO call. SQL rechecks all backend/grant authority boundaries and locks the grant row before creating immutable claim evidence. Two concurrent claims produce one success and one conflict. Another real session of the same PE may not take over the claim.

Claim and revocation serialize the same row; only one can succeed. After consumption, no revocation claiming credential retrieval is confirmed; 409 is returned instead. Retrying original job preparation returns no false `prepared` evidence. The app role may neither write claims directly nor reset or delete them.

No browser/Runner endpoint for this method is registered. It returns only job ID, claim time and expiry; no credentials, ticket or Runner start. Subsequent technical profile/version/key checking, secure secret issuance, final authority check and ticket-bound dispatch integration remain necessary. Internal claim alone activates no execution.

<a id="guided-application-state-recovery"></a>

## Guided Application State recovery

Migration `070` adds tenant-isolated requests, single-use tasks, immutable write
intents and receipts. The existing interrupted-Apply receipt remains required.
Migrations `071`/`072` add explicit lost-secret revocation and original-owner
self-service. The original owner or contract approver reviews with a real current
session and verified STACKIT identity. Old Apply grants/tickets must expire. A request is neither an
Apply grant nor permission to mutate State. Normal job insertion and recovery
use the same instance lock; active recovery blocks other jobs for that order.

Authenticated UI endpoints under `/api/v1/applications` request an assessment
(`jobs/{id}/state-recovery`) and assess, commit or inspect a proposal
(`state-recoveries/{id}/{assess|commit|inspect}`). Public views never contain State,
cloud key material, native plan JSON or backend credentials. No caller-supplied
import address, resource ID, command or uploaded State is executed. Addresses
and IDs come only from the server's versioned catalogue and complete read-only
inventories of the bound project. Unknown list envelopes, denied service reads,
ambiguous resources and unapproved missing-private-material recovery fail closed.

The application-only CF dispatcher creates a route-free `lzc-recovery-{taskId}`
copy of the pinned Runner droplet. `state-recovery-main.js` uses separate
`/api/application-state-recovery/{input,fence,result}` broker endpoints, a
single-use opaque ticket and immutable source binding. Each task holds an
immutable encrypted input snapshot. Proposal preparation removes the S3 backend
before native init/import/Plan and receives no S3 credentials. It preserves all
original resource instances/private fields, lineage and original root outputs
in the local imported candidate; ordinary replanning recomputes outputs later.
The diagnostic preview permits only creates and no-ops. Compressed artifacts
have independent size limits and plaintext checksums; originals and candidates
are encrypted at rest.

Commit needs explicit human approval of both State hashes, exact orphan-lock
release and fresh planning. It rechecks the old Runner twice, original S3 State
and lock twice, source, credential version and cloud inventory. The worker
repeats native read-only preparation before requesting durable, once-only
`unlock` then `publish` intents. Only the approved orphan ID can be passed to
native `force-unlock`; `state push -lock-timeout=0s` never uses `-force` or
`-lock=false`. There is no infrastructure Apply/Destroy command. The API verifies
remote candidate semantics, non-regressing serial and a free lock before
atomically recording an immutable receipt and the existing fresh-Plan clearance.
State/lock publication and a lost HTTP response are never automatically replayed. Local import/removal serials are normalized to one remote successor (`original + 1`) before approval. The server rejects an inflated candidate. Native push acquires its lock and refreshes the destination before comparing snapshots, so an intervening legitimate writer at the same or a higher serial is rejected instead of being outranked by multiple local imports. The native contract suite injects such a writer on lock acquisition against a local S3 server and checks that its State is never overwritten.

A fresh reviewer session can inspect an uncertain result. Tasks which never
released input are durably revoked before cleanup. Otherwise the exact recovery
Runner must independently be stopped. Matching published State and a free lock
can complete the receipt without repeating writes; any other result stays
unresolved. Temporary workspaces are removed on exit, deterministic CF app
cleanup follows persisted completion, and expired tickets cannot release input.

The source-bound adoption catalogue covers the managed resource types of the
pinned Application root, including Corporate routing, custom roles, buckets,
credential groups, Secrets Manager and Observability. Project discovery uses a
bounded, fully paginated scan of the exact target folder if the project has not
reached State yet. Application labels, scope, exact identities and native preview
must agree; unrelated SNA tables cannot be adopted. New orderable resource types
must have a recovery strategy in the catalogue; CI compares it with native source.
The deterministic matrix covers all 8,192 retained/missing subsets of the thirteen
importable resource instances in the full Corporate fixture, without provisioning
or interrupting a job per resource.

Missing private automation-key/S3-credential material produces a reviewed
revocation manifest, not invented secrets or an empty import. An additional
checkbox and exact manifest in the commit request authorize each targeted revoke.
The broker records a durable single-use `revoke:<identity-hash>` intent before its
fixed-endpoint DELETE, without retries. Subsequent fences require independent
absence of all approved keys and otherwise identical inventory. Only then may
unlock/publication begin. Fully stored credentials remain unchanged. ID-only entries without usable private material can be removed from the protected local candidate only through the same reviewed manifest and native local `state rm`; proof rejects removal of a complete credential or any other State entry. Replacement
is a separate fresh ordinary Plan/Apply. A stopped task which has not acquired an
unlock/publication intent can be abandoned only after independently proving the
original State/lock and allowed inventory delta. Native writes remain non-replayed.

The original order owner may assess, approve and inspect using the unrevoked
original platform execution delegation, a fresh verified matching identity and
membership. Credential access stays internal and bound to that delegation.
Separate SQL contexts keep the manual operator-attestation API unchanged; the
new clearance function requires a committed immutable guided-recovery receipt.
Foreign orders/tenants, removed membership and revoked/changed delegation fail
closed. The original approving Platform Owner retains access.

[Issue #157](https://github.com/stackitcloud/stackit-landing-zone/issues/157)
tracks that acceptance. Local-backend intermediate-State persistence remains
[Issue #140](https://github.com/stackitcloud/stackit-landing-zone/issues/140).

## CF execution app retention

Completed platform runners are deleted no earlier than 30 seconds after durable
completion by the next 30-second maintenance pass. The warm pool is maintained every
five seconds; exactly bound completed Application runners are retired and replenished
as needed. These deletions concern CF apps, not job history or infrastructure State.

A supplementary API sweep checks at most 50 apps in the configured Runner space each
minute and continues from the next page on the following pass. Stopped
`lzc-plan-<UUID>` and `lzc-warm-<UUID>` apps become eligible at an app age of 24 hours.
The database must confirm a finished, expired job or retired slot. Active/uncertain
jobs, active recovery and valid tickets protect the app. A reconciled Application
interruption needs a recorded recovery-replan clearance. Unassociated apps are deleted
only with the ownership label set at creation for this Configurator origin. Unlabelled,
unassociated legacy apps require operator reconciliation; a name alone is not ownership.

Immediately before DELETE, the sweeper rechecks exact identity/space, stopped state,
absence of routes/service bindings, terminal tasks/processes and database eligibility.
Incomplete or unavailable checks prevent deletion. Success creates a separate cleanup
receipt. The template and recovery apps are excluded. Failures log the non-secret
`runner_retention_failed` event; subsequent passes retry cleanup.

The `runner_retention` log summary contains only scanned, deleted, protected and
unassociated counts, allowing operators to detect unresolved legacy accumulation.

Reconciled warm-runner interruptions also retire through the normal pool, even if CF
still desires STARTED after process exit. Retirement requires the existing valid
recovery-replan clearance, expired runner tickets and no active guided recovery.
A clearance invalidated by a later separate recovery State protects the app again.

Before DELETE, a scoped intent is stored durably. If CF has only accepted the request
when the immediate absence check ends, a later maintenance pass confirms the same app
GUID is absent and atomically stores its receipt. Pending confirmations survive API
restarts, rotate fairly in batches of 50 and never issue DELETE by themselves. Apps
that still exist are subject to all normal eligibility and CF checks before any retry.

### Runner startup failures

If an Application Plan or Apply remains at **Starting**, use **Check runner
startup** in that job. The check verifies the exact runner app, execution source
and terminal task/process state twice. It closes the job only when its execution
ticket was never consumed, no credential claim or worker report exists, and a
final database transaction confirms the same binding. The unused job grant is
revoked and an immutable startup-failure receipt is stored. The Application Owner
can then create a fresh Plan for the same order; the old Apply is not replayed.
Infrastructure, remote State and State locks are not modified. A running runner,
an unavailable observation or any evidence of execution leaves the job blocked;
an interrupted Apply that already began uses the existing Recovery procedure.

[Database state serialization and S3 locking limits](../../docs/state-locking.md).

## Deployment runtime retention

A deployment keeps the qualified runtime of its first claimed writer. Its
OpenTofu executable, provider lock file, Accelerator source and firewall image
remain bound to that deployment for later plans, drift checks and retirement.
A new release supplies the default runtime for new deployments. It does not
silently upgrade an existing State. An unexecuted plan can be replaced by a new
plan; an already claimed writer retains its recorded runtime even if execution
fails and needs reconciliation.

Each runner template has an immutable fingerprinted name and a qualified current
droplet. Release deployment preserves the previous API's inspection packages
before staging any component. The deployment downloads that API droplet through
the authenticated CF control plane, verifies its SHA-256, extracts only inspection
inputs and checks their runtime identities. API credentials, application data
and job directories are not copied. The resulting `retained-runners.json`
catalogue contains template/droplet IDs, inspection identities, engine version
and integrity hashes. It contains no customer credentials or State.

The API uses the matching retained package for saved-plan inspection and the
isolated runner executes the matching retained CF droplet. An unavailable or
mismatched runtime blocks that operation; it never falls back to the newest
engine. Reusing an identical qualified runner does not create another runtime.
Historical templates and inspection packages must remain available while any
deployment or recoverable writer refers to them. A retention capture failure
stops deployment before staging. Capacity is bounded to 32 packages; reaching
that boundary requires an operator review of referenced deployments rather than
automatic deletion. The API disk quota must accommodate retained packages.

The build records the capabilities of the current OpenTofu package. During deployment the pipeline verifies historical packages and signs the catalogue together with the Cloud Foundry runner space, templates and droplets. The staged API contains the verification key. The temporary signing key stays in the deployment job and is removed after signing.

At startup each Cloud Foundry API replica checks this signature and registers the supported versions without opening archives or starting OpenTofu. A missing or inconsistent binding prevents startup. The first request to inspect a saved plan prepares the matching package and verifies its fingerprint before running OpenTofu. Concurrent requests share package preparation only. A failure leaves other versions available and never selects a different engine.

Identical complete native inspection identities share one compressed inspection archive. Each executor keeps its original template and droplet IDs and its original captured source checksum. When a retained package exactly matches the current native package, the API uses that package after verifying the original identities, engine and image checksum. Conflicting identities or archive checksums stop startup.

Read-only saved-plan inspection copies configuration and uses the qualified provider mirror; it does not duplicate the large firewall image into its temporary work directory. The complete original package, including its image, remains fingerprint-verified. This keeps plan inspection within the API disk quota while preserving the original native runtime.

Historical packages use XZ compression. Existing Gzip archives remain readable. The pipeline restores each XZ archive with the new release as the source for shared files. It reuses the archive only when the referenced files match, native verification succeeds and the copied archive has the expected SHA-256 digest. Changed dependencies require rebuilding the affected archive. Historical firewall images are downloaded once per digest in the temporary deployment directory and shared through hard links. Each package retains its own fingerprint check.

Cloud Foundry assembles the uploaded package from new and cached files. The pipeline retrieves the assembled ZIP in up to four concurrent ranges when supported and checks the full file inventory before staging.

### Engine compatibility acceptance

New deployments use the qualified release engine, OpenTofu 1.12.6. A historical
1.12.5 platform deployment can use its original verified package; selecting an
older engine is not an end-user setting. The API records the selected package's
actual engine in the Plan and carries it unchanged into Apply. A saved-plan
engine mismatch is rejected before dispatch. Retention reads the engine from the
verified original binary instead of labelling every package with the current
release version. Package fingerprints and the original writer binding remain
mandatory; an allowed version alone never authorizes a different package.

The native compatibility check runs real 1.12.5 and 1.12.6 binaries through Plan,
Apply, a no-change Plan and Destroy using disposable builtin resources. It also
requires each engine to reject the other engine's saved plan. This provider-free
check complements the PostgreSQL broker tests; it does not replace cloud or
firewall acceptance. Run it with verified binaries:

```sh
node landing-zone-configurator/tools/runtime-qualification/engines.mjs /path/to/tofu-1.12.5 /path/to/tofu-1.12.6
```
