# Platform Kubernetes, KMS and Bastion

## Purpose

Configure SKE and node pools. Ask separately about DNS, monitoring,
encryption and debug access.

## Accelerator Contract

platform_kubernetes is a keyed map. Each entry has region and cluster with
name, kubernetes_version_min, node_pools and maintenance. Pools define name,
machine_type, minimum/maximum, availability_zones and optional system-component,
volume, OS and label settings. network uses sna_enabled, network_area_key,
sna_network_area_id, firewall_next_hop_ip and sna_network_prefix_length; root
resolves native area keys or an explicitly bound external area for eu01/eu02.
dns, observability, encrypted_volumes, debug_bastion and role_assignments are
separate options. KMS-backed storage classes do not encrypt every volume.
Debug bastion is a separate VM/SSH feature. Protected
platform_kubernetes_kube_config_override is not public chat configuration.

## Dependencies

SKE creation needs no private runner. For private Kubernetes/Helm, match
private_runner_pools by region and SNA key or explicit ID. Offer one VM if
missing. Confirm image UUID, private admin IP and public Ed25519 key. Verify
Git enrollment, routing and RBAC separately. Keep the API private.

## Dialogue

Ask about scale, connectivity, system/workload pools, availability, maintenance,
encryption and operational access.
Use live versions/machines/zones/volumes, not static default SKUs. Never create
a bastion, expose SSH to all networks or enable demos merely to "test SNA".

## Examples

Disable with platform_kubernetes = {}. Check addresses, capacity and quotas.

## Limits

The Editor supports reviewed public cluster/KMS/bastion drafts, not credentials
or deployment. Validate region, prefixes, pool minimum/maximum, system pools
and area references. Defaults may contain regional zones. Connectivity, provider
access, KMS and node health need separate execution qualification.

## Credentials

Provider/KMS rights, Kubernetes access and bastion SSH need distinct secure
bindings. Never request kubeconfig, private SSH keys or KMS secrets; external
overrides must match the native contract.

## Sources

Review root wiring, cluster and bastion variables, providers and validation.