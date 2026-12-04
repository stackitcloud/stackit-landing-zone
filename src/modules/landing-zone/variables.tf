variable "automation_role" {
  type        = string
  description = "Project role assigned to the Application automation service account. Defaults to owner for compatibility. Select a reviewed built-in or custom role to restrict workload automation; inherited grants remain additive."
  default     = "owner"

  validation {
    condition     = length(trimspace(var.automation_role)) > 0
    error_message = "Automation role must be a non-empty project role identifier."
  }
}

variable "bucket_naming" {
  type        = string
  description = "Object Storage bucket naming scheme: legacy preserves existing names; project-id includes the complete owning project UUID for STACKIT-wide uniqueness. Changing this for existing buckets requires a reviewed migration."
  default     = "project-id"

  validation {
    condition     = contains(["legacy", "project-id"], var.bucket_naming)
    error_message = "Bucket naming must be legacy or project-id."
  }
}

variable "organization_id" {
  type        = string
  description = "Container ID of the root organization."
}

variable "custom_roles" {
  type = list(object({
    name        = string
    description = string
    permissions = list(string)
  }))
  description = "List of custom roles to create for the project."
}

variable "naming_pattern" {
  type        = string
  description = "Naming prefix for all resources in this module, e.g. \"myco-pltfm-hub-prod\"."
}

variable "labels" {
  type        = map(string)
  description = "Additional labels to apply to all resources."
  default     = {}
}

variable "network_area_id" {
  type        = string
  description = "Network Area ID to deploy resources into. Required if corporate is true."
  default     = null
}

variable "network_enabled" {
  type        = bool
  description = "Create a local project network without SNA when corporate is false. Corporate networks are always created."
  default     = false
}

variable "corporate" {
  type        = bool
  description = "Whether this landing zone uses corporate networking (network area + routing). Set to false for public internet."
  default     = false
}

variable "network_prefix_length" {
  type        = number
  description = "CIDR block prefix length for the project's network range."
  default     = null
}

variable "owner_email" {
  type        = string
  description = "Email address of the project owner. Required for project creation."
}

variable "parent_container_id" {
  type        = string
  description = "Parent container ID (folder or organization) where the project will be created."
}

variable "project_name" {
  type        = string
  description = "Name of the STACKIT project to create."
  default     = null
}

variable "role_assignments" {
  type = list(object({
    role    = string
    subject = string
  }))
  description = "List of role assignments for the project. Subject can be a user email or service account email."
  default     = []
}

variable "firewall_next_hop_ip" {
  type        = string
  description = "IP address of the firewall next hop."
  default     = null
}

variable "ipv4_nameservers" {
  type        = list(string)
  description = "List of IPv4 nameservers for the network. Null takes the network area defaults on creation and leaves an existing network untouched."
  default     = null
}

variable "dns_zone_name" {
  type        = string
  description = "Full DNS zone domain name for this landing zone. Set to null to skip DNS zone creation."
  default     = null
}

variable "secretsmanager_acls" {
  type        = list(string)
  description = "List of ACL rules for the Secrets Manager instance. Set to empty list for no ACLs or null to skip Secrets Manager creation."
  default     = []
}

variable "secretsmanager_enabled" {
  type        = bool
  description = "Whether to create a Secrets Manager instance in the landing zone project."
  default     = true
}

variable "observability" {
  type = object({
    enabled   = optional(bool, false)
    plan_name = optional(string, "Observability-Starter-EU01")
    acl       = optional(list(string), [])
    name      = optional(string, null)
  })
  description = "Optional observability instance configuration in the landing zone project."
  default     = {}
}

variable "git" {
  type = object({
    enabled = optional(bool, false)
    flavor  = optional(string, "git-10")
    acl     = optional(list(string), [])
  })
  description = "Optional managed STACKIT Git instance in this project. Access uses public source-IP ACLs, not private SNA attachment. Enabled Git requires explicit source networks; an explicit /0 permits public access."
  default     = {}

  validation {
    condition     = !var.git.enabled || (can(regex("^git-[0-9]+$", var.git.flavor)) && length(var.git.acl) > 0 && alltrue([for cidr in var.git.acl : can(cidrhost(cidr, 0))]))
    error_message = "Enabled Git requires a valid Git flavor and a non-empty list of valid source CIDRs."
  }
}

variable "provision_static_credentials" {
  description = "Create long-lived automation keys and storage credentials. Disable for a new project operated through workload federation."
  type        = bool
  default     = true
  nullable    = false
}
