resource "stackit_secretsmanager_instance" "test_identity" {
  project_id = local.dev.projectId
  name       = "lzc-dev-e2e-secrets"
  acls       = [var.operator_cidr]

  lifecycle {
    prevent_destroy = true
  }
}

resource "stackit_secretsmanager_user" "test_operator" {
  project_id    = local.dev.projectId
  instance_id   = stackit_secretsmanager_instance.test_identity.instance_id
  description   = "Dev E2E identity provisioning"
  write_enabled = true
}

output "test_identity_store" {
  description = "Operator-only data-plane binding for the isolated Dev test identity."
  sensitive   = true
  value = {
    instance = stackit_secretsmanager_instance.test_identity.instance_id
    username = stackit_secretsmanager_user.test_operator.username
    password = stackit_secretsmanager_user.test_operator.password
  }
}
