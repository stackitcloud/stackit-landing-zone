import { applicationExecutionCurrentRevision } from "@lzc/contracts";
import { z } from "zod";
import {
  resolveApplicationAccessProfile,
  validateApplicationAccessProfile,
} from "./application-access.js";
import { assertBoundedJson } from "./features.js";
import {
  projectTemplateDraftSchema,
  validateProjectTemplateDraft,
} from "./project-templates.js";
import { resolveTemplateParameters } from "./template-parameters.js";

export const applicationAcceleratorRevisionSchema = z.enum([
  "a256f6896d11134fdc351786f1be5eba4e56b2e2",
  "4d15d7870afa323badd93559d8b37c5a8d138dcf",
  "c4b43c36af198985980b17626c48d357795e3fbd",
  "88149782bf8e91dcdbb43a203b54337886023f7f",
  "57ad1f6a651c1787694b74ff8aa8b241a3dcd16f",
  "9e7fb46c329aca32e878ce1f0ea3b944ea240354",
  "1ed855609d4dcbfded6759c7c8b4fabf7bd6725d",
  "08ac257de1548c8ec5e83dae1a79373711c3d644",
  "c83f3d910ab20131d1cba898023317c0e818843b",
  "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
  applicationExecutionCurrentRevision,
]);

export const applicationPublicationSchema = z
  .strictObject({
    template: projectTemplateDraftSchema,
    acceleratorRevision: applicationAcceleratorRevisionSchema.default(
      "a256f6896d11134fdc351786f1be5eba4e56b2e2",
    ),
    deploymentPolicy: z
      .enum(["approval-required", "direct"])
      .default("approval-required"),
    allowedGroupIds: z.array(z.uuid()).max(100).optional(),
    platformRevision: z.uuid().optional(),
    targetKey: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,47}$/)
      .optional(),
  })
  .refine(
    (input) => Boolean(input.platformRevision) === Boolean(input.targetKey),
    "Platform revision and target must be bound together",
  );

export const applicationOrderSchema = z.strictObject({
  versionId: z.uuid(),
  idempotencyKey: z.uuid(),
  name: z.string().trim().min(1).max(40),
  parameters: z.record(z.string(), z.json()).default({}),
  acceptLifetimeDeletion: z.literal(true).optional(),
});

export const publishedProjectTemplateSchema = z.strictObject({
  id: z.uuid(),
  tenantId: z.uuid(),
  templateId: z.uuid(),
  version: z.number().int().positive(),
  publishedBy: z.uuid(),
  publishedAt: z.iso.datetime(),
  deploymentPolicy: z.enum(["approval-required", "direct"]).optional(),
  allowedGroupIds: z.array(z.uuid()).max(100).optional(),
  retiredAt: z.iso.datetime().optional(),
  canDelete: z.boolean().optional(),
  platformRetiring: z.boolean().optional(),
  acceleratorRevision: z.string().regex(/^[0-9a-f]{40}$/),
  platformRevision: z.uuid().nullable().optional(),
  targetKey: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,47}$/)
    .nullable()
    .optional(),
  template: projectTemplateDraftSchema,
});

export type PublishedProjectTemplate = z.infer<
  typeof publishedProjectTemplateSchema
>;

// Even {} requests the native namespace defaults. Never silently omit them.
const namespaceUnavailable =
  "Namespace-Dienste benötigen einen gesonderten Kubernetes-Ausführungspfad und sind noch nicht bestellbar.";

export function validateApplicationPublication(input: unknown) {
  assertBoundedJson(input);
  const publication = applicationPublicationSchema.parse(input);
  const { template } = publication;
  if (
    template.accessProfile &&
    ![
      "08ac257de1548c8ec5e83dae1a79373711c3d644",
      "c83f3d910ab20131d1cba898023317c0e818843b",
      "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
      applicationExecutionCurrentRevision,
    ].includes(publication.acceleratorRevision)
  )
    throw new Error(
      "Dieses Rechteprofil benötigt eine neue Template-Version mit der aktuellen Runner-Quelle.",
    );
  if (
    (template.settings.git !== undefined ||
      Object.keys(template.parameterPolicy?.fields ?? {}).some((path) =>
        path.startsWith("git."),
      )) &&
    publication.acceleratorRevision !==
      "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a" &&
    publication.acceleratorRevision !== applicationExecutionCurrentRevision
  )
    throw new Error(
      "Projekt-Git benötigt eine neue Template-Version mit der aktuellen Runner-Quelle.",
    );
  validateProjectTemplateDraft(template);
  if (
    template.platformNamespace &&
    (!publication.platformRevision ||
      !publication.targetKey ||
      publication.acceleratorRevision !== applicationExecutionCurrentRevision)
  )
    throw Error("Ein aktuelles Plattformziel ist erforderlich.");
  if (template.namespaceServices !== undefined)
    throw new Error(namespaceUnavailable);
  validateApplicationAccessProfile(
    template.accessProfile,
    template.settings,
    template.parameterPolicy?.fields.role_assignments,
    true,
  );
  if (template.kind === "sandbox")
    throw new Error("Sandbox-Veröffentlichungen sind noch nicht qualifiziert.");
  if (!template.name.trim()) throw new Error("Der Template-Name fehlt.");
  for (const [path, source] of Object.entries(
    template.parameterPolicy?.fields ?? {},
  ))
    if (
      path !== "observability.acl" &&
      source.source === "input" &&
      source.choices?.length === 0
    )
      throw new Error("Erlaubte Bestellwerte dürfen nicht leer sein.");
  return template;
}

export function resolveApplicationOrder(
  published: unknown,
  input: unknown,
  context?: { verifiedStackitEmail: string },
) {
  assertBoundedJson({ published, input });
  const version = publishedProjectTemplateSchema.parse(published);
  if (version.retiredAt)
    throw new Error("Diese Template-Version wurde stillgelegt.");
  if (version.template.namespaceServices !== undefined)
    throw new Error(namespaceUnavailable);
  const order = applicationOrderSchema.parse(input);
  if (
    version.template.governancePolicy?.lifetime?.action === "retire-project" &&
    !order.acceptLifetimeDeletion
  )
    throw new Error(
      "Bitte die vollständige Projektlöschung nach Ablauf der Laufzeit bestätigen.",
    );
  if (order.versionId !== version.id)
    throw new Error("Die Bestellung gehört nicht zu dieser Template-Version.");
  const resolution = resolveTemplateParameters(
    version.template,
    order.parameters,
    context,
  );
  return {
    order,
    resolution: {
      ...resolution,
      settings: resolveApplicationAccessProfile(
        version.template.accessProfile,
        resolution.settings,
        context?.verifiedStackitEmail,
      ),
    },
  };
}

/** Execution support is bound to the published source, never inferred from editor coverage. */
export function applicationPlanScopeIssues(
  template: Pick<
    PublishedProjectTemplate["template"],
    "kind" | "namespaceServices" | "accessProfile"
  >,
  settings: Record<string, unknown>,
  acceleratorRevision: string,
): string[] {
  const issues: string[] = [];
  if (
    (template.accessProfile || settings.automation_role !== undefined) &&
    ![
      "08ac257de1548c8ec5e83dae1a79373711c3d644",
      "c83f3d910ab20131d1cba898023317c0e818843b",
      "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a",
      applicationExecutionCurrentRevision,
    ].includes(acceleratorRevision)
  )
    issues.push(
      "Dieses Rechteprofil benötigt eine neue Template-Version mit der aktuellen Runner-Quelle.",
    );
  if (
    settings.git !== undefined &&
    acceleratorRevision !== "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a" &&
    acceleratorRevision !== applicationExecutionCurrentRevision
  )
    issues.push(
      "Projekt-Git benötigt eine neue Template-Version mit der aktuellen Runner-Quelle.",
    );
  if (template.kind === "sandbox")
    issues.push("Sandbox-Bestellungen sind noch nicht ausführbar.");
  if (template.namespaceServices !== undefined)
    issues.push(namespaceUnavailable);
  if (
    acceleratorRevision !== "9e7fb46c329aca32e878ce1f0ea3b944ea240354" &&
    acceleratorRevision !== "1ed855609d4dcbfded6759c7c8b4fabf7bd6725d" &&
    acceleratorRevision !== "08ac257de1548c8ec5e83dae1a79373711c3d644" &&
    acceleratorRevision !== "2b581f23dd40ccd4425e5e9efd93fb2c44cc8f8a" &&
    acceleratorRevision !== applicationExecutionCurrentRevision &&
    (template.kind !== "public" || settings.network_enabled !== true)
  )
    issues.push(
      "Diese ältere Template-Version unterstützt nur Public-Projekte mit lokalem Netz. Für Corporate-Projekte oder Public-Projekte ohne Netz eine neue Version mit der aktuellen Runner-Revision veröffentlichen.",
    );
  return issues;
}
