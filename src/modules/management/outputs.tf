output "project_container_id" {
  description = "The container ID of the created STACKIT project."
  value       = stackit_resourcemanager_project.this.container_id
}

output "project_id" {
  description = "The project ID of the created STACKIT project."
  value       = stackit_resourcemanager_project.this.project_id
}

output "project_name" {
  description = "The name of the created STACKIT project."
  value       = stackit_resourcemanager_project.this.name
}

output "service_account_email" {
  description = "The email of the created service account."
  value       = stackit_service_account.automation.email
}

output "secretsmanager_username" {
  description = "The username of the default Secrets Manager user."
  value       = var.provision_static_credentials ? stackit_secretsmanager_user.default[0].username : null
}

output "secretsmanager_password" {
  description = "The password of the default Secrets Manager user."
  value       = var.provision_static_credentials ? stackit_secretsmanager_user.default[0].password : null
  sensitive   = true
}

output "bucket_name_tfstate" {
  description = "The name of the tfstate object storage bucket."
  value       = stackit_objectstorage_bucket.tfstate.name
}
output "secretsmanager_instance_id" {
  description = "The ID of the Secrets Manager instance, usable as the vault mount."
  value       = stackit_secretsmanager_instance.this.instance_id
}

output "audit_logs_instance_id" {
  description = "The ID of the dedicated Logs fallback; null when management Observability handles audit queries."
  value       = try(stackit_logs_instance.audit[0].instance_id, null)
}

output "audit_logs_datasource_url" {
  description = "URL of the active audit query backend (management Observability or dedicated Logs)."
  value       = var.audit_logs == null ? null : var.observability != null ? stackit_observability_instance.this[0].logs_url : stackit_logs_instance.audit[0].datasource_url
}

output "audit_telemetry_router_id" {
  description = "The ID of the Telemetry Router collecting audit logs."
  value       = try(stackit_telemetryrouter_instance.audit[0].instance_id, null)
}

output "audit_logs_bucket_name" {
  description = "The name of the audit archive bucket; null when audit logging is disabled."
  value       = try(stackit_objectstorage_bucket.audit_logs[0].name, null)
}

output "audit_telemetry_router_token" {
  description = "Sensitive ingestion token for additional platform-owned audit links. Never publish in the platform contract."
  value       = try(stackit_telemetryrouter_access_token.audit_link[0].access_token, null)
  sensitive   = true
}

output "audit_grafana_url" {
  description = "Management Grafana audit dashboard search. Null without audit logging or management Observability."
  value       = var.audit_logs != null && var.observability != null ? "${stackit_observability_instance.this[0].grafana_url}/dashboards?query=Audit%20Logs" : null
}
