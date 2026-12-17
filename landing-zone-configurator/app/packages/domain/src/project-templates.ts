import {
  type ApplicationGovernancePolicy,
  applicationGovernancePolicySchema,
} from "@lzc/contracts";
import { z } from "zod";
import {
  type ApplicationAccessProfile,
  applicationAccessProfileSchema,
  defaultApplicationAccessProfile,
  validateApplicationAccessProfile,
} from "./application-access.js";
import {
  type CommonConfiguration,
  commonNetworkAreas,
  commonProjects,
  readCommonConfiguration,
} from "./common-document.js";
import {
  type DraftIssue,
  objectValue,
  textValue,
  type Values,
} from "./configuration.js";
import { effectiveInput, validatePublicInputs } from "./features.js";
import {
  type TemplateParameterPolicy,
  templateParameterPolicySchema,
  validateTemplateParameterPolicy,
} from "./template-parameters.js";

export const projectTemplateDraftSchema = z
  .object({
    id: z.uuid(),
    key: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
    name: z.string().max(256),
    kind: z.enum(["public", "corporate", "sandbox"]),
    region: z.enum(["eu01", "eu02"]),
    settings: z.record(z.string(), z.json()),
    platformNamespace: z.literal(true).optional(),
    namespaceServices: z.record(z.string(), z.json()).optional(),
    parameterPolicy: templateParameterPolicySchema.optional(),
    accessProfile: applicationAccessProfileSchema.optional(),
    governancePolicy: applicationGovernancePolicySchema.optional(),
  })
  .strict();
export type ProjectTemplateDraft = z.infer<typeof projectTemplateDraftSchema>;
const instanceFields = [
  "project_name",
  "project_code",
  "owner_email",
  "project_owner_email",
  "corporate",
  "region",
];

// Validate draft settings with the same Accelerator input types as resource instances.
// Placeholders are only used in memory for validation and are never compiled/exported.
export function validateProjectTemplateDraft(
  draft: ProjectTemplateDraft,
): void {
  validateTemplateParameterPolicy(draft);
  validateApplicationAccessProfile(
    draft.accessProfile,
    draft.settings,
    draft.parameterPolicy?.fields.role_assignments,
  );
  if (instanceFields.some((field) => Object.hasOwn(draft.settings, field)))
    throw new Error(
      "Projektvorlagen dürfen keine Projektinstanz oder persönliche Eigentümerkennung enthalten.",
    );
  const values: Values =
    draft.kind === "sandbox"
      ? {
          sandboxes: [
            {
              ...draft.settings,
              project_name: "Template validation",
              project_owner_email: "app-owner@validation.invalid",
            },
          ],
        }
      : {
          landing_zones: {
            [draft.key]: {
              ...draft.settings,
              project_name: "Template validation",
              project_code: "template",
              owner_email: "app-owner@validation.invalid",
              corporate: draft.kind === "corporate",
              region: draft.region,
            },
          },
        };
  if (
    draft.platformNamespace &&
    (draft.kind === "sandbox" || draft.namespaceServices !== undefined)
  )
    throw Error("Ungültige Namespace-Auswahl.");
  if (draft.namespaceServices !== undefined) {
    if (draft.kind === "sandbox")
      throw new Error(
        "Sandbox-Vorlagen unterstützen keine Kubernetes-Namespace-Dienste.",
      );
    values.landing_zone_namespace_services = {
      [draft.key]: draft.namespaceServices,
    };
  }
  if (validatePublicInputs(values).length)
    throw new Error(
      "Ungültige Accelerator-Einstellungen in der Projektvorlage.",
    );
}
export function projectTemplates(
  document: CommonConfiguration,
): ProjectTemplateDraft[] {
  return readCommonConfiguration(document).projectTemplates ?? [];
}

export function projectTemplateValues(
  document: CommonConfiguration,
): Record<string, Omit<ProjectTemplateDraft, "id" | "key">> {
  return Object.fromEntries(
    projectTemplates(document).map(({ id: _id, key, ...template }) => [
      key,
      template,
    ]),
  );
}

export function projectTemplateIssues(
  document: CommonConfiguration,
): DraftIssue[] {
  const templates = projectTemplates(document);
  const issues: DraftIssue[] = [];
  const areas = commonNetworkAreas(document);
  const values = Object.assign(
    {},
    ...Object.values(document.features),
  ) as Values;
  const folders = objectValue(effectiveInput(values, "rm_folders"));
  for (const template of templates) {
    const prefix = `projectTemplates.${template.id}`;
    if (!template.name.trim())
      issues.push({
        field: `${prefix}.name`,
        message: "Bitte einen Namen für die Projektvorlage angeben.",
      });
    if (
      Array.isArray(template.settings.owner_emails) &&
      template.settings.owner_emails.some(
        (email) =>
          typeof email === "string" && /@example\.(com|org|net)$/i.test(email),
      )
    )
      issues.push({
        field: `${prefix}.settings.owner_emails`,
        message:
          "Beispieladressen dürfen nicht als feste Administratorberechtigung übernommen werden. Bitte prüfen und entfernen.",
      });
    const folder =
      template.kind === "sandbox"
        ? "sandboxes"
        : template.kind === "corporate"
          ? "landing_zones_corporate"
          : "landing_zones_public";
    if (!Object.hasOwn(folders, folder))
      issues.push({
        field: `${prefix}.kind`,
        message: "Der Zielordner für diese Projektvorlage fehlt.",
      });
    if (
      template.kind === "corporate" &&
      !areas.some(
        (area) =>
          area.region === template.region &&
          area.key ===
            (textValue(template.settings.network_area_key) || "default"),
      )
    )
      issues.push({
        field: `${prefix}.settings.network_area_key`,
        message:
          "Corporate-Projektvorlagen benötigen eine vorhandene STACKIT Network Area in ihrer Region.",
      });
    // Sandbox projects currently inherit the platform region in the Accelerator.
    if (
      template.kind === "sandbox" &&
      template.region !== (textValue(values.region) || "eu01")
    )
      issues.push({
        field: `${prefix}.region`,
        message:
          "Sandbox-Projektvorlagen verwenden derzeit die Region der Plattform.",
      });
    // Namespace-service execution constraints belong to publication/instantiation.
    // Draft metadata is retained even when no unique reachable cluster exists yet.
  }
  return issues;
}
export function addNamedProjectTemplate(
  document: CommonConfiguration,
  kind: ProjectTemplateDraft["kind"],
  input: string,
): CommonConfiguration {
  const name = input.trim();
  if (!name || name.length > 256)
    throw new Error("Gib einen Vorlagennamen mit maximal 256 Zeichen ein.");
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const base = /^[a-z]/.test(slug)
    ? slug
    : slug
      ? `template-${slug}`
      : "template";
  const used = new Set([
    ...(document.projectTemplates ?? []).map((template) => template.key),
    ...Object.keys(document.identities.landingZones),
    ...Object.keys(
      objectValue(document.features.projects.landing_zone_namespace_services),
    ),
    ...commonProjects(document).map((project) =>
      textValue(project.settings.project_name),
    ),
  ]);
  let key = base.slice(0, 64);
  for (let sequence = 2; used.has(key); sequence++) {
    const suffix = `-${sequence}`;
    key = base.slice(0, 64 - suffix.length) + suffix;
  }
  return addProjectTemplate(document, kind, key, name);
}

export function addProjectTemplate(
  document: CommonConfiguration,
  kind: ProjectTemplateDraft["kind"],
  key: string,
  name = kind === "sandbox" ? "Neue Sandbox-Vorlage" : "Neue Projektvorlage",
): CommonConfiguration {
  const next = readCommonConfiguration(document);
  if (!next.projectTemplates) {
    const ids = [
      ...Object.values(next.identities.landingZones),
      ...next.identities.sandboxes,
    ];
    if (ids.length) next.platformProjectIds = ids;
    next.projectTemplates = [];
  }
  if (next.projectTemplates.some((template) => template.key === key))
    throw new Error("Diese Vorlagenkennung existiert bereits.");
  next.projectTemplates.push({
    id: crypto.randomUUID(),
    key,
    name,
    kind,
    region: (textValue(next.features.identity.region) || "eu01") as
      | "eu01"
      | "eu02",
    settings:
      kind === "sandbox" ? {} : { env: "dev", secretsmanager_enabled: true },
    ...(kind === "sandbox"
      ? {}
      : {
          accessProfile: defaultApplicationAccessProfile(
            textValue(next.features.identity.owner_email),
          ),
          parameterPolicy: {
            schema_version: 1 as const,
            fields: {
              env: {
                source: "input" as const,
                required: true,
                default: "dev",
                choices: ["dev", "test", "prod"],
              },
            },
          },
        }),
  });
  return readCommonConfiguration(next);
}
// Copy settings only. The original resources stay in their platform state.
export function templateFromProject(
  document: CommonConfiguration,
  projectId: string,
): CommonConfiguration {
  const project = commonProjects(document).find((p) => p.id === projectId);
  if (!project) throw new Error("Unbekanntes Projekt.");
  const name =
    textValue(project.settings.project_name).trim() || project.key || "Sandbox";
  const next = addNamedProjectTemplate(document, project.kind, name);
  const template = next.projectTemplates?.at(-1);
  if (!template) throw new Error("Unbekannte Projektvorlage.");
  const settings = structuredClone(project.settings);
  for (const field of [
    ...instanceFields,
    "role_assignments",
    "initial_owner_email",
  ])
    delete settings[field];
  template.settings = settings;
  template.region = project.region as ProjectTemplateDraft["region"];
  delete template.parameterPolicy;
  const namespaces = objectValue(
    document.features.projects.landing_zone_namespace_services,
  );
  if (project.key && Object.hasOwn(namespaces, project.key))
    template.namespaceServices = structuredClone(
      objectValue(namespaces[project.key]),
    );
  return readCommonConfiguration(next);
}

export function updateProjectTemplate(
  document: CommonConfiguration,
  id: string,
  patch: {
    name?: string;
    region?: "eu01" | "eu02";
    settings?: Values;
    platformNamespace?: boolean;
    namespaceServices?: Values | null;
    parameterPolicy?: TemplateParameterPolicy | null;
    accessProfile?: ApplicationAccessProfile;
    governancePolicy?: ApplicationGovernancePolicy | null;
  },
): CommonConfiguration {
  const next = readCommonConfiguration(document);
  const template = next.projectTemplates?.find((entry) => entry.id === id);
  if (!template) throw new Error("Unbekannte Projektvorlage.");
  if (patch.governancePolicy === null) delete template.governancePolicy;
  else if (patch.governancePolicy !== undefined)
    template.governancePolicy = applicationGovernancePolicySchema.parse(
      patch.governancePolicy,
    );
  if (patch.accessProfile !== undefined)
    template.accessProfile = structuredClone(patch.accessProfile);
  if (patch.name !== undefined) template.name = patch.name;
  if (patch.region !== undefined) template.region = patch.region;
  if (patch.settings !== undefined)
    template.settings = structuredClone(patch.settings);
  if (patch.parameterPolicy === null) delete template.parameterPolicy;
  else if (patch.parameterPolicy !== undefined)
    template.parameterPolicy = structuredClone(patch.parameterPolicy);
  if (patch.platformNamespace === true) template.platformNamespace = true;
  else if (patch.platformNamespace === false) delete template.platformNamespace;
  if (patch.namespaceServices === null) delete template.namespaceServices;
  else if (patch.namespaceServices !== undefined)
    template.namespaceServices = structuredClone(patch.namespaceServices);
  return readCommonConfiguration(next);
}
export function removeProjectTemplate(
  document: CommonConfiguration,
  id: string,
): CommonConfiguration {
  const next = readCommonConfiguration(document);
  if (!next.projectTemplates?.some((template) => template.id === id))
    throw new Error("Unbekannte Projektvorlage.");
  next.projectTemplates = next.projectTemplates.filter(
    (template) => template.id !== id,
  );
  return readCommonConfiguration(next);
}
// Explicit copy only. Existing documents and deployed resource/state identities are untouched.
export function createPlatformDraftCopy(
  document: CommonConfiguration,
  id: string,
): CommonConfiguration {
  const next = readCommonConfiguration(document);
  if (next.id === id)
    throw new Error(
      "Eine Plattformkopie benötigt eine neue Konfigurationskennung.",
    );
  next.id = id;
  if (next.projectTemplates !== undefined) {
    next.projectTemplates = next.projectTemplates.map((template) => ({
      ...template,
      id: crypto.randomUUID(),
    }));
    return readCommonConfiguration(next);
  }
  const values = Object.assign({}, ...Object.values(next.features)) as Values;
  const projects = objectValue(values.landing_zones);
  const namespaces = objectValue(values.landing_zone_namespace_services);
  for (const key of Object.keys(namespaces))
    if (!Object.hasOwn(projects, key))
      throw new Error(
        `Namespace-Dienste für „${key}“ haben kein zugehöriges Projekt. Die Konfiguration wurde nicht kopiert.`,
      );
  const templates: ProjectTemplateDraft[] = [];
  const used = new Set<string>();
  function add(
    raw: Values,
    kind: ProjectTemplateDraft["kind"],
    sourceKey: string,
    namespaceServices?: Values,
  ) {
    let key = sourceKey
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-")
      .slice(0, 56);
    if (!/^[a-z]/.test(key)) key = `template-${key}`.slice(0, 56);
    let unique = key,
      suffix = 2;
    while (used.has(unique)) unique = `${key}-${suffix++}`;
    used.add(unique);
    const settings = structuredClone(raw);
    for (const field of instanceFields) delete settings[field];
    templates.push({
      id: crypto.randomUUID(),
      key: unique,
      name: `${kind === "sandbox" ? "Sandbox" : kind === "corporate" ? "Corporate" : "Public"} · ${sourceKey}`,
      kind,
      region: (textValue(raw.region) || textValue(values.region) || "eu01") as
        | "eu01"
        | "eu02",
      settings,
      ...(namespaceServices !== undefined
        ? { namespaceServices: structuredClone(namespaceServices) }
        : {}),
    });
  }
  for (const [key, raw] of Object.entries(projects)) {
    const settings = objectValue(raw);
    add(
      settings,
      settings.corporate === false ? "public" : "corporate",
      key,
      Object.hasOwn(namespaces, key) ? objectValue(namespaces[key]) : undefined,
    );
  }
  if (Array.isArray(values.sandboxes))
    values.sandboxes.forEach((raw, index) => {
      add(objectValue(raw), "sandbox", `sandbox-${index + 1}`);
    });
  next.features.projects.landing_zones = {};
  next.features.projects.sandboxes = [];
  next.features.projects.landing_zone_namespace_services = {};
  next.identities.landingZones = {};
  next.identities.sandboxes = [];
  next.projectTemplates = templates;
  return readCommonConfiguration(next);
}
