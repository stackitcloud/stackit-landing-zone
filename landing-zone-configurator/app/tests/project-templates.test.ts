import { randomUUID } from "node:crypto";
import {
  acceleratorExampleValues,
  addNamedProjectTemplate,
  addProjectTemplate,
  applicationServiceAccountKeyPermissions,
  catalogue,
  commonNetworkAreas,
  commonProjects,
  compileCommonConfiguration,
  createCommonConfiguration,
  createEditorConfiguration,
  createPlatformDraftCopy,
  editCommonInput,
  exportCommonTfvars,
  importTfvarsValues,
  objectValue,
  projectTemplateIssues,
  projectTemplates,
  projectTemplateValues,
  readCommonConfiguration,
  removeCommonNetworkArea,
  removeCommonProject,
  removeProjectTemplate,
  templateFromProject,
  updateProjectTemplate,
} from "@lzc/domain";
import { expect, it } from "vitest";

it("keeps the entered template name and generates unique stable keys", () => {
  let draft = createEditorConfiguration("standalone", randomUUID());
  for (const [name, key] of [
    ["Training Lukas GmbH", "training-lukas-gmbh"],
    ["Training", "training"],
    ["Träining", "training-2"],
  ] as const) {
    draft = addNamedProjectTemplate(draft, "public", name);
    expect(projectTemplates(draft).at(-1)).toMatchObject({ name, key });
  }
});

it("keeps governance as Configurator metadata without adding native inputs or changing identities", () => {
  const draft = addProjectTemplate(
    createEditorConfiguration("standalone", randomUUID()),
    "public",
    "training",
  );
  const template = projectTemplates(draft).find(
    (entry) => entry.key === "training",
  );
  if (!template) throw new Error("Missing test template");
  const policy = {
    schemaVersion: 1 as const,
    currency: "EUR" as const,
    budgets: { monthly: { limitCents: 5000, action: "notify" as const } },
    lifetime: { durationHours: 24, action: "notify" as const },
  };
  const changed = updateProjectTemplate(draft, template.id, {
    governancePolicy: policy,
  });
  const restored = readCommonConfiguration(JSON.parse(JSON.stringify(changed)));
  expect(
    projectTemplates(restored).find((entry) => entry.id === template.id)
      ?.governancePolicy,
  ).toEqual(policy);
  expect(compileCommonConfiguration(restored)).toEqual(
    compileCommonConfiguration(draft),
  );
  expect(exportCommonTfvars(restored)).not.toContain("governancePolicy");
  expect(exportCommonTfvars(restored)).not.toContain("limitCents");
  const cleared = updateProjectTemplate(restored, template.id, {
    governancePolicy: null,
  });
  expect(
    projectTemplates(cleared).find((entry) => entry.id === template.id)
      ?.governancePolicy,
  ).toBeUndefined();
  expect(
    projectTemplates(cleared).find((entry) => entry.id === template.id)?.key,
  ).toBe(template.key);
});

it("projects template values by stable key without exposing IDs or changing the draft", () => {
  const draft = createEditorConfiguration("hub-and-spoke", randomUUID());
  const before = structuredClone(draft);
  const values = projectTemplateValues(draft);
  for (const template of projectTemplates(draft)) {
    const { id: _id, key, ...expected } = template;
    expect(values[key]).toEqual(expected);
    expect(values[key]).not.toHaveProperty("id");
    expect(values[key]).not.toHaveProperty("key");
  }
  expect(draft).toEqual(before);
  const empty = { ...draft, projectTemplates: [] };
  expect(projectTemplateValues(empty)).toEqual({});
});

it("retains a local network in a public template without creating a platform project", () => {
  const draft = addProjectTemplate(
    createEditorConfiguration("standalone", randomUUID()),
    "public",
    "vm-network",
  );
  const template = projectTemplates(draft).find(
    (entry) => entry.key === "vm-network",
  );
  if (!template) throw new Error("Missing public template");
  const changed = updateProjectTemplate(draft, template.id, {
    settings: {
      ...template.settings,
      network_enabled: true,
      network_prefix_length: 24,
    },
  });
  expect(projectTemplates(readCommonConfiguration(changed))).toContainEqual(
    expect.objectContaining({
      kind: "public",
      settings: expect.objectContaining({
        network_enabled: true,
        network_prefix_length: 24,
      }),
    }),
  );
  expect(projectTemplateIssues(changed)).toEqual([]);
  expect(compileCommonConfiguration(changed).landing_zones).toEqual({});
  expect(exportCommonTfvars(changed)).not.toContain("network_enabled");
});

it.each(catalogue.templates.map((template) => template.id))(
  "creates platform-only %s drafts without losing project policies",
  (templateId) => {
    const source = createCommonConfiguration(templateId, randomUUID());
    const before = compileCommonConfiguration(source);
    const draft = createEditorConfiguration(templateId, randomUUID());
    const values = compileCommonConfiguration(draft);
    expect(values.landing_zones).toEqual({});
    expect(values.sandboxes).toEqual([]);
    expect(values.landing_zone_namespace_services).toEqual({});
    expect(commonProjects(draft)).toEqual([]);
    expect(projectTemplates(draft)).toHaveLength(commonProjects(source).length);
    for (const template of projectTemplates(draft)) {
      for (const field of [
        "project_name",
        "project_code",
        "owner_email",
        "project_owner_email",
        "corporate",
        "region",
      ])
        expect(template.settings).not.toHaveProperty(field);
    }
    for (const [key, value] of Object.entries(before))
      if (
        ![
          "landing_zones",
          "sandboxes",
          "landing_zone_namespace_services",
        ].includes(key)
      )
        expect(values[key]).toEqual(value);
    expect(compileCommonConfiguration(source)).toEqual(before);
    expect(source.projectTemplates).toBeUndefined();
    expect(exportCommonTfvars(draft)).not.toContain("projectTemplates");
  },
);
it("requires explicit new identity for a copy and never permits instances in a platform draft", () => {
  const source = createCommonConfiguration("standalone", randomUUID());
  expect(() => createPlatformDraftCopy(source, source.id)).toThrow("neue");
  const draft = createPlatformDraftCopy(source, randomUUID());
  expect(() =>
    editCommonInput(
      draft,
      "landing_zones",
      source.features.projects.landing_zones,
    ),
  ).toThrow("Projektinstanzen");
  expect(() =>
    editCommonInput(draft, "sandboxes", [
      { project_name: "Hidden", project_owner_email: "owner@stackit.cloud" },
    ]),
  ).toThrow("Projektinstanzen");
  expect(readCommonConfiguration(source)).toEqual(source);
});
it("retains namespace service policies in metadata and refuses orphan conversion", () => {
  const source = createCommonConfiguration("hub-and-spoke", randomUUID());
  const key = Object.keys(
    objectValue(source.features.projects.landing_zones),
  )[0] as string;
  const namespace = {
    namespace: "retained",
    secrets_enforcement: { enabled: true, mode: "strict" },
    labels: { team: "app" },
  };
  const withNamespace = editCommonInput(
    source,
    "landing_zone_namespace_services",
    { [key]: namespace },
  );
  const copy = createPlatformDraftCopy(withNamespace, randomUUID());
  expect(
    projectTemplates(copy).find((template) => template.key === key)
      ?.namespaceServices,
  ).toEqual(namespace);
  expect(
    compileCommonConfiguration(copy).landing_zone_namespace_services,
  ).toEqual({});
  expect(
    projectTemplateIssues(copy).filter((issue) =>
      issue.field.endsWith("namespaceServices"),
    ),
  ).toEqual([]);
  const orphan = editCommonInput(source, "landing_zone_namespace_services", {
    missing: namespace,
  });
  expect(() => createPlatformDraftCopy(orphan, randomUUID())).toThrow(
    "kein zugehöriges Projekt",
  );
});
it("edits independent template drafts, validates settings and keeps referenced SNAs", () => {
  let draft = createEditorConfiguration("standalone", randomUUID());
  draft = addProjectTemplate(draft, "public", "application");
  const template = projectTemplates(draft).find(
    (entry) => entry.key === "application",
  );
  if (!template) throw new Error("Missing template fixture");
  draft = updateProjectTemplate(draft, template.id, {
    name: "My template",
    settings: {
      secretsmanager_enabled: false,
      observability: { enabled: true },
    },
  });
  expect(
    projectTemplates(draft).find((entry) => entry.id === template.id)?.settings,
  ).toEqual({
    secretsmanager_enabled: false,
    observability: { enabled: true },
  });
  expect(() =>
    updateProjectTemplate(draft, template.id, {
      settings: { owner_email: "app@stackit.cloud" },
    }),
  ).toThrow("Eigentümerkennung");
  expect(() =>
    updateProjectTemplate(draft, template.id, {
      settings: { unknown_feature: true },
    }),
  ).toThrow("Ungültige");
  expect(() => addProjectTemplate(draft, "corporate", "application")).toThrow(
    "existiert",
  );
  expect(
    projectTemplates(removeProjectTemplate(draft, template.id)).some(
      (entry) => entry.id === template.id,
    ),
  ).toBe(false);
  const network = createEditorConfiguration("hub-and-spoke", randomUUID());
  const area = commonNetworkAreas(network)[0];
  if (!area) throw new Error("Missing area fixture");
  expect(() => removeCommonNetworkArea(network, area.id)).toThrow("referenced");
  const corporate = projectTemplates(network).find(
    (entry) => entry.kind === "corporate",
  );
  if (!corporate) throw new Error("Missing corporate fixture");
  const changed = updateProjectTemplate(network, corporate.id, {
    region: "eu02",
  });
  expect(
    projectTemplateIssues(changed).some((issue) =>
      issue.field.includes(corporate.id),
    ),
  ).toBe(true);
});

it.each(["public", "corporate"] as const)(
  "creates new %s drafts with requester key management and unchanged automation workload rights",
  (kind) => {
    const original = createEditorConfiguration("hub-and-spoke", randomUUID());
    const before = structuredClone(original);
    const draft = addProjectTemplate(original, kind, "new-application");
    const profile = draft.projectTemplates?.find(
      (t) => t.key === "new-application",
    )?.accessProfile;
    if (profile?.mode !== "granular") throw Error("fixture");
    expect(profile.permissions).toHaveLength(191);
    expect(profile.automationPermissions).toHaveLength(184);
    expect(
      profile.permissions.filter((p) => p.startsWith("iam.")).sort(),
    ).toEqual([...applicationServiceAccountKeyPermissions].sort());
    expect(
      profile.automationPermissions.some((p) => p.startsWith("iam.")),
    ).toBe(false);
    expect(original).toEqual(before);
    expect(
      draft.projectTemplates?.filter((t) => t.key !== "new-application"),
    ).toEqual(original.projectTemplates);
  },
);

it("adds templates to a saved native import without replacing the configuration or its projects", () => {
  const id = randomUUID();
  const values = compileCommonConfiguration(
    createCommonConfiguration("hub-and-spoke", id),
  );
  const saved = importTfvarsValues(values, id, "Previous import").draft;
  if (!saved) throw Error("missing import");
  const project = commonProjects(saved).find((p) => p.key);
  if (!project?.key) throw Error("missing project");
  const original = exportCommonTfvars(saved);
  const withTemplate = templateFromProject(saved, project.id);
  const loaded = readCommonConfiguration(
    JSON.parse(JSON.stringify(withTemplate)),
  );
  expect(loaded.id).toBe(id);
  expect(loaded.identities).toEqual(saved.identities);
  expect(exportCommonTfvars(loaded)).toBe(original);
  const template = projectTemplates(loaded)[0];
  if (!template) throw Error("missing template");
  expect(template.settings).not.toHaveProperty("owner_email");
  expect(template.settings).not.toHaveProperty("role_assignments");
  expect(template.kind).toBe(project.kind);
  expect(template.region).toBe(project.region);
  expect(loaded.platformProjectIds).toContain(project.id);
  expect(() =>
    readCommonConfiguration({ ...loaded, platformProjectIds: [randomUUID()] }),
  ).toThrow("Zuordnung");
  const expanded = objectValue(acceleratorExampleValues(loaded).landing_zones);
  expect(expanded[project.key]).toEqual(
    objectValue(values.landing_zones)[project.key],
  );
  expect(expanded[template.key]).toBeDefined();
  const next = addNamedProjectTemplate(loaded, "public", project.key);
  expect(projectTemplates(next).at(-1)?.key).not.toBe(project.key);
  expect(() =>
    addProjectTemplate(loaded, "public", project.key as string),
  ).toThrow();
  expect(exportCommonTfvars(removeProjectTemplate(loaded, template.id))).toBe(
    original,
  );
  expect(
    commonProjects(removeCommonProject(loaded, project.id)).some(
      (p) => p.id === project.id,
    ),
  ).toBe(false);
  expect(saved.projectTemplates).toBeUndefined();
});

it("allows existing project-free imports to gain templates without adding native inputs", () => {
  const saved = importTfvarsValues(
    { company_name: "Example", region: "eu01" },
    randomUUID(),
    "Training",
  ).draft;
  if (!saved) throw Error("missing import");
  const next = addNamedProjectTemplate(saved, "public", "Web");
  expect(next.id).toBe(saved.id);
  expect(next.platformProjectIds).toBeUndefined();
  expect(exportCommonTfvars(next)).toEqual(exportCommonTfvars(saved));
  expect(projectTemplates(next)).toHaveLength(1);
});
