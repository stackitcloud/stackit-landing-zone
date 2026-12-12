# CF application release

[English](README.md) | [Deutsch](README.de.md)

`.github/workflows/configurator-release.yml` builds and tests the application,
packages production dependencies and the checksum-pinned Node 24.23.0 Linux runtime,
and deploys the same archive with explicit `cf` CLI commands. The CF node buildpack
currently offers an older Node version, so the application and runner use the
repository's final binary/image buildpack, pinned to the exact approved release
commit. Its CF entrypoints live in the repository's `bin` directory; finalization
uses the already packaged Node runtime, not a platform-selected Node version.
The migration-only application retains `binary_buildpack`.
Update the version and checksum together when upgrading Node. The CF stack remains
platform-maintained (`cflinuxfs4`).

## UI and API on Cloud Foundry

The public hostname stays the same. Cloud Foundry sends `/api`, `/auth` and `/healthz` to `landing-zone-configurator`. The root route and `/ui-healthz` belong to `landing-zone-configurator-ui`. The UI package contains the browser build, a static file server and the pinned Node runtime. Only the API has database, identity provider, mail and Runner settings. Sessions, callbacks and streamed responses use the existing origin.

| Release environment variable | Dev default | Prod default |
| --- | ---: | ---: |
| `LZC_UI_MIN_INSTANCES` | 1 | 2 |
| `LZC_UI_MAX_INSTANCES` | 4 | 6 |
| `LZC_API_MIN_INSTANCES` | 1 | 3 |
| `LZC_API_MAX_INSTANCES` | 4 | 6 |

Set these GitHub environment variables on `lzc-dev-release` or `lzc-prod-release`. A full release reconciles both policies. Min and max must be positive integers, max must cover min, and production requires at least two replicas of each app. Allow org and space quota for both maxima and a spare instance during rolling deployment. The Runner pool has its own sizing.

Each app binds its own STACKIT App AutoScaler instance in the application space. Its CPU policy adds one instance after two minutes at or above 70% and removes one after five minutes below 25%. A release preserves the existing instance count within the configured range. The deployment identity needs access to the `autoscaler-free-plan`. [STACKIT App AutoScaler](https://docs.stackit.cloud/products/runtime/cloud-foundry/how-tos/use-the-app-autoscaler/)

**First deployment.** Run a full release with `ui_only=false`. The workflow stages the API, runs migrations and qualifies the Runner before switching the public UI route. It checks UI readiness and maps the authentication and API routes before detaching the root from the original application. Inspect `cf routes`, both applications and the two autoscaler bindings if a step fails. A full rerun reconciles a partial switch.

Rolling activation waits for every required replica. Its controller budget follows the configured minimum replica count (15 minutes per API replica or 3 minutes per UI replica, plus 5 minutes, with a 20-minute floor and 60-minute cap). The default production API with three replicas has a 50-minute budget. Successful deployments continue immediately; this does not change application startup health checks, readiness checks or the one-at-a-time replacement strategy.

On subsequent full releases, Cloud Foundry stages changed UI and API packages in parallel with migrations and Runner preparation. A failed lane prevents activation. The API is activated first, followed by a rolling switch to the prepared UI droplet. An identical UI package skips staging.

**Subsequent deployments.** For browser changes, select `ui_only=true`. The workflow compares the release with the last successfully deployed API revision. Only changes under `app/apps/web/src/` and release notes qualify. The selected UI release uses the usual artifact verification and environment approval. The API, migrations and Runner keep running. A full release reuses an identical running UI package. To roll back, promote a previous compatible split release through the full workflow. Returning to a pre-split architecture requires restoring the monolith before moving its root route back and removing the UI mapping.

## Manual development release in GitHub

No push or merge deploys the Configurator. Use the repository's **Actions**
page and select **Configurator Release**, then **Run workflow**:

1. Select branch **main**.
2. Leave **build_only** unchecked (`false`).
3. Leave **release_run_id** empty for a new release.
4. Set **runner_pool_size** to `1` for one prepared, one-shot Dev Runner, or `0`
   to disable/drain the pool. The default is `0`; valid values are `0`–`4`.
   Each reserve uses 1 GiB RAM and a 4 GiB disk budget, in addition to active jobs.
5. Select **release_mode=skip** (default) when new Assistant qualification is not
   needed; **qualified** additionally runs the repeated live suite. Both modes
   build/test the same packages and publish the protected source-bound buildpack tag.
6. When **deploy** waits for review, use **Review deployments** to approve
   **lzc-dev-release** with an authorized reviewer account.
7. Wait for the whole run to succeed, including Runner isolation, engine checks,
   database migrations, service connections and public route checks.
   With a warm pool, the release also checks one-shot handoff of a deliberately
   unauthorized job, removes that Runner and waits for its replacement to be ready.
   No customer Plan/Apply is performed. A failed pool check fails deployment;
   bounded warm dispatch/claim/replacement timings are retained, not raw logs.

The target is the existing development application, not a production environment.
Keep the selected `main` revision unchanged until tag publication completes:
a superseded branch HEAD is rejected rather than silently deploying another
revision. Do not add broader repository token permissions or manually create
tags during an ordinary new release.

For build now/deploy later, choose **skip** or **qualified** and check
**build_only**. Both modes package and publish the protected tag; only qualified
runs live Assistant checks. Later start a new manual run on `main`, use the same
mode, leave **build_only** unchecked and enter the original numeric build run ID
in **release_run_id**. This deploys the exact artifact without qualification,
rebuild or historical tag publication; the artifact must still be retained.

After a deployment-only failure, a new promotion can reuse the successful
skip/qualified build in the same way. Do not use **Re-run jobs**: release attempts
after the first are rejected. Inspect the actual failure before starting another
run; failures are retained and the workflow performs no automatic deployment
retry. Historical artifacts missing their buildpack tag need the explicit
operator backfill described below, not a protection bypass.

### Image staging and caching

Deployment jobs allow 180 minutes for an initial native-runtime maintenance
rollout across retained source versions. Each new immutable template completes
its native qualification before activation. Later deployments reuse a
qualification only when its app, droplet and template identity still match.
Build timeouts and the individual qualification checks remain unchanged. A
deployment-only retry reuses the successful immutable build through
`release_run_id`; it does not require another application build.

Hosted archives omit only the pinned `firewall-image.qcow2`; local Runner
archives remain self-contained. CI first qualifies the full image-backed package,
then extracts both thin archives, restores the image through the actual buildpack
entrypoint and verifies byte-for-byte Runner equality and the same package identity.
Each compressed CF archive must be smaller than 384 MiB. The release archive
stores the identical, byte-checked Node executable used by
the API and its Runner inspection copy only once through a tar hard link.
Extraction restores both paths with their original executable bytes.
After qualification, cleanup makes only directories inside the temporary staging tree writable,
without following symlinks. The original Runner/provider mirror stays unchanged.
Final deployment cleanup applies the same directory-only preparation to its
private workspace, including retained-runtime donors. Shared executable files
keep their bytes and permissions. Private input removal also runs when removal
of the privileged migration app fails; that failure still fails the job.

`prepare-release.mjs` binds `LZC_IMAGE_BUILDPACK` to
`lzc-image-buildpack-<approved-source-sha>`, including during promotion.
CF's Git buildpack loader uses `git clone -b`, so a bare commit SHA is not a
supported reference. After qualification/build, the manual release workflow's
isolated `publish_buildpack` job creates the lightweight tag at the approved
commit while it is still the selected branch's HEAD, including in
`build_only=true` runs. It first
verifies the active protection and reuses an existing tag only if it resolves
to exactly that commit. It never updates or deletes a tag.
The active repository ruleset **Protect LZC buildpack
tags** forbids updates and deletion in this namespace, with no bypass actors.
The deployment's read-only gate verifies the exact resolved commit and active
namespace/rule protection before reading deployment credentials. Only the
publication job has `contents: write`; it has no cloud environment or cloud
credentials and executes helpers from the manually selected workflow source,
not the promoted artifact's source. The deployment job retains `contents: read`
and the protected `lzc-dev-release` approval.
Promotion skips the write-capable publication job and requires the build's
existing exact protected tag. The normal `GITHUB_TOKEN` cannot be granted
`workflows: write`, which GitHub can require to create tags at historical commits;
increasing repository-wide default permissions does not solve that restriction.
Historical qualified artifacts missing their tag require explicitly authorized
operator backfill: first validate their source with `release-artifact.mjs source`,
then run `buildpack-source.mjs publish` with that exact returned revision and
operator authentication. Never store the operator token in CI or disable tag
protection. No deployment is performed by backfilling a tag.
Legacy binary-buildpack artifacts skip tag publication and verification.
The private app/runner variable files
provide that URI to their manifests. During staging, the final buildpack reads
the compiled image pin and validated Runner metadata, fetches the public image
directly from STACKIT Object Storage and checks the full SHA-256. Its private,
digest-keyed staging download is verified on every use; bad bytes, links or
capability mismatches fail staging. A cache miss downloads to a unique temporary
file, verifies it and atomically publishes it. No tenant credentials are involved.
The verified download is atomically moved into the application, not copied or
retained as a second large build artifact. An ordinary copy exhausted the staging
filesystem during droplet compression; a hardlink let that complete but CF's
additional build-cache archive still exhausted it. The immutable droplet is the
durable image cache. A new staging downloads the image once; jobs never do.
Cross-filesystem moves fail explicitly rather than silently duplicating the image.
CI verifies the same device/inode and removal of the temporary source for both
hosted archives. Local packaging retains its digest cache and independent copies.

The finalized droplet contains the ordinary image file at its original native
path. Runtime entrypoints and jobs do not download images. CF stores the droplet
and manages its distribution/caching on execution cells; a cold cell may fetch
that droplet internally. No redundant large image is retained in the per-app
buildpack cache, and no mutable tenant workspace is shared. The API's inspection
copy is finalized identically. Migration does not inspect or execute the Runner
and therefore does not restore its unused inspection image.

This avoids the observed CF API upload failure: HTTP 502 after 900 seconds at
601.91 of 926.12 MiB without weakening image verification, sharing mutable job
files or claiming that a larger upload limit was configured.
API package uploads use Cloud Foundry resource matching for large, unchanged
runtime files. The cache's SHA-1/size lookup is only a transport optimization:
after upload, CI downloads the complete assembled package and verifies every
file against its original SHA-256 inventory, including symlinks and executable
permissions. Small application files are always uploaded. The CF bearer token
is never forwarded to the signed Object Storage download. Missing cache entries,
changed bytes or incomplete packages fail before staging or activation. This
keeps historical runtimes intact without repeating a full upload that exceeds
the CF gateway deadline.
The verified delta upload uses a size-based deadline of 15–30 minutes, allowing
64 KiB/s plus setup time within that cap. Progress reports contain only byte counts
and elapsed/budgeted seconds. Socket timeouts, byte limits, redirect
restrictions and full assembled-package SHA-256 verification remain mandatory.
A failed upload cannot stage or activate an application.

The Web/API app uses the platform limits of 6144 MiB disk and a 300-second
readiness timeout. Historical runtime identities remain intact. Restoration shares regular
files only when their SHA-256 contents and executable/read permissions match the
current qualified package; a read-only source stays read-only. Public firewall
images with the same verified SHA-256 share a single file as well. Distinct bytes
remain separate and every complete restored package still passes its original
fingerprint check before it can serve jobs. Archives continue to reject links;
only internal, verified restoration creates shared regular files. Customer State,
credentials and job work directories do not participate in this sharing.
The zero-instance Runner template uses 6144 MiB:
its 4096-MiB staging filesystem exhausted disk during gzip droplet compression.
This is staging capacity; isolated jobs, validation tasks and warm Runner
processes explicitly retain their 4096-MiB runtime disk budget. The template
runs no permanent instances, and the measured native runtime budget is unchanged.
If Runner staging fails, the release also reports the latest V3 build's state
and error and recent Runner logs while still targeting the isolated Runner space.
Both Runner and Web/API diagnostics read the droplet linked to that failed build,
not the application's current (possibly still healthy) droplet, and report its
state, error and timestamps. A generic build `StagingError` can hide the more
specific droplet error `StagingTimeExpired`, even after the lifecycle exits zero
and logs a completed droplet upload. A preceding missing buildpack `config.yml`
message is not by itself proof of failure: the lifecycle reports it without
failing, and successful releases have emitted it too. Inspect both build and
droplet status before changing buildpack code or retrying. `CF_STAGING_TIMEOUT`
only controls the CLI's wait; it does not extend a platform-side timeout.
If the platform expires the staging result, retain the build/droplet identifiers
and timestamps for operator/provider investigation. Do not weaken image
verification, repoint protected source tags or add automatic deployment retries.
This keeps lifecycle/cache-upload errors distinct from buildpack image verification.
Failed web staging reports only staging (`STG`) log entries,
never router/callback logs that could contain OAuth codes, plus V3 staging limits.

`manifest.yml` owns the application, route, process size, health check and backend
environment bindings. OpenTofu owns the CF org/space/roles and backing services;
it does not also manage the application. The plan runner is staged separately in `lzc-dev-runners/plans`, without application service bindings.

The protected `lzc-dev-release` Environment contains workload S3 credentials and
platform/runtime state keys. No project service-account key is supplied to the
release workflow. `tofu output -json` writes private files; `prepare-release.mjs`
only extracts explicitly allowed backend variables and masks them. `cf push`
uses a private variables file and `--redact-env`; neither credentials nor decrypted
states are included in the application artifact. The app receives only its own
PostgreSQL/Secrets credentials, the operator Model Serving token and the GitHub
App OAuth client credentials. The user explicitly approved the latter transfer to
`lzc-dev-release` and CF backend variables on 2026-09-30. `LZC_AUTH_ENABLED=true`
activates login; the client secret never enters the frontend build.

STACKIT becomes the primary login when the protected Environment sets both
`LZC_STACKIT_DEVICE_ENABLED=true` and `LZC_AUTH_ENABLED=true`. The legacy
`DEVICE_ENABLED` name is a provider toggle, not an authentication-method selector.
Local and hosted startup use the same `configuredStackitFlow` implementation.
The protected Environment supplies the explicit PKCE configuration:

| Variable | Hosted configuration |
| --- | --- |
| `LZC_STACKIT_AUTH_FLOW` | `authorization-code` |
| `LZC_STACKIT_CLIENT_ID` | Registered public Web client supporting PKCE |
| `LZC_STACKIT_REDIRECT_URI` | Public origin followed by `/auth/stackit/callback` |

Set `LZC_ASSISTANT_ENABLED=true` in the protected Environment to activate the
authenticated Assistant and template advice in the hosted API. The workflow,
release preparation and manifest forward this opt-in to CF; it remains disabled
by default and release preparation rejects enabling it without authentication.
The existing runtime Model Serving token stays backend-only.

Register both login and `/auth/stackit/proof-callback` HTTPS callbacks with that
client. The callbacks must belong to the configured `LZC_PUBLIC_ORIGIN`; query
strings, fragments and embedded credentials are rejected. There is no silent
fallback to Device Flow. `LZC_STACKIT_CLI_CLIENT_APPROVED` only grants explicit
local CLI-client reuse: that client remains restricted to loopback applications
and its registered localhost ports. A hosted Web client needs no CLI approval.
The local development helper supplies loopback defaults and a callback relay;
it does not select a different implementation of PKCE.

The successful provider switch on 2026-10-07 used Device Flow and therefore did
not qualify hosted PKCE. A registered Web client and both HTTPS callbacks are
required before deploying this version. Release preparation validates the actual
compiled artifact's configuration before the first CF staging, and public route
checks require `stackitFlow: "authorization-code"` as well as the primary provider.
GitHub remains an optional repository connection. GitHub credentials are optional in
STACKIT mode but must be configured as a complete pair if repository access is
enabled. All missing versioned migrations run before the new application starts.
Bind existing GitHub users through a valid session before switching their login;
there is no automatic account merge by email.

For this development milestone the CF deployment identity is still the existing
org manager with explicit space developer membership, and release reads platform
state. A dedicated space-only deployer and narrower state/credential publication
are required before production. CF environment variables are visible to authorized
space developers; restrict and audit those roles. Unauthenticated
requests to protected API routes remain denied. GitHub login uses server-side
opaque sessions; see [login architecture and acceptance](../../docs/github-login.md).

After push, a CF task performs PostgreSQL authentication, a query with verified TLS,
and Secrets Manager authentication plus a GET on the reserved operator probe path
`configurator/connectivity-probe`. Anonymous access must be denied; authenticated
access may return 404 for the absent key. No tenant secrets are read or written.
When login is enabled, the task additionally writes, reads and permanently deletes
a random probe key, then checks that it is absent. The runtime identity has explicitly
approved write access to the dedicated Configurator Secrets Manager instance. Diagnostic logs only show
service names, result and sanitized failure categories. The task revokes its Vault
token. A health check alone does not prove service connectivity.

All mutations share `configurator-lzc-dev-mutation` with infrastructure workflows.
Feature-branch releases require Environment approval. A superseded branch revision
is rejected for a new build; an explicit promotion uses the selected qualified
build's exact source revision, even when the branch has advanced. GitHub concurrency is not FIFO: newer pending runs
can replace older pending runs. Never run local applies or pushes concurrently.

The initial single-instance `cf push` can interrupt service briefly. Rolling
releases remain a subsequent milestone. Versioned SQL migrations run before the web
release in `landing-zone-configurator-migrate`, a separate task-only app with no
route. Only this short-lived app receives the database-owner credentials; it is
deleted after migration and on failure. Migration checksums and an advisory lock
protect repeat execution. The web app uses its restricted runtime role and RLS.
Migration packaging is derived on the deployment runner from the checksum-verified
immutable release. It copies only the pinned Node binary/license, migration entrypoint,
database configuration/migration/error helpers, the complete SQL directory and the
installed `pg` dependency closure. It performs no new dependency resolution. Web
assets, unrelated API dependencies, providers and inspection images are excluded.
The task retains its 128 MB memory and 4096 MB disk limits; the latter is a ceiling,
not a reason to upload the complete web/inspection payload.

Browser acceptance and native contract/Runner packaging run concurrently after the
ordinary application build. Both must succeed before the release archive is assembled.
During deployment, Runner staging/validation, the small migration task and Web/API
staging run concurrently, with separate CF homes for the Runner and migration
identities. The application lane uses a private snapshot with execution disabled
and no Runner binding. `cf push --no-start` uploads/applies the manifest;
`cf stage-package` stages the exact ready package without assigning its droplet or
starting a new application process. Existing processes retain their previous environment.
Only after all three lanes succeed does activation apply the completed Runner binding,
verify the recorded package/build/droplet relationship, stop the old app, assign the
new droplet and start it. This remains a single-instance deployment with a short
activation interruption, not a rolling release. A failed lane terminates the others
and prevents activation; the privileged migration app is removed on success/failure,
with workflow cleanup also covering cancellation. Lane durations are logged.

Older qualified artifacts whose exact source lacks the new scripts retain the original
sequential deployment path when promoted; the artifact is never rebuilt or silently
run with a different source tree.

All components still belong to one source-bound release: this does not reuse an
older Runner or relax promotion, qualification, checksum or approval gates.
Independent component releases are tracked in [issue #167](https://github.com/stackitcloud/stackit-landing-zone/issues/167).
The subsequent network, service-connection and runner-isolation tasks also
unpack this droplet and use the same 4096 MB disk quota.
Migration task diagnostics report only the release run ID, connection/migration
phase, migration filename and an allowlisted failure category or SQLSTATE.
The release filters task logs before cleanup; raw SQL, row values, credentials
and unrelated CF/router log lines are never exported to CI.
The web manifest uses the registered suffix-free Dev origin. After canonical
route checks pass, release unmaps the historical suffixed route from this app
if it is still bound. It does not delete the shared domain or other app routes.
Customer Plans and explicitly confirmed saved-plan Applies/Destroy use ephemeral
runner tasks. Application drift is read-only. Hosted execution additionally needs
`LZC_EXECUTION_ENABLED=true`, `LZC_APPLICATION_EXECUTION_ENABLED=true` and the
protected Environment secret `LZC_DEPLOYMENT_ARTIFACT_KEY` (canonical Base64 of
32 random bytes). Keep that key across releases; never replace it to repair a job.
The release binds execution to the exact staged droplet and packages the same
OpenTofu/provider/source bytes in the API for backend-free saved-plan inspection.
Only the isolated runner receives job credentials. The API inspection subprocess
has a minimal environment without database, Vault or Cloud credentials. The API
uses 1024 MiB memory and 4096 MiB disk for this inspection; the release validates
both native roots and probes both broker namespaces with invalid tickets.
Old plans are not rebound after a droplet change. See [plan execution](../../docs/plan-execution.md).

Historical inspection packages omit their firewall image after verifying its original
checksum and are stored as checksum-protected compressed archives during upload and
staging. Before the API accepts jobs, it safely unpacks each archive using the
qualified current Python runtime, restores each
historical image from the captured public STACKIT Object Storage URL and checksum, then
verifies the complete original inspection identity. Historical images are absent from
the staged droplet to stay within the foundation's staging disk limit; qualified
executor templates keep their full image. A failed download or checksum prevents the new
API from becoming ready. Existing deployments retain their runtime. Subsequent releases
unpack retained archives and restore deferred images during verification, then
compress the verified packages again for upload.
During that step, each archive records unchanged public files in a checksum-protected
manifest instead of carrying their payload again. The API requires the exact size,
permissions and SHA-256 from the current inspection package before sharing a file;
different historical bytes remain in the archive. Every release reconstructs and
verifies each complete original package, then rebases its transport against the new
current package. Missing or changed donor files fail readiness. Archive paths,
file types and expanded size limits are checked before extraction. No customer state,
credentials or job directories participate in this sharing. This reduces compressed
droplet growth across releases without discarding historical runtimes.

Downloading the previous CF application droplet for runtime retention has a
30-minute overall budget and a 60-second inactivity limit. Up to three attempts
are made only for transient network failures, each obtaining a fresh validated
download URL. SHA-256 verification, allowed HTTPS destinations and the 8-GiB
download limit remain mandatory. CI logs show phases and byte progress without
logging signed URLs or credentials.

Dev and Prod construct these archives before removing provider executables from the current
API inspection for compact transport. The complete files must still be present as
the verified donor. Only then is the API transport compacted; staging restores the
exact qualified provider bytes. The independent Runner transport keeps its earlier
full-package fingerprint and compaction step.

The compact provider transport in both environments includes gzip payloads of the
already qualified executables. Missing destination directories omitted by file-only
CF uploads are recreated component by component; existing symlinks are rejected.
It restores those exact bytes locally, including
rebuilt providers and unversioned executable names. It does not redownload provider
binaries from a registry. The descriptor binds path, mode, size, executable SHA-256
and compressed-payload SHA-256. Restoration rejects changed payloads, unsafe paths,
symlinks, oversized output and existing destination files. Large payload files can
use Cloud Foundry resource matching across otherwise unchanged deployments. Prod
compacts both the Runner and API transport only after retained-runtime security
admission succeeds. Published archives, their checksums and the Runner template
identity remain unchanged; the pinned buildpack restores the qualified executables.
Production normalizes these payloads with the Python/zlib runtime sealed in the
verified package. Operator preparation and CI use the same compression implementation;
its descriptor keeps the original executable hash, size and mode while binding the
normalized compressed bytes. Differently encoded valid gzip streams normalize to
the same transport, and the original buildpack verifies the restored executables.
The full verified-package fallback remains available; integrity checks are never skipped.

Retention remains bounded by the documented package count and available disk capacity;
operators review active deployments before removing any runtime.

### Dev Activation Prerequisite (updated 2026-10-14)

The sole target origin is
`https://lzc-dev-configurator.apps.01.cf.eu01.stackit.cloud`, without a suffix.
The client team confirmed that the public Web client is now registered in STACKIT
Production; the initial registration was mistakenly made in QA. The client uses
JWT access tokens, response type `code`, authorization code and refresh token
grants, mandatory PKCE, and scopes `openid`, `email`, `offline_access`. The confirmed
audiences are `api://StackitApp` and `api.stackit.cloud`. The application already
uses the Production issuer `https://accounts.stackit.cloud`, PKCE/S256 and a
secretless token exchange. The automatically generated client secret is not
required and must not be added to the STACKIT login configuration.

The public `LZC_STACKIT_CLIENT_ID` was added to `lzc-dev-release` with user approval
on 2026-10-14 and verified by reading back the variable. No STACKIT client secret
was transferred and no deployment was triggered. Registration confirmation does
not qualify a hosted login:
both exact callbacks and organization-access verification still need an end-to-end
test. No second client request is required.
The existing suffixed route was checked only as a read-only baseline,
not chosen as a deployment target. The release route, Public Origin and callbacks
all use the suffix-free origin.

Before promotion, set `LZC_STACKIT_AUTH_FLOW=authorization-code`, the provisioned
public `LZC_STACKIT_CLIENT_ID`,
`LZC_STACKIT_REDIRECT_URI=https://lzc-dev-configurator.apps.01.cf.eu01.stackit.cloud/auth/stackit/callback`
and `LZC_STACKIT_CLI_CLIENT_APPROVED=false` in `lzc-dev-release`. The requested
PKCE/S256 client needs both HTTPS callbacks, `/auth/stackit/callback` and
`/auth/stackit/proof-callback`. The CLI client cannot be reused for a public
callback. No Device Flow or GitHub fallback is performed.
The user approved Commit/Push/Dev deployment but requested no additional database
backups, relying on scheduled STACKIT backups. Customer Plan/Apply/Destroy remain
separate explicit operations, not part of application release validation.

Raw CF logs are not exported to CI, since router URLs may contain OAuth codes.
Task status, sanitized diagnostics and public health checks provide release evidence.

The Dev deployment job has a 45-minute total budget for Runner staging, database
migrations, application staging and the cold/warm Runner checks. Individual step
deadlines still apply. Native input coverage runs with `go test -count=1 ./...`
in both PR validation and release builds so it checks the current Accelerator
source rather than accepting a cached test result.

If browser verification fails during a release build, its synthetic screenshots,
traces and error context are retained for seven days as
`configurator-release-ui-failure-<run-id>`. This narrow artifact excludes the rest
of `.local`; a failed build still cannot publish or deploy. Browser navigation
checks wait for the mounted destination, and database-restoration tests explicitly
exclude the separate local login checkpoint before asserting an exact refetch.

### Dev release without live Assistant qualification

Use **Configurator Release** on **main**. Choose **release_mode=skip** (default)
when no new live Assistant qualification is needed, or **qualified** to run the
complete repeated live suite. Changes to Assistant facts/capabilities still need
source-bound qualification according to the contributor guidance. Skipping does
not claim qualification or remove earlier failed receipts.

For Dev followed by Prod, leave **build_only=false** and **release_run_id** empty;
choose the Dev **runner_pool_size** (for example `2`). Build, database/browser/
native checks and protected buildpack publication run once, followed by the
manually approved **lzc-dev-release** deployment. The Assistant runtime setting
remains unchanged in either mode. No customer infrastructure Apply is authorized.

After the **whole run succeeds**, use its numeric run ID in **Configurator
Production Release** on the same `main` revision: **publish=true**, a curated
version tag (currently **v2.1.0**) and the **same release_mode**. Publication and
**lzc-prod-release** approval reuse the immutable packages; do not run Configurator
Release again just to create a Prod-only build. If Dev is not wanted, select
**build_only=true** in the initial run instead. Production does not rebuild.

A new `skip` manifest records stage-neutral scope, `assistantQualified=false` and
`assistantQualification=skipped`; the job is **build-skip**. `qualified` still
requires successful live qualification. Existing builds can be deployed to Dev
later through **release_run_id** without rebuilding, subject to source/tag and
artifact checks. Historical **dev-skip-assistant-qualification** artifacts remain
Dev-only/non-promotable; published **accepted-assistant-limitations** releases
remain readable for compatible redeployment. Neither legacy mode is a new-run
selection. A failed qualification cannot be relabeled as `skip`.


## Immutable release and promotion

Build once; deploy the same bytes. The workflow publishes one immutable GitHub
artifact, `configurator-release-<build-run-id>`, containing a central
`configurator-release.tar.gz` and its SHA-256 checksum. Inside are the compiled
API, Web assets, migrations and pinned Node runtime in `release.tar.gz`, plus the
isolated `runner.tar.gz` and `release-manifest.json`. The manifest binds both
packages to the build run ID and source commit through their SHA-256 checksums.
No stage configuration or credentials enter this release.

Build and qualify without changing CF:

```sh
gh workflow run configurator-release.yml \
	--ref main -f release_mode=qualified -f build_only=true
```

Promote that successful build to the protected Dev Environment without rebuilding:

```sh
gh workflow run configurator-release.yml \
	--ref main -f release_mode=qualified -f release_run_id=<build-run-id>
```

Promotion verifies the repository, allowed source branch and event, workflow,
successful build job, original run attempt, unexpired immutable artifact ID and
matching source SHA. It checks out that source revision, verifies the central
archive and manifest before extracting the application, then injects the current
protected Environment's runtime variables and secrets. Environment approval,
destination restrictions, migration guards and service checks still apply.
Artifact retention is 30 days; expired artifacts are not silently rebuilt.

Production consumes the same fully successful build through **Configurator
Production Release**, after publication and protected approval. Deploying Dev
does not require a separate Prod build. Use the same mode and source revision;
see the [production runbook](../../docs/production.md).

A controlled promotion (`security_review=true`) also reuses the tested build after
`main` advances solely for release-pipeline maintenance. It verifies ancestry and
rejects application, runner, deployment-manifest or infrastructure changes. The
published metadata and attestations bind the original build and the publishing
workflow separately. Deployment checks the authenticated metadata checksum before
using its historical-runtime security scope. No application package is rebuilt.
After artifact and buildpack verification, the deployment checks the pinned
publisher comparison again with the artifact checkout's unchanged maintenance
allowlist. It then materializes only flat `infra/ci` helper files from that exact
publisher commit, checking Git blob identities and regular-file modes. This runs
before privileged bindings are prepared. Application code, manifests, buildpack
source and downloaded application bytes stay at their qualified artifact source.
A same-source release needs no materialization; older transport helpers remain
available as the compatibility path.
For a historical build, the operator first creates the release tag at that exact
build commit. Publication verifies the existing tag and omits `target_commitish`,
so the workflow token needs no additional workflow-write permission. A missing or
different tag stops publication; existing tags are never moved.

GitHub attestation calls have at most three attempts with a 20-second pause after
failure. Both the release assets and, when enabled, the controlled-admission
receipt require a real successful action outcome before publication. If every
attempt fails, publication and deployment stay blocked. These retries reuse the
same immutable files and do not rebuild the application or relax verification.
Changes outside the reviewed maintenance allowlist, including generated files,
require a new source-bound build and its Dev acceptance.

## Network verification

The release includes a diagnostic CF task for DNS/TCP and an HTTPS request to the
Configurator's own route. The matching CF router entry identifies the observed
source network without contacting an external IP-diagnostic service. This is a
point-in-time observation, not a promise of stable CF egress addresses.

The first connection test exposed a missing STACKIT network in the service ACLs.
The official eu01 catalog and our own router logs support adding
`45.135.244.0/22` through platform IaC. Network policy changes require a reviewed
platform plan and then a fresh CF connectivity test. The public UI/API checks run
even if a service connection fails, so route health and service health remain
separately visible. See [platform acceptance](../../docs/platform-readiness.md).

The API dispatcher additionally receives the manager credentials for the dedicated
runner organisation, not the Configurator organisation. This isolates CF control
from the database/secret/model bindings of the web app. These credentials never
enter the runner package or job app. Release verifies the runner organisation and
space IDs, stages the provider mirror, tests the engine and probes a disposable
runner app with an unregistered ticket.
