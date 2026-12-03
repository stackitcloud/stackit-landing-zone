locals {
  dev = jsondecode(file("${path.module}/../mailout/environments/lzc-dev.json"))
}

provider "stackit" {
  default_region = local.dev.region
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
