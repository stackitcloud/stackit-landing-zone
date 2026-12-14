import { z } from "zod";
import type { DraftIssue, JsonValue } from "./configuration.js";
import { objectValue } from "./configuration.js";
import {
  type ConfigurationRecord,
  editorIssues,
  recordValues,
} from "./editor-document.js";

// This is an execution allowlist, independent of the editable/importable feature set.
// Keep it bound to the reviewed Accelerator revision and expand only with runner tests.
export function initialPlanRequiresFirewallImage(
  record: ConfigurationRecord,
): boolean {
  const connectivity = objectValue(recordValues(record).connectivity);
  return (
    connectivity.firewall != null ||
    Object.keys(objectValue(connectivity.firewalls)).length > 0
  );
}

export function initialPlanIssues(
  record: ConfigurationRecord,
  _operation: "plan" | "apply" = "plan",
  interactiveFirewallPolicy = false,
): DraftIssue[] {
  const connectivity = objectValue(recordValues(record).connectivity);
  if (record.schemaVersion !== 3) return [];
  const issues = [...editorIssues(record)];
  const values = recordValues(record);
  const blocked = (field: string, message: string) =>
    issues.push({ field, message });
  const roots = new Set([
    "owner_email",
    "company_name",
    "company_code",
    "organization_id",
    "region",
    "labels",
    "rm_folders",
    "organization_owners",
    "organization_auditors",
    "rm_folder_parent_id",
    "landing_zones",
    "sandboxes",
    "devops",
    "private_runner_pools",
    "platform_kubernetes",
    "observability",
    "bucket_naming",
    "audit_logs",
    "connectivity",
  ]);
  for (const key of ["platform_kubernetes", "private_runner_pools"]) {
    if (
      Object.values(objectValue(values[key])).some((v) => {
        const item = objectValue(v);
        return (
          (item.region ?? "eu01") !== "eu01" ||
          objectValue(item.debug_bastion).enabled === true ||
          objectValue(item.encrypted_volumes).enabled === true
        );
      })
    )
      roots.delete(key);
  }
  if (interactiveFirewallPolicy) {
    roots.add("firewall_config");
    if (
      values.firewall_bootstrap === false ||
      values.firewall_bootstrap == null
    )
      roots.add("firewall_bootstrap");
    if (
      values.firewall_config != null &&
      (connectivity.firewall == null ||
        Object.keys(objectValue(connectivity.firewalls)).length > 0)
    )
      blocked(
        "firewall_config",
        "Policy-Änderungen benötigen eine eindeutige bestehende zentrale Firewall. Lege zuerst die Firewall-Infrastruktur an.",
      );
  }
  const disabledNull = new Set([
    "connectivity_regions",
    "firewall_config",
    "firewall_api_credentials",
    "platform_kubernetes_kube_config_override",
  ]);
  const disabledMaps = new Set(["landing_zone_namespace_services"]);
  const disabledLists = new Set(["federated_identity_providers"]);
  for (const [key, value] of Object.entries(values)) {
    if (roots.has(key)) continue;
    if (
      key === "landing_zone_namespace_services" &&
      Object.keys(objectValue(value)).length
    ) {
      blocked(
        key,
        "Der Namespace benötigt eine separate Kubernetes-Ausführung. Der Plattformlauf darf diese Änderung nicht überspringen.",
      );
      continue;
    }
    if (disabledNull.has(key) && value === null) continue;
    if (
      disabledMaps.has(key) &&
      value !== null &&
      !Array.isArray(value) &&
      typeof value === "object" &&
      Object.keys(value).length === 0
    )
      continue;
    if (disabledLists.has(key) && Array.isArray(value) && value.length === 0)
      continue;
    blocked(
      key,
      [
        "firewall_config",
        "firewall_bootstrap",
        "firewall_bootstrap_firewall_key",
        "firewall_api_credentials",
      ].includes(key)
        ? `„${key}“ benötigt einen gesondert freigegebenen mehrstufigen Policy-/Bootstrap- und Credential-Vertrag. Firewall-/HA-Infrastruktur kann bereits ohne diese Einstellung geplant werden; Policy wird nicht stillschweigend ausgelassen. Die Konfiguration kann unverändert gespeichert bleiben.`
        : `„${key}“ ist noch nicht für Erstbereitstellungspläne freigegeben. Deaktiviere diese Komponente für einen reinen Plattform-/Governance-Plan oder warte auf die zugehörige Runner-Unterstützung. Die Konfiguration kann unverändert gespeichert bleiben.`,
    );
  }
  if (
    values.rm_folder_parent_id != null &&
    !z.uuid().safeParse(values.rm_folder_parent_id).success
  )
    blocked(
      "rm_folder_parent_id",
      "Bitte die UUID des übergeordneten STACKIT-Ordners angeben oder Standard verwenden, um unter der Organisation anzulegen.",
    );
  if ((values.region ?? "eu01") !== "eu01")
    blocked(
      "region",
      "Erstbereitstellungspläne sind derzeit nur für eu01 freigegeben.",
    );
  if (
    Object.keys(objectValue(objectValue(connectivity.vpn).connections)).length
  )
    blocked(
      "connectivity.vpn.connections",
      "VPN-Verbindungen benötigen getrennte, auftragsgebundene Pre-Shared Keys für beide Tunnel. Der aktuelle Credential-Vertrag bindet keine VPN-PSKs. Ein Gateway ohne Verbindungen kann bereits geplant werden; PSKs gehören weder in Konfiguration noch Chat.",
    );
  const scopes = objectValue(values.audit_logs).link_scopes;
  if (Array.isArray(scopes))
    scopes.forEach((raw, index) => {
      const scope = objectValue(raw);
      if (
        scope.resource_type !== "organization" ||
        scope.resource_id !== values.organization_id
      )
        blocked(
          `audit_logs.link_scopes.${index}`,
          "Erstbereitstellungspläne unterstützen Audit-Links nur für die nachgewiesene STACKIT-Organisation. Für Ordner-, Projekt- oder fremde Organisationsziele fehlt ein separater Zugehörigkeitsnachweis.",
        );
    });
  const projectFields = new Set([
    "project_name",
    "project_code",
    "owner_email",
    "env",
    "corporate",
    "region",
    "secretsmanager_enabled",
  ]);
  for (const [key, raw] of Object.entries(objectValue(values.landing_zones))) {
    const project = objectValue(raw);
    // Accelerator defaults corporate to true, so absence must never mean Public.
    if (project.corporate !== false)
      blocked(
        `landing_zones.${key}.corporate`,
        "Für diesen Plan müssen Projekte ausdrücklich als Public konfiguriert sein.",
      );
    if ((project.region ?? values.region ?? "eu01") !== "eu01")
      blocked(
        `landing_zones.${key}.region`,
        "Erstbereitstellungspläne sind derzeit nur für eu01 freigegeben.",
      );
    for (const field of Object.keys(project)) {
      if (!projectFields.has(field))
        blocked(
          `landing_zones.${key}.${field}`,
          "Diese zusätzliche Projekteinstellung ist für Erstbereitstellungspläne noch nicht freigegeben.",
        );
    }
  }
  const nestedFields = (
    path: string,
    raw: JsonValue,
    allowed: readonly string[],
  ) => {
    for (const key of Object.keys(objectValue(raw))) {
      if (!allowed.includes(key))
        blocked(
          `${path}.${key}`,
          "Diese zusätzliche Einstellung ist für Erstbereitstellungspläne noch nicht freigegeben.",
        );
    }
  };
  for (const [key, folder] of Object.entries(objectValue(values.rm_folders))) {
    nestedFields(`rm_folders.${key}`, folder, [
      "name",
      "owner_emails",
      "reader_emails",
      "description",
    ]);
    const description = objectValue(folder).description;
    if (description != null && description !== "")
      blocked(
        `rm_folders.${key}.description`,
        `Die Beschreibung für Ordner „${key}“ wird vom aktuellen Accelerator nicht übernommen (Issue #82). Leere die Beschreibung bzw. verwende Standard; Name und Berechtigungen können geplant werden.`,
      );
  }
  if (Array.isArray(values.sandboxes))
    values.sandboxes.forEach((sandbox, index) => {
      nestedFields(`sandboxes.${index}`, sandbox, [
        "project_name",
        "project_owner_email",
        "owner_emails",
      ]);
    });
  return issues;
}

export function initialPlanRequiresFirewallAdministration(
  record: ConfigurationRecord,
): boolean {
  const connectivity = objectValue(recordValues(record).connectivity);
  return [
    connectivity.firewall,
    ...Object.values(objectValue(connectivity.firewalls)),
  ].some((firewall) => objectValue(firewall).ha != null);
}

export function firewallHaAreaKeys(record: ConfigurationRecord): string[] {
  const connectivity = objectValue(recordValues(record).connectivity);
  const firewalls = objectValue(connectivity.firewalls);
  if (Object.keys(firewalls).length)
    return Object.entries(firewalls)
      .filter(([, firewall]) => objectValue(firewall).ha != null)
      .map(([key]) => key)
      .sort();
  if (objectValue(connectivity.firewall).ha == null) return [];
  const areas = Object.keys(objectValue(connectivity.network_areas));
  return areas.length ? areas.sort() : ["default"];
}
