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
  description = "Routed runner subnet UUID in the automation project."
  nullable    = false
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
