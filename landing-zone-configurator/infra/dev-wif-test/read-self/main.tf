terraform {
  required_version = "= 1.12.6"
  required_providers {
    stackit = {
      source  = "stackitcloud/stackit"
      version = "0.114.0"
    }
  }
}

data "stackit_resourcemanager_project" "home" {
  project_id = "7dbff805-6788-4d5d-88c0-a5212ac5e90f"
}

output "verified_self" {
  value = data.stackit_resourcemanager_project.home.project_id == "7dbff805-6788-4d5d-88c0-a5212ac5e90f"
}
