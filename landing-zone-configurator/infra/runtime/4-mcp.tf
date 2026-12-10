provider "cloudfoundry" {
  alias    = "mcp"
  api_url  = "https://api.system.01.cf.eu01.stackit.cloud"
  user     = try(var.mcp_cf.username, null)
  password = try(var.mcp_cf.password, null)
}

resource "cloudfoundry_space" "mcp" {
  count = var.mcp_cf == null ? 0 : 1

  provider  = cloudfoundry.mcp
  name      = "mcp"
  org       = var.mcp_cf.org_id
  allow_ssh = false

  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = var.mcp_cf.org_id != var.cf_org_id && var.mcp_cf.org_id != var.runner_cf_org_id
      error_message = "The MCP space must belong to a separate Cloud Foundry organization."
    }
  }
}

resource "cloudfoundry_org_role" "mcp_member" {
  count = length(cloudfoundry_space.mcp)

  provider = cloudfoundry.mcp
  org      = var.mcp_cf.org_id
  username = var.mcp_cf.username
  type     = "organization_user"
}

resource "cloudfoundry_space_role" "mcp_bootstrap" {
  count = length(cloudfoundry_space.mcp)

  provider = cloudfoundry.mcp
  space    = cloudfoundry_space.mcp[count.index].id
  username = var.mcp_cf.username
  type     = "space_developer"

  depends_on = [cloudfoundry_org_role.mcp_member]
}

resource "cloudfoundry_domain" "mcp" {
  count = length(cloudfoundry_space.mcp)

  provider = cloudfoundry.mcp
  name     = var.production ? "mcp.landing-zone.runs.onstackit.cloud" : "mcp-dev.landing-zone.runs.onstackit.cloud"
  org      = var.mcp_cf.org_id
  internal = false

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudfoundry_service_instance" "mcp_release" {
  count = length(cloudfoundry_space.mcp)

  provider              = cloudfoundry.mcp
  name                  = "landing-zone-mcp-release"
  space                 = cloudfoundry_space.mcp[count.index].id
  type                  = "managed"
  service_offering_name = "space-scoped-service-account"
  service_plan_name     = "space-deployer"

  depends_on = [cloudfoundry_space_role.mcp_bootstrap]
}

resource "cloudfoundry_service_credential_binding" "mcp_release" {
  count = length(cloudfoundry_service_instance.mcp_release)

  provider         = cloudfoundry.mcp
  name             = "release"
  service_instance = cloudfoundry_service_instance.mcp_release[count.index].id
  type             = "key"
}

locals {
  mcp_release_key = length(cloudfoundry_service_credential_binding.mcp_release) == 1 ? jsondecode(cloudfoundry_service_credential_binding.mcp_release[0].credential_binding) : null
}
