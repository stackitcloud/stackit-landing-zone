# How the Configurator handles deployment credentials

[English](workload-federation.md) | [Deutsch](workload-federation.de.md)

When you run OpenTofu through the hosted Configurator, STACKIT uses the permissions of a service account in your organization. You choose the account and assign its IAM roles. **Production deployments currently use a service-account key.** Keyless access through Workload Identity Federation is in development for hosted jobs.

## Where does my uploaded key go?

When you save a deployment profile, the browser sends the contents of `credentials.json` over HTTPS to the Configurator API. The API stores the key material, including the private RSA key, as an encrypted secret in the Configurator’s STACKIT Secrets Manager instance in the operator’s project. The profile record in the Configurator database holds metadata such as the profile owner, workspace, service-account email and key ID. The upload stays out of Git. The interface shows the profile details and offers no key download.

## Who can use the key?

A deployment profile belongs to its owner in a workspace. Sharing a configuration does not give other members access to the private key. For an authorized job, the backend checks the job’s binding to the profile before releasing credentials to the runner that executes OpenTofu.

**The hosted backend can read the stored key.** Encryption at rest protects the stored data, but the backend needs read access to run jobs. An operator who controls that backend or has sufficient read access to its Secrets Manager can therefore obtain the key and exercise the service account’s permissions. Choose those permissions with this access in mind.

## How do I withdraw access?

Revoke the key on the service account in STACKIT to stop it from obtaining new access tokens. Tokens already issued can remain valid until they expire. Delete the deployment profile in the Configurator to remove its stored secret versions and profile record. Deleting the profile alone leaves the key valid at STACKIT. Other credentials created during deployment, such as Object Storage credentials, have their own lifecycle. Review and rotate those separately if they are present in OpenTofu state or backups.

## How will federated access work?

With federation, you register a trust rule on the service account in your bootstrap project. The rule identifies the Configurator issuer, the specific workspace and profile (the subject), and the intended token audience. The Configurator stores the account reference and federation parameters. It needs no private RSA key from your service account.

For a job, the Configurator issuer signs a short-lived assertion. STACKIT checks its signature and the trust rule, then issues an access token for the service account. Whoever controls the issuer can request tokens within that delegation. You control its scope through IAM and can remove the trust rule in STACKIT to stop new exchanges.

![Planned federated access showing what the customer and the Configurator store and how the runner obtains a STACKIT token](architecture/workload-federation.svg)

Hosted Plan, Apply and scheduled jobs still require the existing credential flow. Registering a federation rule does not migrate an existing job or revoke its stored key.
