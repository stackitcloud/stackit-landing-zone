output "private_address" {
  description = "Runner address reachable from the private management host."
  value       = stackit_network_interface.runner[0].ipv4
}

output "pool" {
  description = "Non-secret inventory for registration. Contains private addresses only."
  value = {
    project_id      = var.project_id
    network_area_id = var.network_area_id
    region          = var.region
    hosts           = { for i, nic in stackit_network_interface.runner : local.host_names[i] => nic.ipv4 }
  }
}
