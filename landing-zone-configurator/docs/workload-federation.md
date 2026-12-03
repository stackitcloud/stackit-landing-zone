# Workload Identity Federation · Dev verification

On 3 December 2026 an isolated Dev service account exchanged an assertion from the Configurator Dev issuer for a STACKIT access token. A read-only OpenTofu plan using the STACKIT provider read its own project. STACKIT rejected assertions for a different workspace or credential profile. After revocation, the old RSA key failed to obtain a new token and the same federated plan still succeeded. The temporary project-read permission was removed. The test signer ran outside the hosted application.

![Target architecture showing credential storage and the federation flow](architecture/workload-federation.svg)

The diagram shows the intended hosted execution flow. Production migration, hosted Plan/Apply, scheduled jobs and the treatment of existing secrets in state and backups still require separate verification. Federation removes the need to deposit a customer RSA key. Control of the SaaS issuer still allows use of the permissions the customer delegates to that issuer.
