# Configurator security

[English](security.md) | [Deutsch](security.de.md)

The Configurator can deploy, modify and retire resources using customer credentials. The highest-impact boundary is the one between workspaces. A request to view a state, use a credential or approve a job must belong to the authorized workspace and operation.

| Boundary | Control and evidence |
| --- | --- |
| Browser → API | The API checks sessions, workspace membership and permissions. The UI can run separately. Test access with identities belonging to different workspaces. See [architecture](architecture.md) and [tenant policy tests](../app/tests/tenant-policy.test.ts). |
| Assistant → deployment | Accepting a suggestion changes the draft. Saving, planning and applying use separate authorization steps. See [Assistant consultation](assistant-consultation.md). |
| API → runner | The preparation binds a configuration revision and credential version. The runner receives job inputs for its authorized operation. The release suite tests the Plan/Apply broker, migrations and tenant isolation. See [deployment credentials](deployment-credentials.md) and [plan execution](plan-execution.md). |
| Source → production | GitHub verifies the archive's provenance and source revision before deployment. Production uses a protected environment. See [release workflow](../../.github/workflows/configurator-production.yml). |

The [broker tests](../app/tests/platform-plan.test.ts) exercise expired grants and concurrent requests for the same job credentials. The [credential profile tests](../app/tests/credentials.test.ts) cover encrypted storage, ownership and deletion of local profiles.

## What gets checked

- Secret scanning and push protection cover supported credential patterns. CodeQL analyzes supported source languages. Maintainers review alerts in the repository Security tab.
- Dependabot tracks application npm dependencies, the Go adapter, OpenTofu providers and workflow actions. Dependency review checks PR changes for newly introduced dependencies with known high or critical vulnerabilities.
- Before a new production release is published, Syft inventories the unpacked application and runner. Grype checks the inventory against its vulnerability database. A high or critical match or an incomplete scan stops publication. The release inventory lists package identities and the SHA-256 digest of the scanned bundle. The deployment workflow verifies release provenance independently.
- Findings depend on component detection and advisory coverage. Cloud Foundry's host and runtime configuration, customer-created resources, and authorization bugs require separate review. An older release can acquire new findings after publication.

## Operating the controls

The release owner triages a blocked publication with the component maintainer. Reproduce the scan privately with the command below on Linux amd64, using the checksum-verified release archive. Update the dependency or rebuild the affected binary, then repeat the release checks. Review access boundaries again when changing workspace roles, job dispatch, state storage or credential handling.

```sh
bash landing-zone-configurator/infra/ci/scan-release.sh configurator-release.tar.gz inventory.json
```

An optional third argument names a **new private directory** for the detailed scanner report. Review that file only in the authorized incident channel.

Report suspected exposure privately to the operator or through [private vulnerability reporting](https://github.com/stackitcloud/stackit-landing-zone/security/advisories/new). Include the release version, affected component and symptom. Keep credentials, state, plan contents, customer identifiers and detailed incident evidence in the authorized incident channel. For an exposed credential, revoke it at its issuer and review its use. See [production recovery](production.md) for key handling and recovery.
