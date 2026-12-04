# STACKIT recommends its current public IP ranges for Router destination ACLs.
# A caller can supply reviewed narrower Router egress CIDRs instead.
data "stackit_public_ip_ranges" "audit" {
  count = var.audit_logs == null ? 0 : var.audit_logs.router_egress_cidrs == null ? 1 : 0
}

locals {
  audit_uses_logs = var.audit_logs != null && var.observability == null
  audit_router_egress_cidrs = var.audit_logs == null ? [] : (
    var.audit_logs.router_egress_cidrs == null ? data.stackit_public_ip_ranges.audit[0].cidr_list : var.audit_logs.router_egress_cidrs
  )
  audit_logs_effective_acl = var.audit_logs == null ? [] : sort(distinct(concat(
    var.audit_logs.acl == null ? [] : var.audit_logs.acl,
    local.audit_router_egress_cidrs
  )))
}

###################
## LOGS INSTANCE ##
###################

resource "stackit_logs_instance" "audit" {
  count = local.audit_uses_logs ? 1 : 0

  project_id     = stackit_resourcemanager_project.this.project_id
  display_name   = "${var.naming_pattern}-audit"
  retention_days = var.audit_logs.retention_days
  acl            = local.audit_logs_effective_acl
  description    = "Audit log sink for ${var.naming_pattern}"

  lifecycle {
    precondition {
      condition     = length(local.audit_router_egress_cidrs) > 0
      error_message = "No Telemetry Router egress ranges are available. Refusing to create an audit sink that cannot receive logs; check the STACKIT range lookup or supply reviewed router_egress_cidrs."
    }
  }
}

resource "stackit_logs_access_token" "audit_write" {
  count = local.audit_uses_logs ? 1 : 0

  project_id   = stackit_resourcemanager_project.this.project_id
  instance_id  = stackit_logs_instance.audit[0].instance_id
  display_name = "${var.naming_pattern}-audit-write"
  permissions  = ["write"]
  description  = "Bearer token the telemetry router uses to ingest audit logs"
}

resource "stackit_logs_access_token" "audit_read" {
  count = local.audit_uses_logs ? 1 : 0

  project_id   = stackit_resourcemanager_project.this.project_id
  instance_id  = stackit_logs_instance.audit[0].instance_id
  display_name = "${var.naming_pattern}-audit-read"
  permissions  = ["read"]
  description  = "Read token for querying audit logs, e.g. as a Grafana datasource"
}

######################
## TELEMETRY ROUTER ##
######################

resource "stackit_telemetryrouter_instance" "audit" {
  count = var.audit_logs != null ? 1 : 0

  project_id   = stackit_resourcemanager_project.this.project_id
  display_name = "${var.naming_pattern}-audit"
  description  = "Central ingestion point for STACKIT audit logs"
}

resource "stackit_telemetryrouter_destination" "audit_logs" {
  count = local.audit_uses_logs ? 1 : 0

  project_id   = stackit_resourcemanager_project.this.project_id
  instance_id  = stackit_telemetryrouter_instance.audit[0].instance_id
  display_name = substr("${var.naming_pattern}-audit-logs", 0, 32) # API rejects display names longer than 32 characters
  description  = "Forwards the audit log stream into the Logs instance"

  config = {
    config_type = "OpenTelemetry"
    opentelemetry = {
      uri          = "https://${stackit_logs_instance.audit[0].ingest_otlp_url}"
      bearer_token = stackit_logs_access_token.audit_write[0].access_token
    }
  }
}

resource "stackit_observability_credential" "audit" {
  count = var.audit_logs != null && var.observability != null ? 1 : 0

  project_id  = stackit_resourcemanager_project.this.project_id
  instance_id = stackit_observability_instance.this[0].instance_id
  description = "Telemetry Router audit ingestion"
}

resource "stackit_telemetryrouter_destination" "audit_observability" {
  count = var.audit_logs != null && var.observability != null ? 1 : 0

  project_id   = stackit_resourcemanager_project.this.project_id
  instance_id  = stackit_telemetryrouter_instance.audit[0].instance_id
  display_name = "${substr(var.naming_pattern, 0, 18)}-audit-grafana"
  description  = "Feeds the management Grafana built-in Audit Logs Dashboard"

  config = {
    config_type = "OpenTelemetry"
    opentelemetry = {
      uri = stackit_observability_instance.this[0].otlp_http_logs_url
      basic_auth = {
        username = stackit_observability_credential.audit[0].username
        password = stackit_observability_credential.audit[0].password
      }
    }
  }
  lifecycle {
    precondition {
      condition     = length(local.audit_router_egress_cidrs) > 0
      error_message = "No Telemetry Router egress ranges are available for Observability. Check the STACKIT range lookup or supply reviewed router_egress_cidrs."
    }
  }
}

resource "stackit_telemetryrouter_destination" "audit_archive" {
  count = var.provision_static_credentials && var.audit_logs != null ? 1 : 0

  project_id   = stackit_resourcemanager_project.this.project_id
  instance_id  = stackit_telemetryrouter_instance.audit[0].instance_id
  display_name = substr("${var.naming_pattern}-archive", 0, 32) # API rejects display names longer than 32 characters
  description  = "Archives the audit log stream to object storage for long-term retention"

  config = {
    config_type = "S3"
    s3 = {
      bucket   = stackit_objectstorage_bucket.audit_logs[0].name
      endpoint = trimsuffix(stackit_objectstorage_bucket.audit_logs[0].url_path_style, "/${stackit_objectstorage_bucket.audit_logs[0].name}")
      access_key = {
        id     = stackit_objectstorage_credential.this[0].access_key
        secret = stackit_objectstorage_credential.this[0].secret_access_key
      }
    }
  }
}

resource "stackit_telemetryrouter_access_token" "audit_link" {
  count = var.audit_logs != null ? 1 : 0

  project_id   = stackit_resourcemanager_project.this.project_id
  instance_id  = stackit_telemetryrouter_instance.audit[0].instance_id
  display_name = "${var.naming_pattern}-audit-link"
  description  = "Used by telemetry links to push audit logs into the router"
}

####################
## TELEMETRY LINK ##
####################

locals {
  audit_log_link_scopes = var.audit_logs != null ? coalesce(
    var.audit_logs.link_scopes,
    [{ resource_type = "organization", resource_id = var.organization_id }]
  ) : []
}

# link(org/folder/project) --> telemetry router --+--> OTLP --> logs instance (query)
#                                                 `--> S3   --> audit bucket  (archive)
resource "stackit_telemetrylink" "audit" {
  for_each = { for scope in local.audit_log_link_scopes : "${scope.resource_type}-${scope.resource_id}" => scope }

  resource_type       = each.value.resource_type
  resource_id         = each.value.resource_id
  display_name        = "${var.naming_pattern}-audit"
  description         = "Streams ${each.value.resource_type} audit logs to the platform telemetry router"
  telemetry_router_id = stackit_telemetryrouter_instance.audit[0].instance_id
  access_token        = stackit_telemetryrouter_access_token.audit_link[0].access_token
}

############
## SECRET ##
############

resource "vault_kv_secret_v2" "audit_logs" {
  count = var.audit_logs != null ? 1 : 0

  mount               = stackit_secretsmanager_instance.this.instance_id
  name                = "audit_logs_${replace(var.naming_pattern, "-", "_")}"
  cas                 = 1
  delete_all_versions = true
  data_json = jsonencode(merge(
    {
      QUERY_BACKEND   = local.audit_uses_logs ? "logs" : "observability"
      INGEST_OTLP_URL = local.audit_uses_logs ? "https://${stackit_logs_instance.audit[0].ingest_otlp_url}" : stackit_observability_instance.this[0].otlp_http_logs_url
      QUERY_URL       = local.audit_uses_logs ? "https://${stackit_logs_instance.audit[0].query_url}" : stackit_observability_instance.this[0].logs_url
      DATASOURCE_URL  = local.audit_uses_logs ? "https://${stackit_logs_instance.audit[0].datasource_url}" : stackit_observability_instance.this[0].logs_url
      ROUTER_TOKEN    = stackit_telemetryrouter_access_token.audit_link[0].access_token

      ARCHIVE_BUCKET   = stackit_objectstorage_bucket.audit_logs[0].name
      ARCHIVE_ENDPOINT = trimsuffix(stackit_objectstorage_bucket.audit_logs[0].url_path_style, "/${stackit_objectstorage_bucket.audit_logs[0].name}")
    },
    local.audit_uses_logs ? {
      WRITE_TOKEN = stackit_logs_access_token.audit_write[0].access_token
      READ_TOKEN  = stackit_logs_access_token.audit_read[0].access_token
      } : {
      USERNAME = stackit_observability_credential.audit[0].username
      PASSWORD = stackit_observability_credential.audit[0].password
    }
  ))
}
