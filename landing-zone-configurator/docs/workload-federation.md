# How the Configurator authenticates to STACKIT

[English](workload-federation.md) | [Deutsch](workload-federation.de.md)

A workspace credential profile identifies the service account that OpenTofu uses in your STACKIT organization. How the Configurator gets access depends on the authentication method and deployment.

| | Key-based profile | Federated profile |
| --- | --- | --- |
| What you provide | A service-account JSON file containing a private RSA key | The service-account email address and a trust relationship in your bootstrap project |
| What the SaaS needs | Access to the stored private key to authenticate jobs | The workspace and profile identifiers and the service-account address. The SaaS uses its own signing key. |
| How you withdraw access | Revoke the uploaded key in STACKIT. Check other users of that key before revoking it. | Remove the trust relationship in STACKIT to prevent new token exchanges. Previously issued access tokens can remain valid until expiry. |

Platform Engineers in the same workspace can use its federated profile to plan changes to a saved configuration against the existing state. They can see the preparation and run history. Each new job records who started it and receives its own authorization. An Application Owner role alone does not grant platform deployment access.

## How a federated run gets access

You configure your service account to trust the Configurator issuer for a specific workspace and profile. During an authorized run the runner receives a short-lived signed assertion. STACKIT verifies that assertion against the configured trust relationship and issues a token for the service account. Scope its permissions to the projects and operations you want the Configurator to manage. An operator who controls the trusted issuer could exercise those delegated permissions.

![Customer bootstrap project, SaaS issuer and runner during a federated run](architecture/workload-federation.svg)

## Where data is stored during a federated platform run

| Component | Data and lifetime | Protection and access |
| --- | --- | --- |
| Customer bootstrap project | The service account, its IAM roles and its trust rule persist until you change them. The rule identifies the Configurator issuer, audience and workspace-specific profile subject. | Customer IAM controls who can change the rule or roles. Registering a federated profile requires only the service-account address. No customer private key is uploaded. |
| Web UI and public issuer endpoints | The UI displays profile information and the values needed to register trust. The discovery and JWKS endpoints publish the issuer metadata and public signature verification keys. | These public values allow signature verification. The API signs assertions on the server. |
| Configurator PostgreSQL database | Profile names, service-account addresses, workspace and profile IDs, saved configuration documents, preparation snapshots, run status, timestamps, plan summaries and checksums are stored as ordinary database fields. The API derives the trust subject from the workspace and profile IDs. | The API enforces workspace permissions and uses database row-level security. A database role that can read the underlying rows can read these fields. Keep passwords, private keys and tokens out of configuration inputs. |
| Configurator PostgreSQL database, execution artifacts | The saved binary plan, persisted OpenTofu output, federated HTTP-backend state and any accepted recovery copy are stored as ciphertext. | The API uses AES-256-GCM with a fresh nonce and authenticated context for each write. Reading these columns alone does not reveal the payload. The API can decrypt it for authorized operations. |
| Deployment pipeline and Cloud Foundry API app | The SaaS has its own issuer signing key and a separate artifact-encryption key. The deployment supplies them from protected GitHub environment secrets to the API app’s runtime environment. Deployment also uses temporary, permission-restricted variable files. | A principal who can inspect the API app’s runtime secrets or change its code is inside the trust boundary. Access to the signing key enables the exercise of delegated customer permissions. Access to the artifact key and stored ciphertext enables decryption. |
| Isolated OpenTofu runner | During a job the provider reads a short-lived signed assertion from a private file and exchanges it for a STACKIT access token. The assertion is valid for two minutes and can be renewed during the job. The runner also processes configuration inputs and plan files locally. | The working files are readable by the runner account. File permissions do not encrypt their contents. The runner cleans its working directory on completion. If a failed state upload cannot be recovered, it retains the emergency state file in the runner filesystem for recovery. |
| One-time firewall relay in PostgreSQL | Per-job public challenge, wrapped encryption key and sealed ciphertext, for at most five minutes. The API removes delivered ciphertext after its single consumption and removes expired or finished-job entries. Approved public appliance certificates are stored encrypted for the configuration. | The browser encrypts with AES-256-GCM and wraps its key for the specific worker using RSA-OAEP. Only that worker holds the private decryption key, in memory. Workspace, operator, job, purpose and expiry are checked on each request. |
| STACKIT token service and Configurator API | STACKIT validates the assertion and issues a token with an expiry. The API also exchanges assertions for trust and access checks and uses the returned token in memory. | The Configurator does not use a stored STACKIT access token as the profile credential. Removing trust prevents further exchanges. |

For migrated profiles, PostgreSQL records a fingerprint of the workspace, profile, service account and former key ID. The Configurator uses it to match an existing order to its original credential profile after revocation. Earlier plan approvals retain their original binding.

**Secrets Manager and Object Storage.** Registering a new federated profile does not create a customer key file in Secrets Manager. For a federated platform run, the Configurator receives state through its HTTP backend and stores it in PostgreSQL. Migration must account separately for any previous S3 backend, legacy secrets and existing backups.

**What project access means.** The ability to view the STACKIT project inventory alone does not grant database or API runtime access. Check separately who can read database rows, inspect Cloud Foundry runtime secrets, deploy API code or administer the release environment. Storage-volume encryption protects the underlying medium. It does not conceal readable fields from an authorized database reader. The Configurator currently provides application-level encryption for execution artifacts. Profile and configuration metadata remain readable to a privileged database reader, and the SaaS operator controls the signing and decryption keys.

## Application orders after a profile migration

When the platform contract requires central audit logging, the approved Apply issues a dedicated ingestion token for the order. The runner passes it directly to the project’s telemetry link and keeps it in memory only. OpenTofu receives a receipt containing the order and token IDs. The receipt allows retirement to identify the token and cannot authenticate to the router. If a partial Apply leaves only one side of the pair, a new change plan shows the replacement for approval.

A new template version using the keyless Application runner can reuse its platform contract’s existing execution delegation after the bound profile migrates. The runner receives a short-lived assertion for the workspace and profile. During Plan and Apply the API checks the consumed runner ticket, order, approved platform delegation and exact state key. The runner uses an HTTP backend. The API reads and writes that order’s state object in the customer management bucket with temporary Object Storage access. Writes request server-side encryption. The application project retains its automation service account without generating a service-account key or an Object Storage access key.

The lifetime monitor uses the same order-specific state location to identify the project and its creation time. The published deletion policy, the requester’s acceptance and the existing retirement authorization govern automatic deletion. Existing orders keep their source revision. A source change for an existing order uses the execution upgrade flow.

## Availability and existing profiles

Production releases from v2.6.0 require workload federation. An existing profile can start supported jobs after its migration. The Application workflow has been verified on Dev through Plan, Apply, an active audit link and automatic project retirement at expiry. For an existing installation, check the authentication method of your profile before assuming it uses federation.

Adding a trust relationship leaves previously issued keys valid. Migration also needs to account for separate credentials generated by the deployment itself, including any retained in OpenTofu state and backups.

### Migrating a key-based profile

1. Open the existing credential profile and select **Set up federation for this profile**. Configure the displayed issuer, audience and subject on the profile’s service account in STACKIT. Select **Verify federation**.
2. Transfer any existing firewall credentials as described below. Select **Switch this profile to federation**. The Configurator verifies trust again and deletes every version of this profile’s key from Secrets Manager. Only then does the existing profile use federation for new supported runs. Create a fresh plan. If you have only created a platform plan, the Configurator can reuse its empty local state when you switch. For profiles that have already switched, this happens on the next new plan. The profile and configuration must match and the previous runner must have finished cleanup. A previous apply, remote state or recovery in progress requires a separate check. For an existing Application Landing Zone with an approved project lifetime, the expiry worker can resume retirement after its original profile switches to federation. It checks the original project, workspace, delegation, applied state location and current approval. It obtains a temporary Object Storage credential to access the state in the customer's management project. A change to the project, profile or state requires review.
3. **Federation active · Old key revocation pending** means that the STACKIT key still needs to be checked. Switch other consumers of that key ID and revoke the key in STACKIT. Enter the service account’s project ID and select **Verify revocation in STACKIT**. The Configurator checks the account’s key inventory and clears the reminder when the key ID is absent.

**Storage during automatic retirement.** The API stores encrypted retirement state, saved plans and runner output in PostgreSQL. Their encryption key includes a random 32-byte value stored in the customer's original state bucket under the application's prefix. PostgreSQL stores the object's reference and fingerprint. The API reads the customer value into memory for authorized operations. Keep this object while the retirement or recovery evidence is needed. A database backup and the SaaS artifact key alone cannot decrypt these records. The SaaS identity can exercise permissions granted by the customer, including temporary access to this bucket. Previous backups retain their original protection. Normal application change plans against legacy S3 state have a separate migration path and remain unavailable until supported.

The project ID for the revocation check identifies the project **where the service
account was created**, often the bootstrap project. It is not automatically the
landing zone's management project. Find it in the STACKIT Portal or in `projectId`
of the original key file; do not upload that file again. The check only reads the
inventory and never revokes a key. A remaining key, denied inventory access,
an unavailable service and an incomplete response produce separate messages.
In each case the profile remains intact and revocation remains unverified.

For an already federated profile, firewall setup is a separate, optional disclosure.
Its Apply ID refers to the successful platform Apply that created the management
project; its instance ID refers to that project's EU01 Secrets Manager instance.
Generating a new firewall secret does not change an existing device's password.
An existing stored firewall credential must still be transferred and verified
before the legacy profile can finish migration.

### OPNsense firewall access

The STACKIT access profile and the firewall administrator serve different purposes. Federation verification tests the STACKIT login. It does not change the OPNsense account or its password.

**Migrate an existing profile with firewall credentials (EU01)**

The Configurator verifies the destination against the successfully deployed management backend and the current STACKIT inventory. This check supports management buckets in EU01 with the project ID in the bucket name. If the destination cannot be verified, the existing credentials are retained.

1. Open your access profile and verify federation. In the federation setup, enter the Secrets Manager instance ID of your management project. Under **Secrets Manager sign-in**, enter the username and password of a Secrets Manager user with read and write access to the destination path. An existing user with those permissions is sufficient. You can also supply an existing Vault token.
2. Select **Transfer and verify firewall credentials**. The Configurator copies the existing username and password to the indicated secret path and reads them back for verification. A conflicting entry stops the transfer. The STACKIT private key stays out of the transfer. The token is used only for this request.
3. Open the secret in your project to confirm that you can retrieve it. Then complete key migration as described above. The profile keeps its ID. Completion purges the versions of the old profile secret. Historical state, artifacts and backups follow their own retention periods.

When you sign in with a username and password, the Configurator API handles these credentials in memory for the request. It signs in to STACKIT Secrets Manager in EU01 over HTTPS and uses the issued token to transfer and verify the credentials. It then requests revocation of that token, including after a transfer error. The API does not persist the user password or temporary token.

**Create credentials for a new profile (EU01).** After the management project has been applied successfully, open the federated access profile. Enter the apply ID and the Secrets Manager instance UUID, then sign in to Secrets Manager using either option above. The Configurator verifies the project and instance against the current federated state and the STACKIT API. It generates a random administrator password, stores the credentials in your Secrets Manager and reads them back for verification. A retry reuses the existing entry. This step provisions the credentials in Secrets Manager.

**New installation and HA operations.** Qualified hosted runners request the firewall administrator separately for each Plan or Apply. Read the credentials from your own Secrets Manager and enter them under **Firewall access for this run**. For a new installation, first deploy the management project, create its firewall credentials as described above, then add the firewall to the configuration and run Plan and Apply. Each retry needs a new input. The password stays out of configuration exports, chat, saved OpenTofu plans and state.

The browser encrypts this input with AES-256-GCM and wraps the encryption key with the selected worker's RSA-OAEP public key. The API relays the encrypted envelope; the private decryption key exists only in that worker's memory. Delivery is bound to the workspace, run, initiating operator and a five-minute challenge. The envelope is consumed once and removed after delivery or expiry. Cancellation before delivery invalidates the run's credential grant; runner cleanup and state-lock release happen automatically before retry.

**Approve appliance certificates.** On first contact, the runner requests confirmation of each appliance's SHA-256 certificate fingerprint. Compare it with the certificate shown through the authenticated STACKIT server console. The runner sends no firewall login password before this confirmation. Approved public certificates are stored encrypted for that workspace and configuration and reused for subsequent runs. A changed certificate requires a fresh confirmation. Certificate approval and password delivery use separate one-time challenges.

**Policy changes on an existing pair.** Add or change the policy only after the firewall infrastructure has been applied. The runner authenticates with the administrator you supply, creates a temporary API key for that run and removes that exact key before reporting success. Existing unrelated keys remain intact. The OpenTofu provider connects through a private, job-local TLS proxy which verifies the approved appliance certificate before forwarding credentials. The key and secret are ephemeral inputs and never enter saved plans or state. HA synchronization uses the same one-time administrator input. An abrupt worker termination can prevent appliance-side key cleanup; the lost key material is not recoverable from the relay or saved artifacts.

**Existing state.** Transferring an access profile does not sanitize an old OpenTofu state. States containing earlier passwords, S3 credentials or private keys remain blocked for federated execution until their separate secure migration is complete. A new secret-free HA state uses runtime-only CARP credentials and public HA triggers. Older runner packages retain their original capabilities; they do not gain password delivery merely because the API was updated.

**Trust boundary.** Access to the stored password follows the same customer-project permissions as other customer secrets. These include the ability to create Secrets Manager users or grant that permission.

**Retirement of firewall policies.** The private-workload phase requests a fresh one-time administrator input for its Plan and again for the approved Apply. The same browser encryption, independent certificate approval and exact temporary-key cleanup apply. Successful cleanup removes the temporary key from both HA nodes and verifies policy synchronization before reporting success. Infrastructure and folder phases then use STACKIT federation. A scheduled retirement cannot retrieve a firewall password from an earlier run: the owner supplies it while the private-workload job waits, or starts a fresh job after expiry.
