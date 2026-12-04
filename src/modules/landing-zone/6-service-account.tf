#####################
## SERVICE ACCOUNT ##
#####################

resource "stackit_service_account" "automation" {
  project_id = stackit_resourcemanager_project.this.project_id
  name       = substr(replace("${var.naming_pattern}-automation", "-", ""), 0, 20)
}

moved {
  from = time_rotating.key_rotate
  to   = time_rotating.key_rotate[0]
}

resource "time_rotating" "key_rotate" {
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
    rotation = time_rotating.key_rotate[0].id
  }
}
