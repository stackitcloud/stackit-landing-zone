#####################
## SECRETS MANAGER ##
#####################

resource "stackit_secretsmanager_instance" "this" {
  project_id = stackit_resourcemanager_project.this.project_id
  name       = "${var.naming_pattern}-default"
}

moved {
  from = stackit_secretsmanager_user.default
  to   = stackit_secretsmanager_user.default[0]
}

resource "stackit_secretsmanager_user" "default" {
  count = var.provision_static_credentials ? 1 : 0

  project_id    = stackit_resourcemanager_project.this.project_id
  instance_id   = stackit_secretsmanager_instance.this.instance_id
  description   = "Default user for accessing the Secrets Manager"
  write_enabled = true
}
