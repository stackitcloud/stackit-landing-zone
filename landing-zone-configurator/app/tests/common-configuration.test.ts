import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  acceleratorInputs,
  assessCommonConfiguration,
  type CommonConfiguration,
  catalogue,
  commonNetworkAreas,
  commonProjects,
  compileCommonConfiguration,
  configurationValues,
  createCommonConfiguration,
  createDraft,
  createEditorConfiguration,
  editCommonInput,
  effectiveInput,
  exportCommonTfvars,
  featureFieldCatalogue,
  featureGroups,
  migrateCommonConfiguration,
  objectValue,
  readCommonConfiguration,
  removeCommonNetworkArea,
  renameCommonProject,
  savedDraft,
  savedDraftSchema,
  serializeTfvars,
  setCommonInput,
  type Template,
  validatePublicInputs,
} from "@lzc/domain";
import { describe, expect, it } from "vitest";
import { buildAssistantCoverage } from "../scripts/assistant-coverage.js";

const id = "11111111-2222-4333-8444-555555555555";
const create = (template = "standalone") =>
  createCommonConfiguration(template, id);
const values = (document: CommonConfiguration) =>
  compileCommonConfiguration(document);
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");

describe("shared accelerator feature contract", () => {
  it("keeps assistant concept coverage current for every field without claiming AI qualification", () => {
    const coverage = buildAssistantCoverage();
    expect(
      JSON.parse(
        readFileSync(
          new URL(
            "../../docs/assistant-feature-coverage.json",
            import.meta.url,
          ),
          "utf8",
        ),
      ),
    ).toEqual(coverage);
    expect(coverage.fields.map((field) => field.path)).toEqual(
      featureFieldCatalogue().map((field) => field.path),
    );
    expect(
      coverage.fields.every((field) => field.qualification === "not-qualified"),
    ).toBe(true);
    const specification = readFileSync(
      new URL("../../docs/assistant-feature-coverage.md", import.meta.url),
      "utf8",
    );
    for (const scenario of new Set([
      ...coverage.fields.flatMap((field) => field.scenarios),
      ...coverage.workflowScenarios,
    ]))
      expect(specification).toContain(`| ${scenario} |`);
    expect(
      coverage.fields
        .filter((field) => field.sensitive)
        .every(
          (field) => field.assistantMode === "requirements-only-no-values",
        ),
    ).toBe(true);
    expect(
      coverage.fields.find(
        (field) => field.path === "rm_folders[*].description",
      )?.assistantMode,
    ).toBe("explain-rejection-no-proposal");
  });

  it("adds both provenance labels while retaining customer labels", () => {
    const document = setCommonInput(create(), "labels", {
      customer: "retained",
      landing_zone_accelerator: "false",
    });
    expect(values(document).labels).toEqual({
      customer: "retained",
      landing_zone_accelerator: "true",
      landing_zone_configurator: "true",
    });
  });
  it("assigns all 34 inputs exactly once, including every protected input", () => {
    const assigned = Object.values(featureGroups).flatMap((group) => [
      ...group.inputs,
    ]);
    expect(assigned.length).toBe(34);
    expect(new Set(assigned).size).toBe(34);
    expect([...assigned].sort()).toEqual(
      acceleratorInputs.map((input) => input.name).sort(),
    );
    const protectedNames = acceleratorInputs
      .filter((input) => input.sensitive)
      .map((input) => input.name)
      .sort();
    expect([...featureGroups.credentials.inputs].sort()).toEqual(
      [...protectedNames, "firewall_external_carp_areas"].sort(),
    );
    const fields = featureFieldCatalogue();
    expect(new Set(fields.map((field) => field.path)).size).toBe(fields.length);
    expect(fields.some((field) => field.type === "dynamic")).toBe(false);
    expect(fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "platform_contract_namespace",
          group: "identity",
          sensitive: false,
        }),
        expect.objectContaining({
          path: "connectivity_regions[*].network_areas[*].ranges[*]",
          group: "network",
        }),
        expect.objectContaining({
          path: "platform_kubernetes[*].cluster.node_pools[*].maximum",
          group: "platform",
        }),
        expect.objectContaining({
          path: "vpn_pre_shared_keys[*].tunnel1",
          sensitive: true,
        }),
      ]),
    );
  });
  for (const template of catalogue.templates) {
    it(`imports and exports ${template.id} with only provenance additions`, () => {
      const before = JSON.stringify(template);
      const document = create(template.id);
      const expected = {
        ...template.values,
        labels: {
          ...objectValue(template.values.labels),
          landing_zone_accelerator: "true",
          landing_zone_configurator: "true",
        },
      };
      expect(values(document)).toEqual(expected);
      expect(exportCommonTfvars(document)).toBe(serializeTfvars(expected));
      expect(
        readCommonConfiguration(JSON.parse(JSON.stringify(document))),
      ).toEqual(document);
      expect(JSON.stringify(template)).toBe(before);
      const errors = assessCommonConfiguration(document).findings.filter(
        (item) => item.scope === "configuration" && item.severity === "error",
      );
      expect(errors).toEqual([]);
    });
  }
  it("distinguishes omitted, explicit null and explicit settings", () => {
    const original = create();
    expect(Object.hasOwn(values(original), "audit_logs")).toBe(false);
    const disabled = setCommonInput(original, "audit_logs", null);
    expect(values(disabled).audit_logs).toBe(null);
    const enabled = setCommonInput(original, "audit_logs", {});
    expect(values(enabled).audit_logs).toEqual({});
    expect(
      objectValue(effectiveInput(values(enabled), "audit_logs")).s3_object_lock,
    ).toBe(true);
    expect(values(enabled).audit_logs).toEqual({});
    expect(assessCommonConfiguration(enabled).findings).toContainEqual(
      expect.objectContaining({ code: "object-lock-default", issue: 81 }),
    );
    expect(
      exportCommonTfvars(setCommonInput(disabled, "audit_logs", undefined)),
    ).toBe(exportCommonTfvars(original));
    const explicit = setCommonInput(enabled, "audit_logs", {
      s3_object_lock: false,
    });
    expect(
      objectValue(effectiveInput(values(explicit), "audit_logs"))
        .s3_object_lock,
    ).toBe(false);
  });
  for (const version of [1, 2]) {
    it(`migrates v${version} with byte-identical tfvars and preparation hash`, () => {
      const template = catalogue.templates.find(
        (item) => item.id === "standalone",
      ) as Template;
      const draft = createDraft(template);
      draft.organization = id;
      draft.owner = "owner@stackit.cloud";
      for (const project of draft.projects) project.owner = draft.owner;
      for (const sandbox of draft.sandboxes) sandbox.owner = draft.owner;
      if (version === 2)
        draft.folders = {
          platform: "Plattform",
          landing_zones_corporate: "Intern",
          landing_zones_public: "Anwendungen",
          sandboxes: "Experimente",
        };
      const old = savedDraft(id, draft);
      expect(old.schemaVersion).toBe(version);
      const oldBytes = serializeTfvars(configurationValues(old));
      const document = migrateCommonConfiguration(old);
      expect(document.name).toBe(draft.name);
      expect(exportCommonTfvars(document)).toBe(oldBytes);
      expect(digest(exportCommonTfvars(document))).toBe(digest(oldBytes));
      expect(migrateCommonConfiguration(document)).toEqual(document);
      expect(old.schemaVersion).toBe(version);
    });
  }
  it("keeps the legacy document schema separate from the common storage format", () => {
    expect(savedDraftSchema.safeParse(create()).success).toBe(false);
  });
  it("removes unreferenced areas but retains their identity until removal", () => {
    const document = create("hub-and-spoke");
    document.features.projects.landing_zones = {};
    document.identities.landingZones = {};
    const network = objectValue(document.features.network.connectivity);
    network.dns_zones = {};
    const area = commonNetworkAreas(document)[0];
    if (!area) throw new Error("Missing area");
    const removed = removeCommonNetworkArea(document, area.id);
    expect(commonNetworkAreas(removed)).toEqual([]);
    expect(commonNetworkAreas(document)[0]?.id).toBe(area.id);
  });
  it("preserves explicit false and optional nested defaults independently", () => {
    const document = setCommonInput(create(), "platform_kubernetes", {
      central: {
        region: "eu01",
        cluster: { name: "central", node_pools: [] },
        dns: { enabled: false },
      },
    });
    const cluster = objectValue(
      objectValue(effectiveInput(values(document), "platform_kubernetes"))
        .central,
    );
    expect(objectValue(cluster.dns).enabled).toBe(false);
    expect(objectValue(cluster.dns).gateway_api).toBe(true);
    expect(objectValue(cluster.network).sna_enabled).toBe(false);
    expect(objectValue(cluster.cluster).node_pools).toEqual([]);
    expect(
      objectValue(objectValue(values(document).platform_kubernetes).central)
        .network,
    ).toBeUndefined();
  });
  it("rejects unknown inputs, nested options, type coercion and secrets", () => {
    for (const [name, value] of [
      ["firewall_admin_password", "secret"],
      ["vpn_pre_shared_keys", {}],
      ["future_flag", true],
    ] as const)
      expect(() => setCommonInput(create(), name, value)).toThrow();
    expect(() =>
      setCommonInput(create(), "devops", { future_flag: true }),
    ).toThrow();
    expect(() =>
      setCommonInput(create(), "audit_logs", { retention_days: "7" }),
    ).toThrow();
    expect(() =>
      setCommonInput(create(), "devops", {
        allowed_network_ranges: ["0.0.0.0/0"],
        git_flavor: "git-100",
      }),
    ).not.toThrow();
    expect(
      validatePublicInputs({
        connectivity_regions: {
          eu01: { firewall_admin_password: "SECRET_SENTINEL" },
        },
      }),
    ).toEqual([
      {
        path: "connectivity_regions.eu01.firewall_admin_password",
        code: "unknown-attribute",
      },
    ]);
    expect(
      JSON.stringify(
        validatePublicInputs({
          connectivity_regions: {
            eu01: { firewall_admin_password: "SECRET_SENTINEL" },
          },
        }),
      ),
    ).not.toContain("SECRET_SENTINEL");
    expect(
      validatePublicInputs({
        connectivity_regions: { eu01: { network_area: {} } },
      })[0]?.code,
    ).toBe("unknown-attribute");
  });
  it("reads the retained firewall template without rewriting its provenance or instance name", () => {
    const source = create("hub-and-spoke-firewall");
    const connectivity = objectValue(values(source).connectivity);
    const document = editCommonInput(source, "connectivity", {
      ...connectivity,
      firewall: {
        ...objectValue(connectivity.firewall),
        name: "opnsense-26.1",
      },
    });
    document.origin.sha256 =
      "79352e9384ddf09a38c6742a3be08c4030d57b047daafd62c883361cb3bf91f5";
    const before = structuredClone(document);
    const loaded = readCommonConfiguration(
      JSON.parse(JSON.stringify(document)),
    );
    expect(loaded).toEqual(before);
    expect(
      objectValue(objectValue(values(loaded).connectivity).firewall).name,
    ).toBe("opnsense-26.1");
    expect(exportCommonTfvars(loaded)).toContain("opnsense-26.1");
    expect(document).toEqual(before);
    const wrongSource = structuredClone(document);
    wrongSource.origin.source = "src/config/other.tfvars";
    expect(() => readCommonConfiguration(wrongSource)).toThrow("revision");
    const wrongTemplate = create();
    wrongTemplate.origin.sha256 = document.origin.sha256;
    expect(() => readCommonConfiguration(wrongTemplate)).toThrow("revision");
    const unknownRevision = structuredClone(document);
    unknownRevision.origin.sha256 = "f".repeat(64);
    expect(() => readCommonConfiguration(unknownRevision)).toThrow("revision");
  });
  it("rejects invalid provenance, prototype pollution and identity tampering", () => {
    const document = create();
    document.origin.sha256 = "changed";
    expect(() => readCommonConfiguration(document)).toThrow("revision");
    const wrongGroup = create();
    wrongGroup.features.platform.labels = {};
    expect(() => readCommonConfiguration(wrongGroup)).toThrow("group");
    const duplicate = create();
    duplicate.identities.sandboxes[0] = Object.values(
      duplicate.identities.landingZones,
    )[0] as string;
    expect(() => readCommonConfiguration(duplicate)).toThrow("identity");
    const polluted = JSON.parse('{"__proto__":{"polluted":true}}');
    expect(() => readCommonConfiguration(polluted)).toThrow("Reserved");
    let deep: unknown = {};
    for (let depth = 0; depth < 40; depth++) deep = [deep];
    expect(() => readCommonConfiguration(deep)).toThrow("complex");
  });
});

describe("project and network projections", () => {
  it("unifies project kinds with actual folder and area references", () => {
    const document = create("hub-and-spoke");
    const projects = commonProjects(document);
    expect(new Set(projects.map((project) => project.kind))).toEqual(
      new Set(["public", "corporate", "sandbox"]),
    );
    const corporate = projects.find((project) => project.kind === "corporate");
    expect(corporate?.folder).toBe("landing_zones_corporate");
    expect(corporate?.areaId).toBe(commonNetworkAreas(document)[0]?.id);
  });
  it("keeps distinct multi-region and multi-area identities", () => {
    const document = create("hub-and-spoke-multi-region");
    const areas = commonNetworkAreas(document);
    expect(new Set(areas.map((area) => area.region))).toEqual(
      new Set(["eu01", "eu02"]),
    );
    expect(new Set(areas.map((area) => area.id)).size).toBe(areas.length);
    for (const project of commonProjects(document).filter(
      (item) => item.kind === "corporate",
    ))
      expect(areas.find((area) => area.id === project.areaId)?.region).toBe(
        project.region,
      );
    expect(
      commonNetworkAreas(create("hub-and-spoke-prod-nonprod-firewall")).length,
    ).toBeGreaterThan(1);
  });
  it("renames keys explicitly, keeps stable IDs and follows namespace references", () => {
    let document = create();
    const project = commonProjects(document)[0];
    if (!project?.key) throw new Error("Missing project");
    document = setCommonInput(document, "landing_zone_namespace_services", {
      [project.key]: {},
    });
    const renamed = renameCommonProject(document, project.id, "renamed");
    expect(commonProjects(renamed)[0]?.id).toBe(project.id);
    expect(
      objectValue(values(renamed).landing_zones)[project.key],
    ).toBeUndefined();
    expect(
      objectValue(values(renamed).landing_zone_namespace_services).renamed,
    ).toEqual({});
    expect(
      objectValue(values(document).landing_zones)[project.key],
    ).toBeDefined();
  });
  it("blocks removing areas with project, DNS or appliance references", () => {
    for (const template of [
      "hub-and-spoke",
      "hub-and-spoke-prod-nonprod-firewall",
      "hub-and-spoke-multi-region",
    ]) {
      const document = create(template);
      const area = commonNetworkAreas(document)[0];
      if (!area) throw new Error("Missing area");
      expect(() => removeCommonNetworkArea(document, area.id)).toThrow(
        "referenced",
      );
    }
  });
});

describe("combination and execution boundaries", () => {
  it("separates private API reachability from regional namespace wiring", () => {
    let document = create("hub-and-spoke-multi-region");
    const projects = objectValue(values(document).landing_zones);
    const key = Object.keys(projects)[0] as string;
    document = setCommonInput(document, "landing_zone_namespace_services", {
      [key]: {},
    });
    const report = assessCommonConfiguration(document);
    expect(report.findings).toContainEqual(
      expect.objectContaining({
        code: "private-kubernetes-unreachable",
        scope: "execution",
        issue: 37,
      }),
    );
    expect(report.findings).toContainEqual(
      expect.objectContaining({ code: "regional-namespace-wiring", issue: 80 }),
    );
    const clusters = objectValue(values(document).platform_kubernetes);
    for (const cluster of Object.values(clusters))
      objectValue(cluster).network = { sna_enabled: false };
    const publicClusters = setCommonInput(
      document,
      "platform_kubernetes",
      clusters,
    );
    const publicReport = assessCommonConfiguration(publicClusters);
    expect(publicReport.findings.some((item) => item.issue === 37)).toBe(false);
    expect(publicReport.findings.some((item) => item.issue === 80)).toBe(true);
  });
  it("flags multi-appliance policy limits without rejecting infrastructure", () => {
    const document = create("hub-and-spoke-prod-nonprod-firewall");
    expect(
      assessCommonConfiguration(document).findings.some(
        (item) => item.issue === 65,
      ),
    ).toBe(false);
    expect(
      assessCommonConfiguration(setCommonInput(document, "firewall_config", {}))
        .findings,
    ).toContainEqual(
      expect.objectContaining({ issue: 65, scope: "execution" }),
    );
  });
  it("detects lost corporate references and all regional project requirements", () => {
    const document = create("hub-and-spoke-multi-region");
    const projects = objectValue(values(document).landing_zones);
    for (const project of Object.values(projects)) {
      objectValue(project).network_area_key = "missing";
      delete objectValue(project).region;
    }
    const changed = setCommonInput(document, "landing_zones", projects);
    const codes = assessCommonConfiguration(changed).findings.map(
      (item) => item.code,
    );
    expect(codes).toContain("project-region-reference");
    expect(codes).toContain("project-area-reference");
  });
  it.each([
    [undefined, false],
    [null, false],
    ["primary", false],
    ["secondary", false],
    ["public", true],
    ["private", true],
    ["PRIMARY", true],
    ["", true],
  ] as const)(
    "checks DNS role %s without changing saved values",
    (type, invalid) => {
      for (const region of [null, "eu01", "eu02"] as const) {
        const network = {
          network_areas: {
            default: {
              ranges: ["10.0.0.0/16"],
              transfer_network: "10.255.0.0/24",
            },
          },
          dns_zones: {
            company: {
              dns_name: "company.stackit.gg",
              ...(type === undefined ? {} : { type }),
            },
          },
        };
        const document = editCommonInput(
          createEditorConfiguration("standalone", id),
          region ? "connectivity_regions" : "connectivity",
          region ? { [region]: network } : network,
        );
        const original = exportCommonTfvars(document);
        const restored = readCommonConfiguration(
          JSON.parse(JSON.stringify(document)),
        );
        const findings = assessCommonConfiguration(restored).findings.filter(
          (finding) => finding.code === "dns-zone-type",
        );
        expect(findings).toHaveLength(invalid ? 1 : 0);
        if (invalid)
          expect(findings[0]).toMatchObject({
            path: `${region ? `connectivity_regions.${region}` : "connectivity"}.dns_zones.company.type`,
            scope: "configuration",
            severity: "error",
            message: expect.stringContaining("primary"),
          });
        expect(restored).toEqual(document);
        expect(exportCommonTfvars(restored)).toBe(original);
      }
    },
  );
});

it("keeps Monitoring retention nullable and rejects explicit log/trace overrides before execution", () => {
  for (const retention of [
    {},
    { logs_retention_days: null, traces_retention_days: null },
  ]) {
    const document = setCommonInput(create(), "observability", {
      plan_name: "Observability-Monitoring-Medium-EU01",
      ...retention,
    });
    const effective = objectValue(
      effectiveInput(values(document), "observability"),
    );
    expect(effective.logs_retention_days ?? null).toBeNull();
    expect(effective.traces_retention_days ?? null).toBeNull();
    expect(effective.metrics_retention_days ?? null).toBeNull();
    expect(
      assessCommonConfiguration(document).findings.some(
        (finding) => finding.code === "unsupported-observability-retention",
      ),
    ).toBe(false);
  }
  const document = setCommonInput(create(), "observability", {
    plan_name: "Observability-Monitoring-Medium-EU01",
    logs_retention_days: 30,
    traces_retention_days: 14,
  });
  expect(
    assessCommonConfiguration(document)
      .findings.filter(
        (finding) => finding.code === "unsupported-observability-retention",
      )
      .map((finding) => finding.path),
  ).toEqual([
    "observability.logs_retention_days",
    "observability.traces_retention_days",
  ]);
  expect(values(document).observability).toMatchObject({
    logs_retention_days: 30,
    traces_retention_days: 14,
  });
});

it("uses project-qualified bucket naming by default and preserves explicit legacy selection", () => {
  expect(effectiveInput(values(create()), "bucket_naming")).toBe("project-id");
  const legacy = setCommonInput(create(), "bucket_naming", "legacy");
  expect(values(legacy).bucket_naming).toBe("legacy");
  expect(
    assessCommonConfiguration(legacy).findings.some(
      (finding) => finding.code === "invalid-bucket-naming",
    ),
  ).toBe(false);
  const invalid = setCommonInput(create(), "bucket_naming", "unsupported");
  expect(assessCommonConfiguration(invalid).findings).toContainEqual(
    expect.objectContaining({
      path: "bucket_naming",
      code: "invalid-bucket-naming",
    }),
  );
});

it("preserves audit Router overrides in native export and validates explicit network allowances", () => {
  for (const cidrs of [
    [],
    ["2001:db8::/32"],
    ["999.1.2.3/24"],
    ["203.0.113.5"],
    ["203.0.113.5/33"],
  ]) {
    const draft = setCommonInput(create(), "audit_logs", {
      router_egress_cidrs: cidrs,
    });
    expect(
      assessCommonConfiguration(draft).findings.some(
        (f) => f.code === "invalid-router-egress-cidrs",
      ),
    ).toBe(true);
  }
  for (const cidrs of [null, ["198.51.100.1/32"]]) {
    const draft = setCommonInput(create(), "audit_logs", {
      acl: ["203.0.113.1/32"],
      router_egress_cidrs: cidrs,
      s3_object_lock: false,
    });
    expect(
      assessCommonConfiguration(draft).findings.some(
        (f) => f.code === "invalid-router-egress-cidrs",
      ),
    ).toBe(false);
    expect(values(draft).audit_logs).toEqual({
      acl: ["203.0.113.1/32"],
      router_egress_cidrs: cidrs,
      s3_object_lock: false,
    });
    expect(exportCommonTfvars(draft)).toContain("router_egress_cidrs");
  }
});

for (const plan of [
  "Observability-Monitoring-Medium-EU01",
  "Observability-Frontend-EU01",
  "Observability-MetricsEndpoint-EU01",
]) {
  it(`rejects audit Grafana delivery to the logs-incompatible plan ${plan}`, () => {
    const withAudit = setCommonInput(create(), "audit_logs", {
      s3_object_lock: false,
    });
    const draft = setCommonInput(withAudit, "observability", {
      plan_name: plan,
    });
    expect(assessCommonConfiguration(draft).findings).toContainEqual(
      expect.objectContaining({
        path: "observability.plan_name",
        code: "audit-observability-requires-logs",
      }),
    );
    const auditOnly = setCommonInput(withAudit, "observability", null);
    expect(
      assessCommonConfiguration(auditOnly).findings.some(
        (f) => f.code === "audit-observability-requires-logs",
      ),
    ).toBe(false);
    const monitoringOnly = setCommonInput(draft, "audit_logs", null);
    expect(
      assessCommonConfiguration(monitoringOnly).findings.some(
        (f) => f.code === "audit-observability-requires-logs",
      ),
    ).toBe(false);
    const full = setCommonInput(withAudit, "observability", {
      plan_name: "Observability-Starter-EU01",
    });
    expect(
      assessCommonConfiguration(full).findings.some(
        (f) => f.code === "audit-observability-requires-logs",
      ),
    ).toBe(false);
  });
}
