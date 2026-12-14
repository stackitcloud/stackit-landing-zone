mock_provider "stackit" {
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
    defaults = { labels = { networkArea = "11111111-1111-4111-8111-111111111111" } }
  }
  mock_data "stackit_network" {
    defaults = { routed = true }
  }
}
variables {
  project_id      = "22222222-2222-4222-8222-222222222222"
  network_id      = "33333333-3333-4333-8333-333333333333"
  network_area_id = "11111111-1111-4111-8111-111111111111"
  management_ip   = "10.10.1.2"
  ssh_public_key  = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIG9mZmxpbmUtZml4dHVyZQ=="
  name            = "private-test"
  image_id        = "44444444-4444-4444-8444-444444444444"
}
run "private_only" {
  assert {
    condition     = stackit_server.runner[0].boot_volume.delete_on_termination == true
    error_message = "Remove the dedicated boot disk when the runner is retired."
  }
  command = plan
  module { source = "../../src/modules/private-runner" }
  assert {
    condition     = stackit_security_group_rule.management.ip_range == "10.10.1.2/32" && stackit_network_interface.runner[0].security && length(stackit_server.runner[0].network_interfaces) == 1
    error_message = "Use exactly one secured NIC and a single management address."
  }
}
run "deny_wrong_area" {
  command = plan
  module { source = "../../src/modules/private-runner" }
  variables { network_area_id = "55555555-5555-4555-8555-555555555555" }
  expect_failures = [stackit_security_group.runner]
}
run "deny_public_admin" {
  command = plan
  module { source = "../../src/modules/private-runner" }
  variables { management_ip = "203.0.113.1" }
  expect_failures = [var.management_ip]
}
run "deny_unrouted" {
  command = plan
  module { source = "../../src/modules/private-runner" }
  override_data {
    target = data.stackit_network.runner
    values = { routed = false }
  }
  expect_failures = [stackit_security_group.runner]
}
run "two_hosts" {
  command = plan
  module { source = "../../src/modules/private-runner" }
  variables { pool_size = 2 }
  assert {
    condition     = length(stackit_server.runner) == 2 && length(stackit_network_interface.runner) == 2 && stackit_server.runner[0].name == "private-test" && stackit_server.runner[1].name == "private-test-02"
    error_message = "Each host needs its own NIC and a stable name."
  }
}
run "reject_fraction" {
  command = plan
  module { source = "../../src/modules/private-runner" }
  variables { pool_size = 1.5 }
  expect_failures = [var.pool_size]
}
run "new_network" {
  command = plan
  module { source = "../../src/modules/private-runner" }
  variables {
    network_id     = null
    network_prefix = "10.10.2.0/24"
  }
  assert {
    condition     = stackit_network.pool[0].routed && length(data.stackit_network.runner) == 0
    error_message = "Create a separate routed subnet."
  }
}
run "ambiguous_network" {
  command = plan
  module { source = "../../src/modules/private-runner" }
  variables { network_prefix = "10.10.2.0/24" }
  expect_failures = [stackit_security_group.runner]
}
