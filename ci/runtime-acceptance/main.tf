terraform {
  required_providers {
    stackit = {
      source  = "stackitcloud/stackit"
      version = "0.124.0"
    }
  }
  backend "s3" {
    use_path_style              = true
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_metadata_api_check     = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
  }
}
variable "parent" { type = string }
variable "owner" { type = string }
variable "name" { type = string }
provider "stackit" {
  enable_beta_resources = true
}
resource "stackit_resourcemanager_folder" "probe" {
  name                = var.name
  owner_email         = var.owner
  parent_container_id = var.parent
  lifecycle {
    ignore_changes = [labels]
  }
}
