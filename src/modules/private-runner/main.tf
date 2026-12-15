locals {
  host_names = [for i in range(var.pool_size) : i == 0 ? var.name : format("%s-%02d", var.name, i + 1)]
}

data "stackit_resourcemanager_project" "automation" {
  project_id = var.project_id
}

resource "stackit_network" "pool" {
  count              = var.network_id == null && (var.network_prefix != null || var.network_prefix_length != null) ? 1 : 0
  project_id         = var.project_id
  region             = var.region
  name               = "${var.name}-network"
  ipv4_prefix        = var.network_prefix
  ipv4_prefix_length = var.network_prefix_length
  routed             = true
  depends_on         = [stackit_security_group.runner]
}

data "stackit_network" "runner" {
  count      = var.network_id == null ? 0 : 1
  project_id = var.project_id
  network_id = var.network_id
  region     = var.region
}

resource "stackit_security_group" "runner" {
  project_id  = var.project_id
  name        = "${var.name}-runner"
  stateful    = true
  description = "Private runner management from one internal host"

  lifecycle {
    precondition {
      condition     = try(data.stackit_resourcemanager_project.automation.labels.networkArea, "") == var.network_area_id && length(compact([var.network_id, var.network_prefix, tostring(var.network_prefix_length)])) == 1 && (var.network_id == null ? true : data.stackit_network.runner[0].routed == true)
      error_message = "The automation project must belong to the requested SNA and specify either an existing routed network or a new subnet prefix."
    }
  }
}

resource "stackit_security_group_rule" "management" {
  project_id        = var.project_id
  security_group_id = stackit_security_group.runner.security_group_id
  direction         = "ingress"
  ether_type        = "IPv4"
  ip_range          = "${var.management_ip}/32"
  protocol          = { name = "tcp" }
  port_range        = { min = 22, max = 22 }
}

resource "stackit_key_pair" "management" {
  name       = "${var.name}-management"
  public_key = var.ssh_public_key
}

moved {
  from = stackit_network_interface.runner
  to   = stackit_network_interface.runner[0]
}

resource "stackit_network_interface" "runner" {
  count = var.pool_size

  project_id         = var.project_id
  network_id         = var.network_id == null ? one(stackit_network.pool[*].network_id) : var.network_id
  name               = "${local.host_names[count.index]}-nic"
  security           = true
  security_group_ids = [stackit_security_group.runner.security_group_id]
}

moved {
  from = stackit_server.runner
  to   = stackit_server.runner[0]
}

resource "stackit_server" "runner" {
  count = var.pool_size

  project_id         = var.project_id
  name               = local.host_names[count.index]
  machine_type       = var.machine_type
  availability_zone  = var.availability_zone
  network_interfaces = [stackit_network_interface.runner[count.index].network_interface_id]
  keypair_name       = stackit_key_pair.management.name
  boot_volume = {
    source_type           = "image"
    source_id             = var.image_id
    size                  = 40
    delete_on_termination = true
  }

  # No credentials or registration material in user data or state.
  user_data = <<-CLOUD
    #cloud-config
    ssh_pwauth: false
    disable_root: true
    package_update: true
    packages: [ca-certificates, docker.io]
    runcmd:
      - [systemctl, enable, --now, docker.service]
  CLOUD

  depends_on = [stackit_security_group_rule.management]
}
