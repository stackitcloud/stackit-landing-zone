terraform {
  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = ">= 3.0, < 4.0"
    }
  }
}

provider "kubernetes" {
  proxy_url              = "http://127.0.0.1:18443"
  host                   = "https://${trimspace(file("/run/lza-cycle/hostname"))}"
  cluster_ca_certificate = file("/run/lza-cycle/ca.pem")
}

resource "kubernetes_config_map_v1" "qualification" {
  metadata {
    name      = "lza-check"
    namespace = "lza-runner-test"
  }
  data = { managed_by = "opentofu" }
}
