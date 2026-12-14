data "stackit_resourcemanager_project" "automation" {
  project_id = var.project_id
}

data "stackit_network" "runner" {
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
      condition     = try(data.stackit_resourcemanager_project.automation.labels.networkArea, "") == var.network_area_id && data.stackit_network.runner.routed == true
      error_message = "The automation project must belong to the requested SNA and use a routed network."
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

resource "stackit_network_interface" "runner" {
  project_id         = var.project_id
  network_id         = data.stackit_network.runner.network_id
  name               = "${var.name}-nic"
  security           = true
  security_group_ids = [stackit_security_group.runner.security_group_id]
}

resource "stackit_server" "runner" {
  project_id         = var.project_id
  name               = var.name
  machine_type       = var.machine_type
  availability_zone  = var.availability_zone
  network_interfaces = [stackit_network_interface.runner.network_interface_id]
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
