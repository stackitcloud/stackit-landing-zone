# The pool lives outside every workload state that it operates on.
provider "stackit" {
  default_region = var.region
}
