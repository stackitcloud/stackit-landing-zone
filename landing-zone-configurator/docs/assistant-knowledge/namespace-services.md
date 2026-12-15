# Kubernetes Namespace Services and Secret Enforcement

## Purpose

Offer namespace tenancy on shared SKE with scoped access.

## Accelerator Contract

Key landing_zone_namespace_services by existing landing zone. Review
namespace/dns_subdomain, kubernetes_access, secretsmanager, secrets_enforcement
(mode and break_glass), labels/annotations, sample_load, demo_enabled and
demo_metrics_ingestion. Native Kubernetes/Helm paths reference single-region
modules. Do not infer multi-region parity or universal Kyverno isolation.

## Dependencies

SKE provisioning uses STACKIT. Kubernetes access needs a reachable API.
For Configurator orders choose a platform namespace in the template editor.
Corporate needs a private endpoint and runner in the same region and SNA.
Public needs a public endpoint and hosted worker in the same region.
Require one matching applied cluster and recent worker check. A pool or
ConfigMap test alone is insufficient. After project Apply the worker grants
namespace view to the verified requester only with STACKIT IDP enabled.
Private users need their own network path. Advanced native services remain
separate. Check DNS, monitoring, secrets and demos independently.

## Dialogue

Ask about tenancy, service accounts, secret flow, enforcement and exemptions.
Confirm labels and policies. Keep sample workloads and public demos opt-in.

## Examples

Disable with landing_zone_namespace_services = {}.

## Limits

Editor acceptance changes a local draft only. Audit does not enforce.
Verify exceptions, break-glass expiry, RBAC and reachability independently.

## Credentials

Keep kubeconfigs, service-account tokens, secrets and passwords out of
prompts, examples and proposals.

## Sources

See manifest sources for provider selection, templates and worker admission.
