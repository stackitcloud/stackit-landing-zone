locals {
  # Preserve the complete project UUID and purpose within S3's 63-character limit.
  bucket_names = {
    for purpose in ["default", "tfstate", "audit-logs"] : purpose => (
      var.bucket_naming == "project-id"
      ? "${substr(var.naming_pattern, 0, 63 - length(purpose) - 38)}-${stackit_resourcemanager_project.this.project_id}-${purpose}"
      : "${var.naming_pattern}-${purpose}"
    )
  }
}

#############
## BUCKETS ##
#############

resource "stackit_objectstorage_bucket" "default" {
  name       = local.bucket_names["default"]
  project_id = stackit_resourcemanager_project.this.project_id
}

resource "stackit_objectstorage_bucket" "tfstate" {
  name       = local.bucket_names["tfstate"]
  project_id = stackit_resourcemanager_project.this.project_id

  depends_on = [
    stackit_objectstorage_bucket.default, # "project.create_conflict","msg":"Two concurrent calls try to create the same project"}]}
  ]
}

resource "stackit_objectstorage_compliance_lock" "this" {
  count = try(var.audit_logs.s3_object_lock, false) ? 1 : 0

  project_id = stackit_resourcemanager_project.this.project_id

  depends_on = [
    stackit_objectstorage_bucket.default,
    stackit_objectstorage_bucket.tfstate,
  ]
}

# Preserve existing archive identity when enabling conditional audit storage.
# Retain this move for upgrades from releases with the unconditional bucket.
moved {
  from = stackit_objectstorage_bucket.audit_logs
  to   = stackit_objectstorage_bucket.audit_logs[0]
}

resource "stackit_objectstorage_bucket" "audit_logs" {
  count = var.audit_logs != null ? 1 : 0

  name       = local.bucket_names["audit-logs"]
  project_id = stackit_resourcemanager_project.this.project_id

  object_lock = try(var.audit_logs.s3_object_lock, false) ? true : null

  depends_on = [
    stackit_objectstorage_bucket.tfstate,       # "project.create_conflict","msg":"Two concurrent calls try to create the same project"}]}
    stackit_objectstorage_compliance_lock.this, # object_lock requires the project lock to exist first
  ]
}

resource "stackit_objectstorage_default_retention" "audit_logs" {
  count = try(var.audit_logs.s3_object_lock, false) ? 1 : 0

  project_id  = stackit_resourcemanager_project.this.project_id
  bucket_name = stackit_objectstorage_bucket.audit_logs[0].name
  days        = var.audit_logs.retention_days

  # GOVERNANCE, not COMPLIANCE: objects can still be removed early by a holder of s3:BypassGovernanceRetention, which keeps the bucket and project destroyable.
  mode = "GOVERNANCE"
}

#################
## CREDENTIALS ##
#################

resource "stackit_objectstorage_credentials_group" "this" {
  project_id = stackit_resourcemanager_project.this.project_id
  name       = var.naming_pattern

  depends_on = [
    stackit_objectstorage_bucket.default,
    stackit_objectstorage_bucket.tfstate,
    stackit_objectstorage_bucket.audit_logs
  ]
}

moved {
  from = stackit_objectstorage_credential.this
  to   = stackit_objectstorage_credential.this[0]
}

resource "stackit_objectstorage_credential" "this" {
  count = var.provision_static_credentials ? 1 : 0

  project_id           = stackit_resourcemanager_project.this.project_id
  credentials_group_id = stackit_objectstorage_credentials_group.this.credentials_group_id
}

moved {
  from = vault_kv_secret_v2.object_storage_credentials
  to   = vault_kv_secret_v2.object_storage_credentials[0]
}

resource "vault_kv_secret_v2" "object_storage_credentials" {
  count = var.provision_static_credentials ? 1 : 0

  mount               = stackit_secretsmanager_instance.this.instance_id
  name                = "object_storage_credentials_${replace(var.naming_pattern, "-", "_")}"
  cas                 = 1
  delete_all_versions = true
  data_json = jsonencode(
    {
      ACCESS_KEY        = stackit_objectstorage_credential.this[0].access_key,
      SECRET_ACCESS_KEY = stackit_objectstorage_credential.this[0].secret_access_key
    }
  )
}
