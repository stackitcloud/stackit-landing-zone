variable "availability_zone" {
  type        = string
  description = "Availability zone in the selected region."
  default     = "eu01-1"
}

variable "image_id" {
  type        = string
  description = "Approved Ubuntu AMD64 cloud image UUID."
  nullable    = false
}

variable "machine_type" {
  type        = string
  description = "STACKIT x86-64 machine type."
  default     = "c1.2"
}

variable "management_ip" {
  type        = string
  description = "Private IPv4 of the authorized management host."
  nullable    = false

  validation {
    condition     = can(cidrnetmask("${var.management_ip}/32")) && can(regex("^(10\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.|192\\.168\\.)", var.management_ip))
    error_message = "Only one private IPv4 management address is allowed."
  }
}

variable "name" {
  type        = string
  description = "Unique VM and key pair prefix."
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,36}$", var.name))
    error_message = "Choose a unique lowercase runner name."
  }
}

variable "network_area_id" {
  type        = string
  description = "Expected SNA of the automation project."
  nullable    = false

  validation {
    condition     = can(regex("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$", var.network_area_id))
    error_message = "Supply the expected SNA UUID."
  }
}

variable "network_id" {
  type        = string
  description = "Existing routed subnet UUID. Omit when creating a dedicated subnet."
  default     = null
}

variable "network_prefix" {
  description = "Unused private IPv4 CIDR in the SNA for a new routed subnet."
  type        = string
  default     = null
  validation {
    condition     = var.network_prefix == null || try(cidrhost(var.network_prefix, 0) == split("/", var.network_prefix)[0] && can(cidrnetmask(var.network_prefix)) && can(regex("^(10\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.|192\\.168\\.)", var.network_prefix)) && tonumber(split("/", var.network_prefix)[1]) >= 16, false)
    error_message = "Use an aligned private IPv4 subnet of /16 or smaller."
  }
}

variable "project_id" {
  type        = string
  description = "Dedicated automation project UUID."
  nullable    = false
}

variable "region" {
  type        = string
  description = "STACKIT region of the automation project."
  default     = "eu01"
}

variable "ssh_public_key" {
  type        = string
  description = "One dedicated management public key."
  nullable    = false

  validation {
    condition     = can(regex("^ssh-ed25519 [A-Za-z0-9+/=]+( [^\\r\\n]+)?$", var.ssh_public_key))
    error_message = "Supply a single Ed25519 public key."
  }
}

variable "pool_size" {
  description = "Persistent hosts in this SNA pool. Drain higher-numbered hosts before reducing the count."
  type        = number
  default     = 1
  nullable    = false
  validation {
    condition     = var.pool_size >= 1 && var.pool_size <= 16 && floor(var.pool_size) == var.pool_size
    error_message = "Use an integer between 1 and 16."
  }
}

variable "network_prefix_length" {
  description = "Prefix length allocated by the SNA for a new platform pool."
  type        = number
  default     = null
}
