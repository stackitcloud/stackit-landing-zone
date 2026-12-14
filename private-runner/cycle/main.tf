terraform {
  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = ">= 3.0, < 4.0"
    }
  }
}

provider "kubernetes" {
  host                   = "https://127.0.0.1:18443"
  tls_server_name        = trimspace(file("/run/lza-cycle/hostname"))
  cluster_ca_certificate = file("/run/lza-cycle/ca.pem")
}

resource "kubernetes_config_map_v1" "qualification" {
  metadata {
    name      = "lza-check"
    namespace = "lza-runner-test"
  }
  data = { managed_by = "opentofu" }
}
