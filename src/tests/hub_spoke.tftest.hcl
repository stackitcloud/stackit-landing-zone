mock_provider "vault" {}

mock_provider "stackit" {
  mock_resource "stackit_resourcemanager_project" {
    defaults = {
      project_id = "11111111-1111-4111-8111-111111111111"
    }
  }

  mock_resource "stackit_network_area" {
    defaults = {
      network_area_id = "22222222-2222-4222-8222-222222222222"
    }
  }

  mock_resource "stackit_network" {
    defaults = {
      network_id = "33333333-3333-4333-8333-333333333333"
    }
  }

  mock_resource "stackit_secretsmanager_instance" {
    defaults = {
      instance_id = "44444444-4444-4444-8444-444444444444"
    }
  }

  mock_resource "stackit_observability_instance" {
    defaults = {
      instance_id = "55555555-5555-4555-8555-555555555555"
    }
  }

  mock_resource "stackit_objectstorage_credentials_group" {
    defaults = {
      credentials_group_id = "66666666-6666-4666-8666-666666666666"
    }
  }

  mock_resource "stackit_service_account" {
    defaults = {
      email = "mock-service-account@sa.stackit.cloud"
    }
  }

  mock_resource "stackit_routing_table" {
    defaults = {
      routing_table_id = "77777777-7777-4777-8777-777777777777"
    }
  }

  mock_resource "stackit_service_account_key" {
    defaults = {
      json = "{}"
    }
  }

  mock_resource "stackit_network_interface" {
    defaults = {
      network_interface_id = "88888888-8888-4888-8888-888888888888"
    }
  }
}

mock_provider "stackit" {
  alias = "eu01"
  mock_resource "stackit_network" {
    defaults = { network_id = "88888888-8888-4888-8888-888888888888" }
  }
  mock_resource "stackit_security_group" {
    defaults = { security_group_id = "66666666-6666-4666-8666-666666666666" }
  }
  mock_resource "stackit_network_interface" {
    defaults = { network_interface_id = "77777777-7777-4777-8777-777777777777" }
  }
  mock_data "stackit_resourcemanager_project" {
    defaults = { labels = { networkArea = "22222222-2222-4222-8222-222222222222" } }
  }
}

mock_provider "stackit" {
  alias = "eu02"
}

variables {
  owner_email     = "example@digits.schwarz"
  company_name    = "Test Corp"
  company_code    = "tst"
  organization_id = "00000000-0000-0000-0000-000000000000"
  region          = "eu01"

  labels = {
    managed_by  = "opentofu"
    environment = "test"
  }

  rm_folders = {
    platform = {
      name          = "Platform - TST"
      owner_emails  = []
      reader_emails = []
    }
    landing_zones_corporate = {
      name          = "Landing Zones - Corporate - TST"
      owner_emails  = []
      reader_emails = []
    }
    landing_zones_public = {
      name          = "Landing Zones - Public - TST"
      owner_emails  = []
      reader_emails = []
    }
    sandboxes = {
      name          = "Sandboxes - TST"
      owner_emails  = []
      reader_emails = []
    }
  }

  devops = {
    git_flavor             = "git-10"
    allowed_network_ranges = ["0.0.0.0/0"]
  }

  platform_kubernetes = {
    "eu01" = {
      region = "eu01"
      network = {
        sna_enabled = true
      }
      dns = {
        enabled = true
        zones   = ["apps.test-corp.stackit.run"]
      }
      observability = {
        enabled = false
      }
      cluster = {
        name = "pltfmk8s"
        node_pools = [
          {
            name               = "small-a"
            machine_type       = "g3i.4"
            minimum            = 2
            maximum            = 2
            availability_zones = ["eu01-1"]
          },
          {
            name               = "small-b"
            machine_type       = "g3i.4"
            minimum            = 2
            maximum            = 2
            availability_zones = ["eu01-2"]
          }
        ]
      }
    }
  }

  connectivity = {
    dns_zones = {
      "test-corp" = {
        dns_name = "test-corp.stackit.run"
      }
    }
    network_area = {
      ranges                = ["10.0.0.0/16"]
      transfer_network      = "10.255.0.0/24"
      min_prefix_length     = 24
      max_prefix_length     = 28
      default_prefix_length = 25
    }
  }

  sandboxes = []

  landing_zones = {
    "test-corporate" = {
      project_name          = "Test Corporate LZ"
      project_code          = "tcorp"
      owner_email           = "example@digits.schwarz"
      env                   = "test"
      corporate             = true
      network_prefix_length = 25
    }
    "test-public" = {
      project_name = "Test Public LZ"
      project_code = "tpub"
      owner_email  = "example@digits.schwarz"
      env          = "test"
      corporate    = false
    }
  }

  landing_zone_namespace_services = {
    "test-corporate" = {
      namespace      = "tcorp-test"
      dns_subdomain  = "app"
      secretsmanager = true
    }
  }
}

# Validates hub-spoke without firewall: connectivity module is created, no firewall.
# Resource-computed outputs (network_area_id, project_id) are unknown during plan
# and cannot be asserted — a successful plan is the primary validation.
run "hub_spoke_plan" {
  expect_failures = [check.private_namespace_access]
  command         = plan

  assert {
    condition     = output.platform_contract.targets["corporate-eu01-${substr(sha256("default"), 0, 16)}"].kubernetes_clusters.eu01.access_scope == "SNA" && !can(output.platform_contract.targets["public-eu01"].kubernetes_clusters)
    error_message = "Only corporate targets in the cluster SNA may reference private SKE."
  }

  assert {
    condition     = output.platform_contract.targets["corporate-eu01-${substr(sha256("default"), 0, 16)}"].corporate && output.platform_contract.targets["corporate-eu01-${substr(sha256("default"), 0, 16)}"].region == "eu01"
    error_message = "Corporate handoff targets must retain their region and SNA classification."
  }

  assert {
    condition     = output.connectivity_firewall_public_ip == null
    error_message = "Firewall public IP must be null when no firewall is configured."
  }

  assert {
    condition     = length(output.platform_kubernetes_projects) == 1
    error_message = "Expected 1 platform Kubernetes project to be configured."
  }

  assert {
    condition     = output.platform_kubernetes_projects["eu01"].ske_cluster_region == "eu01"
    error_message = "Platform Kubernetes cluster region must be eu01."
  }

  assert {
    condition     = contains(output.platform_kubernetes_projects["eu01"].dns_extension_zones, "apps.test-corp.stackit.run")
    error_message = "Platform Kubernetes DNS extension must include apps.test-corp.stackit.run."
  }

  assert {
    condition     = length(output.landing_zone_projects) == 2
    error_message = "Expected 2 landing zones to be created."
  }

  assert {
    condition     = output.landing_zone_projects["test-corporate"].landing_zone_type == "corporate"
    error_message = "test-corporate must be a corporate landing zone."
  }

  assert {
    condition     = output.landing_zone_projects["test-public"].landing_zone_type == "public"
    error_message = "test-public must be a public landing zone."
  }

}

run "secrets_enforcement_audit_plan" {
  expect_failures = [check.private_namespace_access]
  command         = plan

  variables {
    landing_zone_namespace_services = {
      "test-corporate" = {
        namespace      = "tcorp-test"
        dns_subdomain  = "app"
        secretsmanager = true
        secrets_enforcement = {
          enabled = false
          mode    = "audit"
        }
      }
    }
  }
}

run "secrets_enforcement_strict_plan" {
  expect_failures = [check.private_namespace_access]
  command         = plan

  variables {
    landing_zone_namespace_services = {
      "test-corporate" = {
        namespace      = "tcorp-test"
        dns_subdomain  = "app"
        secretsmanager = true
        secrets_enforcement = {
          enabled = false
          mode    = "strict"
        }
      }
    }
  }
}

run "private_cluster_without_runner" {
  command = plan
  variables {
    landing_zone_namespace_services = {}
  }

  assert {
    condition     = length(output.private_runner_pools) == 0 && length(output.platform_kubernetes_projects) == 1
    error_message = "Cluster provisioning must remain independent of private API consumers."
  }
}

run "automation_pool" {
  command = plan
  variables {
    private_runner_pools = {
      training = {
        pool_size      = 2
        image_id       = "33333333-3333-4333-8333-333333333333"
        management_ip  = "10.0.0.5"
        ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIG9mZmxpbmUtZml4dHVyZQ=="
      }
    }
  }

  assert {
    # Inventory is independent of VM registration and Kubernetes credentials.
    condition     = contains(keys(output.private_runner_routes.clusters), "eu01") && contains(keys(output.private_runner_routes.pools), "training") && stackit_resourcemanager_project.automation["training"].name == "tst-pltfm-auto-training" && length(module.private_runner_eu01) == 1 && length(module.private_runner_eu02) == 0
    error_message = "The platform must create the automation project and only the selected regional pool."
  }
}

run "unknown_runner_area" {
  command = plan
  variables {
    private_runner_pools = {
      training = {
        network_area_key = "missing"
        image_id         = "33333333-3333-4333-8333-333333333333"
        management_ip    = "10.0.0.5"
        ssh_public_key   = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIG9mZmxpbmUtZml4dHVyZQ=="
      }
    }
  }
  expect_failures = [stackit_resourcemanager_project.automation, check.private_namespace_access]
}

run "public_and_corporate_cluster_targets" {
  command = plan

  variables {
    landing_zone_namespace_services = {}
    platform_kubernetes = {
      for scope in ["public", "private"] : scope => {
        region        = "eu01"
        network       = { sna_enabled = scope == "private" }
        dns           = { enabled = false }
        observability = { enabled = false }
        cluster = {
          name = "shared-${scope}"
          node_pools = [{
            name               = "system"
            machine_type       = "g3i.4"
            minimum            = 1
            maximum            = 1
            availability_zones = ["eu01-1"]
          }]
        }
      }
    }
  }
  assert {
    condition = (
      keys(output.platform_contract.targets["public-eu01"].kubernetes_clusters) == ["public"] &&
      output.platform_contract.targets["public-eu01"].kubernetes_clusters.public.access_scope == "PUBLIC" &&
      !can(output.platform_contract.targets["public-eu02"].kubernetes_clusters) &&
      keys(output.platform_contract.targets["corporate-eu01-${substr(sha256("default"), 0, 16)}"].kubernetes_clusters) == ["private"]
    )
    error_message = "Public and private endpoints must stay separate on a mixed platform."
  }
}
