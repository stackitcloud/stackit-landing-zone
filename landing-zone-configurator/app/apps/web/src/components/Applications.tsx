import {
  type ApplicationGovernancePolicy,
  type ApplicationInstance,
  type ApplicationRecoveryDiagnosis,
  applicationInstanceSchema,
  applicationInterruptedApplyReceiptSchema,
  applicationInterruptedPlanReceiptSchema,
  applicationOrderQuotaSchema,
  applicationPlanJobSchema,
  applicationPlanPreviewSchema,
  applicationRecoveryDiagnosisSchema,
  applicationRecoveryReplanCheckSchema,
  applicationRecoveryReplanReceiptSchema,
  applicationRecoveryReviewSchema,
  applicationRecoveryReviewViewSchema,
  applicationRunnerStartCheckReceiptSchema,
  appliedPlatformSourceSchema,
} from "@lzc/contracts";
import {
  applicationPlanScopeIssues,
  type CommonConfiguration,
  type JsonValue,
  objectValue,
  type PublishedProjectTemplate,
  platformContractSchema,
  projectTemplates,
  publishedProjectTemplateSchema,
  resolveApplicationOrder,
  templateParameterFields,
} from "@lzc/domain";
import {
  Archive,
  ClipboardCheck,
  Eye,
  FileSearch,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { z } from "zod";
import {
  currentLanguage,
  type FormattedMessage,
  formatMessage,
  t,
} from "../i18n";
import { readPlanOutput } from "../plan-output";
import type { Session } from "./Account";
import { ApplicationExecutionLifecycle } from "./ApplicationExecutionLifecycle";
import { ApplicationGovernance } from "./ApplicationGovernance";
import { applicationGroupsSchema } from "./ApplicationGroups";
import { ApplicationOrderQuota } from "./ApplicationOrderQuota";
import { ApplicationOrderUpdates } from "./ApplicationOrderUpdates";
import { ApplicationPlatformUpgradePublication } from "./ApplicationPlatformUpgradePublication";
import {
  ApplicationPublication,
  type PublicationPreview,
  publicationTargets,
} from "./ApplicationPublication";
import { ApplicationStateRecovery } from "./ApplicationStateRecovery";
import { ApplicationUpgradeApproval } from "./ApplicationUpgradeApproval";
import { ApplicationUpgradeProgress } from "./ApplicationUpgradeProgress";
import { ApplicationUpgradePublication } from "./ApplicationUpgradePublication";
import { Credentials } from "./Credentials";
import { OutputConsole } from "./OutputConsole";
import {
  approvedContractSchema,
  PlatformContractDetails,
  platformContractLabel,
} from "./platform-contract-label";
import { RetirementPanel } from "./Retirements";
import { templateObservabilityConfigurable } from "./TemplateParameters";

const errors: Record<string, string> = {
  namespace_target_unavailable:
    "Für diesen Namespace fehlen eine bestätigte Identität oder ein passender Runner am aktuellen Plattformziel.",
  application_governance_unavailable:
    "Budget- und Laufzeitregeln sind auf dieser Instanz noch nicht verfügbar. Kontaktiere den Betreiber.",
  application_lifetime_automation_not_configured:
    "Automatische Projektlöschung ist auf dieser Instanz noch nicht verfügbar. Wähle eine Benachrichtigung oder kontaktiere den Betreiber.",
  application_budget_growth_restricted:
    "Die Budget- oder Laufzeitgrenze erlaubt derzeit keine Erweiterung. Prüfe Budget und Laufzeit oder beantrage eine Erhöhung. Löschungen bleiben möglich.",
  application_lifetime_retirement_started:
    "Der Projektrückbau wurde bereits vorbereitet. Weitere Änderungen sind gesperrt.",
  application_governance_changed:
    "Budget oder Laufzeit wurden inzwischen geändert. Lade den aktuellen Stand erneut.",

  application_apply_retry_unavailable:
    "Dieser Apply kann noch nicht erneut versucht werden. Prüfe den Ausführungsstatus und den State-Abgleich.",
  application_apply_retry_checkpoint_required:
    "Die App konnte den fehlgeschlagenen Lauf noch nicht abschließend prüfen. Aktualisiere den Status und versuche es erneut.",
  application_apply_retry_state_changed:
    "Die State-Zuordnung hat sich geändert. Der erneute Versuch benötigt den ursprünglichen State; bitte den Platform Owner kontaktieren.",
  application_recovery_source_unavailable:
    "Die ursprüngliche Recovery-Quelle wurde zurückgezogen oder ihr geprüftes Paket fehlt. Ein Operator muss ein geprüftes kompatibles Recovery-Paket bereitstellen. Bestellung, State und Sperre bleiben erhalten; Upgrade und Apply sind bis zum Abgleich gesperrt.",
  application_execution_source_withdrawn:
    "Dieser Ausführungsstand wurde zurückgezogen. Prüfe den angebotenen Upgrade-Pfad für dieselbe Bestellung und denselben State.",
  application_audit_execution_upgrade_required:
    "Diese Audit-Anbindung benötigt den neuen Ausführungsstand. Übernimm den freigegebenen Plattform-Upgrade-Pfad oder aktualisiere zuerst unter Updates den technischen Ausführungsstand; Bestellung und State bleiben erhalten.",
  application_execution_package_unavailable:
    "Das gebundene Runner-Paket ist derzeit nicht verfügbar. Die Bestellung und ihr State bleiben erhalten. Prüfe die verfügbaren Ausführungsstände oder aktualisiere den Status.",
  application_execution_binding_changed:
    "Die Ausführungsbindung passt nicht mehr zum Prüfstand. Lade den Status erneut; Bestellung und State bleiben erhalten.",
  application_order_quota_exceeded:
    "Das Bestellkontingent dieses Arbeitsbereichs ist ausgeschöpft. Bestehende Bestellungen bleiben nutzbar. Bitte den Platform Owner kontaktieren.",
  application_order_quota_changed:
    "Das Bestellkontingent wurde zwischenzeitlich geändert. Bitte neu laden und erneut prüfen.",
  application_state_recovery_active:
    "Eine Recovery ist noch offen. Schließe zuerst den Abgleich dieser Bestellung ab.",
  application_state_recovery_changed:
    "Der Recovery-Prüfstand hat sich geändert. Bitte erneut laden und den Vorschlag neu prüfen.",
  application_state_recovery_unavailable:
    "Die geführte State-Recovery ist für diesen Fall noch nicht verfügbar.",
  application_state_recovery_access_denied:
    "Diese Recovery-Prüfung benötigt den zuständigen Platform Owner mit aktueller STACKIT-Anmeldung.",
  application_state_recovery_credential_changed:
    "Das gebundene Zugangsprofil ist nicht mehr unverändert verfügbar. Bitte den Platform Owner informieren.",
  application_state_recovery_dispatch_unknown:
    "Der Start des Recovery-Runners ist nicht eindeutig bestätigt. Bitte den Status prüfen; der Vorgang wird nicht erneut gestartet.",
  application_state_recovery_runner_active:
    "Der alte Runner ist noch aktiv oder sein Ende ist nicht nachgewiesen. Keine State-Reparatur möglich.",
  application_state_recovery_source_changed:
    "Die gebundene Quellrevision passt nicht zum verfügbaren Recovery-Runner.",
  application_apply_recovery_unavailable:
    "Dieser Apply kann nicht sicher als unterbrochen erfasst werden. Operator-Abgleich erforderlich.",
  application_apply_recovery_runner_active:
    "Der Runner ist noch aktiv oder sein Ende ist nicht nachgewiesen. Bitte später erneut prüfen.",
  application_apply_recovery_runner_unavailable:
    "Der Zustand des Runners konnte nicht eindeutig geprüft werden. Bitte später erneut prüfen.",
  application_apply_recovery_changed:
    "Der Prüfstand hat sich geändert. Bitte den Prüfkontext neu laden.",
  application_plan_recovery_unavailable:
    "Dieser Plan kann nicht sicher abgeschlossen werden. Operator-Abgleich erforderlich.",
  application_plan_recovery_runner_active:
    "Der Runner ist noch aktiv oder sein Ende ist nicht nachgewiesen. Bitte später erneut prüfen.",
  application_plan_recovery_runner_unavailable:
    "Der Zustand des Runners konnte nicht eindeutig geprüft werden. Bitte später erneut prüfen.",
  state_backend_already_managed:
    "Dieser S3-State-Pfad ist bereits einer anderen verwalteten Landing Zone zugeordnet. Wähle einen eigenen State-Pfad.",
  state_backend_binding_invalid:
    "Die State-Zuordnung ist ungültig. Prüfe das ausgewählte Backend.",
  application_plan_recovery_state_locked:
    "Der Application-State ist gesperrt. Keine Freigabe möglich; die Sperre wird nicht verändert.",
  application_plan_recovery_state_invalid:
    "Der State passt nicht eindeutig zu dieser Bestellung oder enthält ersetzte Instanzen. Operator-Abgleich erforderlich.",
  application_plan_recovery_state_unavailable:
    "Der gebundene Application-State konnte nicht sicher gelesen werden. Operator-Abgleich erforderlich.",
  application_plan_recovery_changed:
    "Der Prüfstand hat sich geändert. Bitte den Prüfkontext neu laden.",
  application_recovery_fresh_plan_required:
    "Nach der Checkpoint-Prüfung ist ein neuer Plan erforderlich. Bitte dieselbe Bestellung neu planen und den neuen Plan prüfen.",
  application_recovery_replan_changed:
    "Der Ausführungsstatus hat sich geändert. Bitte aktualisieren und erneut prüfen.",
  application_recovery_replan_unavailable:
    "Dieser Apply ist noch nicht für einen neuen Plan freigebbar. Ausführung, Berechtigungen und Recovery-State müssen vom Platform Owner geprüft werden.",
  application_recovery_replan_state_locked:
    "Der Application-State ist gesperrt. Keine Freigabe möglich; die Sperre wird nicht verändert.",
  application_recovery_replan_state_invalid:
    "Der State passt nicht eindeutig zu dieser Bestellung oder enthält ersetzte Instanzen. Operator-Abgleich erforderlich.",
  application_recovery_replan_state_unavailable:
    "Der gebundene Application-State konnte nicht sicher gelesen werden. Bitte den Platform Owner kontaktieren.",
  application_recovery_review_changed:
    "Der Prüfstand hat sich geändert. Bitte den Prüfkontext neu laden.",
  application_recovery_review_unavailable:
    "Die Recovery-Prüfung ist derzeit nicht verfügbar.",
  application_maintenance_disabled:
    "Destroy und Drift sind auf diesem Server nicht aktiviert.",
  application_drift_read_only:
    "Eine Drift-Prüfung kann nicht angewendet werden.",
  application_destroy_plan_invalid:
    "Der Destroy-Plan enthält andere Aktionen als Löschungen und kann nicht ausgeführt werden.",
  application_destroy_confirmation_required:
    "Bitte das Löschen für diese Application Landing Zone ausdrücklich bestätigen.",
  application_destroy_confirmation_invalid:
    "Die Löschbestätigung passt nicht zu diesem Plan.",
  application_order_archive_unavailable:
    "Nur abgeschlossene fehlgeschlagene Bereitstellungen oder erfolgreich gelöschte Application Landing Zones können archiviert werden.",
  application_output_unavailable:
    "Die Ausführungslogs sind derzeit nicht verfügbar.",
  application_apply_plan_unavailable:
    "Dieser Plan ist nicht mehr ausführbar. Bitte einen neuen Cloud-Plan starten.",
  application_apply_package_changed:
    "Das Runner-Paket passt nicht mehr zum gespeicherten Plan. Bitte einen neuen Cloud-Plan starten.",
  application_plan_artifact_invalid:
    "Die gespeicherte Plan-Datei passt nicht zur geprüften Bestellung.",
  application_apply_disabled:
    "Application-Apply ist auf diesem Server nicht aktiviert.",
  application_preview_unavailable:
    "Die Ressourcen-Vorschau ist auf diesem Server nicht verfügbar.",
  application_execution_unavailable:
    "Die Plattform-Ausführungsberechtigung ist nicht mehr gültig. Bitte den Platform Owner kontaktieren.",
  application_execution_window_too_short:
    "Die vorbereitete Ausführungsfreigabe läuft zu bald ab. Bitte einen neuen Cloud-Plan vorbereiten.",
  application_execution_binding_conflict:
    "Für diesen Plattformvertrag ist bereits ein anderes State Backend hinterlegt. Die bestehende Ausführungsberechtigung muss zuerst widerrufen werden.",
  application_order_deleted:
    "Diese Bestellung wurde gelöscht. Bitte die Bestellungen aktualisieren.",
  application_order_execution_started:
    "Diese Bestellung kann nicht gelöscht werden, weil ihre Ausführung bereits begonnen hat.",
  application_deletions_unavailable:
    "Bestellungen können auf diesem Server noch nicht gelöscht werden.",
  application_runner_revision_required:
    "Das gebundene Runner-Paket dieser Bestellung ist derzeit nicht verfügbar. Prüfe den Ausführungsstand und den angebotenen Upgrade-Pfad für dieselbe Bestellung; ihr State bleibt erhalten.",
  application_job_identity_unavailable:
    "Der STACKIT-Nachweis für diesen Plan ist abgelaufen. Bitte erneut mit STACKIT anmelden.",
  application_dispatch_disabled:
    "Der Application-Plan-Runner ist nicht aktiviert.",
  application_runner_start_active:
    "Der Runner ist noch aktiv oder sein Ende ist nicht sicher nachgewiesen. Es wurde nichts geändert.",
  application_runner_start_unavailable:
    "Der Runner-Status konnte nicht sicher geprüft werden. Bitte später erneut prüfen.",
  application_runner_start_unavailable_or_claimed:
    "Die Ausführung wurde bereits begonnen oder kann nicht als Startfehler abgeschlossen werden. Nutze bei einem unterbrochenen Apply die Recovery-Prüfung.",
  application_runner_start_changed:
    "Der Ausführungsstand hat sich geändert. Bitte den Status neu laden.",
  application_dispatch_failed:
    "Der Application-Plan konnte nicht gestartet werden.",
  application_jobs_unavailable:
    "Application-Plan-Jobs sind auf diesem Server nicht verfügbar.",
  application_backend_binding_conflict:
    "Für diesen Plan ist bereits ein anderes State-Backend freigegeben.",
  application_instance_running:
    "Für diese Bestellung läuft bereits ein Plan oder eine Klärung ist erforderlich.",
  application_dispatch_grant_consumed:
    "Diese Plan-Freigabe wurde bereits verwendet. Bitte den Status aktualisieren.",
  application_job_grant_unavailable:
    "Die Plan-Freigabe ist nicht mehr gültig. Bitte einen neuen Plan vorbereiten.",
  application_order_decision_conflict:
    "Die Bestellung wurde bereits anders entschieden. Bitte die Bestellungen aktualisieren.",
  application_approval_not_required:
    "Diese Bestellung benötigt keine Freigabe.",
  application_order_not_approved:
    "Die Bestellung ist noch nicht freigegeben oder wurde abgelehnt.",
  application_decisions_unavailable:
    "Bestellentscheidungen sind auf diesem Server noch nicht verfügbar.",
  authentication_required: "Bitte erneut anmelden.",
  application_access_denied:
    "Deine aktuelle Mitgliedschaft erlaubt diesen Zugriff nicht.",
  invalid_request_origin_or_csrf:
    "Der Arbeitsbereich oder die Sitzung wurde geändert. Bitte neu laden.",
  application_initial_owner_conflict:
    "Du bist in dieser Vorlage selbst als zentraler Projekt-Owner festgelegt. Für granulare Bestellerrechte muss der Platform Owner eine andere zentrale Identität in einer neuen Template-Version auswählen. Es wurde kein Plan oder Apply gestartet.",
  unknown_application_permissions:
    "Das Rechteprofil enthält unbekannte Projektberechtigungen. Lade die STACKIT-Produktoptionen neu und prüfe die Auswahl vor der Veröffentlichung.",
  invalid_application_request:
    "Das Template oder die Bestellung ist ungültig. Prüfe die freigegebenen Bestellwerte.",
  template_version_not_found:
    "Diese Template-Version ist in deinem Arbeitsbereich nicht verfügbar.",
  retirement_admission_closed:
    "Diese Landing Zone wird stillgelegt. Neue Bestellungen, Erweiterungen und alte Ausführungsfreigaben sind gesperrt. Prüfe den Rückbaustatus.",
  template_version_retired: "Diese Template-Version wurde stillgelegt.",
  template_version_in_use:
    "Diese Template-Version wurde bereits bestellt und kann nicht gelöscht werden.",
  template_version_not_retired:
    "Lege diese Template-Version vor dem Löschen still.",
  template_retirement_failed:
    "Die Template-Version konnte nicht stillgelegt werden.",
  idempotency_conflict:
    "Dieser Bestellschlüssel gehört zu einer anderen Bestellung. Bitte den Bestellentwurf neu öffnen.",
  verified_platform_organization_required:
    "Bitte mit STACKIT anmelden und die Organisation dieses Tenants prüfen, bevor du einen Plattformvertrag freigibst.",
  application_technical_access_unavailable:
    "Der technische STACKIT-Zugang ist auf diesem Server noch nicht angebunden.",
  application_credential_required:
    "Bitte einen gespeicherten technischen STACKIT-Zugang auswählen.",
  application_technical_access_failed:
    "Der gespeicherte Service Account konnte für diese Organisation nicht bestätigt werden.",
  platform_contract_not_found:
    "Der Plattformvertrag ist in diesem Arbeitsbereich nicht verfügbar.",
  invalid_application_target:
    "Das Plattformziel passt nicht zur Projektart und Region des Templates.",
  application_platform_contract_required:
    "Diese Template-Version benötigt einen freigegebenen Plattformvertrag.",
  application_platform_source_unavailable:
    "Die angewendete Plattform ist nicht mehr aktuell oder der Organisationsnachweis ist abgelaufen.",
  application_platform_source_changed:
    "Die Plattformquelle hat sich geändert. Bitte erneut prüfen.",
  verified_application_identity_required:
    "Bitte mit STACKIT für die Organisation dieses Tenants erneut anmelden.",
  application_order_identity_completion_unavailable:
    "Diese Bestellung hat bereits Freigaben oder Ausführungsnachweise. Die fehlende Bestellerbindung kann nicht automatisch ergänzt werden. Bitte vom Platform Owner prüfen lassen.",
  application_owner_identity_changed:
    "Die verifizierte STACKIT-Identität passt nicht zur bestehenden Bestellerbindung. Melde dich mit der ursprünglich verwendeten Identität an; vorhandene Ausführungsnachweise bleiben erhalten.",
  application_policy_mismatch:
    "Die Bereitstellungsrichtlinie dieser Bestellung stimmt nicht mit der veröffentlichten Version überein.",
  application_parameters_not_qualified:
    "Die Bestellparameter sind noch nicht vollständig qualifiziert.",
  application_plan_scope_not_supported:
    "Diese Template-Version enthält noch nicht unterstützte Dienste oder verwendet eine ältere Runner-Revision. Die Hinweise im Katalog zeigen die fehlenden Voraussetzungen.",
  application_instance_not_found:
    "Diese eigene Bestellung ist in diesem Arbeitsbereich nicht verfügbar.",
};

const applicationResourceNames: Record<string, string> = {
  stackit_resourcemanager_project: "Projekt",
  stackit_network: "Netzwerk",
  stackit_authorization_project_role_assignment: "Projektberechtigung",
  stackit_authorization_project_custom_role: "Projektrolle",
  stackit_service_account: "Service Account",
  stackit_service_account_key: "Service-Account-Schlüssel",
  stackit_secretsmanager_instance: "Secrets Manager",
  stackit_observability_instance: "Observability",
  stackit_objectstorage_bucket: "Object-Storage-Bucket",
  stackit_objectstorage_credentials_group: "Object-Storage-Zugangsgruppe",
  stackit_objectstorage_credential: "Object-Storage-Zugang",
  stackit_dns_zone: "DNS-Zone",
  stackit_routing_table: "Routing-Tabelle",
  stackit_routing_table_route: "Route",
  terraform_data: "Plattformbindung",
  stackit_telemetrylink: "Audit-Anbindung",
  stackit_telemetryrouter_access_token: "Audit-Ingestion-Zugang",
  time_rotating: "Schlüsselrotation",
};

const appliedPlatformsSchema = z.object({
  platforms: z
    .array(
      z.object({
        id: z.uuid(),
        stateKey: appliedPlatformSourceSchema.shape.stateKey,
        stateVersion: z.string().regex(/^[1-9][0-9]*$/),
        organizationId: z.uuid(),
        finishedAt: z.iso.datetime(),
        configurationName: z.string().min(1).max(256).default("Plattform"),
        configurationId: z.string().nullable().optional(),
        configurationRevision: z.string().max(128).nullable().optional(),
      }),
    )
    .max(100),
});
const appliedPreviewSchema = z.object({
  document: platformContractSchema,
  source: appliedPlatformSourceSchema,
});
const contractImportSchema = platformContractSchema.omit({
  tenant_id: true,
  revision: true,
});
const planInputSchema = z.object({
  kind: z.literal("application-plan-input"),
  cloudPlanExecuted: z.literal(false),
  requiresExplicitApplyApproval: z.literal(true).optional(),
  blockers: z.array(z.string()),
  plan: z.object({
    entrypoint: z.literal("src/application"),
    acceleratorRevision: z.string().regex(/^[0-9a-f]{40}$/),
    stateKey: applicationInstanceSchema.shape.stateKey,
    requestedBy: z.uuid(),
    executionEnabled: z.literal(false),
    variables: z.record(z.string(), z.json()),
  }),
});

async function request(
  path: string,
  session: Session,
  body?: unknown,
  signal?: AbortSignal,
  method: "POST" | "DELETE" = "POST",
) {
  const response = await fetch(`/api/v1/applications/${path}`, {
    method: body === undefined ? "GET" : method,
    headers: {
      "x-lzc-tenant": session.tenant?.id ?? "",
      ...(body === undefined
        ? {}
        : {
            "content-type": "application/json",
            "x-lzc-csrf": session.csrfToken,
          }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(signal ? { signal } : {}),
  });
  if (
    response.status === 404 &&
    ["templates", "platform-contracts"].includes(path)
  )
    throw new Error(
      "Der Katalog für Application Landing Zones ist auf diesem Server noch nicht aktiviert.",
    );
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = z.object({ error: z.string() }).safeParse(payload);
    throw new Error(
      code.success
        ? (errors[code.data.error] ??
            "Der Application-Dienst ist derzeit nicht erreichbar.")
        : "Der Application-Dienst ist derzeit nicht erreichbar.",
    );
  }
  if (payload === null)
    throw new Error("Der Application-Dienst ist derzeit nicht erreichbar.");
  return payload;
}

type OrderView =
  | "configuration"
  | "updates"
  | "overview"
  | "plan"
  | "apply"
  | "history"
  | "destroy"
  | "drift";

function orderRoute() {
  const params = new URLSearchParams(window.location.search);
  const resource = params.get("resource");
  return {
    resource,
    tab:
      resource && params.get("tab") !== "landing-zones"
        ? "orders"
        : (params.get("tab") ??
          (/^#retirement-[a-f0-9-]{36}$/.test(window.location.hash)
            ? "retirement"
            : null)),
    view: ([
      "configuration",
      "overview",
      "plan",
      "apply",
      "updates",
      "history",
      "destroy",
      "drift",
    ].includes(params.get("section") ?? "")
      ? params.get("section")
      : "plan") as OrderView,
  };
}

function orderApproval(instance: ApplicationInstance) {
  return (
    instance.approval?.status ??
    (instance.deploymentPolicy === "direct" ? "not-required" : "pending")
  );
}

function OrderPortalLink({
  instance,
  session,
}: {
  instance: ApplicationInstance;
  session: Session;
}) {
  if (!instance.portalAvailable || !session.tenant?.id) return null;
  return (
    <a
      href={`/api/v1/applications/portal/${session.tenant.id}/${instance.id}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {t("Projekt im STACKIT Portal öffnen")}
    </a>
  );
}

function approvalLabel(instance: ApplicationInstance) {
  return {
    pending: "Freigabe ausstehend",
    approved: "Bestellung freigegeben",
    rejected: "Bestellung abgelehnt",
    "not-required": "Keine Bestellfreigabe erforderlich",
  }[orderApproval(instance)];
}

function OrderGovernanceSummary({
  policy,
}: {
  policy: ApplicationGovernancePolicy;
}) {
  const language = currentLanguage();
  const currency = new Intl.NumberFormat(language, {
    style: "currency",
    currency: policy.currency,
  });
  const lifetime = policy.lifetime;
  return (
    <section aria-label={t("Budget und Laufzeit")}>
      <h4>{t("Budget und Laufzeit")}</h4>
      <dl className="application-properties">
        {(["monthly", "yearly", "total"] as const).map((period) => {
          const budget = policy.budgets[period];
          if (!budget) return null;
          return (
            <Fragment key={period}>
              <dt>
                {t(
                  {
                    monthly: "Monatsbudget",
                    yearly: "Jahresbudget",
                    total: "Gesamtbudget",
                  }[period],
                )}
              </dt>
              <dd>
                {currency.format(budget.limitCents / 100)} ·{" "}
                {budget.action === "notify"
                  ? t("Bei Erreichen: Benachrichtigung")
                  : t("Bei Erreichen: keine Erweiterungen")}
              </dd>
            </Fragment>
          );
        })}
        {lifetime && (
          <>
            <dt>{t("Maximale Laufzeit")}</dt>
            <dd>
              {new Intl.NumberFormat(language, {
                style: "unit",
                unit: lifetime.durationHours % 24 === 0 ? "day" : "hour",
                unitDisplay: "long",
              }).format(
                lifetime.durationHours % 24 === 0
                  ? lifetime.durationHours / 24
                  : lifetime.durationHours,
              )}
              {" · "}
              {lifetime.action === "notify"
                ? t("Nach Ablauf: Benachrichtigung")
                : t("Nach Ablauf: Projekt vollständig löschen")}
              <p className="field-hint">
                {t("Die Laufzeit beginnt mit der ersten Projektanlage.")}
              </p>
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}

type OrderJob = z.infer<typeof applicationPlanJobSchema>;

function jobPhase(job: OrderJob) {
  return job.purpose === "standard" ? job.operation : job.purpose;
}

function jobLabel(job: OrderJob) {
  const phase = {
    plan: "Plan",
    apply: "Apply",
    destroy: "Destroy",
    drift: "Drift",
  }[jobPhase(job)];
  const status = {
    prepared: "Vorbereitet",
    reserved: "Reserviert",
    starting: "Startet",
    initializing: "Backend wird initialisiert",
    validating: "Terraform wird validiert",
    planning: "Läuft",
    applying: "Läuft",
    succeeded: "Erfolgreich",
    failed: "Fehlgeschlagen",
    reconciliation_required: "Abschluss prüfen",
  }[job.status];
  return t(phase) + " · " + t(status);
}

function nextOrderAction(instance: ApplicationInstance, job?: OrderJob) {
  if (orderApproval(instance) === "pending") return "Freigabe ansehen";
  if (job?.status === "failed") return "Fehler prüfen";
  if (job?.status === "reconciliation_required") return "Abschluss prüfen";
  if (job?.canApply) return "Plan prüfen";
  return "Details anzeigen";
}

function ApplicationOrderExecutionStatus({
  instance,
  session,
  active,
  available,
  onLatestJob,
  onOpen,
}: {
  instance: ApplicationInstance;
  session: Session;
  active: boolean;
  available: boolean;
  onLatestJob: (id: string, job?: OrderJob) => void;
  onOpen: (view: "plan" | "apply" | "destroy" | "drift") => void;
}) {
  const [execution, setExecution] = useState<{
    job?: z.infer<typeof applicationPlanJobSchema>;
    failed?: boolean;
  } | null>(null);
  useEffect(() => {
    if (!active || !available) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let polling = false;
    async function refresh() {
      try {
        const result = z
          .object({ jobs: z.array(applicationPlanJobSchema).max(50) })
          .parse(
            await request(
              `instances/${instance.id}/jobs`,
              session,
              undefined,
              controller.signal,
            ),
          );
        if (controller.signal.aborted) return;
        const job = result.jobs[0];
        setExecution(job ? { job } : {});
        onLatestJob(instance.id, job);
        polling = !!(
          job &&
          !["succeeded", "failed", "reconciliation_required"].includes(
            job.status,
          )
        );
      } catch {
        if (controller.signal.aborted) return;
        onLatestJob(instance.id);
        setExecution({ failed: true });
      }
      if (!controller.signal.aborted && polling)
        timer = window.setTimeout(() => void refresh(), 5000);
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [active, available, instance, session, onLatestJob]);
  if (!available || execution?.failed)
    return <span className="muted">{t("Status nicht verfügbar")}</span>;
  if (!execution)
    return <span className="muted">{t("Status wird geladen")}</span>;
  if (!execution.job)
    return <span className="muted">{t("Noch keine Ausführung")}</span>;
  const job = execution.job;
  const tone = ["failed", "reconciliation_required"].includes(job.status)
    ? "error"
    : job.status === "succeeded"
      ? "success"
      : "pending";
  return (
    <button
      type="button"
      className="application-order-status"
      data-tone={tone}
      title={t("Details anzeigen")}
      onClick={() => {
        onOpen(job.purpose === "standard" ? job.operation : job.purpose);
        window.requestAnimationFrame(() =>
          document
            .getElementById("application-order-details")
            ?.scrollIntoView({ block: "start" }),
        );
      }}
    >
      {jobLabel(job)}
    </button>
  );
}

function RecoveryDiagnosis({
  session,
  jobId,
}: {
  session: Session;
  jobId: string;
}) {
  const [diagnosis, setDiagnosis] =
    useState<ApplicationRecoveryDiagnosis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    setBusy(true);
    setError("");
    setDiagnosis(null);
    try {
      const result = applicationRecoveryDiagnosisSchema.parse(
        await request(`jobs/${jobId}/recovery-diagnosis`, session),
      );
      if (result.jobId !== jobId)
        throw new Error("Die Abgleichdiagnose ist derzeit nicht verfügbar.");
      setDiagnosis(result);
    } catch {
      setError("Die Abgleichdiagnose ist derzeit nicht verfügbar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label={t("Abgleichdiagnose")}>
      <button
        type="button"
        className="button secondary icon-button"
        aria-label={t("Abgleichdiagnose laden")}
        title={t("Abgleichdiagnose laden")}
        disabled={busy}
        onClick={() => void load()}
      >
        <FileSearch size={18} aria-hidden="true" />
      </button>
      {busy && <p role="status">{t("Diagnose wird geladen")}</p>}
      {error && <p role="alert">{t(error)}</p>}
      {diagnosis && (
        <>
          <h5>{t("Abgleichdiagnose")}</h5>
          <p>
            {t(
              {
                "not-dispatched": "Noch nicht an einen Runner übergeben",
                "in-progress": "Gespeicherter Laufstatus: in Bearbeitung",
                completed: "Abschlussmeldung gespeichert",
                "operator-review-required": "Operator-Abgleich erforderlich",
                "state-recovery-required":
                  "State-Wiederherstellung muss geprüft werden",
              }[diagnosis.assessment],
            )}
          </p>
          <p>{t("Runner-Lebendigkeit und Cloud-Zustand nicht geprüft.")}</p>
          <dl className="application-properties">
            <dt>{t("Runner-Paket")}</dt>
            <dd>{diagnosis.runnerPackageId ?? t("Nicht verfügbar")}</dd>
            <dt>{t("Quellrevision")}</dt>
            <dd>{diagnosis.acceleratorRevision}</dd>
            <dt>{t("Bindungs-Hash")}</dt>
            <dd>{diagnosis.bindingSha256}</dd>
            <dt>{t("State-Key")}</dt>
            <dd>{diagnosis.stateKey}</dd>
          </dl>
          <h5>{t("Angenommene Nachweise")}</h5>
          {diagnosis.evidence.length ? (
            diagnosis.evidence.map((record) => (
              <dl key={record.kind} className="application-properties">
                <dt>
                  {t(
                    {
                      artifact: "Planartefakt",
                      output: "Ausführungslogs",
                      recovery: "Recovery-State",
                    }[record.kind],
                  )}
                </dt>
                <dd>{record.sha256}</dd>
                <dt>{t("Erfasst am")}</dt>
                <dd>
                  {new Date(record.createdAt).toLocaleString(currentLanguage())}
                </dd>
              </dl>
            ))
          ) : (
            <p>{t("Keine angenommenen Nachweise gespeichert.")}</p>
          )}
        </>
      )}
    </section>
  );
}

function RecoveryReview({
  session,
  jobId,
  instanceId,
}: {
  session: Session;
  jobId: string;
  instanceId: string;
}) {
  const [context, setContext] = useState<z.infer<
    typeof applicationRecoveryReviewViewSchema
  > | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const windowLabels = {
    unexpired: "Zeitfenster noch offen",
    expired: "Zeitfenster abgelaufen",
    revoked: "Widerrufen",
  };
  async function load() {
    setBusy(true);
    setError("");
    setContext(null);
    setConfirmed(false);
    try {
      const current = applicationRecoveryReviewViewSchema.parse(
        await request(`jobs/${jobId}/recovery-review`, session),
      );
      if (current.jobId !== jobId || current.instanceId !== instanceId)
        throw new Error();
      setContext(current);
    } catch {
      setError("Die Recovery-Prüfung ist derzeit nicht verfügbar.");
    } finally {
      setBusy(false);
    }
  }
  async function record() {
    if (!context || !confirmed || context.review) return;
    setBusy(true);
    setError("");
    try {
      const review = applicationRecoveryReviewSchema.parse(
        await request(`jobs/${jobId}/recovery-review`, session, {
          instanceId,
          confirmReview: true,
          bindingSha256: context.bindingSha256,
          recoverySha256: context.recoverySha256,
        }),
      );
      if (
        review.jobId !== jobId ||
        review.bindingSha256 !== context.bindingSha256 ||
        review.recoverySha256 !== context.recoverySha256
      )
        throw new Error();
      setContext({ ...context, review });
      setConfirmed(false);
    } catch (cause) {
      setContext(null);
      setConfirmed(false);
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : "Die Recovery-Prüfung ist derzeit nicht verfügbar.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label={t("Recovery-Prüfung")}>
      <button
        type="button"
        className="button secondary icon-button"
        aria-label={t("Prüfkontext laden")}
        title={t("Prüfkontext laden")}
        disabled={busy}
        onClick={() => void load()}
      >
        <FileSearch size={18} aria-hidden="true" />
      </button>
      {busy && <p role="status">{t("Diagnose wird geladen")}</p>}
      {error && <p role="alert">{t(error)}</p>}
      {context && (
        <>
          <h5>{t("Recovery-Prüfung")}</h5>
          <p>
            {t(
              context.finding === "state-review-required"
                ? "State-Wiederherstellung muss geprüft werden"
                : "Operator-Abgleich erforderlich",
            )}
          </p>
          <p>{t("Laufstatus und Ausführungssperren bleiben unverändert.")}</p>
          <dl className="application-properties">
            <dt>{t("Bindungs-Hash")}</dt>
            <dd>{context.bindingSha256}</dd>
            {context.recoverySha256 && (
              <>
                <dt>{t("Recovery-State")}</dt>
                <dd>{context.recoverySha256}</dd>
              </>
            )}
          </dl>
          <h5>{t("Recovery-Abgleich")}</h5>
          <dl className="application-properties">
            <dt>{t("Nachweisstand")}</dt>
            <dd>
              {new Date(context.reconciliation.observedAt).toLocaleString(
                currentLanguage(),
              )}
            </dd>
            <dt>{t("Gespeicherte Laufphase")}</dt>
            <dd>
              {t(
                {
                  "not-dispatched": "Kein Dispatch gespeichert",
                  "start-unresolved": "Runner-Start unklar",
                  "execution-in-progress": "Kein Abschluss gespeichert",
                  "completion-unresolved": "Abschlussmeldung fehlt",
                  "execution-failed": "Fehlgeschlagener Lauf gespeichert",
                  "state-recovery-required": "Recovery-State gespeichert",
                  "reported-completion": "Abschlussbericht gespeichert",
                }[context.reconciliation.stage],
              )}
            </dd>
            <dt>{t("Runner-ID")}</dt>
            <dd>
              {context.reconciliation.runnerAppId ?? t("Nicht gespeichert")}
            </dd>
            <dt>{t("Job-Freigabe")}</dt>
            <dd>
              {t(windowLabels[context.reconciliation.grant.status])} ·{" "}
              {new Date(context.reconciliation.grant.expiresAt).toLocaleString(
                currentLanguage(),
              )}
              {context.reconciliation.grant.revokedAt &&
                ` · ${new Date(context.reconciliation.grant.revokedAt).toLocaleString(currentLanguage())}`}
            </dd>
            <dt>{t("Runner-Ticket")}</dt>
            <dd>
              {context.reconciliation.ticket
                ? `${t(windowLabels[context.reconciliation.ticket.status])} · ${new Date(context.reconciliation.ticket.expiresAt).toLocaleString(currentLanguage())}`
                : t("Nicht ausgestellt")}
            </dd>
            {context.reconciliation.ticket?.consumedAt && (
              <>
                <dt>{t("Ticket erstmals verwendet")}</dt>
                <dd>
                  {new Date(
                    context.reconciliation.ticket.consumedAt,
                  ).toLocaleString(currentLanguage())}
                </dd>
              </>
            )}
            <dt>{t("Ausführungsdelegation")}</dt>
            <dd>
              {t(
                {
                  "not-used": "Nicht verwendet",
                  revoked: "Widerrufen",
                  "not-revoked": "Kein Widerruf gespeichert",
                }[context.reconciliation.delegation],
              )}
            </dd>
            <dt>{t("Runner-Stillstand")}</dt>
            <dd>{t("Nicht nachgewiesen")}</dd>
            <dt>{t("Credential-Widerruf")}</dt>
            <dd>{t("Nicht nachgewiesen")}</dd>
            <dt>{t("State-Lock")}</dt>
            <dd>{t("Nicht nachgewiesen")}</dd>
            <dt>{t("Cloud-Abgleich")}</dt>
            <dd>{t("Nicht nachgewiesen")}</dd>
            <dt>{t("Ausführungsfreigabe")}</dt>
            <dd>{t("Nicht erteilt")}</dd>
          </dl>
          <p>
            {t(
              "Ticket-Ablauf belegt keinen Runner-Stillstand oder Credential-Widerruf.",
            )}
          </p>
          <h5>{t("Angenommene Reports")}</h5>
          {context.reconciliation.reports.length === 0 ? (
            <p>{t("Keine Reports gespeichert")}</p>
          ) : (
            <dl className="application-properties">
              {context.reconciliation.reports.map((report) => (
                <Fragment key={report.kind}>
                  <dt>
                    {t(
                      {
                        artifact: "Artefakt",
                        output: "Ausgabe",
                        recovery: "Recovery-State",
                      }[report.kind],
                    )}
                  </dt>
                  <dd>
                    {report.sha256}
                    <br />
                    {new Date(report.createdAt).toLocaleString(
                      currentLanguage(),
                    )}
                    <br />
                    {report.runnerPackageId}
                  </dd>
                </Fragment>
              ))}
            </dl>
          )}
          {context.review ? (
            <>
              <p role="status">{t("Prüfbeleg gespeichert")}</p>
              <dl className="application-properties">
                <dt>{t("Geprüft von")}</dt>
                <dd>{context.review.reviewedBy}</dd>
                <dt>{t("Erfasst am")}</dt>
                <dd>
                  {new Date(context.review.reviewedAt).toLocaleString(
                    currentLanguage(),
                  )}
                </dd>
              </dl>
            </>
          ) : context.finishedAt &&
            ["failed", "reconciliation_required"].includes(context.status) ? (
            <>
              <label className="toggle-label">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={busy}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                {t(
                  "Ich bestätige die Prüfung dieses gebundenen Diagnose-Stands, nicht den Erfolg der Ausführung.",
                )}
              </label>
              <button
                type="button"
                className="button secondary"
                disabled={!confirmed || busy}
                onClick={() => void record()}
              >
                <ClipboardCheck size={18} aria-hidden="true" />
                {t("Prüfung protokollieren")}
              </button>
            </>
          ) : (
            <p>{t("Dieser Lauf kann noch nicht geprüft werden.")}</p>
          )}
        </>
      )}
    </section>
  );
}

function RecoveryReplan({
  session,
  jobId,
  onApproved,
  retry = false,
}: {
  session: Session;
  jobId: string;
  onApproved: () => Promise<void>;
  retry?: boolean;
}) {
  const [checkpoint, setCheckpoint] = useState<z.infer<
    typeof applicationRecoveryReplanCheckSchema
  > | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [runnerStopped, setRunnerStopped] = useState(false);
  const [cloudCompared, setCloudCompared] = useState(false);
  const [freshPlan, setFreshPlan] = useState(false);
  async function check() {
    setBusy(true);
    setError("");
    setCheckpoint(null);
    setRunnerStopped(false);
    setCloudCompared(false);
    setFreshPlan(false);
    try {
      setCheckpoint(
        applicationRecoveryReplanCheckSchema.parse(
          await request(`jobs/${jobId}/recovery-replan/check`, session, {}),
        ),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Recovery-Prüfung ist derzeit nicht verfügbar.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function approve() {
    if (
      !checkpoint ||
      !freshPlan ||
      (checkpoint.mode === "operator-attested" &&
        (!runnerStopped || !cloudCompared))
    )
      return;
    setBusy(true);
    setError("");
    try {
      applicationRecoveryReplanReceiptSchema.parse(
        await request(`jobs/${jobId}/recovery-replan`, session, {
          reviewToken: checkpoint.reviewToken,
          confirmFreshPlan: true,
          ...(checkpoint.mode === "operator-attested"
            ? { confirmRunnerStopped: true, confirmCloudStateCompared: true }
            : {}),
        }),
      );
      await onApproved();
    } catch (cause) {
      setCheckpoint(null);
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Recovery-Prüfung ist derzeit nicht verfügbar.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label={t(
        retry
          ? "Apply erneut versuchen"
          : "Neuen Plan nach Apply-Fehler ermöglichen",
      )}
    >
      <h4>
        {t(
          retry
            ? "Apply erneut versuchen"
            : "Neuen Plan nach Apply-Fehler ermöglichen",
        )}
      </h4>
      <p>
        {t(
          "Bei regulär gemeldetem Apply-Fehler prüft der Server den gespeicherten State für einen neuen Plan. Nur unklare Abschlüsse benötigen einen externen Operator-Abgleich.",
        )}
      </p>
      {error && <p role="alert">{t(error)}</p>}
      <button
        type="button"
        className="button secondary"
        disabled={busy}
        onClick={() => void check()}
      >
        {t("Application-Checkpoint prüfen")}
      </button>
      {checkpoint && (
        <>
          <dl className="application-properties">
            <dt>{t("Runner-App")}</dt>
            <dd>{checkpoint.runnerAppId}</dd>
            <dt>{t("State-Serial")}</dt>
            <dd>{checkpoint.stateSerial}</dd>
            <dt>{t("Checkpoint-SHA256")}</dt>
            <dd>{checkpoint.stateSha256}</dd>
            <dt>{t("State-Lock")}</dt>
            <dd>{t("Frei")}</dd>
            <dt>{t("Prüfung gültig bis")}</dt>
            <dd>
              {new Date(checkpoint.expiresAt).toLocaleString(currentLanguage())}
            </dd>
          </dl>
          <ul>
            {checkpoint.resources.map((r) => (
              <li key={`${r.mode}:${r.type}`}>
                {r.type} ({r.mode}): {r.count}
              </li>
            ))}
          </ul>
          <fieldset disabled={busy}>
            <legend>
              {t(
                checkpoint.mode === "reported-failure"
                  ? "Neuen Plan prüfen"
                  : "Externer Operator-Abgleich",
              )}
            </legend>
            {checkpoint.mode === "reported-failure" && (
              <p>
                {t(
                  "Der Runner hat das Ende des Apply-Befehls gemeldet. Der gebundene State ist lesbar und entsperrt; ein separater Recovery-State liegt nicht vor. Der neue Plan aktualisiert den Cloud-Zustand. Prüfe ihn vor einem erneuten Apply vollständig.",
                )}
              </p>
            )}
            {checkpoint.mode === "operator-attested" && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={runnerStopped}
                    onChange={(e) => setRunnerStopped(e.target.checked)}
                  />
                  {t(
                    "Ich habe extern geprüft, dass der angezeigte Runner keine Ausführung mehr ausführt und nicht erneut starten kann.",
                  )}
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={cloudCompared}
                    onChange={(e) => setCloudCompared(e.target.checked)}
                  />
                  {t(
                    "Ich habe Cloud-Ressourcen und Checkpoint abgeglichen; es gibt keine ungeklärten, nicht im State erfassten Ressourcen dieses Apply.",
                  )}
                </label>
              </>
            )}
            <label>
              <input
                type="checkbox"
                checked={freshPlan}
                onChange={(e) => setFreshPlan(e.target.checked)}
              />
              {t(
                "Ich möchte dieselbe Bestellung mit dem vorhandenen State neu planen. Den neuen Plan prüfe ich vor Apply; ein Apply wird jetzt nicht gestartet oder freigegeben.",
              )}
            </label>
            <button
              type="button"
              className="button secondary"
              disabled={
                !freshPlan ||
                (checkpoint.mode === "operator-attested" &&
                  (!runnerStopped || !cloudCompared)) ||
                new Date(checkpoint.expiresAt).getTime() <= Date.now()
              }
              onClick={() => void approve()}
            >
              {t(
                retry
                  ? "Prüfen und neuen Plan starten"
                  : "Neuen Plan ermöglichen",
              )}
            </button>
          </fieldset>
        </>
      )}
    </section>
  );
}

function ApplicationPlanControls({
  instance,
  session,
  upgradesEnabled = false,
  upgradeWizard = false,
  planEnabled,
  applyEnabled,
  recoveryReviewsEnabled,
  stateRecoveryEnabled = false,
  delegationRequired = false,
  view,
  onViewChange,
  onTerminal,
  onLatestJob,
}: {
  instance: ApplicationInstance;
  session: Session;
  upgradesEnabled?: boolean;
  upgradeWizard?: boolean;
  planEnabled: boolean;
  applyEnabled: boolean;
  recoveryReviewsEnabled: boolean;
  stateRecoveryEnabled?: boolean;
  delegationRequired?: boolean;
  view: OrderView;
  onViewChange: (view: OrderView) => void;
  onLatestJob: (id: string, job?: OrderJob) => void;
  onTerminal: (signal?: AbortSignal) => Promise<void>;
}) {
  const [jobs, setJobs] = useState<z.infer<typeof applicationPlanJobSchema>[]>(
    [],
  );
  const recoveryRequest = useCallback(
    (path: string, body?: unknown, signal?: AbortSignal) =>
      request(path, session, body, signal),
    [session],
  );
  const [backends, setBackends] = useState<{ id: string; bucket: string }[]>(
    [],
  );
  const [backendId, setBackendId] = useState("");
  const [confirmedBackendJob, setConfirmedBackendJob] = useState("");
  const [interruptedPlanCompleted, setInterruptedPlanCompleted] =
    useState(false);
  const [runnerStartChecked, setRunnerStartChecked] = useState(false);
  const [interruptedApplyRecorded, setInterruptedApplyRecorded] =
    useState(false);
  const [jobKey, setJobKey] = useState(() => crypto.randomUUID());
  const maintenanceKeys = useRef({
    destroy: crypto.randomUUID(),
    drift: crypto.randomUUID(),
  });
  const [destroyConfirmed, setDestroyConfirmed] = useState(false);
  const [applyReviewJob, setApplyReviewJob] = useState("");
  const applyReviewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (applyReviewJob) applyReviewHeading.current?.focus();
  }, [applyReviewJob]);
  const preparedJob = useRef<string | null>(null);
  const initialViewSelected = useRef(false);
  const currentView = useRef(view);
  currentView.current = view;
  const terminalRefreshed = useRef(false);
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [output, setOutput] = useState<{
    jobId: string;
    text: string;
    truncated: boolean;
  } | null>(null);
  const [outputError, setOutputError] = useState("");
  const [preview, setPreview] = useState<
    | (z.infer<typeof applicationPlanPreviewSchema> & {
        jobId: string;
        artifactSha256: string;
      })
    | null
  >(null);
  const purpose = view === "destroy" || view === "drift" ? view : "standard";
  const planView = view === "plan" || view === "destroy" || view === "drift";
  const currentPlan = jobs.find(
    (job) => job.operation === "plan" && job.purpose === purpose,
  );
  const currentApply = jobs.find(
    (job) => job.operation === "apply" && job.purpose === purpose,
  );
  const appliedIam =
    currentApply?.status === "succeeded"
      ? jobs.find((j) => j.id === currentApply.planId)?.summary?.iamMigration
      : undefined;
  const previewJobId =
    planView &&
    currentPlan?.status === "succeeded" &&
    currentPlan.requestedBy === session.user.id
      ? currentPlan.id
      : undefined;
  const loadPreview = useCallback(
    async (jobId: string, signal?: AbortSignal) => {
      const result = applicationPlanPreviewSchema
        .extend({
          jobId: z.uuid(),
          artifactSha256: z.string().regex(/^[0-9a-f]{64}$/),
        })
        .parse(
          await request(`jobs/${jobId}/preview`, session, undefined, signal),
        );
      if (!signal?.aborted) setPreview(result);
    },
    [session],
  );
  useEffect(() => {
    setPreview(null);
    setDestroyConfirmed(false);
    if (!previewJobId) return;
    const controller = new AbortController();
    void loadPreview(previewJobId, controller.signal).catch(
      (cause: unknown) => {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error
              ? cause.message
              : "Die Ressourcen-Vorschau konnte nicht geladen werden.",
          );
      },
    );
    return () => controller.abort();
  }, [previewJobId, loadPreview]);
  const isEngineer =
    session.tenant?.kind !== "organisation" ||
    session.tenant.roles?.includes("platform-engineer");
  const approved =
    instance.approval?.status === "approved" ||
    instance.deploymentPolicy === "direct";
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const result = z
        .object({ jobs: z.array(applicationPlanJobSchema).max(50) })
        .parse(
          await request(
            `instances/${instance.id}/jobs`,
            session,
            undefined,
            signal,
          ),
        );
      if (signal?.aborted) return;
      setJobs(result.jobs);
      onLatestJob(instance.id, result.jobs[0]);
      if (!initialViewSelected.current) {
        initialViewSelected.current = true;
        // A delayed history response must not override explicit navigation.
        if (currentView.current === "plan" && !upgradeWizard) {
          if (
            result.jobs[0]?.purpose === "destroy" ||
            result.jobs[0]?.purpose === "drift"
          )
            onViewChange(result.jobs[0].purpose);
          else if (result.jobs[0]?.operation === "apply") onViewChange("apply");
        }
      }
      if (
        !terminalRefreshed.current &&
        result.jobs.some(
          (job) =>
            job.operation === "apply" &&
            ["succeeded", "failed", "reconciliation_required"].includes(
              job.status,
            ),
        )
      ) {
        await onTerminal(signal);
        if (signal?.aborted) return;
        terminalRefreshed.current = true;
      }
      if (
        preparedJob.current &&
        result.jobs.some((job) => job.id === preparedJob.current)
      ) {
        const completed = result.jobs.find(
          (job) => job.id === preparedJob.current,
        );
        if (completed?.purpose === "destroy" || completed?.purpose === "drift")
          maintenanceKeys.current[completed.purpose] = crypto.randomUUID();
        preparedJob.current = null;
        setJobKey(crypto.randomUUID());
      }
      if (isEngineer && result.jobs.some((job) => job.canApproveBackend)) {
        const response = await fetch("/api/v1/backends", {
          headers: { "x-lzc-tenant": session.tenant?.id ?? "" },
          ...(signal ? { signal } : {}),
        });
        if (!response.ok)
          throw new Error("State-Backends konnten nicht geladen werden.");
        const stored = z
          .object({
            backends: z
              .array(
                z.object({
                  id: z.uuid(),
                  descriptor: z.object({ bucket: z.string() }),
                }),
              )
              .max(100),
          })
          .parse(await response.json());
        if (signal?.aborted) return;
        setBackends(
          stored.backends.map((item) => ({
            id: item.id,
            bucket: item.descriptor.bucket,
          })),
        );
      }
      setLoaded(true);
    },
    [
      instance.id,
      session,
      isEngineer,
      onViewChange,
      onTerminal,
      onLatestJob,
      upgradeWizard,
    ],
  );
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal).catch((cause: unknown) => {
      if (!controller.signal.aborted)
        setError(
          cause instanceof Error
            ? cause.message
            : "Der Planstatus konnte nicht geladen werden.",
        );
    });
    return () => controller.abort();
  }, [refresh]);
  const running = jobs.some(
    (job) =>
      !["prepared", "succeeded", "failed", "reconciliation_required"].includes(
        job.status,
      ),
  );
  const outputJob =
    view === "destroy"
      ? jobs.find(
          (job) => job.id === currentPlan?.id || job.id === currentApply?.id,
        )
      : view === "apply"
        ? currentApply
        : planView
          ? currentPlan
          : undefined;
  const outputJobId =
    outputJob && outputJob.requestedBy === session.user.id
      ? outputJob.id
      : undefined;
  const [outputExpanded, setOutputExpanded] = useState(true);
  const outputPolling = Boolean(
    outputJob &&
      !["succeeded", "failed", "reconciliation_required"].includes(
        outputJob.status,
      ),
  );
  const loadOutput = useCallback(
    async (jobId: string, signal?: AbortSignal) => {
      const response = await fetch(
        `/api/v1/applications/jobs/${jobId}/output`,
        {
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "x-lzc-tenant": session.tenant?.id ?? "",
            Accept:
              signal && outputPolling
                ? "application/x-ndjson"
                : "application/json",
          },
          ...(signal ? { signal } : {}),
        },
      );
      if (!response.ok)
        throw new Error(
          response.status === 401
            ? "Bitte erneut anmelden."
            : response.status === 403 || response.status === 404
              ? "Keine Berechtigung für diese Ausgabe."
              : "Die Ausführungslogs sind derzeit nicht verfügbar.",
        );
      const kind = await readPlanOutput(response, (result) => {
        if (signal?.aborted) return;
        setOutput({ jobId, text: result.text, truncated: result.truncated });
        setOutputError("");
      });
      return response.headers
        .get("content-type")
        ?.includes("application/x-ndjson")
        ? kind
        : undefined;
    },
    [session, outputPolling],
  );
  useEffect(() => {
    setOutput(null);
    setOutputError("");
    if (!outputJobId || !outputExpanded) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + 20 * 60 * 1000;
    const refreshOutput = async () => {
      let reconnectAfter = 2000;
      try {
        const kind = await loadOutput(outputJobId, controller.signal);
        if (kind === "live") reconnectAfter = 100;
      } catch (cause) {
        if (!controller.signal.aborted)
          setOutputError(
            cause instanceof Error
              ? cause.message
              : "Die Ausführungslogs sind derzeit nicht verfügbar.",
          );
      } finally {
        if (
          !controller.signal.aborted &&
          outputPolling &&
          Date.now() < deadline
        )
          timer = setTimeout(() => void refreshOutput(), reconnectAfter);
      }
    };
    void refreshOutput();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [outputJobId, outputPolling, loadOutput, outputExpanded]);
  useEffect(() => {
    if (!running) return;
    const controller = new AbortController();
    const interval = window.setInterval(() => {
      void refresh(controller.signal).catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error
              ? cause.message
              : "Der Planstatus konnte nicht geladen werden.",
          );
      });
    }, 5000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [running, refresh]);
  async function mutate(path: string, body: unknown) {
    setBusy(true);
    setRetrying(path.endsWith("/retry-apply"));
    setError("");
    setInterruptedPlanCompleted(false);
    setInterruptedApplyRecorded(false);
    setRunnerStartChecked(false);
    try {
      const response = await request(path, session, body);
      if (path.endsWith("/complete-interrupted-plan"))
        applicationInterruptedPlanReceiptSchema.parse(response);
      if (path.endsWith("/inspect-interrupted-apply"))
        applicationInterruptedApplyReceiptSchema.parse(response);
      if (path.endsWith("/check-runner-start"))
        applicationRunnerStartCheckReceiptSchema.parse(response);
      if (
        path === `instances/${instance.id}/plan` ||
        path.endsWith("/retry-apply")
      )
        preparedJob.current = z
          .object({ jobId: z.uuid() })
          .parse(response).jobId;
      setConfirmedBackendJob("");
      setDestroyConfirmed(false);
      await refresh();
      if (path.endsWith("/complete-interrupted-plan"))
        setInterruptedPlanCompleted(true);
      if (path.endsWith("/inspect-interrupted-apply"))
        setInterruptedApplyRecorded(true);
      if (path.endsWith("/check-runner-start")) setRunnerStartChecked(true);
      onViewChange(
        purpose === "standard"
          ? path.endsWith("/apply")
            ? "apply"
            : "plan"
          : purpose,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Der Application-Dienst ist derzeit nicht erreichbar.",
      );
    } finally {
      setBusy(false);
      setRetrying(false);
    }
  }
  const pending = jobs.some(
    (job) =>
      (job.status === "prepared" && job.grantActive) ||
      (!["prepared", "succeeded", "failed"].includes(job.status) &&
        !(
          job.status === "reconciliation_required" &&
          (job.recoveryReplanApproved ||
            (purpose !== "standard" &&
              new Date(job.expiresAt).getTime() <= Date.now()))
        )),
  );
  return (
    <section aria-label={t("Application-Plan")}>
      <h3>
        {t(
          view === "apply"
            ? "Apply"
            : view === "destroy"
              ? "Destroy"
              : view === "drift"
                ? "Drift"
                : view === "history"
                  ? "Verlauf"
                  : "Application-Plan",
        )}
      </h3>
      {upgradeWizard && view === "plan" && (
        <ApplicationUpgradeProgress
          step={
            currentPlan?.canApply &&
            applyReviewJob ===
              `${currentPlan?.id}:${currentPlan?.artifactSha256}`
              ? 4
              : 3
          }
        />
      )}
      {upgradeWizard && view === "plan" && (
        <button
          type="button"
          className="button secondary"
          onClick={() => onViewChange("updates")}
        >
          {t("Upgrade-Ziel ändern oder verwerfen")}
        </button>
      )}
      {upgradeWizard && view === "plan" && (
        <p role="status">
          {t(
            "Schritt 3: Erstelle einen neuen Plan für das gespeicherte Upgrade-Ziel. Prüfe die Ressourcen und hole gegebenenfalls die angezeigte Freigabe ein. Danach führt dich Weiter zur Apply-Bestätigung.",
          )}
        </p>
      )}
      {error && <p role="alert">{t(error)}</p>}
      {runnerStartChecked && (
        <p role="status">
          {t(
            "Der Runner ist vor Ausführungsbeginn beendet worden. Der Startfehler wurde abgeschlossen und seine Berechtigung widerrufen. Du kannst dieselbe Bestellung jetzt neu planen. Infrastruktur, State und Sperren wurden nicht verändert.",
          )}
        </p>
      )}
      {interruptedApplyRecorded && (
        <p role="status">
          {t(
            "Der gestoppte Apply wurde als ungeklärt erfasst. Infrastruktur, State und Sperre sind damit nicht abgeglichen. Vor einem neuen Plan ist eine Operator-Prüfung erforderlich.",
          )}
        </p>
      )}
      {interruptedPlanCompleted && (
        <p role="status">
          {t(
            "Der beendete Plan wurde als fehlgeschlagen abgeschlossen. Du kannst dieselbe Bestellung jetzt neu planen. Prüfe den neuen Plan vor Apply.",
          )}
        </p>
      )}
      <button
        type="button"
        className="button secondary icon-button"
        aria-label={t("Planstatus aktualisieren")}
        title={t("Planstatus aktualisieren")}
        disabled={busy}
        onClick={() => {
          setError("");
          void refresh().catch((cause: unknown) =>
            setError(
              cause instanceof Error
                ? cause.message
                : "Der Planstatus konnte nicht geladen werden.",
            ),
          );
        }}
      >
        <RefreshCw size={18} aria-hidden="true" />
      </button>
      {!planEnabled && (
        <p>{t("Der Application-Plan-Runner ist nicht aktiviert.")}</p>
      )}
      {planView &&
        jobs.some(
          (job) =>
            job.status === "reconciliation_required" &&
            !job.recoveryReplanApproved,
        ) && (
          <p role="status">
            {t(
              "Ein vorheriger Apply ist fehlgeschlagen. Wähle in der Apply-Ansicht „Apply erneut versuchen“. Die App bereitet den neuen Plan vor.",
            )}
          </p>
        )}
      {planView && instance.requestedBy === session.user.id && approved && (
        <fieldset
          disabled={
            busy ||
            !loaded ||
            !planEnabled ||
            pending ||
            (delegationRequired && instance.executionConfigured !== true)
          }
        >
          <legend>
            {t(
              purpose === "destroy"
                ? "Destroy-Plan"
                : purpose === "drift"
                  ? "Drift-Prüfung"
                  : "Cloud-Plan",
            )}
          </legend>
          <button
            type="button"
            className="button secondary"
            onClick={() =>
              void mutate(`instances/${instance.id}/plan`, {
                idempotencyKey:
                  purpose === "standard"
                    ? jobKey
                    : maintenanceKeys.current[purpose],
                ...(purpose !== "standard" ? { purpose } : {}),
              })
            }
          >
            {purpose === "destroy" ? (
              <Trash2 size={18} aria-hidden="true" />
            ) : purpose === "drift" ? (
              <RefreshCw size={18} aria-hidden="true" />
            ) : null}
            {t(
              purpose === "destroy"
                ? "Destroy-Plan erstellen"
                : purpose === "drift"
                  ? "Drift prüfen"
                  : "Cloud-Plan starten",
            )}
          </button>
        </fieldset>
      )}
      {purpose === "standard" && appliedIam?.phase === "prepare" && (
        <section aria-label={t("Projektberechtigungen fertigstellen")}>
          <h4>{t("Projektberechtigungen fertigstellen")}</h4>
          <p role="status">
            {t(
              "Der zentrale Projekt-Owner ist abgesichert. Die bisherigen direkten Owner-Rechte wurden für die sichere Übergabe beibehalten. Erstelle jetzt einen weiteren Plan, um sie zu entfernen, und führe danach den geprüften Apply aus.",
            )}
          </p>
          {view !== "plan" && (
            <button
              type="button"
              className="button primary"
              onClick={() => onViewChange("plan")}
            >
              {t("Zum nächsten Plan")}
            </button>
          )}
        </section>
      )}
      {loaded && !jobs.length && <p>{t("Noch kein Plan vorbereitet")}</p>}
      {view === "apply" && loaded && !currentApply && (
        <>
          <p>{t("Noch kein Apply gestartet")}</p>
          <button
            type="button"
            className="button secondary"
            onClick={() => onViewChange("plan")}
          >
            {t("Zum Plan")}
          </button>
        </>
      )}
      {delegationRequired && instance.executionConfigured !== true && (
        <p>
          {t(
            "Die Plattform-Ausführung ist noch nicht eingerichtet. Bitte den Platform Owner kontaktieren.",
          )}
        </p>
      )}
      {jobs
        .filter(
          (job) =>
            view === "history" ||
            (planView && job.id === currentPlan?.id) ||
            ((view === "apply" || view === "destroy") &&
              job.id === currentApply?.id),
        )
        .map((job) => (
          <article key={job.id} className="application-plan-job">
            <h4>
              {job.purpose === "destroy"
                ? t(
                    job.operation !== "apply"
                      ? "Destroy-Plan"
                      : job.status === "succeeded"
                        ? "Application Landing Zone gelöscht"
                        : job.status === "reconciliation_required"
                          ? "Application-Destroy: Abschluss prüfen"
                          : job.status === "failed"
                            ? "Application-Destroy fehlgeschlagen"
                            : "Application Landing Zone wird gelöscht",
                  )
                : job.purpose === "drift"
                  ? t("Drift-Prüfung")
                  : t(
                      job.operation === "apply" && job.status === "succeeded"
                        ? "Application Landing Zone erstellt"
                        : job.operation === "apply" &&
                            job.status === "reconciliation_required"
                          ? "Application-Apply: Abschluss prüfen"
                          : job.operation === "apply" && job.status === "failed"
                            ? "Application-Apply fehlgeschlagen"
                            : {
                                prepared: "Plan vorbereitet",
                                reserved: "Plan reserviert",
                                starting: "Plan startet",
                                initializing: "Backend wird initialisiert",
                                validating: "Terraform wird validiert",
                                planning: "Cloud-Plan läuft",
                                applying:
                                  "Application Landing Zone wird erstellt",
                                succeeded: "Cloud-Plan erfolgreich",
                                failed: "Cloud-Plan fehlgeschlagen",
                                reconciliation_required:
                                  "Planstatus muss geklärt werden",
                              }[job.status],
                    )}
            </h4>
            {job.operation === "apply" &&
              (view === "apply" || view === "destroy") && (
                <>
                  {!["failed", "reconciliation_required"].includes(
                    job.status,
                  ) && (
                    <ol
                      className="application-execution-steps"
                      aria-label={t("Bereitstellungsfortschritt")}
                    >
                      {["Backend", "Validierung", "Bereitstellung"].map(
                        (label, index) => {
                          const progress = [
                            "initializing",
                            "validating",
                            "applying",
                            "succeeded",
                          ].indexOf(job.status);
                          return (
                            <li
                              key={label}
                              data-status={
                                progress > index
                                  ? "complete"
                                  : progress === index
                                    ? "current"
                                    : "pending"
                              }
                            >
                              {t(label)}
                            </li>
                          );
                        },
                      )}
                    </ol>
                  )}
                  {job.status === "reconciliation_required" && (
                    <p role="alert">
                      {job.errorCode === "runner_report_missing" && (
                        <>
                          {t(
                            "Die Ausführung ist beendet, aber ihre Abschlussmeldung fehlt. Historische Logs konnten nicht wiederhergestellt werden.",
                          )}{" "}
                        </>
                      )}
                      {t(
                        "Es können bereits Cloud-Ressourcen angelegt worden sein. State und Ressourcen müssen vor einem weiteren Apply geklärt werden. Archivieren löscht keine Cloud-Ressourcen.",
                      )}
                    </p>
                  )}
                </>
              )}
            {job.id === outputJobId && job.requestedBy === session.user.id && (
              <details
                open={outputExpanded}
                onToggle={(event) =>
                  setOutputExpanded(event.currentTarget.open)
                }
                className="application-output"
              >
                <summary>{t("Ausführungslogs")}</summary>
                <button
                  type="button"
                  className="button secondary icon-button"
                  aria-label={t("Ausführungslogs aktualisieren")}
                  title={t("Ausführungslogs aktualisieren")}
                  onClick={() =>
                    void loadOutput(job.id).catch((cause: unknown) =>
                      setOutputError(
                        cause instanceof Error
                          ? cause.message
                          : "Die Ausführungslogs sind derzeit nicht verfügbar.",
                      ),
                    )
                  }
                >
                  <RefreshCw size={18} aria-hidden="true" />
                </button>
                {outputError && <p role="alert">{t(outputError)}</p>}
                {output?.jobId === job.id && output.text ? (
                  <section aria-label={t("Ausführungslogs")}>
                    <OutputConsole
                      key={job.id}
                      text={output.text}
                      running={outputPolling}
                      label="Ausführungslogs"
                    />
                  </section>
                ) : (
                  <p>{t("Noch keine Ausführungslogs verfügbar.")}</p>
                )}
                {output?.jobId === job.id && output.truncated && (
                  <p>{t("Die Ausführungslogs wurden gekürzt.")}</p>
                )}
              </details>
            )}
            {job.canCompleteInterruptedPlan &&
              job.requestedBy === session.user.id &&
              job.operation === "plan" &&
              ["initializing", "validating", "planning"].includes(
                job.status,
              ) && (
                <section aria-label={t("Unterbrochenen Plan abschließen")}>
                  <p>
                    {t(
                      "Ist dieser Plan unerwartet stehen geblieben? Prüfe den Runner und die State-Sperre. Nur ein nachweislich beendeter Plan wird als fehlgeschlagen abgeschlossen. Danach ist ein neuer Plan derselben Bestellung möglich; ein Apply wird nicht gestartet.",
                    )}
                  </p>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      void mutate(`jobs/${job.id}/complete-interrupted-plan`, {
                        confirmPlanCompletion: true,
                      })
                    }
                  >
                    {t("Unterbrochenen Plan prüfen und abschließen")}
                  </button>
                </section>
              )}
            {job.canCheckRunnerStart &&
              job.requestedBy === session.user.id &&
              job.status === "starting" && (
                <section aria-label={t("Runner-Start prüfen")}>
                  <p>
                    {t(
                      "Bleibt die Ausführung auf Startet stehen? Prüfe, ob der Runner vor Ausführungsbeginn beendet wurde. Nur ein nachweislich beendeter Runner ohne abgerufene Ausführungsberechtigung wird abgeschlossen. Eine laufende Ausführung bleibt unverändert.",
                    )}
                  </p>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      void mutate(`jobs/${job.id}/check-runner-start`, {
                        confirmRunnerStartCheck: true,
                      })
                    }
                  >
                    {t("Runner-Start prüfen")}
                  </button>
                </section>
              )}
            {job.canInspectInterruptedApply &&
              job.requestedBy === session.user.id &&
              job.operation === "apply" &&
              job.purpose === "standard" &&
              ["initializing", "validating", "applying"].includes(
                job.status,
              ) && (
                <section aria-label={t("Unterbrochenen Apply prüfen")}>
                  <p>
                    {t(
                      "Ist dieser Apply unerwartet stehen geblieben? Prüfe den Runner. Nur bei nachgewiesenem Runner-Ende wird der Apply als ungeklärt erfasst. Ressourcen, State und Sperre bleiben unverändert; ein neuer Plan oder Apply wird nicht freigegeben.",
                    )}
                  </p>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      void mutate(`jobs/${job.id}/inspect-interrupted-apply`, {
                        confirmInterruptedApply: true,
                      })
                    }
                  >
                    {t("Unterbrochenen Apply prüfen")}
                  </button>
                </section>
              )}
            {job.requestedBy === session.user.id &&
              (job.status === "reconciliation_required" ||
                (job.operation === "apply" &&
                  job.status === "failed" &&
                  job.errorCode !== "runner_start_failed")) && (
                <RecoveryDiagnosis
                  key={`${session.tenant?.id}:${session.user.id}:${job.id}`}
                  session={session}
                  jobId={job.id}
                />
              )}
            {upgradesEnabled &&
              job.operation === "plan" &&
              job.status === "succeeded" &&
              job.artifactSha256 &&
              (view === "plan" || view === "history") && (
                <ApplicationUpgradeApproval
                  key={`${session.tenant?.id}:${session.user.id}:${job.id}:${job.artifactSha256}`}
                  session={session}
                  planId={job.id}
                  artifactSha256={job.artifactSha256}
                  onUpdates={() => onViewChange("updates")}
                  onApproved={async (signal) => {
                    await refresh(signal);
                  }}
                />
              )}
            {job.recoveryReplanApproved && (
              <p role="status">
                {t(
                  "Ein neuer Plan derselben Bestellung ist möglich. Prüfe den neuen Plan und gib Apply erneut frei.",
                )}
              </p>
            )}
            {((job.requestedBy === session.user.id &&
              job.errorCode === "apply_failed") ||
              (isEngineer && job.approvedBy === session.user.id)) &&
              job.operation === "apply" &&
              job.status === "reconciliation_required" &&
              !job.recoveryReplanApproved && (
                <details>
                  <summary>{t("Erweiterte Fehlerdiagnose")}</summary>
                  <RecoveryReplan
                    key={`replan:${session.tenant?.id}:${session.user.id}:${job.id}`}
                    session={session}
                    jobId={job.id}
                    retry={job.requestedBy === session.user.id}
                    onApproved={async () => {
                      if (job.requestedBy === session.user.id) {
                        await request(`jobs/${job.id}/retry-apply`, session, {
                          idempotencyKey: jobKey,
                        });
                        onViewChange("plan");
                      }
                      await refresh();
                    }}
                  />
                </details>
              )}
            {job.operation === "apply" &&
              job.purpose === "standard" &&
              job.requestedBy === session.user.id &&
              ["failed", "reconciliation_required"].includes(job.status) &&
              !jobs.some(
                (other) =>
                  other.operation === "apply" &&
                  new Date(other.createdAt).getTime() >
                    new Date(job.createdAt).getTime(),
              ) && (
                <div className="actions">
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      void mutate(`jobs/${job.id}/retry-apply`, {
                        idempotencyKey: jobKey,
                      })
                    }
                  >
                    {t("Apply erneut versuchen")}
                  </button>
                  <p>
                    {t(
                      "Die App bereitet einen neuen Plan mit dem vorhandenen State vor. Prüfe ihn anschließend und gib Apply erneut frei.",
                    )}
                  </p>
                  {retrying && (
                    <p role="status">
                      {t("Erneuter Versuch wird vorbereitet …")}
                    </p>
                  )}
                </div>
              )}
            {recoveryReviewsEnabled &&
              isEngineer &&
              job.approvedBy === session.user.id &&
              ["failed", "reconciliation_required"].includes(job.status) && (
                <RecoveryReview
                  key={`review:${session.tenant?.id}:${session.user.id}:${job.id}`}
                  session={session}
                  jobId={job.id}
                  instanceId={instance.id}
                />
              )}
            {stateRecoveryEnabled &&
              job.operation === "apply" &&
              job.purpose === "standard" &&
              job.status === "reconciliation_required" &&
              !job.recoveryReplanApproved &&
              (job.requestedBy === session.user.id ||
                (isEngineer && job.approvedBy === session.user.id)) && (
                <ApplicationStateRecovery
                  key={`state-recovery:${session.tenant?.id}:${session.user.id}:${job.id}`}
                  jobId={job.id}
                  send={recoveryRequest}
                  onCommitted={refresh}
                />
              )}
            <details>
              <summary>{t("Ausführungsdetails")}</summary>
              <dl className="application-properties">
                <dt>
                  {t(job.operation === "apply" ? "Apply-Job" : "Plan-Job")}
                </dt>
                <dd>{job.id}</dd>
                <dt>{t("Erstellt am")}</dt>
                <dd>
                  {new Date(job.createdAt).toLocaleString(currentLanguage())}
                </dd>
                {job.status === "prepared" && (
                  <>
                    <dt>{t("Freigabe gültig bis")}</dt>
                    <dd>
                      {new Date(job.expiresAt).toLocaleString(
                        currentLanguage(),
                      )}
                    </dd>
                  </>
                )}
                {job.backendId && (
                  <>
                    <dt>{t("State-Backend")}</dt>
                    <dd>{job.backendId}</dd>
                  </>
                )}
              </dl>
            </details>
            {view !== "history" &&
              job.status === "prepared" &&
              !job.grantActive && (
                <p>
                  {t(
                    "Die Plan-Freigabe ist nicht mehr gültig. Bitte einen neuen Plan vorbereiten.",
                  )}
                </p>
              )}
            {job.status === "prepared" &&
              job.grantActive &&
              !job.delegatedExecution &&
              job.approvedBy !== session.user.id && (
                <p>{t("Technische Plan-Freigabe ausstehend")}</p>
              )}
            {planView && planEnabled && isEngineer && job.canApproveBackend && (
              <fieldset disabled={busy}>
                <legend>{t("State-Backend freigeben")}</legend>
                <label htmlFor={`application-backend-${job.id}`}>
                  {t("State-Backend")}
                </label>
                <select
                  id={`application-backend-${job.id}`}
                  value={backendId}
                  onChange={(event) => {
                    setBackendId(event.target.value);
                    setConfirmedBackendJob("");
                  }}
                >
                  <option value="">{t("State-Backend wählen")}</option>
                  {backends.map((backend) => (
                    <option key={backend.id} value={backend.id}>
                      {backend.bucket}
                    </option>
                  ))}
                </select>
                <p>
                  <code>{instance.stateKey}</code>
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={confirmedBackendJob === job.id}
                    onChange={(event) =>
                      setConfirmedBackendJob(event.target.checked ? job.id : "")
                    }
                  />
                  {t("State-Backend-Freigabe bestätigen")}
                </label>
                <button
                  type="button"
                  className="button secondary"
                  disabled={!backendId || confirmedBackendJob !== job.id}
                  onClick={() =>
                    void mutate(`jobs/${job.id}/backend-approval`, {
                      stateBackendId: backendId,
                      confirmBackendApproval: true,
                    })
                  }
                >
                  {t("State-Backend freigeben")}
                </button>
              </fieldset>
            )}
            {planView && planEnabled && job.canDispatch && (
              <fieldset disabled={busy}>
                <legend>{t("Cloud-Plan")}</legend>
                <button
                  type="button"
                  className="button primary"
                  onClick={() =>
                    void mutate(`jobs/${job.id}/dispatch`, {
                      confirmPlan: true,
                    })
                  }
                >
                  {t("Cloud-Plan starten")}
                </button>
              </fieldset>
            )}
            {job.errorCode && job.errorCode !== "runner_report_missing" && (
              <p role="alert">
                {t(
                  job.operation === "apply"
                    ? "Application-Apply fehlgeschlagen"
                    : "Cloud-Plan fehlgeschlagen",
                )}
                :{" "}
                {job.errorCode === "runner_start_failed" ? (
                  t(
                    "Der Runner konnte vor Ausführungsbeginn nicht starten. Es wurde keine Infrastruktur geändert. Starte einen neuen Cloud-Plan derselben Bestellung.",
                  )
                ) : (
                  <code>{job.errorCode}</code>
                )}
              </p>
            )}
            {job.summary && (
              <dl className="application-properties">
                <dt>{t("Anlegen")}</dt>
                <dd>{job.summary.resources.create}</dd>
                <dt>{t("Ändern")}</dt>
                <dd>{job.summary.resources.update}</dd>
                <dt>{t("Ersetzen")}</dt>
                <dd>{job.summary.resources.replace}</dd>
                <dt>{t("Löschen")}</dt>
                <dd>{job.summary.resources.delete}</dd>
                <dt>{t("Destruktive Änderungen")}</dt>
                <dd>{t(job.summary.destructive ? "Ja" : "Nein")}</dd>
              </dl>
            )}
            {job.summary?.iamMigration &&
              ["prepare", "cleanup"].includes(
                job.summary.iamMigration.phase,
              ) && (
                <section aria-label={t("Übergabe der Projektberechtigungen")}>
                  <h4>{t("Übergabe der Projektberechtigungen")}</h4>
                  <p>
                    {t(
                      job.summary.iamMigration.phase === "prepare"
                        ? "Schritt 1 von 2: Dieser Apply sichert den zentralen Owner und übernimmt historische direkte Rechte in den State. Die bisherigen Owner-Rechte bleiben zunächst erhalten. Danach ist ein weiterer Plan und Apply zum Entfernen nötig."
                        : "Schritt 2 von 2: Der zentrale Owner ist bereits abgesichert. Dieser Plan entfernt die bisherigen direkten Owner-Rechte. Geerbte Rechte aus Ordner oder Organisation bleiben unberührt.",
                    )}
                  </p>
                  <dl className="application-properties">
                    <dt>{t("In den State zu übernehmen")}</dt>
                    <dd>{job.summary.iamMigration.imports}</dd>
                    <dt>{t("Bisherige direkte Owner-Zuweisungen")}</dt>
                    <dd>{job.summary.iamMigration.pendingRemovals}</dd>
                  </dl>
                </section>
              )}
            {job.summary?.upgradeSafety?.iamActions && (
              <p role="status">
                {t(
                  "Dieser Plan entfernt oder ersetzt Projektrollen beziehungsweise Rollenzuweisungen. Solche Rechteänderungen sind nach der veröffentlichten Freigaberichtlinie zulässig; Löschungen oder Ersetzungen bestehender Infrastruktur bleiben gesperrt.",
                )}
              </p>
            )}
            {planView &&
              job.operation === "plan" &&
              job.status === "succeeded" &&
              job.requestedBy === session.user.id && (
                <>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      void loadPreview(job.id).catch((cause: unknown) =>
                        setError(
                          cause instanceof Error
                            ? cause.message
                            : "Die Ressourcen-Vorschau konnte nicht geladen werden.",
                        ),
                      )
                    }
                  >
                    {t("Ressourcen-Vorschau aktualisieren")}
                  </button>
                  {preview?.jobId === job.id && (
                    <div className="application-resource-preview">
                      <h4>
                        {t(
                          purpose === "drift"
                            ? "Cloud → Soll-Konfiguration"
                            : purpose === "destroy"
                              ? "Zu löschende Ressourcen"
                              : "Geplante Ressourcen",
                        )}
                      </h4>
                      {purpose === "drift" && (
                        <p>
                          {t(
                            "Prüfumfang: Ressourcen dieses Application-States. Nicht erfasste Cloud-Ressourcen sind nicht enthalten.",
                          )}
                        </p>
                      )}
                      {purpose === "drift" && (
                        <p>
                          {t(
                            "Abweichungen zwischen gespeichertem State und Cloud",
                          )}
                          : {preview.drift.length}
                        </p>
                      )}
                      {purpose === "drift" &&
                        preview.drift.map((resource) => (
                          <details
                            key={`drift:${resource.type}:${resource.name}:${JSON.stringify(resource.attributes)}`}
                          >
                            <summary>
                              {t("State → Cloud")} ·{" "}
                              {t(
                                resource.action === "delete"
                                  ? "Fehlt in der Cloud"
                                  : "Geändert in der Cloud",
                              )}{" "}
                              ·{" "}
                              <code>
                                {resource.type}.{resource.name}
                              </code>
                            </summary>
                            <dl className="application-properties">
                              {resource.attributes.map((attribute) => (
                                <div
                                  key={attribute.name}
                                  className="application-resource-attribute"
                                >
                                  <dt>{t(attribute.name)}</dt>
                                  <dd>
                                    {attribute.sensitive
                                      ? t("Sensibler Wert")
                                      : `${attribute.before ?? "-"} → ${attribute.unknown ? t("Erst nach Apply bekannt") : (attribute.after ?? "-")}`}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                        ))}
                      {preview.resources.map((resource) => (
                        <details
                          key={`${resource.type}:${resource.name}:${JSON.stringify(resource.attributes)}`}
                        >
                          <summary>
                            {t(
                              {
                                create: "Anlegen",
                                update: "Ändern",
                                replace: "Ersetzen",
                                delete: "Löschen",
                                read: "Lesen",
                                unchanged: "Unverändert",
                              }[resource.action],
                            )}{" "}
                            ·{" "}
                            {t(
                              applicationResourceNames[resource.type] ??
                                resource.type,
                            )}{" "}
                            ·{" "}
                            <code>
                              {resource.type}.{resource.name}
                            </code>
                          </summary>
                          <dl className="application-properties">
                            {resource.attributes.map((attribute) => (
                              <div
                                key={attribute.name}
                                className="application-resource-attribute"
                              >
                                <dt>{t(attribute.name)}</dt>
                                <dd>
                                  {attribute.sensitive ? (
                                    t("Sensibler Wert")
                                  ) : (
                                    <>
                                      {attribute.before !== null &&
                                        resource.action !== "create" && (
                                          <span>
                                            {String(attribute.before)} →{" "}
                                          </span>
                                        )}
                                      {attribute.unknown
                                        ? t("Erst nach Apply bekannt")
                                        : attribute.after === null
                                          ? "-"
                                          : String(attribute.after)}
                                    </>
                                  )}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      ))}
                      {purpose === "destroy" &&
                        applyEnabled &&
                        job.canApply && (
                          <label className="checkbox-label">
                            <input
                              type="checkbox"
                              checked={destroyConfirmed}
                              onChange={(event) =>
                                setDestroyConfirmed(event.target.checked)
                              }
                            />
                            {t(
                              "Ich bestätige das Löschen der Ressourcen dieser Application Landing Zone.",
                            )}
                          </label>
                        )}
                      {upgradeWizard &&
                        purpose === "standard" &&
                        applyEnabled &&
                        job.canApply &&
                        preview.artifactSha256 === job.artifactSha256 &&
                        applyReviewJob !==
                          `${job.id}:${job.artifactSha256}` && (
                          <button
                            type="button"
                            className="button"
                            disabled={busy || pending}
                            onClick={() =>
                              setApplyReviewJob(
                                `${job.id}:${job.artifactSha256}`,
                              )
                            }
                          >
                            {t("Weiter: Apply vorbereiten")}
                          </button>
                        )}
                      {upgradeWizard &&
                        job.canApply &&
                        !pending &&
                        applyReviewJob ===
                          `${job.id}:${job.artifactSha256}` && (
                          <section aria-label={t("Upgrade anwenden")}>
                            <h4 tabIndex={-1} ref={applyReviewHeading}>
                              {t("4. Upgrade anwenden")}
                            </h4>
                            <p>
                              {t(
                                "Der geprüfte Plan ist bereit. Erst die folgende Apply-Aktion ändert die Infrastruktur. Die Berechtigungen und die Gültigkeit dieses Plans werden beim Start erneut geprüft.",
                              )}
                            </p>
                            <button
                              type="button"
                              className="button secondary"
                              disabled={busy}
                              onClick={() => setApplyReviewJob("")}
                            >
                              {t("Zurück: Plan prüfen")}
                            </button>
                          </section>
                        )}
                      {purpose !== "drift" &&
                        applyEnabled &&
                        job.canApply &&
                        (!upgradeWizard ||
                          purpose !== "standard" ||
                          applyReviewJob ===
                            `${job.id}:${job.artifactSha256}`) && (
                          <button
                            type="button"
                            className="button primary"
                            disabled={
                              busy ||
                              pending ||
                              (purpose === "destroy" && !destroyConfirmed)
                            }
                            onClick={() =>
                              void mutate(`jobs/${job.id}/apply`, {
                                artifactSha256: preview.artifactSha256,
                                ...(purpose === "destroy"
                                  ? {
                                      confirmDestroy: true,
                                      instanceId: instance.id,
                                    }
                                  : {}),
                              })
                            }
                          >
                            {purpose === "destroy" && (
                              <Trash2 size={18} aria-hidden="true" />
                            )}
                            {t(
                              purpose === "destroy"
                                ? "Application Landing Zone löschen"
                                : upgradeWizard
                                  ? "Upgrade jetzt anwenden"
                                  : "Application Landing Zone erstellen",
                            )}
                          </button>
                        )}
                      {jobs.some(
                        (candidate) =>
                          candidate.operation === "apply" &&
                          candidate.planId === job.id,
                      ) && (
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() =>
                            onViewChange(
                              purpose === "destroy" ? "destroy" : "apply",
                            )
                          }
                        >
                          {t(
                            purpose === "destroy"
                              ? "Destroy anzeigen"
                              : "Apply anzeigen",
                          )}
                        </button>
                      )}
                      {purpose !== "drift" &&
                        applyEnabled &&
                        !job.canApply &&
                        !job.summary?.upgradeSafety &&
                        !jobs.some(
                          (candidate) =>
                            candidate.operation === "apply" &&
                            candidate.planId === job.id,
                        ) && (
                          <p>
                            {t(
                              "Dieser Plan ist nicht mehr ausführbar. Bitte einen neuen Cloud-Plan starten.",
                            )}
                          </p>
                        )}
                    </div>
                  )}
                </>
              )}
            {view === "plan" &&
              job.status === "prepared" &&
              !job.grantActive &&
              instance.requestedBy === session.user.id && (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy || pending}
                  onClick={() => {
                    setJobKey(crypto.randomUUID());
                  }}
                >
                  {t("Neuen Plan vorbereiten")}
                </button>
              )}
          </article>
        ))}
    </section>
  );
}

export function Applications({
  menu,
  crumbs,
  lastOrder,
  listButton,
  session,
  draft,
  onSelectConfiguration,
  templateEditor,
  configurationDirty = false,
  configurationSaved = false,
  configurationId = null,
  onEditTemplates,
  onTemplateEditingChange,
}: {
  session: Session | null;
  draft: CommonConfiguration | null;
  onSelectConfiguration: () => void;
  menu: HTMLDivElement | null;
  crumbs: HTMLSpanElement | null;
  lastOrder: { current: string | null };
  listButton: { current: HTMLButtonElement | null };
  templateEditor?: ReactNode;
  configurationDirty?: boolean;
  configurationSaved?: boolean;
  configurationId?: string | null;
  onEditTemplates?: () => void;
  onTemplateEditingChange?: (editing: boolean) => void;
}) {
  const [versions, setVersions] = useState<PublishedProjectTemplate[]>([]);
  const [instances, setInstances] = useState<ApplicationInstance[]>([]);
  const [versionId, setVersionId] = useState("");
  const [retirementEnabled, setRetirementEnabled] = useState(false);
  const [templateDeletionEnabled, setTemplateDeletionEnabled] = useState(false);
  const [confirmTemplateDeletion, setConfirmTemplateDeletion] = useState(false);
  const [deploymentPolicyEnabled, setDeploymentPolicyEnabled] = useState(false);
  const [orderDecisionEnabled, setOrderDecisionEnabled] = useState(false);
  const [orderDeletionEnabled, setOrderDeletionEnabled] = useState(false);
  const [runnerRevision, setRunnerRevision] = useState<string | null>(null);
  const [planJobsEnabled, setPlanJobsEnabled] = useState(false);
  const [executionLifecycleEnabled, setExecutionLifecycleEnabled] =
    useState(false);
  const [upgradesEnabled, setUpgradesEnabled] = useState(false);
  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [planEnabled, setPlanEnabled] = useState(false);
  const [applyEnabled, setApplyEnabled] = useState(false);
  const [recoveryReviewsEnabled, setRecoveryReviewsEnabled] = useState(false);
  const [stateRecoveryEnabled, setStateRecoveryEnabled] = useState(false);
  const [planRefresh, setPlanRefresh] = useState(0);
  const [delegationRequired, setDelegationRequired] = useState(false);
  const [nativeExecution, setNativeExecution] = useState(false);
  const [delegationEnabled, setDelegationEnabled] = useState(false);
  const [executionBindings, setExecutionBindings] = useState<
    {
      id: string;
      platformRevision: string;
      backendId: string;
      configuredBy: string;
    }[]
  >([]);
  const [executionBackends, setExecutionBackends] = useState<
    { id: string; bucket: string }[]
  >([]);
  const [executionRevision, setExecutionRevision] = useState("");
  const [executionBackend, setExecutionBackend] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [confirmOrderDecision, setConfirmOrderDecision] = useState(false);
  const [orderQuota, setOrderQuota] = useState<z.infer<
    typeof applicationOrderQuotaSchema
  > | null>(null);
  const [groupAccessEnabled, setGroupAccessEnabled] = useState(false);
  const [applicationGroups, setApplicationGroups] = useState<
    z.infer<typeof applicationGroupsSchema>
  >({ groups: [], members: [] });
  const [publicationGroupIds, setPublicationGroupIds] = useState<
    string[] | null
  >(null);
  const [versionGroupIds, setVersionGroupIds] = useState<string[]>([]);
  const [confirmGroupAccess, setConfirmGroupAccess] = useState(false);
  const [deploymentPolicy, setDeploymentPolicy] =
    useState<NonNullable<PublishedProjectTemplate["deploymentPolicy"]>>(
      "approval-required",
    );
  const [confirmRetirement, setConfirmRetirement] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [publicationStep, setPublicationStep] = useState<
    "version" | "upgrade" | "done"
  >("version");
  const [publishedVersion, setPublishedVersion] =
    useState<PublishedProjectTemplate | null>(null);
  const [upgradeEditor, setUpgradeEditor] = useState<
    "template" | "platform" | null
  >(null);
  const publicationHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (publicationStep !== "version") publicationHeading.current?.focus();
  }, [publicationStep]);
  const [contracts, setContracts] = useState<
    z.infer<typeof approvedContractSchema>[]
  >([]);
  const [platformRevision, setPlatformRevision] = useState("");
  const [expertMode, setExpertMode] = useState(false);
  const [showPublication, setShowPublication] = useState(false);
  const [activeTab, setActiveTab] = useState<string | null>(
    () => orderRoute().tab,
  );
  useEffect(() => {
    onTemplateEditingChange?.(activeTab === null || activeTab === "drafts");
  }, [activeTab, onTemplateEditingChange]);
  const [appliedPlatformsEnabled, setAppliedPlatformsEnabled] = useState(false);
  const [appliedPlatforms, setAppliedPlatforms] = useState<
    z.infer<typeof appliedPlatformsSchema>["platforms"]
  >([]);
  const [applyRunId, setApplyRunId] = useState("");
  const [appliedPreview, setAppliedPreview] = useState<
    (z.infer<typeof appliedPreviewSchema> & { session: Session }) | null
  >(null);
  const [technicalProfiles, setTechnicalProfiles] = useState<
    { id: string; name: string }[]
  >([]);
  const [credentialProfileId, setCredentialProfileId] = useState("");
  const [targetKey, setTargetKey] = useState("");
  const [contractCandidate, setContractCandidate] = useState<z.infer<
    typeof contractImportSchema
  > | null>(null);
  const [confirmApproval, setConfirmApproval] = useState(false);
  const [planInput, setPlanInput] = useState<z.infer<
    typeof planInputSchema
  > | null>(null);
  const [name, setName] = useState("");
  const [acceptLifetimeDeletion, setAcceptLifetimeDeletion] = useState(false);
  const [parameters, setParameters] = useState<Record<string, JsonValue>>({});
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<string | FormattedMessage>("");
  const [resource, setResource] = useState(() => orderRoute().resource);
  const selectedInstance = instances.find((item) => item.id === resource);
  useEffect(() => {
    if (selectedInstance) lastOrder.current = selectedInstance.id;
  }, [selectedInstance, lastOrder]);
  const [orderView, setOrderView] = useState<OrderView>(
    () => orderRoute().view,
  );
  useEffect(() => {
    if (
      selectedInstance?.id &&
      selectedInstance.deployed &&
      !new URLSearchParams(window.location.search).has("section")
    )
      setOrderView("overview");
  }, [selectedInstance?.id, selectedInstance?.deployed]);
  const [search, setSearch] = useState("");
  const [orderFilter, setOrderFilter] = useState("all");
  const [latestJobs, setLatestJobs] = useState<
    Record<string, OrderJob | undefined>
  >({});
  const reportLatestJob = useCallback((id: string, job?: OrderJob) => {
    setLatestJobs((previous) =>
      previous[id] === job ? previous : { ...previous, [id]: job },
    );
  }, []);
  const listPosition = useRef({ scroll: 0, opener: "" });
  const resetOrderForm = useCallback(() => {
    setPlanInput(null);
    setDecisionReason("");
    setConfirmOrderDecision(false);
  }, []);
  const restoreOrderList = useCallback(() => {
    window.requestAnimationFrame(() => {
      document
        .getElementById(listPosition.current.opener)
        ?.focus({ preventScroll: true });
      window.scrollTo(0, listPosition.current.scroll);
    });
  }, []);
  useEffect(() => {
    function restore() {
      const route = orderRoute();
      setResource(route.resource);
      setActiveTab(route.tab);
      setOrderView(route.view);
      resetOrderForm();
      if (route.tab === "orders" && !route.resource) restoreOrderList();
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [resetOrderForm, restoreOrderList]);
  function navigateOrders(
    tab: string,
    id?: string,
    view: OrderView = "plan",
    replace = false,
  ) {
    const url = new URL(window.location.href);
    url.searchParams.delete("notification");
    url.searchParams.set("tab", tab);
    if (id) url.searchParams.set("resource", id);
    else url.searchParams.delete("resource");
    if (id) url.searchParams.set("section", view);
    else url.searchParams.delete("section");
    if (url.href !== window.location.href)
      window.history[replace ? "replaceState" : "pushState"](
        { fromOrderList: !!id && orderRoute().tab === "orders" && !resource },
        "",
        url,
      );
    setResource(id ?? null);
    setActiveTab(tab);
    setOrderView(view);
    resetOrderForm();
    setNotice("");
    setError("");
  }
  function openOrder(item: ApplicationInstance, view?: OrderView) {
    listPosition.current = {
      scroll: window.scrollY,
      opener: "open-order-" + item.id,
    };
    navigateOrders(
      activeTab === "landing-zones" ? "landing-zones" : "orders",
      item.id,
      view ??
        (item.deployed ||
        orderApproval(item) === "pending" ||
        item.approval?.status === "rejected"
          ? "overview"
          : "plan"),
    );
    window.requestAnimationFrame(() =>
      document.getElementById("application-order-heading")?.focus(),
    );
  }
  function switchTab(tab: string) {
    if (tab === "orders" && resource && window.history.state?.fromOrderList) {
      window.history.back();
      return;
    }
    if (
      tab === "orders" ||
      tab === "retirement" ||
      resource ||
      orderRoute().tab
    )
      navigateOrders(tab);
    else setActiveTab(tab);
    if (tab === "orders" && resource) restoreOrderList();
  }
  const [upgradeWizardOrder, setUpgradeWizardOrder] = useState("");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!session) return;
      const [catalogue, orders, platforms] = await Promise.all([
        request("templates", session, undefined, signal),
        request("instances", session, undefined, signal),
        request("platform-contracts", session, undefined, signal),
      ]);
      if (signal?.aborted) return;
      const published = z
        .object({
          versions: z.array(publishedProjectTemplateSchema).max(200),
          orderQuota: applicationOrderQuotaSchema.optional(),
          retirementEnabled: z.boolean().default(false),
          templateDeletionEnabled: z.boolean().default(false),
          deploymentPolicyEnabled: z.boolean().default(false),
          groupAccessEnabled: z.boolean().default(false),
          appliedPlatformsEnabled: z.boolean().default(false),
        })
        .parse(catalogue);
      setVersions(published.versions);
      setOrderQuota(published.orderQuota ?? null);
      setRetirementEnabled(published.retirementEnabled);
      setTemplateDeletionEnabled(published.templateDeletionEnabled);
      setDeploymentPolicyEnabled(published.deploymentPolicyEnabled);
      setGroupAccessEnabled(published.groupAccessEnabled);
      setAppliedPlatformsEnabled(published.appliedPlatformsEnabled);
      if (
        published.appliedPlatformsEnabled &&
        (session.tenant?.kind !== "organisation" ||
          session.tenant.roles?.includes("platform-engineer"))
      ) {
        const applied = appliedPlatformsSchema.parse(
          await request("applied-platforms", session, undefined, signal),
        );
        if (signal?.aborted) return;
        setAppliedPlatforms(applied.platforms);
      } else setAppliedPlatforms([]);
      if (published.groupAccessEnabled) {
        const access = applicationGroupsSchema.parse(
          await request("groups", session, undefined, signal),
        );
        if (signal?.aborted) return;
        setApplicationGroups(access);
      } else setApplicationGroups({ groups: [], members: [] });
      const storedOrders = z
        .object({
          instances: z.array(applicationInstanceSchema).max(200),
          orderDecisionEnabled: z.boolean().default(false),
          orderDeletionEnabled: z.boolean().default(false),
          executionDelegationEnabled: z.boolean().default(false),
          planJobsEnabled: z.boolean().default(false),
          executionLifecycleEnabled: z.boolean().default(false),
          upgradesEnabled: z.boolean().default(false),
          execution: z
            .object({
              planEnabled: z.boolean(),
              applyEnabled: z.boolean(),
              recoveryReviewsEnabled: z.boolean().default(false),
              stateRecoveryEnabled: z.boolean().default(false),
              maintenanceEnabled: z.boolean().default(false),
              federatedExecutionEnabled: z.boolean().default(false),
              delegatedExecutionEnabled: z.boolean().default(false),
              acceleratorRevision: z
                .string()
                .regex(/^[0-9a-f]{40}$/)
                .nullable()
                .default(null),
            })
            .default({
              planEnabled: false,
              applyEnabled: false,
              recoveryReviewsEnabled: false,
              stateRecoveryEnabled: false,
              maintenanceEnabled: false,
              acceleratorRevision: null,
              federatedExecutionEnabled: false,
              delegatedExecutionEnabled: false,
            }),
        })
        .parse(orders);
      setInstances(storedOrders.instances);
      setOrderDecisionEnabled(storedOrders.orderDecisionEnabled);
      setOrderDeletionEnabled(storedOrders.orderDeletionEnabled);
      setRunnerRevision(storedOrders.execution.acceleratorRevision);
      setPlanJobsEnabled(storedOrders.planJobsEnabled);
      setExecutionLifecycleEnabled(storedOrders.executionLifecycleEnabled);
      setUpgradesEnabled(storedOrders.upgradesEnabled);
      setPlanEnabled(storedOrders.execution.planEnabled);
      setApplyEnabled(storedOrders.execution.applyEnabled);
      setRecoveryReviewsEnabled(storedOrders.execution.recoveryReviewsEnabled);
      setStateRecoveryEnabled(storedOrders.execution.stateRecoveryEnabled);
      setMaintenanceEnabled(storedOrders.execution.maintenanceEnabled);
      setDelegationRequired(storedOrders.execution.delegatedExecutionEnabled);
      const native = storedOrders.execution?.federatedExecutionEnabled === true;
      setNativeExecution(native);
      setDelegationEnabled(storedOrders.executionDelegationEnabled);
      if (storedOrders.executionDelegationEnabled) {
        const bindings = z
          .object({
            bindings: z
              .array(
                z.object({
                  id: z.uuid(),
                  platformRevision: z.uuid(),
                  backendId: z.uuid(),
                  configuredBy: z.uuid(),
                }),
              )
              .max(200),
          })
          .parse(
            await request("execution-bindings", session, undefined, signal),
          );
        if (signal?.aborted) return;
        setExecutionBindings(bindings.bindings);
        if (
          !native &&
          (session.tenant?.kind !== "organisation" ||
            session.tenant.roles?.includes("platform-engineer"))
        ) {
          const response = await fetch("/api/v1/backends", {
            credentials: "same-origin",
            headers: { "x-lzc-tenant": session.tenant?.id ?? "" },
            ...(signal ? { signal } : {}),
          });
          if (!response.ok)
            throw new Error("State Backends konnten nicht geladen werden.");
          const backends = z
            .object({
              backends: z
                .array(
                  z.object({
                    id: z.uuid(),
                    descriptor: z.object({ bucket: z.string() }),
                  }),
                )
                .max(100),
            })
            .parse(await response.json());
          if (signal?.aborted) return;
          setExecutionBackends(
            backends.backends.map((item) => ({
              id: item.id,
              bucket: item.descriptor.bucket,
            })),
          );
        }
      }
      setContracts(
        z
          .object({ contracts: z.array(approvedContractSchema).max(200) })
          .parse(platforms).contracts,
      );
      if (
        session.tenant?.kind !== "organisation" ||
        session.tenant.roles?.includes("platform-engineer")
      ) {
        const response = await fetch("/api/v1/credentials", {
          headers: { "x-lzc-tenant": session.tenant?.id ?? "" },
          ...(signal ? { signal } : {}),
        });
        if (!response.ok)
          throw new Error(
            "Technische STACKIT-Zugänge konnten nicht geladen werden.",
          );
        const stored = z
          .object({
            profiles: z
              .array(
                z.object({
                  id: z.uuid(),
                  name: z.string(),
                  state: z.string(),
                  keyId: z.string().nullable().optional(),
                }),
              )
              .max(20),
          })
          .parse(await response.json())
          .profiles.filter((item) =>
            native
              ? item.state === "federation_pending" && item.keyId === null
              : item.state === "stored",
          );
        if (signal?.aborted) return;
        setTechnicalProfiles(stored);
        setCredentialProfileId((previous) =>
          stored.some((item) => item.id === previous)
            ? previous
            : stored.length === 1
              ? (stored[0]?.id ?? "")
              : "",
        );
      }
      setLoaded(true);
    },
    [session],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).catch((cause: unknown) => {
      if (!controller.signal.aborted)
        setError(
          cause instanceof Error
            ? cause.message
            : "Der Katalog konnte nicht geladen werden.",
        );
    });
    return () => controller.abort();
  }, [load]);
  if (!session)
    return (
      <section>
        <h2>
          {t(templateEditor ? "Template-Entwürfe" : "Anmeldung erforderlich")}
        </h2>
        <p>{t("Bitte melde dich für Application Landing Zones an.")}</p>
        {templateEditor}
      </section>
    );

  const canPublish =
    session.tenant?.kind !== "organisation" ||
    session.tenant.roles?.includes("platform-engineer");
  const currentPreview =
    appliedPreview?.session === session ? appliedPreview : null;
  const visibleCandidate = appliedPlatformsEnabled
    ? currentPreview?.document
    : contractCandidate;
  const tabs = [
    { id: "landing-zones", label: "Meine Landing Zones" },
    { id: "catalogue", label: "Katalog" },
    { id: "orders", label: "Bestellungen" },
    ...(canPublish
      ? [
          { id: "drafts", label: "Vorlagen" },
          ...(expertMode
            ? [
                { id: "platform", label: "Plattformanbindung" },
                { id: "publish", label: "Veröffentlichung" },
              ]
            : publishedVersion
              ? [{ id: "publish", label: "Bereitstellung abschließen" }]
              : []),
        ]
      : []),
    {
      id: "retirement",
      label: selectedInstance ? "Alle Rückbauten" : "Rückbau",
    },
    ...(canPublish && expertMode ? [{ id: "archive", label: "Archiv" }] : []),
  ];
  const selectedTab = tabs.some((tab) => tab.id === activeTab)
    ? activeTab
    : canPublish
      ? "drafts"
      : "catalogue";
  const matchesOrder = (item: ApplicationInstance) =>
    (orderFilter !== "mine" || item.requestedBy === session.user.id) &&
    (orderFilter !== "attention" ||
      orderApproval(item) === "pending" ||
      ["failed", "reconciliation_required"].includes(
        latestJobs[item.id]?.status ?? "",
      ) ||
      latestJobs[item.id]?.canApply) &&
    (item.name + " " + item.id)
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase());
  const publicationAccess =
    publicationGroupIds ??
    applicationGroups.groups
      .filter((group) => group.isDefault)
      .map((group) => group.id);
  const drafts =
    canPublish && draft
      ? projectTemplates(draft).filter((item) => item.kind !== "sandbox")
      : [];
  const archived = selectedTab === "archive";
  const visibleVersions = versions.filter(
    (item) => Boolean(item.retiredAt) === archived,
  );
  const selected = visibleVersions.find((item) => item.id === versionId);
  const detailVersion = versions.find(
    (item) => item.id === selectedInstance?.versionId,
  );
  const publicationTemplate = drafts.find((item) => item.id === templateId);
  const executionContract = contracts.find(
    (item) => item.document.revision === executionRevision,
  );
  const publicationContract = contracts.find(
    (item) => item.document.revision === platformRevision,
  );
  const targets = publicationTargets(
    publicationContract ?? null,
    publicationTemplate,
  );
  const inputs = selected
    ? templateParameterFields.filter(
        (field) =>
          selected.template.parameterPolicy?.fields[field.path]?.source ===
            "input" &&
          (!field.path.startsWith("observability.") ||
            field.path === "observability.enabled" ||
            templateObservabilityConfigurable(selected.template)),
      )
    : [];
  function changeParameter(path: string, value: JsonValue) {
    setParameters((previous) => ({ ...previous, [path]: value }));
    setIdempotencyKey(crypto.randomUUID());
    setNotice("");
  }
  function selectVersion(nextVersionId: string) {
    setVersionId(nextVersionId);
    setConfirmRetirement(false);
    setConfirmTemplateDeletion(false);
    const version = versions.find((item) => item.id === nextVersionId);
    setVersionGroupIds(version?.allowedGroupIds ?? []);
    setConfirmGroupAccess(false);
    const defaults: Record<string, JsonValue> = {};
    for (const [path, source] of Object.entries(
      version?.template.parameterPolicy?.fields ?? {},
    ))
      if (source.source === "input" && source.default !== undefined)
        defaults[path] = structuredClone(source.default);
      else if (
        source.source === "input" &&
        templateParameterFields.some(
          (field) => field.path === path && field.type === "boolean",
        )
      )
        defaults[path] = false;
    setParameters(defaults);
    setName("");
    setAcceptLifetimeDeletion(false);
    setIdempotencyKey(crypto.randomUUID());
    setNotice("");
  }
  async function publishGuided(input: {
    templateId: string;
    preview: PublicationPreview;
    credentialId: string;
    backendId: string;
    targetKey: string;
    allowedGroupIds: string[];
    direct: boolean;
    signal: AbortSignal;
  }) {
    if (!session || configurationDirty || !configurationSaved)
      throw new Error("Speichere zuerst die Konfiguration.");
    const template = drafts.find((item) => item.id === input.templateId);
    if (!template) throw new Error("Template wählen");
    const issues = applicationPlanScopeIssues(
      template,
      template.settings,
      runnerRevision ?? "",
    );
    if (issues.length) throw new Error(issues[0]);
    const ensureCurrent = () => {
      if (input.signal.aborted) throw new DOMException("Aborted", "AbortError");
    };
    ensureCurrent();
    const approved = approvedContractSchema.parse(
      await request(
        "applied-platforms/approve",
        session,
        {
          source: input.preview.source,
          confirmApproval: true,
          credentialProfileId: input.credentialId,
        },
        input.signal,
      ),
    );
    ensureCurrent();
    if (
      delegationEnabled &&
      !executionBindings.some(
        (binding) => binding.platformRevision === approved.document.revision,
      )
    ) {
      await request(
        `platform-contracts/${approved.document.revision}/execution`,
        session,
        {
          enabled: true,
          ...(input.backendId ? { stateBackendId: input.backendId } : {}),
          confirmExecution: true,
        },
        input.signal,
      );
      ensureCurrent();
    }
    const published = publishedProjectTemplateSchema.parse(
      await request(
        "templates",
        session,
        {
          template,
          ...(runnerRevision ? { acceleratorRevision: runnerRevision } : {}),
          ...(deploymentPolicyEnabled
            ? {
                deploymentPolicy: input.direct ? "direct" : "approval-required",
              }
            : {}),
          ...(groupAccessEnabled
            ? { allowedGroupIds: input.allowedGroupIds }
            : {}),
          platformRevision: approved.document.revision,
          targetKey: input.targetKey,
        },
        input.signal,
      ),
    );
    ensureCurrent();
    setVersions((current) => [
      published,
      ...current.filter((item) => item.id !== published.id),
    ]);
    setPublishedVersion(published);
    setPublicationStep(upgradesEnabled ? "upgrade" : "done");
    setActiveTab("publish");
    setShowPublication(false);
    // Publication has succeeded. A refresh failure must never invite a duplicate publication.
    try {
      await load(input.signal);
    } catch {
      if (!input.signal.aborted)
        setError(
          "Die Version wurde veröffentlicht, aber der Katalog konnte nicht aktualisiert werden. Veröffentliche sie nicht erneut; lade die Seite später neu.",
        );
    }
  }
  async function publish() {
    if (!session || busy) return;
    const template = drafts.find((item) => item.id === templateId);
    if (!template) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const published = publishedProjectTemplateSchema.parse(
        await request("templates", session, {
          template,
          ...(runnerRevision ? { acceleratorRevision: runnerRevision } : {}),
          ...(deploymentPolicyEnabled ? { deploymentPolicy } : {}),
          ...(groupAccessEnabled ? { allowedGroupIds: publicationAccess } : {}),
          ...(platformRevision && targetKey
            ? { platformRevision, targetKey }
            : {}),
        }),
      );
      setVersions((current) => [
        ...current.filter((item) => item.id !== published.id),
        published,
      ]);
      setPublishedVersion(published);
      setPublicationStep(upgradesEnabled ? "upgrade" : "done");
      setNotice(
        formatMessage(
          "{{value0}} · Version {{value1}} veröffentlicht. Es wurde kein Plan oder Apply gestartet.",
          { value0: published.template.name, value1: published.version },
        ),
      );
      try {
        await load();
      } catch {
        setError(
          "Die Version wurde veröffentlicht, aber der Katalog konnte nicht aktualisiert werden. Veröffentliche sie nicht erneut; lade die Seite später neu.",
        );
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Veröffentlichung fehlgeschlagen.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function retire() {
    if (
      !session ||
      !selected ||
      selected.retiredAt ||
      !canPublish ||
      !retirementEnabled ||
      !confirmRetirement ||
      busy
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      z.object({
        versionId: z.uuid(),
        retiredAt: z.iso.datetime(),
        retiredBy: z.uuid(),
      }).parse(
        await request(`templates/${selected.id}/retire`, session, {
          confirmRetirement: true,
        }),
      );
      await load();
      setConfirmRetirement(false);
      setActiveTab("archive");
      setNotice(
        formatMessage("{{value0}} · Version {{value1}} stillgelegt.", {
          value0: selected.template.name,
          value1: selected.version,
        }),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Template-Version konnte nicht stillgelegt werden.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteTemplate() {
    if (
      !session ||
      !selected?.canDelete ||
      !selected.retiredAt ||
      !canPublish ||
      !templateDeletionEnabled ||
      !confirmTemplateDeletion ||
      busy
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      z.object({ versionId: z.uuid(), deletedAt: z.iso.datetime() }).parse(
        await request(`templates/${selected.id}/delete`, session, {
          confirmDeletion: true,
        }),
      );
      setVersionId("");
      setConfirmTemplateDeletion(false);
      await load();
      setNotice(
        formatMessage("{{value0}} · Version {{value1}} gelöscht.", {
          value0: selected.template.name,
          value1: selected.version,
        }),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Template-Version konnte nicht gelöscht werden.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeGroupAccess(
    path: string,
    input: Record<string, unknown>,
  ) {
    if (!session || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      z.object({ id: z.uuid() }).parse(await request(path, session, input));
      await load();
      setConfirmGroupAccess(false);
      setNotice("Gruppenänderung gespeichert.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Gruppenänderung fehlgeschlagen.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function importContract(file: File | undefined) {
    setContractCandidate(null);
    setConfirmApproval(false);
    setError("");
    if (!file) return;
    try {
      if (file.size > 200000) throw new Error("Plattformvertrag ist zu groß.");
      const parsed: unknown = JSON.parse(await file.text());
      const full = platformContractSchema.safeParse(parsed);
      if (full.success && full.data.tenant_id !== session?.tenant?.id)
        throw new Error(
          "Der Plattformvertrag gehört zu einem anderen Arbeitsbereich.",
        );
      setContractCandidate(
        contractImportSchema.parse(
          full.success
            ? {
                schema_version: full.data.schema_version,
                organization_id: full.data.organization_id,
                targets: full.data.targets,
              }
            : parsed,
        ),
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Ungültiger Plattformvertrag.",
      );
    }
  }
  async function previewAppliedContract() {
    if (!session || !applyRunId || busy) return;
    setBusy(true);
    setError("");
    setAppliedPreview(null);
    setConfirmApproval(false);
    try {
      const preview = appliedPreviewSchema.parse(
        await request(`applied-platforms/${applyRunId}/preview`, session),
      );
      setAppliedPreview({ ...preview, session });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Plattform konnte nicht geprüft werden.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function approveContract() {
    if (
      !session ||
      busy ||
      !visibleCandidate ||
      !confirmApproval ||
      !credentialProfileId
    )
      return;
    setBusy(true);
    setError("");
    try {
      const approved = approvedContractSchema.parse(
        await request(
          appliedPlatformsEnabled
            ? "applied-platforms/approve"
            : "platform-contracts",
          session,
          {
            ...(appliedPlatformsEnabled
              ? { source: currentPreview?.source }
              : contractCandidate),
            confirmApproval: true,
            credentialProfileId,
          },
        ),
      );
      await load();
      setPlatformRevision(approved.document.revision);
      setExecutionRevision(approved.document.revision);
      setExecutionBackend("");
      setTargetKey("");
      setContractCandidate(null);
      setAppliedPreview(null);
      setConfirmApproval(false);
      setNotice(
        "Plattformvertrag freigegeben. Es wurden keine Cloud-Ressourcen geändert.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Freigabe fehlgeschlagen.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function order() {
    if (
      !session ||
      !selected ||
      selected.retiredAt ||
      selected.platformRetiring ||
      busy
    )
      return;
    setError("");
    setNotice("");
    const input = {
      versionId: selected.id,
      idempotencyKey,
      name,
      parameters,
      ...(acceptLifetimeDeletion
        ? { acceptLifetimeDeletion: true as const }
        : {}),
    };
    try {
      resolveApplicationOrder(selected, input);
      setBusy(true);
      const instance = applicationInstanceSchema.parse(
        await request("instances", session, input),
      );
      setInstances((previous) => [
        instance,
        ...previous.filter((item) => item.id !== instance.id),
      ]);
      openOrder(instance);
      if (
        instance.deploymentPolicy === "direct" &&
        planEnabled &&
        instance.executionConfigured &&
        applicationPlanScopeIssues(
          selected.template,
          instance.settings,
          selected.acceleratorRevision,
        ).length === 0
      ) {
        try {
          await request(`instances/${instance.id}/plan`, session, {
            idempotencyKey,
          });
        } catch (cause) {
          setNotice(
            "Bestellung gespeichert. Der Planstart wurde nicht bestätigt. Prüfe den Planstatus in dieser Bestellung.",
          );
          if (cause instanceof Error) setError(cause.message);
          return;
        } finally {
          setPlanRefresh((previous) => previous + 1);
        }
        setNotice("Bestellung gespeichert. Cloud-Plan gestartet.");
      } else {
        setNotice(
          "Bestellung gespeichert. Es wurden keine Cloud-Ressourcen erzeugt.",
        );
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Bestellung fehlgeschlagen. Ein erneuter Versuch verwendet denselben Bestellschlüssel.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function decideOrder(decision: "approved" | "rejected") {
    if (!session || !selectedInstance || !confirmOrderDecision) return;
    setBusy(true);
    setError("");
    try {
      const updated = applicationInstanceSchema.parse(
        await request(`instances/${selectedInstance.id}/decision`, session, {
          decision,
          reason: decisionReason,
          confirmDecision: true,
        }),
      );
      setInstances((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item)),
      );

      setConfirmOrderDecision(false);
      setDecisionReason("");
      setPlanInput(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Bestellentscheidung fehlgeschlagen.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteOrder(ordered = selectedInstance) {
    if (
      !session ||
      !(ordered?.canDelete || ordered?.canArchive) ||
      busy ||
      !window.confirm(
        t(
          ordered.canArchive
            ? "Diese Bestellung archivieren? Cloud-Ressourcen, State und Ausführungshistorie bleiben erhalten. Die Bestellung verschwindet aus der aktiven Liste."
            : "Diese Bestellung löschen? Es werden keine Cloud-Ressourcen gelöscht.",
        ),
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await request(
        `instances/${ordered.id}`,
        session,
        ordered.canArchive
          ? { confirmArchive: true }
          : { confirmDeletion: true },
        undefined,
        "DELETE",
      );
      setInstances((previous) =>
        previous.filter((item) => item.id !== ordered.id),
      );
      if (selectedInstance?.id === ordered.id)
        navigateOrders("orders", undefined, "plan", true);
      setNotice(
        ordered.canArchive ? "Bestellung archiviert." : "Bestellung gelöscht.",
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Bestellung konnte nicht gelöscht werden.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function configureExecution(enabled: boolean) {
    if (
      !session ||
      !executionRevision ||
      busy ||
      (enabled && !nativeExecution && !executionBackend)
    )
      return;
    if (
      !enabled &&
      !window.confirm(
        t(
          "Ausführungsberechtigung widerrufen? Weitere Runner-Zugriffe werden gesperrt.",
        ),
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await request(
        `platform-contracts/${executionRevision}/execution`,
        session,
        enabled
          ? {
              enabled: true,
              ...(!nativeExecution ? { stateBackendId: executionBackend } : {}),
              confirmExecution: true,
            }
          : { enabled: false, confirmRevocation: true },
      );
      await load();
      setNotice(
        enabled
          ? "Plattform-Ausführung eingerichtet."
          : "Ausführungsberechtigung widerrufen.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Plattform-Ausführung konnte nicht geändert werden.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function checkPlanInput() {
    if (!session || !selectedInstance || busy) return;
    setBusy(true);
    setPlanInput(null);
    setError("");
    try {
      const prepared = planInputSchema.parse(
        await request(
          `instances/${selectedInstance.id}/plan-input`,
          session,
          {},
        ),
      );
      if (
        prepared.plan.stateKey !== selectedInstance.stateKey ||
        prepared.plan.requestedBy !== session.user.id
      )
        throw new Error("Plan-Input gehört nicht zu dieser Bestellung.");
      setPlanInput(prepared);
      if (selectedInstance.settings.owner_email == null) await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Plan-Input konnte nicht geprüft werden.",
      );
    } finally {
      setBusy(false);
    }
  }
  const orderSteps = [
    { id: "overview", label: "Übersicht" },
    { id: "configuration", label: "Konfiguration" },
    ...(executionLifecycleEnabled || upgradesEnabled
      ? ([{ id: "updates", label: "Updates" }] as const)
      : []),
    { id: "plan", label: "Plan" },
    { id: "apply", label: "Apply" },
    ...(maintenanceEnabled
      ? ([
          { id: "drift", label: "Drift" },
          { id: "destroy", label: "Rückbau" },
        ] as const)
      : []),
    { id: "history", label: "Verlauf" },
  ] as const;
  const previous = instances.find((item) => item.id === lastOrder.current);
  const listLabel = t(
    tabs.find((tab) => tab.id === selectedTab)?.label ?? "Bestellungen",
  );
  const activeStep = orderSteps.find((step) => step.id === orderView);
  return (
    <div className="application-self-service">
      {menu &&
        createPortal(
          <>
            <div
              aria-orientation="vertical"
              role="tablist"
              aria-label={t("Application Landing Zones")}
            >
              {tabs.map((tab, index) => (
                <button
                  key={tab.id}
                  id={`application-tab-${tab.id}`}
                  ref={
                    selectedInstance && tab.id === "landing-zones"
                      ? listButton
                      : null
                  }
                  type="button"
                  role="tab"
                  aria-selected={selectedTab === tab.id}
                  aria-controls={`application-panel-${tab.id}`}
                  tabIndex={selectedTab === tab.id ? 0 : -1}
                  onClick={() => switchTab(tab.id)}
                  onKeyDown={(event) => {
                    const next =
                      event.key === "ArrowRight" || event.key === "ArrowDown"
                        ? (index + 1) % tabs.length
                        : event.key === "ArrowLeft" || event.key === "ArrowUp"
                          ? (index + tabs.length - 1) % tabs.length
                          : event.key === "Home"
                            ? 0
                            : event.key === "End"
                              ? tabs.length - 1
                              : null;
                    if (next === null) return;
                    event.preventDefault();
                    const target = tabs[next];
                    if (!target) return;
                    switchTab(target.id);
                    document
                      .getElementById(`application-tab-${target.id}`)
                      ?.focus();
                  }}
                >
                  {t(tab.label)}
                </button>
              ))}
            </div>

            {selectedInstance ? (
              <div className="zone-detail">
                <strong className="zone-name">{selectedInstance.name}</strong>{" "}
                <div
                  aria-orientation="vertical"
                  role="tablist"
                  aria-label={t("Bestellablauf")}
                >
                  {orderSteps.map((tab, index, tabs) => (
                    <button
                      key={tab.id}
                      id={`application-order-tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={orderView === tab.id}
                      aria-controls={`application-order-panel-${tab.id === "configuration" ? "configuration" : tab.id === "overview" ? "overview" : tab.id === "updates" ? "updates" : "execution"}`}
                      tabIndex={orderView === tab.id ? 0 : -1}
                      onClick={() => setOrderView(tab.id)}
                      onKeyDown={(event) => {
                        const next =
                          event.key === "ArrowRight" ||
                          event.key === "ArrowDown"
                            ? (index + 1) % tabs.length
                            : event.key === "ArrowLeft" ||
                                event.key === "ArrowUp"
                              ? (index + tabs.length - 1) % tabs.length
                              : event.key === "Home"
                                ? 0
                                : event.key === "End"
                                  ? tabs.length - 1
                                  : null;
                        if (next === null) return;
                        event.preventDefault();
                        const target = tabs[next];
                        if (!target) return;
                        setOrderView(target.id);
                        document
                          .getElementById(`application-order-tab-${target.id}`)
                          ?.focus();
                      }}
                    >
                      {t(tab.label)}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              previous && (
                <button
                  className="zone-name"
                  type="button"
                  onClick={() => openOrder(previous)}
                >
                  {previous.name}
                </button>
              )
            )}
          </>,
          menu,
        )}
      {crumbs &&
        createPortal(
          <>
            <a
              href="/applications?tab=landing-zones"
              onClick={(event) => {
                event.preventDefault();
                switchTab("landing-zones");
              }}
            >
              {t("Application Landing Zones")}
            </a>
            <span aria-hidden="true">/</span>
            {selectedInstance ? (
              <>
                <button
                  type="button"
                  onClick={() => switchTab(selectedTab ?? "orders")}
                >
                  {listLabel}
                </button>
                <span aria-hidden="true">/</span>
                <button type="button" onClick={() => setOrderView("overview")}>
                  {selectedInstance.name}
                </button>
                <span aria-hidden="true">/</span>
                <span aria-current="page">
                  {t(activeStep?.label ?? "Übersicht")}
                </span>
              </>
            ) : (
              <span aria-current="page">{listLabel}</span>
            )}
          </>,
          crumbs,
        )}
      {orderQuota &&
        selectedTab !== "landing-zones" &&
        selectedTab !== "retirement" &&
        !(selectedTab === "orders" && resource) && (
          <ApplicationOrderQuota
            quota={orderQuota}
            canManage={!!canPublish}
            onSave={async (input) => {
              const saved = applicationOrderQuotaSchema.parse(
                await request("order-quota", session, input),
              );
              setOrderQuota(saved);
            }}
          />
        )}

      {canPublish && (
        <button
          type="button"
          className="button secondary"
          aria-pressed={expertMode}
          onClick={() => {
            setExpertMode((value) => !value);
            switchTab("drafts");
          }}
        >
          {t(expertMode ? "Zurück zum einfachen Ablauf" : "Erweitert")}
        </button>
      )}
      <section
        id="application-panel-retirement"
        role="tabpanel"
        aria-labelledby="application-tab-retirement"
        hidden={selectedTab !== "retirement"}
      >
        <RetirementPanel session={session} standalone />
      </section>
      {error && (
        <p role="alert" className="validation-box">
          {t(error)}
        </p>
      )}
      {notice && (
        <p role="status" className="info-banner">
          {t(notice)}
        </p>
      )}
      {!loaded && !error && (
        <p role="status">{t("Application Landing Zones werden geladen.")}</p>
      )}
      {canPublish && (
        <section
          id="application-panel-drafts"
          role="tabpanel"
          aria-labelledby="application-tab-drafts"
          hidden={selectedTab !== "drafts"}
        >
          <h2>{t("Vorlagen")}</h2>
          <p>
            {t(
              "Definiere die bestellbaren Landing Zones, speichere deine Konfiguration und stelle die Vorlagen für dein Team bereit.",
            )}
          </p>
          <button
            type="button"
            className="button secondary"
            onClick={onSelectConfiguration}
          >
            {t("Konfiguration auswählen")}
          </button>
          {draft && (
            <p>
              {t("Geöffnete Konfiguration")}: <strong>{draft.name}</strong>
            </p>
          )}
          <div
            hidden={
              showPublication &&
              !expertMode &&
              !configurationDirty &&
              configurationSaved
            }
          >
            {templateEditor ?? (
              <p>
                {t(
                  "Öffne eine Plattformkonfiguration, um ihre Template-Entwürfe hier zu bearbeiten.",
                )}
              </p>
            )}
            {draft && !templateEditor && onEditTemplates && (
              <button
                type="button"
                className="button secondary"
                onClick={onEditTemplates}
              >
                {t("Template-Entwürfe bearbeiten")}
              </button>
            )}
            {(configurationDirty || (draft && !configurationSaved)) && (
              <p role="status">
                {t(
                  "Speichere zuerst die Konfiguration. Nicht gespeicherte Änderungen sind noch nicht für den nächsten Schritt gesichert.",
                )}
              </p>
            )}
            <button
              type="button"
              className="button primary"
              disabled={!draft || !configurationSaved || configurationDirty}
              onClick={() =>
                expertMode ? setActiveTab("platform") : setShowPublication(true)
              }
            >
              {t(
                expertMode
                  ? "Weiter: Plattformanbindung"
                  : "Vorlagen bereitstellen",
              )}
            </button>
          </div>
          {showPublication && !expertMode && (
            <button
              type="button"
              className="button secondary"
              onClick={() => setShowPublication(false)}
            >
              {t("Zurück zu den Vorlagen")}
            </button>
          )}
          {showPublication &&
            !expertMode &&
            draft &&
            configurationSaved &&
            !configurationDirty && (
              <ApplicationPublication
                key={`${configurationId}:${JSON.stringify(draft)}:${session.user.id}`}
                draft={draft}
                configurationId={configurationId}
                platforms={appliedPlatforms}
                profiles={technicalProfiles}
                backends={executionBackends}
                delegationEnabled={delegationEnabled}
                deploymentPolicyEnabled={deploymentPolicyEnabled}
                groups={groupAccessEnabled ? applicationGroups.groups : null}
                defaultGroupIds={publicationAccess}
                preview={async (id, signal) =>
                  appliedPreviewSchema.parse(
                    await request(
                      `applied-platforms/${id}/preview`,
                      session,
                      undefined,
                      signal,
                    ),
                  )
                }
                credentialEditor={
                  <details>
                    <summary>{t("Neuen Zugang anlegen")}</summary>
                    <Credentials
                      session={session}
                      createOnly
                      onCreated={() => {
                        void load().catch(() =>
                          setError(
                            "Technische STACKIT-Zugänge konnten nicht geladen werden.",
                          ),
                        );
                      }}
                    />
                  </details>
                }
                publish={publishGuided}
                onAdvanced={() => {
                  setExpertMode(true);
                  setActiveTab("platform");
                }}
              />
            )}
        </section>
      )}
      {canPublish && (
        <section
          id="application-panel-platform"
          role="tabpanel"
          aria-labelledby="application-tab-platform"
          hidden={selectedTab !== "platform"}
        >
          <h2>{t("2. Plattform anbinden und Ausführung einrichten")}</h2>
          <div className="field">
            <label htmlFor="application-technical-profile">
              {t("Technischer STACKIT-Zugang")}
            </label>
            <select
              id="application-technical-profile"
              value={credentialProfileId}
              disabled={busy}
              onChange={(event) => setCredentialProfileId(event.target.value)}
            >
              <option value="">{t("Gespeicherten Zugang wählen")}</option>
              {technicalProfiles.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          {appliedPlatformsEnabled ? (
            <>
              <div className="field">
                <label htmlFor="application-applied-platform">
                  {t("Erfolgreicher Plattform-Apply")}
                </label>
                <select
                  id="application-applied-platform"
                  value={applyRunId}
                  disabled={busy}
                  onChange={(event) => {
                    setApplyRunId(event.target.value);
                    setAppliedPreview(null);
                    setConfirmApproval(false);
                  }}
                >
                  <option value="">{t("Apply-Lauf wählen")}</option>
                  {appliedPlatforms.map((platform) => (
                    <option key={platform.id} value={platform.id}>
                      {platform.configurationName}
                      {platform.configurationRevision
                        ? ` · ${t("Revision")} ${platform.configurationRevision}`
                        : ""}{" "}
                      · {t("Apply")}{" "}
                      {new Date(platform.finishedAt).toLocaleString(
                        currentLanguage(),
                      )}
                    </option>
                  ))}
                </select>
              </div>
              {loaded && !appliedPlatforms.length && (
                <>
                  <p className="field-hint">
                    {t(
                      "Die Organisationsrechte werden bei der Anmeldung und während der Sitzung automatisch geprüft. Hier erscheinen erfolgreiche Plattform-Applies auf dem aktuellen, entsperrten State.",
                    )}
                  </p>
                  <p role="status">
                    {t(
                      session.stackitOrganizationProof === "denied"
                        ? "Die Apply-Auswahl ist wegen fehlender persönlicher Organisationsrechte gesperrt."
                        : session.stackitOrganizationProof === "unavailable" ||
                            session.stackitOrganizationProof ===
                              "reauthentication-required"
                          ? "Die Apply-Auswahl wartet auf einen gültigen persönlichen Organisationsnachweis."
                          : "Kein aktueller erfolgreicher Plattform-Apply verfügbar.",
                    )}
                  </p>
                </>
              )}
              <button
                type="button"
                className="button"
                disabled={busy || !applyRunId}
                onClick={() => void previewAppliedContract()}
              >
                {t("Plattform prüfen")}
              </button>
            </>
          ) : (
            <details>
              <summary>{t("Kompatibilitätsimport")}</summary>
              <div className="field">
                <label htmlFor="application-contract-import">
                  {t("Plattform-Outputs · JSON-Vertrag")}
                </label>
                <input
                  id="application-contract-import"
                  type="file"
                  accept=".json,application/json"
                  disabled={busy}
                  onChange={(event) =>
                    void importContract(event.target.files?.[0])
                  }
                />
              </div>
            </details>
          )}
          {visibleCandidate && (
            <>
              <dl className="application-properties">
                <dt>{t("Organisation")}</dt>
                <dd>{visibleCandidate.organization_id}</dd>
                {currentPreview && (
                  <>
                    <dt>{t("State-Version")}</dt>
                    <dd>{currentPreview.source.stateVersion}</dd>
                    <dt>{t("Apply-Lauf")}</dt>
                    <dd>{currentPreview.source.applyRunId}</dd>
                  </>
                )}
                {Object.entries(visibleCandidate.targets).map(
                  ([key, target]) => (
                    <div key={key}>
                      <dt>
                        {key} · {target.region} ·{" "}
                        {target.corporate ? t("Corporate") : t("Public")}
                      </dt>
                      <dd>
                        {t("Ordner")}
                        <code>{target.folder_id}</code>
                      </dd>
                    </div>
                  ),
                )}
              </dl>
              <label className="toggle-label">
                <input
                  type="checkbox"
                  checked={confirmApproval}
                  disabled={busy}
                  onChange={(event) => setConfirmApproval(event.target.checked)}
                />
                {t("Angewendete Plattform-Outputs und Zielordner geprüft")}
              </label>
              <button
                type="button"
                className="button primary"
                disabled={busy || !confirmApproval || !credentialProfileId}
                onClick={() => void approveContract()}
              >
                {t("Plattformvertrag freigeben")}
              </button>
            </>
          )}
          {delegationEnabled && (
            <fieldset disabled={busy}>
              <legend>{t("Plattform-Ausführung")}</legend>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="execution-platform-revision">
                    {t("Plattformvertrag für Ausführung")}
                  </label>
                  <select
                    id="execution-platform-revision"
                    value={executionRevision}
                    onChange={(event) => {
                      setExecutionRevision(event.target.value);
                      setExecutionBackend("");
                    }}
                  >
                    <option value="">{t("Plattformvertrag wählen")}</option>
                    {contracts
                      .filter((item) => item.approvedBy === session.user.id)
                      .map((item) => (
                        <option
                          key={item.document.revision}
                          value={item.document.revision}
                        >
                          {platformContractLabel(item)}
                        </option>
                      ))}
                  </select>
                  {executionContract && (
                    <PlatformContractDetails item={executionContract} />
                  )}
                </div>
                {!nativeExecution && (
                  <div className="field">
                    <label htmlFor="execution-state-backend">
                      {t("State-Backend für Applications")}
                    </label>
                    <select
                      id="execution-state-backend"
                      value={
                        executionBindings.find(
                          (item) => item.platformRevision === executionRevision,
                        )?.backendId ?? executionBackend
                      }
                      disabled={
                        !executionRevision ||
                        executionBindings.some(
                          (item) => item.platformRevision === executionRevision,
                        )
                      }
                      onChange={(event) =>
                        setExecutionBackend(event.target.value)
                      }
                    >
                      <option value="">{t("State-Backend wählen")}</option>
                      {executionBackends.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.bucket}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              {executionBindings.some(
                (item) => item.platformRevision === executionRevision,
              ) ? (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => void configureExecution(false)}
                >
                  {t("Ausführungsberechtigung widerrufen")}
                </button>
              ) : (
                <button
                  type="button"
                  className="button secondary"
                  disabled={
                    !executionRevision ||
                    (!nativeExecution && !executionBackend)
                  }
                  onClick={() => void configureExecution(true)}
                >
                  {t("Ausführung einrichten")}
                </button>
              )}
            </fieldset>
          )}
          <div className="actions">
            <button
              type="button"
              className="button secondary"
              onClick={() => setActiveTab("drafts")}
            >
              {t("Zurück: Template-Entwürfe")}
            </button>
            <button
              type="button"
              className="button primary"
              disabled={busy || !contracts.length}
              onClick={() => setActiveTab("publish")}
            >
              {t("Weiter: Veröffentlichung")}
            </button>
          </div>
          {!contracts.length && (
            <p role="status">
              {t(
                "Prüfe und bestätige zuerst einen Plattformvertrag. Die Ausführungsbindung und das State-Backend richtest du ebenfalls hier ein.",
              )}
            </p>
          )}
        </section>
      )}
      {canPublish && (
        <section
          id="application-panel-publish"
          role="tabpanel"
          aria-labelledby="application-tab-publish"
          hidden={selectedTab !== "publish"}
        >
          <div hidden={upgradeEditor !== null}>
            <h2>{t("3. Application Landing Zone Template veröffentlichen")}</h2>
            <ol
              className="application-publication-steps"
              aria-label={t("Veröffentlichungsschritte")}
            >
              <li
                aria-current={
                  publicationStep === "version" ? "step" : undefined
                }
              >
                {t("1. Version veröffentlichen")}
              </li>
              <li
                aria-current={
                  publicationStep === "upgrade" ? "step" : undefined
                }
              >
                {t("2. Upgrade optional anbieten")}
              </li>
              <li
                aria-current={publicationStep === "done" ? "step" : undefined}
              >
                {t("3. Abschluss")}
              </li>
            </ol>
            <h3 ref={publicationHeading} tabIndex={-1}>
              {t(
                publicationStep === "version"
                  ? "Neue Version vorbereiten"
                  : publicationStep === "upgrade"
                    ? "Version veröffentlicht: Upgrade anbieten?"
                    : "Veröffentlichung abgeschlossen",
              )}
            </h3>
            {publicationStep !== "version" && publishedVersion && (
              <p>
                <strong>
                  {publishedVersion.template.name} · {t("Version")}{" "}
                  {publishedVersion.version}
                </strong>
              </p>
            )}
            {publicationStep === "version" && (
              <>
                <p>
                  {t(
                    "Veröffentliche zuerst den gespeicherten Template-Entwurf. Im nächsten Schritt kannst du bestehenden Bestellungen ein Upgrade auf genau diese neue Version anbieten.",
                  )}
                </p>
                <p className="field-hint">
                  {t(
                    "Templates stammen aus der geöffneten Konfiguration. Plattformvertrag und State-Backend werden unabhängig davon geladen.",
                  )}
                </p>
                <button
                  type="button"
                  className="button secondary"
                  onClick={onSelectConfiguration}
                >
                  {t("Konfiguration auswählen")}
                </button>
                {platformRevision &&
                  delegationEnabled &&
                  !executionBindings.some(
                    (binding) => binding.platformRevision === platformRevision,
                  ) && (
                    <p role="status">
                      {t(
                        "Für diesen Plattformvertrag fehlt die Ausführungsbindung. Richte sie unter Plattformanbindung mit dem passenden State-Backend ein.",
                      )}
                    </p>
                  )}
                {publicationTemplate &&
                  applicationPlanScopeIssues(
                    publicationTemplate,
                    publicationTemplate.settings,
                    runnerRevision ?? "",
                  ).map((issue) => (
                    <p key={issue} role="status">
                      {t(issue)}
                    </p>
                  ))}

                {drafts.length ? (
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="application-publication">
                        {t(
                          "Application Landing Zone Template aus meinem Entwurf",
                        )}
                      </label>
                      <select
                        id="application-publication"
                        value={templateId}
                        onChange={(event) => {
                          setTemplateId(event.target.value);
                          setTargetKey("");
                        }}
                        disabled={busy}
                      >
                        <option value="">{t("Template wählen")}</option>
                        {drafts.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name || item.key}
                          </option>
                        ))}
                      </select>
                    </div>
                    {runnerRevision && (
                      <div className="field">
                        <label htmlFor="application-runner-revision">
                          {t("Freigegebene Runner-Revision")}
                        </label>
                        <input
                          id="application-runner-revision"
                          value={runnerRevision}
                          readOnly
                        />
                      </div>
                    )}
                    {deploymentPolicyEnabled && (
                      <div className="field">
                        <label htmlFor="application-deployment-policy">
                          {t("Bereitstellungsrichtlinie")}
                        </label>
                        <select
                          id="application-deployment-policy"
                          value={deploymentPolicy}
                          disabled={busy}
                          onChange={(event) =>
                            setDeploymentPolicy(
                              event.target.value === "direct"
                                ? "direct"
                                : "approval-required",
                            )
                          }
                        >
                          <option value="approval-required">
                            {t("Bereitstellung mit Freigabe")}
                          </option>
                          <option value="direct">
                            {t("Direkte Bereitstellung")}
                          </option>
                        </select>
                      </div>
                    )}
                    <div className="field">
                      <label htmlFor="application-platform-revision">
                        {t("Freigegebener Plattformvertrag")}
                      </label>
                      <select
                        id="application-platform-revision"
                        value={platformRevision}
                        disabled={busy}
                        onChange={(event) => {
                          setPlatformRevision(event.target.value);
                          setTargetKey("");
                        }}
                      >
                        <option value="">
                          {t("Ohne Vertragsbindung · Plan gesperrt")}
                        </option>
                        {contracts.map((item) => (
                          <option
                            key={item.document.revision}
                            value={item.document.revision}
                          >
                            {platformContractLabel(item)}
                          </option>
                        ))}
                      </select>
                    </div>
                    {publicationContract && (
                      <PlatformContractDetails item={publicationContract} />
                    )}
                    {platformRevision && (
                      <div className="field">
                        <label htmlFor="application-platform-target">
                          {t("Plattformziel")}
                        </label>
                        <select
                          id="application-platform-target"
                          value={targetKey}
                          disabled={
                            busy || !publicationTemplate || !targets.length
                          }
                          onChange={(event) => setTargetKey(event.target.value)}
                        >
                          <option value="">
                            {t(
                              publicationTemplate
                                ? "Passendes Ziel wählen"
                                : "Template wählen",
                            )}
                          </option>
                          {targets.map(([key, target]) => (
                            <option key={key} value={key}>
                              {key} · {target.region} · {target.folder_id}
                            </option>
                          ))}
                        </select>
                        {publicationTemplate && !targets.length && (
                          <p role="status">
                            {t(
                              "Kein passendes Plattformziel für dieses Template.",
                            )}
                          </p>
                        )}
                      </div>
                    )}
                    <div className="field">
                      <button
                        type="button"
                        className="button primary"
                        disabled={
                          busy ||
                          !loaded ||
                          !templateId ||
                          Boolean(
                            platformRevision &&
                              !targets.some(([key]) => key === targetKey),
                          )
                        }
                        onClick={() => void publish()}
                      >
                        {t("Version veröffentlichen")}
                      </button>
                    </div>
                    {groupAccessEnabled && (
                      <fieldset>
                        <legend>{t("Für Gruppen freigeben")}</legend>
                        {applicationGroups.groups.map((group) => (
                          <label className="toggle-label" key={group.id}>
                            <input
                              type="checkbox"
                              checked={publicationAccess.includes(group.id)}
                              disabled={busy}
                              onChange={(event) =>
                                setPublicationGroupIds(
                                  event.target.checked
                                    ? [...publicationAccess, group.id]
                                    : publicationAccess.filter(
                                        (id) => id !== group.id,
                                      ),
                                )
                              }
                            />
                            {group.name}
                          </label>
                        ))}
                        {!publicationAccess.length && (
                          <p role="status">
                            {t("Für keine Application Owner freigegeben")}
                          </p>
                        )}
                      </fieldset>
                    )}
                  </div>
                ) : (
                  <p className="muted">
                    {t(
                      "Kein Application Landing Zone Template im aktuellen Entwurf.",
                    )}
                  </p>
                )}
              </>
            )}
            {publicationStep === "upgrade" && publishedVersion && (
              <>
                <p>
                  {t(
                    "Die neue Version ist bereits veröffentlicht. Entscheide jetzt, ob bestehende Bestellungen ein Upgrade erhalten sollen. Die Zielversion ist fest ausgewählt; wähle nur die passende Ausgangsversion und prüfe die Freigaberichtlinie.",
                  )}
                </p>
                {versions.some(
                  (item) =>
                    item.templateId === publishedVersion.templateId &&
                    item.template.id === publishedVersion.template.id &&
                    item.version < publishedVersion.version,
                ) ? (
                  <ApplicationUpgradePublication
                    key={publishedVersion.id}
                    session={session}
                    versions={versions}
                    targetVersion={publishedVersion}
                    onPublished={() => {
                      setNotice(
                        "Upgrade-Pfad veröffentlicht. Bestehende Bestellungen bleiben unverändert, bis ihr Auftraggeber ausdrücklich ein Upgrade prüft und auswählt. Es wurde kein Plan oder Apply gestartet.",
                      );
                      setPublicationStep("done");
                    }}
                    onSkip={() => setPublicationStep("done")}
                  />
                ) : (
                  <p>
                    {t(
                      "Dies ist die erste veröffentlichte Version dieser Template-Familie. Es gibt noch keine frühere Version für ein Upgrade.",
                    )}
                  </p>
                )}
                {!versions.some(
                  (item) =>
                    item.templateId === publishedVersion.templateId &&
                    item.template.id === publishedVersion.template.id &&
                    item.version < publishedVersion.version,
                ) && (
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => setPublicationStep("done")}
                  >
                    {t("Veröffentlichung abschließen")}
                  </button>
                )}
              </>
            )}
            {publicationStep === "done" && (
              <>
                <p>
                  {t(
                    "Die Version ist im Katalog verfügbar. Bestehende Bestellungen wechseln erst nach Auswahl eines freigegebenen Upgrade-Pfads sowie einem neuen Plan und Apply.",
                  )}
                </p>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    setPublishedVersion(null);
                    setPublicationStep("version");
                    setNotice("");
                    setError("");
                  }}
                >
                  {t("Weitere Version veröffentlichen")}
                </button>
              </>
            )}
            {publicationStep === "version" && (
              <div className="actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setActiveTab("platform")}
                >
                  {t("Zurück: Plattformanbindung")}
                </button>
              </div>
            )}
            {publicationStep === "done" && (
              <div className="actions">
                <button
                  type="button"
                  className="button primary"
                  onClick={() => setActiveTab("catalogue")}
                >
                  {t("Weiter: Katalog prüfen")}
                </button>
              </div>
            )}
          </div>
          {upgradesEnabled && (
            <div className="application-publication-maintenance">
              <details hidden={upgradeEditor === "platform"}>
                <summary hidden={upgradeEditor !== null}>
                  {t("Bestehende Template-Upgrade-Pfade verwalten")}
                </summary>
                <p hidden={upgradeEditor !== null}>
                  {t(
                    "Hier kannst du gespeicherte Pfade prüfen und nachträglich weitere Ausgangsversionen für bereits veröffentlichte Ziele freigeben.",
                  )}
                </p>
                <ApplicationUpgradePublication
                  session={session}
                  versions={versions}
                  onEditorOpen={() => setUpgradeEditor("template")}
                  onEditorClose={() => setUpgradeEditor(null)}
                />
              </details>
              <details hidden={upgradeEditor === "template"}>
                <summary hidden={upgradeEditor !== null}>
                  {t("Separate Plattform-Upgrade-Pfade verwalten")}
                </summary>
                <ApplicationPlatformUpgradePublication
                  session={session}
                  contracts={contracts}
                  onEditorOpen={() => setUpgradeEditor("platform")}
                  onEditorClose={() => setUpgradeEditor(null)}
                />
              </details>
            </div>
          )}
        </section>
      )}
      <section
        id={`application-panel-${archived ? "archive" : "catalogue"}`}
        role="tabpanel"
        aria-labelledby={`application-tab-${archived ? "archive" : "catalogue"}`}
        hidden={selectedTab !== "catalogue" && !archived}
      >
        <h2>{t("Application Landing Zone Templates")}</h2>
        {archived ? (
          <p>
            {t(
              "Stillgelegte Template-Versionen sind für neue Bestellungen gesperrt. Bestehende Bestellungen bleiben erhalten.",
            )}
          </p>
        ) : (
          <details>
            <summary>{t("Hilfe zur Bestellung")}</summary>
            <p>
              {t(
                "Wähle eine veröffentlichte Template-Version. Eine Bestellung speichert einen Auftrag; Cloud-Ressourcen werden dabei nicht erzeugt.",
              )}
            </p>
          </details>
        )}
        {loaded && !visibleVersions.length && (
          <p className="muted">
            {t(
              archived
                ? "Keine stillgelegten Template-Versionen im Archiv."
                : "Noch keine veröffentlichten Application Landing Zone Templates.",
            )}
          </p>
        )}
        {!!visibleVersions.length && (
          <fieldset className="application-template-catalog">
            <legend className="sr-only">
              {t("Veröffentlichte Application Landing Zone Templates")}
            </legend>
            {visibleVersions.map((item) => (
              <button
                type="button"
                className="application-template-choice"
                aria-label={
                  t("{{value0}}, Version {{value1}}, {{value2}}, {{value3}}", {
                    value0: item.template.name || item.template.key,
                    value1: item.version,
                    value2: item.template.region,
                    value3:
                      item.template.kind === "public" ? "Public" : "Corporate",
                  }) + (item.retiredAt ? t(" · Stillgelegt") : "")
                }
                aria-pressed={versionId === item.id}
                key={item.id}
                disabled={busy}
                onClick={() => selectVersion(item.id)}
              >
                <strong>{item.template.name || item.template.key}</strong>
                <span>
                  {t(
                    item.deploymentPolicy === "direct"
                      ? "Direkte Bereitstellung"
                      : "Bereitstellung mit Freigabe",
                  )}
                </span>
                {item.retiredAt && <span>{t("Stillgelegt")}</span>}
                <span>
                  {t("Version")} {item.version} · {item.template.region} ·{" "}
                  {item.template.kind === "public"
                    ? t("Public")
                    : t("Corporate")}
                </span>
                {item.template.platformNamespace && (
                  <span>
                    {t("Eigenen Namespace im Plattform-Cluster bestellen")}
                  </span>
                )}

                <span>
                  {item.template.kind === "corporate"
                    ? t("STACKIT Network Area")
                    : item.template.settings.network_enabled === true
                      ? t("Lokales Projektnetz{{value0}}", {
                          value0:
                            typeof item.template.settings
                              .network_prefix_length === "number"
                              ? ` · /${item.template.settings.network_prefix_length}`
                              : "",
                        })
                      : t("Kein Projektnetz")}
                </span>
                <span>
                  {item.platformRevision
                    ? t("Plattformvertrag gebunden · Ziel {{value0}}", {
                        value0: item.targetKey,
                      })
                    : t("Ohne Plattformvertrag · Plan gesperrt")}
                </span>
              </button>
            ))}
          </fieldset>
        )}
        {canPublish && groupAccessEnabled && selected && !archived && (
          <fieldset>
            <legend>{t("Freigaben dieser Template-Version")}</legend>
            {applicationGroups.groups.map((group) => (
              <label className="toggle-label" key={group.id}>
                <input
                  type="checkbox"
                  checked={versionGroupIds.includes(group.id)}
                  disabled={busy || Boolean(selected.retiredAt)}
                  onChange={(event) => {
                    setVersionGroupIds((previous) =>
                      event.target.checked
                        ? [...previous, group.id]
                        : previous.filter((id) => id !== group.id),
                    );
                    setConfirmGroupAccess(false);
                  }}
                />
                {group.name}
              </label>
            ))}
            {!versionGroupIds.length && (
              <p>{t("Für keine Application Owner freigegeben")}</p>
            )}
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={confirmGroupAccess}
                disabled={busy || Boolean(selected.retiredAt)}
                onChange={(event) =>
                  setConfirmGroupAccess(event.target.checked)
                }
              />
              {t("Template-Freigaben geprüft")}
            </label>
            <button
              type="button"
              className="button"
              disabled={
                busy || !confirmGroupAccess || Boolean(selected.retiredAt)
              }
              onClick={() =>
                void changeGroupAccess(`templates/${selected.id}/groups`, {
                  groupIds: versionGroupIds,
                  confirmAccessChange: true,
                })
              }
            >
              {t("Freigaben speichern")}
            </button>
          </fieldset>
        )}
        {canPublish && retirementEnabled && selected && (
          <div className="project-form">
            <h3>
              {selected.template.name} · {t("Version")} {selected.version}
            </h3>
            {selected.retiredAt ? (
              <div>
                <p>
                  {t("Stillgelegt")} ·{" "}
                  {new Date(selected.retiredAt).toLocaleString(
                    currentLanguage(),
                  )}
                </p>
                {templateDeletionEnabled &&
                  (selected.canDelete ? (
                    <>
                      <p>
                        {t(
                          "Löschen entfernt diese Version aus dem Archiv. Der Veröffentlichungs- und Löschnachweis bleibt erhalten.",
                        )}
                      </p>
                      <label className="toggle-label">
                        <input
                          type="checkbox"
                          checked={confirmTemplateDeletion}
                          disabled={busy}
                          onChange={(event) =>
                            setConfirmTemplateDeletion(event.target.checked)
                          }
                        />
                        {t(
                          "Diese unbenutzte Template-Version aus dem Archiv löschen",
                        )}
                      </label>
                      <button
                        type="button"
                        className="button"
                        disabled={busy || !confirmTemplateDeletion}
                        onClick={() => void deleteTemplate()}
                      >
                        {t("Template-Version löschen")}
                      </button>
                    </>
                  ) : (
                    <p>
                      {t(
                        "Diese Version kann nicht gelöscht werden, wenn sie bereits bestellt wurde. Auch gelöschte oder archivierte Bestellungen zählen als Verwendung.",
                      )}
                    </p>
                  ))}
              </div>
            ) : (
              <>
                <label className="toggle-label">
                  <input
                    type="checkbox"
                    checked={confirmRetirement}
                    disabled={busy}
                    onChange={(event) =>
                      setConfirmRetirement(event.target.checked)
                    }
                  />
                  {t("Diese Template-Version für neue Bestellungen sperren")}
                </label>
                <button
                  type="button"
                  className="button"
                  disabled={busy || !confirmRetirement}
                  onClick={() => void retire()}
                >
                  {t("Version stilllegen")}
                </button>
              </>
            )}
          </div>
        )}
        {selected?.platformRetiring && (
          <p role="status">
            {t(
              "Diese Plattform wird stillgelegt. Neue Application-Bestellungen sind gesperrt.",
            )}
          </p>
        )}
        {selected && !selected.retiredAt && !selected.platformRetiring && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void order();
            }}
          >
            <h3>
              {selected.template.name} {t("· Version")} {selected.version}
            </h3>
            {selected.template.governancePolicy && (
              <OrderGovernanceSummary
                policy={selected.template.governancePolicy}
              />
            )}
            <dl className="application-properties">
              <dt>{t("Bereitstellungsrichtlinie")}</dt>
              <dd>
                {t(
                  selected.deploymentPolicy === "direct"
                    ? "Direkte Bereitstellung"
                    : "Bereitstellung mit Freigabe",
                )}
              </dd>
              <dt>{t("Application-Rechteprofil")}</dt>
              <dd>
                {selected.template.accessProfile?.mode === "granular"
                  ? t("Granular: Workload-Betrieb (empfohlen)")
                  : selected.template.accessProfile?.mode === "owner"
                    ? t("Volle Projekt-Owner-Rechte")
                    : t("Bestehendes Owner-Modell")}
              </dd>
              <dt>{t("Projektart")}</dt>
              <dd>
                {selected.template.platformNamespace && (
                  <p>
                    {t(
                      "Nach dem Projekt-Apply wird ein eigener Namespace angelegt. Bei bestätigter Identitätszuordnung erhält der Besteller dort Leserechte.",
                    )}
                  </p>
                )}
                {selected.template.kind === "public"
                  ? t("Public")
                  : t("Corporate")}
              </dd>
              <dt>{t("Region")}</dt>
              <dd>{selected.template.region}</dd>
              <dt>{t("Plattformrevision")}</dt>
              <dd>{selected.platformRevision ?? t("Nicht gebunden")}</dd>
              <dt>{t("Plattformziel")}</dt>
              <dd>{selected.targetKey ?? t("Nicht gebunden")}</dd>
              <dt>{t("Projektnetz")}</dt>
              <dd>
                {selected.template.kind === "corporate"
                  ? t("SNA")
                  : selected.template.settings.network_enabled === true
                    ? t("Lokal, ohne SNA")
                    : t("Kein Netz")}
              </dd>
              <dt>{t("Netzgröße")}</dt>
              <dd>
                {typeof selected.template.settings.network_prefix_length ===
                "number"
                  ? `/${selected.template.settings.network_prefix_length}`
                  : t("STACKIT-Standard")}
              </dd>
            </dl>
            {applicationPlanScopeIssues(
              selected.template,
              selected.template.settings,
              selected.acceleratorRevision,
            ).map((issue) => (
              <p key={issue} role="status">
                {t(issue)}
              </p>
            ))}
            <div className="form-grid">
              <div className="field">
                <label htmlFor="application-name">{t("Projektname")}</label>
                <input
                  id="application-name"
                  required
                  maxLength={40}
                  value={name}
                  disabled={busy}
                  onChange={(event) => {
                    setName(event.target.value);
                    setIdempotencyKey(crypto.randomUUID());
                    setNotice("");
                  }}
                />
              </div>
              {inputs.map((field) => {
                const source =
                  selected.template.parameterPolicy?.fields[field.path];
                if (source?.source !== "input") return null;
                const control = `application-input-${field.path}`;
                const value = parameters[field.path] ?? source.default;
                if (field.type === "string-list") {
                  const values = Array.isArray(value) ? value : [];
                  return (
                    <fieldset key={field.path} className="field">
                      <legend>{t(field.label)}</legend>
                      {source.choices?.map((choice) => (
                        <label key={choice} className="toggle-label">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={values.includes(choice)}
                            onChange={(event) =>
                              changeParameter(
                                field.path,
                                event.target.checked
                                  ? [...values, choice]
                                  : values.filter((item) => item !== choice),
                              )
                            }
                          />
                          {choice}
                        </label>
                      ))}
                    </fieldset>
                  );
                }
                if (field.type === "boolean")
                  return (
                    <div key={field.path} className="field">
                      <label className="toggle-label" htmlFor={control}>
                        <input
                          id={control}
                          type="checkbox"
                          disabled={busy}
                          checked={value === true}
                          onChange={(event) =>
                            changeParameter(field.path, event.target.checked)
                          }
                        />
                        {t(field.label)}
                      </label>
                    </div>
                  );
                return (
                  <div className="field" key={field.path}>
                    <label htmlFor={control}>{t(field.label)}</label>
                    <select
                      id={control}
                      disabled={busy}
                      required={source.required}
                      value={typeof value === "string" ? value : ""}
                      onChange={(event) =>
                        changeParameter(field.path, event.target.value)
                      }
                    >
                      <option value="">{t("Wert wählen")}</option>
                      {source.choices?.map((choice) => (
                        <option value={choice} key={choice}>
                          {choice}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
            {selected.template.governancePolicy?.lifetime?.action ===
              "retire-project" && (
              <label className="toggle-label">
                <input
                  type="checkbox"
                  required
                  checked={acceptLifetimeDeletion}
                  disabled={busy}
                  onChange={(event) => {
                    setAcceptLifetimeDeletion(event.target.checked);
                    setIdempotencyKey(crypto.randomUUID());
                  }}
                />
                {t(
                  "Ich bestätige die vollständige Löschung dieses Projekts nach Ablauf der Laufzeit, einschließlich aller später hinzugefügten Ressourcen und Daten.",
                )}
              </label>
            )}
            <button
              className="button primary"
              type="submit"
              disabled={
                busy ||
                !name.trim() ||
                (selected.template.governancePolicy?.lifetime?.action ===
                  "retire-project" &&
                  !acceptLifetimeDeletion)
              }
            >
              {busy ? t("Wird gespeichert") : t("Bestellen")}
            </button>
          </form>
        )}
      </section>
      {selectedTab === "landing-zones" && !selectedInstance && (
        <section
          role="tabpanel"
          id="application-panel-landing-zones"
          aria-labelledby="application-tab-landing-zones"
        >
          <h2>{t("Meine Landing Zones")}</h2>
          {loaded && !instances.some((item) => item.deployed) && (
            <p>{t("Noch keine aktiven Landing Zones.")}</p>
          )}
          <div className="application-landing-zones">
            {instances
              .filter((item) => item.deployed)
              .map((item) => {
                const version = versions.find(
                  (candidate) => candidate.id === item.versionId,
                );
                return (
                  <article
                    className="template-card landing-zone-card"
                    key={item.id}
                  >
                    <header>
                      <h3>{item.name}</h3>
                      <span className="landing-zone-status">
                        {t("Bereitgestellt")}
                      </span>
                    </header>
                    <dl className="landing-zone-facts">
                      {version && (
                        <>
                          <dt>{t("Vorlage")}</dt>
                          <dd>
                            {version.template.name} · {t("Version")}{" "}
                            {version.version}
                          </dd>
                          <dt>{t("Region")}</dt>
                          <dd>{version.template.region}</dd>
                        </>
                      )}
                      <dt>{t("Bestelldatum")}</dt>
                      <dd>
                        <time dateTime={item.createdAt}>
                          {new Date(item.createdAt).toLocaleDateString(
                            currentLanguage(),
                            { dateStyle: "medium" },
                          )}
                        </time>
                      </dd>
                      <dt>{t("Bestell-ID")}</dt>
                      <dd>
                        <code title={item.id}>{item.id.slice(0, 8)}</code>
                      </dd>
                    </dl>
                    {item.governanceConfigured && (
                      <ApplicationGovernance
                        session={session}
                        instanceId={item.id}
                        compact
                      />
                    )}
                    <div className="application-order-actions">
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => openOrder(item, "overview")}
                      >
                        {t("Übersicht öffnen")}
                      </button>
                      <OrderPortalLink session={session} instance={item} />
                    </div>
                  </article>
                );
              })}
          </div>
        </section>
      )}
      <section
        id={
          selectedTab === "landing-zones" && selectedInstance
            ? "application-panel-landing-zones"
            : "application-panel-orders"
        }
        role="tabpanel"
        aria-labelledby={
          selectedTab === "landing-zones"
            ? "application-tab-landing-zones"
            : "application-tab-orders"
        }
        hidden={
          selectedTab !== "orders" &&
          !(selectedTab === "landing-zones" && selectedInstance)
        }
      >
        <div hidden={!!selectedInstance || selectedTab !== "orders"}>
          <h2>{t("Bestellungen")}</h2>
          {loaded && resource && !selectedInstance && (
            <p role="status">
              {t(
                "Diese Bestellung ist in diesem Arbeitsbereich nicht verfügbar.",
              )}
            </p>
          )}
          <div className="order-list-toolbar">
            <button
              type="button"
              className="button"
              onClick={() => switchTab("catalogue")}
            >
              {t("Neue Bestellung")}
            </button>
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={() =>
                void load().catch((cause) =>
                  setError(
                    cause instanceof Error
                      ? cause.message
                      : "Bestellentscheidung fehlgeschlagen.",
                  ),
                )
              }
            >
              {t("Bestellungen aktualisieren")}
            </button>
          </div>
          {!!instances.length && (
            <div className="order-list-toolbar">
              <label>
                {t("Bestellungen durchsuchen")}
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <label>
                {t("Bestellungen filtern")}
                <select
                  value={orderFilter}
                  onChange={(event) => setOrderFilter(event.target.value)}
                >
                  <option value="all">{t("Alle Bestellungen")}</option>
                  <option value="mine">{t("Meine Bestellungen")}</option>
                  <option value="attention">{t("Handlungsbedarf")}</option>
                </select>
              </label>
            </div>
          )}
          {!!instances.length && !instances.some(matchesOrder) && (
            <p role="status">{t("Keine passenden Bestellungen.")}</p>
          )}
          {loaded && !instances.length && (
            <p className="muted">{t("Noch keine Bestellungen.")}</p>
          )}
          {instances.length > 0 && (
            <div className="application-orders">
              <table aria-label={t("Bestellungen")}>
                <thead>
                  <tr>
                    <th scope="col">{t("Bestellung")}</th>
                    <th scope="col">{t("Bestelldatum")}</th>
                    <th scope="col">{t("Freigabe")}</th>
                    <th scope="col">{t("Ausführung")}</th>
                    <th scope="col">{t("Aktionen")}</th>
                  </tr>
                </thead>
                <tbody>
                  {instances.map((item) => (
                    <tr key={item.id} hidden={!matchesOrder(item)}>
                      <th scope="row">
                        <button
                          className="text-button"
                          type="button"
                          id={`open-order-${item.id}`}
                          onClick={() => openOrder(item)}
                        >
                          {item.name}
                        </button>
                        <small className="muted">
                          {t("Bestell-ID")}:{" "}
                          <code title={item.id}>{item.id.slice(0, 8)}</code>
                        </small>
                      </th>
                      <td>
                        <time dateTime={item.createdAt}>
                          {new Date(item.createdAt).toLocaleString(
                            currentLanguage(),
                            {
                              dateStyle: "medium",
                              timeStyle: "short",
                            },
                          )}
                        </time>
                      </td>
                      <td>{t(approvalLabel(item))}</td>
                      <td>
                        <ApplicationOrderExecutionStatus
                          instance={item}
                          session={session}
                          active={selectedTab === "orders" && !selectedInstance}
                          available={planJobsEnabled}
                          onLatestJob={reportLatestJob}
                          onOpen={(view) => openOrder(item, view)}
                        />
                      </td>
                      <td>
                        <div className="application-order-actions">
                          <button
                            className="button secondary"
                            type="button"
                            title={t("Details anzeigen")}
                            aria-label={`${t("Details anzeigen")}: ${item.name} (${item.id.slice(0, 8)})`}
                            disabled={busy}
                            onClick={() => openOrder(item)}
                          >
                            <Eye size={18} aria-hidden="true" />{" "}
                            {t(nextOrderAction(item, latestJobs[item.id]))}
                          </button>
                          <OrderPortalLink session={session} instance={item} />
                          {orderDeletionEnabled &&
                            (item.canDelete || item.canArchive) && (
                              <button
                                className="button secondary"
                                type="button"
                                title={t(
                                  item.canArchive
                                    ? "Bestellung archivieren"
                                    : "Bestellung löschen",
                                )}
                                aria-label={t(
                                  item.canArchive
                                    ? "Bestellung archivieren"
                                    : "Bestellung löschen",
                                )}
                                disabled={busy}
                                onClick={() => void deleteOrder(item)}
                              >
                                {item.canArchive ? (
                                  <Archive size={18} aria-hidden="true" />
                                ) : (
                                  <Trash2 size={18} aria-hidden="true" />
                                )}
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {selectedInstance && (
          <section
            id="application-order-details"
            aria-label={t("Bestelldetails")}
            hidden={selectedTab !== "orders" && selectedTab !== "landing-zones"}
          >
            <button
              type="button"
              className="text-button"
              onClick={() =>
                switchTab(
                  selectedTab === "landing-zones" ? "landing-zones" : "orders",
                )
              }
            >
              {t(
                selectedTab === "landing-zones"
                  ? "Zurück zu meinen Landing Zones"
                  : "Zurück zu Bestellungen",
              )}
            </button>
            <h2 id="application-order-heading" tabIndex={-1}>
              {selectedInstance.name}
            </h2>
            <p>
              {t(approvalLabel(selectedInstance))}
              {latestJobs[selectedInstance.id] && (
                <> · {jobLabel(latestJobs[selectedInstance.id]!)}</>
              )}
            </p>
            {orderDeletionEnabled &&
              (selectedInstance.canDelete || selectedInstance.canArchive) && (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => void deleteOrder()}
                >
                  {selectedInstance.canArchive && (
                    <Archive size={18} aria-hidden="true" />
                  )}
                  {t(
                    selectedInstance.canArchive
                      ? "Bestellung archivieren"
                      : "Bestellung löschen",
                  )}
                </button>
              )}
            <div
              id="application-order-panel-updates"
              role="tabpanel"
              aria-labelledby="application-order-tab-updates"
              hidden={orderView !== "updates"}
            >
              <header className="application-updates-header">
                <h3>{t("Updates für dieselbe Bestellung")}</h3>
                <p>
                  {t(
                    "Aktualisiere eine bestehende Landing Zone Schritt für Schritt. Bestellung und State-Zuordnung bleiben erhalten.",
                  )}
                </p>
              </header>
              {upgradesEnabled && (
                <ApplicationOrderUpdates
                  key={`template-updates:${session.tenant?.id}:${session.user.id}:${selectedInstance.id}`}
                  session={session}
                  instanceId={selectedInstance.id}
                  requestedBy={selectedInstance.requestedBy}
                  onWithdrawn={() => setUpgradeWizardOrder("")}
                  onPlan={() => {
                    setUpgradeWizardOrder(
                      `${session.tenant?.id}:${session.user.id}:${selectedInstance.id}`,
                    );
                    setOrderView("plan");
                    document
                      .getElementById("application-order-tab-plan")
                      ?.focus();
                  }}
                  onChanged={async (signal) => {
                    setPlanInput(null);
                    setPlanRefresh((value) => value + 1);
                    await load(signal);
                  }}
                />
              )}
              {executionLifecycleEnabled && (
                <ApplicationExecutionLifecycle
                  key={`${session.tenant?.id}:${session.user.id}:${selectedInstance.id}`}
                  session={session}
                  instanceId={selectedInstance.id}
                  requestedBy={selectedInstance.requestedBy}
                  onUpgraded={async (signal) => {
                    setPlanInput(null);
                    setPlanRefresh((value) => value + 1);
                    setOrderView("updates");
                    await load(signal);
                  }}
                />
              )}
            </div>
            <div
              id="application-order-panel-overview"
              role="tabpanel"
              aria-labelledby="application-order-tab-overview"
              hidden={orderView !== "overview"}
            >
              <OrderPortalLink session={session} instance={selectedInstance} />
              {selectedInstance.namespacePhase && (
                <section>
                  <h4>{t("Kubernetes")}</h4>
                  <code>{`lza-${selectedInstance.id}`}</code>
                  {selectedInstance.namespaceAccess &&
                    selectedInstance.namespacePhase !== "removed" && (
                      <>
                        <p>
                          {selectedInstance.namespaceAccess.cluster} ·{" "}
                          {selectedInstance.namespaceAccess.region} ·{" "}
                          <code>
                            {selectedInstance.namespaceAccess.endpoint}
                          </code>
                        </p>
                        {selectedInstance.namespaceAccess.execution ===
                          "private" && (
                          <p>
                            {t(
                              "Für die private Kubernetes-API brauchst du eine Verbindung zur SNA, etwa über das Firmennetz.",
                            )}
                          </p>
                        )}
                        {selectedInstance.namespacePhase === "ready" && (
                          <details>
                            <summary>
                              {t("Mit meiner STACKIT-ID anmelden")}
                            </summary>
                            <p>
                              {t(
                                "Verwende die STACKIT-ID der Bestellung. Zum Abruf der IDP-Kubeconfig brauchst du im Cluster-Projekt die Berechtigung ske.cluster.kubeconfig.idp.create. Alternativ stellt das Plattformteam die IDP-Kubeconfig bereit.",
                              )}
                            </p>
                            <pre>
                              <code>{`stackit auth login
stackit ske kubeconfig create ${selectedInstance.namespaceAccess.cluster} --idp --project-id ${selectedInstance.namespaceAccess.project} --region ${selectedInstance.namespaceAccess.region} --filepath ./lza-${selectedInstance.id}.yaml
kubectl --kubeconfig ./lza-${selectedInstance.id}.yaml -n lza-${selectedInstance.id} get pods`}</code>
                            </pre>
                          </details>
                        )}
                      </>
                    )}

                  <p role="status">
                    {
                      {
                        waiting: t("Wartet auf den Projekt-Apply"),
                        pending: t("Namespace wird eingerichtet"),
                        unmapped: t(
                          "Namespace bereit. Die Cluster-Identität ist nicht zugeordnet. Es wurden keine Leserechte vergeben.",
                        ),
                        ready: t(
                          "Namespace bereit mit Leserechten für den Besteller",
                        ),
                        failed: t(
                          "Namespace-Auftrag fehlgeschlagen. Die Prüfung wird wiederholt.",
                        ),
                        removing: t("Namespace wird entfernt"),
                        removed: t("Namespace entfernt"),
                      }[selectedInstance.namespacePhase]
                    }
                  </p>
                </section>
              )}
              {selectedInstance.governanceConfigured && (
                <ApplicationGovernance
                  key={`${session.tenant?.id}:${selectedInstance.id}`}
                  session={session}
                  instanceId={selectedInstance.id}
                />
              )}
              {selectedInstance.approval &&
                "decidedAt" in selectedInstance.approval && (
                  <dl className="application-properties">
                    <dt>{t("Entschieden am")}</dt>
                    <dd>
                      {new Date(
                        selectedInstance.approval.decidedAt,
                      ).toLocaleString(currentLanguage())}
                    </dd>
                    <dt>{t("Begründung")}</dt>
                    <dd>
                      {selectedInstance.approval.reason ||
                        t("Keine Begründung angegeben")}
                    </dd>
                  </dl>
                )}
              {orderDecisionEnabled &&
                selectedInstance.approval?.status === "pending" &&
                selectedInstance.requestedBy !== session.user.id &&
                (session.tenant?.kind !== "organisation" ||
                  session.tenant.roles?.includes("platform-engineer")) && (
                  <fieldset disabled={busy}>
                    <legend>{t("Bestellentscheidung")}</legend>
                    <div className="field">
                      <label htmlFor="application-decision-reason">
                        {t("Begründung")}
                      </label>
                      <textarea
                        id="application-decision-reason"
                        maxLength={1000}
                        rows={3}
                        value={decisionReason}
                        onChange={(event) =>
                          setDecisionReason(event.target.value)
                        }
                      />
                    </div>
                    <label>
                      <input
                        type="checkbox"
                        checked={confirmOrderDecision}
                        onChange={(event) =>
                          setConfirmOrderDecision(event.target.checked)
                        }
                      />
                      {t("Bestellentscheidung bestätigen")}
                    </label>
                    <div className="application-actions">
                      <button
                        type="button"
                        className="button primary"
                        disabled={!confirmOrderDecision}
                        onClick={() => void decideOrder("approved")}
                      >
                        {t("Bestellung freigeben")}
                      </button>
                      <button
                        type="button"
                        className="button secondary"
                        disabled={
                          !confirmOrderDecision || !decisionReason.trim()
                        }
                        onClick={() => void decideOrder("rejected")}
                      >
                        {t("Bestellung ablehnen")}
                      </button>
                    </div>
                  </fieldset>
                )}
              <dl className="application-properties">
                <dt>{t("Instanz")}</dt>
                <dd>{selectedInstance.id}</dd>
                <dt>{t("Application Landing Zone Template-Version")}</dt>
                <dd>
                  {versions.find(
                    (item) => item.id === selectedInstance.versionId,
                  )?.version ?? selectedInstance.versionId}
                </dd>
                <dt>{t("State-Key")}</dt>
                <dd>
                  <code>{selectedInstance.stateKey}</code>
                </dd>
                {!(planEnabled && planJobsEnabled) && (
                  <>
                    <dt>{t("Planstatus")}</dt>
                    <dd>
                      {t(
                        planEnabled
                          ? "Planstatus in den Details"
                          : "Gesperrt · Kein Cloud-Plan ausgeführt",
                      )}
                    </dd>
                    <dt>{t("Ressourcen")}</dt>
                    <dd>
                      {t(
                        planEnabled
                          ? "Plan-Zusammenfassung in den Details"
                          : "Noch nicht ermittelt",
                      )}
                    </dd>
                  </>
                )}
                <dt>{t("STACKIT-Identität")}</dt>
                <dd>
                  {typeof selectedInstance.settings.owner_email === "string"
                    ? t("Bei Bestellung verifiziert: {{value0}}", {
                        value0: selectedInstance.settings.owner_email,
                      })
                    : t("Bei Bestellung nicht verifiziert")}
                </dd>
                <dt>{t("Plattformvertrag")}</dt>
                <dd>
                  {detailVersion
                    ? (detailVersion.platformRevision ?? t("Nicht gebunden"))
                    : t("Version nicht im aktuellen Katalog")}
                </dd>
                <dt>{t("Plattformziel")}</dt>
                <dd>{detailVersion?.targetKey ?? t("Nicht gebunden")}</dd>
              </dl>
              {selectedInstance.requestedBy === session.user.id && (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => void checkPlanInput()}
                >
                  {t("Plan-Input prüfen")}
                </button>
              )}
              {planInput && (
                <div>
                  <h3>
                    {t("Plan-Input geprüft · Kein Cloud-Plan ausgeführt")}
                  </h3>
                  <dl className="application-properties">
                    <dt>{t("Entrypoint")}</dt>
                    <dd>{planInput.plan.entrypoint}</dd>
                    <dt>{t("Accelerator-Revision")}</dt>
                    <dd>{planInput.plan.acceleratorRevision}</dd>
                  </dl>
                  <ul>
                    {planInput.blockers.map((blocker) => (
                      <li key={blocker}>{blocker}</li>
                    ))}
                  </ul>
                  <div className="field">
                    <label htmlFor="application-plan-input">
                      {t("Terraform-Variablen · JSON")}
                    </label>
                    <textarea
                      id="application-plan-input"
                      rows={18}
                      readOnly
                      value={JSON.stringify(planInput.plan.variables, null, 2)}
                    />
                  </div>
                </div>
              )}
              <ul>
                {selectedInstance.blockers
                  .filter(
                    (blocker) =>
                      !planEnabled ||
                      blocker !==
                        "Der isolierte Application-Plan-Runner ist noch nicht freigegeben. Es wurde kein Cloud-Plan ausgeführt.",
                  )
                  .map((blocker) => (
                    <li key={blocker}>{blocker}</li>
                  ))}
              </ul>
            </div>
            <div
              id="application-order-panel-configuration"
              role="tabpanel"
              aria-labelledby="application-order-tab-configuration"
              hidden={orderView !== "configuration"}
            >
              <h3>{t("Wirksame Template-Vorgaben")}</h3>
              <pre>
                {JSON.stringify(
                  objectValue(selectedInstance.settings),
                  null,
                  2,
                )}
              </pre>
            </div>
            <div
              id="application-order-panel-execution"
              role="tabpanel"
              aria-labelledby={`application-order-tab-${orderView}`}
              hidden={
                orderView === "overview" ||
                orderView === "updates" ||
                orderView === "configuration"
              }
            >
              {planJobsEnabled ? (
                <ApplicationPlanControls
                  key={`${session.tenant?.id}:${session.user.id}:${selectedInstance.id}:${planRefresh}`}
                  instance={selectedInstance}
                  session={session}
                  upgradesEnabled={upgradesEnabled}
                  upgradeWizard={
                    upgradeWizardOrder ===
                    `${session.tenant?.id}:${session.user.id}:${selectedInstance.id}`
                  }
                  planEnabled={planEnabled}
                  applyEnabled={applyEnabled}
                  recoveryReviewsEnabled={recoveryReviewsEnabled}
                  stateRecoveryEnabled={stateRecoveryEnabled}
                  delegationRequired={delegationRequired}
                  view={orderView}
                  onViewChange={setOrderView}
                  onTerminal={load}
                  onLatestJob={reportLatestJob}
                />
              ) : (
                <p>{t("Der Application-Plan-Runner ist nicht aktiviert.")}</p>
              )}
            </div>
          </section>
        )}
      </section>
    </div>
  );
}
