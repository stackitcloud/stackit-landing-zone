locals {
  dev = jsondecode(file("${path.module}/../mailout/environments/lzc-dev.json"))
}

provider "stackit" {
  default_region = local.dev.region
  experiments    = ["iam"]
}

resource "stackit_service_account" "test" {
  project_id = local.dev.projectId
  name       = "lzc-dev-wif-test"
}

output "test_account_email" {
  value = stackit_service_account.test.email
}

# Dedicated fixture identifiers. These do not identify a customer or grant an IAM role.
module "trust" {
  source                = "../modules/customer-federation"
  bootstrap_project_id  = local.dev.projectId
  service_account_email = stackit_service_account.test.email
  issuer_url            = "https://lzc-dev-configurator.apps.01.cf.eu01.stackit.cloud/auth/workloads"
  workspace_id          = "34e8956d-a3c8-4086-b455-1d92b597cb98"
  profile_id            = "4ac12532-eaf7-4f07-841d-3d79830da0bd"
}

variable "legacy_test_public_key" {
  type        = string
  default     = null
  nullable    = true
  description = "Public PEM of a short-lived migration test key. Set to null to revoke exactly this fixture."
  validation {
    condition     = var.legacy_test_public_key == null || can(regex("^-----BEGIN PUBLIC KEY-----[\\s\\S]+-----END PUBLIC KEY-----\\s*$", var.legacy_test_public_key))
    error_message = "Supply only a PEM public key."
  }
}

resource "stackit_service_account_key" "legacy_fixture" {
  count                 = var.legacy_test_public_key == null ? 0 : 1
  project_id            = local.dev.projectId
  service_account_email = stackit_service_account.test.email
  public_key            = var.legacy_test_public_key
  ttl_days              = 1
}

variable "enable_project_metadata_probe" {
  type        = bool
  default     = false
  description = "Temporarily permit the fixture to read only its home project's metadata for a real provider Plan."
}

resource "stackit_authorization_project_custom_role" "fixture_read" {
  count       = var.enable_project_metadata_probe ? 1 : 0
  resource_id = local.dev.projectId
  name        = "lzc-wif-test-metadata"
  description = "Temporary read-only migration probe for the Dev project"
  permissions = ["resource-manager.project.get"]
}

resource "stackit_authorization_project_role_assignment" "fixture_read" {
  count       = var.enable_project_metadata_probe ? 1 : 0
  resource_id = local.dev.projectId
  role        = stackit_authorization_project_custom_role.fixture_read[0].name
  subject     = stackit_service_account.test.email
}
