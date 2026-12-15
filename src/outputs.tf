output "platform_contract" {
  description = "Non-secret Application handoff. The organization ID is the default CLI namespace; revision changes when exported references change."
  value = {
    schema_version  = 1
    tenant_id       = coalesce(var.platform_contract_namespace, var.organization_id)
    revision        = uuidv5(coalesce(var.platform_contract_namespace, var.organization_id), jsonencode({ organization_id = var.organization_id, targets = local.platform_contract_targets }))
    organization_id = var.organization_id
    targets         = local.platform_contract_targets
  }
}

#############
## OUTPUTS ##
#############

output "governance_folder_ids" {
  description = "Map of governance folder names to their container IDs."
  value       = module.governance.folder_container_ids
}

output "devops_project_id" {
  description = "The project ID of the DevOps project."
  value       = length(module.devops) > 0 ? module.devops[0].project_id : null
}

output "management_project_id" {
  description = "The project ID of the Management project."
  value       = module.management.project_id
}

output "management_bucket_name_tfstate" {
  description = "The name of the Management tfstate object storage bucket."
  value       = module.management.bucket_name_tfstate
}

output "audit_logs_instance_id" {
  description = "The ID of the dedicated audit Logs fallback. Null with management Observability or disabled auditing."
  value       = module.management.audit_logs_instance_id
}

output "audit_logs_datasource_url" {
  description = "URL of the active audit query backend: management Observability or dedicated Logs."
  value       = module.management.audit_logs_datasource_url
}

output "audit_telemetry_router_id" {
  description = "The ID of the Telemetry Router collecting audit logs."
  value       = module.management.audit_telemetry_router_id
}

output "connectivity_network_area_id" {
  description = "The network area ID of the legacy default connectivity area."
  value       = try(module.connectivity[0].network_area_id["default"], null)
}

output "connectivity_network_area_ids_by_area" {
  description = "Map of connectivity network area keys to their IDs."
  value       = coalesce(try(module.connectivity[0].network_area_id, null), {})
}

output "connectivity_network_area_ids_by_region" {
  description = "Map of regions to network area keys and IDs for regional connectivity deployments."
  value = {
    eu01 = coalesce(try(module.connectivity_eu01[0].network_area_id, null), {})
    eu02 = coalesce(try(module.connectivity_eu02[0].network_area_id, null), {})
  }
}

output "connectivity_project_id" {
  description = "The project ID of the legacy default connectivity area."
  value       = try(module.connectivity[0].project_id["default"], null)
}

output "connectivity_project_ids_by_area" {
  description = "Map of connectivity network area keys to their project IDs."
  value       = coalesce(try(module.connectivity[0].project_id, null), {})
}

output "connectivity_firewall_public_ip" {
  description = "The public IP of the legacy default area's primary firewall node."
  value       = try(module.connectivity[0].firewall_public_ip["default"], null)
}

output "connectivity_firewall_public_ips_by_area" {
  description = "Map of network area keys to primary firewall public IPs."
  value       = coalesce(try(module.connectivity[0].firewall_public_ip, null), {})
}

output "connectivity_firewall_backup_public_ip" {
  description = "The public IP of the legacy default area's backup firewall. Null without connectivity.firewall.ha."
  value       = try(module.connectivity[0].firewall_backup_public_ip["default"], null)
}

output "connectivity_firewall_next_hop_ip" {
  description = "The legacy default area's next hop for corporate landing-zone routes."
  value       = try(module.connectivity[0].firewall_next_hop_ip["default"], null)
}

output "connectivity_firewall_next_hop_ips_by_area" {
  description = "Map of network area keys to firewall next-hop IPs."
  value       = coalesce(try(module.connectivity[0].firewall_next_hop_ip, null), {})
}

output "connectivity_vpn_gateway_id" {
  description = "The ID of the legacy default area's VPN gateway."
  value       = try(module.connectivity[0].vpn_gateway_id["default"], null)
}

output "connectivity_vpn_gateway_ids_by_area" {
  description = "Map of network area keys to VPN gateway IDs."
  value       = coalesce(try(module.connectivity[0].vpn_gateway_id, null), {})
}

output "connectivity_vpn_public_ips" {
  description = "Public IPs of the hub VPN gateway tunnels. Configure the remote peer against these."
  value       = coalesce(try(module.connectivity[0].vpn_public_ips, null), {})
}

output "connectivity_vpn_internal_next_hop_ips" {
  description = "Network area side IPs of the hub VPN gateway tunnels."
  value       = coalesce(try(module.connectivity[0].vpn_internal_next_hop_ips, null), {})
}

output "firewall_admin_url" {
  description = "Where to reach the OPNsense web GUI. Only reachable from inside the network area once the policy blocks the WAN."
  value       = try(var.connectivity.firewall, null) != null ? local.firewall_endpoint : null
}

output "connectivity_vpn_connection_ids" {
  description = "Map of hub VPN connection keys to their connection IDs."
  value       = coalesce(try(module.connectivity[0].vpn_connection_ids, null), {})
}

output "platform_kubernetes_projects" {
  description = "Map of platform Kubernetes projects and cluster metadata per key."
  value = merge({
    for k, v in module.platform_kubernetes : k => {
      project_id                = v.project_id
      project_name              = v.project_name
      ske_cluster_name          = v.ske_cluster_name
      ske_cluster_region        = v.ske_cluster_region
      observability_instance_id = v.observability_instance_id
      dns_extension_zones       = v.dns_extension_zones
    }
    }, {
    for k, v in module.platform_kubernetes_eu01 : k => {
      project_id                = v.project_id
      project_name              = v.project_name
      ske_cluster_name          = v.ske_cluster_name
      ske_cluster_region        = v.ske_cluster_region
      observability_instance_id = v.observability_instance_id
      dns_extension_zones       = v.dns_extension_zones
    }
    }, {
    for k, v in module.platform_kubernetes_eu02 : k => {
      project_id                = v.project_id
      project_name              = v.project_name
      ske_cluster_name          = v.ske_cluster_name
      ske_cluster_region        = v.ske_cluster_region
      observability_instance_id = v.observability_instance_id
      dns_extension_zones       = v.dns_extension_zones
    }
  })
}

output "sandbox_projects" {
  description = "The created sandbox projects."
  value       = length(module.sandboxes) > 0 ? module.sandboxes[0].projects : {}
}

output "landing_zone_projects" {
  description = "Map of landing zone project IDs."
  value = merge({
    for k, v in module.landing_zone : k => {
      project_id                     = v.project_id
      project_name                   = v.project_name
      dns_zone_name                  = v.dns_zone_dns_name
      secretsmanager_instance_id     = v.secretsmanager_instance_id
      observability_instance_id      = v.observability_instance_id
      observability_grafana_url      = v.observability_grafana_url
      git_instance_id                = v.git_instance_id
      observability_metrics_push_url = v.observability_metrics_push_url
      landing_zone_type              = v.landing_zone_type
      connected_network_area_id      = v.connected_network_area_id == null ? "" : v.connected_network_area_id
    }
    }, {
    for k, v in module.landing_zone_eu01 : k => {
      project_id                     = v.project_id
      project_name                   = v.project_name
      dns_zone_name                  = v.dns_zone_dns_name
      secretsmanager_instance_id     = v.secretsmanager_instance_id
      observability_instance_id      = v.observability_instance_id
      observability_grafana_url      = v.observability_grafana_url
      git_instance_id                = v.git_instance_id
      observability_metrics_push_url = v.observability_metrics_push_url
      landing_zone_type              = v.landing_zone_type
      connected_network_area_id      = v.connected_network_area_id == null ? "" : v.connected_network_area_id
    }
    }, {
    for k, v in module.landing_zone_eu02 : k => {
      project_id                     = v.project_id
      project_name                   = v.project_name
      dns_zone_name                  = v.dns_zone_dns_name
      secretsmanager_instance_id     = v.secretsmanager_instance_id
      observability_instance_id      = v.observability_instance_id
      observability_grafana_url      = v.observability_grafana_url
      git_instance_id                = v.git_instance_id
      observability_metrics_push_url = v.observability_metrics_push_url
      landing_zone_type              = v.landing_zone_type
      connected_network_area_id      = v.connected_network_area_id == null ? "" : v.connected_network_area_id
    }
  })
}

output "landing_zone_namespace_demo_samples" {
  description = "Demo sample references for namespace services."
  value       = nonsensitive(module.namespace_service_demo.samples)
}

output "audit_grafana_url" {
  description = "Open management Grafana and select the built-in Audit Logs Dashboard. Null unless audit_logs and observability are enabled."
  value       = module.management.audit_grafana_url
}

output "private_runner_pools" {
  description = "Non-secret pool inventory for STACKIT Git registration. Presence does not establish operational readiness."
  value       = { for key, instance in merge(module.private_runner_eu01, module.private_runner_eu02) : key => instance.pool }
}

output "private_runner_routes" {
  description = "Cluster placement and runner inventory for private registration. Only private clusters are included."
  value = {
    clusters = {
      for key, cluster in merge(module.platform_kubernetes, module.platform_kubernetes_eu01, module.platform_kubernetes_eu02) : key => {
        name            = cluster.ske_cluster_name
        project_id      = cluster.project_id
        region          = cluster.ske_cluster_region
        network_area_id = cluster.private_network_area_id
      } if var.platform_kubernetes[key].network.sna_enabled
    }
    pools = { for key, instance in merge(module.private_runner_eu01, module.private_runner_eu02) : key => instance.pool }
  }
}
