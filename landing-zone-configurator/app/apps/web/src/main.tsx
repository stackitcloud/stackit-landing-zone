import { assistantValuesEqual } from "@lzc/contracts";
import {
  type CommonConfiguration,
  commonNetworkAreas,
  compileCommonConfiguration,
  createEditorConfiguration,
  type EditorDraft,
  isCommonDraft,
  objectValue,
  readConfigurationRecord,
  readEditorDraft,
  recordName,
  recordOrganization,
  textValue,
  upgradeEditorDraft,
} from "@lzc/domain";
import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import {
  AdviceBasics,
  applyBasics,
  type Basics,
} from "./components/AdviceBasics";
import { Applications } from "./components/Applications";
import { AssistantChat } from "./components/AssistantChat";
import {
  CloudCataloguePanel,
  CloudCatalogueProvider,
} from "./components/CloudCatalogues";
import { CommonEditor } from "./components/CommonEditor";
import { ConfigurationEditor } from "./components/ConfigurationEditor";
import {
  type ConfigurationBinding,
  Configurations,
  configurationDeploymentSelection,
} from "./components/Configurations";
import { Credentials } from "./components/Credentials";
import {
  type DeploymentSelection,
  Deployments,
} from "./components/Deployments";
import { ForkWorkspace } from "./components/ForkWorkspace";
import { InvitationAcceptance } from "./components/Invitations";
import {
  NotificationIndicator,
  Notifications,
  NotificationWorkspace,
} from "./components/Notifications";
import { Organisation } from "./components/Organisation";
import { PlanDialog } from "./components/PlanDialog";
import { ProjectTemplates } from "./components/ProjectTemplates";
import type { PlatformStep } from "./components/platform-activity";
import { projectTemplateSummary } from "./components/project-template-summary";
import { RetirementPanel } from "./components/Retirements";
import {
  type AdviceSelection,
  TemplateAdvice,
  TemplateReview,
} from "./components/TemplateAdvice";
import { Topology } from "./components/Topology";
import { ZoneNavigation } from "./components/ZoneNavigation";
import { currentLanguage, setLanguage, t } from "./i18n";
import { type DeploymentStep, useNavigation } from "./navigation";
import { describe, standaloneTemplate, templates } from "./templates";
import { workspaceKey } from "./workspace";
import "./style.css";
import { Account, type Session } from "./components/Account";
import {
  clearLoginDraft,
  pendingLoginOwner,
  preserveLoginDraft,
  readLoginDraft,
  readLoginRecovery,
} from "./login-draft";

function TemplateDraftEditor({
  draft,
  session,
  savedConfigurationId,
  onChange,
}: {
  draft: CommonConfiguration;
  session: Session | null;
  savedConfigurationId: string | null;
  onChange: (draft: CommonConfiguration) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected =
    draft.projectTemplates?.find((template) => template.id === selectedId) ??
    draft.projectTemplates?.[0];
  const values = compileCommonConfiguration(draft);
  const areas = commonNetworkAreas(draft);
  return (
    <div className="editor-layout">
      <section className="panel">
        <ProjectTemplates
          draft={draft}
          session={session}
          savedConfigurationId={savedConfigurationId}
          onChange={onChange}
          selectedTemplateId={selected?.id ?? null}
          onSelectTemplate={setSelectedId}
        />
      </section>
      <div className="editor-previews">
        <Topology
          values={values}
          projectTemplates={draft.projectTemplates}
          selectedTemplateId={selected?.id}
          onSelectTemplate={setSelectedId}
        />
        {areas.length > 0 && (
          <figure className="topology network-topology">
            <figcaption>{t("Netzwerkzuordnung")}</figcaption>
            {areas.map((area) => (
              <section key={area.id}>
                <h3>
                  {area.region} · {textValue(area.settings.name) || area.key}
                </h3>
                <ul>
                  {draft.projectTemplates
                    ?.filter(
                      (template) =>
                        template.kind === "corporate" &&
                        template.region === area.region &&
                        (textValue(template.settings.network_area_key) ||
                          "default") === area.key,
                    )
                    .map((template) => (
                      <li key={template.id}>
                        <button
                          type="button"
                          className="text-button"
                          aria-pressed={selected?.id === template.id}
                          onClick={() => setSelectedId(template.id)}
                        >
                          {t("Template ·")}{" "}
                          {projectTemplateSummary(template, values).name}
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </figure>
        )}
      </div>
    </div>
  );
}

function App() {
  useTranslation();
  const [restoredDraft] = useState(readLoginDraft);
  const {
    view,
    selected,
    step,
    deploymentStep,
    navigate: setView,
  } = useNavigation(!!restoredDraft);
  const [session, setSession] = useState<Session | null>(null);
  const [returningFromLogin, setReturningFromLogin] = useState(false);
  const [credentialRevision, setCredentialRevision] = useState(0);
  const [applicationTemplateEditing, setApplicationTemplateEditing] =
    useState(true);
  const organisationWorkspace = session?.tenant?.kind === "organisation";
  const platformAccess =
    !session?.workspaceRequired &&
    (!organisationWorkspace ||
      !!session?.tenant?.roles?.includes("platform-engineer"));
  useEffect(() => {
    if (session?.workspaceRequired && view !== "workspaces")
      setView("workspaces", undefined, true);
  }, [session?.workspaceRequired, view, setView]);
  useEffect(() => {
    if (
      session &&
      !session.workspaceRequired &&
      !platformAccess &&
      view !== "workspaces" &&
      view !== "organisation" &&
      view !== "applications" &&
      view !== "notifications"
    )
      setView("applications");
  }, [session, platformAccess, view, setView]);
  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const planAdvice = useRef<{ id: string; revision: number } | null>(null);
  const [planFromDraft, setPlanFromDraft] = useState(false);
  const [planRefresh, setPlanRefresh] = useState(0);
  const [retryCredential, setRetryCredential] = useState<string | undefined>();
  const [retryApply, setRetryApply] = useState(false);
  const [deploymentSelection, setDeploymentSelection] =
    useState<DeploymentSelection | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: clear selection whenever the signed-in identity changes.
  useEffect(() => {
    setDeploymentSelection(null);
    setPlanDialogOpen(false);
  }, [session?.user.id, session?.user.login, session?.tenant?.id]);
  const [draftEpoch, setDraftEpoch] = useState(0);
  const [review, setReview] = useState<{
    draftId: string;
    selection: AdviceSelection;
  } | null>(null);
  const [previewBasics, setPreviewBasics] = useState<{
    template: string;
    values: Basics | undefined;
    selection: AdviceSelection;
  } | null>(null);
  useEffect(() => {
    if (view !== "preview") setPreviewBasics(null);
  }, [view]);
  const [applicationMenu, setApplicationMenu] = useState<HTMLDivElement | null>(
    null,
  );
  const [applicationCrumbs, setApplicationCrumbs] =
    useState<HTMLSpanElement | null>(null);
  const applicationList = useRef<HTMLButtonElement | null>(null);
  const lastOrder = useRef<string | null>(null);
  const [workspaceEpoch, setWorkspaceEpoch] = useState(0);
  const [configurationBinding, setConfigurationBinding] =
    useState<ConfigurationBinding | null>(null);
  const [draft, setDraft] = useState<EditorDraft | null>(restoredDraft);
  const [savedDraft, setSavedDraft] = useState<string | null>(null);
  const draftDirty = Boolean(
    draft &&
      (!savedDraft || !assistantValuesEqual(draft, JSON.parse(savedDraft))),
  );
  useEffect(() => {
    if (
      platformAccess &&
      view === "editor" &&
      step === "projects" &&
      draft &&
      isCommonDraft(draft) &&
      !Object.keys(draft.identities.landingZones).length &&
      !draft.identities.sandboxes.length
    )
      setView("applications", undefined, true);
  }, [platformAccess, view, step, draft, setView]);
  const finishLogin = useCallback(() => {
    if (draft) return;
    setReturningFromLogin(true);
    setView("workspaces");
  }, [draft, setView]);
  const [loginError, setLoginError] = useState(() =>
    new URLSearchParams(window.location.search).get("login") === "failed"
      ? "Die GitHub-Anmeldung ist fehlgeschlagen. Bitte erneut versuchen."
      : "",
  );
  const latestDraft = useRef({
    owner: session,
    draft,
    configurationBinding,
    savedDraft,
    view,
    step,
    deploymentStep,
  });
  latestDraft.current = {
    owner: session,
    draft,
    configurationBinding,
    savedDraft,
    view,
    step,
    deploymentStep,
  };
  const activeAccount = useRef<string | null>(null);
  const draftOwner = useRef<Session | null>(null);
  const loginInProgress = useRef(window.location.hash === "#stackit-login");
  const [sessionExpired, setSessionExpired] = useState(false);
  const currentWorkspace = useRef(workspaceKey(session));
  currentWorkspace.current = workspaceKey(session);
  const changeSession = useCallback(
    (next: Session | null, reason: "expired" | "logout" | "sync" = "sync") => {
      const key = workspaceKey(next);
      if (key !== currentWorkspace.current) {
        lastOrder.current = null;
        setPreviewBasics(null);
        setReview(null);
        planAdvice.current = null;
      }
      if (
        reason !== "logout" &&
        activeAccount.current &&
        activeAccount.current !== key
      ) {
        const owner = draftOwner.current;
        const snapshot = latestDraft.current;
        if (snapshot.draft && owner?.user.id && owner.tenant?.id)
          preserveLoginDraft(snapshot.draft, {
            owner: { userId: owner.user.id, tenantId: owner.tenant.id },
            binding: snapshot.configurationBinding,
            savedDraft: snapshot.savedDraft,
            location: {
              view: snapshot.view,
              step: snapshot.step,
              deploymentStep: snapshot.deploymentStep,
            },
          });
      }
      if (!next && reason === "expired") {
        setSessionExpired(true);
        setWorkspaceEpoch((value) => value + 1);
        setSession(null);
        return;
      }
      if (activeAccount.current && activeAccount.current !== key) {
        setDraft(null);
        setConfigurationBinding(null);
        setSavedDraft(null);
        setWorkspaceEpoch((value) => value + 1);
      }
      if (next) {
        const liveOwner = workspaceKey(draftOwner.current);
        const preferLive =
          !!latestDraft.current.draft && (!liveOwner || liveOwner === key);
        const recovered =
          activeAccount.current === key || preferLive
            ? null
            : readLoginRecovery(next);
        if (recovered) {
          setDraft(recovered.draft);
          setConfigurationBinding(recovered.binding ?? null);
          setSavedDraft(recovered.savedDraft ?? null);
          const location = recovered.location;
          if (
            location &&
            (loginInProgress.current ||
              window.location.pathname === "/" ||
              (activeAccount.current !== null && activeAccount.current !== key))
          )
            setView(
              location.view,
              location.view === "editor"
                ? location.step
                : location.view === "deployments"
                  ? location.deploymentStep
                  : undefined,
              true,
            );
          clearLoginDraft(next);
        }
        const pending = loginInProgress.current
          ? pendingLoginOwner(next)
          : null;
        if (pending && pending.tenantId !== next.tenant?.id) {
          setReturningFromLogin(true);
          setView("workspaces", undefined, true);
        } else loginInProgress.current = false;
        draftOwner.current = next;
        setSessionExpired(false);
      } else if (reason === "logout") {
        clearLoginDraft(draftOwner.current);
        draftOwner.current = null;
        setSessionExpired(false);
      }
      activeAccount.current = key;
      setSession(next);
    },
    [setView],
  );
  useEffect(() => {
    const scope = workspaceKey(session);
    if (!scope) return;
    try {
      if (configurationBinding)
        sessionStorage.setItem(
          `lzc-configuration:${scope}`,
          configurationBinding.id,
        );
      else if (draft) sessionStorage.removeItem(`lzc-configuration:${scope}`);
    } catch {}
  }, [session, configurationBinding, draft]);
  useEffect(() => {
    const scope = workspaceKey(session);
    if (
      !scope ||
      !platformAccess ||
      draft ||
      configurationBinding ||
      ![
        "overview",
        "platformRetire",
        "editor",
        "deployments",
        "history",
        "applications",
      ].includes(view)
    )
      return;
    let id: string | null;
    try {
      id = sessionStorage.getItem(`lzc-configuration:${scope}`);
    } catch {
      return;
    }
    if (!id || !/^[a-fA-F0-9-]{36}$/.test(id)) return;
    const controller = new AbortController();
    void fetch(`/api/v1/configurations/${id}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(
            "Die zuletzt geöffnete Konfiguration ist nicht verfügbar. Wähle eine Konfiguration im Arbeitsbereich.",
          );
        const { configuration } = await response.json();
        const loaded = readEditorDraft(configuration.draft);
        if (controller.signal.aborted || currentWorkspace.current !== scope)
          return;
        setDraft(loaded);
        setSavedDraft(JSON.stringify(loaded));
        setConfigurationBinding({
          id: configuration.id,
          revision: configuration.revision,
        });
        if (["deployments", "history", "retire"].includes(view))
          setDeploymentSelection(
            configurationDeploymentSelection(configuration),
          );
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setLoginError(
            cause instanceof Error
              ? cause.message
              : "Konfiguration konnte nicht geladen werden.",
          );
      });
    return () => controller.abort();
  }, [session, platformAccess, view, draft, configurationBinding]);
  useEffect(() => {
    const owner = session ?? draftOwner.current;
    if (!draft || !owner?.user.id || !owner.tenant?.id) return;
    const timer = setTimeout(() => {
      if (
        !preserveLoginDraft(draft, {
          owner: { userId: owner.user.id!, tenantId: owner.tenant!.id },
          binding: configurationBinding,
          savedDraft,
          location: { view, step, deploymentStep },
        })
      )
        setLoginError(
          "Dein Entwurf konnte nicht zwischengespeichert werden. Bitte lade ihn vor der Anmeldung herunter.",
        );
    }, 500);
    return () => clearTimeout(timer);
  }, [
    draft,
    session,
    configurationBinding,
    savedDraft,
    view,
    step,
    deploymentStep,
  ]);
  useEffect(() => {
    const flush = () => {
      const snapshot = latestDraft.current;
      const owner = snapshot.owner ?? draftOwner.current;
      if (
        snapshot.draft &&
        owner?.user.id &&
        owner.tenant?.id &&
        workspaceKey(owner) === activeAccount.current
      )
        preserveLoginDraft(snapshot.draft, {
          owner: { userId: owner.user.id, tenantId: owner.tenant.id },
          binding: snapshot.configurationBinding,
          savedDraft: snapshot.savedDraft,
          location: {
            view: snapshot.view,
            step: snapshot.step,
            deploymentStep: snapshot.deploymentStep,
          },
        });
    };
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, []);
  const leavingForLogin = useRef(false);
  const beforeWorkspaceNavigation = useCallback(() => {
    leavingForLogin.current = true;
  }, []);
  useEffect(() => {
    if (restoredDraft) clearLoginDraft();
  }, [restoredDraft]);
  const [search, setSearch] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  // Focus the page title after client-side navigation.
  // biome-ignore lint/correctness/useExhaustiveDependencies: view is the navigation trigger.
  useEffect(() => {
    heading.current?.focus();
  }, [view, deploymentStep]);
  useEffect(() => {
    if (!draft) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (leavingForLogin.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft]);

  const values = selected.values;
  const preview = useMemo(
    () =>
      createEditorConfiguration(
        selected.id,
        "11111111-2222-4333-8444-555555555555",
      ),
    [selected.id],
  );
  const matching = templates.filter((t) =>
    `${describe(t).title} ${describe(t).description}`
      .toLocaleLowerCase("de")
      .includes(search.toLocaleLowerCase("de")),
  );
  const start = (
    templateId = selected.id,
    selection?: AdviceSelection,
    basics?: Basics,
  ) => {
    if (
      draft &&
      !window.confirm(
        t(
          "Den bisherigen Entwurf verwerfen und mit dieser Vorlage neu beginnen?",
        ),
      )
    )
      return;
    setDeploymentSelection(null);
    const initial = createEditorConfiguration(templateId, crypto.randomUUID());
    setReview(selection ? { draftId: initial.id, selection } : null);
    setDraft(basics ? applyBasics(initial, basics) : initial);
    setConfigurationBinding(null);
    setSavedDraft(null);
    setDraftEpoch((value) => value + 1);
    setView("editor");
  };

  const openDeployment = (
    selection: DeploymentSelection | null,
    navigate = true,
  ) => {
    if (!selection) {
      setDeploymentSelection(null);
      return false;
    }
    if (
      selection.configurationId !== configurationBinding?.id &&
      draftDirty &&
      !window.confirm(
        t(
          "Konfiguration wechseln? Nicht gespeicherte Änderungen am Entwurf gehen verloren.",
        ),
      )
    )
      return false;
    setDeploymentSelection(selection);
    if (selection.configurationId !== configurationBinding?.id) {
      setConfigurationBinding(null);
      setSavedDraft(null);
      setDraft(null);
      const scope = workspaceKey(session);
      if (scope)
        try {
          if ("source" in selection)
            sessionStorage.setItem(
              `lzc-configuration:${scope}`,
              selection.configurationId,
            );
          else sessionStorage.removeItem(`lzc-configuration:${scope}`);
        } catch {}
    }
    if (navigate) {
      setView("deployments", "plan");
      setPlanFromDraft(false);
      setRetryApply(false);
      setRetryCredential(undefined);
      setPlanDialogOpen(true);
    }
    return true;
  };
  const openDeploymentStep = (next: DeploymentStep) => {
    if (configurationBinding && savedDraft) {
      try {
        setDeploymentSelection(
          configurationDeploymentSelection({
            ...configurationBinding,
            name: draft?.name ?? "Konfiguration",
            draft: readEditorDraft(JSON.parse(savedDraft)),
          }),
        );
      } catch {
        setDeploymentSelection(null);
      }
    } else if (draft) setDeploymentSelection(null);
    if (next === "retire" && configurationBinding) setView("platformRetire");
    else if (next === "history" || next === "retire") setView(next);
    else setView("deployments", next);
  };

  const currentPlanSelection = (() => {
    if (!planFromDraft) return deploymentSelection;
    if (!draft) return null;
    try {
      return configurationDeploymentSelection({
        id:
          configurationBinding?.id ??
          (isCommonDraft(draft) ? draft.id : crypto.randomUUID()),
        revision: configurationBinding?.revision ?? 1,
        draft,
        name: draft.name,
      });
    } catch {
      return null;
    }
  })();
  useEffect(() => {
    if (
      view !== "deployments" ||
      deploymentSelection ||
      !configurationBinding ||
      !savedDraft
    )
      return;
    try {
      setDeploymentSelection(
        configurationDeploymentSelection({
          ...configurationBinding,
          name: draft?.name ?? "",
          draft: readEditorDraft(JSON.parse(savedDraft)),
        }),
      );
    } catch {}
  }, [
    view,
    deploymentSelection,
    configurationBinding,
    savedDraft,
    draft?.name,
  ]);
  const saveForPlan = async (
    signal: AbortSignal,
  ): Promise<DeploymentSelection> => {
    if (!session || !draft)
      throw Error(t("Öffne eine Konfiguration, um einen Plan zu erstellen."));
    const owner = workspaceKey(session),
      snapshot = readEditorDraft(draft),
      binding = configurationBinding;
    const response = await fetch(
      binding
        ? `/api/v1/configurations/${binding.id}`
        : "/api/v1/configurations",
      {
        method: binding ? "PUT" : "POST",
        credentials: "same-origin",
        signal,
        headers: {
          "Content-Type": "application/json",
          "X-LZC-CSRF": session.csrfToken,
        },
        body: JSON.stringify({
          draft: snapshot,
          ...(binding
            ? { revision: binding.revision }
            : planAdvice.current
              ? { templateAdvice: planAdvice.current }
              : {}),
        }),
      },
    );
    const body = await response.json();
    if (!response.ok)
      throw Error(
        t(
          body.error === "configuration_changed"
            ? "Die Konfiguration wurde geändert. Öffne den aktuellen Stand und erstelle einen neuen Plan."
            : "Die Konfiguration konnte nicht gespeichert werden. Dein Entwurf bleibt erhalten.",
        ),
      );
    if (signal.aborted || workspaceKey(latestDraft.current.owner) !== owner)
      throw Error("context_changed");
    const configuration = body.configuration;
    setConfigurationBinding({
      id: configuration.id,
      revision: configuration.revision,
    });
    setSavedDraft(JSON.stringify(snapshot));
    const selected = configurationDeploymentSelection(configuration);
    setDeploymentSelection(selected);
    return selected;
  };
  const retryFromPlan = async (
    configurationId: string,
    credentialId: string | null,
    repository?: { id: number; owner: string; name: string },
  ) => {
    const owner = workspaceKey(session);
    try {
      const endpoint = repository
        ? `/api/v1/github/configuration/${configurationId}?${new URLSearchParams({ id: String(repository.id), owner: repository.owner, name: repository.name })}`
        : `/api/v1/configurations/${configurationId}`;
      const response = await fetch(endpoint, { credentials: "same-origin" });
      if (!response.ok) throw Error("not_found");
      const body = await response.json();
      if (workspaceKey(latestDraft.current.owner) !== owner) return;
      const chosen = repository
        ? {
            target: repository,
            configurationId,
            head: body.head,
            name: recordName(readConfigurationRecord(body.document)),
            organizationId: recordOrganization(
              readConfigurationRecord(body.document),
            ),
          }
        : configurationDeploymentSelection(body.configuration);
      if (!openDeployment(chosen, false)) return;
      setPlanFromDraft(false);
      setRetryCredential(credentialId ?? undefined);
      setRetryApply(true);
      setPlanDialogOpen(true);
      setView("deployments", "plan");
    } catch {
      setLoginError("Die gespeicherte Konfiguration ist nicht mehr verfügbar.");
    }
  };

  const openLegacyTemplates = () => {
    if (!draft || isCommonDraft(draft)) return;
    try {
      const updated = upgradeEditorDraft(draft);
      setDraft({ ...updated, id: configurationBinding?.id ?? updated.id });
      setView("applications");
      setLoginError("");
    } catch {
      setLoginError(
        "Das ältere Konfigurationsformat konnte nicht geöffnet werden. Der Entwurf bleibt erhalten.",
      );
    }
  };

  const saveConfigurationBinding = (binding: ConfigurationBinding | null) => {
    setReview(null);
    setConfigurationBinding(binding);
    setSavedDraft(binding && draft ? JSON.stringify(draft) : null);
  };
  const forgetConfiguration = (id: string) => {
    if (configurationBinding?.id !== id) return;
    clearLoginDraft(session);
    setDraft(null);
    setConfigurationBinding(null);
    setSavedDraft(null);
    setDeploymentSelection(null);
    setDraftEpoch((value) => value + 1);
  };
  const navigatePlatform = (next: PlatformStep) => {
    if (
      next === "plan" &&
      draft &&
      !configurationBinding &&
      !deploymentSelection
    ) {
      setPlanFromDraft(true);
      setRetryApply(false);
      setRetryCredential(undefined);
      setPlanDialogOpen(true);
    } else if (next === "overview" || next === "editor")
      setView(draft ? next : "repositories");
    else openDeploymentStep(next);
  };
  const loadConfiguration = (
    loaded: EditorDraft,
    binding: ConfigurationBinding,
    next: PlatformStep = "editor",
  ) => {
    setDraft(loaded);
    setDraftEpoch((value) => value + 1);
    setConfigurationBinding(binding);
    setSavedDraft(JSON.stringify(loaded));
    setDeploymentSelection(null);
    if (next === "retire") setView("platformRetire");
    else if (next === "plan" || next === "apply") setView("deployments", next);
    else setView(next);
  };
  const detailView = [
    "overview",
    "editor",
    "deployments",
    "history",
    "platformRetire",
    "retire",
  ].includes(view);
  const configurationView =
    detailView || ["repositories", "templates", "preview"].includes(view);

  const reviewingTemplate =
    draft &&
    isCommonDraft(draft) &&
    !configurationBinding &&
    review?.draftId === draft.id;
  const assistantPanel =
    platformAccess && draft && session ? (
      <AssistantChat
        key={`assistant:${workspaceKey(session)}:${configurationBinding?.id ?? (isCommonDraft(draft) ? draft.id : "unsaved-legacy")}`}
        session={session}
        binding={configurationBinding}
        dirty={draftDirty}
        draft={draft}
        savedDraft={savedDraft ? readEditorDraft(JSON.parse(savedDraft)) : null}
        onAccepted={(loaded, binding, persisted) => {
          setDraft(loaded);
          setDraftEpoch((value) => value + 1);
          setConfigurationBinding(binding);
          setSavedDraft(JSON.stringify(persisted));
          setDeploymentSelection(null);
        }}
      />
    ) : null;

  return (
    <>
      <a className="skip-link" href="#content">
        {t("Zum Inhalt")}
      </a>
      <header className="portal-header">
        <button
          type="button"
          className="wordmark"
          onClick={() =>
            setView(session && platformAccess ? "repositories" : "workspaces")
          }
          aria-label={t("STACKIT – zum Arbeitsbereich")}
        >
          <img
            src="/brand/stackit.svg"
            alt={t("STACKIT")}
            width="128"
            height="28"
          />
        </button>
        <span className="header-divider" />
        <span className="product-name">{t("Landing Zone Configurator")}</span>
        <select
          className="language-switch"
          aria-label={t("Sprache")}
          value={currentLanguage()}
          onChange={(event) =>
            void setLanguage(event.target.value === "de" ? "de" : "en")
          }
        >
          <option value="de">Deutsch</option>
          <option value="en">English</option>
        </select>
        {session && (
          <button
            type="button"
            className="workspace-switch"
            aria-label={t("Arbeitsbereich wechseln")}
            title={session.tenant?.name ?? t("Arbeitsbereiche")}
            onClick={() => setView("workspaces")}
          >
            {session.tenant?.name ?? t("Arbeitsbereiche")}{" "}
            <span aria-hidden="true">▾</span>
          </button>
        )}
        <NotificationIndicator
          key={JSON.stringify([
            workspaceKey(session),
            session?.tenant?.roles,
            session?.tenant?.manageMembers,
          ])}
          session={session}
          onOpen={() => setView("notifications")}
        />
        <Account
          onSessionChange={changeSession}
          onLogin={finishLogin}
          onNavigate={beforeWorkspaceNavigation}
          beforeLogout={() =>
            !draftDirty ||
            window.confirm(
              t(
                "Abmelden? Nicht gespeicherte Änderungen bitte zuerst speichern oder herunterladen.",
              ),
            )
          }
          beforeLogin={() => {
            const owner = session ?? draftOwner.current;
            if (
              !preserveLoginDraft(draft, {
                ...(owner?.user.id && owner.tenant?.id
                  ? {
                      owner: {
                        userId: owner.user.id,
                        tenantId: owner.tenant.id,
                      },
                    }
                  : {}),
                binding: configurationBinding,
                savedDraft,
                location: { view, step, deploymentStep },
              })
            ) {
              setLoginError(
                "Dein Entwurf konnte nicht zwischengespeichert werden. Bitte lade ihn vor der Anmeldung herunter.",
              );
              return false;
            }
            loginInProgress.current = true;
            return true;
          }}
        />
      </header>
      <NotificationWorkspace session={session} />
      {sessionExpired && (
        <p role="status" className="notice">
          {t(
            "Deine Sitzung ist abgelaufen. Dein Entwurf bleibt hier erhalten und kann heruntergeladen werden. Melde dich erneut an, um ihn im selben Arbeitsbereich zu speichern.",
          )}
        </p>
      )}
      <div
        className={`portal-layout${view === "platformRetire" || view === "deployments" || view === "history" || view === "retire" ? " deployment-workflow" : ""}`}
      >
        <aside className="sidebar" aria-label={t("Anwendungsnavigation")}>
          <div className="workspace">
            <small>{t("ARBEITSBEREICH")}</small>
            <strong>{session?.tenant?.name ?? t("Landing Zones")}</strong>
          </div>
          <nav aria-label={t("Hauptnavigation")}>
            <button
              type="button"
              className={view === "workspaces" ? "nav-item active" : "nav-item"}
              aria-current={view === "workspaces" ? "page" : undefined}
              onClick={() => setView("workspaces")}
            >
              {t("Arbeitsbereiche")}
            </button>
            {platformAccess && (
              <ZoneNavigation
                key={String(configurationView)}
                title={t("Platform Landing Zones")}
                active={configurationView}
                open={() => setView("repositories")}
              >
                <button
                  type="button"
                  aria-current={view === "repositories" ? "page" : undefined}
                  onClick={() => setView("repositories")}
                >
                  {t("Alle Landing Zones")}
                </button>
                <a
                  href="/templates"
                  aria-current={
                    view === "templates" || view === "preview"
                      ? "page"
                      : undefined
                  }
                  onClick={(e) => {
                    e.preventDefault();
                    setView("templates");
                  }}
                >
                  {t("Neue Landing Zone")}
                </a>
                {platformAccess &&
                  (detailView || draft || deploymentSelection) &&
                  (view !== "editor" || draft) && (
                    <nav
                      className="zone-detail"
                      aria-label={t("Konfiguration")}
                    >
                      <strong className="zone-name">
                        {draft?.name ||
                          deploymentSelection?.name ||
                          t("Konfiguration auswählen")}
                      </strong>
                      {(
                        [
                          ["overview", "Übersicht"],
                          ["editor", "Konfiguration"],
                          ["plan", "Plan"],
                          ["apply", "Apply"],
                          ["history", "Verlauf"],
                          ["retire", "Rückbau"],
                        ] as const
                      ).map(([next, label]) => (
                        <button
                          key={next}
                          type="button"
                          disabled={Boolean(
                            draft &&
                              !configurationBinding &&
                              !deploymentSelection &&
                              ["apply", "history", "retire"].includes(next),
                          )}
                          aria-current={
                            next === view ||
                            (next === "retire" && view === "platformRetire") ||
                            (view === "deployments" && deploymentStep === next)
                              ? "page"
                              : undefined
                          }
                          onClick={() =>
                            next === "history"
                              ? openDeploymentStep(next)
                              : navigatePlatform(next)
                          }
                        >
                          {t(label)}
                        </button>
                      ))}
                      {view === "editor" && (
                        <button
                          type="button"
                          className="platform-plan-action"
                          disabled={!session}
                          onClick={() => {
                            setPlanFromDraft(true);
                            setRetryApply(false);
                            setRetryCredential(undefined);
                            setPlanDialogOpen(true);
                          }}
                        >
                          {t(
                            draftDirty
                              ? "Speichern und Plan erstellen"
                              : "Plan erstellen",
                          )}
                        </button>
                      )}
                    </nav>
                  )}
              </ZoneNavigation>
            )}
            {!session?.workspaceRequired && (
              <ZoneNavigation
                key={"app-" + String(view === "applications")}
                title={t("Application Landing Zones")}
                active={view === "applications"}
                open={() =>
                  view === "applications"
                    ? applicationList.current?.click()
                    : setView("applications")
                }
              >
                <div ref={setApplicationMenu} />
              </ZoneNavigation>
            )}
            <div className="nav-section" hidden={session?.workspaceRequired}>
              {t("Verwaltung")}
            </div>
            {platformAccess && (
              <button
                type="button"
                className={
                  view === "credentials" ? "nav-item active" : "nav-item"
                }
                aria-current={view === "credentials" ? "page" : undefined}
                onClick={() => setView("credentials")}
              >
                {t("Zugänge")}
              </button>
            )}
            <button
              type="button"
              hidden={session?.workspaceRequired}
              className={
                view === "organisation" ? "nav-item active" : "nav-item"
              }
              aria-current={view === "organisation" ? "page" : undefined}
              onClick={() => setView("organisation")}
            >
              {t("Benutzerverwaltung")}
            </button>
          </nav>
          <a
            className="source-link"
            href="https://github.com/stackitcloud/stackit-landing-zone"
            target="_blank"
            rel="noreferrer"
          >
            {t("Accelerator auf GitHub ↗")}
          </a>
        </aside>
        <main id="content" className="content">
          <InvitationAcceptance session={session} />
          {loginError && (
            <p role="alert" className="info-banner">
              {t(loginError)}
            </p>
          )}
          <nav aria-label={t("Brotkrumennavigation")} className="breadcrumbs">
            <button type="button" onClick={() => setView("workspaces")}>
              {t("Arbeitsbereiche")}
            </button>
            <span aria-hidden="true">/</span>
            {configurationView && view !== "repositories" && (
              <>
                <a
                  href="/configurations"
                  onClick={(event) => {
                    event.preventDefault();
                    setView("repositories");
                  }}
                >
                  {t("Platform Landing Zones")}
                </a>
                <span aria-hidden="true">/</span>
              </>
            )}
            {view === "applications" && session ? (
              <span className="zone-crumbs" ref={setApplicationCrumbs} />
            ) : (
              <>
                {detailView && view !== "retire" && draft && (
                  <>
                    <button
                      type="button"
                      onClick={() => navigatePlatform("overview")}
                    >
                      {draft.name || t("Neue Konfiguration")}
                    </button>
                    <span aria-hidden="true">/</span>
                  </>
                )}
                <span>
                  {view === "editor"
                    ? t("Konfiguration")
                    : view === "overview"
                      ? t("Übersicht")
                      : view === "platformRetire"
                        ? t("Rückbau")
                        : view === "notifications"
                          ? t("Benachrichtigungen")
                          : view === "workspaces"
                            ? t("Auswahl")
                            : view === "applications"
                              ? t("Application Landing Zones")
                              : view === "organisation"
                                ? t("Benutzerverwaltung")
                                : view === "templates"
                                  ? t("Templates")
                                  : view === "preview"
                                    ? t(describe(selected).title)
                                    : view === "retire"
                                      ? t("Rückbau")
                                      : view === "history"
                                        ? t("Verlauf")
                                        : view === "deployments"
                                          ? deploymentStep === "plan"
                                            ? t("Plan")
                                            : deploymentStep === "apply"
                                              ? t("Apply")
                                              : t("Vorbereitung")
                                          : view === "credentials"
                                            ? t("Deployment-Zugänge")
                                            : view === "repositories"
                                              ? t("Platform Landing Zones")
                                              : (draft?.name ??
                                                t("Neue Konfiguration"))}
                </span>
              </>
            )}
          </nav>
          <div className="page-heading">
            <div>
              <h1 ref={heading} tabIndex={-1}>
                {view === "overview"
                  ? t("Übersicht")
                  : view === "platformRetire"
                    ? t("Rückbau")
                    : view === "notifications"
                      ? t("Benachrichtigungen")
                      : view === "workspaces"
                        ? t("Arbeitsbereiche")
                        : view === "applications"
                          ? t("Application Landing Zones")
                          : view === "organisation"
                            ? t("Benutzerverwaltung")
                            : view === "templates"
                              ? t("Neue Konfiguration")
                              : view === "preview"
                                ? t(describe(selected).title)
                                : view === "retire"
                                  ? t("Rückbau")
                                  : view === "history"
                                    ? t("Verlauf")
                                    : view === "deployments"
                                      ? deploymentStep === "plan"
                                        ? t("Plan")
                                        : deploymentStep === "apply"
                                          ? t("Apply")
                                          : t("Vorbereitung")
                                      : view === "credentials"
                                        ? t("Deployment-Zugänge")
                                        : view === "repositories"
                                          ? t("Platform Landing Zones")
                                          : draft?.name ||
                                            t("Neue Konfiguration")}
              </h1>
              <p
                hidden={
                  view === "platformRetire" ||
                  view === "overview" ||
                  view === "deployments" ||
                  view === "history" ||
                  view === "retire"
                }
              >
                {view === "overview"
                  ? t("Übersicht")
                  : view === "platformRetire"
                    ? t("Rückbau")
                    : view === "notifications"
                      ? t("Benachrichtigungen")
                      : view === "workspaces"
                        ? (session?.user.login ?? "")
                        : view === "applications"
                          ? (session?.tenant?.name ?? "")
                          : view === "organisation"
                            ? t(
                                "Arbeitsbereiche, Organisationszuordnung und persönliche Rollen verwalten.",
                              )
                            : view === "templates"
                              ? t(
                                  "Wähle die passende Grundlage für deine Cloud-Umgebung.",
                                )
                              : view === "preview"
                                ? describe(selected).description
                                : view === "retire"
                                  ? t("Rückbau")
                                  : view === "history"
                                    ? (draft?.name ??
                                      deploymentSelection?.name ??
                                      "")
                                    : view === "deployments"
                                      ? t(
                                          "Gespeicherte Konfiguration, Ziel und Zugang nachvollziehbar verbinden.",
                                        )
                                      : view === "credentials"
                                        ? t(
                                            "Persönliche STACKIT-Service-Accounts für spätere Deployments verwalten.",
                                          )
                                        : view === "repositories"
                                          ? t(
                                              "Konfigurationen in deinem Arbeitsbereich speichern und wieder öffnen.",
                                            )
                                          : t(
                                              "Passe deine Landing Zone an. Die Strukturansicht aktualisiert sich mit deinen Angaben.",
                                            )}
              </p>
            </div>
            <span
              className="badge"
              hidden={
                view === "platformRetire" ||
                view === "overview" ||
                view === "deployments" ||
                view === "history" ||
                view === "retire"
              }
            >
              {view === "editor"
                ? t("Lokaler Entwurf")
                : t("STACKIT Accelerator")}
            </span>
          </div>
          {platformAccess && detailView && (view !== "editor" || draft) && (
            <span className="configuration-context" hidden={view === "retire"}>
              {draft?.name ??
                deploymentSelection?.name ??
                t("Konfiguration auswählen")}
              {(draft || deploymentSelection) && " · "}
              {configurationBinding
                ? t("Revision {{value0}}{{value1}}", {
                    value0: configurationBinding.revision,
                    value1: draftDirty ? t(" · Nicht gespeichert") : "",
                  })
                : deploymentSelection && "revision" in deploymentSelection
                  ? t("Revision {{value0}}", {
                      value0: deploymentSelection.revision,
                    })
                  : draft
                    ? t("Nicht gespeichert")
                    : ""}
            </span>
          )}
          {view === "notifications" && (
            <Notifications
              key={JSON.stringify([
                workspaceKey(session),
                session?.tenant?.roles,
                session?.tenant?.manageMembers,
              ])}
              session={session}
            />
          )}
          {(view === "organisation" || view === "workspaces") && (
            <Organisation
              key={`${view}:${workspaceKey(session) ?? "guest"}`}
              session={session}
              selectionOnly={view === "workspaces"}
              restoreLastWorkspace={
                (returningFromLogin || window.location.pathname === "/") &&
                !draft
              }
              onNavigate={beforeWorkspaceNavigation}
              beforeSwitch={() => {
                if (
                  draftDirty &&
                  !window.confirm(
                    t(
                      "Arbeitsbereich wechseln? Nicht gespeicherte Änderungen am Entwurf gehen verloren.",
                    ),
                  )
                )
                  return false;
                return true;
              }}
            />
          )}
          {session && !session.workspaceRequired && view === "retire" && (
            <RetirementPanel
              key={`retirements:${workspaceKey(session)}`}
              session={session}
              manage={platformAccess && view === "retire"}
              standalone={view === "retire"}
            />
          )}
          {planDialogOpen && session && platformAccess && (
            <PlanDialog
              key={`plan:${workspaceKey(session)}`}
              session={session}
              selection={currentPlanSelection}
              name={
                planFromDraft
                  ? (draft?.name ?? "")
                  : (deploymentSelection?.name ?? "")
              }
              configurationId={
                planFromDraft
                  ? (configurationBinding?.id ?? null)
                  : (deploymentSelection?.configurationId ?? null)
              }
              {...(planFromDraft && (draftDirty || !configurationBinding)
                ? { onSave: saveForPlan }
                : {})}
              preferredCredentialId={retryCredential}
              retry={retryApply}
              onClose={() => setPlanDialogOpen(false)}
              onStarted={(selected) => {
                setDeploymentSelection(selected);
                setPlanDialogOpen(false);
                setPlanRefresh((value) => value + 1);
                setView("deployments", "plan");
              }}
            />
          )}
          <CloudCatalogueProvider
            key={`catalogues:${workspaceEpoch}:${platformAccess ? "platform" : "application"}`}
          >
            {view === "applications" && !session?.workspaceRequired && (
              <Applications
                menu={applicationMenu}
                crumbs={applicationCrumbs}
                lastOrder={lastOrder}
                listButton={applicationList}
                key={`applications:${workspaceKey(session) ?? "guest"}`}
                session={session}
                draft={draft && isCommonDraft(draft) ? draft : null}
                onSelectConfiguration={() => setView("repositories")}
                configurationDirty={draftDirty}
                configurationSaved={!!configurationBinding && !draftDirty}
                configurationId={configurationBinding?.id ?? null}
                onEditTemplates={openLegacyTemplates}
                onTemplateEditingChange={setApplicationTemplateEditing}
                templateEditor={
                  platformAccess && draft && isCommonDraft(draft) ? (
                    <>
                      <h3>{t("Assistant für Template-Entwürfe")}</h3>
                      <p>
                        {t(
                          "Der Assistant verwendet die geöffnete Plattformkonfiguration einschließlich ihrer Template-Entwürfe. Nenne das gewünschte Template und prüfe die vorgeschlagenen Änderungen vor der Übernahme. Speichere sie anschließend ausdrücklich; eine Veröffentlichung erfolgt separat.",
                        )}
                      </p>
                      {assistantPanel}
                      <TemplateDraftEditor
                        key={draft.id}
                        draft={draft}
                        session={session}
                        savedConfigurationId={configurationBinding?.id ?? null}
                        onChange={setDraft}
                      />
                      <Configurations
                        session={session}
                        draft={draft}
                        binding={configurationBinding}
                        dirty={draftDirty}
                        compact
                        onSaved={saveConfigurationBinding}
                        onForgot={forgetConfiguration}
                        onLoad={loadConfiguration}
                        onAdviceChange={(advice) => {
                          planAdvice.current = advice;
                        }}
                        onPrepare={openDeployment}
                        onPlanCurrent={() => {
                          setPlanFromDraft(true);
                          setRetryApply(false);
                          setRetryCredential(undefined);
                          setPlanDialogOpen(true);
                        }}
                      />
                    </>
                  ) : undefined
                }
              />
            )}
            {platformAccess && (
              <>
                <div
                  hidden={
                    view !== "editor" &&
                    !(view === "applications" && applicationTemplateEditing)
                  }
                >
                  <CloudCataloguePanel
                    session={session}
                    key={credentialRevision}
                  />
                </div>
                {platformAccess &&
                  (view === "deployments" || view === "history") && (
                    <Deployments
                      key={`${workspaceKey(session) ?? "guest"}:${view}`}
                      session={session}
                      selection={deploymentSelection}
                      historyOnly={view === "history"}
                      step={deploymentStep}
                      onStep={openDeploymentStep}
                      configurationId={
                        deploymentSelection?.configurationId ??
                        configurationBinding?.id ??
                        (draft ? "unsaved" : undefined)
                      }
                      onChoose={() => setView("repositories")}
                      onSelect={(selection) => openDeployment(selection, false)}
                      onNewPlan={() => {
                        setPlanFromDraft(
                          Boolean(
                            draft &&
                              configurationBinding?.id ===
                                deploymentSelection?.configurationId,
                          ),
                        );
                        setRetryApply(false);
                        setRetryCredential(undefined);
                        setPlanDialogOpen(true);
                      }}
                      onRetryApply={(id, credential, repository) =>
                        void retryFromPlan(id, credential, repository)
                      }
                      refreshKey={planRefresh}
                    />
                  )}
                {view === "credentials" && (
                  <Credentials
                    key={
                      workspaceKey(session) ?? session?.user.login ?? "guest"
                    }
                    session={session}
                    onChanged={() =>
                      setCredentialRevision((revision) => revision + 1)
                    }
                  />
                )}
                {view === "templates" && session && (
                  <TemplateAdvice
                    onStart={start}
                    key={`template-advice:${workspaceKey(session)}`}
                    session={session}
                    onChoose={(id, selection, basics) => {
                      setPreviewBasics({
                        template: id,
                        selection,
                        values: basics,
                      });
                      if (templates.some((item) => item.id === id))
                        setView("preview", id);
                    }}
                  />
                )}
                {view === "templates" && (
                  <>
                    <div className="info-banner">
                      <span aria-hidden="true">ⓘ</span>
                      <p>
                        {t(
                          "Als Platform Engineer konfigurierst du zentrale Dienste und Application Landing Zone Templates. Konkrete Anwendungsprojekte entstehen später durch Bestellungen eines Application Owners.",
                        )}
                      </p>
                    </div>
                    <div className="toolbar">
                      <h2>
                        {t("Verfügbare Templates")}{" "}
                        <span className="muted">({matching.length})</span>
                      </h2>
                      <div className="search">
                        <label className="sr-only" htmlFor="template-search">
                          {t("Templates durchsuchen")}
                        </label>
                        <input
                          id="template-search"
                          type="search"
                          placeholder={t("Templates durchsuchen")}
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="template-grid">
                      {matching.map((template) => {
                        const meta = describe(template);
                        const count =
                          Object.keys(
                            objectValue(template.values.landing_zones),
                          ).length +
                          (Array.isArray(template.values.sandboxes)
                            ? template.values.sandboxes.length
                            : 0);
                        return (
                          <article className="template-card" key={template.id}>
                            <div className="card-top">
                              <span
                                className="template-icon"
                                aria-hidden="true"
                              >
                                {template.id === "standalone" ? "▦" : "◇"}
                              </span>
                              <span className="tag">{t(meta.category)}</span>
                            </div>
                            <h3>{t(meta.title)}</h3>
                            <p>{meta.description}</p>
                            <div className="card-meta">
                              <span>
                                {count}{" "}
                                {count === 1
                                  ? t("Application Landing Zone Template")
                                  : t("Application Landing Zone Templates")}
                              </span>
                              <span>{t("Editor verfügbar")}</span>
                            </div>
                            <button
                              type="button"
                              className="button secondary card-button"
                              onClick={() => {
                                setView("preview", template.id);
                              }}
                            >
                              {t("Template ansehen")}
                              <span aria-hidden="true">→</span>
                              <span className="sr-only">: {t(meta.title)}</span>
                            </button>
                          </article>
                        );
                      })}
                    </div>
                    {!matching.length && (
                      <div className="empty-state">
                        <h2>{t("Kein passendes Template gefunden")}</h2>
                        <p>{t("Versuche einen anderen Suchbegriff.")}</p>
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() => setSearch("")}
                        >
                          {t("Suche zurücksetzen")}
                        </button>
                      </div>
                    )}
                  </>
                )}
                {view === "preview" && (
                  <div className="editor-layout">
                    <section className="panel">
                      <h2>{t("Über diese Vorlage")}</h2>
                      <p>{describe(selected).description}</p>
                      <dl className="summary-list">
                        <dt>
                          {t("Application Landing Zone Template-Entwürfe")}
                        </dt>
                        <dd>{preview.projectTemplates?.length ?? 0}</dd>

                        <dt>{t("Herkunft")}</dt>
                        <dd>
                          <code>{selected.source}</code>
                        </dd>
                      </dl>
                      {
                        <>
                          <p>
                            {t(
                              "Erstelle eine Plattformkonfiguration mit zentralen Diensten und Application Landing Zone Template-Entwürfen. Die Beispielprojekte der Accelerator-Vorlage werden zu Vorlagen, nicht direkt zu Anwendungsprojekten. Veröffentlichung und Bestellung folgen im Ansicht Application Landing Zones.",
                            )}
                          </p>
                          {previewBasics?.template === selected.id &&
                            previewBasics.values && (
                              <AdviceBasics values={previewBasics.values} />
                            )}
                          <button
                            type="button"
                            className="button primary"
                            onClick={() =>
                              start(
                                selected.id,
                                previewBasics?.template === selected.id
                                  ? previewBasics.selection
                                  : undefined,
                                previewBasics?.template === selected.id
                                  ? previewBasics.values
                                  : undefined,
                              )
                            }
                          >
                            {t("Konfiguration erstellen")}
                          </button>
                        </>
                      }
                      <details className="technical">
                        <summary>
                          {t("Originale Accelerator-Quelldaten ansehen")}
                        </summary>
                        <pre>{JSON.stringify(values, null, 2)}</pre>
                      </details>
                    </section>
                    <Topology
                      values={compileCommonConfiguration(preview)}
                      projectTemplates={preview.projectTemplates}
                    />
                  </div>
                )}
                <div
                  hidden={
                    view !== "repositories" &&
                    view !== "editor" &&
                    view !== "overview" &&
                    view !== "platformRetire"
                  }
                >
                  <div className="actions" hidden={view !== "repositories"}>
                    <button
                      type="button"
                      className="button primary"
                      onClick={() => setView("templates")}
                    >
                      {t("Neue Landing Zone")}
                    </button>
                    {session && (
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => setView("retire")}
                      >
                        {t("Alle Rückbauten")}
                      </button>
                    )}
                    {draft && (
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => setView("editor")}
                      >
                        {t("{{value0}} weiterbearbeiten", {
                          value0: draft.name || t("Entwurf"),
                        })}
                      </button>
                    )}
                  </div>
                  {view === "editor" &&
                    session &&
                    draft &&
                    isCommonDraft(draft) &&
                    reviewingTemplate &&
                    review && (
                      <TemplateReview
                        key={draft.id}
                        session={session}
                        draft={draft}
                        selection={review.selection}
                        onClose={() => setReview(null)}
                        onApply={(candidate) => {
                          setDraft(candidate);
                          setDraftEpoch((value) => value + 1);
                          setReview(null);
                        }}
                      />
                    )}
                  <Configurations
                    key={`configurations:${workspaceKey(session) ?? "guest"}`}
                    session={session}
                    draft={draft}
                    binding={configurationBinding}
                    dirty={draftDirty}
                    display={
                      view === "overview" || view === "platformRetire"
                        ? view
                        : view === "repositories" || view === "editor"
                          ? "list"
                          : "hidden"
                    }
                    onNavigate={navigatePlatform}
                    compact={view === "editor"}
                    onBasics={setDraft}
                    onSaved={saveConfigurationBinding}
                    onForgot={forgetConfiguration}
                    onAdviceChange={
                      view === "editor"
                        ? (advice) => {
                            planAdvice.current = advice;
                          }
                        : undefined
                    }
                    onPrepare={openDeployment}
                    onPlanCurrent={() => {
                      setPlanFromDraft(true);
                      setRetryApply(false);
                      setRetryCredential(undefined);
                      setPlanDialogOpen(true);
                    }}
                    onLoad={loadConfiguration}
                  />
                  <div hidden={view !== "repositories"}>
                    {view !== "workspaces" && (
                      <ForkWorkspace
                        sourceConfigurationId={configurationBinding?.id ?? null}
                        key={
                          workspaceKey(session) ??
                          session?.user.login ??
                          "guest"
                        }
                        session={session}
                        path={
                          view === "preview"
                            ? `/templates/${selected.id}`
                            : view === "editor"
                              ? `/configurations/edit/${step}`
                              : `/${view}`
                        }
                        onRestore={(loaded, path) => {
                          setDraft(loaded);
                          setConfigurationBinding(null);
                          if (path) {
                            window.history.replaceState(null, "", path);
                            window.dispatchEvent(new PopStateEvent("popstate"));
                          }
                        }}
                        draft={draft}
                        draftEpoch={draftEpoch}
                        onEdit={() => setView("editor")}
                        onPrepare={openDeployment}
                        onLoad={(loaded) => {
                          setDraft(loaded);
                          setConfigurationBinding(null);
                          setView("editor");
                        }}
                      />
                    )}
                  </div>
                </div>
                {view === "editor" && !reviewingTemplate && assistantPanel}
                {view === "editor" && !draft && (
                  <section className="panel">
                    <h2>{t("Kein Entwurf in diesem Tab")}</h2>
                    <p>
                      {t(
                        "Öffne eine gespeicherte Konfiguration oder beginne mit einem Template.",
                      )}
                    </p>
                    <button
                      type="button"
                      className="button primary"
                      onClick={() => setView("repositories")}
                    >
                      {t("Gespeicherte Konfiguration öffnen")}
                    </button>
                  </section>
                )}
                {view === "editor" &&
                  draft &&
                  (isCommonDraft(draft) ? (
                    <CommonEditor
                      draft={draft}
                      onChange={setDraft}
                      onOpenTemplates={() => setView("applications")}
                      step={step}
                      onStepChange={(next) => setView("editor", next)}
                      onOpenStorage={() => setView("repositories")}
                    />
                  ) : (
                    <>
                      <div className="info-banner legacy-copy-banner">
                        <p>
                          {t(
                            "Zum Bearbeiten von Vorlagen wird der Entwurf im aktuellen Format geöffnet. Die Projekte bleiben in dieser Konfiguration.",
                          )}
                        </p>
                        <button
                          type="button"
                          className="button secondary"
                          onClick={openLegacyTemplates}
                        >
                          {t("Template-Entwürfe bearbeiten")}
                        </button>
                      </div>
                      <ConfigurationEditor
                        step={step}
                        onStepChange={(next) => setView("editor", next)}
                        onOpenStorage={() => setView("repositories")}
                        template={standaloneTemplate}
                        draft={draft}
                        onChange={setDraft}
                      />
                    </>
                  ))}
              </>
            )}
          </CloudCatalogueProvider>
          <footer className="page-footer">
            <span>{t("Landing Zone Configurator")}</span>
          </footer>
        </main>
      </div>
    </>
  );
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
