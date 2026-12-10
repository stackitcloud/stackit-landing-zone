resource "stackit_scf_organization" "mcp" {
  count = contains(["lzc-dev", "lzc-prod"], var.name_prefix) ? 1 : 0

  project_id  = var.project_id
  name        = "${var.name_prefix}-mcp"
  platform_id = var.cf_platform_id
  quota_id    = var.cf_quota_id

  lifecycle {
    prevent_destroy = true
  }
}

resource "stackit_scf_organization_manager" "mcp" {
  count = length(stackit_scf_organization.mcp)

  project_id = var.project_id
  org_id     = stackit_scf_organization.mcp[count.index].org_id
}
