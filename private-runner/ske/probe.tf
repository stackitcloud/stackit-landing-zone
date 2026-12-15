terraform {
  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = ">= 3.0, < 4.0"
    }
  }
}

variable "port" {
  type = number
}

provider "kubernetes" {
  proxy_url              = "http://127.0.0.1:${var.port}"
  host                   = "https://${trimspace(file("/run/lza-ske/hostname"))}"
  cluster_ca_certificate = file("/run/lza-ske/ca.pem")
  token                  = sensitive(trimspace(file("/run/lza-ske/token")))
}

data "kubernetes_config_map_v1" "probe" {
  metadata {
    namespace = "default"
    name      = "kube-root-ca.crt"
  }

  lifecycle {
    postcondition {
      condition     = length(lookup(self.data, "ca.crt", "")) > 0
      error_message = "The expected cluster ConfigMap was not returned."
    }
  }
}
