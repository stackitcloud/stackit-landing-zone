module "runner" {
  source = "../../src/modules/private-runner"

  availability_zone = var.availability_zone
  image_id          = var.image_id
  machine_type      = var.machine_type
  management_ip     = var.management_ip
  name              = var.name
  network_area_id   = var.network_area_id
  network_id        = var.network_id
  network_prefix    = var.network_prefix
  project_id        = var.project_id
  region            = var.region
  ssh_public_key    = var.ssh_public_key
  pool_size         = var.pool_size
}

moved {
  from = stackit_network.pool
  to   = module.runner.stackit_network.pool
}

moved {
  from = stackit_security_group.runner
  to   = module.runner.stackit_security_group.runner
}

moved {
  from = stackit_security_group_rule.management
  to   = module.runner.stackit_security_group_rule.management
}

moved {
  from = stackit_key_pair.management
  to   = module.runner.stackit_key_pair.management
}

moved {
  from = stackit_network_interface.runner
  to   = module.runner.stackit_network_interface.runner
}

moved {
  from = stackit_server.runner
  to   = module.runner.stackit_server.runner
}
