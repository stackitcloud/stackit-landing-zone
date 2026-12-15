terraform {
  required_version = ">= 1.12.6, < 2.0"
  required_providers {
    stackit = {
      source  = "stackitcloud/stackit"
      version = "= 0.124.0"
    }
  }
}
