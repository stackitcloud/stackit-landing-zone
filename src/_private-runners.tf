locals {
  private_runner_areas = {
    for key, pool in var.private_runner_pools : key => pool.sna_network_area_id != null ? pool.sna_network_area_id : (
      var.connectivity_regions == null ? (pool.region == var.region ? try(module.connectivity[0].network_area_id[pool.network_area_key], null) : null) :
      pool.region == "eu01" ? try(module.connectivity_eu01[0].network_area_id[pool.network_area_key], null) : try(module.connectivity_eu02[0].network_area_id[pool.network_area_key], null)
    )
  }
}

resource "stackit_resourcemanager_project" "automation" {
  for_each = var.private_runner_pools

  name                = "${var.company_code}-pltfm-auto-${each.key}"
  parent_container_id = module.governance.folder_container_ids["platform"]
  owner_email         = var.owner_email
  labels              = merge(local.resource_labels, { region = each.value.region, networkArea = local.private_runner_areas[each.key] })

  lifecycle {
    precondition {
      condition     = local.private_runner_areas[each.key] != null
      error_message = "The runner pool needs an existing SNA ID or a matching regional network area."
    }
  }
}

resource "time_sleep" "runner_membership" {
  for_each = var.private_runner_pools

  create_duration = "30s"
  triggers = {
    project = stackit_resourcemanager_project.automation[each.key].project_id
    area    = local.private_runner_areas[each.key]
  }
}

module "private_runner_eu01" {
  for_each  = { for key, pool in var.private_runner_pools : key => pool if pool.region == "eu01" }
  source    = "./modules/private-runner"
  providers = { stackit = stackit.eu01 }

  project_id            = time_sleep.runner_membership[each.key].triggers.project
  network_area_id       = time_sleep.runner_membership[each.key].triggers.area
  name                  = "${var.company_code}-runner-${each.key}"
  region                = each.value.region
  availability_zone     = coalesce(each.value.availability_zone, "eu01-1")
  network_prefix_length = each.value.network_prefix_length
  machine_type          = each.value.machine_type
  image_id              = each.value.image_id
  ssh_public_key        = each.value.ssh_public_key
  management_ip         = each.value.management_ip
  pool_size             = each.value.pool_size
}

module "private_runner_eu02" {
  for_each  = { for key, pool in var.private_runner_pools : key => pool if pool.region == "eu02" }
  source    = "./modules/private-runner"
  providers = { stackit = stackit.eu02 }

  project_id            = time_sleep.runner_membership[each.key].triggers.project
  network_area_id       = time_sleep.runner_membership[each.key].triggers.area
  name                  = "${var.company_code}-runner-${each.key}"
  region                = each.value.region
  availability_zone     = coalesce(each.value.availability_zone, "eu02-1")
  network_prefix_length = each.value.network_prefix_length
  machine_type          = each.value.machine_type
  image_id              = each.value.image_id
  ssh_public_key        = each.value.ssh_public_key
  management_ip         = each.value.management_ip
  pool_size             = each.value.pool_size
}

# External execution from a connected host remains possible for standalone users.
check "private_namespace_access" {
  assert {
    condition = length(var.landing_zone_namespace_services) == 0 || alltrue([
      for cluster in var.platform_kubernetes : !cluster.network.sna_enabled || anytrue([
        for pool in var.private_runner_pools : pool.region == cluster.region && (
          cluster.network.sna_network_area_id != null ?
          pool.sna_network_area_id == cluster.network.sna_network_area_id :
          pool.sna_network_area_id == null && pool.network_area_key == cluster.network.network_area_key
        )
      ])
    ])
    error_message = "Private namespaces require Kubernetes API access. Configure a runner pool in the same region and SNA or run OpenTofu from a connected host. Provision and register the runner before adding namespaces."
  }
}
