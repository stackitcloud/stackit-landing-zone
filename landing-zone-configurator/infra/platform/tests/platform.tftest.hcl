mock_provider "stackit" {
  mock_resource "stackit_scf_organization" {
    defaults = {
      org_id = "00000000-0000-4000-8000-000000000010"
    }
  }
  mock_resource "stackit_postgresflex_instance" {
    defaults = {
      instance_id = "00000000-0000-4000-8000-000000000011"
    }
  }
  mock_resource "stackit_secretsmanager_instance" {
    defaults = {
      instance_id = "00000000-0000-4000-8000-000000000012"
    }
  }
}

variables {
  project_id            = "00000000-0000-4000-8000-000000000001"
  region                = "eu01"
  name_prefix           = "lzc-test"
  cf_platform_id        = "00000000-0000-4000-8000-000000000002"
  cf_quota_id           = "00000000-0000-4000-8000-000000000003"
  database_access_cidrs = ["192.0.2.10/32"]
  secrets_access_cidrs  = ["198.51.100.10/32"]
  database = {
    flavor_id       = "test-flavor"
    version         = "17"
    storage_class   = "test-storage"
    storage_size_gb = 5
    backup_schedule = "0 2 * * *"
    retention_days  = 32
  }
}

run "service_boundaries" {
  command = plan
  assert {
    condition     = stackit_secretsmanager_instance.configurator.acls == toset(["198.51.100.10/32"])
    error_message = "Secrets must be restricted to the configured egress ranges."
  }
  assert {
    condition     = stackit_modelserving_token.configurator.ttl_duration == "2160h"
    error_message = "Model-serving tokens must have a bounded lifetime."
  }
  assert {
    condition     = stackit_modelserving_token.assistant_tests.ttl_duration == "2160h"
    error_message = "The dedicated Assistant test token must also have a bounded lifetime."
  }
  assert {
    condition     = stackit_modelserving_token.assistant_tests.name == "lzc-test-assistant-tests" && stackit_modelserving_token.configurator.name == "lzc-test-chat"
    error_message = "Assistant qualification must have a separate token without renaming the application token."
  }
}

run "reject_public_database_and_secrets" {
  command = plan
  variables {
    database_access_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.database_access_cidrs]
}

run "reject_empty_access_list" {
  command = plan
  variables {
    database_access_cidrs = []
  }
  expect_failures = [var.database_access_cidrs]
}

run "reject_noncanonical_default_route" {
  command = plan
  variables {
    database_access_cidrs = ["192.0.2.1/0"]
  }
  expect_failures = [var.database_access_cidrs]
}

run "reject_public_secrets" {
  command = plan
  variables { secrets_access_cidrs = ["0.0.0.0/0"] }
  expect_failures = [var.secrets_access_cidrs]
}
run "separate_service_networks" {
  command = plan
  assert {
    condition     = toset(stackit_postgresflex_instance.configurator.network.acl) == toset(["192.0.2.10/32"])
    error_message = "Database must use its own ACL, independently of Secrets Manager."
  }
}

run "reject_single_node_production_database" {
  command = plan
  variables { production = true }
  expect_failures = [stackit_postgresflex_instance.configurator]
}
run "production_replica_set" {
  command = plan
  variables {
    production = true
    database = {
      flavor_id       = "2.4-replica"
      version         = "17"
      storage_class   = "premium-perf2-stackit"
      storage_size_gb = 20
      backup_schedule = "0 2 * * *"
      retention_days  = 32
    }
  }
  assert {
    condition     = stackit_postgresflex_instance.configurator.flavor_id == "2.4-replica"
    error_message = "Production needs the selected replica-set flavor."
  }
}

run "dedicated_mcp_org" {
  command = plan
  variables {
    name_prefix = "lzc-dev"
  }
  assert {
    condition     = stackit_scf_organization.mcp[0].name == "lzc-dev-mcp" && stackit_scf_organization.mcp[0].name != stackit_scf_organization.configurator.name
    error_message = "The Dev MCP organization must be isolated from the Configurator organization."
  }
}
