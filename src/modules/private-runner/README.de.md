# Privater Runner-Pool

[English](README.md)

Erstellt 1–16 Ubuntu-VMs (AMD64), private Netzwerkkarten, eine Security Group
für den Verwaltungszugang und das SSH-Schlüsselpaar aus dem öffentlichen
Schlüssel. Wähle ein geroutetes Netz, ein Subnetzpräfix oder eine Präfixlänge.
Das Projekt benötigt das passende Label `networkArea`. Beim Vergrößern behält
die erste VM ihren Namen. Vor dem Verkleinern die höchsten VM-Nummern für neue
Aufträge sperren und laufende Aufträge abschließen lassen.

Der Plattform-Root erstellt das Projekt über `private_runner_pools`. Für ein
bestehendes Projekt gibt es den [separaten Root mit Anleitung zur Registrierung](../../../private-runner/README.de.md).
Registrierungstoken bleiben außerhalb von OpenTofu. Der Output enthält Hosts,
Projekt, Region und SNA. Git-Verfügbarkeit und Kubernetes-Zugriff separat prüfen.

<!-- BEGIN_TF_DOCS -->
## Requirements

| Name | Version |
| ---- | ------- |
| <a name="requirement_terraform"></a> [terraform](#requirement\_terraform) | >= 1.11 |
| <a name="requirement_stackit"></a> [stackit](#requirement\_stackit) | >= 0.124.0 |

## Providers

| Name | Version |
| ---- | ------- |
| <a name="provider_stackit"></a> [stackit](#provider\_stackit) | >= 0.124.0 |

## Modules

No modules.

## Resources

| Name | Type |
| ---- | ---- |
| [stackit_key_pair.management](https://registry.terraform.io/providers/stackitcloud/stackit/latest/docs/resources/key_pair) | resource |
| [stackit_network.pool](https://registry.terraform.io/providers/stackitcloud/stackit/latest/docs/resources/network) | resource |
| [stackit_network_interface.runner](https://registry.terraform.io/providers/stackitcloud/stackit/latest/docs/resources/network_interface) | resource |
| [stackit_security_group.runner](https://registry.terraform.io/providers/stackitcloud/stackit/latest/docs/resources/security_group) | resource |
| [stackit_security_group_rule.management](https://registry.terraform.io/providers/stackitcloud/stackit/latest/docs/resources/security_group_rule) | resource |
| [stackit_server.runner](https://registry.terraform.io/providers/stackitcloud/stackit/latest/docs/resources/server) | resource |
| [stackit_network.runner](https://registry.terraform.io/providers/stackitcloud/stackit/latest/docs/data-sources/network) | data source |
| [stackit_resourcemanager_project.automation](https://registry.terraform.io/providers/stackitcloud/stackit/latest/docs/data-sources/resourcemanager_project) | data source |

## Inputs

| Name | Description | Type | Default | Required |
| ---- | ----------- | ---- | ------- | :------: |
| <a name="input_availability_zone"></a> [availability\_zone](#input\_availability\_zone) | Availability zone in the selected region. | `string` | `"eu01-1"` | no |
| <a name="input_image_id"></a> [image\_id](#input\_image\_id) | Approved Ubuntu AMD64 cloud image UUID. | `string` | n/a | yes |
| <a name="input_machine_type"></a> [machine\_type](#input\_machine\_type) | STACKIT x86-64 machine type. | `string` | `"c1.2"` | no |
| <a name="input_management_ip"></a> [management\_ip](#input\_management\_ip) | Private IPv4 of the authorized management host. | `string` | n/a | yes |
| <a name="input_name"></a> [name](#input\_name) | Unique VM and key pair prefix. | `string` | n/a | yes |
| <a name="input_network_area_id"></a> [network\_area\_id](#input\_network\_area\_id) | Expected SNA of the automation project. | `string` | n/a | yes |
| <a name="input_network_id"></a> [network\_id](#input\_network\_id) | Existing routed subnet UUID. Omit when creating a dedicated subnet. | `string` | `null` | no |
| <a name="input_network_prefix"></a> [network\_prefix](#input\_network\_prefix) | Unused private IPv4 CIDR in the SNA for a new routed subnet. | `string` | `null` | no |
| <a name="input_network_prefix_length"></a> [network\_prefix\_length](#input\_network\_prefix\_length) | Prefix length allocated by the SNA for a new platform pool. | `number` | `null` | no |
| <a name="input_pool_size"></a> [pool\_size](#input\_pool\_size) | Persistent hosts in this SNA pool. Drain higher-numbered hosts before reducing the count. | `number` | `1` | no |
| <a name="input_project_id"></a> [project\_id](#input\_project\_id) | Dedicated automation project UUID. | `string` | n/a | yes |
| <a name="input_region"></a> [region](#input\_region) | STACKIT region of the automation project. | `string` | `"eu01"` | no |
| <a name="input_ssh_public_key"></a> [ssh\_public\_key](#input\_ssh\_public\_key) | One dedicated management public key. | `string` | n/a | yes |

## Outputs

| Name | Description |
| ---- | ----------- |
| <a name="output_pool"></a> [pool](#output\_pool) | Non-secret inventory for registration. Contains private addresses only. |
| <a name="output_private_address"></a> [private\_address](#output\_private\_address) | Runner address reachable from the private management host. |
<!-- END_TF_DOCS -->