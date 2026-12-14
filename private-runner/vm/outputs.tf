output "private_address" {
  description = "Runner address reachable from the private management host."
  value       = stackit_network_interface.runner.ipv4
}
