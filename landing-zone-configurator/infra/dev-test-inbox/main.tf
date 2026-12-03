locals {
  dev      = jsondecode(file("../mailout/environments/lzc-dev.json"))
  domain   = "auth-test.${local.dev.domain}"
  hostname = "mx.${local.domain}"
  name     = "lzc-dev-test-inbox"
}

provider "stackit" {
  default_region = local.dev.region
}

provider "stackit" {
  alias                    = "dns"
  default_region           = local.dev.region
  service_account_key_path = var.dns_key_path
}

data "stackit_image" "ubuntu" {
  project_id = local.dev.projectId
  image_id   = var.image_id
}

resource "stackit_network" "inbox" {
  project_id  = local.dev.projectId
  name        = local.name
  ipv4_prefix = "192.168.118.0/28"
  routed      = true
}

resource "stackit_security_group" "inbox" {
  project_id = local.dev.projectId
  name       = local.name
  stateful   = true
}

resource "stackit_security_group_rule" "inbox" {
  for_each = {
    smtp = { cidr = "0.0.0.0/0", port = 25 }
    ssh  = { cidr = var.operator_cidr, port = 22 }
  }

  project_id        = local.dev.projectId
  security_group_id = stackit_security_group.inbox.security_group_id
  direction         = "ingress"
  ether_type        = "IPv4"
  ip_range          = each.value.cidr
  protocol          = { name = "tcp" }
  port_range        = { min = each.value.port, max = each.value.port }
}

resource "stackit_network_interface" "inbox" {
  project_id         = local.dev.projectId
  network_id         = stackit_network.inbox.network_id
  name               = local.name
  security           = true
  security_group_ids = [stackit_security_group.inbox.security_group_id]
}

resource "stackit_public_ip" "inbox" {
  project_id           = local.dev.projectId
  network_interface_id = stackit_network_interface.inbox.network_interface_id
}

resource "stackit_server" "inbox" {
  project_id         = local.dev.projectId
  name               = local.name
  machine_type       = "g2i.1"
  availability_zone  = "eu01-1"
  boot_volume        = { source_type = "image", source_id = var.image_id, size = 20 }
  network_interfaces = [stackit_network_interface.inbox.network_interface_id]
  user_data = "#cloud-config\n${yamlencode({
    users = [
      { name = "inbox-admin", groups = ["sudo"], sudo = "ALL=(ALL) NOPASSWD:ALL", shell = "/bin/bash", ssh_authorized_keys = [var.admin_public_key] },
      { name = "inbox-reader", shell = "/bin/sh", ssh_authorized_keys = ["restrict,command=\"/usr/local/bin/read-inbox\" ${var.reader_public_key}"] }
    ]
    disable_root = true
    ssh_pwauth   = false
    write_files = [
      { path = "/usr/local/sbin/setup-inbox", permissions = "0700", content = templatefile("${path.module}/setup.sh.tftpl", { domain = local.domain, hostname = local.hostname }) },
      { path = "/etc/lzc-inbox-reader.py", permissions = "0444", content = file("${path.module}/read.py") }
    ]
    runcmd = [["/usr/local/sbin/setup-inbox"]]
  })}"

  lifecycle {
    precondition {
      condition     = can(regex("(?i)ubuntu.*(24[.]04|noble)", data.stackit_image.ubuntu.name))
      error_message = "Use an Ubuntu 24.04 image for this mailbox configuration."
    }
    precondition {
      condition     = split(" ", var.reader_public_key)[1] != split(" ", var.admin_public_key)[1]
      error_message = "The test reader must use its own restricted key."
    }
  }

  depends_on = [stackit_public_ip.inbox]
}

resource "stackit_dns_record_set" "host" {
  provider = stackit.dns

  project_id = local.dev.dnsProjectId
  zone_id    = local.dev.dnsZoneId
  name       = "${local.hostname}."
  type       = "A"
  records    = [stackit_public_ip.inbox.ip]
  ttl        = 300
}

resource "stackit_dns_record_set" "mail" {
  provider = stackit.dns

  project_id = local.dev.dnsProjectId
  zone_id    = local.dev.dnsZoneId
  name       = "${local.domain}."
  type       = "MX"
  records    = ["10 ${stackit_dns_record_set.host.name}"]
  ttl        = 300
}

output "mailbox" {
  value = "lzc-e2e@${local.domain}"
}

output "host" {
  value = local.hostname
}
