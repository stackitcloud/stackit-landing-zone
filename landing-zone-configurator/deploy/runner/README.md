# Pinned Accelerator for customer Plans

[English](README.md) | [Deutsch](README.de.md)

<a id="gepinnter-accelerator-für-kunden-pläne"></a>

Source: `stackitcloud/stackit-landing-zone`, commit
`a256f6896d11134fdc351786f1be5eba4e56b2e2` (the same version as preparations).
Engine: OpenTofu **1.12.6**. `accelerator.lock.hcl` was generated from a clean
`git archive` of this commit using `tofu init -backend=false` and
`tofu providers lock -platform=linux_amd64 -platform=darwin_arm64`.
The source commit contains no checked-in root lockfile. The Configurator
therefore owns a separate lock for exactly this code version; the original Accelerator
is not modified. Provider updates require new joint qualification.

In the later build, the file is copied into the isolated Accelerator package as
`src/.terraform.lock.hcl`. Subsequently use only `tofu init -lockfile=readonly`.
Linux checksums are recorded. The release pipeline checks init/validate and
CF isolation before acceptance; the acceptance document records the current status.
The opnsense provider was offered by the registry download without a GPG signature;
checksums are pinned, but this is not proof of that provider's signature.

Hosted platform-upgrade packages use `platformUpgradeAcceleratorCommit` from the
contracts registry instead of the legacy baseline above. New source pins are
selected from accepted `main` history. A regression checks this ancestry before
release, so a squash merge or branch deletion cannot remove a required source
from a fresh main-only checkout. The provider lock remains bound to that source.

The Application source compatibility check keeps an explicit reviewed source count.
Its fast packaging regression compares that guard with the actual contracts registry
and exercises truncated, duplicate, empty and failed enumeration before native tests.
When admitting a new source, update both the registry and this review guard.

`package.sh` builds a separate binary package with Node, OpenTofu and
a provider mirror; `manifest.yml` stages a task-only CF template without bindings.
The zero-instance template uses 6144 MiB disk for staging and droplet compression.
Per-job tasks and warm processes retain an explicit 4096-MiB runtime disk limit.
The final image buildpack is pinned to the approved release commit through
`LZC_IMAGE_BUILDPACK`; the protected pipeline supplies the Runner variables file.
Hosted archives contain the qualified image SHA instead of the large QCOW2 file.
During staging, it is downloaded from STACKIT Object Storage, SHA-verified and
moved into the droplet at the original path without an additional file copy.
The immutable CF droplet is the durable cache; a redundant large
buildpack cache archive is avoided.
CI checks byte-identical restoration and unchanged package identity.
Local archives remain complete. There is no download per user or Plan.
Details and limits: [CF staging and cache](../cloud-foundry/README.md#image-staging-and-caching).
The dispatcher copies its droplet into a new app per job. Direct
OpenTofu steps are in `run-plan.sh`. Process and approval boundaries: [Plan execution](../../docs/plan-execution.md).

## Native security builds

Hosted packages use [reproducible native security builds](native/README.md).
Their provenance and job-only effective locks preserve source and approval
bindings while updating the native toolchain and dependencies.

## Bundled Python runtime

The Runner bundles Ubuntu 22.04 Python packages pinned to
`3.10.12-1~22.04.19` ([USN-9531-1](https://ubuntu.com/security/notices/USN-9531-1)).
`package-python.mjs` verifies each downloaded package against its reviewed SHA-256
before extraction and checks the interpreter and required standard-library imports.
The HTTPS mirror fallback never accepts a different version or checksum.
Downloads use an exclusive private temporary file, allowing curl to discard a
partial response before retrying instead of appending it to the next response.
The file is removed after success or failure; checksum and TLS failures still stop
packaging without falling back to another mirror.
The runtime also bundles pinned `libexpat1` `2.4.7-1ubuntu0.13`: this Python
update requires `XML_SetHashSalt16Bytes`, which older cflinuxfs4 libraries do not
provide. Both the Runner wrapper and retained-archive extraction load libraries
from the bundled `lib` and `usr/lib` directories before the CF stack. The CF
engine qualification task also checks the packaged Python imports before runtime
qualification and API activation; a missing native dependency fails deployment there.

When Ubuntu removes superseded packages from its live mirrors, update the version
and its dependency pins and hashes together. Verify the archive signature on `jammy-security/InRelease`,
then the SHA-256 of `main/binary-amd64/Packages.xz` against that signed release,
and take the package hashes from the verified index. Rebuild and test the bundled
runtime before publishing. Previously published Runner artifacts remain unchanged.

## Optional one-shot warm pool

The warm pool is default-off (`LZC_RUNNER_POOL_SIZE=0`; the operator
setting accepts 0..4). A warm Runner keeps an idle Node process in the same CF
container, with only immutable packaged assets available. It creates no job
credentials, configuration or workspace before assignment. There is no shared
mutable workspace or reuse between jobs.

Pool bootstrap requires both `LZC_POOL_RUNNER_ID` (UUID) and `LZC_POOL_TICKET`
(43-character base64url opaque bootstrap token), plus the existing trusted
`LZC_BROKER_ORIGIN`. Pool mode rejects `LZC_RUN_ID`, `LZC_RUN_TICKET` and local
Runner mode. The bootstrap ticket authenticates only
`POST /api/internal/runner-pool/{id}/claim`; it is not a job ticket.
Only an unassigned `204` repeats, approximately once per second. A strict `200`
assignment supplies one job ID, job ticket and platform/application/retirement broker
profile, never a new origin, source or package root. Requests (including body
reads) time out after at most 10 seconds; redirects, malformed assignments,
authorization/conflict errors and network failures terminate without retrying,
because a lost response might already have consumed the assignment.

Idle Runners expire after 15 minutes and cancel idle polling/sleep on SIGTERM or
SIGINT. After one assignment the process invokes the existing worker for the assigned broker once and
exits, including job or result-callback failure; it never accepts a second job.
Cold and local `main.js` entry behavior remains unchanged when pool bootstrap
variables are absent. These bootstrap semantics do not deploy infrastructure:
API/CF lifecycle integration and hosted qualification are separate operator
work, and no cloud deployment is authorized by enabling this source capability.

For local test packages, combine `LZC_LOCAL_RUNNER_PACKAGE=true`,
`LZC_PACKAGE_PLATFORM_UPGRADE_ROOT=true` and `LZC_LOCAL_ON_DEMAND_IMAGE=true`
to enable `on-demand-v1`. The build qualifies the full package, then removes
the image before archiving. Firewall Plan and Apply each download the file into
their private job directory and verify SHA-256 before initialization. Jobs
without a firewall skip the download. This version pins the source and digest
in the package. Signed catalogue integration is pending. Hosted and default
local packages keep their verified image and copy it only for firewall jobs.

Packaging expands the pinned provider archives once into the filesystem mirror's
unpacked layout, removes the archives and makes the mirror read-only. It then
proves offline init/validate against the unchanged lockfiles with
`-lockfile=readonly`. Each job can symlink these providers instead of extracting
them again. No direct registry/network fallback is configured; a missing or
checksum-mismatched provider still fails initialization.
The existing package qualification runs this real-mirror regression alongside
the verified-image worker tests, against the complete packaged Runner.

Local Linux measurements with OpenTofu **1.12.6** and all eight pinned providers
used three fresh working directories per mirror layout for offline
`init -backend=false -input=false -lockfile=readonly`. The filesystem cache was
warm and was not flushed; source copying and mirror preparation were outside
the timer, and other checks ran concurrently. Median init time was **2.391 s**
for packed archives versus **0.286 s** for the unpacked mirror. All eight provider
directories became symlinks; init-created regular-file content decreased from
383,566,252 to 1,745 bytes, with unchanged source lockfile bytes.
The tradeoff is **263,440,768 additional logical bytes** in the expanded mirror
(120,125,808 → 383,566,576 bytes).
These are local warm-cache, backend-disabled offline-init observations only:
they do not measure hosted cold starts or show that a minute-long hosted startup
delay is fixed. Droplet setup/copying, firewall image hashing, independent image
copies where reflinks are unavailable, provider checksum work and backend
initialization remain separate costs requiring hosted measurements.

Authenticated Runner output includes fixed-label startup phase durations and
cumulative elapsed milliseconds from a monotonic clock. These are observations,
not progress percentages or evidence of a measured hosted speedup.
Firewall administration, when supplied for firewall infrastructure, is strictly
validated and delivered only through child-process
`TF_VAR_firewall_admin_username` / `TF_VAR_firewall_admin_password`.
Neither value is added to public tfvars, hashes or command arguments, and both
are redacted from output, including failed commands. Apply consumes the exact
reviewed saved plan without replanning; application jobs reject these capabilities.

## First Application Plan and absent State

For a new order, an absent HTTP State can be returned by OpenTofu 1.12.6 as a
pristine empty snapshot rather than an error. The Runner treats only that exact
initial snapshot as absent and proceeds with the first Plan without IAM migration
discovery. Existing or partially populated States retain all scope and IAM checks.
After a Runner correction, retry the Plan on the same order; no manual project or
State creation is required.
