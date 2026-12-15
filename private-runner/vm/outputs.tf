output "private_address" {
  description = "Runner address reachable from the private management host."
  value       = module.runner.private_address
}

output "pool" {
  description = "Non-secret inventory for registration. Contains private addresses only."
  value       = module.runner.pool
}
