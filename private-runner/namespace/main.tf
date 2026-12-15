terraform {
  required_version = ">= 1.11"

  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "3.6.0"
    }
  }
}

provider "kubernetes" {
  proxy_url              = "http://127.0.0.1:18443"
  host                   = "https://${trimspace(file("/run/lza-cycle/hostname"))}"
  cluster_ca_certificate = file("/run/lza-cycle/ca.pem")
}

variable "namespace" {
  description = "Dedicated namespace owned by this private state."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^lza-[a-z0-9][a-z0-9-]{0,57}[a-z0-9]$", var.namespace))
    error_message = "Use an isolated lza- namespace."
  }
}

resource "kubernetes_namespace_v1" "landing_zone" {
  metadata {
    name   = var.namespace
    labels = { "stackit.cloud/landing-zone" = var.namespace }
  }
}
