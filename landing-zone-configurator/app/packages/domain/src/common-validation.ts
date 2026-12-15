import {
  type CommonConfiguration,
  commonNetworkAreas,
  commonProjects,
  compileCommonConfiguration,
} from "./common-document.js";
import { objectValue, textValue, type Values } from "./configuration.js";
import { acceleratorInputs, effectiveInput } from "./features.js";
import {
  type ObservabilityPlanCatalogue,
  observabilityRetentionFindings,
} from "./observability-plans.js";

export type ConfigurationFinding = {
  path: string;
  code: string;
  scope: "configuration" | "execution";
  severity: "error" | "warning";
  message: string;
  issue?: number;
};
export type ConfigurationAssessment = {
  namespaceRoutes: {
    path: string;
    cluster: string;
    region: string;
    scope: "SNA" | "PUBLIC";
  }[];
  privateExecution: {
    cluster: string;
    region: string;
    area: string;
    matchingPools: string[];
    consumers: string[];
    status:
      | "cluster-only"
      | "ambiguous-cluster"
      | "missing-pool"
      | "verification-required";
  }[];
  findings: ConfigurationFinding[];
  requiredPhases: (
    | "cloud-infrastructure"
    | "kubernetes-api"
    | "firewall-api"
  )[];
};
// This is shared semantic validation, not an OpenTofu/provider replacement.
// A clean report is not deployment authorization or a reachability proof.
export function assessCommonConfiguration(
  document: CommonConfiguration,
  catalogue?: ObservabilityPlanCatalogue,
): ConfigurationAssessment {
  const values = compileCommonConfiguration(document);
  const areas = commonNetworkAreas(document);
  const findings: ConfigurationFinding[] = [];
  const add = (
    path: string,
    code: string,
    message: string,
    issue?: number,
    scope: ConfigurationFinding["scope"] = "configuration",
    severity: ConfigurationFinding["severity"] = "error",
  ) => {
    findings.push({
      path,
      code,
      message,
      scope,
      severity,
      ...(issue ? { issue } : {}),
    });
  };
  for (const input of acceleratorInputs) {
    if (values[input.name] === null && input.default !== null)
      add(
        input.name,
        "null-not-supported",
        "Diese Einstellung benötigt einen Wert. Verwende die Voreinstellung oder eine leere Sammlung statt null.",
      );
    if (
      input.required &&
      (values[input.name] == null || values[input.name] === "")
    )
      add(input.name, "required", "Diese Angabe ist erforderlich.");
  }
  const bucketNaming = effectiveInput(values, "bucket_naming");
  if (bucketNaming !== "legacy" && bucketNaming !== "project-id")
    add(
      "bucket_naming",
      "invalid-bucket-naming",
      "Das Bucket-Namensschema muss project-id oder legacy sein.",
    );
  const observability = effectiveInput(values, "observability");
  if (observability != null) {
    const current =
      catalogue?.region === (textValue(values.region) || "eu01")
        ? catalogue
        : undefined;
    const report = observabilityRetentionFindings(
      objectValue(observability),
      current,
    );
    for (const finding of report.findings)
      add(
        `observability.${finding.field}`,
        finding.code,
        finding.message,
        undefined,
        finding.code === "unverified-observability-retention"
          ? "execution"
          : "configuration",
        finding.code === "unverified-observability-retention"
          ? "warning"
          : "error",
      );
    if (report.capabilities.source !== "live")
      add(
        "observability.plan_name",
        "observability-static-capabilities",
        "Tariffähigkeiten werden ganz oder teilweise anhand dokumentierter statischer Regeln geprüft; dies bestätigt keine aktuelle Verfügbarkeit im Zielprojekt.",
        undefined,
        "execution",
        "warning",
      );
  }
  const region = textValue(values.region) || "eu01";
  if (!["eu01", "eu02"].includes(region))
    add(
      "region",
      "unsupported-region",
      "Unterstützte Regionen sind eu01 und eu02.",
    );
  const regional = values.connectivity_regions != null;
  if (regional && values.connectivity != null)
    add(
      "connectivity",
      "ambiguous-connectivity",
      "Entweder ein gemeinsames oder ein regionales Netzwerkmodell verwenden.",
    );
  for (const key of Object.keys(objectValue(values.connectivity_regions)))
    if (!["eu01", "eu02"].includes(key))
      add(
        `connectivity_regions.${key}`,
        "unsupported-region",
        "Für diese Region gibt es keine Accelerator-Instanz.",
      );
  const configurations: [string, Values][] = regional
    ? Object.entries(objectValue(values.connectivity_regions)).map(
        ([key, raw]) => [`connectivity_regions.${key}`, objectValue(raw)],
      )
    : [["connectivity", objectValue(values.connectivity)]];
  for (const [path, network] of configurations) {
    if (network.network_area != null && network.network_areas != null)
      add(
        path,
        "ambiguous-areas",
        "Einzelbereich und Bereichsliste dürfen nicht gleichzeitig aktiv sein.",
      );
    if (network.firewall != null && network.firewalls != null)
      add(
        path,
        "ambiguous-firewalls",
        "Einzelne Firewall und Appliance-Liste dürfen nicht gleichzeitig aktiv sein.",
      );
    const keys =
      network.network_areas != null
        ? Object.keys(objectValue(network.network_areas))
        : network.network_area != null
          ? ["default"]
          : [];
    if (network.firewalls != null) {
      const firewallKeys = Object.keys(objectValue(network.firewalls));
      if (
        keys.length !== firewallKeys.length ||
        keys.some((key) => !firewallKeys.includes(key))
      )
        add(
          `${path}.firewalls`,
          "firewall-area-keys",
          "Appliances und Netzwerkbereiche müssen dieselben Kennungen verwenden.",
        );
    }
    if (network.vpn != null) {
      const vpn = objectValue(network.vpn);
      const routing = textValue(vpn.routing_type) || "ROUTE_BASED";
      if (!keys.length)
        add(
          `${path}.vpn`,
          "vpn-needs-sna",
          "STACKIT VPN benötigt mindestens eine SNA in dieser Connectivity-Konfiguration.",
        );
      if (!["ROUTE_BASED", "POLICY_BASED"].includes(routing))
        add(
          `${path}.vpn.routing_type`,
          "vpn-routing",
          "Der Accelerator unterstützt nur Route-based oder Policy-based VPN.",
        );
      for (const tunnel of ["tunnel1", "tunnel2"])
        if (!textValue(objectValue(vpn.availability_zones)[tunnel]).trim())
          add(
            `${path}.vpn.availability_zones.${tunnel}`,
            "vpn-availability-zone",
            "Für beide VPN-Tunnel muss eine Verfügbarkeitszone angegeben werden.",
          );
      for (const [connectionKey, raw] of Object.entries(
        objectValue(vpn.connections),
      )) {
        const connection = objectValue(raw);
        for (const tunnel of ["tunnel1", "tunnel2"])
          if (!textValue(objectValue(connection[tunnel]).remote_address).trim())
            add(
              `${path}.vpn.connections.${connectionKey}.${tunnel}.remote_address`,
              "vpn-peer-address",
              "Für beide VPN-Tunnel muss die Gegenstellenadresse angegeben werden.",
            );
        for (const field of routing === "POLICY_BASED"
          ? ["local_subnets", "remote_subnets"]
          : ["static_routes"]) {
          const entries = connection[field];
          if (
            !Array.isArray(entries) ||
            !entries.length ||
            entries.some((entry) => !textValue(entry).trim())
          )
            add(
              `${path}.vpn.connections.${connectionKey}.${field}`,
              "vpn-routing-input",
              "Die VPN-Verbindung benötigt die zum Routingverfahren passenden Netze bzw. statischen Routen.",
            );
        }
      }
    }
    for (const [key, raw] of Object.entries(objectValue(network.dns_zones))) {
      const zone = objectValue(raw);
      const type = zone.type ?? "primary";
      if (type !== "primary" && type !== "secondary")
        add(
          `${path}.dns_zones.${key}.type`,
          "dns-zone-type",
          "Der DNS-Zonentyp muss „primary“ oder „secondary“ sein. „public“ und „private“ sind hier keine gültigen Werte.",
        );
      if (!keys.includes(textValue(zone.network_area_key) || "default"))
        add(
          `${path}.dns_zones.${key}`,
          "dns-area-reference",
          "Die DNS-Zone benötigt einen vorhandenen Netzwerkbereich.",
        );
    }
  }
  for (const area of areas) {
    const min = Number(area.settings.min_prefix_length ?? 24);
    const max = Number(area.settings.max_prefix_length ?? 28);
    const selected = Number(area.settings.default_prefix_length ?? 28);
    if (
      ![min, max, selected].every(
        (value) => Number.isInteger(value) && value >= 0 && value <= 32,
      ) ||
      min > max ||
      selected < min ||
      selected > max
    )
      add(
        area.path,
        "network-prefix-order",
        "Die Standard-Präfixlänge muss innerhalb der zulässigen IPv4-Präfixlängen liegen.",
      );
  }
  for (const project of commonProjects(document)) {
    if (project.kind === "sandbox") continue;
    const path = `landing_zones.${project.key}`;
    if (
      regional &&
      (project.settings.region == null ||
        objectValue(values.connectivity_regions)[project.region] == null)
    )
      add(
        `${path}.region`,
        "project-region-reference",
        "Im regionalen Modell benötigt jedes Projekt eine konfigurierte Region.",
      );
    if (project.kind === "corporate" && project.areaId === null)
      add(
        `${path}.network_area_key`,
        "project-area-reference",
        "Corporate-Projekte benötigen einen vorhandenen Netzwerkbereich in ihrer Region.",
      );
  }
  const folders = objectValue(effectiveInput(values, "rm_folders"));
  const requiredFolders = new Set<string>([
    "platform",
    ...commonProjects(document).map((project) => project.folder),
  ]);
  for (const role of requiredFolders)
    if (!Object.hasOwn(folders, role))
      add(
        `rm_folders.${role}`,
        "missing-folder-role",
        "Der Zielordner für diese Projekte fehlt.",
      );
  for (const [key, raw] of Object.entries(folders)) {
    const folder = objectValue(raw);
    const name = textValue(folder.name);
    if (Array.from(name).length < 1 || Array.from(name).length > 40)
      add(
        `rm_folders.${key}.name`,
        "folder-name-length",
        "Ordnernamen müssen 1–40 Zeichen lang sein.",
      );
    if (folder.description != null && folder.description !== "")
      add(
        `rm_folders.${key}.description`,
        "ignored-folder-description",
        "Der Accelerator reicht Ordnerbeschreibungen derzeit nicht zur Ressource durch.",
        82,
        "configuration",
        "warning",
      );
  }
  if (
    values.audit_logs != null &&
    objectValue(values.audit_logs).s3_object_lock == null
  )
    add(
      "audit_logs.s3_object_lock",
      "object-lock-default",
      "Object Lock ist durch den wirksamen Accelerator-Default eingeschaltet. Bitte die gewünschte Einstellung ausdrücklich prüfen.",
      81,
      "configuration",
      "warning",
    );
  const audit = objectValue(values.audit_logs);
  if (
    audit.router_egress_cidrs != null &&
    (!Array.isArray(audit.router_egress_cidrs) ||
      audit.router_egress_cidrs.length === 0 ||
      audit.router_egress_cidrs.some((cidr) => {
        if (typeof cidr !== "string") return true;
        const [address, prefix, extra] = cidr.split("/");
        const octets = address?.split(".") ?? [];
        return (
          extra !== undefined ||
          !/^(?:[0-9]|[12][0-9]|3[0-2])$/.test(prefix ?? "") ||
          octets.length !== 4 ||
          octets.some(
            (part) =>
              !/^(?:0|[1-9][0-9]{0,2})$/.test(part) || Number(part) > 255,
          )
        );
      }))
  )
    add(
      "audit_logs.router_egress_cidrs",
      "invalid-router-egress-cidrs",
      "Router-Quellnetze müssen eine nicht leere Liste gültiger IPv4-CIDRs sein. Verwende Automatisch für die aktuellen öffentlichen STACKIT-Netze.",
    );
  if (
    values.audit_logs != null &&
    observability != null &&
    /^Observability-(Monitoring-|Frontend|Metrics-?Endpoint)/.test(
      textValue(objectValue(observability).plan_name),
    )
  )
    add(
      "observability.plan_name",
      "audit-observability-requires-logs",
      "Das zentrale Audit-Dashboard benötigt einen Observability-Tarif mit Logs, zum Beispiel Observability-Starter-EU01. Monitoring, Frontend und MetricsEndpoint können keine Audit-Logs empfangen. Wähle einen Tarif mit Logs oder deaktiviere die zentrale Observability für eine reine Logs/S3-Ablage.",
    );
  if (audit.managed_resources === true) {
    if (audit.link_scopes != null)
      add(
        "audit_logs.link_scopes",
        "managed-audit-explicit-scopes",
        "Automatische Audit-Abdeckung kann nicht mit manuellen Link-Zielen kombiniert werden.",
        99,
        "configuration",
        "error",
      );
    const region = values.region ?? "eu01";
    const regions = [
      ...Object.keys(objectValue(values.connectivity_regions)),
      ...Object.values(objectValue(values.platform_kubernetes)).map(
        (v) => objectValue(v).region ?? region,
      ),
      ...Object.values(objectValue(values.landing_zones)).map(
        (v) => objectValue(v).region ?? region,
      ),
    ];
    if (regions.some((r) => r !== region))
      add(
        "audit_logs.managed_resources",
        "managed-audit-region",
        "Automatische Audit-Abdeckung benötigt derzeit eine gemeinsame Plattformregion. Weitere Regionen erfordern eigene Router und eine geprüfte Anbindung.",
        99,
        "configuration",
        "error",
      );
  }
  const clusters = objectValue(effectiveInput(values, "platform_kubernetes"));
  const phases: ConfigurationAssessment["requiredPhases"] = [
    "cloud-infrastructure",
  ];
  for (const [key, raw] of Object.entries(clusters)) {
    const cluster = objectValue(raw);
    const network = objectValue(cluster.network);
    if (!["eu01", "eu02"].includes(textValue(cluster.region)))
      add(
        `platform_kubernetes.${key}.region`,
        "unsupported-region",
        "Der Cluster benötigt eine unterstützte Region.",
      );
    if (network.sna_enabled === true) {
      if (
        network.sna_network_area_id == null &&
        !areas.some(
          (area) =>
            area.region === cluster.region &&
            area.key === (textValue(network.network_area_key) || "default"),
        )
      )
        add(
          `platform_kubernetes.${key}.network`,
          "cluster-area-reference",
          "Der private Cluster benötigt einen passenden Bereich oder eine vorhandene Bereichs-ID.",
        );
    }
  }
  const namespaces = objectValue(
    effectiveInput(values, "landing_zone_namespace_services"),
  );
  const pools = objectValue(values.private_runner_pools);
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
  const validPools: [string, Values][] = [];
  for (const [key, raw] of Object.entries(pools)) {
    const p = objectValue(raw);
    const path = `private_runner_pools.${key}`;
    const region = textValue(p.region) || "eu01";
    const count = Number(p.pool_size ?? 1),
      prefix = Number(p.network_prefix_length ?? 25);
    if (
      !/^[a-z][a-z0-9-]{0,15}$/.test(key) ||
      !["eu01", "eu02"].includes(region) ||
      (p.availability_zone != null &&
        !textValue(p.availability_zone).startsWith(region + "-")) ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 16 ||
      !Number.isInteger(prefix) ||
      prefix < 16 ||
      prefix > 28 ||
      count + 5 > 2 ** (32 - prefix)
    ) {
      add(
        path,
        "runner-pool-size",
        "Prüfe Pool-Schlüssel, Region, Zone, VM-Anzahl und Netzgröße. Verwende 1–16 VMs und ausreichend freie Adressen.",
      );
      continue;
    }
    const ip = textValue(p.management_ip);
    if (
      !uuid.test(textValue(p.image_id)) ||
      !/^ssh-ed25519 [A-Za-z0-9+/=]+( [^\r\n]+)?$/.test(
        textValue(p.ssh_public_key),
      ) ||
      !/^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)/.test(ip) ||
      ip.split(".").length !== 4 ||
      !ip
        .split(".")
        .every((o) => /^(0|[1-9][0-9]{0,2})$/.test(o) && Number(o) <= 255)
    ) {
      add(
        path,
        "runner-pool-host",
        "Gib die Image-UUID, eine private Verwaltungs-IP und den öffentlichen Ed25519-Schlüssel an. Zugangstoken gehören nicht in die Konfiguration.",
      );
      continue;
    }
    if (
      p.sna_network_area_id != null
        ? !uuid.test(textValue(p.sna_network_area_id))
        : !areas.some(
            (a) =>
              a.region === region &&
              a.key === (textValue(p.network_area_key) || "default"),
          )
    ) {
      add(
        path,
        "runner-pool-area",
        "Der Pool benötigt eine vorhandene SNA-ID oder einen Netzwerkbereich seiner Region.",
      );
      continue;
    }
    validPools.push([key, p]);
  }
  if (validPools.length && !objectValue(values.devops).git_flavor)
    add(
      "private_runner_pools",
      "runner-git-registration",
      "Die Plattform enthält keinen zentralen Git-Service. Registriere die Runner nach dem Apply in einem vorhandenen privaten STACKIT-Git-Repository oder ergänze Git.",
      undefined,
      "execution",
      "warning",
    );
  // The native root has a single Kubernetes provider. Template orders
  // select independently from the applied platform, per target.
  const nativeConsumers = Object.keys(namespaces).map(
    (key) => `landing_zone_namespace_services.${key}`,
  );
  const templateConsumers = new Map<string, string[]>();
  const namespaceRoutes: ConfigurationAssessment["namespaceRoutes"] = [];
  for (const template of document.projectTemplates ?? []) {
    if (
      (!template.platformNamespace &&
        template.namespaceServices === undefined) ||
      template.kind === "sandbox"
    )
      continue;
    const path = `projectTemplates.${template.key}.namespaceServices`;
    const corporate = template.kind === "corporate";
    const area = textValue(template.settings.network_area_key) || "default";
    const candidates = Object.entries(clusters).filter(([, raw]) => {
      const cluster = objectValue(raw);
      const network = objectValue(cluster.network);
      if (cluster.region !== template.region) return false;
      if (!corporate) return network.sna_enabled !== true;
      return (
        network.sna_enabled === true &&
        (network.sna_network_area_id != null ||
          (textValue(network.network_area_key) || "default") === area)
      );
    });
    if (candidates.length !== 1) {
      add(
        path,
        "namespace-template-cluster",
        corporate
          ? "Wähle für Corporate genau einen privaten Plattform-Cluster in derselben Region und SNA."
          : "Für Public wird genau ein Plattform-Cluster mit öffentlicher Kubernetes-API in derselben Region benötigt.",
        undefined,
        "execution",
      );
      continue;
    }
    const [key, raw] = candidates[0]!;
    const externalArea =
      corporate &&
      objectValue(objectValue(raw).network).sna_network_area_id != null;
    if (externalArea)
      add(
        path,
        "namespace-area-verification",
        "Prüfe beim Veröffentlichen, ob die SNA-ID des Clusters zum Plattformziel gehört.",
        undefined,
        "execution",
        "warning",
      );
    namespaceRoutes.push({
      path,
      cluster: key,
      region: template.region,
      scope: corporate ? "SNA" : "PUBLIC",
    });
    if (corporate)
      templateConsumers.set(key, [...(templateConsumers.get(key) ?? []), path]);
  }
  const privateExecution: ConfigurationAssessment["privateExecution"] = [];
  for (const [key, raw] of Object.entries(clusters)) {
    const cluster = objectValue(raw),
      network = objectValue(cluster.network);
    if (network.sna_enabled !== true) continue;
    const matchingPools = validPools
      .filter(
        ([, p]) =>
          (textValue(p.region) || "eu01") === cluster.region &&
          (network.sna_network_area_id != null
            ? p.sna_network_area_id === network.sna_network_area_id
            : p.sna_network_area_id == null &&
              (textValue(p.network_area_key) || "default") ===
                (textValue(network.network_area_key) || "default")),
      )
      .map(([name]) => name);
    const match = matchingPools.length > 0;
    const consumers = [
      ...nativeConsumers,
      ...(templateConsumers.get(key) ?? []),
    ];
    privateExecution.push({
      cluster: key,
      region: textValue(cluster.region),
      area:
        textValue(network.sna_network_area_id) ||
        textValue(network.network_area_key) ||
        "default",
      matchingPools,
      consumers,
      status: !consumers.length
        ? "cluster-only"
        : nativeConsumers.length && Object.keys(clusters).length !== 1
          ? "ambiguous-cluster"
          : match
            ? "verification-required"
            : "missing-pool",
    });
    if (!consumers.length)
      add(
        `platform_kubernetes.${key}.network`,
        "private-cluster-only",
        "Die Cluster-Anlage nutzt die STACKIT-API. Für spätere Namespace- oder Helm-Aufträge brauchst du Zugriff auf die private Kubernetes-API.",
        undefined,
        "execution",
        "warning",
      );
  }
  for (const path of new Set(privateExecution.flatMap((c) => c.consumers))) {
    const routes = privateExecution.filter((c) => c.consumers.includes(path));
    if (routes.some((c) => !c.matchingPools.length))
      add(
        path,
        "private-kubernetes-unreachable",
        "Für den Namespace fehlt ein privater Runner in der Region und SNA des Clusters. Ergänze unter Plattform einen passenden Pool. Die Cluster-Anlage selbst benötigt ihn nicht.",
        37,
        "execution",
      );
    else if (routes.some((c) => c.status === "verification-required"))
      add(
        path,
        "private-runner-verification",
        "Ein passender Pool ist geplant. Prüfe vor dem Namespace-Auftrag die Git-Registrierung, private Erreichbarkeit und Kubernetes-Rechte. Die Cluster-Prüfung allein aktiviert keine Namespace-Bestellungen.",
        undefined,
        "execution",
        "warning",
      );
  }
  if (Object.keys(namespaces).length) {
    phases.push("kubernetes-api");
    if (regional)
      add(
        "landing_zone_namespace_services",
        "regional-namespace-wiring",
        "Namespace-Dienste sind noch nicht mit regionalen Cluster- und Projektinstanzen verdrahtet.",
        80,
        "execution",
      );
    if (Object.keys(clusters).length !== 1)
      add(
        "landing_zone_namespace_services",
        "namespace-cluster-count",
        "Namespace-Dienste benötigen genau einen passenden Plattform-Cluster.",
      );
    const names = new Set<string>();
    for (const [key, raw] of Object.entries(namespaces)) {
      const service = objectValue(raw);
      const project = objectValue(objectValue(values.landing_zones)[key]);
      if (!Object.hasOwn(objectValue(values.landing_zones), key))
        add(
          `landing_zone_namespace_services.${key}`,
          "namespace-project-reference",
          "Der Namespace benötigt ein vorhandenes Landing-Zone-Projekt.",
        );
      const name =
        service.namespace == null
          ? `${textValue(project.project_code)}-${textValue(project.env) || "dev"}`
              .replace(/[^a-zA-Z0-9-]/g, "-")
              .toLowerCase()
              .replace(/-{2,}/g, "-")
              .replace(/^-+|-+$/g, "")
          : textValue(service.namespace);
      if (!/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/.test(name) || name.length > 63)
        add(
          `landing_zone_namespace_services.${key}.namespace`,
          "namespace-name",
          "Der Namespace benötigt einen gültigen Kubernetes-Namen mit höchstens 63 Zeichen.",
        );
      if (names.has(name))
        add(
          `landing_zone_namespace_services.${key}.namespace`,
          "duplicate-namespace",
          "Dieser Namespace-Name wird bereits verwendet.",
        );
      names.add(name);
    }
  }
  const singleFirewall = objectValue(values.connectivity).firewall;
  const haConfigured = configurations.some(([, network]) =>
    [network.firewall, ...Object.values(objectValue(network.firewalls))].some(
      (raw) => objectValue(raw).ha != null,
    ),
  );
  if (
    values.firewall_config != null ||
    haConfigured ||
    (!regional &&
      singleFirewall != null &&
      effectiveInput(values, "firewall_bootstrap") === true)
  )
    phases.push("firewall-api");
  if (values.firewall_config != null) {
    if (regional || singleFirewall == null)
      add(
        "firewall_config",
        "firewall-policy-wiring",
        "Firewall-Policies benötigen derzeit die einzelne nichtregionale Appliance. Policies für mehrere Appliances sind noch offen.",
        65,
        "execution",
      );
  }
  return {
    findings,
    requiredPhases: phases,
    privateExecution,
    namespaceRoutes,
  };
}
