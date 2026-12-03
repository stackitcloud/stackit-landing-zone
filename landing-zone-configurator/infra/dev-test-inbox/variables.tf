variable "image_id" {
  type        = string
  description = "Public Ubuntu 24.04 image in EU01."
}

variable "operator_cidr" {
  type        = string
  description = "Single IPv4 egress address of the trusted test host."
  validation {
    condition     = can(cidrnetmask(var.operator_cidr)) && endswith(var.operator_cidr, "/32")
    error_message = "Specify the test host IPv4 /32."
  }
}

variable "admin_public_key" {
  type        = string
  description = "Operator SSH public key."
}

variable "reader_public_key" {
  type        = string
  description = "Dedicated SSH public key restricted to reading the single test mailbox."
}

variable "dns_key_path" {
  type        = string
  description = "Path to the operator credential for the existing DNS zone."
}
