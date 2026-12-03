terraform {
  required_providers {
    stackit = {
      source  = "stackitcloud/stackit"
      version = ">= 0.114.0"
    }
  }
}

variable "bootstrap_project_id" {
  type        = string
  description = "Home project ID of the customer-owned service account."
}

variable "service_account_email" {
  type        = string
  description = "Existing service account selected and authorized by the customer."
}

variable "issuer_url" {
  type        = string
  description = "Exact HTTPS issuer URL of the trusted Configurator environment."

  validation {
    condition     = can(regex("^https://[a-z0-9.-]+(/[a-zA-Z0-9._~-]+)*$", var.issuer_url))
    error_message = "Use the HTTPS issuer URL without a query, fragment or trailing slash."
  }
}

variable "workspace_id" {
  type        = string
  description = "Immutable Configurator workspace UUID."

  validation {
    condition     = can(regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", var.workspace_id))
    error_message = "Use a lowercase workspace UUID."
  }
}

variable "profile_id" {
  type        = string
  description = "Immutable Configurator deployment profile UUID."

  validation {
    condition     = can(regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", var.profile_id))
    error_message = "Use a lowercase profile UUID."
  }
}

resource "stackit_service_account_federated_identity_provider" "configurator" {
  project_id            = var.bootstrap_project_id
  service_account_email = var.service_account_email
  name                  = "lzc-${var.profile_id}"
  issuer                = var.issuer_url
  assertions = [
    {
      item     = "aud"
      operator = "equals"
      value    = "sts.accounts.stackit.cloud"
    },
    {
      item     = "sub"
      operator = "equals"
      value    = "lzc:workspace:${var.workspace_id}:profile:${var.profile_id}"
    }
  ]
}
