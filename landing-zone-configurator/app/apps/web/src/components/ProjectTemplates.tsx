import {
  addNamedProjectTemplate,
  assessCommonConfiguration,
  type CommonConfiguration,
  commonNetworkAreas,
  commonProjects,
  compileCommonConfiguration,
  type InputType,
  inputDefinition,
  objectValue,
  projectTemplates,
  removeProjectTemplate,
  templateFromProject,
  textValue,
  updateProjectTemplate,
  type Values,
} from "@lzc/domain";
import { useState } from "react";
import { t } from "../i18n";
import type { Session } from "./Account";
import { ApplicationAccessProfile } from "./ApplicationAccessProfile";
import { InitialProjectOwnerOptions } from "./InitialProjectOwner";
import { projectTemplateSummary } from "./project-template-summary";
import { StructuredField } from "./StructuredField";
import { TemplateEditorTabs } from "./TemplateEditorTabs";
import { TemplateGovernance } from "./TemplateGovernance";
import {
  TemplateParameters,
  templateObservabilityConfigurable,
} from "./TemplateParameters";

export function ProjectTemplates({
  draft,
  session = null,
  savedConfigurationId = null,
  onChange,
  selectedTemplateId,
  onSelectTemplate,
}: {
  draft: CommonConfiguration;
  session?: Session | null;
  savedConfigurationId?: string | null;
  onChange: (draft: CommonConfiguration) => void;
  selectedTemplateId: string | null;
  onSelectTemplate: (id: string) => void;
}) {
  const [kind, setKind] = useState<"public" | "corporate" | "sandbox">(
    "public",
  );
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const areas = commonNetworkAreas(draft);
  const values = compileCommonConfiguration(draft);
  const templates = projectTemplates(draft);
  const projects = commonProjects(draft);
  const [sourceId, setSourceId] = useState("");
  const source = projects.find((project) => project.id === sourceId);
  const { findings, namespaceRoutes } = assessCommonConfiguration(draft);
  const perform = (action: () => CommonConfiguration) => {
    try {
      const next = action();
      onChange(next);
      setError("");
      return next;
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Das Application Landing Zone Template konnte nicht geändert werden.",
      );
    }
  };
  return (
    <InitialProjectOwnerOptions
      session={session}
      organizationId={
        typeof values.organization_id === "string" ? values.organization_id : ""
      }
      configurationId={savedConfigurationId ?? ""}
    >
      <p>
        {t(
          "Als Platform Engineer definierst du hier Vorlagen für spätere Anwendungsprojekte. Application Owner wählen ein veröffentlichtes Application Landing Zone Template und geben bei der Bestellung den Projektnamen an; die verantwortliche Person muss aus ihrer verifizierten STACKIT-Identität kommen.",
        )}
      </p>
      <p className="info-banner template-info">
        <strong>{t("Application Landing Zone Template-Entwürfe")}</strong>{" "}
        {t(
          "werden mit dieser Konfiguration gespeichert. Nach der Veröffentlichung können Application Owner die Vorlagen bestellen.",
        )}
      </p>
      {projects.length > 0 && (
        <details className="info-banner">
          <summary>{t("Vorlage aus vorhandenem Projekt erstellen")}</summary>
          <p>
            {t(
              "Übernimm die Dienste und Netzwerkeinstellungen eines Projekts. Das Original bleibt direkt verwaltet. Prüfe die Zugriffsrechte der Vorlage vor der Veröffentlichung.",
            )}
          </p>
          <div className="field">
            <label htmlFor="source-project">{t("Quellprojekt")}</label>
            <select
              id="source-project"
              value={source?.id ?? ""}
              onChange={(event) => setSourceId(event.target.value)}
            >
              <option value="">{t("Projekt auswählen")}</option>
              {projects.map((project, index) => (
                <option key={project.id} value={project.id}>
                  {textValue(project.settings.project_name) ||
                    project.key ||
                    t("Sandbox")}{" "}
                  · {project.key ?? index + 1} · {project.region}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="button secondary"
            disabled={!source}
            onClick={() => {
              if (!source) return;
              const created = perform(() =>
                templateFromProject(draft, source.id),
              )?.projectTemplates?.at(-1);
              if (created) {
                onSelectTemplate(created.id);
                setSourceId("");
              }
            }}
          >
            {t("Vorlage erstellen")}
          </button>
        </details>
      )}
      {error && (
        <p role="alert" className="validation-box">
          {t(error)}
        </p>
      )}
      <section
        className="template-overview"
        aria-label={t("Template-Übersicht")}
      >
        <h3>
          {t("Template-Übersicht")}{" "}
          <span className="muted">({templates.length})</span>
        </h3>
        <p className="field-hint">
          {t("Wähle ein Template aus, um seine Einstellungen zu bearbeiten.")}
        </p>
        {templates.length ? (
          <div className="template-overview-grid">
            {templates.map((template) => {
              const summary = projectTemplateSummary(template, values);
              return (
                <button
                  type="button"
                  key={template.id}
                  className={`template-choice${selectedTemplateId === template.id ? " selected" : ""}`}
                  aria-pressed={selectedTemplateId === template.id}
                  aria-controls="project-template-details"
                  aria-label={`${t("Template auswählen:")} ${summary.name} (${template.key})`}
                  onClick={() => onSelectTemplate(template.id)}
                >
                  <span className="template-choice-meta">
                    {summary.kind} · {template.region}
                  </span>
                  <strong>{summary.name}</strong>
                  <code>{template.key}</code>
                  <span>
                    {t("Zielordner:")} {summary.folder}
                  </span>
                  <span>{summary.network}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="muted">
            {t("Noch keine Application Landing Zone Templates definiert.")}
          </p>
        )}
      </section>
      {templates
        .filter((template) => template.id === selectedTemplateId)
        .map((template) => {
          const prefix = `project-template-${template.id}`;
          const summary = projectTemplateSummary(template, values);
          const settings = template.settings;
          const collection = inputDefinition(
            template.kind === "sandbox" ? "sandboxes" : "landing_zones",
          ).type;
          if (typeof collection === "string") return null;
          const route = namespaceRoutes.find(
            (r) =>
              r.path === `projectTemplates.${template.key}.namespaceServices`,
          );
          const patchSettings = (patch: Values) =>
            perform(() =>
              updateProjectTemplate(draft, template.id, {
                settings: { ...settings, ...patch },
              }),
            );
          return (
            <section
              className="project-card template-details"
              id="project-template-details"
              key={template.id}
              aria-label={`${t("Template bearbeiten:")} ${summary.name}`}
            >
              <p className="template-choice-meta">
                {t("Ausgewähltes Template")}
              </p>
              <h3>{summary.name}</h3>
              <p className="muted">
                {t("Entwurf ·")} {summary.kind} · {template.region}{" "}
                {t("· Zielordner:")} {summary.folder}
              </p>
              <p className="field-hint">{summary.network}</p>
              {findings
                .filter(
                  (f) =>
                    f.path ===
                    `projectTemplates.${template.key}.namespaceServices`,
                )
                .map((f) => (
                  <p
                    key={f.code}
                    className={
                      f.severity === "error" ? "validation-box" : "info-banner"
                    }
                  >
                    {t(f.message)}
                  </p>
                ))}
              <TemplateEditorTabs
                prefix={prefix}
                sections={[
                  {
                    id: "general",
                    label: "Grundlagen",
                    content: (
                      <>
                        <p className="field-hint">
                          {t("Template-Kennung:")} {template.key}
                          {t(
                            ". Dies ist keine Projektkennung; jedes spätere Projekt erhält eine eigene Identität.",
                          )}
                        </p>
                        <div className="form-grid">
                          <div className="field">
                            <label htmlFor={`${prefix}-name`}>
                              {t("Name des Templates")}
                            </label>
                            <input
                              id={`${prefix}-name`}
                              value={template.name}
                              onChange={(event) =>
                                perform(() =>
                                  updateProjectTemplate(draft, template.id, {
                                    name: event.target.value,
                                  }),
                                )
                              }
                            />
                          </div>
                          <div className="field">
                            <label htmlFor={`${prefix}-region`}>
                              {t("Region")}
                            </label>
                            <select
                              id={`${prefix}-region`}
                              value={template.region}
                              onChange={(event) =>
                                perform(() =>
                                  updateProjectTemplate(draft, template.id, {
                                    region: event.target.value as
                                      | "eu01"
                                      | "eu02",
                                  }),
                                )
                              }
                            >
                              <option value="eu01">eu01</option>
                              <option value="eu02">eu02</option>
                            </select>
                            <p className="field-hint">
                              {t("Für spätere Instanzen fest vorgegeben.")}
                            </p>
                          </div>
                          {template.kind === "corporate" && (
                            <div className="field">
                              <label htmlFor={`${prefix}-sna`}>
                                {t("STACKIT Network Area (SNA)")}
                              </label>
                              <select
                                id={`${prefix}-sna`}
                                value={
                                  textValue(settings.network_area_key) ||
                                  "default"
                                }
                                onChange={(event) =>
                                  patchSettings({
                                    network_area_key: event.target.value,
                                  })
                                }
                              >
                                {!areas.some(
                                  (area) =>
                                    area.region === template.region &&
                                    area.key ===
                                      (textValue(settings.network_area_key) ||
                                        "default"),
                                ) && (
                                  <option
                                    value={
                                      textValue(settings.network_area_key) ||
                                      "default"
                                    }
                                  >
                                    {t("Bitte eine vorhandene SNA auswählen")}
                                  </option>
                                )}
                                {areas
                                  .filter(
                                    (area) => area.region === template.region,
                                  )
                                  .map((area) => (
                                    <option key={area.id} value={area.key}>
                                      {textValue(area.settings.name) ||
                                        area.key}{" "}
                                      · {area.region}
                                    </option>
                                  ))}
                              </select>
                              <p className="field-hint">
                                {t(
                                  "Die SNA wird im Bereich Netzwerk definiert und hier referenziert.",
                                )}
                              </p>
                            </div>
                          )}
                          {template.kind === "public" && (
                            <div className="field">
                              <label
                                className="check"
                                htmlFor={`${prefix}-network`}
                              >
                                <input
                                  id={`${prefix}-network`}
                                  type="checkbox"
                                  checked={settings.network_enabled === true}
                                  onChange={(event) =>
                                    patchSettings({
                                      network_enabled: event.target.checked,
                                    })
                                  }
                                />
                                {t("Lokales Projektnetz anlegen")}
                              </label>
                            </div>
                          )}
                          {(template.kind === "corporate" ||
                            (template.kind === "public" &&
                              settings.network_enabled === true)) && (
                            <div className="field">
                              <label htmlFor={`${prefix}-network-prefix`}>
                                {t("Netzgröße (IPv4-Präfixlänge)")}
                              </label>
                              <input
                                id={`${prefix}-network-prefix`}
                                aria-describedby={`${prefix}-network-prefix-hint`}
                                type="number"
                                step="1"
                                placeholder={t("Automatisch")}
                                value={
                                  typeof settings.network_prefix_length ===
                                  "number"
                                    ? settings.network_prefix_length
                                    : ""
                                }
                                onChange={(event) =>
                                  patchSettings({
                                    network_prefix_length:
                                      event.target.value === ""
                                        ? null
                                        : Number(event.target.value),
                                  })
                                }
                              />
                              <p
                                id={`${prefix}-network-prefix-hint`}
                                className="field-hint"
                              >
                                {t(
                                  "Bestimmt die Größe des IPv4-Adressbereichs: /24 umfasst 256 Adressen, /25 umfasst 128, /26 umfasst 64. Je höher die Zahl, desto kleiner das Netz. Nicht alle Adressen stehen für VMs zur Verfügung. Leer lassen für Automatisch: Corporate übernimmt die Standardgröße der angebundenen SNA, Public die Vorgabe von STACKIT.",
                                )}
                              </p>
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => {
                            if (
                              window.confirm(
                                t(
                                  "Diesen Template-Entwurf entfernen? Es werden keine Cloud-Projekte gelöscht.",
                                ),
                              )
                            )
                              perform(() =>
                                removeProjectTemplate(draft, template.id),
                              );
                          }}
                        >
                          {t("Template entfernen")}
                        </button>
                      </>
                    ),
                  },
                  ...(template.kind === "sandbox"
                    ? []
                    : [
                        {
                          id: "services",
                          label: "Dienste und Bestellparameter",
                          content: (
                            <TemplateParameters
                              template={template}
                              onChange={(patch) =>
                                perform(() =>
                                  updateProjectTemplate(
                                    draft,
                                    template.id,
                                    patch,
                                  ),
                                )
                              }
                            />
                          ),
                        },
                        {
                          id: "access",
                          label: "Berechtigungen",
                          content: (
                            <ApplicationAccessProfile
                              template={template}
                              onChange={(patch) =>
                                perform(() =>
                                  updateProjectTemplate(
                                    draft,
                                    template.id,
                                    patch,
                                  ),
                                )
                              }
                            />
                          ),
                        },
                      ]),
                  {
                    id: "governance",
                    label: "Budget und Laufzeit",
                    content: (
                      <TemplateGovernance
                        key={template.id}
                        policy={template.governancePolicy}
                        onChange={(governancePolicy) => {
                          perform(() =>
                            updateProjectTemplate(draft, template.id, {
                              governancePolicy,
                            }),
                          );
                        }}
                      />
                    ),
                  },
                  {
                    id: "advanced",
                    label: "Erweiterte Einstellungen",
                    content: (
                      <>
                        {template.kind === "sandbox" && (
                          <p>
                            {t(
                              "Sandbox-Einstellungen bleiben vorerst fest vorgegeben. Ihre Parameter müssen gesondert gegen das Sandbox-Modul qualifiziert werden.",
                            )}
                          </p>
                        )}

                        <StructuredField
                          name="project-template-settings"
                          hideInactiveDetails
                          title={t("Projektdienste und Rechte")}
                          type={collection[1] as InputType}
                          value={settings}
                          omit={[
                            ...(template.accessProfile
                              ? [
                                  "automation_role",
                                  "custom_roles",
                                  "role_assignments",
                                ]
                              : []),
                            "project_name",
                            "project_code",
                            "owner_email",
                            "project_owner_email",
                            "corporate",
                            "region",
                            "network_area_key",
                            "secretsmanager_enabled",
                            ...(template.kind !== "sandbox"
                              ? [
                                  "env",
                                  "observability",
                                  "git",
                                  "network_enabled",
                                  "network_prefix_length",
                                ]
                              : []),
                          ]}
                          regionContext={template.region}
                          onChange={(value) =>
                            perform(() =>
                              updateProjectTemplate(draft, template.id, {
                                settings: objectValue(value),
                              }),
                            )
                          }
                        />
                        {template.kind !== "sandbox" &&
                          templateObservabilityConfigurable(template) && (
                            <StructuredField
                              name="observability-name"
                              title={t(
                                "Fester Name der Observability-Instanz (optional)",
                              )}
                              type="string"
                              optional
                              value={objectValue(settings.observability).name}
                              onChange={(value) =>
                                patchSettings({
                                  observability: {
                                    ...objectValue(settings.observability),
                                    name: value ?? null,
                                  },
                                })
                              }
                            />
                          )}
                        {template.kind !== "sandbox" && (
                          <>
                            <label className="check">
                              <input
                                type="checkbox"
                                checked={!!template.platformNamespace}
                                disabled={
                                  template.namespaceServices !== undefined
                                }
                                onChange={(e) => {
                                  const enabled = e.currentTarget.checked;
                                  perform(() =>
                                    updateProjectTemplate(draft, template.id, {
                                      platformNamespace: enabled,
                                    }),
                                  );
                                }}
                              />
                              {t(
                                "Eigenen Namespace im Plattform-Cluster bestellen",
                              )}
                            </label>
                            {template.platformNamespace && (
                              <p>
                                {t(
                                  "Nach dem Projekt-Apply wird ein eigener Namespace angelegt. Bei bestätigter Identitätszuordnung erhält der Besteller dort Leserechte.",
                                )}
                              </p>
                            )}
                            <label className="check">
                              <input
                                type="checkbox"
                                disabled={!!template.platformNamespace}
                                checked={
                                  template.namespaceServices !== undefined
                                }
                                onChange={(event) => {
                                  const enabled = event.currentTarget.checked;
                                  perform(() =>
                                    updateProjectTemplate(draft, template.id, {
                                      namespaceServices: enabled ? {} : null,
                                    }),
                                  );
                                }}
                              />
                              {t(
                                "Erweiterte Namespace-Dienste für den OpenTofu-Export",
                              )}
                            </label>
                          </>
                        )}
                        {(template.platformNamespace ||
                          template.namespaceServices !== undefined) && (
                          <>
                            {route && (
                              <p className="field-hint">
                                <strong>{route.cluster}</strong> ·{" "}
                                {route.region} ·{" "}
                                {route.scope === "SNA"
                                  ? t(
                                      "Private Kubernetes-API über einen Runner in derselben SNA",
                                    )
                                  : t(
                                      "Öffentliche Kubernetes-API ohne privaten Runner",
                                    )}
                              </p>
                            )}
                            {!template.platformNamespace && (
                              <>
                                <p className="info-banner">
                                  {t(
                                    "Du kannst Namespace-Dienste im Entwurf konfigurieren. Die Veröffentlichung und Bestellung solcher Vorlagen ist noch nicht verfügbar.",
                                  )}
                                </p>
                                <StructuredField
                                  name="namespaceServices"
                                  hideInactiveDetails
                                  title={t("Kubernetes-Namespace-Dienste")}
                                  type={
                                    (
                                      inputDefinition(
                                        "landing_zone_namespace_services",
                                      ).type as [string, InputType]
                                    )[1]
                                  }
                                  value={template.namespaceServices}
                                  regionContext={template.region}
                                  onChange={(value) =>
                                    perform(() =>
                                      updateProjectTemplate(
                                        draft,
                                        template.id,
                                        {
                                          namespaceServices: objectValue(value),
                                        },
                                      ),
                                    )
                                  }
                                />
                              </>
                            )}
                          </>
                        )}
                      </>
                    ),
                  },
                ]}
              />
            </section>
          );
        })}
      <section className="project-card">
        <h3>{t("Application Landing Zone Template hinzufügen")}</h3>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="new-template-kind">
              {t("Art des Application Landing Zone Templates")}
            </label>
            <select
              id="new-template-kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as typeof kind)}
            >
              <option value="public">{t("Public")}</option>
              <option value="corporate">{t("Corporate")}</option>
              <option value="sandbox">{t("Sandbox")}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="new-template-name">
              {t("Name der neuen Vorlage")}
            </label>
            <input
              id="new-template-name"
              value={name}
              maxLength={256}
              onChange={(event) => setName(event.target.value)}
            />
            <p className="field-hint">
              {t(
                "Die technische Kennung wird automatisch aus dem Namen erstellt.",
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            const next = perform(() =>
              addNamedProjectTemplate(draft, kind, name),
            );
            if (next) {
              const created = projectTemplates(next).find(
                (template) =>
                  !templates.some((entry) => entry.id === template.id),
              );
              if (!created) {
                setError(
                  "Das Application Landing Zone Template konnte nicht geändert werden.",
                );
                return;
              }
              onSelectTemplate(created.id);
              setName("");
            }
          }}
        >
          {t("Template hinzufügen")}
        </button>
      </section>
    </InitialProjectOwnerOptions>
  );
}
