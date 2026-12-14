export const assistantKnowledgeTopics = {
  schemaVersion: 1,
  engineRevision: "a256f6896d11134fdc351786f1be5eba4e56b2e2",
  topics: [
    {
      id: "credential-foundations",
      file: "credential-foundations.md",
      version: 4,
      checkedOn: "2026-11-10",
      qualification: "local-draft-not-reviewed-release",
      groups: [],
      mandatory: true,
      inputs: [
        "platform_kubernetes_kube_config_override",
        "vpn_pre_shared_keys",
        "firewall_admin_password",
        "firewall_carp_passwords",
        "firewall_external_carp_areas",
        "firewall_api_credentials",
        "firewall_bootstrap_username",
        "firewall_bootstrap_password",
      ],
      dependencies: [],
      sources: [
        {
          path: "landing-zone-configurator/docs/common-feature-model.md",
          sha256:
            "de6f22f51c45e35e4a3c517f5d068c9f9452a389fb1a7f2f08c376ffab5f572b",
        },
        {
          path: "landing-zone-configurator/docs/deployment-credentials.md",
          sha256:
            "e003def890db3ea64fff99593d8dae7d2cb635541bb5eb2be5a71abea04322e2",
        },
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/providers.tf",
          sha256:
            "14edbcc911095468aaa5ee05448246bfce68952f0ddb03c8084c07f38b6ab6d0",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/dialogue.ts",
          sha256:
            "cd1c5d72edd2c41c25dc840e8bda22d1654f26c3a811e3e4514af06ef83ec9f2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service.ts",
          sha256:
            "e6258bb5f41ae96a73ca6fe8be4cd3981e43ed8c51def548bf177f09b7502063",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [
        "https://docs.stackit.cloud/platform/access-and-identity/service-accounts/how-tos/manage-service-account-keys/",
      ],
      scenarios: ["A16", "A23"],
      fieldPaths: [
        "platform_kubernetes_kube_config_override",
        "vpn_pre_shared_keys",
        "vpn_pre_shared_keys[*]",
        "vpn_pre_shared_keys[*].tunnel1",
        "vpn_pre_shared_keys[*].tunnel2",
        "firewall_admin_password",
        "firewall_external_carp_areas",
        "firewall_external_carp_areas[*]",
        "firewall_carp_passwords",
        "firewall_carp_passwords[*]",
        "firewall_bootstrap_password",
        "firewall_api_credentials",
        "firewall_api_credentials.api_key",
        "firewall_api_credentials.api_secret",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/credential-foundations.md",
      text: '# Credential Foundations\n\n## Purpose\n\nSeparate declarative Accelerator configuration from access credentials, secret\nbindings, runtime authorization and cloud execution. This mandatory knowledge\napplies to every service discussion, including pre-configuration template advice.\n\n## Accelerator Contract\n\nOnly supported native Accelerator inputs may be exported. Current output is\ntfvars, not free Terraform or a second YAML schema. The matching Accelerator\ncan consume the configuration outside the Configurator, provided documented\nexternal provider credentials and any required secret inputs are supplied.\nProvider authentication and workload/service secret bindings are different\nrequirements; a STACKIT login alone does not resolve every service credential.\nDo not put Configurator-only secret paths or profile IDs into native inputs.\n\n## Dependencies\n\nEach future service topic must describe its credential requirements explicitly.\nConfiguration, credential availability, permissions and execution readiness are\nseparate facts. A stored profile is not a proof of usable permissions. Current\nauthorization, tenant/owner binding and safe secret resolution must be checked\nby the backend at the authorized operation, never inferred by the model.\n\n## Dialogue\n\nAsk about non-secret business requirements and explain the separate authorized\ncredential setup when needed. Never request a private key, password, API token,\nVPN preshared key, kubeconfig or secret version in chat. Do not ask users for\ntechnical IDs to work around missing configuration support. Do not invent\npermission errors or assume operator credentials are available to a customer.\nIf a credential-binding capability is not implemented, name the limitation;\ndo not claim a complete executable configuration.\n\n## Examples\n\nUser: "Configure the central network and add a firewall later."\nAnswer: prepare only supported network inputs and explain that provisioning\nrequires separate authorized STACKIT provider access. Do not request a key.\n\nUser: "Here is my VPN password; put it in the export."\nAnswer: do not accept or reproduce the secret. Direct the user to the authorized\nbinding workflow. Do not create a placeholder secret value in native configuration.\n\n## Limits\n\nNo model-controlled credential read/write, grant, order, publish, plan, apply or\ndestroy. A configuration proposal requires explicit acceptance and unchanged\nrevision/current authorization. A reviewed receipt or valid export never unlocks\nexecution. Do not promise fully qualified outside-Configurator credential\nportability: the complete binding/runner path remains an acceptance gate.\nDocumentation and examples contain no live credentials, raw state or raw plans.\nRecognizable secret-input checks are not comprehensive DLP or injection proof.\n\n## Credentials\n\nNo secrets in chat/tfvars. Native provider-created secrets and Vault data may\nstill be in Terraform/OpenTofu state: Secrets Manager does not remove them.\nProtect state/backend access. Runtime secrets use authorized server-side storage.\nNo credentials, profile metadata, raw provider errors, state or plans go to Model\nServing. Standalone credentials use documented external provider/inputs, not\nhidden Configurator state. Public PIM facts do not prove product availability.\n\n## Sources\n\nManifest hashes bind local sources. deployment-credentials.md mixes historical\nand current sections; check qualification limits. External key documentation is\nnot runtime-fetched. Review each service binding against actual provider/module\ninputs; Assistant and identity tests are separate evidence.',
      sha256:
        "34ee1236a37a82fa9d0301511199c522269434efe2f1541a24f91301f4a18e9c",
    },
    {
      id: "stackit-network-components",
      file: "sna.md",
      version: 3,
      checkedOn: "2026-10-12",
      qualification: "local-draft-not-reviewed-release",
      groups: ["network"],
      mandatory: false,
      inputs: ["connectivity", "connectivity_regions"],
      dependencies: ["identity-foundations", "governance-folders"],
      sources: [
        {
          path: "src/modules/connectivity/variables.tf",
          sha256:
            "0bd989b948988de800a1769440711c692d34b2388758d93d140d619f52972b04",
        },
        {
          path: "src/modules/connectivity/1-network-area.tf",
          sha256:
            "2db9c7fd6f831ea823cffbcecb09e2d5b1eb398bbff569ae5943f944b7b34bbc",
        },
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/common-validation.ts",
          sha256:
            "3e7b78a6eccf4590b74c18663bdd57539df8c2db4d979f40c6227d0e003d806d",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge.ts",
          sha256:
            "544826e378a86b0f5408f16dd7cb784318c2961cdfaf61958127210980c1187a",
        },
        {
          path: "src/modules/landing-zone/3-network.tf",
          sha256:
            "0f37a5a088f8555a2c3019d63c2a1b4087aab032bd2fb455d391726deb953471",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [
        "https://registry.terraform.io/providers/stackitcloud/stackit/latest/docs/resources/network_area",
      ],
      scenarios: ["A04", "A05", "A15", "A24"],
      fieldPaths: [
        "connectivity",
        "connectivity.naming_pattern",
        "connectivity.network_area",
        "connectivity.network_area.default_nameservers",
        "connectivity.network_area.default_nameservers[*]",
        "connectivity.network_area.default_prefix_length",
        "connectivity.network_area.max_prefix_length",
        "connectivity.network_area.min_prefix_length",
        "connectivity.network_area.ranges",
        "connectivity.network_area.ranges[*]",
        "connectivity.network_area.transfer_network",
        "connectivity.network_areas",
        "connectivity.network_areas[*]",
        "connectivity.network_areas[*].default_nameservers",
        "connectivity.network_areas[*].default_nameservers[*]",
        "connectivity.network_areas[*].default_prefix_length",
        "connectivity.network_areas[*].max_prefix_length",
        "connectivity.network_areas[*].min_prefix_length",
        "connectivity.network_areas[*].name",
        "connectivity.network_areas[*].ranges",
        "connectivity.network_areas[*].ranges[*]",
        "connectivity.network_areas[*].transfer_network",
        "connectivity_regions",
        "connectivity_regions[*]",
        "connectivity_regions[*].naming_pattern",
        "connectivity_regions[*].network_areas",
        "connectivity_regions[*].network_areas[*]",
        "connectivity_regions[*].network_areas[*].default_nameservers",
        "connectivity_regions[*].network_areas[*].default_nameservers[*]",
        "connectivity_regions[*].network_areas[*].default_prefix_length",
        "connectivity_regions[*].network_areas[*].max_prefix_length",
        "connectivity_regions[*].network_areas[*].min_prefix_length",
        "connectivity_regions[*].network_areas[*].name",
        "connectivity_regions[*].network_areas[*].ranges",
        "connectivity_regions[*].network_areas[*].ranges[*]",
        "connectivity_regions[*].network_areas[*].transfer_network",
      ],
      source: "landing-zone-configurator/docs/assistant-knowledge/sna.md",
      text: "# STACKIT Network Areas (SNA)\n\n## Purpose\n\nSNA is the STACKIT Network Area for central project networking, not AWS VPC,\nShared VPC or Direct Connect. Separate it from firewall, VPN and external sites.\n\n## Accelerator Contract\n\nNative single form: connectivity.network_area; map: connectivity.network_areas\nwith stable keys; regional form: connectivity_regions. Never mix forms.\nArea fields: ranges, transfer_network (IPv4 CIDRs), min_prefix_length,\nmax_prefix_length, default_prefix_length, optional name/default_nameservers.\nPrefix order: min <= default <= max, integers within 0..32. Backend patch schema\nand shared compiler decide editable capabilities, not knowledge text.\n\n## Dependencies\n\nCredential/governance foundations apply. Corporate projects need an area in\nthe same region; omitted corporate retains the Corporate default. Preserve\nreferenced area keys. Project count is no quota guarantee. OPNsense is the\nsupported central firewall, not Palo Alto/Fortinet/AWS Network Firewall; an SNA\nnever implies enabling it.\n\n## Dialogue\n\nReuse context/answers; ask at most three missing questions: unused pool, project\nsubnet size and free transfer subnet. Explain CIDRs and required communication,\nnot invented isolation switches. /16 contains 256 /24s before reservations:\narithmetic, not quota. /16 contains 512 /25s; /25 has128 addresses, not128\nproject subnets. Infrastructure reservations reduce usable capacity.\nAny suggested pool is an assumption until confirmed free.\nOnce inputs are known propose an SNA patch, not another questionnaire. Do not\nrepeat unchanged company/owner/region or ask about firewall/VPN/secret versions\nwhen those are later steps. Inherited firewall/DNS values are not consent:\nwarn about conflicting pools or enabled services without silently changing\nthem. Explicit combined SNA/firewall requests retain firewall/HA requirements:\nreuse a complete saved SNA and continue the firewall contract, not an artificial\nSNA-first restriction. Missing SNA inputs remain actual dependencies.\nProject-specific prefixes override SNA defaults.\n\n## Examples\n\nSynthetic confirmed pool10.64.0.0/16, transfer10.63.0.0/24, fixed /24,\neu01/key default, firewall later. network_areas.default holds these fields;\nretain network_area in existing single drafts. No implicit firewall/routes.\nExport native tfvars, not free Terraform.\n\n## Limits\n\nThe specialized SNA dialogue supports single/map add/edit. Other reviewed public\nsettings use typed native Editor proposals, never implicit migrations or\nexecution. Firewall uses its separate reviewed central\ninfrastructure/HA patch contract, not an implicit part of SNA. Preserve unknown imports outside model\ncontext. Validate before presentation/acceptance; only explicit authorized\nacceptance saves. Never claim deployed. Full overlap, quota, availability and\nfirewall-containment checks remain separate; clean compilation is not proof.\nOnly reviewed Editor paths may change; protected inputs remain excluded.\n\n## Credentials\n\nExternal provider credentials/current permissions are required for provisioning,\nnot for mere draft advice. No keys, passwords, IDs, state, plans or profiles in\nmodel context; do not invent missing-permission errors.\n\n## Sources\n\nManifest hashes bind local connectivity/validation sources. External provider\nlinks are informational, not live/latest behavior. Re-review contract changes;\nAssistant, Common-Configuration and identity tests remain separate evidence.",
      sha256:
        "15ed1b421e4a280afd2e313521666d4a27b0df1e3a5de7f2072f7e1955252fc0",
    },
    {
      id: "identity-foundations",
      file: "identity-foundations.md",
      version: 3,
      checkedOn: "2026-10-12",
      qualification: "local-draft-not-reviewed-release",
      groups: ["identity"],
      mandatory: false,
      inputs: [
        "organization_id",
        "owner_email",
        "company_name",
        "company_code",
        "region",
        "labels",
        "platform_contract_namespace",
      ],
      dependencies: ["credential-foundations"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/providers.tf",
          sha256:
            "14edbcc911095468aaa5ee05448246bfce68952f0ddb03c8084c07f38b6ab6d0",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A01", "A21", "A23"],
      fieldPaths: [
        "owner_email",
        "company_name",
        "company_code",
        "organization_id",
        "region",
        "platform_contract_namespace",
        "labels",
        "labels[*]",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/identity-foundations.md",
      text: '# Organization and Naming Foundations\n\n## Purpose\n\nOrganization, ownership, naming and region precede platform services.\nA company name is not an organization ID or access proof.\n\n## Accelerator Contract\n\nRoots: organization_id, owner_email, company_name, company_code, region, labels,\nplatform_contract_namespace. Namespace is stable handoff metadata, not authorization.\nNames derive from company_code, project codes and environments, not company_name.\nProvider regions must match root/module wiring.\n\n## Dependencies\n\nGovernance uses organization/ownership; regional services and projects use naming.\nCredentials remain separate; dependencies never activate services.\n\n## Dialogue\n\nUse supplied company names verbatim. Explicit suitable-name delegation permits\nreviewable names/codes, not region, guessed emails, Cloud IDs or access.\nPropose organization_id only from the exact user-supplied existing UUID:\nno access verification or tenant binding. owner_email may reuse user requirements,\nsaved foundations or currently verified human login email; never invent it.\nTemplate placeholders are not user decisions. Resolve access outside chat.\nPreserve company/region during SNA-only work; flag remaining placeholders separately.\n\n## Examples\n\nSynthetic naming fragment: company_name = "Example GmbH", company_code = "ex",\nregion = "eu01", labels = { environment = "lab" }. This is not a complete\ndeployable configuration or a grant to create resources.\n\n## Limits\n\nLabels prove neither resource names nor membership. Naming/region changes may\nreplace resources; saved values are not cloud inventory. Preserve imports and\nstable identities. Compilation proves neither permissions nor deployment.\n\n## Credentials\n\nUse externally supplied provider credentials and authorized organization scope.\nNever request service-account keys, tokens or internal credential-profile paths.\n\n## Sources\n\nManifest binds variables/providers/feature model to the engine revision.\nRe-review naming, region and handoff before regeneration; local draft only.',
      sha256:
        "ec40592ee5a9831ed9abfc87cfaf8bc879944f6b5b9f6d22e78c09acce920387",
    },
    {
      id: "governance-folders",
      file: "governance-folders.md",
      version: 3,
      checkedOn: "2026-10-12",
      qualification: "local-draft-not-reviewed-release",
      groups: ["governance"],
      mandatory: false,
      inputs: [
        "rm_folder_parent_id",
        "rm_folders",
        "organization_owners",
        "organization_auditors",
      ],
      dependencies: ["identity-foundations"],
      sources: [
        {
          path: "src/modules/governance/variables.tf",
          sha256:
            "ddd29245d3bd76cf621b2e89663c0571b61313781404b78bb89afc8e57565b23",
        },
        {
          path: "src/modules/governance/1-rm-folders.tf",
          sha256:
            "f1ff318487c780914620a3b516f55b2f17f13af4dd38364937d9567c93cd865b",
        },
        {
          path: "src/modules/governance/3-organization-roles.tf",
          sha256:
            "209a6456b0d627516c36c8cfcfe0cf8444840c8b62ac01d352cef8f0ba4391da",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/common-validation.ts",
          sha256:
            "3e7b78a6eccf4590b74c18663bdd57539df8c2db4d979f40c6227d0e003d806d",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A02", "A23"],
      fieldPaths: [
        "rm_folder_parent_id",
        "organization_owners",
        "organization_owners[*]",
        "organization_auditors",
        "organization_auditors[*]",
        "rm_folders",
        "rm_folders[*]",
        "rm_folders[*].description",
        "rm_folders[*].name",
        "rm_folders[*].owner_emails",
        "rm_folders[*].owner_emails[*]",
        "rm_folders[*].reader_emails",
        "rm_folders[*].reader_emails[*]",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/governance-folders.md",
      text: '# Governance, Folders and Roles\n\n## Purpose\n\nSeparate platform, corporate/public and sandbox administration with deliberate\norganization and folder access.\n\n## Accelerator Contract\n\nNative roots: rm_folder_parent_id, rm_folders, organization_owners and\norganization_auditors. Root governance is unconditional; folder_container_ids\nfeed downstream modules. Names allow 1-40 characters. The pinned provider rejects\nmeaningful folder descriptions. Parent selection does not discover folders or\nprove organization access.\n\n## Dependencies\n\nOrganization/naming foundations and separate provider bindings. Management,\nconnectivity, platform and project templates use governance outputs.\n\n## Dialogue\n\nNaming delegation permits existing folder names only, not role grants.\nExplicit role requests can propose additive organization_owners/auditors or\nexisting folder owner_emails/reader_emails. Reuse the requested saved owner_email,\nverified human email or explicit user address. A template contact, developer\nlogin or service account is not a human identity. Ask for missing email or target\nfolders; never guess all folders. Preserve existing subjects, keys and metadata.\nOrganization owners cover folders; native wiring skips duplicate folder grants.\nFolder readers use auditor. Field acceptance saves a draft, never IAM rights,\nConfigurator membership or tenant binding; actual IAM needs reviewed Plan/Apply.\n\n## Examples\n\n"Nutze die hinterlegte Email als Organisationsverantwortlichen" proposes adding\nthe saved address to organization_owners, preserving current entries. It is not\njust an owner_email contact update. Empty role lists add no assignments and do\nnot prove absence of independently managed IAM rights.\n\n## Limits\n\nOwner roles have broad impact. No new folder keys, parent IDs, removed subjects\nor live grants in chat. Preserve native defaults for omitted folders and explicit\nempty maps. Imports, ownership and IAM effects need separate verification.\n\n## Credentials\n\nAuthorized Resource Manager/IAM scope is external to the model. No credentials\nor hidden Configurator references in tfvars.\n\n## Sources\n\nGovernance variables, native folder/organization assignments, root calls and\ncommon validation; manifest hashes identify the reviewed local source snapshot.\n',
      sha256:
        "3a82f540d113bbbb671f7a4cfd43f0a153cef3fcbcff9e8a178f81065403ebf4",
    },
    {
      id: "management-state",
      file: "management-state.md",
      version: 3,
      checkedOn: "2026-11-18",
      qualification: "local-draft-not-reviewed-release",
      groups: ["management"],
      mandatory: false,
      inputs: ["bucket_naming"],
      dependencies: ["governance-folders"],
      sources: [
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "src/modules/management/variables.tf",
          sha256:
            "c6a4222d838e1d9c91a4669746b00964d30e60e61582af3dbbc8b448354e0fd5",
        },
        {
          path: "src/modules/management/1-project.tf",
          sha256:
            "b6b9f96857fb4ce30b4d6ac43f9e6e9d2d2df385088ed2dfd72a37b06632049f",
        },
        {
          path: "src/modules/management/2-secrets-manager.tf",
          sha256:
            "c63230940d2ea9cfbc14bfcf0cec34ee62dab242b5b9dbdcd3172df1cab9e51a",
        },
        {
          path: "src/modules/management/3-object-storage.tf",
          sha256:
            "a60187f910537c6c6fddd2ee03aa681793d691abb7a990667052e2b32e39b0f6",
        },
        {
          path: "src/modules/management/4-service-account.tf",
          sha256:
            "7f538f8c22a478eec1b9f54b9d60d56040c1ba5e7eff50a791b9d32f1f46b600",
        },
        {
          path: "landing-zone-configurator/docs/common-feature-model.md",
          sha256:
            "de6f22f51c45e35e4a3c517f5d068c9f9452a389fb1a7f2f08c376ffab5f572b",
        },
        {
          path: "landing-zone-configurator/docs/deployment-credentials.md",
          sha256:
            "e003def890db3ea64fff99593d8dae7d2cb635541bb5eb2be5a71abea04322e2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/deployments/preparations.ts",
          sha256:
            "068c7fa545e0cd3b110998f5bd25b7187c1d8035d04e65392d19405b3df78b74",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/initial-plan.ts",
          sha256:
            "5372c6194a98ed5538c5be84e6d30fd2fd53eedec6de6e7dd089244213bbe7f0",
        },
        {
          path: "landing-zone-configurator/app/apps/api/db/098_managed_state_serialization.sql",
          sha256:
            "2e84859a543c35ea2638afb79ca6562d82b8cecb8be21fa7dfa45cad192c7c01",
        },
        {
          path: "docs/state-locking.md",
          sha256:
            "df9c9bfdc86897a4e3ee5c78f49692b2fc0e6262517c60a2f1634501df09fa63",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A03", "A16", "A23"],
      fieldPaths: ["bucket_naming"],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/management-state.md",
      text: '# Management Project and State Foundations\n\n## Purpose\n\nManagement/State; monitoring!=backend.\n\n## Accelerator Contract\n\nmodule.management always exists under the governance platform folder; no management_enabled.\nRoot derives owner/names/labels. Foundation SM!=workload secretsmanager_enabled.\nSeparate backend bootstrap. bucket_naming=project-id embeds full project UUID/purpose\nwithin63 chars; global names. Explicit legacy preserves names; review replacement/migration before\nswitching. Failed Apply with no buckets can retain project/State and use project-id naming.\n\n## Dependencies\n\nGovernance/naming/credentials; optional monitoring/audit/federation.\n\n## Dialogue\n\n"Only SNA first" scopes the draft, not a targeted Apply: full native Apply includes management and enabled inputs.\nDiscuss lifecycle/recovery without State/credentials.\nEU01 S3 ignores conditional writes: use_lockfile=true is not mutual exclusion (issue262).\nNative feature requested, no date. Standalone: organizational single writer per State.\nConfigurator uses PostgreSQL execution/dispatch guards and one logical owner per physical S3 path.\nTicket expiry does not prove a stopped Runner; require cleanup/recovery clearance.\nExternal writers/separate databases are not coordinated.\n\n## Examples\n\nobservability=null,audit_logs=null,federated_identity_providers=[] disables optional services, not foundations.\n\n## Limits\n\nBucket!=configured backend/encryption/locking/recovery. Never read/mutate State in chat.\nSeparate approval for Plan/Apply/Destroy/recovery/publication; no targeted Terraform workaround.\nReuse failed Bootstrap checkpoint only after explicit exact-version owner reconciliation, supported pinned\nsource and no lock/migration/separate recovery/active run. New preparation/reviewed Plan; never empty\nState or replay of consumed Plan.\n\n## Credentials\n\nApproved external bindings; no keys/passphrases/State/plans in chat.\n\n## Sources\n\nRoot/management/credential/State sources; no recovery qualification.\n',
      sha256:
        "799f747c67d3403fbb6f7856974f3c38bc558ddb6f1ed29a412bf7155aba7930",
    },
    {
      id: "observability",
      file: "observability.md",
      version: 2,
      checkedOn: "2026-10-21",
      qualification: "local-draft-not-reviewed-release",
      groups: ["management"],
      mandatory: false,
      inputs: ["observability"],
      dependencies: ["management-state"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/modules/management/variables.tf",
          sha256:
            "c6a4222d838e1d9c91a4669746b00964d30e60e61582af3dbbc8b448354e0fd5",
        },
        {
          path: "src/modules/management/5-observability.tf",
          sha256:
            "5d5e5e0c6e75679c07cf54a6885acd71b278ed16ad594b36383edbca7163bd18",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/observability-plans.ts",
          sha256:
            "04b12f2744c453ff44f7b386ba6d6b7052b53f66fc483d46e9d5af0f5f75bbe5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/credentials/catalogues.ts",
          sha256:
            "83260171c24899c8a83ec392d461045bb167664e4ff45d709ce7fcadaf97509d",
        },
        {
          path: "src/modules/landing-zone/variables.tf",
          sha256:
            "bfc5ed4b5cd45d33a0fc785c780aafe399b105f16a55a99c7ab24d3883037407",
        },
        {
          path: "src/_private-runners.tf",
          sha256:
            "90a012aba9ea58df8606e9c8c338a607319e88caf38d8060170903a84b49084a",
        },
        {
          path: "src/modules/private-runner/main.tf",
          sha256:
            "0dc55fd8158b550e61a33bc24b59456d74c80933f1f0954c9d90f32717374c06",
        },
        {
          path: "src/modules/platform-kubernetes/variables.tf",
          sha256:
            "e28b32bc80ca8c3e6a74c12b93318912e30af17f2c7b7bc2d8b37361cf7514e7",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service.ts",
          sha256:
            "e6258bb5f41ae96a73ca6fe8be4cd3981e43ed8c51def548bf177f09b7502063",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/model-serving.ts",
          sha256:
            "b34501be05eadbbf3d1109450518d36edcd2e03d29dde18e42a4fb484b8dd2e3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [
        "https://docs.stackit.cloud/products/logging-and-monitoring/observability/reference/service-plans-observability/",
        "https://github.com/stackitcloud/stackit-sdk-go/blob/main/services/observability/v1api/model_plan.go",
      ],
      scenarios: ["A03", "A09", "A10", "A24"],
      fieldPaths: [
        "observability",
        "observability.acl",
        "observability.acl[*]",
        "observability.logs_retention_days",
        "observability.metrics_retention_days",
        "observability.metrics_retention_days_1h_downsampling",
        "observability.metrics_retention_days_5m_downsampling",
        "observability.plan_name",
        "observability.traces_retention_days",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/observability.md",
      text: "# Central and Project Observability\n\n## Purpose\n\nChoose signals, scope, retention and dashboard access for operating needs.\n\n## Accelerator Contract\n\nobservability=null disables central management monitoring. Project and\nplatform_kubernetes have separate nested observability contracts. Central fields:\nplan_name, acl and logs/traces/metrics/downsampling retention. Project monitoring\nimplies neither central monitoring nor its authorization.\n\n## Dependencies\n\nManagement, credentials, project/cluster, ingestion and deliberate ACLs.\nTelemetry does not prove audit logging.\n\n## Dialogue\n\nClarify signals/projects, retention and access. Reuse live plan catalogues;\nnative defaults prove no availability, quota, price or cross-region support.\n\n## Examples\n\nFor metrics_retention_days=30, propose that value and the user's plan/ACL.\nOmit other retention overrides; do not copy sample values or repeat answered ACLs.\nAll central retention fields accept null/omission for service defaults.\nFresh live capacities override static families per signal; missing data uses the\nreviewed fallback, not an availability claim. Monitoring has metrics only;\nFrontend/MetricsEndpoint have no configurable retention. Unknown support is not\npermission. Whole-day limits: logs/traces 1-30, metrics/downsampling 1-780.\nNever change plans or discard saved values silently. Optional overrides are not\nmandatory decisions. Editor, preparation and proposal acceptance share validation.\n\n## Limits\n\nEstimates need measured volume and current limits. Default ACLs are not\ninherently private. Demos prove no production coverage. Typed Editor proposals\nchange only the local draft; execution is separate.\n\n## Credentials\n\nSeparate provisioning from ingestion/dashboard access. No passwords, tokens,\nOTLP secrets or customer logs in chat.\n\n## Sources\n\nNative variables and manifest/engine binding; refresh after review.\nLive product facts and operational qualification remain separate.\n",
      sha256:
        "4f9782dcc14ae4a83857ff539c462347f45e81c026ffb7bd5e0388c177ed9649",
    },
    {
      id: "audit-logs",
      file: "audit-logs.md",
      version: 9,
      checkedOn: "2026-11-26",
      qualification: "local-draft-not-reviewed-release",
      groups: ["management"],
      mandatory: false,
      inputs: ["audit_logs"],
      dependencies: ["management-state"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "src/modules/management/variables.tf",
          sha256:
            "c6a4222d838e1d9c91a4669746b00964d30e60e61582af3dbbc8b448354e0fd5",
        },
        {
          path: "src/modules/management/6-audit-logs.tf",
          sha256:
            "3e23c61882cd06ef709f00f9262a80622afa959881228d6735bf303033691fae",
        },
        {
          path: "src/audit-coverage.tf",
          sha256:
            "0b9b2f5f63a4367688c7d07fc6850b1436e52529d6d044ca357ae37133629fdb",
        },
        {
          path: "src/platform-contract.tf",
          sha256:
            "d710a8f41bcf94bb8e933df6e210847fcf781018a526d369885e4410fbc330e7",
        },
        {
          path: "src/application/audit.tf",
          sha256:
            "d03dad829c2e7af3ce3187f1393fbf15d458f6e3c41abb84f98b934e9c88f41d",
        },
        {
          path: "src/application/variables.tf",
          sha256:
            "fd9de9609219d529767c8d11e65da201f58a42dde321625443a1d086e0aec71a",
        },
        {
          path: "src/modules/management/3-object-storage.tf",
          sha256:
            "a60187f910537c6c6fddd2ee03aa681793d691abb7a990667052e2b32e39b0f6",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/recovery/catalogue.ts",
          sha256:
            "512002ecff4e8d78a107ee16361a3cc609b27e9f1ab344488a3dc5b4a42cfb14",
        },
        {
          path: "src/modules/management/5-observability.tf",
          sha256:
            "5d5e5e0c6e75679c07cf54a6885acd71b278ed16ad594b36383edbca7163bd18",
        },
        {
          path: "src/modules/management/outputs.tf",
          sha256:
            "823dc527b0f11390ae9c95e7fffd5f428b87a600094dbbcdd14b355fd5b0372b",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A03", "A16", "A23", "A24"],
      fieldPaths: [
        "audit_logs",
        "audit_logs.acl",
        "audit_logs.acl[*]",
        "audit_logs.link_scopes",
        "audit_logs.link_scopes[*]",
        "audit_logs.link_scopes[*].resource_id",
        "audit_logs.link_scopes[*].resource_type",
        "audit_logs.managed_resources",
        "audit_logs.retention_days",
        "audit_logs.router_egress_cidrs",
        "audit_logs.router_egress_cidrs[*]",
        "audit_logs.s3_object_lock",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/audit-logs.md",
      text: "# Audit Routing and Archive Retention\n\n## Purpose\n\nAudit.\n\n## Accelerator Contract\n\naudit_logs=null removes routing/retention/archive; no replacement.\nDefault/State buckets stay; retention can block deletion.\nS3 + ONE query store; Observability OTLP feeds its built-in Grafana Audit Logs Dashboard.\nOnly with Observability: users log in to Grafana via SSO; no admin needed.\nMachine credentials != SSO; no fallback Logs/tokens.\nWithout Observability: separate Logs instance, read/write API tokens and query URL\nin Secrets Manager. Query via API/configured Grafana datasource, not a promised\nSSO Logs console. observability.plan_name needs Logs support, not\nMonitoring/Frontend/MetricsEndpoint. No plan_name in audit_logs. Observability has own retention/cost;\nretention_days: S3 + fallback Logs.\nPlan/Apply removes dedicated Logs/history/tokens/target; adds Observability target/credential. S3/Router/links/projects stay; linked projects need no upgrade; no historical replay. Dashboard: 24h/all filters; may lag; UUIDs are metadata. acl controls Logs clients, observability.acl Observability.\nRouter ranges join store ACL, preserving clients.\nrouter_egress_cidrs=null: STACKIT feed (not Router-only).\nIPv4 CIDRs narrow sink ACL only, not Router egress; []/empty feed fail; auth required.\nLock defaults true (null too); duration=retention_days (default 180); explicit false before creation;\nGOVERNANCE 1..365; no in-place unlock or compliance claim.\nOrganization links capture ONLY organization events, no inheritance.\nmanaged_resources=false by default; true links managed folders/projects and new\norders via platform contract. Unlinked orders need approved platform upgrade + fresh Plan/Apply. No link_scopes with managed coverage.\nManaged scopes same-region; others need reviewed routers. link_scopes supports\norganization/folder/project. External links need import review.\n\n## Dependencies\n\nSame-region; no workload access to central secrets.\n\n## Dialogue\n\nEditor: label native defaults for missing retention/ACL/Lock; explain Lock.\nExplicit USER restrictions win;\nno guessed values or other components. Managed: managed_resources=true,\nNo invented IDs.\n\n## Examples\n\nMissing ACL: default or question; no borrowed Firewall net.\n\n## Limits\n\nFuture events only. Default rights exclude audit mutation; Owner/inherited grants\ncan alter routing: no deny guarantee. Verify query/S3/dashboard delivery/access.\nRecovery preserves links; lost secrets need exact approved revocation + fresh\nPlan/Apply, never fabricated keys.\n\n## Credentials\n\nNo tokens, S3 keys, State or audit contents in chat/public contracts.\nProtected execution.\n\n## Sources\n\nNo delivery/compliance proof.\n",
      sha256:
        "3f34ea5ee4c3acbdde089995adac706ad5a18cea35944d70f92261b0a0c85555",
    },
    {
      id: "federated-identities",
      file: "federated-identities.md",
      version: 2,
      checkedOn: "2026-11-09",
      qualification: "local-draft-not-reviewed-release",
      groups: ["management"],
      mandatory: false,
      inputs: ["federated_identity_providers"],
      dependencies: ["management-state"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "src/modules/management/variables.tf",
          sha256:
            "c6a4222d838e1d9c91a4669746b00964d30e60e61582af3dbbc8b448354e0fd5",
        },
        {
          path: "src/modules/management/4-service-account.tf",
          sha256:
            "7f538f8c22a478eec1b9f54b9d60d56040c1ba5e7eff50a791b9d32f1f46b600",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A03", "A16", "A23"],
      fieldPaths: [
        "federated_identity_providers",
        "federated_identity_providers[*]",
        "federated_identity_providers[*].assertions",
        "federated_identity_providers[*].assertions[*]",
        "federated_identity_providers[*].assertions[*].item",
        "federated_identity_providers[*].assertions[*].operator",
        "federated_identity_providers[*].assertions[*].value",
        "federated_identity_providers[*].issuer",
        "federated_identity_providers[*].name",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/federated-identities.md",
      text: '# Federated Operating Identities\n\n## Purpose\n\nAllow narrowly scoped external workload identities to operate through the\nmanagement service account without treating federation as a general login switch.\n\n## Accelerator Contract\n\nNative federated_identity_providers is a list of name, issuer and assertions\nwith item/operator/value. The management module attaches this configuration to\nits service-account workflow. Federation does not create Configurator users,\nreplace their authorization or enable every external identity provider feature.\n\n## Dependencies\n\nManagement operating identity, provider/IAM permissions and a verified issuer\nand assertion contract. Governance rights remain independently scoped.\n\n## Dialogue\n\nAsk which CI/workload must act, who owns the issuer and which repository,\nenvironment or subject assertions limit trust. Do not infer "trust all" from\na vendor name. Verify issuer/assertions before advising; never request bearer\ntokens, signing keys or identity-provider secrets.\n\n## Examples\n\nSynthetic opt-out: federated_identity_providers = []. Enabling federation needs\nan explicit reviewed issuer and least-privilege assertions, not a guessed sample\noperator, wildcard subject or credentials copied from a pipeline.\n\n## Limits\n\nSource schema support is not issuer compatibility or successful token exchange.\nOperators, claims, audience and IAM privileges need independent verification.\nNative Editor proposals support typed issuer/assertion configuration, not live\ntrust grants, automatic identity creation or scope escalation.\n\n## Credentials\n\nProvisioning credentials and exchanged workload tokens stay outside configuration\nhistory and model context. Bind credentials externally for native execution;\nfederation is not permission to rotate existing model/provider tokens.\n\n## Sources\n\nThe management variable and implementation contract is authoritative. Manifest\nfingerprints track the reviewed local revision, not external issuer freshness\nor a production security qualification.',
      sha256:
        "47e2fff9ad48a4227672a20410bdd1cd8bb07a1b7807240868fad040f0876570",
    },
    {
      id: "dns-zones",
      file: "dns-zones.md",
      version: 6,
      checkedOn: "2026-10-16",
      qualification: "local-draft-not-reviewed-release",
      groups: ["network"],
      mandatory: false,
      inputs: ["connectivity", "connectivity_regions"],
      dependencies: ["stackit-network-components"],
      sources: [
        {
          path: "src/modules/connectivity/variables.tf",
          sha256:
            "0bd989b948988de800a1769440711c692d34b2388758d93d140d619f52972b04",
        },
        {
          path: "src/modules/connectivity/6-dns-zones.tf",
          sha256:
            "3ed40a2dcf27f44816fbc0c5296ba259f4a9c11d1dd4b667a861a423132e3269",
        },
        {
          path: "src/modules/landing-zone/7-dns-zone.tf",
          sha256:
            "2cbe38b24e7e840b61b0ecc5e8a72d893e64d782837a6a8ec03a6b6776f6df4f",
        },
        {
          path: "src/modules/connectivity/1-network-area.tf",
          sha256:
            "2db9c7fd6f831ea823cffbcecb09e2d5b1eb398bbff569ae5943f944b7b34bbc",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/common-validation.ts",
          sha256:
            "3e7b78a6eccf4590b74c18663bdd57539df8c2db4d979f40c6227d0e003d806d",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [
        "https://docs.stackit.cloud/products/network/core-networking/dns/how-tos/manage-dns-zones/",
        "https://raw.githubusercontent.com/stackitcloud/terraform-provider-stackit/v0.114.0/stackit/internal/services/dns/zone/resource.go",
      ],
      scenarios: ["A04", "A05", "A09", "A12", "A15", "A24"],
      fieldPaths: [
        "connectivity.dns_zones",
        "connectivity.dns_zones[*]",
        "connectivity.dns_zones[*].acl",
        "connectivity.dns_zones[*].contact_email",
        "connectivity.dns_zones[*].default_ttl",
        "connectivity.dns_zones[*].description",
        "connectivity.dns_zones[*].dns_name",
        "connectivity.dns_zones[*].name",
        "connectivity.dns_zones[*].network_area_key",
        "connectivity.dns_zones[*].region",
        "connectivity.dns_zones[*].type",
        "connectivity_regions[*].dns_zones",
        "connectivity_regions[*].dns_zones[*]",
        "connectivity_regions[*].dns_zones[*].acl",
        "connectivity_regions[*].dns_zones[*].contact_email",
        "connectivity_regions[*].dns_zones[*].default_ttl",
        "connectivity_regions[*].dns_zones[*].description",
        "connectivity_regions[*].dns_zones[*].dns_name",
        "connectivity_regions[*].dns_zones[*].name",
        "connectivity_regions[*].dns_zones[*].network_area_key",
        "connectivity_regions[*].dns_zones[*].region",
        "connectivity_regions[*].dns_zones[*].type",
      ],
      source: "landing-zone-configurator/docs/assistant-knowledge/dns-zones.md",
      text: "# DNS Zones and Resolver Assignment\n\n## Purpose\n\nSeparate authoritative DNS zones, records and SNA resolvers.\n\n## Accelerator Contract\n\nZone fields: dns_name, name, description, default_ttl, type, contact_email, acl,\nnetwork_area_key (existing SNA/project). Project zones use dns_zone_name;\nSNA default_nameservers sets resolvers, not zones.\n\n## Dependencies\n\nExisting SNA/project; Kubernetes/namespace DNS follows its own contracts.\n\n## Dialogue\n\nFree primary-zone suffixes:\nruns.onstackit.cloud, stackit.rocks, stackit.gg, stackit.zone, stackit.run.\nstackit.cloud is NOT a provided suffix. Add exactly ONE lowercase DNS label:\nletters/digits/hyphens, no leading/trailing hyphen, max63 characters.\nReuse confirmed domains. Requested remaining settings: propose name (lowercase/\nhyphens,max63), factual description(max1024), TTL3600s/native baseline;300s for\nexplicit frequent changes (range60..99999999). Explain caching/change tradeoff.\ntype: primary/secondary, never public/private visibility. Both are authoritative:\nprimary manages records at STACKIT (choose for new company zones); secondary\nreplicates external primaries. Their configuration is absent from this module:\nno complete secondary setup; never silently convert an existing secondary.\nContact: preserve an existing DNS contact; otherwise propose saved owner_email,\nthen the currently verified human login email as a reviewable default. Explain\nits source; never invent an address. Ask only if no contact is known. ACL currently\nhas NO enforcement in pinned provider, never promise restricted access; retain\nunless explicitly supplied. Preserve area unless explicit valid reassignment.\nAvailability unverified; free subdomain is NOT free DNS service.\n\n## Examples\n\nExample GmbH: example-gmbh.runs.onstackit.cloud; name example-gmbh-dns, TTL3600s.\ndev/prod/test below it are records, not additional free-zone labels.\n\n## Limits\n\nDedicated central-DNS dialogue: EXISTING-key patches only, no creation/regional\nconversion. Native Editor: explicit add/update/complete-set replacement,\nincluding regional zones. Corrections reuse zone keys; complete sets expose\nreviewable removals. Add only on explicit additional intent. Ask the target if\nseveral zones are ambiguous; preserve omitted fields.\nField-selection acceptance saves, never deploys; remaining suggestions stay available.\nNo SNA-only zones; empty map none.\nNo propagation/certificate/reachability/delegation proof.\n\n## Credentials\n\nSeparate provider/registrar access; no passwords, tokens or signing keys in chat.\n\n## Sources\n\nNative manifest and pinned provider0.114.0, reviewed2026-10-12.\nListed runs.onstackit.cloud controls over singular run.onstackit.cloud typo.",
      sha256:
        "4a1f648d10e6adff0561a9e0a81a03c8e5bc10948563d352d2a626a56f76e895",
    },
    {
      id: "firewall-infrastructure",
      file: "firewall-infrastructure.md",
      version: 5,
      checkedOn: "2026-10-13",
      qualification: "local-draft-not-reviewed-release",
      groups: ["network", "firewall"],
      mandatory: false,
      inputs: ["connectivity", "connectivity_regions"],
      dependencies: ["stackit-network-components"],
      sources: [
        {
          path: "src/modules/connectivity/variables.tf",
          sha256:
            "0bd989b948988de800a1769440711c692d34b2388758d93d140d619f52972b04",
        },
        {
          path: "src/modules/connectivity/5-firewall.tf",
          sha256:
            "f86ee60c1b4e61e161eea44c128c064dd2ae1a4970bbb2bad150f58edbf19909",
        },
        {
          path: "src/modules/connectivity/3-external-network.tf",
          sha256:
            "b89087871dcc96219d41f09cd452bdcbe75d33758b09673fdfbab0461a829c33",
        },
        {
          path: "src/modules/connectivity/4-internal-network.tf",
          sha256:
            "55a60f45e45fd8cb6ddd6633e47aaf9c8285bb99ce470314cfd57ff25c0b7152",
        },
        {
          path: "src/modules/firewall-config/5-ha-sync.tf",
          sha256:
            "0cf264ea4e1bbc487d65e6ee31ef9fd3ad75f758087239e5bc071ba38df3e39f",
        },
        {
          path: "src/modules/firewall-config/variables.tf",
          sha256:
            "a97603928b8edcd0364fbb21d971974cc984e81ac37b54c00400f78df4b8da1e",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A04", "A06", "A15", "A24"],
      fieldPaths: [
        "connectivity.firewall",
        "connectivity.firewall.flavor",
        "connectivity.firewall.ha",
        "connectivity.firewall.ha.backup_lan_ip",
        "connectivity.firewall.ha.backup_name",
        "connectivity.firewall.ha.backup_wan_ip",
        "connectivity.firewall.ha.backup_zone",
        "connectivity.firewall.ha.lan_vip",
        "connectivity.firewall.ha.vhid",
        "connectivity.firewall.lan_ip",
        "connectivity.firewall.lan_network_range",
        "connectivity.firewall.name",
        "connectivity.firewall.volume_performance_class",
        "connectivity.firewall.volume_size",
        "connectivity.firewall.wan_ip",
        "connectivity.firewall.wan_network_range",
        "connectivity.firewall.zone",
        "connectivity.firewalls",
        "connectivity.firewalls[*]",
        "connectivity.firewalls[*].flavor",
        "connectivity.firewalls[*].ha",
        "connectivity.firewalls[*].ha.backup_lan_ip",
        "connectivity.firewalls[*].ha.backup_name",
        "connectivity.firewalls[*].ha.backup_wan_ip",
        "connectivity.firewalls[*].ha.backup_zone",
        "connectivity.firewalls[*].ha.lan_vip",
        "connectivity.firewalls[*].ha.vhid",
        "connectivity.firewalls[*].lan_ip",
        "connectivity.firewalls[*].lan_network_range",
        "connectivity.firewalls[*].name",
        "connectivity.firewalls[*].volume_performance_class",
        "connectivity.firewalls[*].volume_size",
        "connectivity.firewalls[*].wan_ip",
        "connectivity.firewalls[*].wan_network_range",
        "connectivity.firewalls[*].zone",
        "connectivity_regions[*].firewalls",
        "connectivity_regions[*].firewalls[*]",
        "connectivity_regions[*].firewalls[*].flavor",
        "connectivity_regions[*].firewalls[*].ha",
        "connectivity_regions[*].firewalls[*].ha.backup_lan_ip",
        "connectivity_regions[*].firewalls[*].ha.backup_name",
        "connectivity_regions[*].firewalls[*].ha.backup_wan_ip",
        "connectivity_regions[*].firewalls[*].ha.backup_zone",
        "connectivity_regions[*].firewalls[*].ha.lan_vip",
        "connectivity_regions[*].firewalls[*].ha.vhid",
        "connectivity_regions[*].firewalls[*].lan_ip",
        "connectivity_regions[*].firewalls[*].lan_network_range",
        "connectivity_regions[*].firewalls[*].name",
        "connectivity_regions[*].firewalls[*].volume_performance_class",
        "connectivity_regions[*].firewalls[*].volume_size",
        "connectivity_regions[*].firewalls[*].wan_ip",
        "connectivity_regions[*].firewalls[*].wan_network_range",
        "connectivity_regions[*].firewalls[*].zone",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/firewall-infrastructure.md",
      text: '# OPNsense Firewall Infrastructure and HA\n\n## Purpose\n\nCentral OPNsense active/passive HA; never implicit for SNA-only.\n\n## Accelerator Contract\n\nconnectivity.firewall applies per area; firewalls maps stable area keys.\nNative zone/flavor/name, volume class/size, LAN/WAN CIDRs/IPs; ha is an object\nrequiring a different backup_zone, with optional backup_name/node IPs/lan_vip/vhid.\nLAN VIP is the platform next hop. HA uses unicast CARP, pfsync over LAN and XMLRPC.\nPost-API policy sync separately replicates aliases/categories/rules/NAT/routes.\n\n## Dependencies\n\nSNA pools, area keys and authorized zones/flavors. Confirm free LAN/WAN subnets;\ntransfer network is not HA transport. Dependencies never activate services.\n\n## Dialogue\n\nRetain requested HA. Combined requests continue with firewall on complete saved\nSNA; never force SNA-first or re-ask HA consent.\nBroad setup asks one unresolved traffic/capacity/operations decision even with\nHA patches; narrow changes need no questionnaire. Up to three missing native\ninputs. Same-subnet traffic is not a routed path. Defaults are not consent;\nSNA acceptance never proves whole-apply safety.\n\n## Examples\n\nha = { backup_zone = "eu01-2" }: synthetic, not availability.\nfirewall=null disables natively, never via chat.\n\n## Limits\n\nNo active/active, automatic public ingress IP failover, throughput/session/SLA\nguarantee. Backup has its own WAN public IP; primary stays bound to its NIC.\nCentral single/map chat patches preserve forms/keys/HA and unrelated values.\nSeveral areas require explicit target selection. New maps cover every area:\nask before enabling additional appliances; no implicit all-area scope.\nNew appliances require all five mandatory fields together; existing ones accept\npartial updates. Validate containment in each affected area, non-overlapping\nLAN/WAN/transfer, usable distinct IPs and different zones. Native cidrhost\ndefaults4/5/6 stay implicit; propose IPs only when saved/user-confirmed.\nProject count proves neither free CIDRs nor\nflavor capacity. Product choices need saved/user values or authorized catalogues.\nNo removal, regional conversion/patch, policy, access/bootstrap or execution.\nIncomplete field selections save nothing. Acceptance saves only drafts;\nPlan/Apply need separate review/authorization. No IPAM/failover proof.\n\n## Credentials\n\nProtected provisioning/node/API bindings; HA needs both nodes.\nNever ask for or expose passwords, SSH keys or API secrets.\n\n## Sources\n\nFingerprint local connectivity/policy. PR #55, d7633e2/1fb8f0c implemented HA;\n#32 OPNsense, #51 VPN/policy. Implementation is not live failover qualification.',
      sha256:
        "15e7bcf3d9bd15f63472ac1e2e7f26f2f4c75cd180dde0e787cf577efca488bc",
    },
    {
      id: "vpn",
      file: "vpn.md",
      version: 1,
      checkedOn: "2026-10-10",
      qualification: "local-draft-not-reviewed-release",
      groups: ["network"],
      mandatory: false,
      inputs: ["connectivity", "connectivity_regions", "vpn_pre_shared_keys"],
      dependencies: ["stackit-network-components"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "src/modules/connectivity/variables.tf",
          sha256:
            "0bd989b948988de800a1769440711c692d34b2388758d93d140d619f52972b04",
        },
        {
          path: "src/modules/connectivity/7-vpn.tf",
          sha256:
            "b96c19cfcc70dfdb21d69f29c92d7c71343cfb272e72588d456248502a2a261b",
        },
        {
          path: "landing-zone-configurator/docs/vpn-configuration-scope.md",
          sha256:
            "4745879cf0ab0272132319425e2e916593f437c7b27c4b74f7a7fd5b59a6fd32",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A07", "A16", "A24"],
      fieldPaths: [
        "connectivity.vpn",
        "connectivity.vpn.availability_zones",
        "connectivity.vpn.availability_zones.tunnel1",
        "connectivity.vpn.availability_zones.tunnel2",
        "connectivity.vpn.connections",
        "connectivity.vpn.connections[*]",
        "connectivity.vpn.connections[*].display_name",
        "connectivity.vpn.connections[*].enabled",
        "connectivity.vpn.connections[*].local_subnets",
        "connectivity.vpn.connections[*].local_subnets[*]",
        "connectivity.vpn.connections[*].remote_subnets",
        "connectivity.vpn.connections[*].remote_subnets[*]",
        "connectivity.vpn.connections[*].static_routes",
        "connectivity.vpn.connections[*].static_routes[*]",
        "connectivity.vpn.connections[*].tunnel1",
        "connectivity.vpn.connections[*].tunnel1.peering",
        "connectivity.vpn.connections[*].tunnel1.peering.local_address",
        "connectivity.vpn.connections[*].tunnel1.peering.remote_address",
        "connectivity.vpn.connections[*].tunnel1.phase1",
        "connectivity.vpn.connections[*].tunnel1.phase1.dh_groups",
        "connectivity.vpn.connections[*].tunnel1.phase1.dh_groups[*]",
        "connectivity.vpn.connections[*].tunnel1.phase1.encryption_algorithms",
        "connectivity.vpn.connections[*].tunnel1.phase1.encryption_algorithms[*]",
        "connectivity.vpn.connections[*].tunnel1.phase1.integrity_algorithms",
        "connectivity.vpn.connections[*].tunnel1.phase1.integrity_algorithms[*]",
        "connectivity.vpn.connections[*].tunnel1.phase1.rekey_time",
        "connectivity.vpn.connections[*].tunnel1.phase2",
        "connectivity.vpn.connections[*].tunnel1.phase2.dh_groups",
        "connectivity.vpn.connections[*].tunnel1.phase2.dh_groups[*]",
        "connectivity.vpn.connections[*].tunnel1.phase2.dpd_action",
        "connectivity.vpn.connections[*].tunnel1.phase2.encryption_algorithms",
        "connectivity.vpn.connections[*].tunnel1.phase2.encryption_algorithms[*]",
        "connectivity.vpn.connections[*].tunnel1.phase2.integrity_algorithms",
        "connectivity.vpn.connections[*].tunnel1.phase2.integrity_algorithms[*]",
        "connectivity.vpn.connections[*].tunnel1.phase2.rekey_time",
        "connectivity.vpn.connections[*].tunnel1.phase2.start_action",
        "connectivity.vpn.connections[*].tunnel1.remote_address",
        "connectivity.vpn.connections[*].tunnel2",
        "connectivity.vpn.connections[*].tunnel2.peering",
        "connectivity.vpn.connections[*].tunnel2.peering.local_address",
        "connectivity.vpn.connections[*].tunnel2.peering.remote_address",
        "connectivity.vpn.connections[*].tunnel2.phase1",
        "connectivity.vpn.connections[*].tunnel2.phase1.dh_groups",
        "connectivity.vpn.connections[*].tunnel2.phase1.dh_groups[*]",
        "connectivity.vpn.connections[*].tunnel2.phase1.encryption_algorithms",
        "connectivity.vpn.connections[*].tunnel2.phase1.encryption_algorithms[*]",
        "connectivity.vpn.connections[*].tunnel2.phase1.integrity_algorithms",
        "connectivity.vpn.connections[*].tunnel2.phase1.integrity_algorithms[*]",
        "connectivity.vpn.connections[*].tunnel2.phase1.rekey_time",
        "connectivity.vpn.connections[*].tunnel2.phase2",
        "connectivity.vpn.connections[*].tunnel2.phase2.dh_groups",
        "connectivity.vpn.connections[*].tunnel2.phase2.dh_groups[*]",
        "connectivity.vpn.connections[*].tunnel2.phase2.dpd_action",
        "connectivity.vpn.connections[*].tunnel2.phase2.encryption_algorithms",
        "connectivity.vpn.connections[*].tunnel2.phase2.encryption_algorithms[*]",
        "connectivity.vpn.connections[*].tunnel2.phase2.integrity_algorithms",
        "connectivity.vpn.connections[*].tunnel2.phase2.integrity_algorithms[*]",
        "connectivity.vpn.connections[*].tunnel2.phase2.rekey_time",
        "connectivity.vpn.connections[*].tunnel2.phase2.start_action",
        "connectivity.vpn.connections[*].tunnel2.remote_address",
        "connectivity.vpn.display_name",
        "connectivity.vpn.plan_id",
        "connectivity.vpn.routing_type",
        "connectivity_regions[*].vpn",
        "connectivity_regions[*].vpn.availability_zones",
        "connectivity_regions[*].vpn.availability_zones.tunnel1",
        "connectivity_regions[*].vpn.availability_zones.tunnel2",
        "connectivity_regions[*].vpn.connections",
        "connectivity_regions[*].vpn.connections[*]",
        "connectivity_regions[*].vpn.connections[*].display_name",
        "connectivity_regions[*].vpn.connections[*].enabled",
        "connectivity_regions[*].vpn.connections[*].local_subnets",
        "connectivity_regions[*].vpn.connections[*].local_subnets[*]",
        "connectivity_regions[*].vpn.connections[*].remote_subnets",
        "connectivity_regions[*].vpn.connections[*].remote_subnets[*]",
        "connectivity_regions[*].vpn.connections[*].static_routes",
        "connectivity_regions[*].vpn.connections[*].static_routes[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel1",
        "connectivity_regions[*].vpn.connections[*].tunnel1.peering",
        "connectivity_regions[*].vpn.connections[*].tunnel1.peering.local_address",
        "connectivity_regions[*].vpn.connections[*].tunnel1.peering.remote_address",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase1",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase1.dh_groups",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase1.dh_groups[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase1.encryption_algorithms",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase1.encryption_algorithms[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase1.integrity_algorithms",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase1.integrity_algorithms[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase1.rekey_time",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase2",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase2.dh_groups",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase2.dh_groups[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase2.dpd_action",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase2.encryption_algorithms",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase2.encryption_algorithms[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase2.integrity_algorithms",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase2.integrity_algorithms[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase2.rekey_time",
        "connectivity_regions[*].vpn.connections[*].tunnel1.phase2.start_action",
        "connectivity_regions[*].vpn.connections[*].tunnel1.remote_address",
        "connectivity_regions[*].vpn.connections[*].tunnel2",
        "connectivity_regions[*].vpn.connections[*].tunnel2.peering",
        "connectivity_regions[*].vpn.connections[*].tunnel2.peering.local_address",
        "connectivity_regions[*].vpn.connections[*].tunnel2.peering.remote_address",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase1",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase1.dh_groups",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase1.dh_groups[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase1.encryption_algorithms",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase1.encryption_algorithms[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase1.integrity_algorithms",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase1.integrity_algorithms[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase1.rekey_time",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase2",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase2.dh_groups",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase2.dh_groups[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase2.dpd_action",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase2.encryption_algorithms",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase2.encryption_algorithms[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase2.integrity_algorithms",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase2.integrity_algorithms[*]",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase2.rekey_time",
        "connectivity_regions[*].vpn.connections[*].tunnel2.phase2.start_action",
        "connectivity_regions[*].vpn.connections[*].tunnel2.remote_address",
        "connectivity_regions[*].vpn.display_name",
        "connectivity_regions[*].vpn.plan_id",
        "connectivity_regions[*].vpn.routing_type",
      ],
      source: "landing-zone-configurator/docs/assistant-knowledge/vpn.md",
      text: '# Site-to-Site VPN\n\n## Purpose\n\nConnect explicitly requested external networks to the platform through supported\nsite-to-site VPN gateways and tunnels. VPN is not required for project-to-project\ncommunication inside an SNA and must not be introduced into an SNA-first task.\n\n## Accelerator Contract\n\nNative connectivity.vpn and supported connectivity_regions entries carry the\ngateway, plan, routing type, connections, tunnel peers, routes/subnets and\nIKE/IPsec settings defined by the root schema. vpn_pre_shared_keys is a separate\nprotected input. Use actual gateway/connection/tunnel keys; do not flatten the\ncontract or invent arbitrary VPN appliances. Regional root calls exist, but\nservice availability and plan compatibility still need authorized live checks.\nNative defaults: `plan_id = "p100"` and `routing_type = "ROUTE_BASED"` (not\n`static`/`dynamic`). Both tunnels use native peering, phase1 and phase2 settings.\n\n## Dependencies\n\nSNA routing, confirmed non-overlapping local/remote networks, reachable peers\nand separate credential bindings. Public PIM product facts are not proof of\navailability for the target project or region. A billing SKU is not a plan ID.\n\n## Dialogue\n\nFirst confirm that external connectivity is needed now. Ask about site count,\npeer capability, required throughput/connections, local/remote networks and\navailability. Use labels and business requirements, not requests for plan IDs.\nMatch live PIM attributes to authorized plan options when selecting; unavailable\neu02 data must not be substituted with eu01. Never ask for PSKs or private keys.\n\n## Examples\n\nSynthetic intent: one approved external site, two tunnels if the confirmed\nconnection contract calls for them, explicit peer subnets. connectivity.vpn =\nnull disables that optional configuration. This field fragment is not a full\ngateway proposal and never contains a preshared key.\n\n## Limits\n\nNative Editor proposals support reviewed public VPN settings, not credentials.\nAcceptance changes only the draft. Do not\nassume compatible encryption, peer routes, performance or failover from a plan\nname. Plans, quotas and tunnel state are live facts. Configuration does not\nprove packets traverse the connection; routing and overlap checks are separate.\n\n## Credentials\n\nProvider access and tunnel PSKs use separate externally supplied bindings.\nNever request or export PSK values through the model. Key rotation and gateway\ncreation need explicit authorized execution, not a conversational recommendation.\nSupply `vpn_pre_shared_keys` per connection/tunnel through\n`TF_VAR_vpn_pre_shared_keys` or gitignored tfvars, outside the Assistant.\n\n## Sources\n\nRoot variables, connectivity wiring and VPN implementation are manifest sources.\nRe-review regional/plan/tunnel contract changes before regeneration. Live\ncatalogues/PIM remain separately fetched facts, not a frozen Markdown SKU list.',
      sha256:
        "ad975fb118c2e323af9bee2973691ff73c986fb2dc81f8e9f65381694f7f3bad",
    },
    {
      id: "firewall-policy",
      file: "firewall-policy.md",
      version: 1,
      checkedOn: "2026-10-10",
      qualification: "local-draft-not-reviewed-release",
      groups: ["firewall"],
      mandatory: false,
      inputs: ["firewall_config"],
      dependencies: ["firewall-infrastructure", "firewall-access-bootstrap"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/modules/firewall-config/variables.tf",
          sha256:
            "a97603928b8edcd0364fbb21d971974cc984e81ac37b54c00400f78df4b8da1e",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "src/providers.tf",
          sha256:
            "14edbcc911095468aaa5ee05448246bfce68952f0ddb03c8084c07f38b6ab6d0",
        },
        {
          path: "src/_firewall-bootstrap.tf",
          sha256:
            "07f5c41f66145863c198ab250e75fed303ce2eb098a5fb1b01626b65499ae220",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A13", "A16", "A23", "A24"],
      fieldPaths: [
        "firewall_config",
        "firewall_config.aliases",
        "firewall_config.aliases[*]",
        "firewall_config.aliases[*].content",
        "firewall_config.aliases[*].content[*]",
        "firewall_config.aliases[*].description",
        "firewall_config.aliases[*].enabled",
        "firewall_config.aliases[*].stats",
        "firewall_config.aliases[*].type",
        "firewall_config.aliases[*].update_freq",
        "firewall_config.endpoint",
        "firewall_config.insecure",
        "firewall_config.outbound_nat",
        "firewall_config.outbound_nat[*]",
        "firewall_config.outbound_nat[*].description",
        "firewall_config.outbound_nat[*].destination_net",
        "firewall_config.outbound_nat[*].disable_nat",
        "firewall_config.outbound_nat[*].enabled",
        "firewall_config.outbound_nat[*].interface",
        "firewall_config.outbound_nat[*].ip_protocol",
        "firewall_config.outbound_nat[*].log",
        "firewall_config.outbound_nat[*].protocol",
        "firewall_config.outbound_nat[*].sequence",
        "firewall_config.outbound_nat[*].source_net",
        "firewall_config.outbound_nat[*].target_ip",
        "firewall_config.port_forwards",
        "firewall_config.port_forwards[*]",
        "firewall_config.port_forwards[*].description",
        "firewall_config.port_forwards[*].destination_net",
        "firewall_config.port_forwards[*].destination_port",
        "firewall_config.port_forwards[*].enabled",
        "firewall_config.port_forwards[*].interfaces",
        "firewall_config.port_forwards[*].interfaces[*]",
        "firewall_config.port_forwards[*].ip_protocol",
        "firewall_config.port_forwards[*].log",
        "firewall_config.port_forwards[*].nat_reflection",
        "firewall_config.port_forwards[*].protocol",
        "firewall_config.port_forwards[*].sequence",
        "firewall_config.port_forwards[*].source_net",
        "firewall_config.port_forwards[*].target_ip",
        "firewall_config.port_forwards[*].target_port",
        "firewall_config.routes",
        "firewall_config.routes[*]",
        "firewall_config.routes[*].description",
        "firewall_config.routes[*].enabled",
        "firewall_config.routes[*].gateway",
        "firewall_config.routes[*].network",
        "firewall_config.rules",
        "firewall_config.rules[*]",
        "firewall_config.rules[*].action",
        "firewall_config.rules[*].description",
        "firewall_config.rules[*].destination_invert",
        "firewall_config.rules[*].destination_net",
        "firewall_config.rules[*].destination_port",
        "firewall_config.rules[*].direction",
        "firewall_config.rules[*].enabled",
        "firewall_config.rules[*].interfaces",
        "firewall_config.rules[*].interfaces[*]",
        "firewall_config.rules[*].ip_protocol",
        "firewall_config.rules[*].log",
        "firewall_config.rules[*].protocol",
        "firewall_config.rules[*].quick",
        "firewall_config.rules[*].sequence",
        "firewall_config.rules[*].source_invert",
        "firewall_config.rules[*].source_net",
        "firewall_config.rules[*].source_port",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/firewall-policy.md",
      text: "# OPNsense Policy, Routes and NAT\n\n## Purpose\n\nExplain native OPNsense policy; distinguish filtering, routes and NAT.\n\n## Accelerator Contract\n\nNative firewall_config has endpoint/TLS and aliases, routes, rules, outbound_nat,\nport_forwards maps. Rules use pass/block/reject, in/out, sequence, interfaces,\naddresses, ports and protocols. Alias/gateway references must resolve;\nurltable aliases need update_freq. Root bootstrap/provider wiring controls\navailability. The singleton policy path does not manage every area/appliance.\n\n## Dependencies\n\nInfrastructure/access/bootstrap are prerequisites. API-written policy needs\nexplicit HA sync. Firewall routing alone does not prove tenant isolation.\n\n## Dialogue\n\nDisclose immediately: chat cannot define/propose rules or NAT. Guided editor\npolicy management and chat proposals are currently unsupported (#101). Existing generic\nfields remain under Operations / Firewall rules, not a qualified workflow.\nThe firewall admin configures policy manually in OPNsense after provisioning.\nNo questionnaire promising rules. Traffic requirements inform infrastructure,\nnot policy. Never insert allow-any, wildcard aliases or public management.\n\n## Examples\n\nfirewall_config = null is native opt-out. HTTPS rules need explicit source,\ndestination and interface. Empty maps do not prove deny-all or absence of\nunmanaged rules; fragments do not automatically replace live policy.\n\n## Limits\n\nSubnet/alias/gateway references and rule ordering need dedicated validation and\npacket tests. Saved policy or HA sync is not isolation, reachability or live-state\nproof. No automatic apply; takeover needs manual-policy/state reconciliation.\n\n## Credentials\n\nAPI credentials, admin access and private reachability are external bindings.\nNever request or show keys/secrets.\n\n## Sources\n\nModule variables, root provider/bootstrap and module calls define behavior.\nRe-review API/schema/HA changes; production packet tests remain separate.",
      sha256:
        "6a812b80465cc12061936237b32b52ccf47c563a39135e37171f2855715ca6f7",
    },
    {
      id: "firewall-access-bootstrap",
      file: "firewall-access-bootstrap.md",
      version: 2,
      checkedOn: "2026-11-10",
      qualification: "local-draft-not-reviewed-release",
      groups: ["firewall", "credentials"],
      mandatory: false,
      inputs: [
        "firewall_admin_username",
        "firewall_admin_password",
        "firewall_carp_passwords",
        "firewall_external_carp_areas",
        "firewall_api_credentials",
        "firewall_bootstrap",
        "firewall_api_secret_version",
        "firewall_bootstrap_username",
        "firewall_bootstrap_password",
      ],
      dependencies: ["firewall-infrastructure", "management-state"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/_firewall-bootstrap.tf",
          sha256:
            "07f5c41f66145863c198ab250e75fed303ce2eb098a5fb1b01626b65499ae220",
        },
        {
          path: "src/providers.tf",
          sha256:
            "14edbcc911095468aaa5ee05448246bfce68952f0ddb03c8084c07f38b6ab6d0",
        },
        {
          path: "landing-zone-configurator/docs/deployment-credentials.md",
          sha256:
            "e003def890db3ea64fff99593d8dae7d2cb635541bb5eb2be5a71abea04322e2",
        },
        {
          path: "src/modules/connectivity/5-firewall.tf",
          sha256:
            "f86ee60c1b4e61e161eea44c128c064dd2ae1a4970bbb2bad150f58edbf19909",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A13", "A16", "A23"],
      fieldPaths: [
        "firewall_admin_username",
        "firewall_bootstrap_username",
        "firewall_bootstrap",
        "firewall_api_secret_version",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/firewall-access-bootstrap.md",
      text: "# Firewall Access and Bootstrap Phases\n\n## Purpose\n\nPrepare appliance access without secrets in conversations or exports.\n\n## Accelerator Contract\n\nNative roots: firewall_admin_username, firewall_admin_password,\nfirewall_api_credentials, firewall_bootstrap, firewall_api_secret_version,\nfirewall_bootstrap_username and firewall_bootstrap_password.\nNew native VMs initialize the configured admin before API/HA setup when\nfirewall_admin_password is non-null; null skips preconfigured images. Separate\nbootstrap credentials authenticate the image account. Verify a custom admin before\ngiving the retained image account the same password. Upgrades/variable changes\nnever reset existing VMs. Packaged Hosted Runners require a new native source pin.\nfirewall_bootstrap is a separate boolean API-key phase for single\nconnectivity.firewall, with local credentials and later management Vault use.\nFile/provider paths are native execution details. Policy follows actual predicates.\n\n## Dependencies\n\nRequire a supported firewall, management secrets and provider/appliance access;\nHA covers both nodes. Credential foundations remain mandatory.\n\n## Dialogue\n\nClarify creation/bootstrap/policy, authorized Runner reachability and credential\nownership. Use secure bindings; never request password/API values or internal\nsecret-version IDs. Image defaults do not authorize initialization.\n\n## Examples\n\nSynthetic native phase fragment: firewall_bootstrap = false. It is not alone a\ncomplete policy prerequisite; external credentials, secret availability and\nthe enabled firewall_config contract must be checked independently.\n\n## Limits\n\nDo not claim generic regional/multi-appliance bootstrap parity, automatic\ncredential rotation or fully qualified execution outside the Configurator.\nCurrent chat cannot alter secrets, bootstrap access or execution grants.\nLocal credential-file creation is a sensitive execution side effect; it must\nnot be triggered merely by selecting a template or accepting an SNA proposal.\n\n## Credentials\n\nPasswords/API keys stay in secure external bindings; never echo defaults from\nsource code. Secret-version metadata is not a value to infer. No token rotation,\ncredential-file reads, raw state or plan transfer to model context.\n\n## Sources\n\nRoot variables, creation provisioners, bootstrap logic and providers define scope;\nreview secret precedence before regeneration. This text is not certification.\n",
      sha256:
        "909657e6143fe2a57e0def7eb74c7b877c2726602f3d3806add4bf3c8b104e13",
    },
    {
      id: "devops-git",
      file: "devops-git.md",
      version: 6,
      checkedOn: "2026-11-20",
      qualification: "local-draft-not-reviewed-release",
      groups: ["platform"],
      mandatory: false,
      inputs: ["devops"],
      dependencies: ["management-state"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/modules/devops/variables.tf",
          sha256:
            "a756d1b711c4608e1c5905cfe5cbec4595fc1f9d729f22561232c6387d0a8fc8",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "src/providers.tf",
          sha256:
            "14edbcc911095468aaa5ee05448246bfce68952f0ddb03c8084c07f38b6ab6d0",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/model-serving.ts",
          sha256:
            "b34501be05eadbbf3d1109450518d36edcd2e03d29dde18e42a4fb484b8dd2e3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/git-dialogue.ts",
          sha256:
            "983546492969af881d8d414f5fb13b17446609ce054893b78fa821574fd19ffa",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/routes.ts",
          sha256:
            "b2b88c4481c81fb35d652162da04192f3d10b855e9643a0fd22fd70b0b87dcb9",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service.ts",
          sha256:
            "e6258bb5f41ae96a73ca6fe8be4cd3981e43ed8c51def548bf177f09b7502063",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/TemplateAdvice.tsx",
          sha256:
            "c811de2ce928b471debf221237da428eb102ff6153aacc0488e988fe0c323b0f",
        },
        {
          path: "src/modules/landing-zone/8-git.tf",
          sha256:
            "2d0990417d4e0c6fdb442ec9fadde4213b5d0f310608ec42af4bbeb80208532e",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/template-parameters.ts",
          sha256:
            "7fcf163c6fbb766a0d40cdc7fa0a6832071b094365fca5eed586368b17dddfcb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
      ],
      externalSources: [
        "https://docs.stackit.cloud/products/developer-platform/git/basics/plan-size-of-git-service/",
        "https://github.com/stackitcloud/terraform-provider-stackit/blob/v0.114.0/stackit/internal/services/git/instance/resource.go",
      ],
      scenarios: ["A08", "A24"],
      fieldPaths: [
        "devops",
        "devops.allowed_network_ranges",
        "devops.allowed_network_ranges[*]",
        "devops.git_flavor",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/devops-git.md",
      text: '# DevOps Git Service\n\n## Purpose\n\nManaged Git.\n\n## Accelerator Contract\n\nRoot sets project/owner/name; devops=null or git_flavor=null skips Git even with ACLs. Fields:git_flavor,allowed_network_ranges. Native ACL default:["0.0.0.0/0"].\nApplication Git(enabled/flavor/acl):default off, separate instance.\nRoot devops: one instance; clarify central/project-template scope.\n\n## Dependencies\n\nManagement/state, identity/rights, networks; live availability/prices.\n\n## Dialogue\n\nGit100:shared repos/CI, max100 users; Git10:pilots, max10. Per-instance ceilings; storage growth never raises user limits. Above100,\nseparate team/project instances or narrower scope, never invented larger plans,\nfederation/distribution. Project Git supplies separate instances; Corporate/SNA\ndoes NOT make managed endpoints private. Keep confirmed user scope.\nProject or labelled documented plans are not entitlements.\nCompany-standard requests delegate recommendations. Native defaults may be labelled proposal assumptions, never consent. Explicit restrictions win; no guessed IPs. "Use default" adopts native ACL; disclose public reachability, never reask. Preserve topology and UI language.\n\n## Examples\n\nReview Editor drafts; never silently change both scopes.\n\n## Limits\n\nProvider0.114 flavor AND ACL changes REPLACE Git; review data migration.\nNo guaranteed uninterrupted resize/data preservation, backup/restore, SSO or CI.\nAcceptance creates no resources/rights.\n\n## Credentials\n\nProvisioning!=user access. No secrets/hidden IDs in chat.\n\n## Sources\n\nNative inputs, pinned provider, official sizing.\n',
      sha256:
        "8b66d65a0bbc566af83c5ab082b9e52c509b4397c341fff01b4cbf390bef5dc7",
    },
    {
      id: "platform-kubernetes",
      file: "platform-kubernetes.md",
      version: 2,
      checkedOn: "2026-12-14",
      qualification: "local-draft-not-reviewed-release",
      groups: ["platform"],
      mandatory: false,
      inputs: [
        "private_runner_pools",
        "platform_kubernetes",
        "platform_kubernetes_kube_config_override",
      ],
      dependencies: ["stackit-network-components", "observability"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/_private-runners.tf",
          sha256:
            "90a012aba9ea58df8606e9c8c338a607319e88caf38d8060170903a84b49084a",
        },
        {
          path: "src/modules/private-runner/main.tf",
          sha256:
            "0dc55fd8158b550e61a33bc24b59456d74c80933f1f0954c9d90f32717374c06",
        },
        {
          path: "src/modules/platform-kubernetes/variables.tf",
          sha256:
            "e28b32bc80ca8c3e6a74c12b93318912e30af17f2c7b7bc2d8b37361cf7514e7",
        },
        {
          path: "src/modules/debug-bastion/variables.tf",
          sha256:
            "cb77efd8dd32be6978247893189bdb9ccab0266ebedd0c9905c9ca84160502c2",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "src/providers.tf",
          sha256:
            "14edbcc911095468aaa5ee05448246bfce68952f0ddb03c8084c07f38b6ab6d0",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/common-validation.ts",
          sha256:
            "3e7b78a6eccf4590b74c18663bdd57539df8c2db4d979f40c6227d0e003d806d",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A05", "A09", "A15", "A16", "A24"],
      fieldPaths: [
        "platform_kubernetes",
        "platform_kubernetes[*]",
        "platform_kubernetes[*].cluster",
        "platform_kubernetes[*].cluster.kubernetes_version_min",
        "platform_kubernetes[*].cluster.maintenance",
        "platform_kubernetes[*].cluster.maintenance.enable_kubernetes_version_updates",
        "platform_kubernetes[*].cluster.maintenance.enable_machine_image_version_updates",
        "platform_kubernetes[*].cluster.maintenance.end",
        "platform_kubernetes[*].cluster.maintenance.start",
        "platform_kubernetes[*].cluster.name",
        "platform_kubernetes[*].cluster.node_pools",
        "platform_kubernetes[*].cluster.node_pools[*]",
        "platform_kubernetes[*].cluster.node_pools[*].allow_system_components",
        "platform_kubernetes[*].cluster.node_pools[*].availability_zones",
        "platform_kubernetes[*].cluster.node_pools[*].availability_zones[*]",
        "platform_kubernetes[*].cluster.node_pools[*].labels",
        "platform_kubernetes[*].cluster.node_pools[*].labels[*]",
        "platform_kubernetes[*].cluster.node_pools[*].machine_type",
        "platform_kubernetes[*].cluster.node_pools[*].maximum",
        "platform_kubernetes[*].cluster.node_pools[*].minimum",
        "platform_kubernetes[*].cluster.node_pools[*].name",
        "platform_kubernetes[*].cluster.node_pools[*].os_name",
        "platform_kubernetes[*].cluster.node_pools[*].volume_size",
        "platform_kubernetes[*].cluster.node_pools[*].volume_type",
        "platform_kubernetes[*].debug_bastion",
        "platform_kubernetes[*].debug_bastion.assign_public_ip",
        "platform_kubernetes[*].debug_bastion.availability_zone",
        "platform_kubernetes[*].debug_bastion.boot_volume_size",
        "platform_kubernetes[*].debug_bastion.enabled",
        "platform_kubernetes[*].debug_bastion.image_id",
        "platform_kubernetes[*].debug_bastion.install_kubectl",
        "platform_kubernetes[*].debug_bastion.machine_type",
        "platform_kubernetes[*].debug_bastion.name",
        "platform_kubernetes[*].debug_bastion.ssh_allowed_cidrs",
        "platform_kubernetes[*].debug_bastion.ssh_allowed_cidrs[*]",
        "platform_kubernetes[*].debug_bastion.ssh_public_key",
        "platform_kubernetes[*].debug_bastion.ssh_public_key_path",
        "platform_kubernetes[*].dns",
        "platform_kubernetes[*].dns.create_zones",
        "platform_kubernetes[*].dns.enabled",
        "platform_kubernetes[*].dns.gateway_api",
        "platform_kubernetes[*].dns.zones",
        "platform_kubernetes[*].dns.zones[*]",
        "platform_kubernetes[*].encrypted_volumes",
        "platform_kubernetes[*].encrypted_volumes.enabled",
        "platform_kubernetes[*].encrypted_volumes.kms_key_name",
        "platform_kubernetes[*].encrypted_volumes.kms_key_version",
        "platform_kubernetes[*].encrypted_volumes.kms_keyring_name",
        "platform_kubernetes[*].encrypted_volumes.storage_class_name",
        "platform_kubernetes[*].network",
        "platform_kubernetes[*].network.firewall_next_hop_ip",
        "platform_kubernetes[*].network.network_area_key",
        "platform_kubernetes[*].network.sna_enabled",
        "platform_kubernetes[*].network.sna_network_area_id",
        "platform_kubernetes[*].network.sna_network_prefix_length",
        "platform_kubernetes[*].observability",
        "platform_kubernetes[*].observability.acl",
        "platform_kubernetes[*].observability.acl[*]",
        "platform_kubernetes[*].observability.enabled",
        "platform_kubernetes[*].observability.name",
        "platform_kubernetes[*].observability.plan_name",
        "platform_kubernetes[*].region",
        "platform_kubernetes[*].role_assignments",
        "platform_kubernetes[*].role_assignments[*]",
        "platform_kubernetes[*].role_assignments[*].role",
        "platform_kubernetes[*].role_assignments[*].subject",
        "private_runner_pools",
        "private_runner_pools[*]",
        "private_runner_pools[*].availability_zone",
        "private_runner_pools[*].image_id",
        "private_runner_pools[*].machine_type",
        "private_runner_pools[*].management_ip",
        "private_runner_pools[*].network_area_key",
        "private_runner_pools[*].network_prefix_length",
        "private_runner_pools[*].pool_size",
        "private_runner_pools[*].region",
        "private_runner_pools[*].sna_network_area_id",
        "private_runner_pools[*].ssh_public_key",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/platform-kubernetes.md",
      text: '# Platform Kubernetes, KMS and Bastion\n\n## Purpose\n\nConfigure SKE and node pools. Ask separately about DNS, monitoring,\nencryption and debug access.\n\n## Accelerator Contract\n\nplatform_kubernetes is a keyed map. Each entry has region and cluster with\nname, kubernetes_version_min, node_pools and maintenance. Pools define name,\nmachine_type, minimum/maximum, availability_zones and optional system-component,\nvolume, OS and label settings. network uses sna_enabled, network_area_key,\nsna_network_area_id, firewall_next_hop_ip and sna_network_prefix_length; root\nresolves native area keys or an explicitly bound external area for eu01/eu02.\ndns, observability, encrypted_volumes, debug_bastion and role_assignments are\nseparate options. KMS-backed storage classes do not encrypt every volume.\nDebug bastion is a separate VM/SSH feature. Protected\nplatform_kubernetes_kube_config_override is not public chat configuration.\n\n## Dependencies\n\nSKE creation needs no private runner. For private Kubernetes/Helm, match\nprivate_runner_pools by region and SNA key or explicit ID. Offer one VM if\nmissing. Confirm image UUID, private admin IP and public Ed25519 key. Verify\nGit enrollment, routing and RBAC separately. Keep the API private.\n\n## Dialogue\n\nAsk about scale, connectivity, system/workload pools, availability, maintenance,\nencryption and operational access.\nUse live versions/machines/zones/volumes, not static default SKUs. Never create\na bastion, expose SSH to all networks or enable demos merely to "test SNA".\n\n## Examples\n\nDisable with platform_kubernetes = {}. Check addresses, capacity and quotas.\n\n## Limits\n\nThe Editor supports reviewed public cluster/KMS/bastion drafts, not credentials\nor deployment. Validate region, prefixes, pool minimum/maximum, system pools\nand area references. Defaults may contain regional zones. Connectivity, provider\naccess, KMS and node health need separate execution qualification.\n\n## Credentials\n\nProvider/KMS rights, Kubernetes access and bastion SSH need distinct secure\nbindings. Never request kubeconfig, private SSH keys or KMS secrets; external\noverrides must match the native contract.\n\n## Sources\n\nReview root wiring, cluster and bastion variables, providers and validation.',
      sha256:
        "3818849752b0e55f7b5dee94fcc2058c46c80ee8ade2bcd2e35b31ea7c39fb77",
    },
    {
      id: "project-templates",
      file: "project-templates.md",
      version: 12,
      checkedOn: "2026-11-20",
      qualification: "local-draft-not-reviewed-release",
      groups: ["projects"],
      mandatory: false,
      inputs: ["landing_zones"],
      dependencies: [
        "governance-folders",
        "stackit-network-components",
        "observability",
      ],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/modules/landing-zone/variables.tf",
          sha256:
            "bfc5ed4b5cd45d33a0fc785c780aafe399b105f16a55a99c7ab24d3883037407",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/application-permission-dialogue.ts",
          sha256:
            "2d5a0057c1b0b34e4a0112c8e2f6f64305a6a67112fcbe51cf4bd5875ebef42f",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/project-templates.ts",
          sha256:
            "445c31cbc02a1d60fcb161c408e0e24919b40b9cf1878c3dd65ce55b7101d5ee",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/common-validation.ts",
          sha256:
            "3e7b78a6eccf4590b74c18663bdd57539df8c2db4d979f40c6227d0e003d806d",
        },
        {
          path: "src/modules/landing-zone/3-network.tf",
          sha256:
            "0f37a5a088f8555a2c3019d63c2a1b4087aab032bd2fb455d391726deb953471",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/application-plan.ts",
          sha256:
            "ae7c00e4598c0fd2d2a152fe30bba862c24cbf0aecfa4de187b10276175239de",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/application-access.ts",
          sha256:
            "855c2c9f1957e7ba2bdeb7bddde845d3f1286704a2103ebfb0d74988c9adf038",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/application-workload-permissions.ts",
          sha256:
            "a1d91532c36805a1ea1688424875b4ae1874de30d3a7f9d852569ab64afe2bc3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/application-access.ts",
          sha256:
            "337afe035ac56bc75824c5aea00cb3b37476dd51bf0347aadb1486e3fdbc0420",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/platform-owner-context.ts",
          sha256:
            "b808bce714cb43fde3cec90c4b1e8c5ee502485fe2c1ae66c5f5fc474a25e727",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/project-permissions.generated.ts",
          sha256:
            "becce60ebe4f33a0343f39ba0826dc570daaeee171976b3e05fe02f52a4e6991",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [
        "https://github.com/stackitcloud/terraform-provider-stackit/blob/v0.114.0/stackit/internal/services/iaas/network/resource.go",
        "https://docs.stackit.cloud/platform/access-and-identity/roles-permissions/roles-permissions/",
        "https://docs.stackit.cloud/platform/access-and-identity/roles-permissions/custom-roles/",
        "https://docs.stackit.cloud/platform/access-and-identity/service-accounts/",
      ],
      scenarios: ["A04", "A10", "A14", "A22", "A23", "A24"],
      fieldPaths: [
        "landing_zones",
        "landing_zones[*]",
        "landing_zones[*].automation_role",
        "landing_zones[*].corporate",
        "landing_zones[*].custom_roles",
        "landing_zones[*].custom_roles[*]",
        "landing_zones[*].custom_roles[*].description",
        "landing_zones[*].custom_roles[*].name",
        "landing_zones[*].custom_roles[*].permissions",
        "landing_zones[*].custom_roles[*].permissions[*]",
        "landing_zones[*].env",
        "landing_zones[*].git",
        "landing_zones[*].git.acl",
        "landing_zones[*].git.acl[*]",
        "landing_zones[*].git.enabled",
        "landing_zones[*].git.flavor",
        "landing_zones[*].network_area_key",
        "landing_zones[*].network_enabled",
        "landing_zones[*].network_prefix_length",
        "landing_zones[*].observability",
        "landing_zones[*].observability.acl",
        "landing_zones[*].observability.acl[*]",
        "landing_zones[*].observability.enabled",
        "landing_zones[*].observability.name",
        "landing_zones[*].observability.plan_name",
        "landing_zones[*].owner_email",
        "landing_zones[*].project_code",
        "landing_zones[*].project_name",
        "landing_zones[*].region",
        "landing_zones[*].role_assignments",
        "landing_zones[*].role_assignments[*]",
        "landing_zones[*].role_assignments[*].role",
        "landing_zones[*].role_assignments[*].subject",
        "landing_zones[*].secretsmanager_enabled",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/project-templates.md",
      text: '# Landing-Zone Projects and Application Templates\n\n## Purpose\n\nProjects.\n\n## Accelerator Contract\n\nlanding_zones:corporate/region/area,project_code/env/owner_email,network/roles/services.\nPublic:corporate=false; drafts:projectTemplates/policies.\nAutomatic=null:Corporate resolves regional SNA default_prefix_length before Plan; numeric to Provider0.114; preserve DNS.\nProvider0.114: null prefix+DNS(even []) invalid; native resolves, overrides win; Public provider sizing.\n\n## Dependencies\n\nIdentity/governance; regional SNA; Platform K8s namespaces.\n\n## Dialogue\n\nNew:name/kind/region/settings; reuse keys.\nCentral=Corporate; Internet-only=Public; local network=true. Keep settings. Project count!=examples/quota; reserve Platform space.\n/26:network_prefix_length=26; Automatic=null, never mandatory /24 or disabled DNS.\nNew:granular; Owner optional.\nIDP!=Configurator roles!=project IAM.\nImmutable accessProfile!=order input: schemaVersion=1,mode=granular;\ninitialOwnerEmail=user/SA!=requester; permissions/automationPermissions=official IDs.\nPreset counts/services: runtime facts; VM narrower. Keys: iam.service-account.{get,list},\niam.service-account-key.{create,delete,edit,get,list}. Project-wide keys use ALL SA rights, even elsewhere; privileged Platform SAs outside. No SA create/delete/role/member admin.\nADD keys=seven incl.account lookup(get/list), requester default; preserve owner/SKE/automation. Exact permission IDs override bundles.\nDefaults: server-backup/server-update/run-command (schedules/restore/OS updates/commands), IaaS backups/snapshots writes. Install agent separately; old profiles unchanged; new version+upgrade.\nSKE/Git/databases/IAM-admin: optional, NOT preset defaults.\nADD services: requested actors only; ordering human=requester, never implicit automation. SKE=ske union; preserve others. Public+Corporate=both; clarify duplicates.\nSKE IAM!=K8s RBAC; no default IAM role/member admin.\nOwner={schemaVersion:1,mode:owner}: all project rights for both, incl.IAM/project; no immutable audit/routing claim.\nAtomic; no legacy roles.\nPublic+Corporate: ONE common missing owner; preserve explicit owners.\n"Platform service account"=prepared config/org email; ambiguity asks.\nWorkload+services recommended. Legacy: confirm removed roles/context/native Owner defaults.\nPublish needs owner; grants add; no execution.\n\n\nProject Git: settings.git={enabled,flavor,acl}; off; one/project.\nPolicy: fixed/bounded git.enabled/flavor/acl; explicit nonempty public source CIDRs.\nPublic endpoint, not SNA/firewall-private. Git-capable Runner; old orders unchanged.\ngit-10<=10, git-100<=100 users/instance; >100: split by team/project, no larger flavor/federation. Provider0.114 flavor/ACL changes replace.\n\n## Examples\n\n/28:null.\n\n## Limits\n\nVersion/State bound; review migrations; never delete State. Match region/area/DNS. Empty roles/ACLs!=security; live acceptance.\n\n## Credentials\n\nSeparate grants; no secrets/profile IDs.\n\n## Sources\n\nIaC.\n',
      sha256:
        "ce5475d400772c837ec2285cfd4e5abda1f7eb3d56e7fc340f82dd30e6b79723",
    },
    {
      id: "sandbox-projects",
      file: "sandbox-projects.md",
      version: 1,
      checkedOn: "2026-10-10",
      qualification: "local-draft-not-reviewed-release",
      groups: ["projects"],
      mandatory: false,
      inputs: ["sandboxes"],
      dependencies: ["governance-folders"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/modules/sandboxes/variables.tf",
          sha256:
            "62e3b42155ee5357e87acaebea2ae08702f1faa4804dbce6d3700b1ed8915cf3",
        },
        {
          path: "src/main.tf",
          sha256:
            "8b2c5774221dd8328fc3f13b6e9ad7cfd526840a38d1d11562eff995357cf0dc",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/common-document.ts",
          sha256:
            "6a327a57e71406cfbedd04812c3dca0e198db712df8bfddd0e61a8a4a47997a7",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A11", "A14", "A23"],
      fieldPaths: [
        "sandboxes",
        "sandboxes[*]",
        "sandboxes[*].owner_emails",
        "sandboxes[*].owner_emails[*]",
        "sandboxes[*].project_name",
        "sandboxes[*].project_owner_email",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/sandbox-projects.md",
      text: "# Sandbox Projects\n\n## Purpose\n\nCreate explicitly requested experimental projects with clear ownership under\nthe sandbox hierarchy, without pretending they are corporate spokes or clusters.\n\n## Accelerator Contract\n\nNative sandboxes is a list of project_name, project_owner_email and optional\nowner_emails. The root creates the sandbox module only for a nonempty list and\nuses governance's sandbox folder and a derived naming prefix. Sandbox creation\ndoes not enable the landing-zone project's network/DNS/Secrets Manager options.\nThe common document maintains stable sandbox identities during editing/import.\n\n## Dependencies\n\nGovernance/identity foundations and provider authorization. An optional external\napplication workflow is separate from this native list; a knowledge dependency\nis not a request to create an SNA or firewall for sandbox entries.\n\n## Dialogue\n\nAsk who owns each sandbox, purpose and required isolation. Treat lifecycle,\nbudget controls and expiry as separate explicit requirements, not features\nautomatically implemented by a sandbox label. Do not invent 100 sandboxes from\nan organization's eventual project-count estimate.\n\n## Examples\n\nSynthetic opt-out: sandboxes = []. A new sandbox needs confirmed project_name\nand project_owner_email; optional additional owners require explicit choice.\nThis list fragment is not permission to remove existing deployed projects.\n\n## Limits\n\nNative Editor proposals support reviewed sandbox configuration; platform\ntemplates are not deployed instances. No automatic expiry,\ncost cap, corporate routing or application publication is promised by this\nnative module. Deleting configuration entries needs a separate reviewed plan\nand authorization; it is not conversational cleanup.\n\n## Credentials\n\nProvider/Resource Manager permissions stay external; owner email is not a\ncredential or a grant receipt. Never request passwords, role secrets or tokens.\n\n## Sources\n\nRoot sandbox wiring, module variables and common document identities are\nmanifest authorities. Re-review list/identity/native export changes before\nregeneration; provider quota and lifecycle behavior need separate qualification.",
      sha256:
        "afa529e5c7874f74c1eaf12a643294b738831041e3a3a1509f534030460a054f",
    },
    {
      id: "namespace-services",
      file: "namespace-services.md",
      version: 2,
      checkedOn: "2026-12-14",
      qualification: "local-draft-not-reviewed-release",
      groups: ["projects"],
      mandatory: false,
      inputs: ["landing_zone_namespace_services"],
      dependencies: ["platform-kubernetes", "project-templates"],
      sources: [
        {
          path: "src/variables.tf",
          sha256:
            "89ed86db43991befb57cdc8e04081e4f24d5e03856e7e1a6fe0405fbc8bcfc00",
        },
        {
          path: "src/_landing-zone-kubernetes.tf",
          sha256:
            "879bf26da73251894bf66dff63591248335fd104769b9e4c7cdfb3943577bee0",
        },
        {
          path: "src/modules/namespace-service-demo/variables.tf",
          sha256:
            "d8ae0192fcb0e10064a564d3e68d7aa61a960274777cc97894987c76d5316e30",
        },
        {
          path: "src/providers.tf",
          sha256:
            "14edbcc911095468aaa5ee05448246bfce68952f0ddb03c8084c07f38b6ab6d0",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/common-validation.ts",
          sha256:
            "3e7b78a6eccf4590b74c18663bdd57539df8c2db4d979f40c6227d0e003d806d",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: ["A12", "A14", "A16", "A23", "A24"],
      fieldPaths: [
        "landing_zone_namespace_services",
        "landing_zone_namespace_services[*]",
        "landing_zone_namespace_services[*].annotations",
        "landing_zone_namespace_services[*].annotations[*]",
        "landing_zone_namespace_services[*].demo_enabled",
        "landing_zone_namespace_services[*].demo_metrics_ingestion",
        "landing_zone_namespace_services[*].demo_metrics_ingestion.enabled",
        "landing_zone_namespace_services[*].demo_metrics_ingestion.metrics_path",
        "landing_zone_namespace_services[*].demo_metrics_ingestion.scheme",
        "landing_zone_namespace_services[*].demo_metrics_ingestion.scrape_interval",
        "landing_zone_namespace_services[*].demo_metrics_ingestion.scrape_timeout",
        "landing_zone_namespace_services[*].demo_metrics_ingestion.target_urls",
        "landing_zone_namespace_services[*].demo_metrics_ingestion.target_urls[*]",
        "landing_zone_namespace_services[*].dns_subdomain",
        "landing_zone_namespace_services[*].kubernetes_access",
        "landing_zone_namespace_services[*].kubernetes_access.enabled",
        "landing_zone_namespace_services[*].kubernetes_access.service_account_name",
        "landing_zone_namespace_services[*].labels",
        "landing_zone_namespace_services[*].labels[*]",
        "landing_zone_namespace_services[*].namespace",
        "landing_zone_namespace_services[*].sample_load",
        "landing_zone_namespace_services[*].sample_load.enabled",
        "landing_zone_namespace_services[*].sample_load.image",
        "landing_zone_namespace_services[*].secrets_enforcement",
        "landing_zone_namespace_services[*].secrets_enforcement.allow_opaque_secret_types",
        "landing_zone_namespace_services[*].secrets_enforcement.allow_opaque_secret_types[*]",
        "landing_zone_namespace_services[*].secrets_enforcement.break_glass",
        "landing_zone_namespace_services[*].secrets_enforcement.break_glass.enabled",
        "landing_zone_namespace_services[*].secrets_enforcement.break_glass.principals",
        "landing_zone_namespace_services[*].secrets_enforcement.break_glass.principals[*]",
        "landing_zone_namespace_services[*].secrets_enforcement.break_glass.ttl_hours",
        "landing_zone_namespace_services[*].secrets_enforcement.enabled",
        "landing_zone_namespace_services[*].secrets_enforcement.mode",
        "landing_zone_namespace_services[*].secretsmanager",
      ],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/namespace-services.md",
      text: "# Kubernetes Namespace Services and Secret Enforcement\n\n## Purpose\n\nProvide supported per-landing-zone namespace slices, scoped Kubernetes access,\noptional Secrets Manager integration and explicitly chosen policy/demo services.\n\n## Accelerator Contract\n\nNative landing_zone_namespace_services is keyed by existing landing-zone keys.\nFields cover namespace/dns_subdomain, kubernetes_access, secretsmanager,\nsecrets_enforcement (mode and break_glass), labels/annotations, sample_load,\ndemo_enabled and demo_metrics_ingestion. Root derives names and references and\ncreates supported Kubernetes/Helm objects. Kyverno policy modes and exemptions\nfollow actual source behavior, not invented universal isolation guarantees.\nCurrent namespace root code references single-region platform/project module\npaths; do not infer multi-region namespace parity from regional SKE support.\n\n## Dependencies\n\nUse one reachable platform cluster. Private API access requires a runner\nin its region and SNA. A planned pool or ConfigMap check cannot enable\nnamespace orders. Check DNS, monitoring, secrets and demos separately.\n\n## Dialogue\n\nAsk about namespace tenancy, service-account access, external secret flow,\naudit versus enforcement needs and narrowly scoped break-glass operations.\nDo not turn on sample workloads, public demo routes, ingestion or monitoring\njust to demonstrate a production feature. Confirm labels/policies separately.\n\n## Examples\n\nDisable with landing_zone_namespace_services = {}. Enable demos separately.\n\n## Limits\n\nNative Editor proposals support reviewed public namespace settings, not\nkubeconfig values or secret material. Acceptance is a local draft change.\nPolicy audit is not enforcement; supported strict/other modes must be checked\nagainst their actual match/exemption rules. Break-glass TTL settings are not\nproof of operational revocation. Kubernetes/Helm reachability, RBAC, secret flow\nand demo behavior need separate integration and runtime tests.\n\n## Credentials\n\nKubernetes provider access and secret-service bindings remain externally\nsupplyable and protected. Never expose kubeconfigs, service-account tokens,\nsecret values or dashboard passwords to the model or example fragments.\n\n## Sources\n\nNamespace root code, demo variables, providers and shared reference validation\nare manifest sources. Re-review policy modes, provider selection and regional\nconstraints before generation; demos do not qualify production tenant isolation.",
      sha256:
        "cfa805f6a7cc00fb65451b1a0156295f3295bbf5c96f7afd7023c82b19df9189",
    },
    {
      id: "configuration-lifecycle",
      file: "configuration-lifecycle.md",
      version: 15,
      checkedOn: "2026-11-20",
      qualification: "local-draft-not-reviewed-release",
      groups: [],
      mandatory: true,
      inputs: [],
      dependencies: ["credential-foundations"],
      sources: [
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge.ts",
          sha256:
            "544826e378a86b0f5408f16dd7cb784318c2961cdfaf61958127210980c1187a",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service.ts",
          sha256:
            "e6258bb5f41ae96a73ca6fe8be4cd3981e43ed8c51def548bf177f09b7502063",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/dialogue.ts",
          sha256:
            "cd1c5d72edd2c41c25dc840e8bda22d1654f26c3a811e3e4514af06ef83ec9f2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/model-serving.ts",
          sha256:
            "b34501be05eadbbf3d1109450518d36edcd2e03d29dde18e42a4fb484b8dd2e3",
        },
        {
          path: "landing-zone-configurator/docs/application-execution-lifecycle.md",
          sha256:
            "d1aa2a745d4e0ba11117e794effa3ee0f38cfb8324318266236e0be0e1cdf3fb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/applications/execution-lifecycle.ts",
          sha256:
            "a6defed96d8d56262d3591c9f8288107195596295f8291ba680e5737e77ad94c",
        },
        {
          path: "landing-zone-configurator/docs/application-upgrades.md",
          sha256:
            "84500d34d9c29514d0b6aebe57de02ba32cd5cc6394e4d04a8e924c8d9a97ddb",
        },
        {
          path: "landing-zone-configurator/app/packages/domain/src/application-upgrades.ts",
          sha256:
            "9ac6c7ab17c469c71765848c386f8cf30f5e656cd8b0af30fa3a48a56c2bba83",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/applications/upgrades.ts",
          sha256:
            "11fbb0271a164ffc0dc8626f21b909f5e59dc4f42041b35b074fffa6f5b72877",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/application-upgrades.ts",
          sha256:
            "e45b65577480f8dc4a4d4f31220a5259819702fcb604d13d5be473a37f633c76",
        },
        {
          path: "landing-zone-configurator/app/apps/api/db/093_platform_destructive_impact_review.sql",
          sha256:
            "64bc29316d0e28c021ad412ce1ef48cd771a6b9774b549482275f5a5dbdcb53b",
        },
        {
          path: "landing-zone-configurator/app/apps/api/db/102_shared_configuration_chat.sql",
          sha256:
            "be39ebc8c1ee809aa092c764f04f84984d7e20c0e05a89a9f810acb09e22de9f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation.ts",
          sha256:
            "fef465456ae43b243431bab6f036e8d2cbac5a28748c79d6a057d2eacab0da8c",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-default-proposals.ts",
          sha256:
            "4e35a52858c27105ea1593ca76d184ad8f7c5c1c79167bada636b2825ddd0acc",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/knowledge-search.ts",
          sha256:
            "f1a0f6df5de9ac7b649eef14c578e1fedbf9845545db59db3c34abc79bb488c2",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/template-paths.ts",
          sha256:
            "4f6abfc653c3b3d2ef0abbe2ec88525145ecfbaf1de49c70d4723eb7480a761f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/consultation-memory.ts",
          sha256:
            "95aabc1f622826be269e4aac82585534e11f2079d3282f34106c054c03f8feb4",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/native-consultation.ts",
          sha256:
            "82859c55003751f2973cd52540f0aa0ca2cb23bf53b1a29226cce54dd4ee56a1",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/answer-review.ts",
          sha256:
            "1a4e7fb98d31071cfdbade92b09886c7c08976d809378e2b3369984eac2f4104",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-diff.ts",
          sha256:
            "04f2875d36ca2fc283d87d225889c2242d6f7c91ab1a2b90c96933838b8d36a5",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/decision-support.ts",
          sha256:
            "6101717a114ec3484e6032c904bc2c3ea46341720fc48a8a773f467a137d1ccf",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/proposal-operations.ts",
          sha256:
            "d59fc7349d157d33f4245584265b6d492877226604d7047488d0cbfbf5276878",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/architecture-advice.ts",
          sha256:
            "f36592dd17219bda680038d4e49107415818c4e852e33c717d9652b0cc3c7ae3",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/lifecycle-advice.ts",
          sha256:
            "151ea86a683cfdc18bbb519786b292e02e31a7bbbe7c4a1e423b5b143e41d525",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/assistant.ts",
          sha256:
            "813dfc3b6019121b59dcf7f44def0c96fc86cdfa0f3327e0e9556934f21f9fdb",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/editor.ts",
          sha256:
            "4e123d0911f65ba8d138cad3f74f7fbd6957ad0964aedcbbfa55b2392fc94e7f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/serving-schema.ts",
          sha256:
            "a104c2ffb6cf3cb16c62dfe1cf8dda491948ddd4dc0d18c3068fdf67f16a3375",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-guidance.ts",
          sha256:
            "a8550494ccf2d3c0cdb80af56839df5ef6d9b525016c818f2b39736c04721c8f",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/catalogue-continuation.ts",
          sha256:
            "32ecba1f6e48384c04fb677f080b82b6c7b2ea53fda99825346d6fa86ba19d2e",
        },
        {
          path: "landing-zone-configurator/app/apps/api/src/assistant/service-requirements.ts",
          sha256:
            "79c6851f5e52b0714c3c75eb1f3fe77b804a07fd69afdf4d378925237e33ff5d",
        },
        {
          path: "landing-zone-configurator/app/packages/contracts/src/cloud-catalogue-fields.ts",
          sha256:
            "af48907cda17f2fb0ea6a7d659ed070c1fd54dae20ed60a42ee4abe72b123ca1",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantQuestions.tsx",
          sha256:
            "d58547018769f2b3ca3ede1918971f6e1fa06c39dc92443445a7d7f15613f27a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantRecommendations.tsx",
          sha256:
            "c7bdd0ac068edf3e41e18c41b808e7b1e550d8e72d6fc9be86a3cd7fe18ac30a",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantDefaults.tsx",
          sha256:
            "a81045bcd4b2ec7ad2345b22fd0499afc04ada4ad1e7f1bee667245f21f83997",
        },
        {
          path: "landing-zone-configurator/app/apps/web/src/components/AssistantChat.tsx",
          sha256:
            "52dae87e2e3d58cb53b5a7c9b37b0d4e746391b99b3f3f95a87b8e0de7a09bf5",
        },
      ],
      externalSources: [],
      scenarios: [
        "A15",
        "A16",
        "A17",
        "A18",
        "A19",
        "A20",
        "A21",
        "A22",
        "A23",
        "A24",
      ],
      fieldPaths: [],
      source:
        "landing-zone-configurator/docs/assistant-knowledge/configuration-lifecycle.md",
      text: '# Configuration, Conversation and Execution Lifecycle\n\n## Purpose\n\nAuth; accept≠execute.\n\n## Accelerator Contract\n\nNative tfvars; defaults/catalogues enable nothing. Patches: company\nname/code/region, existing folders, native SNA. Naming consent is NAMES ONLY;\npreserve keys/metadata, never IDs/region/access/owners/roles. Save/publish/order/Plan/Apply/Destroy/Recovery separate. Apply=foundations+enabled inputs.\nPinned IaC/lock/tools+patched Worker.\n\nOrigin=template Git; desired=Accelerator; lastApplied=successful Apply source, not State/Recovery or draft.\nSource upgrade preserves order/project/State/backend/policy; then fresh\nPlan review (changes/replacements/deletions), explicit separate Apply approval.\nFailure preserves desired, may change State/resources. Never promise lossless failure or reorder. Recovery=interrupted snapshot/source;\nPlan=actual State, not lastApplied. Withdrawn sources/unresolved Recovery block\nupgrades. Operator: reviewed recovery package; no bypass/fake hashes/arbitrary Git.\n\nTemplate: Platform Owner publishes same-family forward path. Keep order/project/\nState/backend/answers; ask new required answers. Confirm desired snapshot; fresh\nPlan/separate Apply. Block disallowed infrastructure/service/account/credential\nremoval/replacement and unknown evidence; no checkbox override. Exact Plan may\npermit project custom-role/role-assignment removal/replacement as sensitive IAM.\nIAM/keys/network/services/availability follow PATH policy, not NEW-ORDER.\nSelf-service: Application Owner reviews fresh Plan, confirms Apply; no Platform Owner approval. Separate approval always binds Plan/artifact/candidate. Policy edit appends immutable publication; old targets/Plans\nretain policy. Reselect latest path+fresh Plan; no retroactive unlock.\nShared firewall/routes affect ALL Applications; no private copy. Platform\nOwner decides known complete shared deletes/replacements from Plan changes,\ncounts, data-loss warning and affected Applications. Explicit impact ack\nbinds Plan/artifact/State/dependencies; separate normal/destructive Apply approval.\nBlock unknown/incomplete evidence, active execution/Recovery, changed State.\nAudit→Observability: same review. Fresh Plan; never relabel old Plans.\nPublish successful contract path; requester adopts; same template allowed.\nOrg/placement/SNA/backend migration separate. Chat cannot Git/publish/order/upgrade/unlock/execute or expose raw State/Plan.\n\n## Dependencies\n\nReady≠executed.\n\n## Dialogue\n\nReuse history; topic switches win.\nConfig chat shared by authorized platform members. Retain authors; author shares legacy private logs, never merge. Actor switch rebuilds brief with current identity/rights. Drafts local; chat CAS; switch abort/reset.\nState assumptions; later enables nothing. Split business/operator choices;\nOne missing firewall question. Options ≠ consent. multiple=true: compatible answers/free text. Revalidate subsets; whole-proposal acceptance only. New configs inherit revision-bound context; no retrofit. Groups/parameters constrain versions.\n\n## Examples\n\n"SNA first": SNA only; disclose inherited firewall. No selective Apply; tfvars need external credentials/backend.\n\n## Limits\n\nRecheck auth/base/candidate on acceptance/inference/reauth.\nChat expiry=3 calendar months from creation; no activity/late-inference extension or automatic context resurrection. Refresh knowledge; keep drafts on errors. 5 sessions=load target, not quota.\n\n## Credentials\n\nSession ≠ rights; no tokens/keys/raw errors/protected model data.\n\n## Sources\n\nManifest.\n',
      sha256:
        "8c8c15401188db6596d305ed6ca2cd38a08eb28f1fa9e1878ca38b610b826241",
    },
  ],
} as const;
