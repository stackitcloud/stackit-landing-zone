# Native Runner security builds

[English](README.md) | [Deutsch](README.de.md)

Hosted Configurator Runners use reproducible security builds of OpenTofu and their
providers. Source versions and resource schemas stay bound to the execution
profile. The builds use a pinned Go toolchain and reviewed dependency updates;
they are Configurator builds, not signed upstream release binaries.

`recipes.json` records upstream commits, source archive hashes, module lock hashes,
patch hashes, licenses and expected executable hashes. `build.py` verifies these
inputs, uses the public Go checksum database, builds with read-only module locks
and verifies reproducible executable hashes. Build/test subprocesses receive no
GitHub, Cloud Foundry or customer credentials. Cached executables undergo the
same independent hash checks.

When a dependency update changes a supported provider's API, a source overlay
backports the relevant published upstream fix. Its recipe identifies the original
module version, upstream fix and exact patch. Overlay regression tests run beside
the affected provider tests. A backport does not pretend to be a newer upstream
module version.

Packaging first verifies the upstream provider mirror against the original source
locks. It then installs the reviewed builds and records provenance in
`tools/native-runtime.json` and `tools/native-builds.json`. These files, the native
binaries and the source roots belong to the complete Runner inspection identity.

Each job verifies the original source lock, then derives a separate effective lock
in its private work directory. Its `h1` hashes cover the reviewed executable and
license files. Provider addresses, versions and constraints remain unchanged.
`tofu init -lockfile=readonly` and the exclusive filesystem mirror remain mandatory.
Unlisted versions, extra files, changed bytes or links fail verification. There
are no development overrides, disabled checksums or network fallback installations.

The temporary `lzc-native-lock.json` records source lock, effective lock and native
manifest hashes, without credentials. Plan, Apply, retirement, recovery and
saved-plan inspection use this same derivation. The independent Accelerator
retains its upstream provider selections and locks.

Changed executable bytes change the Runner identity. An existing approved Plan
does not authorize a different build: the user creates and reviews a fresh Plan.
Existing State and resource addresses remain intact.

```sh
python3 build.py --go /absolute/path/to/go \
  --cache /private/build-cache --output /private/native-builds \
  --only time-0.14.2
```

Omit `--only` for the complete current and compatibility build set. Recipe changes
require reviewed source/module patches and executable hashes, reproduced builds,
affected native tests, artifact scanning and Dev Plan/Apply/retirement qualification
before production promotion.

## Existing deployments

The release retains the original OpenTofu version, infrastructure sources, image
identity and Worker behavior for an existing deployment. Dependency maintenance
creates a new inspection identity and a separate immutable CF task template.
Each template passes native initialization and schema checks before it receives
its qualification receipt. The previous template is never overwritten.

The isolated database migration identity records the qualified predecessor and
successor. The application can read this registry but cannot change it. A fresh
Plan uses the corrected successor for the same source revision; an Apply uses
exactly the executable identity of its approved Plan. Previously approved Plans
for a retired executable require a new Plan and approval. The existing State is
neither rewritten nor assigned to another source version during maintenance.

Historical executor identifiers remain available for stop and cleanup checks.
They cannot start new jobs or inspect saved Plans with retired executables.
Historical retirement adapters are identified separately; a previous adapter is
not advertised as the current one. The regular staged retirement flow selects
the qualified adapter for its respective phase.

During maintenance, successor qualification finishes before the privileged
migration installs the registry. Application and UI staging can proceed in
parallel; activation waits for all required qualification and migration checks.
