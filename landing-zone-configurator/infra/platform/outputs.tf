output "assistant_test_model_serving_token" {
  description = "Dedicated synthetic-test inference token; transfer only to the assistant-tests CI environment."
  value       = stackit_modelserving_token.assistant_tests.token
  sensitive   = true
}

output "cf_runtime" {
  description = "Sensitive credentials for the later CF runtime root; do not emit into logs."
  sensitive   = true
  value = {
    api_url  = data.stackit_scf_platform.configurator.api_url
    org_id   = stackit_scf_organization.configurator.org_id
    username = stackit_scf_organization_manager.configurator.username
    password = stackit_scf_organization_manager.configurator.password
  }
}

output "service_ids" {
  description = "Platform resources for subsequent runtime configuration; not customer deployments."
  value = {
    database_instance_id = stackit_postgresflex_instance.configurator.instance_id
    secrets_instance_id  = stackit_secretsmanager_instance.configurator.instance_id
    artifacts_bucket     = stackit_objectstorage_bucket.artifacts.name
  }
}

output "model_serving_token" {
  description = "Backend-only inference token for the later CF binding; never include in the frontend."
  sensitive   = true
  value       = stackit_modelserving_token.configurator.token
}

output "database_migration" {
  description = "Database-owner credentials for a short-lived, route-free migration task only."
  sensitive   = true
  value = {
    host     = stackit_postgresflex_instance.configurator.connection_info.write.host
    port     = tostring(stackit_postgresflex_instance.configurator.connection_info.write.port)
    database = stackit_postgresflex_database.configurator.name
    username = stackit_postgresflex_user.migration.username
    password = stackit_postgresflex_user.migration.password
  }
}

output "mcp_cf_runtime" {
  description = "Dedicated MCP organization bootstrap credentials. Keep in private operator storage."
  sensitive   = true
  value = length(stackit_scf_organization.mcp) == 1 ? {
    api_url  = data.stackit_scf_platform.configurator.api_url
    org_id   = stackit_scf_organization.mcp[0].org_id
    username = stackit_scf_organization_manager.mcp[0].username
    password = stackit_scf_organization_manager.mcp[0].password
  } : null
}

output "mcp_cf_target" {
  description = "MCP organization destination metadata without credentials for release-stage verification."
  value = length(stackit_scf_organization.mcp) == 1 ? {
    project_id = var.project_id
    org_id     = stackit_scf_organization.mcp[0].org_id
    org_name   = stackit_scf_organization.mcp[0].name
    api_url    = data.stackit_scf_platform.configurator.api_url
  } : null
}
