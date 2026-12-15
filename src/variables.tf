variable "bucket_naming" {
  type        = string
  description = "Object Storage bucket naming scheme: legacy preserves existing names; project-id includes the complete owning project UUID for STACKIT-wide uniqueness. Changing this for existing buckets requires a reviewed migration."
  default     = "project-id"

  validation {
    condition     = contains(["legacy", "project-id"], var.bucket_naming)
    error_message = "Bucket naming must be legacy or project-id."
  }
}

#############
## GENERAL ##
#############

variable "owner_email" {
  type        = string
  description = "Email address of the owner. Required for STACKIT resource manager."
}

variable "company_name" {
  type        = string
  description = "Name of the company."
}

variable "company_code" {
  type        = string
  description = "Company code used in resource naming conventions."
}

variable "organization_id" {
  type        = string
  description = "Container ID of the root organization."
}

variable "rm_folder_parent_id" {
  type        = string
  description = "ID of the parent folder under which the resource manager folders will be created. If not provided, the resource manager folders will be created under the organization."
  default     = null
}

variable "region" {
  type        = string
  description = "STACKIT region for regional resources."
  default     = "eu01"
}

variable "platform_kubernetes_kube_config_override" {
  type        = string
  description = "Optional raw kubeconfig used by kubernetes/helm platform providers when no platform_kubernetes module output is available."
  default     = null
  sensitive   = true
}

variable "platform_contract_namespace" {
  type        = string
  description = "Optional stable UUID namespace for Application handoff; defaults to the organization ID for independent CLI use. This is metadata, not an authorization boundary."
  default     = null

  validation {
    condition     = var.platform_contract_namespace == null ? true : can(regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", var.platform_contract_namespace))
    error_message = "The platform contract namespace must be a UUID."
  }
}

variable "labels" {
  type        = map(string)
  description = "Additional labels to apply to all resources."
  default     = {}
}

variable "organization_owners" {
  type        = list(string)
  description = "List of organization owners."
  default     = []
}

variable "organization_auditors" {
  type        = list(string)
  description = "List of organization auditors."
  default     = []
}

variable "devops" {
  type = object({
    git_flavor             = optional(string, null)
    allowed_network_ranges = optional(list(string), ["0.0.0.0/0"])
  })
  description = "DevOps module configuration. Set to null to skip deployment."
  default     = null
}

variable "platform_kubernetes" {
  type = map(object({
    region = string
    network = optional(object({
      sna_enabled               = optional(bool, false)
      sna_network_area_id       = optional(string, null)
      network_area_key          = optional(string, "default")
      firewall_next_hop_ip      = optional(string, null)
      sna_network_prefix_length = optional(number, 24)
    }), {})
    dns = optional(object({
      enabled      = optional(bool, true)
      create_zones = optional(bool, true)
      zones        = optional(list(string), [])
      gateway_api  = optional(bool, true)
    }), {})
    observability = optional(object({
      enabled   = optional(bool, true)
      plan_name = optional(string, "Observability-Starter-EU01")
      acl       = optional(list(string), [])
      name      = optional(string, null)
    }), {})
    encrypted_volumes = optional(object({
      enabled            = optional(bool, false)
      storage_class_name = optional(string, "stackit-encrypted-premium")
      kms_keyring_name   = optional(string, "ske-volume-keyring")
      kms_key_name       = optional(string, "ske-volume-key")
      kms_key_version    = optional(string, "1")
    }), {})
    debug_bastion = optional(object({
      enabled             = optional(bool, false)
      name                = optional(string, null)
      availability_zone   = optional(string, null)
      machine_type        = optional(string, "g2i.1")
      image_id            = optional(string, "7b10e105-295b-4369-b6e0-567ec940a02b")
      boot_volume_size    = optional(number, 20)
      ssh_public_key      = optional(string, null)
      ssh_public_key_path = optional(string, "~/.ssh/id_rsa.pub")
      ssh_allowed_cidrs   = optional(list(string), ["0.0.0.0/0"])
      assign_public_ip    = optional(bool, true)
      install_kubectl     = optional(bool, true)
    }), {})
    role_assignments = optional(list(object({
      role    = string
      subject = string
    })), [])
    cluster = object({
      name                   = string
      kubernetes_version_min = optional(string, null)
      node_pools = optional(list(object({
        name                    = string
        machine_type            = string
        minimum                 = number
        maximum                 = number
        availability_zones      = list(string)
        allow_system_components = optional(bool, false)
        volume_size             = optional(number, 20)
        volume_type             = optional(string, "storage_premium_perf1")
        os_name                 = optional(string, "flatcar")
        labels                  = optional(map(string), {})
        })), [
        {
          name                    = "system"
          machine_type            = "g3i.4"
          minimum                 = 2
          maximum                 = 2
          availability_zones      = ["eu01-1"]
          allow_system_components = true
          volume_size             = 20
          volume_type             = "storage_premium_perf1"
          os_name                 = "flatcar"
          labels = {
            "workload-role" = "system"
          }
        },
        {
          name                    = "application"
          machine_type            = "g3i.4"
          minimum                 = 2
          maximum                 = 2
          availability_zones      = ["eu01-2"]
          allow_system_components = false
          volume_size             = 20
          volume_type             = "storage_premium_perf1"
          os_name                 = "flatcar"
          labels = {
            "workload-role" = "application"
          }
        }
      ])
      maintenance = optional(object({
        enable_kubernetes_version_updates    = optional(bool, true)
        enable_machine_image_version_updates = optional(bool, true)
        start                                = optional(string, "01:00:00Z")
        end                                  = optional(string, "02:00:00Z")
      }), {})
    })
  }))
  description = "Map of central, region-scoped platform Kubernetes deployments. Empty map skips deployment."
  default     = {}
}

variable "observability" {
  type = object({
    plan_name                              = optional(string, "Observability-Starter-EU01")
    acl                                    = optional(list(string), [])
    logs_retention_days                    = optional(number)
    traces_retention_days                  = optional(number)
    metrics_retention_days                 = optional(number)
    metrics_retention_days_5m_downsampling = optional(number)
    metrics_retention_days_1h_downsampling = optional(number)
  })
  description = "Observability instance configuration for the management module. Omitted or null retention uses the service plan defaults. Monitoring plans require both retention fields to be omitted or null. Set to null to skip observability deployment."
  default     = null

  validation {
    condition = var.observability == null || var.audit_logs == null ? true : !can(regex(
      "^Observability-(Monitoring-|Frontend|Metrics-?Endpoint)", var.observability.plan_name
    ))
    error_message = "Central audit dashboards require a logs-capable Observability plan (for example Observability-Starter-EU01). Monitoring, Frontend and MetricsEndpoint plans cannot receive audit logs. Choose a logs-capable plan or set observability to null to keep audit delivery to Logs/S3 only."
  }

  validation {
    condition = var.observability == null ? true : (
      !startswith(var.observability.plan_name, "Observability-Monitoring-") ||
      (var.observability.logs_retention_days == null && var.observability.traces_retention_days == null)
    )
    error_message = "Monitoring plans do not support logs or traces retention. Omit logs_retention_days and traces_retention_days or set them to null."
  }

  validation {
    condition = var.observability == null ? true : (
      !can(regex("^Observability-(Frontend|Metrics-?Endpoint)", var.observability.plan_name)) ||
      alltrue([for value in [var.observability.logs_retention_days, var.observability.traces_retention_days, var.observability.metrics_retention_days, var.observability.metrics_retention_days_5m_downsampling, var.observability.metrics_retention_days_1h_downsampling] : value == null])
    )
    error_message = "Frontend and MetricsEndpoint plans do not support retention overrides. Omit all retention fields or set them to null."
  }

  validation {
    condition = var.observability == null ? true : alltrue([
      for value in [var.observability.logs_retention_days, var.observability.traces_retention_days] : value == null ? true : value >= 1 && value <= 30 && floor(value) == value
    ])
    error_message = "Logs and traces retention must be omitted, null or a whole number from 1 to 30 days."
  }

  validation {
    condition = var.observability == null ? true : alltrue([
      for value in [var.observability.metrics_retention_days, var.observability.metrics_retention_days_5m_downsampling, var.observability.metrics_retention_days_1h_downsampling] : value == null ? true : value >= 1 && value <= 780 && floor(value) == value
    ])
    error_message = "Metrics retention must be omitted, null or a whole number from 1 to 780 days."
  }
}

variable "audit_logs" {
  type = object({
    managed_resources   = optional(bool, false)
    router_egress_cidrs = optional(list(string), null)
    retention_days      = optional(number, 180)
    acl                 = optional(list(string), ["0.0.0.0/0"])
    s3_object_lock      = optional(bool, true)
    link_scopes = optional(list(object({
      resource_type = string # organization, folder, project
      resource_id   = string
    })), null)
  })
  description = "Audit log routing for the management module. A Telemetry Link streams audit events into a Telemetry Router, which sends them to S3 and exactly one query backend: management Observability when configured (feeding its built-in Grafana Audit Logs Dashboard), otherwise a dedicated Logs instance. Switching existing Dev platforms to Observability removes the dedicated Logs instance, its tokens, destination and historical records. audit_logs.acl controls fallback Logs client access; observability.acl controls Observability client access. link_scopes defaults to a link for organization events only, without inherited project/folder coverage. managed_resources adds automatic links for all managed projects and folders in the platform region; it cannot be combined with explicit link_scopes or other deployment regions. retention_days controls the protected archive and, only without Observability, the fallback Logs instance. Observability uses its own plan retention. s3_object_lock defaults to true (also when explicitly null) and enables GOVERNANCE-mode WORM protection for the archive bucket, which is not cleanly reversible. Set to null to skip audit logs deployment. router_egress_cidrs defaults to the current public STACKIT IP ranges from the native provider data source; these are added to the Logs and, when enabled, management Observability ACLs so the Telemetry Router can ingest. Supply a non-empty explicit IPv4 CIDR list to restrict that service allowance to reviewed Router egress addresses. These are network allowances, not identities; authentication remains required."
  default     = null

  validation {
    condition = var.audit_logs == null ? true : var.audit_logs.router_egress_cidrs == null ? true : (
      length(var.audit_logs.router_egress_cidrs) > 0 && alltrue([
        for cidr in var.audit_logs.router_egress_cidrs : can(cidrnetmask(cidr))
      ])
    )
    error_message = "audit_logs.router_egress_cidrs must be null for automatic STACKIT public ranges, or a non-empty list of IPv4 CIDRs for reviewed Telemetry Router egress."
  }

  validation {
    condition     = var.audit_logs == null ? true : !var.audit_logs.managed_resources || var.audit_logs.link_scopes == null
    error_message = "Automatic managed audit coverage cannot be combined with explicit link_scopes. Keep existing explicit scopes and review their State/imports before opting in."
  }

}

variable "federated_identity_providers" {
  type = list(object({
    name   = string
    issuer = string
    assertions = list(object({
      item     = string
      operator = string
      value    = string
    }))
  }))
  description = "List of federated identity providers to configure for the management service account."
  default     = []
}

variable "rm_folders" {
  type = map(object({
    name          = string
    description   = optional(string, null)
    owner_emails  = list(string)
    reader_emails = list(string)
  }))
  description = "Map of resource manager folders to create under the root organization. Folder descriptions are unsupported; omit description or leave it empty."
  default = {
    platform = {
      name          = "Platform"
      owner_emails  = []
      reader_emails = []
    }
    landing_zones_corporate = {
      name          = "Landing Zones - Corporate"
      owner_emails  = []
      reader_emails = []
    }
    landing_zones_public = {
      name          = "Landing Zones - Public"
      owner_emails  = []
      reader_emails = []
    }
    sandboxes = {
      name          = "Sandboxes"
      owner_emails  = []
      reader_emails = []
    }
  }

  validation {
    condition     = alltrue([for folder in values(var.rm_folders) : length(folder.name) >= 1 && length(folder.name) <= 40])
    error_message = "Every rm_folders[*].name must be between 1 and 40 characters, as required by the STACKIT Resource Manager API."
  }

  validation {
    condition     = alltrue([for folder in values(var.rm_folders) : trimspace(coalesce(folder.description, " ")) == ""])
    error_message = "Resource Manager folder descriptions are not supported by the reviewed STACKIT provider. Remove non-empty rm_folders[*].description values; they must not be silently discarded."
  }
}

##################
## CONNECTIVITY ##
##################

variable "connectivity" {
  type = object({
    naming_pattern = optional(string, null)
    dns_zones = optional(map(object({
      dns_name         = string
      network_area_key = optional(string, "default")
      region           = optional(string, null)
      name             = optional(string, null)
      contact_email    = optional(string, null)
      type             = optional(string, "primary")
      acl              = optional(string, null)
      description      = optional(string, null)
      default_ttl      = optional(number, 3600)
    })), {})
    network_area = optional(object({
      ranges                = list(string)
      transfer_network      = string
      min_prefix_length     = optional(number, 24)
      max_prefix_length     = optional(number, 28)
      default_prefix_length = optional(number, 28)
      # Unset means the STACKIT resolvers of var.region, see modules/connectivity/1-network-area.tf.
      default_nameservers = optional(list(string), null)
    }), null)
    network_areas = optional(map(object({
      name                  = optional(string, null)
      ranges                = list(string)
      transfer_network      = string
      min_prefix_length     = optional(number, 24)
      max_prefix_length     = optional(number, 28)
      default_prefix_length = optional(number, 28)
      default_nameservers   = optional(list(string), null)
    })), null)
    firewall = optional(object({
      zone                     = string
      flavor                   = string
      name                     = string
      volume_performance_class = optional(string, "storage_premium_perf4")
      volume_size              = optional(number, 16)
      lan_network_range        = string
      wan_network_range        = string
      lan_ip                   = optional(string, null)
      wan_ip                   = optional(string, null)

      # Active/passive CARP pair. Adds a second appliance in backup_zone and a CARP
      # virtual IP on the LAN that replaces the primary's LAN IP as the next hop the
      # landing zone routes point at, so a node failure never touches the routes.
      # See docs/architecture.md#high-availability-optional.
      ha = optional(object({
        backup_zone   = string
        backup_name   = optional(string, null) # defaults to "<name>-backup"
        backup_lan_ip = optional(string, null) # defaults to the 6th address of lan_network_range
        backup_wan_ip = optional(string, null) # defaults to the 6th address of wan_network_range
        lan_vip       = optional(string, null) # defaults to the 7th address of lan_network_range
        vhid          = optional(number, 1)
      }), null)
    }), null)
    firewalls = optional(map(object({
      zone                     = string
      flavor                   = string
      name                     = string
      volume_performance_class = optional(string, "storage_premium_perf4")
      volume_size              = optional(number, 16)
      lan_network_range        = string
      wan_network_range        = string
      lan_ip                   = optional(string, null)
      wan_ip                   = optional(string, null)
      ha = optional(object({
        backup_zone   = string
        backup_name   = optional(string, null)
        backup_lan_ip = optional(string, null)
        backup_wan_ip = optional(string, null)
        lan_vip       = optional(string, null)
        vhid          = optional(number, 1)
      }), null)
    })), null)
    vpn = optional(object({
      display_name = optional(string, null)
      plan_id      = optional(string, "p100")
      routing_type = optional(string, "ROUTE_BASED")
      availability_zones = object({
        tunnel1 = string
        tunnel2 = string
      })
      connections = optional(map(object({
        display_name   = optional(string, null)
        enabled        = optional(bool, true)
        local_subnets  = optional(list(string), null)
        remote_subnets = optional(list(string), null)
        static_routes  = optional(list(string), null)
        tunnel1 = object({
          remote_address = string
          peering = optional(object({
            local_address  = string
            remote_address = string
          }), null)
          phase1 = optional(object({
            encryption_algorithms = optional(list(string), ["aes256"])
            integrity_algorithms  = optional(list(string), ["sha2_384"])
            dh_groups             = optional(list(string), ["ecp384"])
            rekey_time            = optional(number, null)
          }), {})
          phase2 = optional(object({
            encryption_algorithms = optional(list(string), ["aes256"])
            integrity_algorithms  = optional(list(string), ["sha2_384"])
            dh_groups             = optional(list(string), ["ecp384"])
            rekey_time            = optional(number, null)
            dpd_action            = optional(string, null)
            start_action          = optional(string, null)
          }), {})
        })
        tunnel2 = object({
          remote_address = string
          peering = optional(object({
            local_address  = string
            remote_address = string
          }), null)
          phase1 = optional(object({
            encryption_algorithms = optional(list(string), ["aes256"])
            integrity_algorithms  = optional(list(string), ["sha2_384"])
            dh_groups             = optional(list(string), ["ecp384"])
            rekey_time            = optional(number, null)
          }), {})
          phase2 = optional(object({
            encryption_algorithms = optional(list(string), ["aes256"])
            integrity_algorithms  = optional(list(string), ["sha2_384"])
            dh_groups             = optional(list(string), ["ecp384"])
            rekey_time            = optional(number, null)
            dpd_action            = optional(string, null)
            start_action          = optional(string, null)
          }), {})
        })
      })), {})
    }), null)
  })
  description = "Connectivity configuration including DNS zones, network areas, firewalls, and VPN. Use network_areas with descriptive keys that reflect any business, security, tenant, or regional boundary; network_area and firewall remain supported for existing single-area configurations. Use firewalls for per-area appliance settings."
  default     = null

  validation {
    condition     = var.connectivity == null || var.connectivity.network_area == null || var.connectivity.network_areas == null
    error_message = "Set either connectivity.network_area or connectivity.network_areas, not both."
  }

  validation {
    condition     = var.connectivity == null || var.connectivity.firewall == null || var.connectivity.firewalls == null
    error_message = "Set either connectivity.firewall or connectivity.firewalls, not both."
  }

  validation {
    condition     = var.connectivity == null || var.connectivity.firewalls == null || var.connectivity.network_areas == null || (length(setsubtract(toset(keys(var.connectivity.firewalls)), toset(keys(var.connectivity.network_areas)))) == 0 && length(setsubtract(toset(keys(var.connectivity.network_areas)), toset(keys(var.connectivity.firewalls)))) == 0)
    error_message = "connectivity.firewalls keys must exactly match connectivity.network_areas keys."
  }
}

variable "connectivity_regions" {
  type        = map(any)
  description = "Regional connectivity configuration for the statically supported eu01 and eu02 hubs. Set to null to use the single-region connectivity input."
  default     = null

  validation {
    condition     = var.connectivity_regions == null || length(setsubtract(toset(keys(var.connectivity_regions)), toset(["eu01", "eu02"]))) == 0
    error_message = "connectivity_regions supports only eu01 and eu02. Add a static provider alias and module instance before using another region."
  }
}

variable "vpn_pre_shared_keys" {
  type = map(object({
    tunnel1 = string
    tunnel2 = string
  }))
  description = "Pre-shared keys per connectivity.vpn.connections key, one per tunnel. Kept out of the connectivity object so the topology stays committable; supply through TF_VAR_vpn_pre_shared_keys or a gitignored tfvars file. Minimum 20 characters."
  default     = {}
  sensitive   = true
}

######################
## FIREWALL CONFIG  ##
######################

variable "firewall_config" {
  type = object({
    # Defaults to https://<firewall LAN IP>, derived from connectivity.firewall.
    endpoint = optional(string, null)
    insecure = optional(bool, true)


    aliases = optional(map(object({
      type        = optional(string, "network")
      enabled     = optional(bool, true)
      description = optional(string, null)
      content     = optional(list(string), [])
      update_freq = optional(number, null)
      stats       = optional(bool, false)
    })), {})

    routes = optional(map(object({
      enabled     = optional(bool, true)
      network     = string
      gateway     = string
      description = optional(string, null)
    })), {})

    rules = optional(map(object({
      sequence           = optional(number, 100)
      enabled            = optional(bool, true)
      action             = optional(string, "pass")
      direction          = optional(string, "in")
      interfaces         = optional(list(string), ["lan"])
      protocol           = optional(string, "any")
      ip_protocol        = optional(string, "inet")
      quick              = optional(bool, true)
      source_net         = optional(string, "any")
      source_port        = optional(string, null)
      source_invert      = optional(bool, false)
      destination_net    = optional(string, "any")
      destination_port   = optional(string, null)
      destination_invert = optional(bool, false)
      log                = optional(bool, false)
      description        = optional(string, null)
    })), {})

    outbound_nat = optional(map(object({
      sequence        = optional(number, 200)
      enabled         = optional(bool, true)
      interface       = optional(string, "wan")
      protocol        = optional(string, "any")
      ip_protocol     = optional(string, "inet")
      source_net      = optional(string, "any")
      destination_net = optional(string, "any")
      target_ip       = optional(string, "wanip")
      disable_nat     = optional(bool, false)
      log             = optional(bool, false)
      description     = optional(string, null)
    })), {})

    port_forwards = optional(map(object({
      sequence         = optional(number, 100)
      enabled          = optional(bool, true)
      interfaces       = optional(list(string), ["wan"])
      protocol         = optional(string, "TCP")
      ip_protocol      = optional(string, "inet")
      source_net       = optional(string, "any")
      destination_net  = optional(string, "wanip")
      destination_port = string
      target_ip        = string
      target_port      = optional(string, null)
      nat_reflection   = optional(string, "default")
      log              = optional(bool, true)
      description      = optional(string, null)
    })), {})
  })
  description = "Policy pushed to one OPNsense appliance through its API. Requires connectivity.firewall to be deployed and firewall_api_credentials to be set. Set to null to leave the appliance untouched."
  default     = null

  validation {
    condition     = var.firewall_config == null || try(var.connectivity.firewall, null) != null
    error_message = "firewall_config requires connectivity.firewall to be set, there is no appliance to push a policy to otherwise."
  }

  validation {
    condition = var.firewall_config == null || alltrue([
      for p in values(var.firewall_config.port_forwards) : p.source_net != "any" || !p.enabled
    ])
    error_message = "port_forwards[*].source_net must be narrowed from \"any\", or the entry disabled. An unrestricted forward exposes the target to the whole internet."
  }
}

variable "firewall_admin_username" {
  type        = string
  description = "Administrator login initialized when creating a new firewall VM and used for API-key/HA setup. Existing VMs are not reset. The system root account is retained."
  default     = "root"
}

variable "firewall_admin_password" {
  type        = string
  description = "Administrator password initialized on new firewall VMs and used for API-key/HA setup. Existing VMs are not reset by editing this variable. Set to null to skip initialization when using a preconfigured image and supplied firewall_api_credentials."
  default     = "STACKIT123!"
  sensitive   = true
  ephemeral   = true
}

variable "firewall_external_carp_areas" {
  type        = set(string)
  default     = []
  description = "HA area keys whose CARP secret is provided at apply time. Use region/area for regional connectivity. Before switching an existing pair, preserve its current secret."
}

variable "firewall_carp_passwords" {
  type        = map(string)
  default     = {}
  sensitive   = true
  ephemeral   = true
  description = "Runtime-only CARP secrets for the selected HA areas. Both nodes use the same value."
}

variable "firewall_bootstrap_username" {
  type        = string
  description = "Image administrator used only while creating a new appliance. Existing VMs are not reinitialized. Distinct from the desired firewall_admin_username."
  default     = "root"
}

variable "firewall_bootstrap_password" {
  type        = string
  description = "Image administrator password used only while creating a new appliance. Not used to rotate established appliances."
  default     = "STACKIT123!"
  sensitive   = true
  ephemeral   = true
}

variable "firewall_bootstrap" {
  type        = bool
  description = "Pass -var firewall_bootstrap=true on the two greenfield applies that create the OPNsense API key. It suppresses the Secrets Manager read, which would otherwise fail at plan time because the secret does not exist yet. Never set it on an established deployment: without the bootstrap cache file it plans the destruction of the policy and the stored key. The steady state needs no variable at all."
  default     = false
}

variable "firewall_api_secret_version" {
  type        = number
  description = "Write version of the OPNsense API key in the Secrets Manager. The key is only transmitted when this number changes, so bump it by one after a re-bootstrap has produced a fresh key, otherwise the Secrets Manager keeps serving the old one."
  default     = 1
}

variable "firewall_api_credentials" {
  type = object({
    api_key    = string
    api_secret = string
  })
  description = "OPNsense API key and secret. Bootstrap them once from the appliance login with src/modules/firewall-config/scripts/bootstrap-api-key.sh, then supply through TF_VAR_firewall_api_credentials or a gitignored tfvars file. Kept out of firewall_config so the policy stays committable."
  default     = null
  sensitive   = true
}

###############
## SANDBOXES ##
###############

variable "sandboxes" {
  type = list(object({
    project_name        = string
    owner_emails        = optional(list(string))
    project_owner_email = string
  }))
  description = "List of sandboxes to create."
  default     = []
}

##################
## LANDING ZONE ##
##################

variable "landing_zones" {
  type = map(object({
    project_name    = string
    project_code    = string
    automation_role = optional(string, "owner")
    owner_email     = string
    # Set to true for corporate landing zones (connected to network area), false for public
    corporate        = optional(bool, true)
    network_area_key = optional(string, "default")
    region           = optional(string, null)
    env              = optional(string, "dev")
    role_assignments = optional(list(object({
      role    = string
      subject = string
    })), [])
    network_enabled        = optional(bool, false)
    network_prefix_length  = optional(number, null)
    secretsmanager_enabled = optional(bool, true)
    custom_roles = optional(list(object({
      name        = string
      description = string
      permissions = list(string)
    })), [])
    git = optional(object({
      enabled = optional(bool, false)
      flavor  = optional(string, "git-10")
      acl     = optional(list(string), [])
    }), {})
    observability = optional(object({
      enabled   = optional(bool, false)
      plan_name = optional(string, "Observability-Starter-EU01")
      acl       = optional(list(string), [])
      name      = optional(string, null)
    }), {})
  }))
  description = "Map of landing zones to create. Public landing zones can create a local network with network_enabled. Corporate landing zones use network_area_key to select a connectivity.network_areas entry; set region to eu01 or eu02 with connectivity_regions."
  default     = {}

  validation {
    condition = alltrue([
      for landing_zone in values(var.landing_zones) : (
        var.connectivity_regions == null || (
          landing_zone.region != null && contains(keys(var.connectivity_regions), landing_zone.region)
        )
        ) && (
        !landing_zone.corporate || (
          var.connectivity_regions != null
          ? contains(keys(try(var.connectivity_regions[landing_zone.region].network_areas, {})), landing_zone.network_area_key)
          : var.connectivity != null && (
            var.connectivity.network_areas != null
            ? contains(keys(var.connectivity.network_areas), landing_zone.network_area_key)
            : var.connectivity.network_area != null && landing_zone.network_area_key == "default"
          )
        )
      )
    ])
    error_message = "With connectivity_regions, every landing zone must set a supported region. Every corporate landing zone must also reference an existing network area."
  }
}

variable "landing_zone_namespace_services" {
  type = map(object({
    demo_enabled = optional(bool, false)
    demo_metrics_ingestion = optional(object({
      enabled         = optional(bool, false)
      target_urls     = optional(list(string), [])
      scheme          = optional(string, "https")
      metrics_path    = optional(string, "/")
      scrape_interval = optional(string, "70s")
      scrape_timeout  = optional(string, "30s")
    }), {})
    namespace      = optional(string, null)
    dns_subdomain  = optional(string, null)
    secretsmanager = optional(bool, true)
    sample_load = optional(object({
      enabled = optional(bool, false)
      image   = optional(string, "busybox:1.36")
    }), {})
    secrets_enforcement = optional(object({
      enabled                   = optional(bool, false)
      mode                      = optional(string, "audit")
      allow_opaque_secret_types = optional(list(string), [])
      break_glass = optional(object({
        enabled    = optional(bool, true)
        ttl_hours  = optional(number, 24)
        principals = optional(list(string), [])
      }), {})
    }), {})
    kubernetes_access = optional(object({
      enabled              = optional(bool, true)
      service_account_name = optional(string, null)
    }), {})
    labels      = optional(map(string), {})
    annotations = optional(map(string), {})
  }))
  description = "Map of namespace-service configurations per landing zone key. If a key is present, namespace service is enabled for that landing zone."
  default     = {}

  validation {
    condition = alltrue([
      for svc in values(var.landing_zone_namespace_services) :
      svc.namespace == null ? true : (
        length(svc.namespace) <= 63 &&
        can(regex("^[a-z0-9]([-a-z0-9]*[a-z0-9])?$", svc.namespace))
      )
    ])
    error_message = "If landing_zone_namespace_services.<key>.namespace is set, it must be a valid Kubernetes DNS-1123 label (<=63 chars, lowercase alphanumeric and '-', must start/end with alphanumeric)."
  }

  validation {
    condition = alltrue([
      for svc in values(var.landing_zone_namespace_services) :
      svc.dns_subdomain == null ? true : (
        length(svc.dns_subdomain) <= 63 &&
        can(regex("^[a-z0-9]([-a-z0-9]*[a-z0-9])?$", svc.dns_subdomain))
      )
    ])
    error_message = "If landing_zone_namespace_services.<key>.dns_subdomain is set, it must be a valid DNS label (<=63 chars, lowercase alphanumeric and '-', must start/end with alphanumeric)."
  }

  validation {
    condition = alltrue([
      for svc in values(var.landing_zone_namespace_services) :
      svc.kubernetes_access.service_account_name == null ? true : (
        length(svc.kubernetes_access.service_account_name) <= 63 &&
        can(regex("^[a-z0-9]([-a-z0-9]*[a-z0-9])?$", svc.kubernetes_access.service_account_name))
      )
    ])
    error_message = "If landing_zone_namespace_services.<key>.kubernetes_access.service_account_name is set, it must be a valid Kubernetes DNS-1123 label (<=63 chars, lowercase alphanumeric and '-', must start/end with alphanumeric)."
  }

  validation {
    condition = alltrue([
      for svc in values(var.landing_zone_namespace_services) :
      contains(["audit", "soft", "strict"], lower(svc.secrets_enforcement.mode))
    ])
    error_message = "landing_zone_namespace_services.<key>.secrets_enforcement.mode must be one of: audit, soft, strict."
  }

  validation {
    condition = alltrue([
      for svc in values(var.landing_zone_namespace_services) :
      svc.secrets_enforcement.break_glass.ttl_hours > 0
    ])
    error_message = "landing_zone_namespace_services.<key>.secrets_enforcement.break_glass.ttl_hours must be greater than 0."
  }

  validation {
    condition = alltrue([
      for key in keys(var.landing_zone_namespace_services) : contains(keys(var.landing_zones), key)
    ])
    error_message = "Every key in landing_zone_namespace_services must also exist in landing_zones."
  }

  validation {
    condition = (
      length(var.landing_zone_namespace_services) ==
      length(distinct([
        for key, svc in var.landing_zone_namespace_services :
        svc.namespace != null ? svc.namespace : trim(replace(lower(replace("${var.landing_zones[key].project_code}-${var.landing_zones[key].env}", "/[^a-zA-Z0-9-]/", "-")), "/-{2,}/", "-"), "-")
      ]))
    )
    error_message = "Each enabled namespace service must resolve to a unique namespace name."
  }

  validation {
    condition = alltrue([
      for key, svc in var.landing_zone_namespace_services :
      length(svc.namespace != null ? svc.namespace : trim(replace(lower(replace("${var.landing_zones[key].project_code}-${var.landing_zones[key].env}", "/[^a-zA-Z0-9-]/", "-")), "/-{2,}/", "-"), "-")) > 0
    ])
    error_message = "Each enabled namespace service must resolve to a non-empty namespace name."
  }
}

variable "private_runner_pools" {
  description = "Private STACKIT Git runner pools. Each pool creates an automation project in one SNA. Register hosts separately after Apply."
  type = map(object({
    region                = optional(string, "eu01")
    network_area_key      = optional(string, "default")
    sna_network_area_id   = optional(string)
    network_prefix_length = optional(number, 25)
    pool_size             = optional(number, 1)
    machine_type          = optional(string, "c1.2")
    availability_zone     = optional(string)
    image_id              = string
    management_ip         = string
    ssh_public_key        = string
  }))
  default  = {}
  nullable = false

  validation {
    condition     = alltrue([for k, p in var.private_runner_pools : can(regex("^[a-z][a-z0-9-]{0,15}$", k)) && contains(["eu01", "eu02"], p.region) && (p.availability_zone == null ? true : startswith(p.availability_zone, "${p.region}-")) && p.pool_size >= 1 && p.pool_size <= 16 && floor(p.pool_size) == p.pool_size && p.network_prefix_length >= 16 && p.network_prefix_length <= 28 && floor(p.network_prefix_length) == p.network_prefix_length && p.pool_size + 5 <= pow(2, 32 - p.network_prefix_length) && can(regex("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$", p.image_id))])
    error_message = "Use short lowercase pool keys, a valid image UUID, region and zone, 1–16 runners and a subnet with enough addresses."
  }
}
