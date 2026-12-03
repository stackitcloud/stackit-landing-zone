# Dev test inbox

[Deutsch](README.de.md)

This OpenTofu root runs a receive-only mailbox for a dedicated Configurator test identity. It creates a small Ubuntu VM in the Dev operator project and two records in the existing operator DNS zone. The mailbox survives teardown of disposable customer landing zones.

The recipient is `lzc-e2e@auth-test.dev.landing-zone.runs.onstackit.cloud`. Public SMTP accepts this exact recipient. From the trusted IPv4 address, the dedicated SSH reader key can list recent message IDs and retrieve one message. The operator uses a separate key for administration. The reader lists messages received within one hour. An hourly job removes older mail.

## Operation

Use OpenTofu 1.12.6 and the checked-in provider lock. Configure the Dev provisioning credential via `STACKIT_SERVICE_ACCOUNT_KEY_PATH`, and the DNS credential via `dns_key_path`. Pin an official x86 Ubuntu 24.04 image and provide two distinct SSH public keys and the trusted host's IPv4 /32. Use the existing Dev operator S3 backend with the dedicated key `lzc-dev/eu01/dev-test-inbox/terraform.tfstate` and its own OpenTofu encryption passphrase. Keep that passphrase, private SSH keys and backend credentials in operator secret storage. Serialize changes on a single operator host.

Run `tofu init -lockfile=readonly -backend-config=PRIVATE_BACKEND_FILE`, then `tofu plan -var-file=PRIVATE_INPUTS -out=PRIVATE_PLAN` and apply the reviewed plan. Verify the MX and A records, SMTP delivery, rejection of unknown recipients and relay, and the reader with a synthetic message before registering the test identity.

## Test access

Pin the server's SSH host key. Open a noninteractive SSH connection to `inbox-reader@mx.auth-test.dev.landing-zone.runs.onstackit.cloud` with the reader key and strict host-key checking. Send one line on stdin per connection. `LIST` returns JSON with message IDs and receive times. `GET <id>` returns one RFC 5322 message. Keep message bodies, authentication codes and sessions in the protected test process and out of logs, traces and screenshots. Limit the test identity's permissions to the intended Dev scope.

The separate `lzc-dev-e2e-secrets` instance stores the Dev test identity. Only the operator host is allowlisted. Keep the sensitive OpenTofu output `test_identity_store` inside the provisioning process.
