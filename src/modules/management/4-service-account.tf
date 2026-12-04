#####################
## SERVICE ACCOUNT ##
#####################

resource "stackit_service_account" "automation" {
  project_id = stackit_resourcemanager_project.this.project_id
  name       = substr(replace("${var.naming_pattern}-automation", "-", ""), 0, 20)
}

moved {
  from = time_rotating.automation
  to   = time_rotating.automation[0]
}

resource "time_rotating" "automation" {
  count = var.provision_static_credentials ? 1 : 0

  rotation_days = 60
}

moved {
  from = stackit_service_account_key.automation
  to   = stackit_service_account_key.automation[0]
}

resource "stackit_service_account_key" "automation" {
  count = var.provision_static_credentials ? 1 : 0

  project_id            = stackit_resourcemanager_project.this.project_id
  service_account_email = stackit_service_account.automation.email
  ttl_days              = 90

  rotate_when_changed = {
    rotation = time_rotating.automation[0].id
  }
}

resource "stackit_authorization_organization_role_assignment" "sa_owner" {
  resource_id = var.organization_id
  role        = "owner"
  subject     = stackit_service_account.automation.email
}

moved {
  from = vault_kv_secret_v2.service_account_key_automation
  to   = vault_kv_secret_v2.service_account_key_automation[0]
}

resource "vault_kv_secret_v2" "service_account_key_automation" {
  count = var.provision_static_credentials ? 1 : 0

  mount               = stackit_secretsmanager_instance.this.instance_id
  name                = "service_account_key_${replace(var.naming_pattern, "-", "_")}"
  cas                 = 1
  delete_all_versions = true
  data_json           = stackit_service_account_key.automation[0].json
}

##############################
## FEDERATED IDENTITY PROVIDER
##############################

resource "stackit_service_account_federated_identity_provider" "this" {
  for_each = { for idx, fip in var.federated_identity_providers : fip.name => fip }

  project_id            = stackit_resourcemanager_project.this.project_id
  service_account_email = stackit_service_account.automation.email
  name                  = each.value.name
  issuer                = each.value.issuer

  assertions = each.value.assertions
}
