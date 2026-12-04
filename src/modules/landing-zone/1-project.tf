#############
## PROJECT ##
#############

locals {
  project_labels = merge(
    var.network_area_id != null ? { "networkArea" = var.network_area_id } : {},
    var.labels
  )
  labels = length(local.project_labels) > 0 ? local.project_labels : null # provider bug: empty map becomes null after apply
}

resource "stackit_resourcemanager_project" "this" {
  parent_container_id = var.parent_container_id
  name                = var.project_name != null ? var.project_name : var.naming_pattern
  owner_email         = var.owner_email
  labels              = local.labels

  lifecycle {
    precondition {
      condition     = var.provision_static_credentials || (!var.observability.enabled)
      error_message = "This configuration requests a service that issues static credentials. Disable the service to provision a credential-free project."
    }

    ignore_changes = [
      labels
    ]
  }
}
