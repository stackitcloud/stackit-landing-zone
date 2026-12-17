export const englishMessages: Record<string, string> = {
  "Gleiche die folgenden Anforderungen mit dem aktuellen Entwurf ab. Schlage nur noch fehlende Konfiguration vor. Berücksichtige spätere Korrekturen und frage nur bei offenen Entscheidungen nach.":
    "Compare the following requirements with the current draft. Propose only missing configuration. Respect later corrections and only ask about unresolved decisions.",
  "Für eine einzelne Nachricht ist die Beratung zu lang. Wähle oben eine Nachricht aus.":
    "The consultation is too long for one message. Select an individual message above.",
  "Anforderungen mit Entwurf abgleichen": "Compare requirements with draft",
  "Im Chat bearbeiten": "Edit in chat",
  "Prüfe die vorbereitete Nachricht und sende sie ab. Du entscheidest, welche Änderungen du übernimmst.":
    "Review and send the prepared message. Choose which changes to accept.",

  "Grundlagen aus deiner Beratung": "Basics from your consultation",
  "Diese Angaben im neuen Entwurf verwenden":
    "Use these values in the new draft",
  "Gezeigte Grundlagen im Entwurf ersetzen":
    "Replace the listed values in the draft",
  "Grundlagen aus der Beratung übernommen. Prüfe sie vor dem Speichern.":
    "Basics copied from your consultation. Review them before saving.",
  "Alle Landing Zones": "All landing zones",
  "Menü einklappen: {{name}}": "Collapse menu: {{name}}",
  "Menü ausklappen: {{name}}": "Expand menu: {{name}}",
  "Die Plattform verwaltet die bestehenden Anwendungsprojekte direkt. Vorlagen für neue Bestellungen kannst du separat bearbeiten.":
    "The platform manages existing application projects directly. You can edit templates for new orders separately.",
  "Erweitert · Direkt verwaltete Anwendungsprojekte":
    "Advanced · Directly managed application projects",
  "Direkt verwaltete Anwendungsprojekte":
    "Directly managed application projects",
  "Änderungen an diesen Projekten werden mit dem Plattform-Apply ausgeführt.":
    "Changes to these projects take effect when you apply the platform plan.",
  "Projekte verwalten": "Manage projects",
  "Zurück zur Plattform": "Back to platform",
  "Vorlage aus vorhandenem Projekt erstellen":
    "Create a template from an existing project",
  "Übernimm die Dienste und Netzwerkeinstellungen eines Projekts. Das Original bleibt direkt verwaltet. Prüfe die Zugriffsrechte der Vorlage vor der Veröffentlichung.":
    "Copy the services and network settings of an existing project. The platform continues to manage the original project. Review the template permissions before publishing.",
  Quellprojekt: "Source project",
  "Projekt auswählen": "Select project",
  "Vorlage erstellen": "Create template",
  "Das ältere Konfigurationsformat konnte nicht geöffnet werden. Der Entwurf bleibt erhalten.":
    "Could not open the older configuration format. Your draft is preserved.",
  "Zum Bearbeiten von Vorlagen wird der Entwurf im aktuellen Format geöffnet. Die Projekte bleiben in dieser Konfiguration.":
    "Editing templates opens your draft in the current format. Your projects remain in this configuration.",
  "Ungültige Zuordnung der Projektinstanzen.":
    "The project assignments are invalid.",
  "Projektinstanzen müssen der Plattform ausdrücklich zugeordnet sein.":
    "Project instances must be explicitly assigned to the platform.",
  "Diese Vorlagenkennung wird bereits von einem Projekt verwendet.":
    "A project already uses this template key.",
  "Der Cluster bestätigt keinen STACKIT-IDP. Der Namespace wird ohne automatische Leserechte angelegt.":
    "The cluster does not confirm STACKIT IDP support. The namespace will be created without automatic read access.",
  "Erweiterte Namespace-Dienste für den OpenTofu-Export":
    "Advanced namespace services for OpenTofu export",
  "Für die private Kubernetes-API brauchst du eine Verbindung zur SNA, etwa über das Firmennetz.":
    "To reach the private Kubernetes API, connect to the SNA, for example through your corporate network.",
  "Mit meiner STACKIT-ID anmelden": "Sign in with my STACKIT ID",
  "Verwende die STACKIT-ID der Bestellung. Zum Abruf der IDP-Kubeconfig brauchst du im Cluster-Projekt die Berechtigung ske.cluster.kubeconfig.idp.create. Alternativ stellt das Plattformteam die IDP-Kubeconfig bereit.":
    "Use the STACKIT ID that placed the order. Downloading the IDP kubeconfig requires ske.cluster.kubeconfig.idp.create in the cluster project. Alternatively, ask the platform team for the IDP kubeconfig.",
  "Wartet auf den Projekt-Apply": "Waiting for project apply",
  "Namespace wird eingerichtet": "Provisioning namespace",
  "Namespace bereit. Die Cluster-Identität ist nicht zugeordnet. Es wurden keine Leserechte vergeben.":
    "Namespace ready. The cluster identity is not mapped. No read access was granted.",
  "Namespace bereit mit Leserechten für den Besteller":
    "Namespace ready with read access for the requester",
  "Namespace-Auftrag fehlgeschlagen. Die Prüfung wird wiederholt.":
    "Namespace operation failed. The check will be repeated.",
  "Namespace wird entfernt": "Removing namespace",
  "Namespace entfernt": "Namespace removed",
  "Eigenen Namespace im Plattform-Cluster bestellen":
    "Request a dedicated namespace on the platform cluster",
  "Nach dem Projekt-Apply wird ein eigener Namespace angelegt. Bei bestätigter Identitätszuordnung erhält der Besteller dort Leserechte.":
    "A dedicated namespace is created after project apply. The requester gets read access there if their cluster identity is confirmed.",
  "Für diesen Namespace fehlen eine bestätigte Identität oder ein passender Runner am aktuellen Plattformziel.":
    "This namespace requires a verified identity and a matching runner for the current platform target.",
  "Wähle für Corporate genau einen privaten Plattform-Cluster in derselben Region und SNA.":
    "Corporate requires exactly one private platform cluster in the same region and SNA.",
  "Für Public wird genau ein Plattform-Cluster mit öffentlicher Kubernetes-API in derselben Region benötigt.":
    "Public requires exactly one platform cluster with a public Kubernetes API in the same region.",
  "Prüfe beim Veröffentlichen, ob die SNA-ID des Clusters zum Plattformziel gehört.":
    "When publishing, verify that the cluster SNA ID matches the platform target.",
  "Private Kubernetes-API über einen Runner in derselben SNA":
    "Private Kubernetes API via a runner in the same SNA",
  "Öffentliche Kubernetes-API ohne privaten Runner":
    "Public Kubernetes API without a private runner",
  "Bereinige zuerst die privaten Cluster-Ressourcen. Aktualisiere anschließend die Plattformliste.":
    "Clean up the private cluster resources first. Then refresh the platform list.",
  "Private Ressourcen vor dem Rückbau entfernen":
    "Remove private resources before retirement",
  "Der Rückbau sperrt den privaten Runner. Prüfe die Inhalte und entferne nur freigegebene Ressourcen. Aktualisiere danach die Liste.":
    "Retirement disables private execution for this platform. Inspect the contents and remove only approved resources. Then refresh the list.",
  "Eine private Zuordnung ist nicht verfügbar. Lass die Bindung an den Plattform-Apply prüfen.":
    "A private target is unavailable. Ask the operator to check its platform apply binding.",
  "Plattformliste aktualisieren": "Refresh platform list",
  "Kubernetes-Namespace im Entwurf vorsehen":
    "Include a Kubernetes namespace in the draft",
  "Private Runner in STACKIT Git": "Private runners in STACKIT Git",
  "Registrierung nicht bestätigt": "Registration unconfirmed",
  "Runner-Pool anzeigen": "View runner pool",
  "Erwartetes Paket": "Expected package",
  Verfügbar: "Available",
  Beschäftigt: "Busy",
  Offline: "Offline",
  "Letzte erfolgreiche Ausführung": "Last successful execution",
  "Git meldet den Runner-Status. Der Zugriff auf den Cluster wird separat geprüft.":
    "Git reports runner status. Cluster access is checked separately.",
  "Namespace anlegen": "Create namespace",
  "Namespace korrigieren": "Repair namespace",
  "Namespace löschen": "Delete namespace",
  "Namespace-Plan erstellen": "Plan namespace",
  "Namespace-Löschung planen": "Plan namespace removal",
  "Namespace erfolgreich gelöscht.": "Namespace deleted successfully.",
  "Namespace erfolgreich gespeichert.": "Namespace saved successfully.",
  "Kein Namespace zum Löschen vorhanden.": "No namespace to delete.",
  "Namespace ist unverändert.": "Namespace unchanged.",
  "Die Löschung entfernt alle Inhalte des Namespace, auch manuell angelegte Ressourcen. Gib zur Bestätigung den Namen ein.":
    "Deleting this namespace removes all its contents, including manually created resources. Enter its name to confirm.",
  "Dieser Namespace hat einen eigenen OpenTofu-State. Jede Änderung erfordert deine Freigabe.":
    "This namespace has its own OpenTofu state. Each change requires your approval.",
  online: "online",
  "Der Pool erstellt ein Automation-Projekt mit privaten VMs. Gib nur den öffentlichen SSH-Schlüssel an. Registriere den Pool nach dem Apply in STACKIT Git.":
    "The pool creates an automation project with private VMs. Supply only the public SSH key. Register the pool in STACKIT Git after apply.",
  "Der Namespace benötigt eine separate Kubernetes-Ausführung. Der Plattformlauf darf diese Änderung nicht überspringen.":
    "The namespace requires a separate Kubernetes operation. The platform run cannot skip this change.",
  "Die Plattform enthält keinen zentralen Git-Service. Registriere die Runner nach dem Apply in einem vorhandenen privaten STACKIT-Git-Repository oder ergänze Git.":
    "The platform has no central Git service. Register the runners in an existing private STACKIT Git repository after apply or add Git.",
  "Gib die Image-UUID, eine private Verwaltungs-IP und den öffentlichen Ed25519-Schlüssel an. Zugangstoken gehören nicht in die Konfiguration.":
    "Provide the image UUID, a private management IP and the public Ed25519 key. Keep access tokens out of the configuration.",
  "Prüfe Pool-Schlüssel, Region, Zone, VM-Anzahl und Netzgröße. Verwende 1–16 VMs und ausreichend freie Adressen.":
    "Check the pool key, region, zone, VM count and subnet size. Use 1–16 VMs and allow enough addresses.",
  "Der Pool benötigt eine vorhandene SNA-ID oder einen Netzwerkbereich seiner Region.":
    "The pool needs an existing SNA ID or a network area in its region.",
  "Namespace-Vorlagen benötigen den unterstützten Einzelregionen-Pfad für Cluster und Projekte.":
    "Namespace templates require the supported single-region cluster and project configuration.",
  "Die Namespace-Vorlage benötigt genau einen Plattform-Cluster. Prüfe die Cluster-Auswahl vor der Bestellung.":
    "The namespace template requires exactly one platform cluster. Check the cluster selection before ordering.",
  "Ein passender Pool ist geplant. Prüfe vor dem Namespace-Auftrag die Git-Registrierung, private Erreichbarkeit und Kubernetes-Rechte. Die Cluster-Prüfung allein aktiviert keine Namespace-Bestellungen.":
    "A matching pool is planned. Verify Git registration, private connectivity and Kubernetes permissions before requesting the namespace. The cluster check alone does not enable namespace orders.",
  "Für den Namespace fehlt ein privater Runner in der Region und SNA des Clusters. Ergänze unter Plattform einen passenden Pool. Die Cluster-Anlage selbst benötigt ihn nicht.":
    "This namespace needs a private runner in the cluster’s region and SNA. Add a matching pool under Platform. Cluster creation itself does not require the pool.",
  "Die Cluster-Anlage nutzt die STACKIT-API. Für spätere Namespace- oder Helm-Aufträge brauchst du Zugriff auf die private Kubernetes-API.":
    "Cluster creation uses the STACKIT API. Subsequent namespace or Helm operations require access to the private Kubernetes API.",
  "SSH-Schlüsselpaar": "SSH key pair",
  "Private Verwaltungs-IP": "Private management IP",
  "Runner-Anzahl": "Runner count",
  "Privater Runner": "Private runner",
  "Private Runner": "Private runners",
  "Git-Auftrag": "Git job",
  "Änderung zur Freigabe": "Change awaiting approval",
  Prüfnachweis: "Check details",
  "Freigabe bis": "Approve by",
  "Das private Git-Repository konnte nicht geprüft werden. Prüfe Zugriff und Workflow.":
    "The private Git repository could not be verified. Check access and workflow.",
  "Für diesen Cluster fehlt die Berechtigung. Prüfe Workspace und Rolle.":
    "Access to this cluster was denied. Check your workspace and role.",
  "Dieser Prüfplan kann nicht mehr freigegeben werden. Prüfe den aktuellen Status.":
    "This plan can no longer be approved. Check the current status.",
  "Der Prüfstatus ist unklar. Aktualisiere ihn vor einer weiteren Aktion.":
    "The check status is uncertain. Refresh it before taking further action.",
  "Die Übernahmefrist ist abgelaufen. Ziehe den Auftrag zurück und plane erneut.":
    "The pickup deadline has passed. Withdraw the request and plan again.",
  "Der Plattformstand ist nicht mehr verfügbar oder gesperrt. Aktualisiere den Ausführungsstatus.":
    "The platform state is unavailable or locked. Refresh the execution status.",
  "Kein passender privater Runner verfügbar. Prüfe die Registrierung und den Status in STACKIT Git.":
    "No matching private runner is available. Check registration and status in STACKIT Git.",
  "Der Plan ist abgelaufen. Verwirf ihn und erstelle einen neuen.":
    "The plan has expired. Discard it and create a new one.",
  "Prüfstatus aktualisieren": "Refresh check status",
  "Wartenden Auftrag zurückziehen": "Withdraw queued request",
  "Prüfplan verwerfen": "Discard check plan",
  "Testdaten erfolgreich gespeichert.": "Test data saved successfully.",
  "Testdaten erfolgreich gelöscht.": "Test data removed successfully.",
  "Die freigegebene Änderung wird ausgeführt.": "Applying the approved change.",
  "Der Plan wird erstellt.": "Preparing the plan.",
  "Wartet auf Übernahme im privaten Netz.":
    "Waiting for execution in the private network.",
  "Keine Testdaten zum Löschen vorhanden.": "No test data to remove.",
  "Testdaten sind unverändert.": "Test data is unchanged.",
  "Testdaten löschen": "Delete test data",
  "Testdaten korrigieren": "Repair test data",
  "Testdaten anlegen": "Create test data",
  "Entfernen der Testdaten planen": "Plan test data removal",
  "Prüfung planen": "Plan check",
  "Die Prüfung verwaltet nur die ConfigMap lza-runner-test/lza-check. Jeder Schreibzugriff erfordert deine Freigabe.":
    "This check manages only the lza-runner-test/lza-check ConfigMap. Each write requires your approval.",
  "Privaten Cluster prüfen": "Check private cluster",
  "Datei oder Namen ändern": "Change file or name",
  "Keine Datei ausgewählt": "No file selected",
  "Konfiguration importieren": "Import configuration",
  "Die Datei ist größer als 256 KiB. Bitte verkleinere sie.":
    "The file exceeds 256 KiB. Please reduce its size.",
  "Es werden gerade andere Dateien geprüft. Bitte versuche es gleich erneut.":
    "Other files are being checked. Please try again shortly.",
  "Der Dateiimport ist gerade nicht verfügbar. Deine Datei wurde nicht gespeichert. Bitte versuche es später erneut.":
    "File import is currently unavailable. Your file has not been saved. Please try again later.",
  "Du hast in diesem Arbeitsbereich keine Berechtigung, Konfigurationen zu importieren.":
    "You do not have permission to import configurations in this workspace.",
  "Die Datei enthält einen Syntaxfehler.": "The file contains a syntax error.",
  "Erlaubt sind Variablenzuweisungen, keine Ressourcen-, Provider- oder Modulblöcke.":
    "Use variable assignments, without resource, provider or module blocks.",
  "Verwende konkrete Werte statt Variablenreferenzen oder Funktionsaufrufen.":
    "Use explicit values instead of variable references or function calls.",
  "Zugangsdaten gehören in ein Zugangsprofil. Entferne dieses Feld aus der Datei.":
    "Credentials belong in an access profile. Remove this field from the file.",
  "Dieses Feld wird vom aktuellen Accelerator nicht unterstützt.":
    "This field is not supported by the current Accelerator.",
  "Die Datei enthält keine Konfiguration.":
    "The file does not contain a configuration.",
  "Die Konfiguration ist zu groß oder zu tief verschachtelt.":
    "The configuration is too large or deeply nested.",
  "Der Import konnte nicht abgeschlossen werden. Prüfe deine Berechtigung und versuche es erneut.":
    "The import could not be completed. Check your permissions and try again.",
  "Der Import konnte nicht abgeschlossen werden.":
    "The import could not be completed.",
  "Importiere eine Accelerator-Konfiguration, prüfe die Vorschau und speichere sie als neue Konfiguration.":
    "Import an Accelerator configuration, review the preview and save it as a new configuration.",
  Importschritte: "Import steps",
  "Datei auswählen": "Choose file",
  "Vorschau prüfen": "Review preview",
  "Als neue Konfiguration speichern": "Save as new configuration",
  Konfigurationsdatei: "Configuration file",
  "Unterstützt: .tfvars und .tfvars.json · maximal 256 KiB. Zugangsdaten separat im Zugangsprofil hinterlegen.":
    "Supported: .tfvars and .tfvars.json · up to 256 KiB. Store credentials separately in an access profile.",
  "Name der neuen Konfiguration": "New configuration name",
  "Bitte korrigiere die Datei": "Please correct the file",
  "Der Wert entspricht nicht dem Accelerator-Schema.":
    "The value does not match the Accelerator schema.",
  "Zeile {{value0}}, Spalte {{value1}}": "Line {{value0}}, column {{value1}}",
  Importvorschau: "Import preview",
  "Bereit zum Import": "Ready to import",
  "Die Datei ist mit dem aktuellen Konfigurationsschema kompatibel. Fachliche Abhängigkeiten und Cloud-Zugänge werden beim Plan separat geprüft.":
    "The file is compatible with the current configuration schema. Service dependencies and cloud access are checked separately during planning.",
  "Enthaltene Einstellungen": "Included settings",
  "Der Import übernimmt keine bestehenden Cloud-Ressourcen, States oder Zugangsprofile. Vorhandene Konfigurationen bleiben unverändert.":
    "Import does not adopt existing cloud resources, states or access profiles. Existing configurations remain unchanged.",
  "Wird verarbeitet …": "Processing …",
  "Als neue Konfiguration importieren": "Import as new configuration",
  "Vorschau erstellen": "Create preview",
  "Aktuellen Entwurf durch die importierte Konfiguration ersetzen?":
    "Replace the current draft with the imported configuration?",
  "Die gespeicherte Vorlagenrevision wird von dieser Instanz noch nicht unterstützt. Die Konfiguration bleibt erhalten. Wende dich an den Betreiber, damit diese Revision geprüft und unterstützt wird.":
    "The saved template revision is not supported by this instance yet. Your configuration is preserved. Contact the operator to have this revision reviewed and supported.",
  "Projekt gelöscht – wartet auf endgültige Bestätigung":
    "Project deleted – awaiting final confirmation",
  "Die Löschung wurde ausgeführt. STACKIT führt das Projekt noch im Löschstatus. Die App prüft die endgültige Löschung automatisch. Für diese Application Landing Zone folgt kein weiterer Löschschritt.":
    "Deletion has been executed. STACKIT still reports the project as deleting. The app checks final deletion automatically. No further deletion phase follows for this application landing zone.",
  "Keine Aktion erforderlich.": "No action required.",
  "Die Statusaktualisierung ist vorübergehend nicht möglich. Der zuletzt bestätigte Stand bleibt sichtbar; die Abfrage wird automatisch wiederholt.":
    "Status updates are temporarily unavailable. The last confirmed state remains visible; the request will be retried automatically.",
  "Letzte erfolgreiche Statusprüfung": "Last successful status check",
  "Anzeige aktualisieren": "Refresh display",
  "Rückbau läuft": "Retirement in progress",

  "Der Widerruf ist noch nicht bestätigt. Entferne den angezeigten alten Schlüssel zuerst bei STACKIT und prüfe danach erneut. Dieser Button löscht keinen Schlüssel. Dein Profil bleibt erhalten.":
    "Revocation is not confirmed yet. First remove the displayed old key in STACKIT, then check again. This button does not delete a key. Your profile is preserved.",
  "STACKIT erlaubt diesem Zugang nicht, die Schlüsselliste zu lesen. Prüfe im Erstellungsprojekt des Service Accounts die Berechtigung zum Auflisten seiner Schlüssel. Der Widerruf bleibt ungeprüft; dein Profil bleibt erhalten.":
    "STACKIT does not allow this identity to read the key inventory. Check permission to list this service account’s keys in its creation project. Revocation remains unverified; your profile is preserved.",
  "Der Service Account wurde im angegebenen Projekt nicht gefunden. Verwende die Projekt-ID, in der dieser Service Account angelegt wurde. Dein Profil bleibt erhalten.":
    "The service account was not found in the specified project. Use the ID of the project where this service account was created. Your profile is preserved.",
  "Die STACKIT-Schlüsselliste ist derzeit nicht erreichbar. Versuche die Prüfung später erneut. Dein Profil bleibt erhalten.":
    "The STACKIT key inventory is currently unavailable. Try checking again later. Your profile is preserved.",
  "STACKIT hat keine vollständig prüfbare Schlüsselliste geliefert. Der Widerruf bleibt ungeprüft. Versuche es später erneut; dein Profil bleibt erhalten.":
    "STACKIT did not return a fully verifiable key inventory. Revocation remains unverified. Try again later; your profile is preserved.",
  "Die Aktion konnte nicht bestätigt werden. Versuche es erneut oder lade die Liste neu. Dein Profil bleibt erhalten.":
    "The action could not be confirmed. Try again or refresh the list. Your profile is preserved.",
  "Die Föderation ist aktiv. Schließe unten die Prüfung des alten Schlüssels ab. Die Firewall-Einrichtung ist davon getrennt.":
    "Federation is active. Complete the old key check below. Firewall setup is separate.",
  "Optional: Zugang für eine neue Firewall vorbereiten":
    "Optional: prepare access for a new firewall",
  "Nur für eine neue Firewall: Hier wird ein Passwort im Kunden-Secrets-Manager erzeugt. Das Passwort einer bestehenden Firewall wird dadurch nicht geändert. Für die Schlüsselprüfung brauchst du diese Felder nicht.":
    "For a new firewall only: this generates a password in the customer Secrets Manager. It does not change an existing firewall’s password. You do not need these fields to check key revocation.",
  "Für den vorhandenen Firewall-Zugang: Wähle die Secrets-Manager-Instanz im Management-Projekt deiner Landing Zone. Verwende einen Benutzer dieser Instanz mit Lese- und Schreibzugriff.":
    "For existing firewall credentials: choose the Secrets Manager instance in your landing zone’s management project. Use a user of this instance with read and write access.",
  "Die Auftrags-ID des erfolgreich abgeschlossenen Plattform-Apply, der das Management-Projekt angelegt hat. Keine Plan-ID oder Projekt-ID.":
    "The job ID of the successful platform Apply that created the management project. This is not a Plan ID or project ID.",
  "Die UUID der Secrets-Manager-Instanz im Management-Projekt deiner Landing Zone in EU01. Nicht die Projekt-ID oder die Instanz des Configurator-Betreibers.":
    "The UUID of the Secrets Manager instance in your landing zone’s management project in EU01. Not the project ID or the Configurator operator’s instance.",
  "Das Projekt, in dem der oben angezeigte Service Account angelegt wurde (oft das Bootstrap-Projekt). Die UUID findest du im STACKIT Portal oder als projectId in deiner ursprünglichen Schlüsseldatei. Lade die Datei dafür nicht erneut hoch.":
    "The project where the service account shown above was created (often the bootstrap project). Find its UUID in the STACKIT Portal or as projectId in your original key file. Do not upload the file again for this check.",
  "Diese Prüfung liest die Schlüsselliste bei STACKIT. Sie widerruft keinen Schlüssel und verändert keine Cloud-Ressourcen.":
    "This check reads the STACKIT key inventory. It does not revoke a key or change cloud resources.",
  "Der vorhandene Firewall-Zugang wurde in den Kunden-Secrets-Manager übertragen und geprüft.":
    "Existing firewall credentials were transferred to the customer Secrets Manager and verified.",
  "Das Passwort für eine neue Firewall wurde im Kunden-Secrets-Manager erzeugt.":
    "The password for a new firewall was generated in the customer Secrets Manager.",
  "Föderation und Schlüsselmigration": "Federation and key migration",

  "Technische Details": "Technical details",
  "Der OpenTofu-Lauf ist erfolgreich beendet. Ausstehend ist die Abschlussprüfung; ein weiterer Löschlauf ist dafür nicht erforderlich.":
    "The OpenTofu run finished successfully. Completion verification is still pending; it does not require another destroy.",
  "Die Abschlussprüfung wurde angehalten. Prüfe die Ausführungsnachweise und den gebundenen Zugang.":
    "Completion verification stopped. Check the execution evidence and bound credentials.",
  "STACKIT hat die endgültige Projektlöschung noch nicht bestätigt.":
    "STACKIT has not yet confirmed final project deletion.",
  "Der gebundene Rückbauzugang konnte nicht bestätigt werden. Prüfe seine Föderation und Berechtigungen.":
    "The bound retirement identity could not be verified. Check its federation and permissions.",
  "Die Abschlussprüfung konnte nicht auf die zugehörige Ablage zugreifen. Prüfe den gebundenen Zugang.":
    "Completion verification could not access the associated storage. Check the bound credentials.",
  "Ein technischer Löschvermerk ohne Konfigurationsinhalte bleibt erhalten.":
    "A technical deletion receipt without configuration contents is retained.",
  "Konfiguration endgültig vergessen": "Permanently forget configuration",
  "Beim Löschen ist ein interner Fehler aufgetreten. Gib die Diagnose-ID an den Betreiber weiter.":
    "An internal error occurred while deleting. Share the diagnostic ID with the operator.",
  "Der Vorgang hat das Zeitlimit erreicht. Aktualisiere die Konfigurationsliste und prüfe das Ergebnis vor einem neuen Versuch.":
    "The operation timed out. Refresh the configuration list and check the outcome before trying again.",
  "Der Konfigurationsdienst ist vorübergehend nicht erreichbar. Versuche es später erneut.":
    "The configuration service is temporarily unavailable. Try again later.",
  "Deine Sitzung ist abgelaufen. Melde dich erneut an und lade die Löschvorschau neu.":
    "Your session has expired. Sign in again and reload the deletion preview.",
  "Deine Anmeldung konnte für diesen Vorgang nicht bestätigt werden. Lade die Seite neu und versuche es erneut.":
    "Your sign-in could not be verified for this operation. Reload the page and try again.",
  "Die Bestätigung ist unvollständig oder ungültig. Lade die Löschvorschau erneut.":
    "The confirmation is incomplete or invalid. Reload the deletion preview.",
  "HTTP-Status": "HTTP status",
  "Diagnose-ID": "Diagnostic ID",
  Fehlercode: "Error code",
  "Offene Ausführungsfreigaben und automatische Aufträge werden entfernt. Eigene Runner werden im Hintergrund beendet. Bereits erfolgte Cloud-Änderungen werden nicht rückgängig gemacht.":
    "Outstanding execution permissions and scheduled jobs are removed. Configurator runners are terminated in the background. Cloud changes already made are not undone.",
  "Chat-Daten": "Chat data",
  "Rückbau-Daten": "Retirement data",
  "Application-Landing-Zone-Daten": "Application landing zone data",
  "States und Zuordnungen": "States and mappings",
  "Plan-, Apply- und Ausführungsdaten": "Plan, Apply and execution data",
  "Diese Konfiguration teilt Daten mit einer anderen Konfiguration. Gemeinsam genutzte Daten können hier nicht gelöscht werden.":
    "This configuration shares data with another configuration. Shared data cannot be deleted here.",
  "Die zugehörigen Daten können nicht vollständig und sicher zugeordnet werden. Es wurde nichts gelöscht.":
    "The associated data could not be fully and safely identified. Nothing was deleted.",
  "Der Datenbestand hat sich geändert. Lade die Löschvorschau erneut und prüfe sie.":
    "The data has changed. Reload and review the deletion preview.",
  "Nur Workspace-Verantwortliche mit Plattformberechtigung dürfen eine Konfiguration endgültig vergessen.":
    "Only workspace managers with the Platform Engineer role can permanently forget a configuration.",
  "Das Ergebnis konnte nicht bestätigt werden. Aktualisiere die Konfigurationsliste, bevor du es erneut versuchst.":
    "The deletion outcome could not be confirmed. Refresh the configuration list and check your workspace access before retrying.",
  "Dies entfernt die Konfiguration und alle eindeutig zugehörigen lokalen Daten einschließlich Chat, States, Plänen, Applies, Application-Bestellungen und Rückbauversuchen. Der Vorgang kann nicht rückgängig gemacht werden.":
    "This removes the configuration and all data uniquely associated with it, including chat, states, plans, applies, application orders and retirement attempts. This cannot be undone.",
  "Es werden keine Cloud-Ressourcen oder externen State-Objekte gelöscht. Workspace, Benutzer und gemeinsam genutzte Zugangsprofile bleiben erhalten.":
    "Cloud resources and external state objects are not deleted. The workspace, users and shared credential profiles are retained.",
  "Datenbestand wird geprüft …": "Checking associated data…",
  "Zu löschende lokale Datensätze": "Local records to delete",
  "Konfigurationsnamen zur Bestätigung eingeben":
    "Enter the configuration name to confirm",
  "Alle angezeigten lokalen Daten unwiederbringlich löschen.":
    "Permanently delete all displayed local data.",
  "Ich habe die Cloud-Umgebung separat bereinigt oder übernehme ihre weitere Bereinigung unabhängig vom Configurator.":
    "I have cleaned up the cloud environment separately or take responsibility for its cleanup independently of the Configurator.",
  "Lokale Daten endgültig löschen": "Permanently delete local data",
  "Löschvorschau erneut laden": "Reload deletion preview",
  "Konfiguration und zugehörige lokale Daten endgültig gelöscht.":
    "Configuration and associated local data permanently deleted.",
  "Die Abschlussprüfung ist mit diesem Konto nicht freigegeben. Prüfe Workspace-Rolle und aktuellen STACKIT-Organisationsnachweis.":
    "This account is not authorized to verify completion. Check your workspace role and current STACKIT organization proof.",
  "STACKIT hat die Projektlöschung noch nicht endgültig bestätigt. Der erfolgreiche OpenTofu-Lauf wird nicht wiederholt.":
    "STACKIT has not yet confirmed final project deletion. The successful OpenTofu run will not be repeated.",
  "Die Abschlussprüfung kann in diesem Stand nicht erneut angestoßen werden. Prüfe Zugang, Freigabe und den letzten Ausführungsnachweis.":
    "Completion verification cannot be restarted in this state. Check credentials, approval and the latest execution evidence.",
  "Die Abschlussprüfung konnte nicht abgeschlossen werden. Prüfe Zugang und Ausführungsnachweise.":
    "Completion verification could not finish. Check credentials and execution evidence.",
  "Ergebnis der Abschlussprüfung": "Completion verification result",
  "Grund der angehaltenen Prüfung": "Reason verification stopped",
  "OpenTofu hat die Löschung erfolgreich beendet. Nur die Bestätigung der Projektlöschung wird erneut geprüft; es startet kein weiterer Löschlauf.":
    "OpenTofu completed the deletion successfully. Only project deletion confirmation is checked again; no further destroy is started.",
  "Abschlussprüfung erneut anstoßen": "Restart completion verification",

  "Das Zertifikat konnte nicht freigegeben werden. Prüfe den Laufstatus.":
    "The certificate could not be approved. Check the run status.",
  "Zertifikatsanfragen konnten nicht geladen werden. Prüfe den Laufstatus.":
    "Certificate requests could not be loaded. Check the run status.",
  "Zertifikat für diesen Lauf bestätigen": "Confirm certificate for this run",
  "Der Fingerabdruck stimmt mit der STACKIT-Serverkonsole überein.":
    "The fingerprint matches the STACKIT server console.",
  "Fingerabdruck in der Serverkonsole anzeigen":
    "Display the fingerprint in the server console",
  "Vergleiche den SHA-256-Fingerabdruck mit dem Zertifikat in der STACKIT-Serverkonsole. Der Lauf wartet auf deine Bestätigung und sendet vorher kein Firewall-Passwort an diesen Knoten.":
    "Compare the SHA-256 fingerprint with the certificate in the STACKIT server console. The run waits for your confirmation and does not send a firewall password to this node before that.",
  "Firewall-Zertifikate prüfen": "Verify firewall certificates",
  "Abbruch wird abgeschlossen. Danach kannst du einen neuen Plan starten.":
    "Cancellation is being completed. You can start a new plan afterwards.",
  "Firewall-Passwort": "Firewall password",
  "Der Lauf wurde abgebrochen.": "The run was cancelled.",
  "Lauf abbrechen": "Cancel run",
  "Zugang für diesen Lauf freigeben": "Authorize credentials for this run",
  "Geprüftes Zertifikat für {{endpoint}}":
    "Verified certificate for {{endpoint}}",
  "Verwende die über einen vertrauenswürdigen Weg geprüften Zertifikate der Firewall-Knoten.":
    "Use the firewall nodes’ certificates verified through a trusted channel.",
  "Appliance-Zertifikate": "Appliance certificates",
  "Firewall-Benutzername": "Firewall username",
  "Die Eingabe ist abgelaufen. Starte den Lauf erneut.":
    "This input has expired. Start the run again.",
  "Zugang übergeben. Der Lauf wird fortgesetzt.":
    "Credentials delivered. The run is continuing.",
  "Der Zugang konnte nicht übergeben werden. Prüfe den Laufstatus und versuche es erneut.":
    "The credentials could not be handed over. Check the run status and try again.",
  "Der Zugang wird nur für diesen Lauf verwendet. Nach Abbruch oder Ablauf gibst du ihn erneut ein.":
    "These credentials are used for this run only. Enter them again after cancellation or expiry.",
  "Firewall-Zugang für diesen Lauf": "Firewall access for this run",
  "Ein laufender Auftrag oder eine State-Sperre verhindert die Übernahme.":
    "An active job or a state lock prevents state handover.",
  "Der aktuelle State oder sein Speicherort weicht vom freigegebenen Rückbau ab.":
    "The current state or its location differs from the approved retirement.",
  "Prüfe die Berechtigungen für das Projekt und den State-Speicher.":
    "Check access to the project and its state backend.",
  "Die ursprüngliche Ausführungsfreigabe gilt für diese Bestellung nicht mehr.":
    "The original execution authorization is no longer valid for this order.",
  "Die Vorbereitung hat ihr Zeit- oder Versuchslimit erreicht.":
    "Preparation reached its time or retry limit.",

  "Der automatische Projektrückbau ist auf dieser Instanz derzeit nicht verfügbar.":
    "Automatic project retirement is currently unavailable on this instance.",
  "Rückbau erneut planen": "Plan retirement again",
  "STACKIT konnte die Föderation für dieses Profil nicht bestätigen.":
    "STACKIT could not verify federation for this profile.",
  "Prüfe, welche anderen Anwendungen diesen Schlüssel verwenden. Sobald sie umgestellt sind, widerrufe ihn bei STACKIT.":
    "Check which other applications use this key. Once they have switched, revoke it in STACKIT.",
  "Die Umstellung löscht alle Versionen der Schlüsselkopie dieses Profils. Der Schlüssel bleibt bei STACKIT gültig.":
    "Switching deletes every version of this profile’s stored key. The key remains valid in STACKIT.",
  "Widerruf bei STACKIT bestätigt.": "Revocation confirmed by STACKIT.",
  "Föderation aktiv · Widerruf bei STACKIT bestätigt":
    "Federation active · Key revocation confirmed by STACKIT",
  "Widerruf bei STACKIT prüfen": "Verify revocation in STACKIT",
  "Dieses Profil auf Föderation umstellen": "Switch this profile to federation",
  "Föderation aktiv · Widerruf des alten Schlüssels ausstehend":
    "Federation active · Old key revocation pending",
  "Plattform-Apply des Management-Projekts":
    "Platform apply for the management project",
  "Firewall-Passwort im Kundenprojekt erzeugen":
    "Generate firewall password in customer project",
  "Der Widerruf ist noch nicht bestätigt. Prüfe Bootstrap-Projekt, Föderation und Schlüssel-ID bei STACKIT.":
    "Revocation could not be verified. Check the bootstrap project, federation and key ID in STACKIT.",
  "Schließe die Migration dieses Profils ab. Übertrage einen vorhandenen Firewall-Zugang zuerst in den Secrets Manager deines Management-Projekts.":
    "Complete migration of this profile. Transfer any existing firewall credentials to the Secrets Manager in your management project first.",
  "Migration erforderlich. Dieses Schlüsselprofil ist für neue Läufe gesperrt.":
    "Migration required. New runs cannot use this key-based profile.",
  "Stelle zuerst alle Nutzer dieses Schlüssels um. Widerrufe anschließend diesen Schlüssel im STACKIT Portal.":
    "Migrate all users of this key first, then revoke this key in the STACKIT Portal.",
  "Projekt-ID des Service Accounts": "Service account project ID",
  "Widerruf prüfen und gespeicherte Schlüsselkopien löschen":
    "Verify revocation and purge stored key copies",
  "Schlüsselkopien des Profils gelöscht. Das Profil verwendet jetzt Föderation.":
    "Stored profile key copies purged. The profile now uses federation.",
  "Aussteller (iss)": "Issuer (iss)",
  "Empfänger (aud)": "Audience (aud)",
  "Identität (sub)": "Subject (sub)",
  "Föderation einrichten": "Set up federation",
  "Service-Account-E-Mail": "Service account email",
  "Richte die Föderation mit den angezeigten Werten im Kundenprojekt ein.":
    "Set up federation in your STACKIT project using the values shown below.",
  "STACKIT hat die Föderation für dieses Profil bestätigt.":
    "STACKIT verified federation for this profile.",
  "Für neue Plattform-Deployments verfügbar, sobald STACKIT die Föderation bestätigt.":
    "Available for new platform deployments once STACKIT verifies federation.",
  "Föderation für dieses Profil einrichten":
    "Set up federation for this profile",
  "Trage diese Werte beim angezeigten Service Account unter Federated identity providers ein. Für aud und sub muss der Wert genau übereinstimmen.":
    "Under Federated identity providers for this service account, enter these values. Configure exact matches for aud and sub.",
  "Föderation wird geprüft …": "Verifying federation …",
  "Die Föderationsprüfung konnte nicht bestätigt werden. Bitte erneut versuchen.":
    "Federation verification could not be confirmed. Please try again.",
  "Firewall-Zugang im Kunden-Secrets-Manager":
    "Firewall credentials in the customer Secrets Manager",
  "Der Secrets Manager konnte keinem ausgerollten Management-Projekt dieses Profils zugeordnet werden. Prüfe die Instanz-ID und die Leserechte für Object Storage und Secrets Manager.":
    "The Secrets Manager could not be matched to a deployed management project for this profile. Check the instance ID and read access to Object Storage and Secrets Manager.",
  "Secrets-Manager-Instanz im Management-Projekt (EU01)":
    "Secrets Manager instance in the management project (EU01)",
  "Anmeldung am Secrets Manager": "Secrets Manager sign-in",
  "Benutzername und Passwort": "Username and password",
  "Vorhandenes Vault-Token": "Existing Vault token",
  "Secrets-Manager-Benutzername": "Secrets Manager username",
  "Secrets-Manager-Passwort": "Secrets Manager password",
  "Verwende einen Benutzer dieser Instanz mit Lese- und Schreibzugriff. Der Configurator verwendet das Passwort nur für diese Anmeldung.":
    "Use a user with read and write access to this instance. The Configurator uses the password only for this sign-in.",
  "Temporäres Vault-Token mit Lese- und Schreibzugriff":
    "Temporary Vault token with read and write access",
  "Firewall-Zugang übertragen und prüfen":
    "Transfer and verify firewall credentials",
  "Föderation prüfen": "Verify federation",
  "STACKIT hat die Föderation abgelehnt. Prüfe Aussteller, Audience und Subject beim Service Account.":
    "STACKIT rejected the federation. Check the issuer, audience and subject on the service account.",
  "STACKIT hat die Föderation bestätigt. Prüfe vor dem Widerruf, wo der bisherige Schlüssel noch verwendet wird.":
    "STACKIT verified federation. Check where the previous key is still in use before revoking it.",
  "Application Landing Zone": "Application Landing Zone",
  "Meine Landing Zones": "My Landing Zones",
  "Zurück zu meinen Landing Zones": "Back to My Landing Zones",
  "Noch keine aktiven Landing Zones.": "No active landing zones yet.",
  "Übersicht öffnen": "Open overview",
  Bereitgestellt: "Deployed",
  "Projekt im STACKIT Portal öffnen": "Open project in the STACKIT Portal",
  "Fehler prüfen": "Review error",
  "Hilfe zur Bestellung": "Ordering help",
  "Freigabe ansehen": "View approval",
  "Diese Bestellung ist in diesem Arbeitsbereich nicht verfügbar.":
    "This order is unavailable in this workspace.",
  "Keine passenden Bestellungen.": "No matching orders.",
  "Zurück zu Bestellungen": "Back to orders",
  Handlungsbedarf: "Needs attention",
  "Alle Bestellungen": "All orders",
  "Meine Bestellungen": "My orders",
  "Neue Bestellung": "New order",
  "Bestellungen filtern": "Filter orders",
  "Bestellungen durchsuchen": "Search orders",
  Vorlageneinstellungen: "Template settings",
  "Dienste und Bestellparameter": "Services and order parameters",
  "Erweiterte Einstellungen": "Advanced settings",
  "Antrag zurückziehen": "Withdraw request",
  "Budgetgrenzen und Erhöhungsanträge": "Budget limits and increase requests",
  "Projektlaufzeit und Verlängerungen": "Project lifetime and extensions",
  "Laufzeitüberwachung aktiv": "Lifetime monitoring active",
  "Rückbau wird vorbereitet": "Preparing retirement",
  "Rückbau benötigt deine Prüfung": "Retirement needs your review",
  "Projektrückbau abgeschlossen": "Project retirement completed",
  "Rückbaudetails öffnen": "Open retirement details",
  "über der Grenze": "over the limit",
  "Zeitraum ab:": "Period starts:",
  "Die Budget- oder Laufzeitgrenze erlaubt derzeit keine Erweiterung. Prüfe Budget und Laufzeit oder beantrage eine Erhöhung. Löschungen bleiben möglich.":
    "The budget or lifetime limit currently prevents expansion. Review budget and lifetime or request an increase. Deletion remains available.",
  "Der Projektrückbau wurde bereits vorbereitet. Weitere Änderungen sind gesperrt.":
    "Project retirement has already been prepared. Further changes are blocked.",
  "Budget oder Laufzeit wurden inzwischen geändert. Lade den aktuellen Stand erneut.":
    "Budget or lifetime changed in the meantime. Refresh the current status.",
  "Budget und Laufzeit": "Budget and lifetime",
  Monatsbudget: "Monthly budget",
  Jahresbudget: "Annual budget",
  Gesamtbudget: "Total budget",
  "Kostendaten noch nicht verfügbar": "Cost data is not available yet",
  verbleibend: "remaining",
  "Bei Erreichen: Benachrichtigung": "When reached: notification",
  "Bei Erreichen: keine Erweiterungen": "When reached: no expansion",
  "Budgetgrenze erreicht": "Budget limit reached",
  "Kosten berücksichtigt bis:": "Costs covered through:",
  Laufzeit: "Lifetime",
  "Gültig bis:": "Valid until:",
  "Verstrichene Laufzeit": "Elapsed lifetime",
  "Laufzeit abgelaufen": "Lifetime expired",
  "Verbleibende Stunden:": "Hours remaining:",
  "Die Laufzeit beginnt mit der ersten Projektanlage.":
    "The lifetime starts when the project is first created.",
  "Nach Ablauf: Benachrichtigung": "After expiry: notification",
  "Nach Ablauf: Projekt vollständig löschen":
    "After expiry: delete the entire project",
  "Kostendaten sind zeitverzögert. Die Budgetgrenze ist kein harter Kostenstopp; vorhandene Ressourcen können weitere Kosten verursachen.":
    "Cost data is delayed. The budget limit is not a hard spending cap; existing resources can continue to incur costs.",
  "Grenzen erhöhen": "Increase limits",
  "Erhöhung oder Verlängerung beantragen": "Request an increase or extension",
  "Ein offener Antrag verändert weder die Grenze noch das Ablaufdatum.":
    "A pending request does not change the limit or expiry date.",
  Anträge: "Requests",
  Genehmigt: "Approved",
  Abgelehnt: "Rejected",
  "Durch neue Grenzen ersetzt": "Superseded by new limits",
  "Neues Ablaufdatum:": "New expiry date:",
  "Begründung der Entscheidung": "Decision reason",
  Entscheidung: "Decision",
  "Entscheidung bestätigen": "Confirm decision",
  "Bitte eine höhere Grenze oder ein späteres Ablaufdatum eingeben.":
    "Enter a higher limit or a later expiry date.",
  "Bitte gültige Euro-Beträge mit höchstens zwei Nachkommastellen eingeben.":
    "Enter valid euro amounts with up to two decimal places.",
  "Neues Ablaufdatum": "New expiry date",
  "Erhöhung bestätigen": "Confirm increase",
  "Antrag senden": "Submit request",
  "Budget und Laufzeit konnten nicht aktualisiert werden. Lade den aktuellen Stand und prüfe deine Berechtigung.":
    "Budget and lifetime could not be updated. Refresh the current status and check your permissions.",
  "Budgetdaten sind derzeit nicht verfügbar.":
    "Budget data is currently unavailable.",
  "Lege Grenzen für jedes neue Anwendungsprojekt fest. Leere Felder bedeuten keine Begrenzung. Bereits bestellte Projekte behalten ihre bisherigen Grenzen.":
    "Set limits for each new application project. Leave a field empty for no limit. Existing orders retain their current limits.",
  "Bitte gültige Budgets und eine Laufzeit in ganzen Stunden oder Tagen eingeben.":
    "Enter valid budgets and a lifetime in whole hours or days.",
  "Grenze in Euro": "Limit in euros",
  "Aktion bei Erreichen": "Action when reached",
  "Nur benachrichtigen": "Notify only",
  "Erweiterungen sperren": "Block expansion",
  "Maximale Laufzeit": "Maximum lifetime",
  Dauer: "Duration",
  Einheit: "Unit",
  Stunden: "Hours",
  Tage: "Days",
  "Aktion nach Ablauf": "Action after expiry",
  "Projekt vollständig löschen": "Delete the entire project",
  "Die Laufzeit beginnt mit der ersten Projektanlage. Automatische Löschung umfasst auch nachträglich im Projekt angelegte Ressourcen und Daten.":
    "The lifetime starts when the project is first created. Automatic deletion also includes resources and data added to the project later.",
  "Grenzen im Entwurf übernehmen": "Apply limits to draft",
  "Bitte die vollständige Projektlöschung nach Ablauf der Laufzeit bestätigen.":
    "Confirm deletion of the entire project after the lifetime expires.",
  "Ich bestätige die vollständige Löschung dieses Projekts nach Ablauf der Laufzeit, einschließlich aller später hinzugefügten Ressourcen und Daten.":
    "I confirm deletion of this entire project after its lifetime expires, including all resources and data added later.",
  Rückbauverfahren: "Retirement method",
  "Automatischer Rückbau läuft": "Automatic retirement in progress",
  "Rückbauplan wird erstellt": "Preparing retirement plan",
  "Rückbau wird ausgeführt": "Executing retirement",
  "Warten auf endgültige Projektlöschung":
    "Waiting for permanent project deletion",
  "Automatischer Rückbau abgeschlossen": "Automatic retirement completed",
  "Automatischer Rückbau benötigt deine Prüfung":
    "Automatic retirement needs your review",
  "Automatik beendet – manuell fortsetzen":
    "Automation stopped – continue manually",
  "Die Automatik konnte nicht geladen oder geändert werden. Aktualisiere den Status und prüfe die Freigabe erneut.":
    "Automation could not be loaded or changed. Refresh the status and review the approval again.",
  "Nächste Prüfung": "Next check",
  "Die App erstellt vor jeder Löschphase einen neuen Plan. Ordner werden erst nach der technischen Wartezeit erneut geprüft. Bei ungeklärten Fehlern hält die Automatik an und benachrichtigt dich.":
    "The app creates a fresh plan before each deletion phase. Folders are checked after the technical waiting period. Automation stops and notifies you if an error needs review.",
  "Automatik beenden und manuell fortsetzen":
    "Stop automation and continue manually",
  "Bereits gestartete Löschungen können noch abgeschlossen werden. Ausgeführte Löschungen werden nicht rückgängig gemacht.":
    "Deletions already started may still complete. Completed deletions are not undone.",
  "Prüfe die aktuelle Phase und OpenTofu-Ausgabe. Ein ungeklärter State benötigt eine manuelle Wiederherstellungsprüfung.":
    "Review the current phase and OpenTofu output. An unresolved state requires a manual recovery review.",
  "Wie möchtest du den Rückbau fortsetzen?":
    "How would you like to continue retirement?",
  "Manuell – jede Phase einzeln prüfen und freigeben":
    "Manually – review and approve each phase",
  "Automatisch – alle verbleibenden Phasen einmalig freigeben":
    "Automatically – approve all remaining phases once",
  "Die Gesamtfreigabe umfasst nur den jetzt geprüften Bestand einschließlich abhängiger Application Landing Zones. Bei Änderungen am Umfang, Zugang oder an der Quellversion hält die App an. Die Freigabe gilt 30 Tage und kann widerrufen werden.":
    "Overall approval covers only the inventory reviewed now, including dependent Application Landing Zones. The app stops if the scope, credentials or source version changes. Approval lasts 30 days and can be revoked.",
  "verbleibende Ressourcen": "remaining resources",
  "Genehmigten Löschumfang anzeigen": "Show approved deletion scope",
  "Ich genehmige den automatischen Rückbau aller aufgeführten Ressourcen und Projekte einschließlich der abschließenden Ordnerlöschung.":
    "I approve automatic retirement of all listed resources and projects, including final folder deletion.",
  "Erforderliche Daten wurden gesichert und Aufbewahrungsanforderungen geprüft.":
    "Required data has been backed up and retention requirements reviewed.",
  "Ich genehmige die dauerhafte Löschung sämtlicher Inhalte und Versionen der aufgeführten Buckets. Geschützte Inhalte werden nicht entsperrt.":
    "I approve permanent deletion of all contents and versions in the listed buckets. Protected contents will not be unlocked.",
  "Gesamten Rückbau automatisch starten":
    "Start automatic retirement of all remaining resources",

  "Ein früherer Lauf ist noch ungeklärt. Prüfe seinen Abschluss, um den Rückbau fortzusetzen.":
    "A previous run is unresolved. Check its completion to continue retirement.",
  "Schritt abgeschlossen": "Completed",
  "Die Abschlussprüfung muss vom Benutzer durchgeführt werden, der den Lauf gestartet hat.":
    "The user who started this run must complete its final review.",
  "Voraussetzungen erneut prüfen": "Recheck prerequisites",
  "In diesem Versuch wurden keine Rückbauschritte ausgeführt.":
    "No retirement steps were executed in this attempt.",
  "Das Vorbereitungsfenster läuft. Der nächste Schritt wird ab dem angekündigten Termin verfügbar.":
    "The preparation window is open. The next step becomes available from the announced date.",
  "Rückbaustand wird geladen …": "Loading retirement status …",
  "Bereinige zuerst die Application Landing Zones. Danach kann der Plattform-Rückbau fortgesetzt werden.":
    "Clean up the Application Landing Zones first. Platform retirement can then continue.",
  "Erstelle den Plan für diesen Schritt. Prüfe danach den Löschumfang und gib die Ausführung frei.":
    "Create the plan for this step, then review the deletion scope and approve execution.",
  "STACKIT muss die Projekte endgültig gelöscht haben, bevor die Ordner entfernt werden können. Ein neuer Plan prüft den aktuellen Löschumfang.":
    "STACKIT must permanently delete the projects before their folders can be removed. A new plan checks the current deletion scope.",
  "Nächster Schritt": "Next step",
  "Abgeschlossene Schritte und frühere Läufe":
    "Completed steps and previous runs",
  "Rückbautermin ändern": "Change retirement date",
  "Weitere Prüfungen": "Additional checks",
  "Neuen Rückbau ankündigen": "Announce a new retirement",
  "Rückbau verwalten": "Manage retirement",
  "Ankündigung und betroffene Landing Zones":
    "Announcement and affected landing zones",
  "Abgebrochene und abgeschlossene Rückbauten. Diese Einträge sind nur zur Einsicht und erfordern keine Aktion.":
    "Cancelled and completed retirements. These records are read-only and require no action.",
  Rückbauverlauf: "Retirement history",
  "Kein laufender Rückbau. Frühere Versuche findest du im Verlauf.":
    "No retirement is in progress. Previous attempts are available in the history.",
  "Aktueller Rückbau": "Current retirement",
  "Ausgabe erneut laden": "Reload output",
  "Für diesen abgeschlossenen Lauf wurde keine OpenTofu-Ausgabe gespeichert.":
    "No OpenTofu output was saved for this completed execution.",
  "OpenTofu konnte das Rückbau-Backend oder die Provider nicht initialisieren. Prüfe die OpenTofu-Ausgabe.":
    "OpenTofu could not initialize the retirement backend or providers. Check the OpenTofu output.",
  "OpenTofu konnte die Rückbaukonfiguration nicht validieren. Prüfe die OpenTofu-Ausgabe.":
    "OpenTofu could not validate the retirement configuration. Check the OpenTofu output.",
  "OpenTofu konnte den Rückbauplan nicht erstellen. Prüfe die OpenTofu-Ausgabe.":
    "OpenTofu could not create the retirement Plan. Check the OpenTofu output.",
  "Der aktuelle State konnte nicht gelesen werden. Prüfe die OpenTofu-Ausgabe.":
    "The current State could not be read. Check the OpenTofu output.",
  "Der Rückbauplan ist fehlgeschlagen. Prüfe die OpenTofu-Ausgabe und die Abschlussprüfung.":
    "The retirement Plan failed. Check the OpenTofu output and completion verification.",
  "Der Rückbau konnte nicht abgeschlossen werden. Prüfe die OpenTofu-Ausgabe und die Abschlussprüfung.":
    "Retirement could not be completed. Check the OpenTofu output and completion verification.",
  "Der Status konnte gerade nicht aktualisiert werden. Die Anzeige wird automatisch erneut geprüft.":
    "Status could not be refreshed. The app will check again automatically.",
  Rückbauschritte: "Retirement steps",
  "Aktueller Schritt": "Current step",
  "Zuerst werden Dienste bereinigt, danach Projekte entfernt. Ordner folgen erst, wenn STACKIT die Projekte endgültig gelöscht hat.":
    "Services are cleaned up first, then projects are removed. Folders follow once STACKIT has permanently deleted the projects.",
  "Noch keine OpenTofu-Ausgabe vorhanden. Status und Ausgabe werden automatisch aktualisiert.":
    "No OpenTofu output yet. Status and output refresh automatically.",
  "Die Ausgabe wurde wegen ihrer Größe gekürzt.":
    "The output was truncated because of its size.",
  "Die OpenTofu-Ausgabe konnte gerade nicht geladen werden. Versuche es erneut.":
    "The OpenTofu output could not be loaded. Try again.",
  "Provider-Prüfsumme": "Provider checksum",
  Quellversion: "Source revision",
  "Auftrags-ID": "Job ID",
  Gestartet: "Started",
  "Technische Nachweise": "Technical evidence",

  "Der Ausführungsstatus hat sich geändert. Bitte aktualisieren und erneut prüfen.":
    "Execution status changed. Refresh and check again.",
  "Die App konnte den fehlgeschlagenen Lauf noch nicht abschließend prüfen. Aktualisiere den Status und versuche es erneut.":
    "The app could not finish checking the failed execution yet. Refresh status and try again.",

  "Der erneute Versuch konnte noch nicht vorbereitet werden. Aktualisiere den Ausführungsstatus und versuche es erneut.":
    "Another attempt could not be prepared yet. Refresh execution status and try again.",

  "Ein vorheriger Apply ist fehlgeschlagen. Wähle in der Apply-Ansicht „Apply erneut versuchen“. Die App bereitet den neuen Plan vor.":
    "A previous Apply failed. Select Retry Apply in the Apply view. The app prepares the fresh Plan.",
  "Ein neuer Plan derselben Bestellung ist möglich. Prüfe den neuen Plan und gib Apply erneut frei.":
    "A fresh Plan for the same order is available. Review the fresh Plan and approve Apply again.",

  "Erweiterte Fehlerdiagnose": "Advanced failure diagnostics",
  "Die App bereitet einen neuen Plan mit dem vorhandenen State vor. Prüfe ihn anschließend und gib Apply erneut frei.":
    "The app prepares a fresh Plan using the existing state. Review it and approve Apply again afterwards.",
  "Erneuter Versuch wird vorbereitet …": "Preparing another attempt …",

  "Prüfen und neuen Plan starten": "Review and start a fresh Plan",
  "Ein neuer Plan derselben Bestellung wird mit dem vorhandenen State erstellt. Prüfe ihn und gib Apply danach erneut frei.":
    "A fresh Plan of the same order will use the existing state. Review it and approve Apply again afterwards.",
  "Neuen Plan für den erneuten Apply starten":
    "Start a fresh Plan for retrying Apply",
  "Dieser Apply kann noch nicht erneut versucht werden. Prüfe den Ausführungsstatus und den State-Abgleich.":
    "This Apply cannot be retried yet. Check its execution status and state reconciliation.",
  "Prüfe zuerst den Checkpoint des fehlgeschlagenen Apply. Erst danach kann ein neuer Plan gestartet werden.":
    "Review the failed Apply checkpoint first. A fresh Plan can then be started.",
  "Die State-Zuordnung hat sich geändert. Der erneute Versuch benötigt den ursprünglichen State; bitte den Platform Owner kontaktieren.":
    "The state association has changed. Retrying requires the original state; contact the Platform Owner.",

  "Zurück zu den Vorlagen": "Back to templates",
  "Zugang wählen": "Choose access profile",
  "Neuen Zugang anlegen": "Add access profile",
  Vorlagen: "Templates",
  "Vorlage bereitstellen": "Make template available",
  "Vorlagen bereitstellen": "Make templates available",
  "Bereitstellung abschließen": "Complete publication",
  Erweitert: "Advanced",
  "Zurück zum einfachen Ablauf": "Back to guided workflow",
  "Erweiterte Einstellungen öffnen": "Open advanced settings",
  "Wähle eine gespeicherte Vorlage und prüfe, wo und für wen sie bestellbar wird.":
    "Choose a saved template and review where and for whom it will be available to order.",
  "Speicher für den Ausführungsstatus": "Execution state storage",
  "Für diese Konfiguration ist noch keine bereitgestellte Plattform verfügbar. Wende zuerst die Plattformänderungen an oder prüfe die Zuordnung unter Erweitert.":
    "No deployed platform is available for this configuration yet. Apply the platform changes first or review the association under Advanced.",
  "Bestellungen ohne zusätzliche Freigabe zulassen":
    "Allow orders without an additional approval",
  "Bereitstellung prüfen": "Review publication",
  Zielbereich: "Target area",
  "Kein passendes Plattformziel für dieses Template. Wende die erforderlichen Plattformänderungen zuerst an.":
    "No matching platform target is available for this template. Apply the required platform changes first.",
  "Die Vorlage wird bestellbar. Bestehende Landing Zones bleiben auf ihrer bisherigen Version; neue Ressourcen entstehen erst nach Plan und Apply.":
    "The template will be available to order. Existing landing zones retain their current version; new resources are created only after Plan and Apply.",
  "Zielbereich, Zugriff und Ausführung für diese Vorlage freigeben":
    "Approve the target area, access and execution for this template",
  "Auswahl ändern": "Change selection",
  "Bereitstellung konnte nicht vorbereitet werden.":
    "Publication could not be prepared.",
  "Definiere die bestellbaren Landing Zones, speichere deine Konfiguration und stelle die Vorlagen für dein Team bereit.":
    "Define the landing zones that can be ordered, save your configuration and make the templates available to your team.",
  "Anfrage wird vorbereitet …": "Preparing your request …",
  "Aktuelle Service-Angebote werden abgerufen …":
    "Looking up current service offerings …",
  "Deine Anfrage wird bearbeitet …": "Working on your request …",
  "Antwort und Vorschlag werden fachlich geprüft …":
    "Checking the answer and proposal …",
  "Antwort wird bereitgestellt …": "Preparing the response …",
  "Die Zielorganisation stimmt nicht mit dem geprüften Plan überein. Prüfe die exakte Organisations-ID.":
    "The target organization does not match the reviewed Plan. Check the exact organization ID.",
  "Die Ausführung benötigt Wiederherstellung. Prüfe zuerst den Checkpoint. Bereits ausgeführte Änderungen werden bei einem neuen Plan berücksichtigt.":
    "This execution requires recovery. Check the checkpoint first. A new Plan will account for changes already applied.",
  "Der Arbeitsbereich wurde geändert. Lade die Seite neu.":
    "The workspace has changed. Reload the page.",
  "Der private Verlauf ist nicht mehr verfügbar. Bitte neu laden.":
    "The private history is no longer available. Please reload.",
  "Für diese Konfiguration gibt es bereits einen gemeinsamen Verlauf. Lade ihn, um daran weiterzuarbeiten.":
    "This configuration already has a shared conversation. Load it to continue working together.",
  "Der gemeinsame Chat wurde aktualisiert. Deine Nachricht bleibt erhalten.":
    "The shared chat was updated. Your message has been kept.",
  "Gemeinsames Gespräch und Vorschlag für diese Konfiguration endgültig löschen?":
    "Permanently delete the shared conversation and proposal for this configuration?",
  "Dein Verlauf ist jetzt für berechtigte Mitglieder dieses Arbeitsbereichs sichtbar.":
    "Your history is now visible to authorized members of this workspace.",
  "Berechtigte Teammitglieder können den Chat dieser Konfiguration lesen und fortsetzen.":
    "Authorized team members can read and continue this configuration's chat.",
  "Bisheriger privater Verlauf": "Previous private history",
  "Dieser ältere Verlauf ist nur für dich sichtbar. Du kannst ihn für diese Konfiguration teilen, solange noch kein gemeinsamer Verlauf besteht.":
    "This earlier history is visible only to you. You can share it for this configuration if no shared conversation exists yet.",
  "Privaten Verlauf für diese Konfiguration teilen":
    "Share private history for this configuration",
  Teammitglied: "Team member",

  "Vorgeschlagene Standardwerte": "Proposed defaults",
  "Prüfe diese Standardwerte, bevor du den Vorschlag übernimmst.":
    "Review these defaults before accepting the proposal.",
  "Alle IPv4-Adressen": "Any IPv4 address",
  "Alle IPv6-Adressen": "Any IPv6 address",
  "Erlaubte Quelle": "Allowed source",
  "Standard des Accelerators": "Accelerator default",
  "Passende Empfehlungen": "Matching recommendations",
  "Geplanter Bedarf": "Planned requirements",
  Tarifmerkmale: "Plan characteristics",
  Nutzer: "Users",
  "Bandbreite (Mbit/s)": "Bandwidth (Mbps)",
  "Über den Configurator koordiniert": "Coordinated by the Configurator",
  "Der Configurator koordiniert seine Ausführungen auf diesem State. Starte dafür keine parallelen CLI- oder Pipeline-Läufe.":
    "The Configurator coordinates its executions against this state. Do not run CLI or pipeline operations against it in parallel.",
  "Eigene verwaltete Git-Instanz im Application-Projekt. Bestehendes zentrales Git bleibt davon unabhängig.":
    "A dedicated managed Git instance in the application project. Existing central Git remains independent.",
  "Git10: bis zu 10 Nutzer. Git100: bis zu 100 Nutzer pro Instanz. Für mehr Nutzer eine Aufteilung oder andere Architektur planen.":
    "Git10: up to 10 users. Git100: up to 100 users per instance. For more users, plan separate instances or another architecture.",
  "Öffentliche Quellnetze der Git-Nutzer und Runner angeben. Eine SNA-Anbindung des Projekts macht diesen verwalteten Git-Service nicht privat erreichbar.":
    "Specify public source networks for Git users and runners. Connecting the project to SNA does not give this managed Git service private network access.",
  "Dieser S3-State-Pfad ist bereits einer anderen verwalteten Landing Zone zugeordnet. Wähle einen eigenen State-Pfad.":
    "This S3 state path already belongs to another managed landing zone. Choose a separate state path.",
  "Die State-Zuordnung ist ungültig. Prüfe das ausgewählte Backend.":
    "The state binding is invalid. Check the selected backend.",
  "Projekt-Git benötigt eine neue Template-Version mit der aktuellen Runner-Quelle.":
    "Project Git requires a new template version using the current Runner source.",
  "Projekt-Git": "Project Git",
  "Git-Zugriffsquellen": "Git source networks",
  "Git: Eine gültige Leistungsklasse ist erforderlich.":
    "Git: A valid plan is required.",
  "Git: Mindestens ein gültiges Quellnetz ist erforderlich.":
    "Git: At least one valid source network is required.",

  "Mbit/s": "Mbit/s",
  vCPU: "vCPU",
  "Der Projektkatalog ist derzeit nicht verfügbar. Dokumentierte Vorschläge sind keine Bestätigung der Bestellbarkeit.":
    "The project catalogue is currently unavailable. Documented suggestions do not confirm orderability.",
  "Alle Katalogoptionen anzeigen (sonst Vorauswahl aus dem Gespräch)":
    "Show all catalogue options (otherwise show options discussed in the conversation)",

  "Projektkatalog · Region {{region}}":
    "Project catalogue \u00b7 Region {{region}}",
  "Begrenzter Katalogausschnitt: {{shown}} von {{total}} Optionen. Eine fehlende Option ist kein Nachweis fehlender Verfügbarkeit.":
    "Limited catalogue: {{shown}} of {{total}} options. A missing option does not establish unavailability.",
  "Optionen eingrenzen": "Filter options",
  "Name, Flavor oder technisches Merkmal":
    "Name, flavor or technical characteristic",
  "Passende Katalogoption auswählen": "Choose a matching catalogue option",
  "Keine passende Option im angezeigten Katalogausschnitt.":
    "No matching option in the displayed catalogue.",
  "Keine zusätzliche Beschreibung im Katalog vorhanden.":
    "No additional description is available in the catalogue.",
  "Die Auswahl wird als Antwort gesendet. Sie ändert noch keine Konfiguration und bestätigt keine Bereitstellung.":
    "Your selection is sent as an answer. It does not yet change configuration or authorize provisioning.",

  "Die Änderung konnte nicht gespeichert werden. Bitte versuche es später erneut.":
    "The change could not be saved. Please try again later.",
  "Erstelle einen Arbeitsbereich oder öffne eine Einladung, um gemeinsam zu arbeiten.":
    "Create a workspace or open an invitation to start working together.",
  "Keine STACKIT Organisation zugeordnet": "No STACKIT organization assigned",
  "STACKIT Organisation zuordnen": "Assign STACKIT organization",

  "Meine Antwort: {{value0}}": "My answer: {{value0}}",
  "Service Accounts": "Service Accounts",
  DNS: "DNS",
  Logs: "Logs",
  Kafka: "Kafka",
  "MongoDB Flex": "MongoDB Flex",
  "PostgreSQL Flex": "PostgreSQL Flex",
  "SQL Server Flex": "SQL Server Flex",
  Redis: "Redis",
  "Application Load Balancer": "Application Load Balancer",
  OpenSearch: "OpenSearch",
  Airflow: "Airflow",
  Lesen: "Read",
  "Vorhandener Image-Administrator": "Existing image administrator",
  "Die Anmeldung ist abgelaufen. Bitte erneut mit STACKIT anmelden.":
    "Your session has expired. Sign in with STACKIT again.",
  " · wird beim ersten Speichern angelegt": " · created on first save",
  " · Mitglieder verwalten": " · Manage members",
  " · Standardregion": " · Default region",
  " · Aktiv": " · Active",
  " · Mitgliederverwaltung": " · Membership management",
  firma: "company",
  projekt: "project",
  "Upgrade-Hindernisse": "Upgrade blockers",
  "Ziel-Plattformvertrag": "Target platform contract",
  "Upgrade-Vergleich": "Upgrade comparison",
  "Checkpoint-SHA256": "Checkpoint SHA-256",
  Mitgliederverwaltung: "Membership management",
  "Einstellungen speichern": "Save settings",
  Neu: "New",
  Schließen: "Close",
  Mitglieder: "Members",
  Einladungen: "Invitations",
  Entfernen: "Remove",
  "Änderungen speichern": "Save changes",
  "Platform Landing Zones": "Platform Landing Zones",
  "Alle Rückbauten": "All retirements",
  "Wird geladen…": "Loading…",
  "Die State-Zuordnung konnte nicht geladen werden.":
    "The state assignment could not be loaded.",
  "Zuletzt geändert": "Last updated",
  "Letzter erfolgreicher Apply": "Last successful apply",
  Status: "Status",
  Übersicht: "Overview",
  Unverändert: "Unchanged",
  "Die vorbereitete Ausführungsfreigabe läuft zu bald ab. Bitte einen neuen Cloud-Plan vorbereiten.":
    "The prepared execution grant expires too soon. Prepare a new Cloud Plan.",
  "Der isolierte Application-Plan-Runner ist noch nicht freigegeben. Es wurde kein Cloud-Plan ausgeführt.":
    "The isolated Application Plan runner has not been enabled. No Cloud Plan was executed.",
  "Die Modellantwort konnte nicht sicher verarbeitet werden. Bitte erneut versuchen; deine Anfrage bleibt erhalten und es wurde nichts geändert.":
    "The model response could not be processed safely. Try again; your request is preserved and nothing was changed.",
  "Bitte keine Zugangsdaten senden. Nachricht und Vorschlag müssen innerhalb der erlaubten Grenzen bleiben.":
    "Do not send credentials. The message and proposal must stay within the allowed limits.",
  "Diese Feldauswahl passt nicht zur aktuellen Konfiguration. Wähle zusammengehörige Pflichtfelder gemeinsam oder fordere einen zum aktuellen Entwurf passenden Vorschlag an; es wurde nichts geändert.":
    "This field selection does not match the current configuration. Select related required fields together or request a proposal for the current draft; nothing was changed.",
  "Alle Chat-Plätze sind belegt. Bitte später erneut versuchen.":
    "All chat slots are in use. Try again later.",
  "Die Konfiguration wurde geändert. Bitte den aktuellen Stand öffnen.":
    "The configuration has changed. Open the current version.",
  "Der Vorschlag ist nicht mehr aktuell. Bitte das Gespräch neu laden.":
    "The proposal is out of date. Reload the conversation.",
  "Der gespeicherte Vorschlag passt nicht mehr zum aktuellen Konfigurationsvertrag. Bitte stelle deine Frage erneut; Entwurf und Konfiguration bleiben unverändert.":
    "The saved proposal no longer matches the current configuration contract. Ask your question again; the draft and configuration remain unchanged.",
  "Der Entwurf wurde während der Übernahme geändert. Bitte prüfe die Auswahl und übernimm sie erneut; deine Editoränderungen bleiben erhalten.":
    "The draft changed while the proposal was being accepted. Review the selection and accept it again; your editor changes are preserved.",
  "Das Gespräch wurde geändert oder gelöscht. Bitte neu laden.":
    "The conversation was changed or deleted. Reload it.",
  "Dieses Gespräch ist voll. Bitte löschen und ein neues Gespräch beginnen.":
    "This conversation is full. Delete it and start a new conversation.",
  "Der Wissensstand hat sich während der Antwort geändert. Bitte die Nachricht erneut senden; das Gespräch bleibt erhalten.":
    "The knowledge version changed during the response. Send the message again; the conversation is preserved.",
  "Bitte die Konfiguration zuerst in das aktuelle Editorformat übernehmen.":
    "First migrate the configuration to the current editor format.",
  "Die Sitzung oder Browser-Adresse passt nicht. Bitte über den lokalen Login-Zugang erneut anmelden.":
    "The session or browser address does not match. Sign in again through the local login entry point.",
  "Chat ist in dieser Umgebung noch nicht aktiviert.":
    "Chat is not enabled in this environment.",
  "Die Anfrage konnte nicht abgeschlossen werden. Konfiguration und Entwurf bleiben unverändert.":
    "The request could not be completed. The configuration and draft remain unchanged.",
  "Gespräch und Vorschlag endgültig löschen?":
    "Permanently delete the conversation and proposal?",
  "Gespräch löschen": "Delete conversation",
  Gespräch: "Conversation",
  Rückfragen: "Follow-up questions",
  " Kein zugängliches Referenzprojekt gefunden.":
    " No accessible reference project found.",
  "Die Template-Beratung wurde geändert, ist abgelaufen oder nicht mehr aktuell. Bitte neu laden oder ohne Übernahme speichern.":
    "The template advice has changed, expired or become out of date. Reload it or save without accepting the advice.",
  "Im Organisationstenant benötigst du die Rolle Platform Engineer; im persönlichen Arbeitsbereich Administrator oder Deployer.":
    "An organization workspace requires the Platform Engineer role; a personal workspace requires Administrator or Deployer.",
  "JSON und tfvars fehlen oder passen nicht zusammen. Speichere die Konfiguration erneut im Configurator; prüfe zuvor mögliche manuelle Änderungen.":
    "JSON and tfvars are missing or do not match. Review any manual changes, then save the configuration again in the Configurator.",
  " oder lade weitere Repositories": " or load more repositories",
  "Die Änderung wurde nicht gespeichert. Prüfe deine Berechtigung und Eingaben; mindestens ein Mitglied muss die Mitgliederverwaltung behalten.":
    "The change was not saved. Check your permissions and input; at least one member must retain membership management permission.",
  "Automatische Aktualisierung beendet. Prüfe den Status manuell; laufende Ausführungen können weiterhin Ressourcen verändern.":
    "Automatic refresh has stopped. Check the status manually; running executions may still change resources.",
  "Kurzer Baustein für Ressourcen- und gegebenenfalls DNS-Namen, z. B. portal. 1–16 Zeichen: Kleinbuchstaben, Ziffern und Bindestriche; beginnt mit einem Buchstaben.":
    "A short component for resource names and, where applicable, DNS names, for example portal. Use 1–16 lowercase letters, digits or hyphens, starting with a letter.",
  "Bitte keine Zugangsdaten senden. Die Nachricht darf höchstens 4000 Zeichen enthalten.":
    "Do not send credentials. The message must not exceed 4,000 characters.",
  "Die Beratung ist ausgelastet. Bitte später erneut versuchen.":
    "The advice service is busy. Try again later.",
  "Die Modellantwort konnte nicht sicher verarbeitet werden. Bitte versuche die Anfrage erneut; es wurde keine Empfehlung übernommen.":
    "The model response could not be processed safely. Try the request again; no recommendation was accepted.",
  "Für die Template-Beratung sind aktuelle Plattformrechte erforderlich.":
    "Current platform permissions are required for template advice.",
  "Das Gespräch ist voll. Bitte löschen und neu beginnen.":
    "The conversation is full. Delete it and start again.",
  "Das Gespräch wurde geändert. Bitte die Seite neu laden.":
    "The conversation has changed. Reload the page.",
  "Bitte über den lokalen Login-Zugang erneut anmelden.":
    "Sign in again through the local login entry point.",
  "Die Template-Beratung ist derzeit nicht verfügbar. Du kannst weiterhin eine Vorlage aus der Liste wählen.":
    "Template advice is currently unavailable. You can still select a template from the list.",
  "Template-Beratung und Empfehlung endgültig löschen?":
    "Permanently delete the template advice conversation and recommendation?",
  "Template-Beratung löschen": "Delete template advice",
  "Template-Gespräch": "Template conversation",
  "Zum Beispiel: Zwei Teams, öffentliche APIs und eine gemeinsame Verbindung ins Unternehmensnetz.":
    "For example: Two teams, public APIs and a shared connection to the corporate network.",
  "Connectivity bündelt SNAs, DNS, Firewalls und VPN in der unter Grundlagen gewählten Region. Alternativ Connectivity je Region verwenden; nicht beide Varianten gleichzeitig.":
    "Connectivity groups SNAs, DNS, firewalls and VPN in the region selected under Basics. Alternatively, use Connectivity per region; do not use both variants at the same time.",
  "Eine STACKIT Network Area (SNA) mit regionalen Adressbereichen. Ältere Einzelkonfiguration mit der Kennung default; über die Umstellung können mehrere SNAs verwaltet werden.":
    "A STACKIT Network Area (SNA) with regional address ranges. This legacy single configuration uses the default key; migrate it to manage multiple SNAs.",
  "Pro Region (eu01/eu02) können null bis mehrere SNAs konfiguriert werden. Landing-Zone-Projekte benötigen in dieser Variante eine ausdrückliche Region. Der Accelerator erstellt getrennte SNAs je Region; gleiche Kennungen verbinden Regionen nicht automatisch.":
    "Configure zero or more SNAs per region (eu01/eu02). Landing Zone projects must specify a region in this variant. The Accelerator creates separate SNAs per region; matching keys do not automatically connect regions.",
  "Diese Gesamtkonfiguration kann noch nicht verlustfrei als Plattformkopie übernommen werden. Der bisherige Entwurf bleibt erhalten; prüfe insbesondere die Zuordnung der Namespace-Dienste.":
    "This complete configuration cannot yet be copied into a platform draft without loss. The existing draft is preserved; check the namespace service assignments in particular.",
  " · Nicht gespeichert": " · Not saved",
  "Konfigurations-Chat": "Configuration chat",
  "Gespräch gültig bis": "Conversation valid until",
  Assistent: "Assistant",
  "Vorläufig · Antwort wird geprüft": "Provisional · Response is being checked",
  Änderungsvorschlag: "Proposed changes",
  Feld: "Field",
  Vorschlag: "Proposal",
  "Deine Nachricht": "Your message",
  "Anfrage läuft…": "Request in progress…",
  "Offene Fragen": "Open questions",
  "Eigene Antwort": "Your own answer",
  "Template-Beratung übernehmen": "Accept template advice",
  ". Pro Konfiguration entstehen zwei Dateien:":
    ". Each configuration produces two files:",
  "Template-Beratung": "Template advice",
  "Empfehlung:": "Recommendation:",
  "Die Vorlage liefert die gezeigte Architektur. Speichere mit „Template-Beratung übernehmen“, um das Gespräch im Arbeitsbereich zu teilen. Im Konfigurations-Chat kannst du weitere Anforderungen mit dem Entwurf abgleichen.":
    "The template provides the architecture shown. Save with “Accept template advice” to share the conversation with the workspace. In the configuration chat you can compare additional requirements with your draft.",
  "Entwurf mit dieser Vorlage starten": "Start draft with this template",
  "Vorlage ansehen": "View template",
  "Der Vorlagenstand wurde geändert. Bitte die Empfehlung erneut prüfen lassen.":
    "The template version has changed. Ask for the recommendation to be reviewed again.",
  "Welche Umgebung brauchst du?": "What environment do you need?",
  "Beratung läuft…": "Advice in progress…",
  von: "of",
  "Was soll diese Umgebung leisten?":
    "What does this environment need to support?",
  "Nachricht senden": "Send message",
  "Anfrage senden": "Send request",
  "Template-Anfrage senden": "Send template request",
  "standort-zentrale": "head-office",
  "Antwort wird vorbereitet…": "Preparing response…",
  "{{value0}} auswählen": "Select {{value0}}",
  "{{value0}} weiterbearbeiten": "Continue editing {{value0}}",
  "Connectivity {{value0}} entfernen": "Remove connectivity {{value0}}",
  "Eintrag {{value0}} entfernen": "Remove entry {{value0}}",
  Konnektivität: "Connectivity",
  "Mitglied {{value0}}": "Member {{value0}}",
  "Rollen und Berechtigungen": "Roles and permissions",
  "Application Landing Zones bestellen und verwalten.":
    "Order and manage Application Landing Zones.",
  "Plattform konfigurieren und Application Templates verwalten.":
    "Configure the platform and manage Application Templates.",
  "Mitglieder einladen, Rollen ändern und Zugriff entziehen.":
    "Invite members, change roles and remove access.",
  "Eigene Berechtigungen kann nur ein anderes Mitglied erweitern.":
    "Another member must grant any additional permissions to your account.",
  "Verwalte Personen und ihren Zugriff auf diesen Arbeitsbereich.":
    "Manage people and their access to this workspace.",
  "Person einladen": "Invite person",
  "Die Mitgliederverwaltung übernimmt ein dafür berechtigtes Mitglied deines Arbeitsbereichs.":
    "Contact a member with permission to manage access in this workspace.",
  "Mitglieder suchen": "Search members",
  "Name oder E-Mail-Adresse": "Name or email address",
  "Nach Rolle filtern": "Filter by role",
  "Alle Rollen": "All roles",
  Du: "You",
  Aktiv: "Active",
  "Rollen für {{value0}} bearbeiten": "Edit roles for {{value0}}",
  "{{value0}} entfernen": "Remove {{value0}}",
  "Letzte Person mit Mitgliederverwaltung":
    "Last member with access management permission",
  "Keine passenden Mitglieder gefunden.": "No matching members found.",
  "Übertrage die Mitgliederverwaltung zuerst an ein anderes Mitglied.":
    "Grant access management permission to another member first.",
  "{{value0}} aus „{{value1}}“ entfernen?":
    "Remove {{value0}} from “{{value1}}”?",
  "Die Person verliert den Zugriff auf diesen Arbeitsbereich. Ihr Konto bleibt bestehen.":
    "This person will lose access to this workspace. Their account will remain.",
  "Lade eine Person ein, um ihr Zugriff auf diesen Arbeitsbereich zu geben.":
    "Invite someone to give them access to this workspace.",
  Einladungslink: "Invitation link",
  "E-Mail-Einladung": "Email invitation",
  "Noch keiner Person zugeordnet": "Not yet assigned to a person",
  Ausstehend: "Pending",
  "Einladung erstellt": "Invitation created",
  "Die Einladung an {{value0}} ist für den Versand vorgemerkt.":
    "The invitation to {{value0}} is queued for sending.",
  "Die Person erhält einen Link, über den sie den Beitritt bestätigen kann.":
    "The recipient will receive a link to confirm joining the workspace.",
  "Link alternativ selbst weitergeben": "Share the link yourself instead",
  "Kopiere den Link und teile ihn mit der gewünschten Person. Er ist sieben Tage gültig.":
    "Copy the link and share it with the intended person. It is valid for seven days.",
  Fertig: "Done",
  "Wie möchtest du einladen?": "How would you like to invite them?",
  "Per E-Mail einladen": "Invite by email",
  "Der Einladungslink wird automatisch erstellt und per E-Mail verschickt.":
    "The invitation link is created automatically and sent by email.",
  "Link selbst teilen": "Share a link yourself",
  "Erstelle einen Link und gib ihn selbst an die gewünschte Person weiter.":
    "Create a link and share it directly with the intended person.",
  "Die Person meldet sich mit dieser STACKIT-E-Mail-Adresse an und bestätigt den Beitritt.":
    "The recipient signs in with this STACKIT email address and confirms joining.",
  "Einladung senden": "Send invitation",
  "Einladung erstellen": "Create invitation",
  "Einladung für {{value0}} widerrufen?":
    "Revoke the invitation for {{value0}}?",
  "Diesen Einladungslink widerrufen?": "Revoke this invitation link?",
  "Mit dieser Einladung kann danach niemand mehr beitreten.":
    "No one will be able to join using this invitation afterwards.",
  "Du hast das Limit von 100 E-Mail-Einladungen pro Stunde erreicht. Bitte versuche es später erneut.":
    "You have reached the limit of 100 emailed invitations per hour. Please try again later.",
  "Arbeitsbereich der Nachricht öffnen": "Open notification workspace",
  "Diese Nachricht gehört zu einem anderen Arbeitsbereich. Wechsle nach Prüfung deiner Mitgliedschaft, um den Vorgang zu sehen.":
    "This notification belongs to another workspace. Switch after checking your membership to view the workflow.",
  "Der Arbeitsbereich ist für deine aktuelle Mitgliedschaft nicht verfügbar.":
    "This workspace is unavailable with your current membership.",
  "E-Mails werden entsprechend dem Versandkontingent nach und nach versendet. Temporäre Fehler werden automatisch erneut versucht.":
    "Emails are sent gradually within the sending quota. Temporary failures are retried automatically.",
  "E-Mail-Status:": "Email status:",
  "Versand vorgemerkt": "Queued for sending",
  "Versand läuft": "Sending",
  "An den Mailserver übergeben": "Accepted by the mail server",
  "Versand unterdrückt": "Sending suppressed",
  "Versand fehlgeschlagen": "Sending failed",
  "Versandergebnis unklar – keine automatische Wiederholung":
    "Sending outcome uncertain — no automatic retry",
  "Diese Einladung gehört zu einer anderen verifizierten STACKIT-E-Mail-Adresse. Bitte melde dich mit dem eingeladenen Konto an.":
    "This invitation is bound to a different verified STACKIT email address. Sign in with the invited account.",

  Benachrichtigungen: "Notifications",
  ungelesen: "unread",
  "Bitte melde dich an, um deine Benachrichtigungen zu sehen.":
    "Sign in to see your notifications.",
  "Benachrichtigungen konnten nicht geladen oder gespeichert werden. Bitte prüfe die Anmeldung und den aktiven Arbeitsbereich.":
    "Notifications could not be loaded or saved. Check your sign-in and active workspace.",
  "Öffne eine Benachrichtigung, um Details zu sehen oder eine offene Aufgabe zu bearbeiten.":
    "Open a notification to view details or act on an outstanding task.",
  "Alle als gelesen markieren": "Mark all as read",
  "Du hast noch keine Benachrichtigungen.": "You have no notifications yet.",
  "Ältere Nachrichten laden": "Load older notifications",
  "Hier findest du deine Benachrichtigungen der letzten 90 Tage.":
    "View your notifications from the last 90 days.",
  "E-Mail-Benachrichtigungen": "Email notifications",
  "Wähle die Themen, zu denen du E-Mails erhalten möchtest.":
    "Choose the topics you want to receive emails about.",
  "E-Mail-Benachrichtigungen sind derzeit nicht verfügbar.":
    "Email notifications are currently unavailable.",
  "Für E-Mails fehlt eine verifizierte STACKIT-E-Mail-Adresse. Melde dich über STACKIT an.":
    "A verified STACKIT email address is required for email delivery. Sign in through STACKIT.",
  "Sprache für Nachrichten": "Notification language",
  "E-Mails zu diesen Themen erhalten": "Receive email for these topics",
  "Deine Benachrichtigungseinstellungen wurden gespeichert.":
    "Your notification preferences have been saved.",
  "Bestellungen und Freigaben": "Orders and approvals",
  "Erfolgreiche Ausführungen": "Successful executions",
  "Fehlgeschlagene Ausführungen": "Failed executions",
  "Wiederherstellung und erforderliche Aktionen":
    "Recovery and actions requiring attention",
  "Mitgliedschaften und Zugriffe": "Membership and access",
  "Erinnerungen an offene Aufgaben": "Outstanding task reminders",
  "Vorgang öffnen": "Open workflow",
  "Als gelesen markieren": "Mark as read",
  "Die E-Mail konnte nicht bestätigt werden. Der Vorgang in der Anwendung ist davon unabhängig.":
    "Email acceptance could not be confirmed. This does not change the workflow in the application.",
  "Einladung zusätzlich per E-Mail senden": "Also send invitation by email",
  "E-Mail-Adresse der eingeladenen Person": "Invitee email address",
  "Die E-Mail-Einladung kann nur mit der passenden verifizierten STACKIT-E-Mail-Adresse angenommen werden.":
    "The emailed invitation can only be accepted with the matching verified STACKIT email address.",
  "Die Einladung wurde für den E-Mail-Versand vorgemerkt. Dies bestätigt noch keine Zustellung.":
    "The invitation was queued for email sending. This does not confirm delivery.",
  "E-Mail-Versand ist auf dieser Instanz noch nicht verfügbar. Erstelle einen Link ohne E-Mail-Versand.":
    "Email delivery is not available on this instance yet. Create a link without sending email.",

  "Dieser Plan löscht oder ersetzt Plattformressourcen. Dabei können Daten verloren gehen und abhängige Application Landing Zones beeinträchtigt werden. Prüfe die Ressourcenänderungen im Plan; du entscheidest als Platform Owner über die Durchführung.":
    "This plan deletes or replaces platform resources. Data may be lost and dependent Application Landing Zones may be affected. Review the resource changes in the plan; as Platform Owner, you decide whether to proceed.",

  "Das zentrale Audit-Dashboard benötigt einen Observability-Tarif mit Logs, zum Beispiel Observability-Starter-EU01. Monitoring, Frontend und MetricsEndpoint können keine Audit-Logs empfangen. Wähle einen Tarif mit Logs oder deaktiviere die zentrale Observability für eine reine Logs/S3-Ablage.":
    "The central audit dashboard requires a logs-capable Observability plan, such as Observability-Starter-EU01. Monitoring, Frontend and MetricsEndpoint cannot receive audit logs. Choose a logs-capable plan or disable central Observability to keep Logs/S3 delivery only.",

  "Router-Quellnetze müssen eine nicht leere Liste gültiger IPv4-CIDRs sein. Verwende Automatisch für die aktuellen öffentlichen STACKIT-Netze.":
    "Router source networks must be a non-empty list of valid IPv4 CIDRs. Use Automatic for current public STACKIT networks.",
  "Optionale Router-Quellnetze für Audit-Eingang":
    "Optional router source networks for audit ingestion",
  "Automatisch ergänzt der Accelerator die aktuellen öffentlichen STACKIT-Netze zur Logs-ACL. Diese Netze sind nicht auf Router beschränkt; der Zugriff benötigt weiterhin ein Token. Nur für eine bewusst engere Freigabe geprüfte Router-CIDRs eintragen. Bestehende Client-Netze bleiben erhalten.":
    "The Accelerator automatically adds current public STACKIT networks to the Logs ACL. These networks are not limited to routers; access still requires a token. Enter reviewed router CIDRs only for a deliberately narrower allowance. Existing client networks are preserved.",
  "Server-Sicherungen": "Server backups",
  "Server-Updates": "Server updates",
  "Server Agent und Run Command": "Server Agent and Run Command",
  "Der Plattform-Upgrade-Pfad konnte nicht freigegeben werden. Prüfe, dass der Zielstand aus einem erfolgreichen Apply derselben Plattform stammt und noch aktuell ist. Es wurde keine Ausführungsbindung geändert.":
    "The platform upgrade path could not be released. Check that the target comes from a successful Apply of the same platform and is still current. No execution binding was changed.",
  "Upgrade-Pfad prüfen und freigeben": "Check and release upgrade path",
  "Ich gebe diesen Plattform-Upgrade-Pfad frei. Die bestehende Ausführungsbindung wird für den Zielstand geprüft und übernommen. Bestehende Bestellungen und States bleiben unverändert; es wird keine Infrastruktur geändert.":
    "I release this platform upgrade path. The existing execution binding is verified and adopted for the target. Existing orders and States remain unchanged; no infrastructure is modified.",
  "Der Upgrade-Pfad ist technisch noch nicht einsatzbereit. Der Platform Owner kann ihn erneut prüfen und freigeben; dabei wird die bestehende Ausführungsbindung übernommen. Es ist kein Wechsel des State-Backends erforderlich.":
    "This upgrade path is not ready to use. The Platform Owner can check and release it again to adopt the existing execution binding. No State backend change is required.",
  "Der freigegebene Plattformstand ist nicht mehr aktuell bestätigt. Der Platform Owner muss die Plattformanbindung prüfen; eine Plan-Freigabe behebt diesen Blocker nicht.":
    "The released platform version is no longer confirmed as current. The Platform Owner must check the platform binding; Plan approval does not resolve this blocker.",
  "Der bisherige Plattformstand hat keine aktive Ausführungsbindung. Richte diese unter Plattformanbindung ein und gib den Upgrade-Pfad anschließend erneut frei. Es wurde nichts veröffentlicht.":
    "The previous platform version has no active execution binding. Configure it under Platform binding, then release the upgrade path again. Nothing was published.",
  "Die technische Ausführung ist derzeit nicht verfügbar. Der Upgrade-Pfad wurde nicht freigegeben.":
    "Technical execution is currently unavailable. The upgrade path was not released.",
  "Der Zielstand verwendet bereits ein anderes State-Backend. Dieser Pfad kann nicht freigegeben werden; die bestehenden Bindungen bleiben unverändert.":
    "The target already uses a different State backend. This path cannot be released; existing bindings remain unchanged.",
  "Der technische STACKIT-Zugang des Zielstands konnte nicht bestätigt werden. Prüfe den Zugang unter Plattformanbindung. Der Upgrade-Pfad wurde nicht freigegeben.":
    "The technical STACKIT credentials of the target could not be verified. Check the credentials under Platform binding. The upgrade path was not released.",

  "Bereitgestellte Plattform": "Applied platform",
  "Importierte Plattform": "Imported platform",
  "Zentrale Audit-Anbindung verfügbar": "Central audit integration available",
  "Keine zentrale Audit-Anbindung": "No central audit integration",
  "Technische Vertragsdetails": "Technical contract details",
  "Früherer Plattformstand": "Earlier platform version",
  "Neuer Plattformstand": "New platform version",

  "Die Apply-Auswahl ist wegen fehlender persönlicher Organisationsrechte gesperrt.":
    "Apply selection is blocked because your personal account lacks the required organization permissions.",
  "Die Apply-Auswahl wartet auf einen gültigen persönlichen Organisationsnachweis.":
    "Apply selection is waiting for valid personal organization verification.",

  "Deinem persönlichen STACKIT-Benutzer fehlen die erforderlichen Organisationsrechte. Plattformfreigaben sind gesperrt; dein Entwurf bleibt erhalten.":
    "Your personal STACKIT user lacks the required organization permissions. Platform approvals are blocked; your draft is preserved.",
  "Die Organisationsrechte konnten bei STACKIT gerade nicht geprüft werden. Die Prüfung wird automatisch wiederholt; dein Entwurf bleibt erhalten.":
    "Organization permissions could not be checked with STACKIT. The check will be repeated automatically; your draft is preserved.",
  "Die Organisationsrechte werden bei der Anmeldung und während der Sitzung automatisch geprüft. Hier erscheinen erfolgreiche Plattform-Applies auf dem aktuellen, entsperrten State.":
    "Organization permissions are checked automatically at login and during the session. This list shows successful platform Applies on the current, unlocked State.",

  "Öffne den Schritt Apply und prüfe dort die Plattformauswirkungen. Freigabefähige Änderungen benötigen deine Bestätigung; aufgeführte Blocker müssen zuerst behoben werden. Eine Bestätigung hebt keine Sperren auf.":
    "Open Apply and review the platform impact. Eligible changes require your acknowledgement; listed blockers must be resolved first. Acknowledgement does not override blocks.",
  "Die Plattformabhängigkeiten haben sich geändert. Lade den Planstatus und die Prüfung der Plattformauswirkungen erneut.":
    "Platform dependencies changed. Reload the plan status and platform impact assessment.",
  "Für die Prüfung der Plattformauswirkungen fehlt die Platform-Owner-Berechtigung oder eine aktuelle STACKIT-Anmeldung.":
    "Platform impact assessment requires Platform Owner permission and a current STACKIT login.",
  "Plattformauswirkungen prüfen und Apply vorbereiten":
    "Review platform impact and prepare Apply",

  "Automatische Audit-Abdeckung kann nicht mit manuellen Link-Zielen kombiniert werden.":
    "Automatic audit coverage cannot be combined with manual link targets.",
  "Automatische Audit-Abdeckung benötigt derzeit eine gemeinsame Plattformregion. Weitere Regionen erfordern eigene Router und eine geprüfte Anbindung.":
    "Automatic audit coverage currently needs a shared platform region. Other regions require their own routers and a reviewed integration.",
  "Diese Audit-Anbindung benötigt den neuen Ausführungsstand. Übernimm den freigegebenen Plattform-Upgrade-Pfad oder aktualisiere zuerst unter Updates den technischen Ausführungsstand; Bestellung und State bleiben erhalten.":
    "This audit integration needs the new execution source. Select the approved platform upgrade path or first update the technical execution source under Updates; the order and State are preserved.",
  "Die zentrale Audit-Anbindung ändert sich. Der freigegebene Upgrade-Pfad übernimmt auch die dafür benötigte technische Ausführungsquelle; danach prüfst du einen neuen Plan.":
    "Central audit routing changes. The approved upgrade path also selects its required technical execution source; you then review a fresh plan.",
  "Audit-Anbindung": "Audit routing",
  "Audit-Ingestion-Zugang": "Audit ingestion credential",
  "Alle verwalteten Projekte und Ordner automatisch anbinden":
    "Automatically connect all managed projects and folders",
  "Ergänzt Audit-Links für Plattformprojekte, Ordner und neue Application-Bestellungen in derselben Region. Ein Organisations-Link allein erfasst deren Ereignisse nicht. Bestehende Bestellungen benötigen einen freigegebenen Plattform-Upgrade-Pfad. Nicht mit manuellen Link-Zielen kombinieren.":
    "Adds audit links for platform projects, folders and new Application orders in the same region. An organization link alone does not capture their events. Existing orders need an approved platform upgrade path. Do not combine with manual link targets.",

  "Schlüsselverwaltung bereits enthalten": "Key management already included",
  "Schlüsselverwaltung für Besteller ergänzen":
    "Add key management for the requester",
  "Schlüsselverwaltung gilt für alle Service Accounts dieses Projekts. Wer einen Schlüssel erzeugen darf, kann die gesamten Rechte dieses Service Accounts nutzen. Privilegierte Plattform-Service-Accounts deshalb zentral außerhalb dieses Projekts führen.":
    "Key management applies to all service accounts in this project. Anyone allowed to create a key can use all permissions of that service account. Keep privileged platform service accounts centrally outside this project.",

  "Runner-Start prüfen": "Check runner startup",
  "Bleibt die Ausführung auf Startet stehen? Prüfe, ob der Runner vor Ausführungsbeginn beendet wurde. Nur ein nachweislich beendeter Runner ohne abgerufene Ausführungsberechtigung wird abgeschlossen. Eine laufende Ausführung bleibt unverändert.":
    "Execution stuck on Starting? Check whether the runner terminated before execution began. Only a verified stopped runner whose execution capability was never claimed can be closed. A running execution is left unchanged.",
  "Der Runner ist vor Ausführungsbeginn beendet worden. Der Startfehler wurde abgeschlossen und seine Berechtigung widerrufen. Du kannst dieselbe Bestellung jetzt neu planen. Infrastruktur, State und Sperren wurden nicht verändert.":
    "The runner terminated before execution began. The startup failure was closed and its execution capability revoked. You can now create a new plan for the same order. Infrastructure, state and locks were not changed.",
  "Der Runner konnte vor Ausführungsbeginn nicht starten. Es wurde keine Infrastruktur geändert. Starte einen neuen Cloud-Plan derselben Bestellung.":
    "The runner failed to start before execution began. No infrastructure was changed. Start a new cloud plan for the same order.",
  "Der Runner ist noch aktiv oder sein Ende ist nicht sicher nachgewiesen. Es wurde nichts geändert.":
    "The runner is still active or its termination could not be verified. Nothing was changed.",
  "Der Runner-Status konnte nicht sicher geprüft werden. Bitte später erneut prüfen.":
    "The runner status could not be verified safely. Please check again later.",
  "Die Ausführung wurde bereits begonnen oder kann nicht als Startfehler abgeschlossen werden. Nutze bei einem unterbrochenen Apply die Recovery-Prüfung.":
    "Execution has already begun or cannot be closed as a startup failure. Use recovery inspection for an interrupted Apply.",
  "Der Ausführungsstand hat sich geändert. Bitte den Status neu laden.":
    "Execution changed. Please reload the status.",

  "Projektberechtigungen fertigstellen": "Complete project permissions",
  "Der zentrale Projekt-Owner ist abgesichert. Die bisherigen direkten Owner-Rechte wurden für die sichere Übergabe beibehalten. Erstelle jetzt einen weiteren Plan, um sie zu entfernen, und führe danach den geprüften Apply aus.":
    "The central project owner is secured. Previous direct owner grants were retained for a safe handover. Create another plan to remove them, then run the reviewed apply.",
  "Zum nächsten Plan": "Continue to the next plan",
  "Übergabe der Projektberechtigungen": "Project permission handover",
  "Schritt 1 von 2: Dieser Apply sichert den zentralen Owner und übernimmt historische direkte Rechte in den State. Die bisherigen Owner-Rechte bleiben zunächst erhalten. Danach ist ein weiterer Plan und Apply zum Entfernen nötig.":
    "Step 1 of 2: This apply secures the central owner and adopts historical direct grants into state. Previous owner grants are retained initially. Another plan and apply are then needed to remove them.",
  "Schritt 2 von 2: Der zentrale Owner ist bereits abgesichert. Dieser Plan entfernt die bisherigen direkten Owner-Rechte. Geerbte Rechte aus Ordner oder Organisation bleiben unberührt.":
    "Step 2 of 2: The central owner is already secured. This plan removes previous direct owner grants. Inherited folder and organization permissions remain unchanged.",
  "In den State zu übernehmen": "To adopt into state",
  "Bisherige direkte Owner-Zuweisungen": "Previous direct owner grants",

  "Zurück zu den Upgrade-Pfaden": "Back to upgrade paths",
  "Neuen Plattform-Upgrade-Pfad veröffentlichen":
    "Publish a new platform upgrade path",
  "Du bearbeitest einen veröffentlichten Upgrade-Pfad. Wähle die Ausführung und bestätige die Aktualisierung.":
    "You are editing a published upgrade path. Choose the execution policy and confirm the update.",
  "Der frühere Plattformstand ist nicht mehr aktuell freigegeben. Eine Rücknahme auf diesen Stand ist gesperrt. Der aktuelle Plattformnachweis muss zuerst geklärt werden.":
    "The previous platform version is no longer currently approved. Withdrawal to that version is blocked. Resolve the current platform evidence first.",
  "Upgrade-Ziel ändern oder verwerfen": "Change or discard upgrade target",
  "Upgrade-Ziel ändern": "Change upgrade target",
  "Upgrade verwerfen": "Discard upgrade",
  "Rücknahme bestätigen": "Confirm withdrawal",
  "Wieder gewünschter Stand": "Restored desired version",
  "Ich nehme das gespeicherte Upgrade-Ziel zurück und sperre seine bisherigen Pläne für Apply. Es wird keine Infrastruktur geändert und kein State zurückgesetzt.":
    "I withdraw the saved upgrade target and block its previous Plans for Apply. No infrastructure is changed and no State is reset.",
  "Ziel zurücknehmen und neu auswählen": "Withdraw target and select another",
  "Upgrade verbindlich verwerfen": "Confirm discarding upgrade",
  "Rücknahme abbrechen": "Cancel withdrawal",
  "Solange für diesen Upgrade-Versuch noch kein Apply vorbereitet wurde, kannst du das Ziel ändern oder verwerfen. Alte Pläne bleiben im Verlauf, dürfen danach aber nicht mehr angewendet werden.":
    "Until an Apply has been prepared for this upgrade attempt, you can change or discard the target. Old Plans stay in history but can no longer be applied.",
  "Die Rücknahme ist derzeit gesperrt. Prüfe laufende Ausführungen, Recovery und bereits vorbereitete Applies. Es wird nichts automatisch beendet oder entsperrt.":
    "Withdrawal is currently blocked. Check active executions, Recovery and already prepared Applies. Nothing is automatically stopped or unlocked.",
  "Das bisherige Upgrade-Ziel wurde zurückgenommen. Die alten Pläne bleiben im Verlauf und sind für Apply gesperrt. Wähle jetzt eine neue freigegebene Zielversion.":
    "The previous upgrade target was withdrawn. Old Plans stay in history and are blocked for Apply. Select a new approved target version.",
  "Das Upgrade wurde verworfen. Der vorherige Template-Stand ist wieder der gewünschte Stand. Infrastruktur und State wurden nicht verändert; alte Pläne bleiben für Apply gesperrt.":
    "The upgrade was discarded. The previous template version is the desired version again. Infrastructure and State were not changed; old Plans stay blocked for Apply.",
  "Das Upgrade-Ziel kann derzeit nicht zurückgenommen werden. Eine Ausführung, eine Recovery oder ein bereits vorbereiteter Apply muss zuerst geklärt werden. Bestellung und State bleiben erhalten.":
    "The upgrade target cannot be withdrawn at present. Resolve the active execution, Recovery or already prepared Apply first. The order and State are preserved.",

  Veröffentlichungsschritte: "Publication steps",
  "1. Version veröffentlichen": "1. Publish version",
  "2. Upgrade optional anbieten": "2. Optionally offer an upgrade",
  "3. Abschluss": "3. Finish",
  "Neue Version vorbereiten": "Prepare a new version",
  "Version veröffentlicht: Upgrade anbieten?":
    "Version published: offer an upgrade?",
  "Veröffentlichung abgeschlossen": "Publication complete",
  "Veröffentliche zuerst den gespeicherten Template-Entwurf. Im nächsten Schritt kannst du bestehenden Bestellungen ein Upgrade auf genau diese neue Version anbieten.":
    "First publish the saved template draft. In the next step you can offer existing orders an upgrade to this exact new version.",
  "Die neue Version ist bereits veröffentlicht. Entscheide jetzt, ob bestehende Bestellungen ein Upgrade erhalten sollen. Die Zielversion ist fest ausgewählt; wähle nur die passende Ausgangsversion und prüfe die Freigaberichtlinie.":
    "The new version is already published. Decide whether to offer an upgrade to existing orders. The target version is fixed; select the appropriate source version and review the approval policy.",
  "Dies ist die erste veröffentlichte Version dieser Template-Familie. Es gibt noch keine frühere Version für ein Upgrade.":
    "This is the first published version of this template family. There is no earlier version to upgrade from.",
  "Ohne Upgrade abschließen": "Finish without an upgrade",
  "Veröffentlichung abschließen": "Finish publication",
  "Die Version ist im Katalog verfügbar. Bestehende Bestellungen wechseln erst nach Auswahl eines freigegebenen Upgrade-Pfads sowie einem neuen Plan und Apply.":
    "The version is available in the catalogue. Existing orders change only after selecting an approved upgrade path and completing a new Plan and Apply.",
  "Weitere Version veröffentlichen": "Publish another version",
  "Bestehende Template-Upgrade-Pfade verwalten":
    "Manage existing template upgrade paths",
  "Hier kannst du gespeicherte Pfade prüfen und nachträglich weitere Ausgangsversionen für bereits veröffentlichte Ziele freigeben.":
    "Review saved paths here and approve additional source versions for previously published targets.",
  "Separate Plattform-Upgrade-Pfade verwalten":
    "Manage separate platform upgrade paths",
  "Upgrade für die neue Version anbieten":
    "Offer an upgrade to the new version",
  "Die Version wurde veröffentlicht, aber der Katalog konnte nicht aktualisiert werden. Veröffentliche sie nicht erneut; lade die Seite später neu.":
    "The version was published, but the catalogue could not be refreshed. Do not publish it again; reload the page later.",

  Bestellparameter: "Order parameters",
  "Technische Ausführung": "Technical execution",
  "Gewünschte Template-Version": "Desired template version",
  "Zuletzt erfolgreich angewendet": "Last successfully applied",
  "Verfügbare Template-Updates": "Available template updates",
  "{{count}} freigegebene Zielversionen": "{{count}} approved target versions",
  "Keine passende Freigabe vorhanden": "No matching upgrade approval available",
  "Technische Details zu Versionen und Plattform":
    "Technical version and platform details",
  "Vorheriger Stand (siehe technische Details)":
    "Previous version (see technical details)",
  "Template-Version aktualisieren": "Update template version",
  "Der Platform Owner muss unter Application Landing Zones → Veröffentlichung einen Template-Upgrade-Pfad von dieser gewünschten Version zur neuen Version veröffentlichen und dir den Zugriff auf die Zielversion erlauben. Ein Plattform-Upgrade-Pfad oder ein Pfad ab einer anderen Version reicht dafür nicht aus.":
    "Under Application Landing Zones → Publication, the Platform Owner must publish a template upgrade path from this desired version to the new version and give you access to the target version. A platform upgrade path or a path starting at another version does not apply.",
  "Aktualisiere eine bestehende Landing Zone in drei Schritten. Bestellung und State-Zuordnung bleiben erhalten.":
    "Update an existing landing zone in three steps. The order and State binding are retained.",
  "Update auswählen": "Select update",
  "Freigegebene Zielversion prüfen und als gewünschten Stand übernehmen.":
    "Review an approved target version and select it as the desired version.",
  "Im Reiter Plan die tatsächlichen Änderungen prüfen und nötige Freigaben einholen.":
    "Review actual changes in the Plan tab and obtain any required approvals.",
  "Apply starten": "Start Apply",
  "Erst der separat freigegebene Apply ändert die Infrastruktur.":
    "Only a separately approved Apply changes infrastructure.",
  "Nicht mehr im sichtbaren Katalog": "No longer in the visible catalogue",
  "Wähle als Ausgangsversion den gewünschten Template-Stand der bestehenden Bestellung. Ein Pfad von Version 3 auf 4 gilt nicht für eine Bestellung auf Version 1. Template- und Plattform-Upgrade-Pfade sind getrennte Freigaben.":
    "Select the existing order’s desired template version as the source. A path from version 3 to 4 does not apply to an order on version 1. Template and platform upgrade paths are separate approvals.",
  "Freigegebenes Plattform-Update": "Approved platform update",
  "Hier aktualisierst du die technische Produkt- und Runner-Ausführung. Rechte und Einstellungen der Template-Version werden dadurch nicht geändert.":
    "Update the technical product and runner execution here. This does not change the template version’s permissions or settings.",
  "Ein geprüfter Ersatz ist verfügbar. Nach der Auswahl sind ein neuer Plan und eine separate Apply-Freigabe erforderlich.":
    "A reviewed replacement is available. Selecting it requires a new Plan and separate Apply approval afterwards.",
  "Für diese technische Ausführung ist derzeit kein freigegebener Ersatz auswählbar.":
    "No approved replacement is currently available for this technical execution.",
  "Geprüfter Ersatz": "Reviewed replacement",
  "Technische Details zur Ausführung": "Technical execution details",
  "Ein Dienst wird angelegt oder geändert. Prüfe Leistungsstufe, Kapazität, Verfügbarkeit und Datenaufbewahrung im Plan; ein technisch möglicher Wechsel garantiert keinen Datenerhalt.":
    "A service is being created or changed. Review its tier, capacity, availability and retention in the Plan; technical feasibility does not guarantee data preservation.",
  "Diese ältere Bestellung ist an keinen Plattformvertrag gebunden. Upgrade-Aktionen bleiben gesperrt. Bestellung, State und bisherige Ausführungsnachweise bleiben erhalten; prüfe die Plattformanbindung mit dem Platform Owner.":
    "This older order is not bound to a platform contract. Upgrade actions remain blocked. The order, State and existing execution evidence are preserved; review the platform binding with the Platform Owner.",
  "Dieser Upgrade-Plan ist gesperrt. Prüfe die Hindernisse und erstelle anschließend einen neuen Plan.":
    "This upgrade Plan is blocked. Review the blockers and then create a new Plan.",
  "Dieser Upgrade-Plan ist nicht mehr aktuell. Prüfe den neuesten gespeicherten Plan.":
    "This upgrade Plan is no longer current. Review the latest saved Plan.",
  "Zuletzt erfolgreich angewendeter Plattformvertrag":
    "Platform contract of the last successful Apply",
  "Der zuletzt erfolgreiche Apply ist ein Ausführungsnachweis, kein aktueller Cloud-Abgleich. Prüfe den neuen Plan vor jedem Apply.":
    "The last successful Apply is execution evidence, not a current cloud reconciliation. Review the new Plan before every Apply.",
  "Plattformvertrag derselben Bestellung aktualisieren":
    "Update the platform contract of the same order",
  "Ein Plattform-Upgrade behält die Template-Version, Bestellung und den State. Nur ein ausdrücklich veröffentlichter Plattformpfad kann ausgewählt werden.":
    "A platform upgrade preserves the template version, order and State. Only an explicitly published platform upgrade path can be selected.",
  "Für diese Bestellung ist noch kein Plattform-Upgrade freigegeben.":
    "No platform upgrade has been published for this order yet.",
  "Freigegebener Ziel-Plattformvertrag": "Published target platform contract",
  "Plattform-Upgrade prüfen": "Preview platform upgrade",
  "Plattform-Upgrade-Vergleich": "Platform upgrade comparison",
  "Bisheriger Plattformvertrag": "Previous platform contract",
  "Ich übernehme nur den gewünschten Plattformvertrag derselben Bestellung. Ein neuer Plan und die normale Apply-Freigabe bleiben separat.":
    "I select only the desired platform contract of the same order. A new Plan and the normal Apply approval remain separate.",
  "Gewünschten Plattformstand übernehmen": "Select desired platform revision",
  "Der gewünschte Plattformstand ist gespeichert. Erstelle und prüfe separat einen neuen Plan. Es wurde kein Plan oder Apply gestartet.":
    "The desired platform revision was saved. Create and review a new Plan separately. No Plan or Apply was started.",
  "Plattform-Upgrade-Pfade veröffentlichen": "Publish platform upgrade paths",
  "Wähle tatsächliche freigegebene Plattformverträge derselben Organisation. Die Veröffentlichung erlaubt nur ein späteres ausdrückliches Upgrade bestehender Bestellungen.":
    "Select actual approved platform contracts of the same organisation. Publication only allows a later explicit upgrade of existing orders.",
  "Ausgangs-Plattformvertrag": "Source platform contract",
  "Sensitive Plattformänderungen dieses Pfades dürfen nach einem neuen Plan die direkte Richtlinie verwenden, soweit die übrigen Freigaberegeln dies erlauben.":
    "Sensitive platform changes on this path may use the direct policy after a new Plan where the remaining approval rules permit it.",
  "Ich veröffentliche nur den Plattform-Upgrade-Pfad. Bestehende Bestellungen und States bleiben unverändert; es wird keine Infrastruktur geändert.":
    "I publish only the platform upgrade path. Existing orders and States remain unchanged; no infrastructure is changed.",
  "Plattform-Upgrade-Pfad veröffentlichen": "Publish platform upgrade path",
  "Veröffentlichte Plattform-Upgrade-Pfade": "Published platform upgrade paths",
  "Plattform-Upgrade-Pfad veröffentlicht. Bestehende Bestellungen bleiben unverändert; es wurde kein Plan oder Apply gestartet.":
    "Platform upgrade path published. Existing orders remain unchanged; no Plan or Apply was started.",

  "Der Plattformplan ist unvollständig. Ein neuer vollständiger Plan ist erforderlich.":
    "The platform plan is incomplete. Create a new complete plan.",
  "Die Auswirkungen einer Ressource sind unbekannt. Apply bleibt bis zur Klärung gesperrt.":
    "The impact of a resource is unknown. Apply remains blocked until resolved.",
  "Die Auswirkungen einer Aktion sind unbekannt. Apply bleibt bis zur Klärung gesperrt.":
    "The impact of an action is unknown. Apply remains blocked until resolved.",
  "Der Plan ersetzt gemeinsam genutzte Plattformressourcen. Prüfe mögliche Datenverluste und Auswirkungen auf abhängige Applications.":
    "The plan replaces shared platform resources. Review potential data loss and effects on dependent Applications.",
  "Der Plan löscht gemeinsam genutzte Plattformressourcen. Prüfe mögliche Datenverluste und Auswirkungen auf abhängige Applications.":
    "The plan deletes shared platform resources. Review potential data loss and effects on dependent Applications.",
  "Der Plan verändert gemeinsam genutzte Plattformressourcen. Prüfe die betroffenen Application Landing Zones.":
    "The plan changes shared platform resources. Review the affected Application Landing Zones.",
  "Die Plattformauswirkungen konnten nicht sicher geprüft werden. Apply bleibt gesperrt.":
    "The platform impact could not be verified safely. Apply remains blocked.",
  "Auswirkungen auf Application Landing Zones":
    "Impact on Application Landing Zones",
  "Die Prüfung und Bestätigung gelten nur für diesen gespeicherten Plattformplan und den aktuellen Abhängigkeitsstand. Hier wird kein Apply gestartet.":
    "Review and acknowledgment apply only to this saved platform plan and the current dependency snapshot. No Apply is started here.",
  "Plattformauswirkungen werden geprüft. Apply bleibt bis zum Ergebnis gesperrt.":
    "Checking platform impact. Apply remains blocked until the result is available.",
  "Plattformauswirkungen blockiert": "Platform impact blocked",
  "Plattformänderung mit prüfpflichtigen Auswirkungen":
    "Platform change requires impact review",
  "Keine prüfpflichtigen Plattformauswirkungen":
    "No platform impact requiring acknowledgment",
  "Die Plattformauswirkungen sind nicht abschließend geklärt. Apply bleibt gesperrt.":
    "Platform impact has not been resolved. Apply remains blocked.",
  "Die Auswirkungen dieses Plattformplans wurden bestätigt.":
    "The impact of this platform plan has been acknowledged.",
  "Ich habe die Auswirkungen dieses konkreten Plattformplans auf die aufgeführten Application Landing Zones geprüft. Diese Bestätigung startet keinen Apply.":
    "I reviewed the impact of this specific platform plan on the listed Application Landing Zones. This acknowledgment does not start Apply.",
  "Plattformauswirkungen bestätigen": "Acknowledge platform impact",
  "Fehlende oder unvollständige Planinformationen sowie ein geänderter State oder laufende Application-Ausführungen müssen zuerst geklärt werden. Eine Bestätigung hebt diese Sperren nicht auf.":
    "Missing or incomplete plan information, changed State or running Application executions must be resolved first. Acknowledgment cannot override these blocks.",

  "Die ursprüngliche Recovery-Quelle wurde zurückgezogen oder ihr geprüftes Paket fehlt. Ein Operator muss ein geprüftes kompatibles Recovery-Paket bereitstellen. Bestellung, State und Sperre bleiben erhalten; Upgrade und Apply sind bis zum Abgleich gesperrt.":
    "The original recovery source was withdrawn or its reviewed package is missing. An operator must provide a reviewed compatible recovery package. The order, State and lock are preserved; upgrade and Apply remain blocked until reconciliation.",

  "Template-Entwürfe bearbeitest du unter Application Landing Zones. Sie werden weiterhin mit dieser Konfiguration gespeichert.":
    "Edit template drafts under Application Landing Zones. They are still saved with this configuration.",
  "Zu den Application Landing Zones →": "Go to Application Landing Zones →",
  "Der Workload-Standard enthält 191 Rechte für den Besteller: 184 Workload-Rechte und 7 Rechte zur Verwaltung von Service-Account-Schlüsseln. Der Application-Service-Account erhält weiterhin 184 Workload-Rechte. Weitere Rechte wie Kubernetes sind ergänzbar. Das Anlegen und Löschen von Service Accounts sowie Benutzer- und Rollenverwaltung gehören nicht zum Standard.":
    "The workload default gives the requester 191 permissions: 184 workload permissions and 7 service account key management permissions. The Application service account still receives 184 workload permissions. Add further rights such as Kubernetes as needed. Creating and deleting service accounts and administering users or roles are excluded from the default.",
  "Vollständiger Projektberechtigungskatalog vom {{date}} mit {{count}} Rechten; kein Nachweis der effektiven Rechte eines Benutzers.":
    "Complete project permission catalogue checked on {{date}}, with {{count}} permissions; not proof of a user's effective permissions.",
  "Kubernetes (SKE)": "Kubernetes (SKE)",
  "IAM und Zugriffsverwaltung": "IAM and access management",
  Projektverwaltung: "Project administration",
  "Schlüsselverwaltung (KMS)": "Key management (KMS)",
  "Das Rechteprofil enthält unbekannte Projektberechtigungen. Lade die STACKIT-Produktoptionen neu und prüfe die Auswahl vor der Veröffentlichung.":
    "The profile contains unknown project permissions. Refresh STACKIT product options and review the selection before publishing.",
  "Im Projektkatalog nicht bestätigt": "Not confirmed by the project catalogue",
  "Granular: individuelle Projektrechte":
    "Granular: individual project permissions",
  "{{selected}} von {{total}} Rechten ausgewählt":
    "{{selected}} of {{total}} permissions selected",
  "Assistant für Template-Entwürfe": "Assistant for template drafts",
  "Der Assistant verwendet die geöffnete Plattformkonfiguration einschließlich ihrer Template-Entwürfe. Nenne das gewünschte Template und prüfe die vorgeschlagenen Änderungen vor der Übernahme. Speichere sie anschließend ausdrücklich; eine Veröffentlichung erfolgt separat.":
    "The Assistant uses the open platform configuration, including its template drafts. Name the template you want to change and review the proposed changes before accepting them. Then save explicitly; publication is a separate step.",
  "Für diesen Plattformvertrag fehlt die Ausführungsbindung. Richte sie unter Plattformanbindung mit dem passenden State-Backend ein.":
    "This platform contract has no execution binding. Configure it under platform binding with the appropriate state backend.",
  "Konfiguration bearbeiten": "Edit configuration",
  Bearbeiten: "Edit",
  "Weiter: Katalog prüfen": "Next: check the catalogue",
  "Zurück: Plattformanbindung": "Back: platform binding",
  "3. Application Landing Zone Template veröffentlichen":
    "3. Publish an application landing zone template",
  "Prüfe und bestätige zuerst einen Plattformvertrag. Die Ausführungsbindung und das State-Backend richtest du ebenfalls hier ein.":
    "First check and approve a platform contract. Configure its execution binding and state backend here as well.",
  "Weiter: Veröffentlichung": "Next: publication",
  "Zurück: Template-Entwürfe": "Back: template drafts",
  "2. Plattform anbinden und Ausführung einrichten":
    "2. Bind the platform and configure execution",
  "Weiter: Plattformanbindung": "Next: platform binding",
  "Speichere zuerst die Konfiguration. Nicht gespeicherte Änderungen sind noch nicht für den nächsten Schritt gesichert.":
    "Save the configuration first. Unsaved changes have not yet been stored for the next step.",
  "Template-Entwürfe bearbeiten": "Edit template drafts",
  "Öffne eine Plattformkonfiguration, um ihre Template-Entwürfe hier zu bearbeiten.":
    "Open a platform configuration to edit its template drafts here.",
  "Geöffnete Konfiguration": "Open configuration",
  "Definiere die bestellbaren Application Landing Zones in deiner Plattformkonfiguration. Speichere den Entwurf, prüfe danach die Plattformanbindung und veröffentliche anschließend eine Version für den Katalog.":
    "Define the orderable application landing zones in your platform configuration. Save the draft, then check the platform binding and publish a version for the catalogue.",
  "1. Templates definieren und speichern": "1. Define and save templates",
  "Die geprüfte Workload-Auswahl umfasst VMs, Object Storage, Observability und Secrets Manager. IAM, Projektlöschung, zentrale Routing-Änderungen und privilegierte STACKIT-Service-Account-Verwaltung sind ausgeschlossen. Besteller und Application-Service-Account lassen sich getrennt einschränken; volle Owner-Rechte bleiben eine Kundenwahl.":
    "The reviewed workload selection covers VMs, Object Storage, Observability and Secrets Manager. IAM, project deletion, central routing changes and privileged STACKIT service account administration are excluded. Requester and application service account permissions can be restricted independently; full owner rights remain a customer choice.",
  "Bewusste Kundenwahl: Besteller und Application-Service-Account erhalten volle Owner-Rechte, einschließlich IAM und Projektverwaltung. Zentrale Vorgaben lassen sich gegenüber diesen Identitäten damit nicht unveränderlich erzwingen.":
    "Explicit customer choice: the requester and application service account receive full owner rights, including IAM and project administration. Central policies cannot be enforced as immutable against these identities.",
  "Neue Profile starten für Besteller und Application-Service-Account mit denselben Berechtigungen. Du kannst beide getrennt anpassen. Die Gruppen dienen nur der Übersicht; es werden keine Benutzergruppen angelegt. Gruppenaktionen ändern ausschließlich die angezeigten Berechtigungen.":
    "New profiles start with the same permissions for the requester and application service account. You can adjust them independently. Groups only organize this view; no user groups are created. Group actions change only the permissions shown.",
  "Aktuelle Zugangsprüfung nicht nachgewiesen":
    "Current access check is not established",
  "Letzte Zugangsprüfung betrifft eine andere Organisation":
    "Last access check concerns another organization",
  "Letzte Zugangsprüfung nicht erfolgreich":
    "Last access check was unsuccessful",
  "Plattform-Zugangsprofil aus gespeicherter Vorbereitung":
    "Platform credential profile from a saved preparation",
  "Rolle des Application-Service-Accounts": "Application service account role",
  "Berechtigungen des Application-Service-Accounts":
    "Application service account permissions",
  "Berechtigungen des Bestellers": "Requester permissions",
  "Wird beim Deployment im neuen Application-Projekt angelegt und erhält die unten festgelegten Berechtigungen.":
    "Is created in the new application project during deployment and receives the permissions defined below.",
  "Application-Service-Account": "Application service account",
  "Erhält beim Deployment die unten festgelegten Projektberechtigungen als einzelne Person.":
    "Receives the project permissions defined below as an individual during deployment.",
  "Zukünftiger Besteller": "Future requester",
  "Konfiguriert diese Vorlage. Seine Auswahl als Projekt-Owner ist optional.":
    "Configures this template. Selecting this user as project owner is optional.",
  "Angemeldeter Nutzer": "Signed-in user",
  "Führt das Deployment aus und kann als Owner des neuen Projekts hinterlegt werden.":
    "Runs the deployment and can be selected as owner of the new project.",
  "Plattform-Service-Account": "Platform service account",
  "Angezeigte abwählen": "Deselect shown",
  "Alle angezeigten auswählen": "Select all shown",
  "{{selected}} von {{total}} ausgewählt": "{{selected}} of {{total}} selected",
  "Keine passenden Berechtigungen.": "No matching permissions.",
  "Weitere Berechtigungen": "Other permissions",
  "Images, SSH-Schlüssel und Projektinformationen":
    "Images, SSH keys and project information",
  "Netzwerk und Security Groups": "Networking and security groups",
  "Volumes, Snapshots und Backups": "Volumes, snapshots and backups",
  "Virtuelle Maschinen": "Virtual machines",
  "Quelle für den initialen Projekt-Owner": "Initial project owner source",
  "Manuell eingeben / gespeicherten Wert behalten":
    "Enter manually / retain saved value",
  "Aktuell verifizierter STACKIT-Benutzer": "Currently verified STACKIT user",
  "Gespeichertes Zugangsprofil · Organisation geprüft":
    "Stored credential profile \u00b7 organization checked",
  "Gespeichertes Zugangsprofil · Organisation nicht geprüft":
    "Stored credential profile \u00b7 organization not checked",
  "Die Auswahl übernimmt nur die angezeigte E-Mail in den Entwurf. Sie erteilt keine Rechte, wechselt kein Ausführungsprofil und wird bei späteren Konto- oder Profiländerungen nicht automatisch angepasst. Manuelle Eingabe bleibt möglich.":
    "The selection copies only the displayed email into the draft. It grants no permissions, does not switch the execution profile and is not automatically updated when accounts or profiles change. Manual entry remains available.",

  "Diese Vorlage verwendet bisherige Rollenregeln. Explizite Rollen und Rollen-Kontextbindungen bleiben wirksam; native Owner-Standards gelten nur, soweit sie nicht überschrieben wurden. Eine neue Template-Version verändert bestehende Bestellungen nicht.":
    "This template uses legacy access rules. Explicit roles and role context bindings remain effective; native owner defaults apply only where they have not been overridden. A new template version does not change existing orders.",
  "Der Wechsel zeigt zuerst, welche Rollenregeln im Entwurf ersetzt werden. Erst deine ausdrückliche Bestätigung entfernt diese Regeln und setzt das neue Profil. Andere Einstellungen bleiben erhalten.":
    "The transition first previews the access rules that will be replaced in this draft. Only your explicit confirmation removes those rules and sets the new profile. Other settings are preserved.",
  "Wechsel zum Rechteprofil prüfen": "Review access profile transition",
  "Diese bestehenden Werte werden ausschließlich in diesem Template-Entwurf entfernt und durch das granulare Workload-Rechteprofil ersetzt:":
    "These existing values will be removed only in this template draft and replaced by the granular workload access profile:",
  "Eigene Rollen": "Custom roles",
  "Rolle der Workload-Automation": "Workload automation role",
  "Bisheriger initialer Projekt-Owner": "Previous initial project owner",
  "Rollen-Kontextbindung und Rollen-Parameterregel":
    "Role context binding and role parameter rule",
  "Es sind keine zusätzlichen Rollenregeln zu entfernen.":
    "There are no additional access rules to remove.",
  "Der zentrale initiale Projekt-Owner bleibt zunächst leer und muss vor Veröffentlichung bewusst gewählt werden. Speichern und eine neue Template-Version veröffentlichen sind separate Schritte. Bestehende Versionen, Bestellungen, Cloud-Rechte und States bleiben unverändert.":
    "The central initial project owner starts blank and must be deliberately selected before publication. Saving and publishing a new template version are separate steps. Existing versions, orders, cloud permissions and States remain unchanged.",
  "Die angezeigten Rollenregeln in diesem Entwurf ersetzen":
    "Replace the displayed access rules in this draft",
  "Entwurf auf neues Rechteprofil umstellen":
    "Switch draft to the new access profile",

  Bestellkontingent: "Order quota",
  "Reservierte Bestellungen: {{value0}} · Grenze: {{value1}}":
    "Reserved orders: {{value0}} \u00b7 Limit: {{value1}}",
  Unbegrenzt: "Unlimited",
  "Das Kontingent gilt für den gesamten Arbeitsbereich, nicht für einzelne Benutzer oder Cloud-Ressourcen. Bestellungen reservieren einen Platz. Archivierung gibt ihn frei, wenn noch kein Apply gestartet wurde oder ein erfolgreicher Destroy nachgewiesen ist. Archivierte fehlgeschlagene oder teilweise ausgeführte Applies zählen weiter.":
    "The quota covers the entire workspace, not individual users or cloud resources. Orders reserve a slot. Archiving releases it if no Apply has started or a successful Destroy is confirmed. Archived failed or partially completed Applies continue to count.",
  "Bestellkontingent verwalten": "Manage order quota",
  "Das Bestellkontingent konnte nicht gespeichert werden. Bitte neu laden und erneut prüfen.":
    "The order quota could not be saved. Reload and review it again.",
  "Unbegrenzte Bestellungen erlauben": "Allow unlimited orders",
  "Maximal reservierte Bestellungen (0–1000000)":
    "Maximum reserved orders (0\u20131000000)",
  "0 sperrt neue Bestellungen. Eine niedrigere Grenze verändert oder widerruft keine bestehende Bestellung; ihre weiteren Pläne und Applies bleiben möglich.":
    "0 blocks new orders. Lowering the limit does not change or revoke existing orders; their further Plans and Applies remain possible.",
  "Dieses Kontingent für neue Bestellungen bestätigen":
    "Confirm this quota for new orders",
  "Bestellkontingent speichern": "Save order quota",
  "Das Bestellkontingent dieses Arbeitsbereichs ist ausgeschöpft. Bestehende Bestellungen bleiben nutzbar. Bitte den Platform Owner kontaktieren.":
    "This workspace has reached its order quota. Existing orders remain usable. Contact the Platform Owner.",
  "Das Bestellkontingent wurde zwischenzeitlich geändert. Bitte neu laden und erneut prüfen.":
    "The order quota has changed. Reload and review it again.",

  "Du bist in dieser Vorlage selbst als zentraler Projekt-Owner festgelegt. Für granulare Bestellerrechte muss der Platform Owner eine andere zentrale Identität in einer neuen Template-Version auswählen. Es wurde kein Plan oder Apply gestartet.":
    "This template names you as the central project owner. For granular requester permissions, the Platform Owner must select a different central identity in a new template version. No Plan or Apply was started.",

  "Bestehendes Rechteverhalten: Die bestellende Person und die Automation erhalten Owner-Rechte. Eine neue Template-Version verändert bestehende Bestellungen nicht.":
    "Legacy access: the requester and automation receive owner rights. Publishing a new template version does not change existing orders.",
  "Vor dem Wechsel eigene Rollen, Rollenzuweisungen und die Rollen-Kontextbindung ausdrücklich entfernen. Bestehende veröffentlichte Versionen bleiben unverändert.":
    "Before switching, explicitly remove custom roles, role assignments and the role context binding. Existing published versions remain unchanged.",
  "Neues Rechteprofil konfigurieren": "Configure a new access profile",
  "Bestehendes Owner-Modell": "Legacy owner model",
  "Application-Rechteprofil": "Application access profile",
  "Granular: Workload-Betrieb (empfohlen)":
    "Granular: workload operations (recommended)",
  "Volle Projekt-Owner-Rechte": "Full project owner rights",
  "Das Profil wird mit der Template-Version festgeschrieben. Besteller können es nicht überschreiben. Geerbte oder anderweitig vergebene Rechte bleiben zusätzlich wirksam.":
    "The profile is fixed in the template version. Requesters cannot override it. Inherited or separately assigned permissions remain effective.",
  "Bewusste Kundenwahl: Besteller und Workload-Automation erhalten volle Owner-Rechte, einschließlich IAM und Projektverwaltung. Zentrale Vorgaben lassen sich gegenüber diesen Identitäten damit nicht unveränderlich erzwingen.":
    "Explicit customer choice: requesters and workload automation receive full owner rights, including IAM and project administration. Central policies cannot be made immutable against these identities.",
  "Initialer Projekt-Owner (zentraler Benutzer oder Service Account)":
    "Initial project owner (central user or service account)",
  "Muss vor Veröffentlichung feststehen und sich vom Besteller unterscheiden. Dieser zentrale Owner bleibt privilegiert; Bestellverantwortung und Cloud-Projektrechte sind getrennt.":
    "Required before publication and must differ from the requester. This central owner remains privileged; order responsibility and cloud project permissions are separate.",
  "Die geprüfte Workload-Auswahl umfasst VMs, Object Storage, Observability und Secrets Manager. IAM, Projektlöschung, zentrale Routing-Änderungen und privilegierte STACKIT-Service-Account-Verwaltung sind ausgeschlossen. Team und Automation lassen sich getrennt einschränken; volle Owner-Rechte bleiben eine Kundenwahl.":
    "The reviewed workload selection covers VMs, Object Storage, Observability and Secrets Manager. IAM, project deletion, central routing changes and privileged STACKIT service-account administration are excluded. Team and automation permissions can be restricted separately; full owner remains a customer choice.",
  "Live-Katalog verfügbar; nicht mehr gelistete Berechtigungen sind markiert und müssen geprüft werden.":
    "Live catalogue available; permissions no longer listed are marked for review.",
  "Statischer geprüfter Permission-Katalog vom 26.10.2026; kein Nachweis der effektiven Rechte eines Benutzers.":
    "Reviewed static permission catalogue from 2026-10-26; this does not prove a user’s effective permissions.",
  "Berechtigungen durchsuchen": "Search permissions",
  "Application-Team": "Application team",
  "Workload-Automation": "Workload automation",
  "Im Live-Katalog nicht vorhanden": "Missing from the live catalogue",
  "Ein Rechteprofil kann nicht mit zusätzlichen Rollen oder einer eigenen Rollen-Kontextbindung kombiniert werden.":
    "An access profile cannot be combined with additional roles or a separate role context binding.",
  "Für granulare Rechte muss der Platform Owner einen separaten initialen Projekt-Owner festlegen.":
    "For granular permissions, the Platform Owner must specify a separate initial project owner.",
  "Der initiale Projekt-Owner fehlt.": "The initial project owner is missing.",
  "Ein granulares Profil benötigt einen anderen initialen Projekt-Owner als die bestellende Person.":
    "A granular profile requires an initial project owner who differs from the requester.",
  "Dieses Rechteprofil benötigt eine neue Template-Version mit der aktuellen Runner-Quelle.":
    "This access profile requires a new template version using the current Runner source.",

  "Der unvollständige State-Eintrag dieses Zugangs wird ebenfalls entfernt. Andere State-Einträge bleiben erhalten.":
    "The incomplete State entry for this credential is also removed. Other State entries are retained.",
  "Diese Zugänge existieren ohne gespeichertes Geheimnis. Mit der Freigabe werden ausschließlich die folgenden Zugänge widerrufen. Ersatz wird erst durch einen neuen geprüften Plan und Apply erstellt.":
    "These credentials exist without a stored secret. Approval revokes only the following credentials. Replacements are created only by a newly reviewed Plan and Apply.",
  "Ich bestätige den gezielten Widerruf und das angezeigte Entfernen unvollständiger State-Einträge. Vollständig gespeicherte Zugänge bleiben erhalten.":
    "I confirm targeted revocation and the displayed removal of incomplete State entries. Fully stored credentials are retained.",
  "Geführte Application-Recovery": "Guided Application recovery",
  "Recovery angefordert": "Recovery requested",
  "Cloud-Abgleich läuft": "Cloud reconciliation running",
  "Recovery benötigt Klärung": "Recovery needs reconciliation",
  "Reparaturvorschlag bereit": "Repair proposal ready",
  "State-Reparatur läuft": "State repair running",
  "State-Reparatur abgeschlossen": "State repair completed",
  "Ergebnis der State-Reparatur prüfen":
    "Check the outcome of the state repair",
  "Das Ende des alten Runners ist nicht nachgewiesen.":
    "Termination of the previous runner has not been verified.",
  "Die alte Ausführungsberechtigung ist noch aktiv.":
    "The previous execution capability is still active.",
  "Der Checkpoint konnte nicht sicher gelesen werden.":
    "The checkpoint could not be read safely.",
  "Der Checkpoint hat sich geändert. Ein neuer Abgleich ist erforderlich.":
    "The checkpoint has changed. A new assessment is required.",
  "Der Checkpoint passt nicht eindeutig zu dieser Bestellung.":
    "The checkpoint does not unambiguously match this order.",
  "Der Cloud-Abgleich ist unvollständig. Fehlende Antworten gelten nicht als leere Ressourcenlisten.":
    "Cloud reconciliation is incomplete. Missing responses are not treated as empty resource lists.",
  "Das Cloud-Projekt passt nicht eindeutig zur gebundenen Bestellung.":
    "The cloud project does not unambiguously match the bound order.",
  "Mindestens eine Cloud-Ressource ist nicht eindeutig zuordenbar.":
    "At least one cloud resource cannot be assigned unambiguously.",
  "Diese Recovery enthält Ressourcen, für die noch keine geprüfte Übernahme verfügbar ist.":
    "This recovery includes resources for which verified adoption is not yet supported.",
  "Ein Schlüssel existiert ohne wiederherstellbares privates Material. Eine getrennte Entscheidung ist erforderlich.":
    "A key exists without recoverable private material. A separate decision is required.",
  "Die Vorschau würde vorhandene Ressourcen ändern, löschen oder ersetzen. Keine State-Reparatur freigegeben.":
    "The preview would update, delete or replace existing resources. State repair has not been authorized.",
  "Die gebundene Quellrevision passt nicht zum verfügbaren Recovery-Runner.":
    "The bound source revision does not match the available recovery runner.",
  "Der Reparaturvorschlag ist abgelaufen. Bitte einen neuen Abgleich anfordern.":
    "The repair proposal has expired. Request a new assessment.",
  "Der Abschluss ist unklar. Die State-Änderung wird nicht erneut ausgeführt.":
    "The outcome is uncertain. The state mutation will not be repeated.",
  "Die native Recovery-Prüfung ist fehlgeschlagen. Es wurde keine Infrastrukturänderung freigegeben.":
    "The native recovery check failed. No infrastructure change was authorized.",
  "Cloud-Ressourcen und Checkpoint werden abgeglichen. Ein Reparaturvorschlag wird zunächst in einer geschützten State-Kopie vorbereitet; ein Infrastruktur-Apply wird nicht gestartet.":
    "Cloud resources and the checkpoint are reconciled. A repair proposal is first prepared in a protected state copy; no infrastructure Apply is started.",
  "Recovery anfordern": "Request recovery",
  "Der zuständige Platform Owner kann den Cloud-Abgleich hier starten. Zugangsdaten oder State-Dateien müssen nicht weitergegeben werden.":
    "The responsible Platform Owner can start cloud reconciliation here. Credentials and state files do not need to be shared.",
  "Cloud-Abgleich starten": "Start cloud reconciliation",
  "Vorhandene Ressourcen erhalten": "Existing resources retained",
  "Im nächsten Plan noch anzulegen": "Still to be created in the next Plan",
  "Geprüfter State-SHA256": "Reviewed state SHA256",
  "Diese Vorschau ist kein freigegebener Apply-Plan. Der alte Plan wird nicht erneut verwendet.":
    "This preview is not an approved Apply plan. The old plan will not be reused.",
  "State-Reparatur freigeben": "Approve state repair",
  "Ich habe den Vorschlag geprüft. Die aufgeführten bestehenden Ressourcen dürfen in den State übernommen und ausschließlich die geprüfte verwaiste Sperre gelöst werden. Danach ist ein neuer Plan derselben Bestellung erforderlich; ein Apply wird nicht freigegeben.":
    "I have reviewed the proposal. The listed existing resources may be adopted into state and only the verified orphan lock may be released. A fresh Plan for the same order is then required; no Apply is authorized.",
  "Geprüfte State-Reparatur ausführen": "Execute reviewed state repair",
  "Die vorhandenen Ressourcen sind im State erfasst und die Sperre ist frei. Du kannst dieselbe Bestellung jetzt neu planen. Prüfe den neuen Plan vor einem Apply.":
    "The existing resources are recorded in state and the lock is free. You can now replan the same order. Review the new Plan before Apply.",
  "Neuen Recovery-Abgleich anfordern": "Request a new recovery assessment",
  "Recovery-Status aktualisieren": "Refresh recovery status",
  "Der Recovery-Prüfstand hat sich geändert. Bitte erneut laden und den Vorschlag neu prüfen.":
    "The recovery evidence has changed. Reload and review the proposal again.",
  "Die geführte State-Recovery ist für diesen Fall noch nicht verfügbar.":
    "Guided state recovery is not available for this case yet.",
  "Diese Recovery-Prüfung benötigt den zuständigen Platform Owner mit aktueller STACKIT-Anmeldung.":
    "This recovery assessment requires the responsible Platform Owner with a current STACKIT login.",
  "Das gebundene Zugangsprofil ist nicht mehr unverändert verfügbar. Bitte den Platform Owner informieren.":
    "The bound credential profile is no longer available unchanged. Inform the Platform Owner.",
  "Der Start des Recovery-Runners ist nicht eindeutig bestätigt. Bitte den Status prüfen; der Vorgang wird nicht erneut gestartet.":
    "Recovery runner startup has not been confirmed unambiguously. Check its status; the operation will not be started again.",
  "Der alte Runner ist noch aktiv oder sein Ende ist nicht nachgewiesen. Keine State-Reparatur möglich.":
    "The previous runner is still active or its termination has not been verified. State repair is blocked.",
  "Dieser Apply kann nicht sicher als unterbrochen erfasst werden. Operator-Abgleich erforderlich.":
    "This Apply cannot be recorded safely as interrupted. Operator reconciliation is required.",
  "Unterbrochenen Apply prüfen": "Check interrupted Apply",
  "Ist dieser Apply unerwartet stehen geblieben? Prüfe den Runner. Nur bei nachgewiesenem Runner-Ende wird der Apply als ungeklärt erfasst. Ressourcen, State und Sperre bleiben unverändert; ein neuer Plan oder Apply wird nicht freigegeben.":
    "Has this Apply unexpectedly stopped progressing? Check the runner. Only verified runner termination records the Apply as unresolved. Resources, state and lock remain unchanged; no new Plan or Apply is authorized.",
  "Der gestoppte Apply wurde als ungeklärt erfasst. Infrastruktur, State und Sperre sind damit nicht abgeglichen. Vor einem neuen Plan ist eine Operator-Prüfung erforderlich.":
    "The stopped Apply was recorded as unresolved. Infrastructure, state and lock have not been reconciled. Operator review is required before a new Plan.",
  "Dieser Plan kann nicht sicher abgeschlossen werden. Operator-Abgleich erforderlich.":
    "This Plan cannot be completed safely. Operator reconciliation is required.",
  "Der Runner ist noch aktiv oder sein Ende ist nicht nachgewiesen. Bitte später erneut prüfen.":
    "The runner is still active or its termination has not been verified. Check again later.",
  "Der Zustand des Runners konnte nicht eindeutig geprüft werden. Bitte später erneut prüfen.":
    "The runner status could not be verified. Check again later.",
  "Der gebundene Application-State konnte nicht sicher gelesen werden. Operator-Abgleich erforderlich.":
    "The bound Application state could not be read safely. Operator reconciliation is required.",
  "Unterbrochenen Plan abschließen": "Complete interrupted Plan",
  "Unterbrochenen Plan prüfen und abschließen":
    "Check and complete interrupted Plan",
  "Ist dieser Plan unerwartet stehen geblieben? Prüfe den Runner und die State-Sperre. Nur ein nachweislich beendeter Plan wird als fehlgeschlagen abgeschlossen. Danach ist ein neuer Plan derselben Bestellung möglich; ein Apply wird nicht gestartet.":
    "Has this Plan unexpectedly stopped progressing? Check the runner and state lock. Only a Plan whose runner is verified as stopped is completed as failed. A new Plan for the same order is then available; no Apply is started.",
  "Der beendete Plan wurde als fehlgeschlagen abgeschlossen. Du kannst dieselbe Bestellung jetzt neu planen. Prüfe den neuen Plan vor Apply.":
    "The stopped Plan was completed as failed. You can now replan the same order. Review the new Plan before Apply.",
  "Nach der Checkpoint-Prüfung ist ein neuer Plan erforderlich. Bitte dieselbe Bestellung neu planen und den neuen Plan prüfen.":
    "A new Plan is required after checkpoint review. Replan the same order and review the new Plan.",
  "Bei regulär gemeldetem Apply-Fehler prüft der Server den gespeicherten State für einen neuen Plan. Nur unklare Abschlüsse benötigen einen externen Operator-Abgleich.":
    "For a normally reported Apply failure, the server checks saved state for a new Plan. Only unresolved completion requires external operator reconciliation.",
  "Neuen Plan prüfen": "Review new Plan",
  "Der Runner hat das Ende des Apply-Befehls gemeldet. Der gebundene State ist lesbar und entsperrt; ein separater Recovery-State liegt nicht vor. Der neue Plan aktualisiert den Cloud-Zustand. Prüfe ihn vor einem erneuten Apply vollständig.":
    "The runner reported completion of the Apply command. The bound state is readable and unlocked; no separate recovery state exists. The new Plan refreshes cloud state. Review it fully before another Apply.",
  "Ich möchte dieselbe Bestellung mit dem vorhandenen State neu planen. Den neuen Plan prüfe ich vor Apply; ein Apply wird jetzt nicht gestartet oder freigegeben.":
    "I want to replan the same order using existing state. I will review the new Plan before Apply; no Apply is started or authorized now.",
  "Neuen Plan ermöglichen": "Enable new Plan",
  "Ein vorheriger Apply ist fehlgeschlagen. Prüfe in der Apply-Ansicht den Application-Checkpoint, um dieselbe Bestellung neu zu planen. Nur bei unklarem Abschluss ist ein Operator-Abgleich nötig.":
    "A previous Apply failed. In the Apply view, check the Application checkpoint to replan the same order. Only unresolved completion requires operator reconciliation.",
  "Der Checkpoint wurde geprüft. Ein neuer Plan derselben Bestellung ist möglich; der alte Plan bleibt für Apply gesperrt.":
    "The checkpoint was checked. A new Plan for the same order is available; the old Plan remains blocked for Apply.",

  "Der Checkpoint oder Prüfkontext hat sich geändert oder ist abgelaufen. Bitte erneut prüfen.":
    "The checkpoint or review context changed or expired. Check again.",
  "Dieser Apply ist noch nicht für einen neuen Plan freigebbar. Ausführung, Berechtigungen und Recovery-State müssen vom Platform Owner geprüft werden.":
    "This Apply cannot yet be cleared for a new Plan. The Platform Owner must review execution, permissions and recovery state.",
  "Der Application-State ist gesperrt. Keine Freigabe möglich; die Sperre wird nicht verändert.":
    "The Application state is locked. Clearance is unavailable; the lock is not changed.",
  "Der State passt nicht eindeutig zu dieser Bestellung oder enthält ersetzte Instanzen. Operator-Abgleich erforderlich.":
    "The state cannot be bound unambiguously to this order or contains deposed instances. Operator reconciliation is required.",
  "Der gebundene Application-State konnte nicht sicher gelesen werden. Bitte den Platform Owner kontaktieren.":
    "The bound Application state could not be read safely. Contact the Platform Owner.",
  "Neuen Plan nach Apply-Fehler ermöglichen":
    "Enable a new Plan after a failed Apply",
  "Application-Checkpoint prüfen": "Check Application checkpoint",
  "Runner-App": "Runner app",
  "Prüfung gültig bis": "Review valid until",
  "Externer Operator-Abgleich": "External operator reconciliation",
  "Ich habe extern geprüft, dass der angezeigte Runner keine Ausführung mehr ausführt und nicht erneut starten kann.":
    "I checked externally that the displayed runner has stopped executing and cannot restart execution.",
  "Ich habe Cloud-Ressourcen und Checkpoint abgeglichen; es gibt keine ungeklärten, nicht im State erfassten Ressourcen dieses Apply.":
    "I compared cloud resources with the checkpoint; this Apply has no unresolved resources missing from state.",

  "{{value0}} · Version {{value1}} veröffentlicht. Es wurde kein Plan oder Apply gestartet.":
    "{{value0}} · Version {{value1}} published. No Plan or Apply was started.",
  "Templates stammen aus der geöffneten Konfiguration. Plattformvertrag und State-Backend werden unabhängig davon geladen.":
    "Templates come from the open configuration. The platform contract and state backend are loaded separately.",
  "Die Auswahl benötigt einen aktuellen persönlichen STACKIT-Organisationsnachweis sowie einen abgeschlossenen Apply auf dem aktuellen, entsperrten State. Ein technischer Service-Account ersetzt den persönlichen Nachweis nicht.":
    "This list requires current personal STACKIT organization proof and a completed Apply matching the current unlocked state. A technical service account does not replace personal proof.",
  "Diese Template-Version enthält noch nicht unterstützte Dienste oder verwendet eine ältere Runner-Revision. Die Hinweise im Katalog zeigen die fehlenden Voraussetzungen.":
    "This template version contains unsupported services or uses an older Runner revision. The catalogue explains the missing prerequisites.",
  "Sandbox-Bestellungen sind noch nicht ausführbar.":
    "Sandbox orders are not executable yet.",
  "Namespace-Dienste benötigen einen gesonderten Kubernetes-Ausführungspfad und sind noch nicht bestellbar.":
    "Namespace services require a separate Kubernetes execution path and cannot be provisioned through this order yet.",
  "Diese ältere Template-Version unterstützt nur Public-Projekte mit lokalem Netz. Für Corporate-Projekte oder Public-Projekte ohne Netz eine neue Version mit der aktuellen Runner-Revision veröffentlichen.":
    "This older template version supports only Public projects with a local network. Publish a new version with the current Runner revision for Corporate projects or Public projects without a network.",
  "Der gewählte Observability-Tarif und seine Einstellungen passen nicht zusammen oder konnten nicht verifiziert werden. Prüfe Tarif und Aufbewahrung im Editor. Gespeicherte Werte bleiben erhalten.":
    "The selected Observability plan and its settings are incompatible or could not be verified. Check the plan and retention in the editor. Saved values are preserved.",
  "Der Observability-Vorschlag passt nicht zu den geprüften Tariffähigkeiten. Tarif und Aufbewahrung prüfen; vorhandene Werte bleiben erhalten.":
    "The Observability proposal is incompatible with the verified plan capabilities. Check the plan and retention; existing values are preserved.",
  "Bucket-Namensschema": "Bucket naming scheme",
  "Servicestandard des Tarifs": "Service plan default",
  "Vom gewählten Tarif nicht unterstützt. Vorhandene Werte werden beibehalten.":
    "Not supported by the selected plan. Existing values are preserved.",
  "Das Bucket-Namensschema muss project-id oder legacy sein.":
    "Bucket naming must be project-id or legacy.",
  "Der gewählte Observability-Tarif fehlt im aktuellen Katalog. Tarif prüfen; vorhandene Werte werden beibehalten.":
    "The selected Observability plan is missing from the current catalogue. Check the plan; existing values are preserved.",
  "Der gewählte Observability-Tarif unterstützt diese Aufbewahrungseinstellung nicht. Wert entfernen oder auf null setzen; Tarif nicht automatisch ändern.":
    "The selected Observability plan does not support this retention setting. Remove it or set it to null; do not change the plan automatically.",
  "Die Unterstützung dieser Aufbewahrungseinstellung ist weder live noch durch den geprüften Fallback bekannt. Vor Ausführung prüfen.":
    "Support for this retention setting is unknown from both live data and the reviewed fallback. Verify before execution.",
  "Tariffähigkeiten werden ganz oder teilweise anhand dokumentierter statischer Regeln geprüft; dies bestätigt keine aktuelle Verfügbarkeit im Zielprojekt.":
    "Plan capabilities are checked partly or entirely using documented static rules; this does not confirm current availability in the target project.",
  "Die Aufbewahrung muss eine ganze Zahl zwischen 1 und 30 Tagen sein (dokumentierter Servicegrenzwert).":
    "Retention must be a whole number between 1 and 30 days (documented service limit).",
  "Die Aufbewahrung muss eine ganze Zahl zwischen 1 und 780 Tagen sein (dokumentierter Servicegrenzwert).":
    "Retention must be a whole number between 1 and 780 days (documented service limit).",

  "OPNsense-Administrationszugang für Firewall-HA hinterlegen":
    "Store OPNsense administration credentials for firewall HA",
  "OPNsense-Benutzername": "OPNsense username",
  "OPNsense-Passwort": "OPNsense password",
  "OPNsense-Administrationszugang sicher hinterlegt":
    "OPNsense administration credentials stored securely",
  "Für die HA-Einrichtung benötigt der Runner den gültigen Administrationszugang beider Appliances. Dieser Zugang wird gemeinsam mit dem Service-Account geschützt gespeichert, nie wieder angezeigt und weder an den Assistant noch in Konfigurationsexporte übergeben. Das Hinterlegen ändert kein Appliance-Passwort.":
    "HA setup requires valid administration credentials for both appliances. These credentials are stored securely with the service account, never displayed again, and never passed to the Assistant or configuration exports. Storing them does not change an appliance password.",
  "Für Firewall-HA fehlt ein gebundener OPNsense-Administrationszugang. Erstelle unter Zugänge ein Profil mit Service-Account und OPNsense-Zugang und danach eine neue Vorbereitung und einen neuen Plan. Bestehende Nachweise bleiben erhalten.":
    "Firewall HA requires bound OPNsense administration credentials. Under Credentials, create a profile with the service account and OPNsense credentials, then create a new preparation and plan. Existing evidence is preserved.",
  "Eintrag entfernen": "Remove entry",
  "Die Vorbereitung verwendet einen anderen Accelerator-Stand als der installierte Runner. Erstelle eine neue Vorbereitung und bestätige dort den aktuellen Accelerator-Stand. Bestehende States und Nachweise bleiben erhalten.":
    "The preparation uses a different Accelerator revision than the installed Runner. Create a new preparation and confirm the current Accelerator revision. Existing states and evidence are preserved.",
  "Die Zielorganisation der Vorbereitung passt nicht zur gespeicherten Konfiguration. Prüfe die Organisationsauswahl und erstelle eine neue Vorbereitung.":
    "The preparation's target organization does not match the saved configuration. Check the organization selection and create a new preparation.",
  "Der aktuelle Accelerator-Stand ist für neue Vorbereitungen nicht freigegeben. Bitte die Runner-Konfiguration prüfen lassen.":
    "The current Accelerator revision is not enabled for new preparations. Ask an operator to check the Runner configuration.",
  "Ich bestätige: Diese Vorbereitung verwendet den aktuellen Accelerator-Stand für Plattformverträge. Plan und Apply bleiben getrennte Freigaben.":
    "I confirm: this preparation uses the current Accelerator revision for platform contracts. Plan and Apply remain separate approvals.",
  "Der installierte Runner benötigt diesen Accelerator-Stand. Ältere Vorbereitungen bleiben unverändert erhalten; erstelle dafür eine neue Vorbereitung.":
    "The installed Runner requires this Accelerator revision. Older preparations remain unchanged; create a new preparation.",
  "Zurück auf den nativen Standard.": "Restore the native default.",
  "Vollständiger Ersatz; ausgelassene Einträge werden entfernt.":
    "Complete replacement; omitted entries are removed.",
  "Die Modellantwort hat Angaben vorausgesetzt, die durch deine Aussagen nicht bestätigt sind. Bitte nenne die gewünschte Änderung konkret oder nutze den Editor.":
    "The model assumed details not confirmed by your statements. Specify the change explicitly or use the editor.",
  "Der Modellvorschlag passt nicht zu den unterstützten Feldern oder ihren Abhängigkeiten. Bitte ändere die betroffenen Felder im Editor oder frage nach den unterstützten Einstellungen.":
    "The proposed change does not match the supported fields or their dependencies. Edit the affected fields in the editor or ask which settings are supported.",
  "Das Modell hat keine gültige strukturierte Antwort geliefert. Du kannst die Anfrage erneut senden oder im Editor weiterarbeiten.":
    "The model did not return a valid structured response. Send the request again or continue in the editor.",
  "Die Modellantwort wurde wegen ihrer Länge abgeschnitten. Bitte frage nach einer einzelnen Komponente oder weniger Änderungen gleichzeitig.":
    "The model response was cut off because of its length. Ask about one component or fewer changes at a time.",
  "Die Verbindung zur Modellantwort wurde unterbrochen. Bitte sende die Anfrage erneut.":
    "The connection to the model response was interrupted. Send the request again.",
  "Der Chatdienst hat nicht rechtzeitig geantwortet. Bitte sende die Anfrage erneut.":
    "The chat service did not respond in time. Send the request again.",
  "Der Chatdienst ist ausgelastet. Bitte versuche es später erneut.":
    "The chat service is busy. Try again later.",
  "Der Chatdienst kann sich nicht beim Modelldienst anmelden. Die Betreiber müssen den Dienstzugang prüfen; du kannst im Editor weiterarbeiten.":
    "The chat service cannot authenticate with the model service. Operators must check the service credentials; you can continue in the editor.",
  "Der Chatdienst ist derzeit nicht verfügbar. Bitte versuche es später erneut oder arbeite im Editor weiter.":
    "The chat service is currently unavailable. Try again later or continue in the editor.",
  "Es wurde nichts geändert. Deine Nachricht und Antwortauswahl bleiben erhalten.":
    "Nothing was changed. Your message and answer selections are preserved.",
  "Diagnosekennung: {{requestId}}": "Diagnostic reference: {{requestId}}",
  "Antwort senden": "Send answer",
  "Die Antwort ist zu lang. Bitte kürze deine Nachricht oder beantworte weniger Fragen gemeinsam.":
    "The answer is too long. Shorten your message or answer fewer questions together.",
  "Du hast ungespeicherte Editoränderungen. Chat und Vorschläge arbeiten mit deinem lokalen Entwurf. Speichern bleibt ein separater Schritt.":
    "You have unsaved editor changes. Chat and proposals use your local draft. Saving remains a separate step.",
  "Speichere den Entwurf zuerst, damit der Chat mit einer gespeicherten Konfigurationsrevision arbeiten kann.":
    "Save the draft first so the chat can work with a saved configuration revision.",
  "Zum Speichern": "Go to save",
  "Der Vorschlag basiert auf einem älteren Stand. Bei der Übernahme werden die aktuellen Werte geprüft; nur tatsächliche Konflikte benötigen deine Bestätigung.":
    "The proposal is based on an older revision. Acceptance checks current values; only actual conflicts require confirmation.",
  Ausgangswert: "Original value",
  "Nicht mehr verfügbar": "No longer available",
  "Vorschläge werden nur in den lokalen Entwurf übernommen. Erst „Konfiguration speichern“ speichert die Änderungen. Keine Cloud-Ausführung.":
    "Proposals are applied only to the local draft. Only “Save configuration” persists changes. No cloud execution.",
  "Ausgewählte Vorschläge sind im lokalen Entwurf übernommen. Noch nicht gespeichert.":
    "Selected proposals have been applied to the local draft. Not saved yet.",
  "Zwischenzeitliche Änderungen prüfen": "Review intervening changes",
  "Einige Ausgangswerte wurden inzwischen geändert. Möchtest du die folgenden Werte trotzdem in deinen lokalen Entwurf übernehmen? Es wird noch nichts gespeichert.":
    "Some original values have changed. Apply the following values to your local draft anyway? Nothing will be saved yet.",
  "Die gespeicherte Revision hat sich erneut geändert. Bitte prüfe den aktuellen Abgleich und bestätige nochmals.":
    "The saved revision has changed again. Review the updated comparison and confirm again.",
  "Deine manuelle Editoränderung überschreibt eine zwischenzeitlich gespeicherte Änderung. Inhalte geschützter Felder werden hier nicht angezeigt.":
    "Your manual editor change overwrites an intervening saved change. Protected field contents are not shown here.",
  "Aktuell: {{value0}}": "Current: {{value0}}",
  "Vorschlag: {{value0}}": "Proposal: {{value0}}",
  "Der ursprüngliche Ausgangswert dieses älteren Vorschlags ist nicht mehr verfügbar. Bitte prüfe die Werte ausdrücklich.":
    "The original value of this older proposal is no longer available. Review the values explicitly.",
  "Trotzdem in Entwurf übernehmen": "Apply to draft anyway",
  Entwicklerlogin: "Developer login",
  Entwicklungsmodus: "Development mode",
  Benutzername: "Username",
  Passwort: "Password",
  "Benutzername oder Passwort ist falsch.": "Incorrect username or password.",
  "Zu viele Anmeldeversuche. Bitte in 15 Minuten erneut versuchen.":
    "Too many login attempts. Please try again in 15 minutes.",
  "Nur Ubuntu-Entwicklung: kein verifizierter STACKIT-Benutzer. Service Account separat hinterlegen; Cloud-Ausführungen benötigen weiterhin eine ausdrückliche Freigabe.":
    "Ubuntu development only: not a verified STACKIT user. Store a service account separately; cloud executions still require explicit authorization.",
  Nachweisstand: "Evidence observed at",
  "Gespeicherte Laufphase": "Recorded execution phase",
  "Kein Dispatch gespeichert": "No dispatch recorded",
  "Runner-Start unklar": "Runner start unresolved",
  "Kein Abschluss gespeichert": "No completion recorded",
  "Abschlussmeldung fehlt": "Completion report missing",
  "Fehlgeschlagener Lauf gespeichert": "Failed execution recorded",
  "Recovery-State gespeichert": "Recovery state recorded",
  "Abschlussbericht gespeichert": "Completion report recorded",
  "Runner-ID": "Runner ID",
  "Job-Freigabe": "Job grant",
  "Zeitfenster noch offen": "Time window not expired",
  "Zeitfenster abgelaufen": "Time window expired",
  Widerrufen: "Revoked",
  "Runner-Ticket": "Runner ticket",
  "Nicht ausgestellt": "Not issued",
  "Ticket erstmals verwendet": "Ticket first used at",
  Ausführungsdelegation: "Execution delegation",
  "Nicht verwendet": "Not used",
  "Kein Widerruf gespeichert": "No revocation recorded",
  "Runner-Stillstand": "Runner stopped",
  "Credential-Widerruf": "Credential revocation",
  "Cloud-Abgleich": "Cloud reconciliation",
  Ausführungsfreigabe: "Execution authorization",
  "Nicht nachgewiesen": "Not established",
  "Nicht erteilt": "Not granted",
  "Ticket-Ablauf belegt keinen Runner-Stillstand oder Credential-Widerruf.":
    "Ticket expiry does not establish runner shutdown or credential revocation.",
  "Angenommene Reports": "Accepted reports",
  "Keine Reports gespeichert": "No reports recorded",
  Artefakt: "Artifact",
  Ausgabe: "Output",
  "Recovery-Prüfung": "Recovery review",
  "Prüfkontext laden": "Load review context",
  "Der Prüfstand hat sich geändert. Bitte den Prüfkontext neu laden.":
    "The review snapshot changed. Reload the review context.",
  "Die Recovery-Prüfung ist derzeit nicht verfügbar.":
    "The recovery review is currently unavailable.",
  "Laufstatus und Ausführungssperren bleiben unverändert.":
    "Execution status and execution blocks remain unchanged.",
  "Prüfbeleg gespeichert": "Review receipt recorded",
  "Geprüft von": "Reviewed by",
  "Ich bestätige die Prüfung dieses gebundenen Diagnose-Stands, nicht den Erfolg der Ausführung.":
    "I confirm reviewing this bound diagnosis snapshot, not execution success.",
  "Prüfung protokollieren": "Record review",
  "Dieser Lauf kann noch nicht geprüft werden.":
    "This execution cannot be reviewed yet.",
  Abgleichdiagnose: "Reconciliation diagnosis",
  "Abgleichdiagnose laden": "Load reconciliation diagnosis",
  "Diagnose wird geladen": "Loading diagnosis",
  "Die Abgleichdiagnose ist derzeit nicht verfügbar.":
    "The reconciliation diagnosis is currently unavailable.",
  "Noch nicht an einen Runner übergeben": "Not yet dispatched to a runner",
  "Gespeicherter Laufstatus: in Bearbeitung":
    "Recorded execution status: in progress",
  "Abschlussmeldung gespeichert": "Completion report recorded",
  "Operator-Abgleich erforderlich": "Operator reconciliation required",
  "State-Wiederherstellung muss geprüft werden":
    "State recovery requires review",
  "Runner-Lebendigkeit und Cloud-Zustand nicht geprüft.":
    "Runner liveness and cloud state have not been checked.",
  "Runner-Paket": "Runner package",
  Quellrevision: "Source revision",
  "Bindungs-Hash": "Binding hash",
  "Angenommene Nachweise": "Accepted evidence",
  Planartefakt: "Plan artifact",
  "Recovery-State": "Recovery state",
  "Erfasst am": "Recorded at",
  "Keine angenommenen Nachweise gespeichert.": "No accepted evidence recorded.",
  Destroy: "Destroy",
  Drift: "Drift",
  "Destroy-Plan": "Destroy plan",
  "Destroy-Plan erstellen": "Create destroy plan",
  "Destroy anzeigen": "Show destroy",
  "Nur abgeschlossene fehlgeschlagene Bereitstellungen oder erfolgreich gelöschte Application Landing Zones können archiviert werden.":
    "Only completed failed deployments or successfully destroyed Application Landing Zones can be archived.",
  "Diese Bestellung archivieren? Cloud-Ressourcen, State und Ausführungshistorie bleiben erhalten. Die Bestellung verschwindet aus der aktiven Liste.":
    "Archive this order? Cloud resources, state and execution history are retained. The order disappears from the active list.",
  "Drift-Prüfung": "Drift check",
  "Drift prüfen": "Check drift",
  "Zu löschende Ressourcen": "Resources to delete",
  "Cloud → Soll-Konfiguration": "Cloud → Desired configuration",
  "State → Cloud": "State → Cloud",
  "Fehlt in der Cloud": "Missing in the cloud",
  "Geändert in der Cloud": "Changed in the cloud",
  "Abweichungen zwischen gespeichertem State und Cloud":
    "Differences between stored state and cloud",
  "Prüfumfang: Ressourcen dieses Application-States. Nicht erfasste Cloud-Ressourcen sind nicht enthalten.":
    "Scope: resources tracked in this application state. Untracked cloud resources are not included.",
  "Ich bestätige das Löschen der Ressourcen dieser Application Landing Zone.":
    "I confirm deleting the resources of this Application Landing Zone.",
  "Application Landing Zone löschen": "Delete Application Landing Zone",
  "Application Landing Zone wird gelöscht": "Deleting Application Landing Zone",
  "Application Landing Zone gelöscht": "Application Landing Zone deleted",
  "Application-Destroy: Abschluss prüfen":
    "Application destroy: Review completion",
  "Application-Destroy fehlgeschlagen": "Application destroy failed",
  "Destroy und Drift sind auf diesem Server nicht aktiviert.":
    "Destroy and drift are not enabled on this server.",
  "Eine Drift-Prüfung kann nicht angewendet werden.":
    "A drift check cannot be applied.",
  "Der Destroy-Plan enthält andere Aktionen als Löschungen und kann nicht ausgeführt werden.":
    "The destroy plan includes non-delete actions and cannot be executed.",
  "Bitte das Löschen für diese Application Landing Zone ausdrücklich bestätigen.":
    "Explicitly confirm deletion for this Application Landing Zone.",
  "Die Löschbestätigung passt nicht zu diesem Plan.":
    "The deletion confirmation does not match this plan.",
  Bestellung: "Order",
  Bestelldatum: "Order date",
  "Bestell-ID": "Order ID",
  Freigabe: "Approval",
  Ausführung: "Execution",
  Aktionen: "Actions",
  "Status nicht verfügbar": "Status unavailable",
  "Status wird geladen": "Loading status",
  "Noch keine Ausführung": "No execution yet",
  Vorbereitet: "Prepared",
  Reserviert: "Reserved",
  Startet: "Starting",
  Läuft: "Running",
  Erfolgreich: "Succeeded",
  Fehlgeschlagen: "Failed",
  "Fehlgeschlagen · State prüfen": "Failed · Review state",
  "Abschluss prüfen": "Review completion",
  "Die Ausführung ist beendet, aber ihre Abschlussmeldung fehlt. Historische Logs konnten nicht wiederhergestellt werden.":
    "Execution has stopped, but its completion report is missing. Historical logs could not be recovered.",
  "Application-Apply: Abschluss prüfen": "Application apply: Review completion",
  "Apply-Job": "Apply job",
  Ausführungslogs: "Execution logs",
  "Ausführungslogs aktualisieren": "Refresh execution logs",
  "Die Ausführungslogs sind derzeit nicht verfügbar.":
    "Execution logs are currently unavailable.",
  "Noch keine Ausführungslogs verfügbar.": "No execution logs available yet.",
  "Die Ausführungslogs wurden gekürzt.": "Execution logs were truncated.",
  Bestellablauf: "Order workflow",
  Ausführungsdetails: "Execution details",
  Bereitstellungsfortschritt: "Deployment progress",
  Bereitstellung: "Deployment",
  "Noch kein Apply gestartet": "No apply started yet",
  "Zum Plan": "Go to plan",
  "Apply anzeigen": "Show apply",
  "Bestellung archivieren": "Archive order",
  "Bestellung archiviert.": "Order archived.",
  "Nur abgeschlossene fehlgeschlagene Bereitstellungen können archiviert werden.":
    "Only completed failed deployments can be archived.",
  "Fehlgeschlagene Bestellung archivieren? Cloud-Ressourcen, State und Ausführungshistorie bleiben erhalten. Die Bestellung verschwindet aus der aktiven Liste.":
    "Archive failed order? Cloud resources, state and execution history are retained. The order disappears from the active list.",
  "Es können bereits Cloud-Ressourcen angelegt worden sein. State und Ressourcen müssen vor einem weiteren Apply geklärt werden. Archivieren löscht keine Cloud-Ressourcen.":
    "Cloud resources may already have been created. State and resources must be reconciled before another apply. Archiving does not delete cloud resources.",
  "Bestellung gespeichert. Der Planstart wurde nicht bestätigt. Prüfe den Planstatus in dieser Bestellung.":
    "Order saved. The plan start could not be confirmed. Check the plan status in this order.",
  "Bestellung gespeichert. Cloud-Plan gestartet.":
    "Order saved. Cloud plan started.",
  "Application Landing Zone wird erstellt": "Creating Application Landing Zone",
  "Application Landing Zone erstellt": "Application Landing Zone created",
  "Application Landing Zone erstellen": "Create Application Landing Zone",
  "Application-Apply fehlgeschlagen": "Application apply failed",
  "Geplante Ressourcen": "Planned resources",
  "Ressourcen-Vorschau aktualisieren": "Refresh resource preview",
  "Die Ressourcen-Vorschau konnte nicht geladen werden.":
    "The resource preview could not be loaded.",
  "Sensibler Wert": "Sensitive value",
  "Erst nach Apply bekannt": "Known after apply",
  "Dieser Plan ist bereits verwendet oder nicht mehr ausführbar.":
    "This plan has already been used or is no longer executable.",
  "Dieser Plan ist nicht mehr ausführbar. Bitte einen neuen Cloud-Plan starten.":
    "This plan is no longer executable. Start a new cloud plan.",
  "Das Runner-Paket passt nicht mehr zum gespeicherten Plan. Bitte einen neuen Cloud-Plan starten.":
    "The runner package no longer matches the saved plan. Start a new cloud plan.",
  "Die gespeicherte Plan-Datei passt nicht zur geprüften Bestellung.":
    "The saved plan file does not match the verified order.",
  "Application-Apply ist auf diesem Server nicht aktiviert.":
    "Application apply is not enabled on this server.",
  "Die Ressourcen-Vorschau ist auf diesem Server nicht verfügbar.":
    "The resource preview is not available on this server.",
  Projektberechtigung: "Project permission",
  Projektrolle: "Project role",
  "Service-Account-Schlüssel": "Service account key",
  "Object-Storage-Bucket": "Object storage bucket",
  "Object-Storage-Zugangsgruppe": "Object storage credential group",
  "Object-Storage-Zugang": "Object storage credential",
  Plattformbindung: "Platform binding",
  Schlüsselrotation: "Key rotation",
  name: "Name",
  description: "Description",
  region: "Region",
  project_id: "Project ID",
  ipv4_cidr: "IPv4 CIDR",
  "Die Plattform-Ausführungsberechtigung ist nicht mehr gültig. Bitte den Platform Owner kontaktieren.":
    "The platform execution permission is no longer valid. Contact the platform owner.",
  "Für diesen Plattformvertrag ist bereits ein anderes State Backend hinterlegt. Die bestehende Ausführungsberechtigung muss zuerst widerrufen werden.":
    "This platform contract already has a different state backend. Revoke the existing execution permission first.",
  "Die Plattform-Ausführung ist noch nicht eingerichtet. Bitte den Platform Owner kontaktieren.":
    "Platform execution has not been configured. Contact the platform owner.",
  "State Backends konnten nicht geladen werden.":
    "State backends could not be loaded.",
  "Ausführungsberechtigung widerrufen? Weitere Runner-Zugriffe werden gesperrt.":
    "Revoke execution permission? Further runner access will be blocked.",
  "Plattform-Ausführung eingerichtet.": "Platform execution configured.",
  "Ausführungsberechtigung widerrufen.": "Execution permission revoked.",
  "Plattform-Ausführung konnte nicht geändert werden.":
    "Platform execution could not be changed.",
  "Plattform-Ausführung": "Platform execution",
  "Plattformvertrag für Ausführung": "Platform contract for execution",
  "Plattformvertrag wählen": "Select platform contract",
  "State-Backend für Applications": "State backend for applications",
  "Ausführungsberechtigung widerrufen": "Revoke execution permission",
  "Ausführung einrichten": "Configure execution",
  "Diese Bestellung wurde gelöscht. Bitte die Bestellungen aktualisieren.":
    "This order was deleted. Refresh the orders.",
  "Diese Bestellung kann nicht gelöscht werden, weil ihre Ausführung bereits begonnen hat.":
    "This order cannot be deleted because its execution has already started.",
  "Bestellungen können auf diesem Server noch nicht gelöscht werden.":
    "Orders cannot be deleted on this server yet.",
  "Diese Bestellung löschen? Es werden keine Cloud-Ressourcen gelöscht.":
    "Delete this order? No cloud resources will be deleted.",
  "Bestellung gelöscht.": "Order deleted.",
  "Bestellung konnte nicht gelöscht werden.": "The order could not be deleted.",
  "Bestellung löschen": "Delete order",
  "Freigegebene Runner-Revision": "Approved runner revision",
  "Der STACKIT-Nachweis für diesen Plan ist abgelaufen. Bitte erneut mit STACKIT anmelden.":
    "The STACKIT proof for this plan expired. Sign in with STACKIT again.",
  "Application-Plan": "Application plan",
  "Der Application-Plan-Runner ist nicht aktiviert.":
    "The Application plan runner is not enabled.",
  "Der Application-Plan konnte nicht gestartet werden.":
    "The Application plan could not be started.",
  "Application-Plan-Jobs sind auf diesem Server nicht verfügbar.":
    "Application plan jobs are not available on this server.",
  "Für diesen Plan ist bereits ein anderes State-Backend freigegeben.":
    "A different state backend has already been approved for this plan.",
  "Für diese Bestellung läuft bereits ein Plan oder eine Klärung ist erforderlich.":
    "A plan is already running for this order or reconciliation is required.",
  "Diese Plan-Freigabe wurde bereits verwendet. Bitte den Status aktualisieren.":
    "This plan approval has already been used. Refresh the status.",
  "Die Plan-Freigabe ist nicht mehr gültig. Bitte einen neuen Plan vorbereiten.":
    "The plan approval is no longer valid. Prepare a new plan.",
  "Der Planstatus konnte nicht geladen werden.":
    "The plan status could not be loaded.",
  "Planstatus aktualisieren": "Refresh plan status",
  "Plan vorbereiten": "Prepare plan",
  "Plan-Vorbereitung bestätigen": "Confirm plan preparation",
  "Noch kein Plan vorbereitet": "No plan prepared yet",
  "Plan vorbereitet": "Plan prepared",
  "Plan reserviert": "Plan reserved",
  "Plan startet": "Plan starting",
  "Backend wird initialisiert": "Initializing backend",
  "Terraform wird validiert": "Validating Terraform",
  "Cloud-Plan läuft": "Cloud plan running",
  "Cloud-Plan erfolgreich": "Cloud plan succeeded",
  "Cloud-Plan fehlgeschlagen": "Cloud plan failed",
  "Planstatus muss geklärt werden": "Plan status requires reconciliation",
  "Plan-Job": "Plan job",
  "Erstellt am": "Created at",
  "Freigabe gültig bis": "Approval valid until",
  "Technische Plan-Freigabe ausstehend": "Technical plan approval pending",
  "State-Backend freigeben": "Approve state backend",
  "State-Backend wählen": "Choose state backend",
  "State-Backend-Freigabe bestätigen": "Confirm state backend approval",
  "Cloud-Plan": "Cloud plan",
  "Cloud-Plan bestätigen": "Confirm cloud plan",
  "Cloud-Plan starten": "Start cloud plan",
  "Destruktive Änderungen": "Destructive changes",
  "Application-Apply ist noch nicht verfügbar.":
    "Application Apply is not available yet.",
  "Neuen Plan vorbereiten": "Prepare a new plan",
  "Planstatus in den Details": "Plan status in details",
  "Plan-Zusammenfassung in den Details": "Plan summary in details",
  Gruppenverwaltung: "Group management",
  Gruppenmitglieder: "Group members",
  "Gruppe löschen": "Delete group",
  "Gruppe gelöscht.": "Group deleted.",
  "Diese Gruppe löschen? Ihre Mitglieder bleiben im Arbeitsbereich.":
    "Delete this group? Its members remain in the workspace.",
  "Dieser Gruppe sind noch Templates zugeordnet. Entferne zuerst deren Gruppenfreigaben.":
    "Templates are still assigned to this group. Remove their group access first.",
  "Du darfst die Gruppen dieses Arbeitsbereichs nicht verwalten.":
    "You cannot manage groups in this workspace.",
  "Die Sitzung wurde geändert. Lade die Seite neu.":
    "The session changed. Reload the page.",
  "Bitte prüfe Gruppenname und Mitglieder.":
    "Check the group name and members.",
  "Die Gruppenänderung konnte nicht ausgeführt werden.":
    "The group change could not be completed.",
  "Die Gruppenverwaltung ist derzeit nicht verfügbar.":
    "Group management is currently unavailable.",
  "Benutzerverwaltung wird geladen …": "Loading user management …",
  "Erfolgreicher Plattform-Apply": "Successful platform Apply",
  "Apply-Lauf wählen": "Choose Apply run",
  "Application-Gruppen": "Application groups",
  Gruppenname: "Group name",
  "Gruppe anlegen": "Create group",
  Gruppe: "Group",
  "Gruppe wählen": "Choose group",
  "Automatisch verwaltet": "Automatically managed",
  "Gruppenmitgliedschaften geprüft": "Group memberships reviewed",
  "Mitgliedschaften speichern": "Save memberships",
  "Für Gruppen freigeben": "Make available to groups",
  "Für keine Application Owner freigegeben":
    "Not available to any Application Owners",
  "Freigaben dieser Template-Version": "Access to this template version",
  "Template-Freigaben geprüft": "Template access reviewed",
  "Freigaben speichern": "Save access",
  "Gruppenänderung gespeichert.": "Group change saved.",
  "Gruppenänderung fehlgeschlagen.": "Group change failed.",
  "Der S3-State stimmt nicht mit dem Bootstrap-Checkpoint überein. Die Migration bleibt gesperrt; keinen erneuten Apply starten.":
    "The S3 state does not match the bootstrap checkpoint. Migration remains blocked; do not start another Apply.",
  "Die offene Backend-Migration ist diesem Apply nicht eindeutig zugeordnet. Ein gesonderter State-Abgleich ist erforderlich.":
    "The pending backend migration is not uniquely bound to this Apply. Separate state reconciliation is required.",
  "Der Bootstrap- oder S3-State konnte nicht als gültiger State gelesen werden. Die Migration bleibt gesperrt.":
    "The bootstrap or S3 state could not be read as a valid state. Migration remains blocked.",
  "Die Ressourcen im Bootstrap-Checkpoint konnten nicht sicher ausgewertet werden.":
    "The resources in the bootstrap checkpoint could not be safely inspected.",
  "Der Runner ist noch nicht nachweislich beendet. Warte kurz und prüfe erneut.":
    "The runner has not been confirmed stopped. Wait briefly and check again.",
  "Ich habe den S3-State geprüft und bestätige die erneute Planung mit diesem State. Bestehende Ressourcen bleiben erhalten.":
    "I have reviewed the S3 state and confirm replanning with this state. Existing resources remain in place.",
  "Für diesen Apply ist kein prüfbarer Bootstrap-Checkpoint verfügbar. Aktualisiere den Ausführungsstatus.":
    "No inspectable bootstrap checkpoint is available for this Apply. Refresh execution status.",
  "Die Checkpoint-Prüfung ist in dieser Umgebung nicht verfügbar.":
    "Checkpoint inspection is not available in this environment.",
  "Der gespeicherte S3-Zugang konnte nicht gelesen werden. Die Migration bleibt gesperrt.":
    "The stored S3 credentials could not be read. Migration remains blocked.",
  "Das zugeordnete S3-Backend ist nicht verfügbar. Die Migration bleibt gesperrt.":
    "The assigned S3 backend is unavailable. Migration remains blocked.",
  "Der Arbeitsbereich wurde geändert. Lade die Seite neu und prüfe den Checkpoint erneut.":
    "The workspace changed. Reload the page and inspect the checkpoint again.",
  "Der Server konnte die Checkpoint-Prüfung nicht abschließen. Der bestehende State bleibt gesichert.":
    "The server could not complete checkpoint inspection. The existing state remains retained.",
  "Die Checkpoint-Antwort konnte nicht sicher ausgewertet werden. Lade die Seite neu; keinen erneuten Apply starten.":
    "The checkpoint response could not be safely validated. Reload the page; do not start another Apply.",
  "Recovery-Abgleich": "Recovery reconciliation",
  "S3-Abgleich": "S3 verification",
  Übereinstimmend: "Matching",
  "S3-State-Serial": "S3 state serial",
  "Lineage erhalten": "Lineage preserved",
  "S3-Prüfstand": "S3 snapshot",
  "Backend-Migration bestätigen": "Confirm backend migration",
  "Ich habe den S3-Abgleich geprüft und bestätige die Umstellung auf diesen S3-State ohne erneuten Apply.":
    "I have reviewed the S3 verification and confirm switching to this S3 state without another Apply.",
  Ja: "Yes",
  Nein: "No",
  Vorhanden: "Available",
  "Nicht vorhanden": "Not available",
  Gesperrt: "Locked",
  "Apply-ID": "Apply ID",
  "Checkpoint prüfen": "Inspect checkpoint",
  "State-Version": "State version",
  "State-Serial": "State serial",
  "State-Lock": "State lock",
  Frei: "Free",
  "Offene Backend-Migration": "Pending backend migration",
  "Separater Recovery-State": "Separate recovery state",
  "Ersetzte Instanzen": "Deposed instances",
  "Der Checkpoint wurde geändert. Prüfe ihn erneut.":
    "The checkpoint changed. Inspect it again.",
  "Dieser Recovery-Fall benötigt einen gesonderten State-Abgleich.":
    "This recovery case requires a separate state reconciliation.",
  "Checkpoint-Prüfung oder Freigabe fehlgeschlagen.":
    "Checkpoint inspection or confirmation failed.",
  "Ich habe den Checkpoint geprüft und bestätige, dass der bestehende State unverändert erhalten bleibt.":
    "I have reviewed the checkpoint and confirm that the existing state will be retained unchanged.",
  "Erneute Planung freigeben": "Allow a new plan",
  "Neue Plans sind gesperrt, bis der fehlgeschlagene Apply und sein State geprüft und abgeglichen wurden.":
    "New plans are blocked until the failed apply and its state have been reviewed and reconciled.",
  "STACKIT-Organisationsnachweis": "STACKIT organization proof",
  "Configurator-Benutzer": "Configurator user",
  "STACKIT-E-Mail": "STACKIT email",
  "Noch kein STACKIT-Nachweis": "No STACKIT identity verified yet",
  "STACKIT-Nachweis abgelaufen": "STACKIT identity proof expired",
  "Der angemeldete STACKIT-Benutzer hat keinen Zugriff auf diese Organisation.":
    "The signed-in STACKIT user has no access to this organization.",
  "Die STACKIT-Berechtigungen dieses Benutzers konnten nicht gelesen werden.":
    "This user's STACKIT permissions could not be read.",
  "STACKIT hat eine unerwartete Berechtigungsantwort geliefert. Die Organisationsbindung bleibt gesperrt.":
    "STACKIT returned an unexpected permissions response. Organization binding remains blocked.",
  "STACKIT hat eine unerwartete Rollenantwort geliefert. Die Organisationsbindung bleibt gesperrt.":
    "STACKIT returned an unexpected roles response. Organization binding remains blocked.",
  "Der bestätigte STACKIT-Account gehört nicht zum angemeldeten Configurator-Benutzer. Bitte mit demselben Account bestätigen.":
    "The confirmed STACKIT account does not belong to the signed-in Configurator user. Confirm with the same account.",
  "Dieser STACKIT-Account gehört bereits zu einem anderen Configurator-Benutzer.":
    "This STACKIT account is already linked to another Configurator user.",
  "Der Arbeitsbereich wurde geändert. Lade die Seite neu und prüfe den Nachweis erneut.":
    "The workspace changed. Reload the page and check the proof again.",
  "Die Sitzung wurde geändert. Lade die Seite neu und prüfe den Nachweis erneut.":
    "The session changed. Reload the page and check the proof again.",
  "Der STACKIT-Nachweis ist abgelaufen. Bitte erneut prüfen.":
    "The STACKIT proof expired. Please check again.",
  "Die STACKIT-Bestätigung wurde abgelehnt. Bitte erneut prüfen.":
    "STACKIT confirmation was denied. Please check again.",
  "Nachweis prüfen": "Check proof",
  "Kein aktueller erfolgreicher Plattform-Apply verfügbar.":
    "No current successful platform Apply is available.",
  "Kein passendes Plattformziel für dieses Template.":
    "No compatible platform target for this template.",
  "STACKIT öffnen": "Open STACKIT",
  "Organisations-Owner-Rechte geprüft":
    "Organization owner permissions verified",
  "Organisationsbindung bestätigen": "Confirm organization binding",
  "Organisation verbinden": "Bind organization",
  "Der Organisationsnachweis konnte nicht geprüft werden.":
    "The organization proof could not be verified.",
  "Vollständige Organisations-Owner-Rechte sind nicht nachgewiesen.":
    "Full organization owner permissions have not been verified.",
  "Die Organisationsbindung wurde nicht bestätigt. Bitte den Nachweis erneut prüfen.":
    "The organization binding was not confirmed. Verify the proof again.",
  "Die Bereitstellungsrichtlinie dieser Bestellung stimmt nicht mit der veröffentlichten Version überein.":
    "The deployment policy of this order does not match the published version.",
  Bereitstellungsrichtlinie: "Deployment policy",
  "Direkte Bereitstellung": "Direct deployment",
  "Bereitstellung mit Freigabe": "Approval-required deployment",
  Archiv: "Archive",
  "Diese Template-Version wurde bereits bestellt und kann nicht gelöscht werden.":
    "This template version has already been ordered and cannot be deleted.",
  "Lege diese Template-Version vor dem Löschen still.":
    "Retire this template version before deleting it.",
  "{{value0}} · Version {{value1}} gelöscht.":
    "{{value0}} · Version {{value1}} deleted.",
  "Die Template-Version konnte nicht gelöscht werden.":
    "Could not delete the template version.",
  "Stillgelegte Template-Versionen sind für neue Bestellungen gesperrt. Bestehende Bestellungen bleiben erhalten.":
    "Retired template versions are blocked for new orders. Existing orders remain available.",
  "Keine stillgelegten Template-Versionen im Archiv.":
    "No retired template versions in the archive.",
  "Löschen entfernt diese Version aus dem Archiv. Der Veröffentlichungs- und Löschnachweis bleibt erhalten.":
    "Deletion removes this version from the archive. Publication and deletion evidence is retained.",
  "Diese unbenutzte Template-Version aus dem Archiv löschen":
    "Delete this unused template version from the archive",
  "Template-Version löschen": "Delete template version",
  "Diese Version kann nicht gelöscht werden, wenn sie bereits bestellt wurde. Auch gelöschte oder archivierte Bestellungen zählen als Verwendung.":
    "This version cannot be deleted once ordered. Deleted or archived orders also count as usage.",
  "Diese Template-Version wurde stillgelegt.":
    "This template version has been retired.",
  "Die Template-Version konnte nicht stillgelegt werden.":
    "The template version could not be retired.",
  "{{value0}} · Version {{value1}} stillgelegt.":
    "{{value0}} · Version {{value1}} retired.",
  " · Stillgelegt": " · Retired",
  Stillgelegt: "Retired",
  "Diese Template-Version für neue Bestellungen sperren":
    "Block this template version for new orders",
  "Version stilllegen": "Retire version",
  "{{value0}} (nicht freigegeben)": "{{value0}} (not allowed)",
  "{{value0}} (nicht im geladenen Katalog)":
    "{{value0}} (not in the loaded catalogue)",
  "{{value0}} Auswahlwerte": "{{value0}} choices",
  "nicht verfügbar; manuelle Eingabe bleibt möglich":
    "unavailable; manual input is still possible",
  "Eine bestehende Bereitstellung oder ein State-Backend benötigt den statefähigen Plan-Runner. Ein backendloser Erstplan ist gesperrt.":
    "An existing deployment or state backend requires the state-aware plan runner. Backend-free initial plans are blocked.",
  "Wähle eine veröffentlichte Template-Version. Eine Bestellung speichert einen Auftrag; Cloud-Ressourcen werden dabei nicht erzeugt.":
    "Select a published template version. Ordering saves a request; it does not create cloud resources.",
  ". Dies bestätigt keine Schreibrechte für Plan/Apply. Rechte können sich nach der Prüfung ändern.":
    ". This does not confirm write permissions for Plan/Apply. Permissions may change after verification.",
  "Lädt aktuelle Auswahlwerte mit deinem gespeicherten Zugang. Das Referenzprojekt wird für Git, Observability und IaaS verwendet; Optionen sind keine Zusage für Quoten oder Verfügbarkeit in später neu angelegten Projekten. Es werden keine Cloud-Ressourcen verändert.":
    "Loads current options using your saved credentials. The reference project is used for Git, Observability and IaaS; options do not guarantee quotas or availability in projects created later. No cloud resources are changed.",
  "Neue Standalone-Entwürfe markieren das Beispielprojekt ausdrücklich als Public (Korrektur für Accelerator-Issue #84). Organisations-ID und verantwortliche E-Mail-Adressen bitte durch eigene Angaben ersetzen. „Accelerator-Standard verwenden“ entfernt eine eigene Einstellung; es stellt nicht die Vorlage wieder her.":
    "New standalone drafts explicitly mark the example project as Public (correction for accelerator issue #84). Replace the organization ID and responsible email addresses with your own details. 'Use accelerator default' removes a custom setting; it does not restore the template.",
  "Stabile Zuordnung im Accelerator; Umbenennen ändert Ressourcenadressen.":
    "Stable identifier in the accelerator; renaming changes resource addresses.",
  "Diese vier Ordner strukturieren deine Organisation. Du kannst ihre Anzeigenamen ändern; die Zuordnung der Projekte bleibt erhalten. Auch leere Ordner werden angelegt.":
    "These four folders structure your organization. You can change their display names; project assignments are retained. Empty folders are also created.",
  "Alle Bedingungen müssen zutreffen. „aud“ bezeichnet die Zielgruppe des Tokens; „sub“ grenzt die zugelassene Pipeline ein. Jeder Wert wird exakt verglichen, ohne Platzhalter.":
    "All conditions must match. 'aud' identifies the token audience; 'sub' limits the allowed pipeline. Each value is matched exactly, without wildcards.",
  "für OpenTofu/Terraform. Änderungen bitte im Configurator vornehmen; manuelle tfvars-Änderungen werden nicht importiert.":
    "for OpenTofu/Terraform. Make changes in the configurator; manual tfvars changes are not imported.",
  "bei. Dies vergibt Configurator-Rollen; STACKIT-IAM-Berechtigungen werden nicht verändert.":
    "workspace. This assigns configurator roles; STACKIT IAM permissions are not changed.",
  "Als Platform Engineer definierst du hier Vorlagen für spätere Anwendungsprojekte. Application Owner wählen ein veröffentlichtes Application Landing Zone Template und geben bei der Bestellung den Projektnamen an; die verantwortliche Person muss aus ihrer verifizierten STACKIT-Identität kommen.":
    "As a Platform Engineer, define templates for future application projects here. Application Owners select a published Application Landing Zone Template and provide a project name when ordering; the responsible person must come from their verified STACKIT identity.",
  ". Dies ist keine Projektkennung; jedes spätere Projekt erhält eine eigene Identität.":
    ". This is not a project identifier; each future project receives its own identity.",
  "Du kannst Namespace-Dienste im Entwurf konfigurieren. Die Veröffentlichung und Bestellung solcher Vorlagen ist noch nicht verfügbar.":
    "You can configure namespace services in the draft. Publishing and ordering these templates is not available yet.",
  "Kleinbuchstaben, Ziffern und Bindestriche; innerhalb dieser Konfiguration eindeutig.":
    "Lowercase letters, digits and hyphens; unique within this configuration.",
  ". Änderungen an Kürzel oder Umgebung können bestehende Ressourcen umbenennen oder ersetzen.":
    ". Changes to the prefix or environment may rename or replace existing resources.",
  "Ein Wert pro Zeile; beim Verlassen des Felds übernehmen.":
    "One value per line; applied when leaving the field.",
  "Referenz auf das eigene Projektnetz dieser Instanz. Die Adresse steht erst bei der Bereitstellung fest. STACKIT Observability filtert öffentliche Quelladressen; die Zuordnung zum wirksamen Egress ist noch nicht qualifiziert. Veröffentlichung und Ausführung dieser Verknüpfung bleiben gesperrt.":
    "Reference to this instance's own project network. Its address is known only during deployment. STACKIT Observability filters public source addresses; assignment to the effective egress is not yet qualified. Publishing and execution of this binding remain blocked.",
  "Stage wird bei Anlage ausgewählt. Sie beeinflusst Ressourcennamen; spätere Änderungen benötigen einen gesondert geprüften Update-Vorgang.":
    "Stage is selected during creation. It affects resource names; later changes require a separately reviewed update operation.",
  "Das Gateway ist der STACKIT-Endpunkt. Beide Tunnel erhalten eine Verfügbarkeitszone; ihre öffentlichen Adressen stehen erst nach einer Bereitstellung fest.":
    "The gateway is the STACKIT endpoint. Both tunnels receive an availability zone; their public addresses are known only after deployment.",
  "Das Routingverfahren eines bestehenden Gateways kann nicht nachträglich geändert werden. Ein Wechsel erfordert den Ersatz des Gateways; vor einer späteren Ausführung muss der Plan auf diese Auswirkung geprüft werden.":
    "An existing gateway's routing method cannot be changed. Changing it requires replacing the gateway; review this impact in the plan before any later execution.",
  "Name zum Wiederfinden deines Entwurfs; wird nicht als Ressourcenname verwendet.":
    "Name to identify your draft; not used as a resource name.",
  Sprache: "Language",
  Arbeitsbereiche: "Workspaces",
  "Arbeitsbereich wechseln": "Switch workspace",
  Konfigurationen: "Configurations",
  Konfiguration: "Configuration",
  "Konfiguration auswählen": "Select configuration",
  Vorbereitung: "Preparation",
  Plan: "Plan",
  Apply: "Apply",
  Verlauf: "History",
  "Plan-Historie": "Plan history",
  "Apply-Historie": "Apply history",
  "Weiter zu Plan": "Continue to Plan",
  "Weiter zu Apply": "Continue to Apply",
  "Neuen Plan erstellen": "Create new plan",
  "Neue Vorbereitung": "New preparation",
  "Plattform planen": "Plan platform",
  "Plattform anwenden": "Apply platform",
  "Gespeicherte Vorbereitung": "Saved preparation",
  "Vorbereitung auswählen": "Select preparation",
  "Bitte auswählen": "Please select",
  "Nicht gespeichert": "Not saved",
  "· Nicht gespeichert": "· Not saved",
  gespeichert: "saved",
  ausstehend: "pending",
  "wird geprüft": "checking",
  angewendet: "applied",
  abgelaufen: "expired",
  abgeschlossen: "completed",
  Unbekannt: "Unknown",
  "Vorbereitung:": "Preparation:",
  "Plan:": "Plan:",
  "Apply:": "Apply:",
  "State-Backend ·": "State backend ·",
  Bereitstellungsstatus: "Deployment status",
  "Ausführungsstatus aktualisieren": "Refresh execution status",
  "Plan- und Apply-Ausführungen": "Plan and Apply runs",
  "Freigegebenen Plan anwenden": "Apply approved plan",
  Abgelaufen: "Expired",
  "Unbekannter Status": "Unknown status",
  Anlegen: "Create",
  Ändern: "Update",
  Ersetzen: "Replace",
  Löschen: "Delete",
  "Daten lesen": "Read data",
  "Geänderte Ausgaben": "Changed outputs",
  "Änderungen geplant – nichts angewendet.":
    "Changes planned. Nothing applied.",
  "Keine Änderungen geplant.": "No changes planned.",
  "Aktionszahlen des freigegebenen Plans.":
    "Action counts from the approved plan.",
  "OpenTofu prüft die neue SNA-ID und die Zuordnung des Runner-Projekts beim Apply. Bei einer Abweichung stoppt die Einrichtung vor dem Anlegen der Runner-VM.":
    "OpenTofu checks the new SNA ID and runner project membership during Apply. A mismatch stops setup before the runner VM is created.",
  "Plan prüfen und freigeben": "Review and approve plan",
  Zielorganisation: "Target organization",
  "Zielorganisation UUID bestätigen": "Confirm target organization UUID",
  "Änderungen und Zielorganisation geprüft":
    "Changes and target organization reviewed",
  "Löschungen und Ersetzungen ausdrücklich freigegeben":
    "Deletions and replacements explicitly approved",
  "Gültig bis": "Valid until",
  "Plan-Prüfsumme (SHA-256)": "Plan checksum (SHA-256)",
  "Sitzung abgelaufen. Bitte erneut anmelden und den Plan prüfen.":
    "Session expired. Sign in again and review the plan.",
  Brotkrumennavigation: "Breadcrumb navigation",
  Hauptnavigation: "Main navigation",
  Anwendungsnavigation: "Application navigation",
  Abmelden: "Sign out",
  Anmelden: "Sign in",
  "– importierter Wert": "– imported value",
  "· Aktiv": "· Active",
  "· Du": "· You",
  "· Mitglieder verwalten": "· Manage members",
  "· Mitgliederverwaltung": "· Member management",
  "· Revision": "· Revision",
  "· Standardregion": "· Default region",
  "· Version": "· Version",
  "· wird beim ersten Speichern angelegt": "· created on first save",
  "· Zielordner:": "· Target folder:",
  "* Pflichtfelder": "* Required fields",
  "+ Landing Zone hinzufügen": "+ Add landing zone",
  "+ Sandbox hinzufügen": "+ Add sandbox",
  "<Unternehmenskürzel>": "<company prefix>",
  "5-Minuten-Metriken aufbewahren (Tage)": "5-minute metric retention (days)",
  Abbrechen: "Cancel",
  "Abfrage-Zeitlimit": "Query timeout",
  Abfrageintervall: "Query interval",
  Abgebrochen: "Cancelled",
  Abgeschlossen: "Completed",
  "Abmelden fehlgeschlagen. Bitte erneut versuchen.":
    "Sign-out failed. Please try again.",
  "Accelerator auf GitHub ↗": "Accelerator on GitHub ↗",
  "Accelerator-Referenz": "Accelerator reference",
  "Accelerator-Revision": "Accelerator revision",
  "Accelerator-Standard": "Accelerator default",
  "Accelerator-Standard · Management-S3": "Accelerator default · Management S3",
  "Accelerator-Standard verwenden": "Use accelerator default",
  "Achtung: Dieser Plan löscht oder ersetzt Ressourcen. Daten können unwiederbringlich verloren gehen.":
    "Warning: this plan deletes or replaces resources. Data may be lost permanently.",
  "Adress- und Dienstgruppen": "Address and service groups",
  "Adressbereich offen": "Address range unspecified",
  "Adressbereiche (CIDR)": "Address ranges (CIDR)",
  "Adressübersetzung deaktivieren": "Disable address translation",
  Aktion: "Action",
  "Aktion bei nicht erreichbarem Partner": "Action when peer is unreachable",
  "Aktion beim Tunnelstart": "Tunnel startup action",
  "Aktion fehlgeschlagen.": "Action failed.",
  Aktiviert: "Enabled",
  Aktualisieren: "Refresh",
  Aktualisierungsintervall: "Refresh interval",
  "Aktuelle STACKIT-Produktoptionen sind derzeit nicht verfügbar.":
    "Current STACKIT product options are unavailable.",
  "Aktuellen Entwurf durch die gespeicherte Konfiguration ersetzen?":
    "Replace the current draft with the saved configuration?",
  "Aktuellen Entwurf speichern": "Save current draft",
  "Allgemeine Secret-Typen zulassen": "Allow generic secret types",
  "Als neue Kopie speichern": "Save as new copy",
  "Als neue Plattformkonfiguration übernehmen":
    "Use as new platform configuration",
  "Als Platform Engineer konfigurierst du zentrale Dienste und Application Landing Zone Templates. Konkrete Anwendungsprojekte entstehen später durch Bestellungen eines Application Owners.":
    "As a Platform Engineer, you configure shared services and Application Landing Zone Templates. Application projects are created later through orders placed by an Application Owner.",
  "Anderen OIDC-Aussteller konfigurieren": "Configure another OIDC issuer",
  "Änderung fehlgeschlagen.": "Change failed.",
  "Änderung gespeichert.": "Change saved.",
  "Änderungen angewendet": "Changes applied",
  "Änderungen übernimmt ein Platform Engineer mit Berechtigung zur Mitgliederverwaltung.":
    "Changes are made by a Platform Engineer authorized to manage members.",
  "Änderungen werden angewendet": "Applying changes",
  "anfordern. Dies ist kein GitHub-Passwort oder persönliches Zugriffstoken.":
    "request it. This is not a GitHub password or personal access token.",
  "Angaben bitte prüfen": "Please review the details",
  "Angewendete Plattform-Outputs und Zielordner geprüft":
    "Applied platform outputs and target folder reviewed",
  Anmeldecode: "Sign-in code",
  "Anmeldung derzeit nicht erreichbar.": "Sign-in is currently unavailable.",
  "Anmeldung erfolgreich · Organisation lesbar":
    "Signed in successfully · Organization readable",
  "Anmeldung erforderlich": "Sign-in required",
  "Anmeldung ist hier nicht eingerichtet.": "Sign-in is not configured here.",
  "Anmeldung konnte noch nicht abgebrochen werden.":
    "Sign-in could not yet be cancelled.",
  "Anmeldung und Organisationszugriff geprüft. Schreibrechte für ein Deployment sind damit noch nicht bestätigt.":
    "Sign-in and organization access verified. This does not yet confirm deployment write permissions.",
  Anzeigename: "Display name",
  "App-Zugriff auf Fork einrichten ↗": "Configure app access to fork ↗",
  "Application Landing Zone Template": "Application Landing Zone Template",
  "Application Landing Zone Template aus meinem Entwurf":
    "Application Landing Zone Template from my draft",
  "Application Landing Zone Template hinzufügen":
    "Add Application Landing Zone Template",
  "Application Landing Zone Template veröffentlichen":
    "Publish Application Landing Zone Template",
  "Application Landing Zone Template-Entwürfe":
    "Application Landing Zone Template drafts",
  "Application Landing Zone Template-Version":
    "Application Landing Zone Template version",
  "Application Landing Zone Templates": "Application Landing Zone Templates",
  "Application Landing Zones": "Application Landing Zones",
  "Für die aktuelle State-Version ist kein gültiger Plattformvertrag eines erfolgreichen Apply verfügbar. Es wurden keine State-Daten exportiert.":
    "No valid platform contract from a successful apply is available for the current state version. No state data was exported.",
  "Der aktuelle State konnte nicht sicher gelesen werden. Prüfe den Backend-Zugang und ausstehende Wiederherstellungsschritte. Es wurden keine State-Daten exportiert.":
    "The current state could not be read safely. Check backend access and outstanding recovery steps. No state data was exported.",
  Katalog: "Catalogue",
  Veröffentlichung: "Publication",
  Plattformanbindung: "Platform binding",
  Gruppen: "Groups",
  Kompatibilitätsimport: "Compatibility import",
  "Template-Entwürfe": "Template drafts",
  "Application Landing Zones werden geladen.":
    "Loading Application Landing Zones.",
  "Application Owner": "Application Owner",
  applicationPlatformContract: "applicationPlatformContract",
  "Apply abgeschlossen": "Apply completed",
  "Apply abgeschlossen. Cloud-Ressourcen wurden gemäß dem freigegebenen Plan verarbeitet.":
    "Apply completed. Cloud resources were processed according to the approved plan.",
  "Apply fehlgeschlagen": "Apply failed",
  "Apply ist fehlgeschlagen. Ressourcen können bereits verändert worden sein. Prüfe den Ausführungsstatus vor weiteren Aktionen.":
    "Apply failed. Resources may already have changed. Check execution status before taking further action.",
  "Apply ist für diesen Plan nicht vom Server freigegeben oder die Plan-Nachweise sind unvollständig.":
    "The server has not authorized Apply for this plan, or the plan evidence is incomplete.",
  "Apply derzeit gesperrt": "Apply currently blocked",
  "Diese Konfiguration kann geplant, aber mit den enthaltenen Komponenten noch nicht angewendet werden. Die gesperrten Felder sind unten aufgeführt. Ein neuer Plan allein hebt diese Sperre nicht auf.":
    "This configuration can be planned, but its components are not yet supported for Apply. The blocked fields are listed below. Creating another plan alone will not remove this restriction.",
  "Die Konfiguration wurde seit der Vorbereitung geändert. Erstelle eine neue Vorbereitung und einen neuen Plan.":
    "The configuration has changed since preparation. Create a new preparation and a new plan.",
  "Die gespeicherte Konfiguration ist nicht mehr verfügbar.":
    "The saved configuration is no longer available.",
  "Verbinde GitHub erneut, damit die Quelle dieses Plans geprüft werden kann.":
    "Reconnect GitHub so this plan's source can be verified.",
  "Deine aktuelle Rolle erlaubt keine Apply-Freigabe.":
    "Your current role does not allow Apply approval.",
  "Firewall-/HA-Infrastruktur ist nur für Plan freigegeben. Apply erfordert einen separat qualifizierten Administrations-/Bootstrap-Vertrag; Policy und VPN-PSKs bleiben gesondert gesperrt.":
    "Firewall/HA infrastructure is approved for Plan only. Apply requires a separately qualified administration/bootstrap contract; policy and VPN pre-shared keys remain separately blocked.",
  "Apply ist gesperrt: Der Plan enthält keinen bestätigten Vollständigkeitsnachweis der Engine.":
    "Apply is blocked: the plan has no engine-confirmed completeness evidence.",
  "Apply ist in dieser Umgebung nicht aktiviert.":
    "Apply is not enabled in this environment.",
  "Apply ist in dieser Umgebung nicht verfügbar.":
    "Apply is unavailable in this environment.",
  "Apply läuft": "Apply in progress",
  "Apply startet ausschließlich nach Prüfung und ausdrücklicher Freigabe eines vom Server zugelassenen, gespeicherten Plans.":
    "Apply starts only after review and explicit approval of a saved plan authorized by the server.",
  "Apply verändert Cloud-Ressourcen in der angegebenen Zielorganisation.":
    "Apply changes cloud resources in the specified target organization.",
  "Apply-Nachweise": "Apply evidence",
  ARBEITSBEREICH: "WORKSPACE",
  "Arbeitsbereich anlegen": "Create workspace",
  "Arbeitsbereich erstellen": "Create workspace",
  "Arbeitsbereich löschen": "Delete workspace",
  "Arbeitsbereich wechseln? Nicht gespeicherte Änderungen am Entwurf gehen verloren.":
    "Switch workspace? Unsaved draft changes will be lost.",
  "Arbeitsbereiche werden geladen …": "Loading workspaces …",
  "Arbeitsbereiche, Organisationszuordnung und persönliche Rollen verwalten.":
    "Manage workspaces, organization assignments and personal roles.",
  "Arbeitsstand automatisch in diesem Browser merken · getrennt nach angemeldetem Konto. Dies ersetzt das Speichern im Fork nicht.":
    "Remember work in this browser automatically, separately for each signed-in account. This does not replace saving to the fork.",
  "Archiv gegen Änderungen und Löschung sperren":
    "Protect archive against modification and deletion",
  Art: "Type",
  "Art des Application Landing Zone Templates":
    "Application Landing Zone Template type",
  "Art des neuen Projekts": "New project type",
  "Audit-Protokollierung": "Audit logging",
  "Aufbewahrung (Tage)": "Retention (days)",
  "Aus dem geladenen STACKIT-Produktkatalog. Fehlende Bestandswerte werden nicht automatisch ersetzt.":
    "From the loaded STACKIT product catalogue. Existing values missing from the catalogue are not replaced automatically.",
  "Aus verifiziertem Kontext": "From verified context",
  "Ausführung fehlgeschlagen": "Execution failed",
  "Ausführung startet": "Starting execution",
  "Ausführungsstatus konnte nicht aktualisiert werden.":
    "Could not refresh execution status.",
  "Ausführungsstatus nicht verfügbar": "Execution status unavailable",
  Ausführungsverlauf: "Execution history",
  "Ausgabe folgen": "Follow output",
  "Ausgabe nicht verfügbar.": "Output unavailable.",
  "Ausgehende Adressübersetzung": "Outbound address translation",
  Ausgeschaltet: "Disabled",
  "ausgewählt ·": "selected ·",
  "Ausgewählter Service Account · S3-Zugang aus Management Secrets Manager":
    "Selected service account · S3 credentials from Management Secrets Manager",
  Auswahl: "Selection",
  "Authentication status unavailable": "Authentication status unavailable",
  Automatisch: "Automatic",
  "Automatisch bereitgestellte Projektdienste":
    "Automatically provisioned project services",
  "Automatisch nach erfolgreichem Bootstrap-Apply":
    "Automatically after successful bootstrap Apply",
  "Automatisch verknüpft": "Automatically linked",
  availabilityZones: "availabilityZones",
  Backend: "Backend",
  "Backend der Landing Zone": "Landing zone backend",
  "Backend registrieren": "Register backend",
  "Backend-Verwaltung erfordert die Rolle Platform Engineer.":
    "Backend management requires the Platform Engineer role.",
  "Backenddatei herunterladen": "Download backend file",
  "Bastion-Images": "Bastion images",
  bastionAvailabilityZones: "bastionAvailabilityZones",
  bastionImages: "bastionImages",
  bastionMachineTypes: "bastionMachineTypes",
  "Bedingung entfernen": "Remove condition",
  "Bedingung entfernen? Dies kann den erlaubten Zugriff erweitern.":
    "Remove condition? This may broaden authorized access.",
  "Bedingung hinzufügen": "Add condition",
  Beginn: "Start",
  "Bei Bestellung auswählbar": "Selectable when ordering",
  "Bei Bestellung nicht verifiziert": "Not verified when ordering",
  "Bei STACKIT bestätigen": "Confirm with STACKIT",
  "Beitreten und Arbeitsbereich öffnen": "Join and open workspace",
  Benutzer: "User",
  "Benutzer oder Dienstkonto": "User or service account",
  "Berechtigte Identitäten": "Authorized identities",
  Berechtigungen: "Permissions",
  "Beschränke den Zugang auf ein Repository und einen Branch. Dieser Vorschlag gilt für Jobs ohne GitHub Environment und ohne angepassten Subject-Claim. Jobs mit einem Environment benötigen eine eigene, exakt passende „sub“-Bedingung.":
    "Restrict access to one repository and branch. This suggestion applies to jobs without a GitHub Environment or customized subject claim. Jobs with an environment require their own exactly matching sub condition.",
  Beschreibung: "Description",
  "Bestätigung ausstehend": "Confirmation pending",
  "Bestehende Gesamtkonfiguration · konkrete Anwendungsprojekte bleiben für die Bestandsverwaltung erhalten.":
    "Existing complete configuration · Application projects are retained for managing existing resources.",
  "Bestehende Konfiguration: Diese Einträge sind konkrete Projekte, keine Application Landing Zone Templates. Sie bleiben unverändert, damit gespeicherte Konfigurationen und ihre Ressourcenadressen erhalten bleiben.":
    "Existing configuration: these entries are projects, not Application Landing Zone Templates. They remain unchanged to preserve saved configurations and resource addresses.",
  "Bestehender Entwurf: Alle Werte bleiben fest, bis du eine Eingabe ausdrücklich freigibst.":
    "Existing draft: all values stay fixed until you explicitly make an input configurable.",
  "Bestehendes S3-Backend registrieren": "Register existing S3 backend",
  Bestelldetails: "Order details",
  Bestellen: "Order",
  "Bestellung fehlgeschlagen. Ein erneuter Versuch verwendet denselben Bestellschlüssel.":
    "Order failed. Retrying uses the same order key.",
  "Bestellung gespeichert. Es wurden keine Cloud-Ressourcen erzeugt.":
    "Order saved. No cloud resources were created.",
  "Bestellung testen": "Test order",
  Bestellungen: "Orders",
  "Bestimmt die Größe des IPv4-Adressbereichs: /24 umfasst 256 Adressen, /25 umfasst 128, /26 umfasst 64. Je höher die Zahl, desto kleiner das Netz. Nicht alle Adressen stehen für VMs zur Verfügung. Leer lassen für Automatisch: Corporate übernimmt die Standardgröße der angebundenen SNA, Public die Vorgabe von STACKIT.":
    "Sets the IPv4 address range size: /24 contains 256 addresses, /25 contains 128, and /26 contains 64. Higher numbers mean smaller networks. Not all addresses are available to VMs. Leave empty for Automatic: Corporate inherits the attached SNA default size; Public uses the STACKIT default.",
  Betrieb: "Operations",
  Betriebssystem: "Operating system",
  "Bezieht sich auf das Dateisystem des späteren Runners, nicht auf deinen Computer. Alternativ den öffentlichen Schlüssel hinterlegen.":
    "Refers to the future runner filesystem, not your computer. Alternatively, provide the public key.",
  "BGP wird durch das aktuelle Accelerator-Modul nicht unterstützt. Diese VPN-Einstellungen ersetzen keine allgemeine SNA-Routing-Tabelle.":
    "The current accelerator module does not support BGP. These VPN settings do not replace a general SNA routing table.",
  "Bitte eine gültige, eindeutige Kennung angeben.":
    "Please provide a valid, unique identifier.",
  "Bitte eine Kennung mit Buchstaben, Zahlen, Bindestrichen oder Unterstrichen angeben.":
    "Please use letters, digits, hyphens or underscores in the identifier.",
  "Bitte eine vorhandene SNA auswählen": "Please select an existing SNA",
  "Bitte einen Bereich wählen": "Please select an area",
  "Bitte einen eindeutigen Namen, ein Repository im Format organisation/repository und einen konkreten Branch ohne Platzhalter angeben.":
    "Please provide a unique name, a repository in organization/repository format, and a specific branch without wildcards.",
  "Bitte einen gespeicherten technischen STACKIT-Zugang auswählen.":
    "Please select saved technical STACKIT credentials.",
  "Bitte erneut anmelden und den Plan prüfen.":
    "Please sign in again and review the plan.",
  "Bitte erneut anmelden.": "Please sign in again.",
  "Bitte gib einen Namen mit höchstens 64 Zeichen an und prüfe den Entwurf.":
    "Please enter a name of at most 64 characters and review the draft.",
  "Bitte markiere und kopiere den Link aus dem Feld.":
    "Please select and copy the link from the field.",
  "Bitte melde dich an, um Konfigurationen zu speichern und zu öffnen. GitHub ist dafür nicht erforderlich.":
    "Please sign in to save and open configurations. GitHub is not required.",
  "Bitte melde dich an.": "Please sign in.",
  "Bitte melde dich erneut an.": "Please sign in again.",
  "Bitte melde dich erneut mit GitHub an.": "Please sign in again with GitHub.",
  "Bitte melde dich für Application Landing Zones an.":
    "Please sign in for Application Landing Zones.",
  "Bitte mit STACKIT anmelden und die Organisation dieses Tenants prüfen, bevor du einen Plattformvertrag freigibst.":
    "Please sign in with STACKIT and verify this tenant's organization before approving a platform contract.",
  "Bitte mit STACKIT für die Organisation dieses Tenants erneut anmelden.":
    "Please sign in again with STACKIT for this tenant's organization.",
  "Bitte oben anmelden, um deine Forks zu verbinden.":
    "Please sign in above to connect your forks.",
  "Bitte prüfe Benutzerkennung, Rollen und Organisations-ID.":
    "Please check the user identifier, roles and organization ID.",
  "Bitte prüfe Profilname, Organisations-ID, Schlüsseldatei und gegebenenfalls den OPNsense-Administrationszugang.":
    "Please check the profile name, organization ID, key file and, if enabled, OPNsense administration credentials.",
  "VPN-Verbindungen benötigen getrennte, auftragsgebundene Pre-Shared Keys für beide Tunnel. Der aktuelle Credential-Vertrag bindet keine VPN-PSKs. Ein Gateway ohne Verbindungen kann bereits geplant werden; PSKs gehören weder in Konfiguration noch Chat.":
    "VPN connections require separate, job-bound pre-shared keys for both tunnels. The current credential contract does not bind VPN PSKs. A gateway without connections can already be planned; PSKs belong in neither configuration nor chat.",
  "Bitte verbinde GitHub für diese Repository-Funktion.":
    "Please connect GitHub to use this repository feature.",
  "Bitte vervollständige die Konfiguration und speichere sie erneut.":
    "Please complete the configuration and save it again.",
  "Bitte vervollständige zuerst die Angaben im Editor.":
    "Please complete the editor details first.",
  "Bitte wähle ein bestehendes Mitglied über Rollen bearbeiten aus.":
    "Please select an existing member using Edit roles.",
  Bootstrap: "Bootstrap",
  Bucket: "Bucket",
  "button primary": "button primary",
  "button secondary": "button secondary",
  "button secondary card-button": "button secondary card-button",
  Cluster: "Cluster",
  "Cluster-Monitoring · STACKIT Observability":
    "Cluster monitoring · STACKIT Observability",
  "Cluster-Netzwerkanbindung": "Cluster network connection",
  "Commit auf GitHub ansehen ↗": "View commit on GitHub ↗",
  companyCode: "companyCode",
  Connectivity: "Connectivity",
  "Connectivity in der Standardregion": "Connectivity in the default region",
  "Connectivity je Region": "Connectivity per region",
  "Connectivity nach Region": "Connectivity by region",
  "Container-Abbild": "Container image",
  "Content-Type": "Content-Type",
  Corporate: "Corporate",
  "Das Application Landing Zone Template konnte nicht geändert werden.":
    "Could not update the Application Landing Zone Template.",
  "Das Backend konnte nicht registriert werden.":
    "Could not register the backend.",
  "Das gespeicherte Plan-Artefakt konnte nicht bestätigt werden. Erstelle und prüfe einen neuen Plan.":
    "Could not verify the saved plan artifact. Create and review a new plan.",
  "Das Plan-Ergebnis konnte nicht sicher ausgewertet werden.":
    "Could not safely evaluate the plan result.",
  "Das Plattformziel passt nicht zur Projektart und Region des Templates.":
    "The platform target does not match the template's project type and region.",
  "Das Profil wurde bereits entfernt oder ist nicht zugänglich.":
    "The profile has already been removed or is inaccessible.",
  "Das State-Backend konnte nicht geprüft werden. Bitte später erneut speichern. Dein Entwurf bleibt erhalten.":
    "Could not verify the state backend. Please try saving again later. Your draft is retained.",
  "Das Tageslimit von 20 Plänen ist erreicht.":
    "The daily limit of 20 plans has been reached.",
  "Das Template oder die Bestellung ist ungültig. Prüfe die freigegebenen Bestellwerte.":
    "The template or order is invalid. Check the configurable order values.",
  Datenbank: "Database",
  Datenbankrevision: "Database revision",
  Datenverschlüsselung: "Data encryption",
  "de-DE": "en-US",
  Deaktivieren: "Disable",
  Deaktiviert: "Disabled",
  "Debug-Bastion: Maschinentypen": "Debug bastion: machine types",
  "Debug-Bastion: öffentliche Images": "Debug bastion: public images",
  "Debug-Bastion: Verfügbarkeitszonen": "Debug bastion: availability zones",
  "Dein Browser erlaubt kein Zwischenspeichern dieser Einladung. Öffne den Einladungslink nach der Anmeldung bitte erneut.":
    "Your browser cannot temporarily store this invitation. Open the invitation link again after signing in.",
  "Dein Entwurf konnte nicht zwischengespeichert werden. Bitte lade ihn vor der Anmeldung herunter.":
    "Could not temporarily save your draft. Download it before signing in.",
  "Dein letzter Arbeitsstand wurde in diesem Browser wiederhergestellt. Änderungen bitte weiterhin im Fork speichern.":
    "Your last work was restored in this browser. Continue saving changes to the fork.",
  "Deine aktuelle Mitgliedschaft erlaubt diesen Zugriff nicht.":
    "Your current membership does not permit this access.",
  "Deine Forks": "Your forks",
  "Deine gespeicherten Zugänge": "Your saved credentials",
  "Deine GitHub-Freigabe ist abgelaufen oder widerrufen. Bitte erneut anmelden.":
    "Your GitHub authorization has expired or been revoked. Please sign in again.",
  "Deine Konfiguration wurde als JSON und tfvars gemeinsam im Fork gespeichert.":
    "Your configuration was saved to the fork as both JSON and tfvars.",
  "Gespeicherte Konfigurationen können von Plattform-Nutzern dieses Arbeitsbereichs gemeinsam bearbeitet werden.":
    "Platform users in this workspace can edit saved configurations together.",
  "Deine Organisation": "Your organization",
  "Deine Sitzung ist nicht mehr aktuell. Bitte lade die Seite neu.":
    "Your session is no longer current. Please reload the page.",
  DELETE: "DELETE",
  "Demo-Angebot bereitstellen": "Provide demo offering",
  "Demo-Arbeitslast": "Demo workload",
  "Demo-Metriken einlesen": "Ingest demo metrics",
  "Den aktuellen lokalen Entwurf durch die gespeicherte Konfiguration ersetzen?":
    "Replace the current local draft with the saved configuration?",
  "Den bisherigen Entwurf verwerfen und mit dieser Vorlage neu beginnen?":
    "Discard the current draft and start again with this template?",
  "Den Branch-Stand aktualisieren und deinen Entwurf als neue Kopie vorbereiten? Bestehende Konfigurationen werden nicht überschrieben.":
    "Refresh the branch and prepare your draft as a new copy? Existing configurations will not be overwritten.",
  Deployment: "Deployment",
  "Deployment vorbereiten": "Prepare deployment",
  "Deployment-Zugänge": "Deployment credentials",
  "Deployment-Zugänge verwalten": "Manage deployment credentials",
  Deployments: "Deployments",
  "Der Accelerator erstellt derzeit eine zusätzliche STACKIT Observability-Instanz im Cluster-Projekt und verbindet sie mit dem SKE-Monitoring. Dies ist kein Dienst im Kubernetes-Cluster. Die Wiederverwendung einer bestehenden oder zentral definierten Instanz wird in Issue #88 ergänzt. Anwendungsmetriken benötigen eine eigene Anbindung.":
    "The accelerator currently creates an additional STACKIT Observability instance in the cluster project and connects it to SKE monitoring. This is not a service inside the Kubernetes cluster. Reusing an existing or centrally defined instance is tracked in issue #88. Application metrics require a separate connection.",
  "Der Accelerator erstellt je SNA dieser Region ein VPN-Gateway und übernimmt dieselben Verbindungen für alle diese Gateways. Eine Auswahl einzelner SNAs wird derzeit nicht unterstützt.":
    "The accelerator creates a VPN gateway for each SNA in this region and uses the same connections for all gateways. Selecting individual SNAs is currently unsupported.",
  "Der Accelerator erzeugt je SNA eine WAN-Routing-Tabelle mit Systemrouten und einer Standardroute ins Internet. Corporate-Projekte mit Firewall erhalten eine eigene Tabelle mit Standardroute zur Firewall-LAN-IP bzw. HA-VIP.":
    "The accelerator creates a WAN routing table per SNA with system routes and a default internet route. Corporate projects with a firewall get a separate table with a default route to the firewall LAN IP or HA VIP.",
  "Der aktive Arbeitsbereich wurde in einem anderen Tab geändert. Bitte lade die Seite neu, bevor du Mitglieder bearbeitest.":
    "The active workspace changed in another tab. Reload the page before editing members.",
  "Der aktuelle STACKIT-Provider unterstützt nur „equals“. Der importierte Wert bleibt bis zu deiner Änderung erhalten.":
    "The current STACKIT provider supports only equals. The imported value is retained until you change it.",
  "Der Application-Dienst ist derzeit nicht erreichbar.":
    "The application service is currently unavailable.",
  "Der Arbeitsbereich oder die Sitzung wurde geändert. Bitte neu laden.":
    "The workspace or session changed. Please reload.",
  "Der Arbeitsbereich wurde erstellt, konnte aber nicht geöffnet werden. Wähle ihn in der Arbeitsbereichsliste.":
    "The workspace was created but could not be opened. Select it from the workspace list.",
  "Der Arbeitsbereich wurde gewechselt. Bitte lade die Seite neu.":
    "The workspace changed. Please reload the page.",
  "Der Branch wurde inzwischen verändert. Lade den gespeicherten Stand neu oder speichere deinen Entwurf nach dem Aktualisieren als neue Kopie.":
    "The branch changed. Reload the saved version or save your draft as a new copy after refreshing.",
  "Der Browser kann deinen Arbeitsstand nicht sichern. Bitte speichere Änderungen im Fork oder lade sie herunter.":
    "The browser cannot save your work. Save changes to the fork or download them.",
  "Der Configurator startet dabei kein Deployment.":
    "The configurator does not start a deployment.",
  "Der Download enthält die OpenTofu-/Terraform-Variablen als .tfvars. Beim Speichern im Fork entsteht zusätzlich ein JSON-Dokument, mit dem du die Konfiguration hier wieder bearbeiten kannst. Berechtigungen, Dienstverfügbarkeit und die tatsächliche Ressourcenplanung werden erst beim späteren Deployment geprüft.":
    "The download contains OpenTofu/Terraform variables as .tfvars. Saving to a fork also creates a JSON document for reopening the configuration here. Permissions, service availability and actual resource planning are checked during later deployment.",
  "Der Entwurf konnte nicht für die Weiterleitung gesichert werden.":
    "Could not save the draft for redirecting.",
  "Der Entwurf wurde zum Download bereitgestellt. Er ist noch nicht im Fork gespeichert.":
    "The draft is ready to download. It has not yet been saved to the fork.",
  "Der Fork wurde geändert. Erstelle eine neue Vorbereitung.":
    "The fork changed. Create a new preparation.",
  "Der Fork wurde seit deiner Auswahl verändert. Wähle die gespeicherte Konfiguration erneut aus.":
    "The fork changed since your selection. Select the saved configuration again.",
  "Der gespeicherte Schlüssel ist ungültig oder abgelaufen. Lege ein neues Profil an.":
    "The saved key is invalid or expired. Create a new profile.",
  "Der gespeicherte Schlüssel konnte nicht gelesen oder zugeordnet werden. Prüfe das Profil oder lege es neu an.":
    "The saved key could not be read or assigned. Check the profile or recreate it.",
  "Der gespeicherte Service Account konnte für diese Organisation nicht bestätigt werden.":
    "The saved service account could not be verified for this organization.",
  "Der Katalog für Application Landing Zones ist auf diesem Server noch nicht aktiviert.":
    "The Application Landing Zone catalogue is not yet enabled on this server.",
  "Der Katalog konnte nicht geladen werden.": "Could not load the catalogue.",
  "Der letzte Arbeitsbereich konnte nicht geladen werden.":
    "Could not load the last workspace.",
  "Der persönliche Zugang ist nicht mehr verfügbar.":
    "The personal credentials are no longer available.",
  "Der Plan enthält Löschungen oder Ersetzungen.":
    "The plan includes deletions or replacements.",
  "Der Plan ist abgelaufen. Erstelle und prüfe einen neuen Plan.":
    "The plan expired. Create and review a new plan.",
  "Der Plan ist nicht mehr aktuell. Erstelle und prüfe einen neuen Plan.":
    "The plan is no longer current. Create and review a new plan.",
  "Der Plan ist nicht mehr freigabefähig: abgelaufen, geändert oder bereits verwendet. Prüfe den Ausführungsstatus und erstelle bei Bedarf einen neuen Plan.":
    "The plan can no longer be approved: it expired, changed or was already used. Check execution status and create a new plan if needed.",
  "Der Plattformvertrag gehört zu einem anderen Arbeitsbereich.":
    "The platform contract belongs to another workspace.",
  "Der Plattformvertrag ist in diesem Arbeitsbereich nicht verfügbar.":
    "The platform contract is unavailable in this workspace.",
  "Der Plattformvertrag ist nicht verfügbar. Es wurden keine State-Daten exportiert.":
    "The platform contract is unavailable. No state data was exported.",
  "Der Plattformvertrag ist ungültig. Es wurden keine State-Daten exportiert.":
    "The platform contract is invalid. No state data was exported.",
  "Der Runner konnte nicht gestartet werden.": "Could not start the runner.",
  "Der Runner wurde aktualisiert. Erstelle und prüfe einen neuen Plan, bevor du Apply freigibst.":
    "The runner was updated. Create and review a new plan before approving Apply.",
  "Der S3-State ist nicht lesbar. Prüfe den Backend-Zugang.":
    "The S3 state is unreadable. Check the backend credentials.",
  "Der S3-State ist nicht lesbar. Prüfe Zugang und Berechtigungen.":
    "The S3 state is unreadable. Check credentials and permissions.",
  "Der Server erlaubt Apply für diesen Plan nicht.":
    "The server does not authorize Apply for this plan.",
  "Der Speicherpfad wurde außerhalb des Configurators verändert und kann nicht sicher verwendet werden.":
    "The storage path changed outside the configurator and cannot be used safely.",
  "Der State ist durch eine andere Ausführung gesperrt. Prüfe den Ausführungsstatus.":
    "The state is locked by another execution. Check execution status.",
  "Der State wurde geändert. Erstelle und prüfe einen neuen Plan.":
    "The state changed. Create and review a new plan.",
  "Der technische STACKIT-Zugang ist auf diesem Server noch nicht angebunden.":
    "Technical STACKIT credentials are not yet integrated on this server.",
  "Der vollständige Link wird nur jetzt angezeigt. Es wird keine E-Mail verschickt.":
    "The full link is shown only now. No email is sent.",
  "Der Workflow muss ein OIDC-Token mit der Audience":
    "The workflow must request an OIDC token with audience",
  "Der Zugang fehlt oder gehört nicht zu deinem Arbeitsbereich.":
    "The credentials are missing or belong to another workspace.",
  "Der Zugang ist gespeichert. STACKIT-Berechtigungen wurden noch nicht geprüft.":
    "The credentials are saved. STACKIT permissions have not yet been checked.",
  "Der Zugang wurde geändert. Erstelle eine neue Vorbereitung.":
    "The credentials changed. Create a new preparation.",
  "Der Zugang wurde zwischenzeitlich geändert oder gelöscht. Wähle ihn erneut aus.":
    "The credentials were changed or deleted. Select them again.",
  "Der Zugang zur Zielorganisation konnte nicht bestätigt werden.":
    "Could not verify access to the target organization.",
  "Der Zugriff auf den Fork wurde abgelehnt. Prüfe die GitHub-App-Installation.":
    "Access to the fork was denied. Check the GitHub App installation.",
  "Der zuletzt verwendete Arbeitsbereich konnte nicht geöffnet werden. Wähle einen verfügbaren Arbeitsbereich.":
    "Could not open the last workspace. Select an available workspace.",
  "Details anzeigen": "Show details",
  DevOps: "DevOps",
  "Diagnose-Bastion": "Diagnostic bastion",
  "Diagnose-Bastion für das private Cluster-Netz":
    "Diagnostic bastion for the private cluster network",
  "Die Accelerator-Vorlage Standalone enthält eine unvollständige Public-Markierung (#84). Wähle für das Beispielprojekt ausdrücklich „Public“, wenn du kein zentrales Netzwerk benötigst.":
    "The Standalone accelerator template has an incomplete public designation (#84). Explicitly select Public for the example project if you do not need a central network.",
  "Die Aktion konnte nicht abgeschlossen werden. Dein Entwurf bleibt erhalten.":
    "Could not complete the action. Your draft is retained.",
  "Die Aktion konnte nicht abgeschlossen werden. Dein Entwurf bleibt erhalten. Bitte erneut versuchen.":
    "Could not complete the action. Your draft is retained. Please try again.",
  "Die Aktion konnte nicht bestätigt werden. Aktualisiere den Status vor einem erneuten Start.":
    "Could not confirm the action. Refresh the status before starting again.",
  "Die Aktion konnte nicht bestätigt werden. Aktualisiere die Liste, bevor du es erneut versuchst.":
    "Could not confirm the action. Refresh the list before retrying.",
  "Die Aktion konnte nicht bestätigt werden. Aktualisiere die Liste. Unvollständige Profile kannst du löschen und neu anlegen.":
    "Could not confirm the action. Refresh the list. Incomplete profiles can be deleted and recreated.",
  "Für den Accelerator-Wechsel ist der vorhandene S3-State oder ein ausdrücklich geprüfter, unterstützter Bootstrap-Checkpoint erforderlich. Prüfe den Checkpoint und offene Ausführungen; deine Konfiguration bleibt erhalten.":
    "Changing the accelerator version requires the existing S3 state or an explicitly reviewed, supported Bootstrap checkpoint. Check the checkpoint and pending executions; your configuration is preserved.",
  "Der Plattform-State ist durch eine laufende Ausführung gesperrt. Prüfe den Ausführungsstatus und warte auf deren Abschluss.":
    "The platform state is locked by a running execution. Check its status and wait for it to finish.",
  "Das ausgewählte State-Backend ist nicht mehr verfügbar. Wähle das zur Landing Zone gehörende Backend erneut aus.":
    "The selected state backend is no longer available. Select the backend belonging to the landing zone again.",
  "Das ausgewählte State-Backend passt nicht zur bestehenden Landing Zone. Verwende deren gebundenes Backend; es wird kein neuer State angelegt.":
    "The selected state backend does not match the existing landing zone. Use its bound backend; no new state will be created.",
  "Die Sicherheitsbestätigung deiner Sitzung ist nicht mehr aktuell. Lade die Seite neu und melde dich gegebenenfalls erneut an.":
    "Your session's security confirmation is no longer current. Reload the page and sign in again if necessary.",
  "Die Vorbereitung enthält ungültige oder zur aktuellen API-Version unpassende Angaben. Lade die Seite neu und wähle die gespeicherte Konfiguration erneut aus.":
    "The preparation contains invalid data or data incompatible with the current API version. Reload the page and select the saved configuration again.",
  "Für eine im GitHub-Fork gespeicherte Konfiguration ist eine GitHub-Verbindung erforderlich. Verbinde GitHub oder wähle eine in der Datenbank gespeicherte Konfiguration.":
    "A configuration saved in a GitHub fork requires a GitHub connection. Connect GitHub or select a configuration saved in the database.",
  "Die Anfrage ist fehlgeschlagen.": "The request failed.",
  "Fehlercode:": "Error code:",
  "Die aktuelle Policy-Anbindung unterstützt nur die einzelne nichtregionale Firewall. Issue #65 verfolgt mehrere Appliances.":
    "The current policy integration supports only the single non-regional firewall. Multiple appliances are tracked in issue #65.",
  "Die Änderung konnte nicht übernommen werden.": "Could not apply the change.",
  "Die Änderung verletzt eine Mitgliedschaftsregel. Mindestens ein Platform Engineer muss die Mitgliederverwaltung behalten.":
    "The change violates a membership rule. At least one Platform Engineer must retain member-management permissions.",
  "Die Anmeldung ist abgelaufen. Bitte erneut anmelden.":
    "Sign-in expired. Please sign in again.",
  "Die App hat auf dieses Repository keinen Zugriff. Bitte Installation und Schreibrechte prüfen.":
    "The app cannot access this repository. Check its installation and write permissions.",
  "Die Ausführung benötigt Wiederherstellung. Ressourcen können bereits verändert worden sein. Kein erneutes Apply starten.":
    "The execution requires recovery. Resources may already have changed. Do not start another Apply.",
  "Die Ausgabe wurde wegen ihrer Größe begrenzt.":
    "The output was truncated because of its size.",
  "Die ausgewählte Datei enthält kein gültiges JSON.":
    "The selected file does not contain valid JSON.",
  "Die Backend-Angaben sind ungültig.": "The backend details are invalid.",
  "Die Backend-Datei stimmt nicht mit dem verifizierten State-Backend überein. Bitte den GitHub-Stand und die Backend-Bindung prüfen. Es wurde nichts überschrieben.":
    "The backend file does not match the verified state backend. Check the GitHub version and backend binding. Nothing was overwritten.",
  "Die Backend-Zuordnung stimmt nicht mehr. Erstelle eine neue Vorbereitung.":
    "The backend assignment no longer matches. Create a new preparation.",
  "Die Backenddatei konnte nicht geladen werden.":
    "Could not load the backend file.",
  "Die Bestellparameter sind noch nicht vollständig qualifiziert.":
    "The order parameters are not yet fully qualified.",
  "Die Datei muss einen gültigen STACKIT-Service-Account-Schlüssel mit privatem RSA-Schlüssel enthalten. Prüfe Format und Ablaufdatum.":
    "The file must contain a valid STACKIT service-account key with a private RSA key. Check its format and expiry date.",
  "Die Eingaben sind für Speichern und Exportieren vollständig. Dies ist noch kein Deployment-Plan.":
    "The inputs are complete for saving and exporting. This is not yet a deployment plan.",
  "Die Eingaben sind vollständig und formal gültig.":
    "The inputs are complete and formally valid.",
  "Die Einladung konnte nicht verarbeitet werden. Bitte prüfe die Anmeldung und versuche es erneut.":
    "Could not process the invitation. Check your sign-in and try again.",
  "Die Engine bestätigt die Vollständigkeit nicht ausdrücklich. Noch unbekannte Werte können erst bei der Ausführung aufgelöst werden.":
    "The engine does not explicitly confirm completeness. Values that are still unknown may only be resolved during execution.",
  "Die feste ACL durch eine Projektnetz-Verknüpfung ersetzen? Diese Verknüpfung ist noch nicht zur Ausführung freigegeben.":
    "Replace the fixed ACL with a project-network binding? This binding is not yet authorized for execution.",
  "Die festgehaltene Konfiguration konnte nicht bestätigt werden.":
    "Could not verify the recorded configuration.",
  "Die Freigabe wurde abgewiesen. Prüfe Plan-Prüfsumme und Zielorganisation.":
    "Approval was rejected. Check the plan checksum and target organization.",
  "Die gespeicherte Konfiguration wurde geändert. Wähle sie erneut aus und erstelle eine neue Vorbereitung.":
    "The saved configuration changed. Select it again and create a new preparation.",
  "Die gespeicherte Konfiguration wurde inzwischen geändert. Öffne den aktuellen Stand oder speichere deinen Entwurf als neue Kopie.":
    "The saved configuration changed. Open the current version or save your draft as a new copy.",
  "Die GitHub-Anmeldung ist fehlgeschlagen. Bitte erneut versuchen.":
    "GitHub sign-in failed. Please try again.",
  "Die ID findest du in den Organisationsdetails im STACKIT Portal.":
    "Find the ID in the organization details in the STACKIT Portal.",
  "Die Identität wird bei der Instanziierung geprüft. Ein GitHub-Login ist keine STACKIT-Identität. Rollen aus dem Referenzprojekt benötigen im Zielprojekt eine entsprechende Rollendefinition.":
    "Identity is checked during instantiation. A GitHub login is not a STACKIT identity. Roles from the reference project require corresponding role definitions in the target project.",
  "Die Katalogauswahl konnte in diesem Browser nicht gespeichert werden.":
    "Could not save the catalogue selection in this browser.",
  "Die Kennung existiert bereits.": "The identifier already exists.",
  "Die Kennungen müssen zu den Netzwerkbereichen passen. Richtlinien für mehrere Appliances sind noch eingeschränkt.":
    "The identifiers must match the network areas. Policies for multiple appliances remain limited.",
  "Die Konfiguration ist für die Speicherung zu groß (maximal 1 MiB). Bitte aufteilen.":
    "The configuration is too large to save (maximum 1 MiB). Please split it.",
  "Die Konfiguration ist größer als 1 MiB und kann nicht gespeichert werden.":
    "The configuration exceeds 1 MiB and cannot be saved.",
  "Die Konfiguration wurde entfernt oder ist nicht zugänglich.":
    "The configuration was removed or is inaccessible.",
  "Die maximale Laufzeit wurde überschritten.":
    "The maximum runtime was exceeded.",
  "Die OpenTofu-Ausgabe ist momentan nicht verfügbar.":
    "OpenTofu output is currently unavailable.",
  "Die OpenTofu-Ausgabe konnte nicht bestätigt werden.":
    "Could not verify the OpenTofu output.",
  "Die Organisation ist derzeit nicht aktiv.":
    "The organization is currently inactive.",
  "Die Organisations-ID findest du im STACKIT Portal oder in deiner Konfiguration. Diese Prüfung verändert keine Cloud-Ressourcen.":
    "Find the organization ID in the STACKIT Portal or your configuration. This check does not change cloud resources.",
  "Die Organisationsverwaltung ist derzeit nicht verfügbar.":
    "Organization management is currently unavailable.",
  "Die Organisationsverwaltung ist derzeit nicht verfügbar. Bitte erneut anmelden oder später versuchen.":
    "Organization management is currently unavailable. Sign in again or try later.",
  "Die Cluster-Anlage läuft über die STACKIT-API. Für Namespace- und Helm-Aufträge an der privaten API prüfe Runner, Region und SNA.":
    "Cluster creation uses the STACKIT API. For namespace and Helm jobs on the private API, check the runner, region and SNA.",
  "Die Rollen platform, landing_zones_public, landing_zones_corporate und sandboxes bestimmen die Projektzuordnung. Anzeigenamen sind frei wählbar.":
    "The platform, landing_zones_public, landing_zones_corporate and sandboxes roles determine project assignments. Display names can be chosen freely.",
  "Die Schlüsseldatei wird serverseitig geschützt abgelegt. Sie wird weder im Git-Repository gespeichert noch wieder angezeigt. Deine Anmeldung und technische STACKIT-Zugriffe verwenden getrennte Identitäten.":
    "The key file is securely stored on the server. It is neither stored in Git nor displayed again. Your sign-in and technical STACKIT access use separate identities.",
  "Die Sitzung ist nicht mehr aktuell. Bitte erneut anmelden und den Plan prüfen.":
    "The session is no longer current. Sign in again and review the plan.",
  "Die Sitzung ist nicht mehr gültig. Bitte lade die Seite neu.":
    "The session is no longer valid. Please reload the page.",
  "Die SNA wird im Bereich Netzwerk definiert und hier referenziert.":
    "The SNA is defined in the Network section and referenced here.",
  "Die State-Zuordnung konnte nicht bestätigt werden.":
    "Could not verify the state assignment.",
  "Die tfvars-Datei wurde außerhalb des Configurators geändert oder passt nicht mehr zum gespeicherten Entwurf. Prüfe den Stand in GitHub oder speichere deinen Entwurf als neue Kopie. Es wurde nichts überschrieben.":
    "The tfvars file changed outside the configurator or no longer matches the saved draft. Check the GitHub version or save your draft as a new copy. Nothing was overwritten.",
  "Die verifizierte STACKIT-Identität passt nicht zur bestehenden Bestellerbindung. Melde dich mit der ursprünglich verwendeten Identität an; vorhandene Ausführungsnachweise bleiben erhalten.":
    "The verified STACKIT identity does not match the existing order owner binding. Sign in with the identity originally used; existing execution evidence is retained.",
  "Diese Bestellung hat bereits Freigaben oder Ausführungsnachweise. Die fehlende Bestellerbindung kann nicht automatisch ergänzt werden. Bitte vom Platform Owner prüfen lassen.":
    "This order already has approvals or execution evidence. The missing owner binding cannot be completed automatically. Please ask the Platform Owner to review it.",
  "Die vier Ordnerrollen bestimmen die Projektzuordnung. Anzeigenamen und Zugriffsrechte können hier geändert werden. Ordnerbeschreibungen werden vom Accelerator derzeit nicht wirksam übernommen.":
    "The four folder roles determine project assignments. Display names and permissions can be changed here. Folder descriptions are not currently applied by the accelerator.",
  "Die Zielorganisation stimmt nicht mit der gespeicherten Vorbereitung überein. Prüfe die exakte Organisations-ID.":
    "The target organization does not match the saved preparation. Check the exact organization ID.",
  "Die zuletzt geöffnete Konfiguration ist nicht verfügbar. Wähle eine Konfiguration im Arbeitsbereich.":
    "The last opened configuration is unavailable. Select a configuration in the workspace.",
  "Dienst-Leistungsklasse": "Service plan",
  Dienstadresse: "Service address",
  "Dient zum Wiederfinden. Der Name ändert keine Cloud-Ressource.":
    "Used for identification. The name does not change a cloud resource.",
  "Dies konfiguriert Workload Identity Federation für Automatisierung, nicht die Anmeldung von Menschen am Configurator oder STACKIT-Portal. Die Accelerator-Konfiguration richtet weder einen Workflow noch einen Token-Austausch ein und entfernt keinen bestehenden Service-Account-Schlüssel.":
    "This configures Workload Identity Federation for automation, not human sign-in to the configurator or STACKIT Portal. The accelerator configuration does not set up a workflow or token exchange or remove an existing service-account key.",
  "Diese Ausführung kann Cloud-Ressourcen bereits verändert haben. Prüfe den Status vor weiteren Aktionen.":
    "This execution may already have changed cloud resources. Check the status before taking further action.",
  "Diese eigene Bestellung ist in diesem Arbeitsbereich nicht verfügbar.":
    "This personal order is unavailable in this workspace.",
  "Diese Einladung ist abgelaufen, widerrufen oder bereits verwendet. Bitte fordere eine neue Einladung an.":
    "This invitation expired, was revoked or was already used. Please request a new invitation.",
  "Diese Konfiguration enthält Komponenten, die der Erstbereitstellungsplan noch nicht unterstützt. Prüfe die Ausführungshinweise bei der Konfigurationsauswahl.":
    "This configuration contains components not yet supported by the initial deployment plan. Review the execution notes when selecting the configuration.",
  "Diese Konfiguration enthält Komponenten, die der Erstbereitstellungsplan noch nicht unterstützt. Wähle eine unterstützte Standalone-Konfiguration.":
    "This configuration contains components not yet supported by the initial deployment plan. Select a supported standalone configuration.",
  "Diese Konfiguration existiert bereits. Bitte den Stand neu laden.":
    "This configuration already exists. Please reload it.",
  "Diese Konfiguration nutzt die Standardregion aus den Grundlagen. Weitere Regionen benötigen eine ausdrückliche Migration auf regionale Accelerator-Module. Ein automatischer Wechsel könnte bestehende Ressourcenzuordnungen ändern und wird deshalb nicht durchgeführt.":
    "This configuration uses the default region from Basics. Additional regions require explicit migration to regional accelerator modules. Automatic switching could change existing resource assignments and is therefore not performed.",
  "Diese Konfiguration oder Template-Version wird vom Editor noch nicht unterstützt.":
    "This configuration or template version is not yet supported by the editor.",
  "Diese Mitgliedschaft entfernen? Der Zugriff auf den Arbeitsbereich endet damit.":
    "Remove this membership? This ends access to the workspace.",
  "Diese Template-Version benötigt einen freigegebenen Plattformvertrag.":
    "This template version requires an approved platform contract.",
  "Angewendete Plattform": "Applied platform",
  "Plattform wählen": "Select platform",
  "Plattform prüfen": "Check platform",
  "Apply-Lauf": "Apply run",
  "Die angewendete Plattform ist nicht mehr aktuell oder der Organisationsnachweis ist abgelaufen.":
    "The applied platform is no longer current or the organisation proof has expired.",
  "Die Plattformquelle hat sich geändert. Bitte erneut prüfen.":
    "The platform source has changed. Please check it again.",
  "Plattform konnte nicht geprüft werden.":
    "The platform could not be checked.",
  "Diese Template-Version ist in deinem Arbeitsbereich nicht verfügbar.":
    "This template version is unavailable in your workspace.",
  "Diese Übersicht ist keine erfolgreiche Verbindungsprüfung. Ein Gateway ohne Verbindungen stellt noch keine VPN-Verbindung her.":
    "This overview is not proof of a successful connection test. A gateway without connections does not establish a VPN connection.",
  "Diese Verbindungskennung ist bereits vorhanden.":
    "This connection identifier already exists.",
  "Diese Vertrauensregel aus der Konfiguration entfernen? Bereits bereitgestellte Zugänge ändern sich erst durch einen gesonderten Apply.":
    "Remove this trust rule from the configuration? Already deployed access changes only through a separate Apply.",
  "Diese Vorbereitung besitzt Plan-Nachweise und bleibt für deren Nachvollziehbarkeit erhalten.":
    "This preparation has plan evidence and is retained for traceability.",
  "Diesen Template-Entwurf entfernen? Es werden keine Cloud-Projekte gelöscht.":
    "Remove this template draft? No cloud projects will be deleted.",
  "Dieser Assistent erstellt die Konfiguration der STACKIT-Seite. Das entfernte VPN-Gerät muss separat eingerichtet werden. VPN-Deployments und die geschützte Anbindung der Pre-Shared Keys sind im gemeinsamen Editor noch nicht verfügbar.":
    "This wizard creates the STACKIT-side configuration. The remote VPN device must be configured separately. VPN deployments and protected pre-shared-key integration are not yet available in the shared editor.",
  "Dieser Benutzer ist noch nicht registriert. Bitte zuerst im Configurator anmelden und die persönliche Benutzerkennung teilen.":
    "This user is not registered yet. Sign in to the configurator first and share the personal user identifier.",
  "Dieser Bestellschlüssel gehört zu einer anderen Bestellung. Bitte den Bestellentwurf neu öffnen.":
    "This order key belongs to another order. Please reopen the order draft.",
  "Dieser Plan wurde bereits für Apply verwendet. Prüfe den Ausführungsstatus.":
    "This plan was already used for Apply. Check execution status.",
  "Dieses Backend ist bereits registriert.":
    "This backend is already registered.",
  "Dieses Profil wurde noch nicht vollständig gespeichert.":
    "This profile has not yet been saved completely.",
  "Dieses Repository ist kein beschreibbarer Fork des Accelerators.":
    "This repository is not a writable accelerator fork.",
  "DNS-Name": "DNS name",
  "DNS-Zonen": "DNS zones",
  "Der DNS-Zonentyp muss „primary“ oder „secondary“ sein. „public“ und „private“ sind hier keine gültigen Werte.":
    "The DNS zone type must be primary or secondary. Public and private are not valid values here.",
  "DNS-Zonen erstellen": "Create DNS zones",
  "Download fehlgeschlagen.": "Download failed.",
  "Du bearbeitest eine bestehende Gesamtkonfiguration mit konkreten Projekten. Sie bleibt zur Bestandsverwaltung erhalten. Neue Plattformkonfigurationen enthalten stattdessen Application Landing Zone Templates.":
    "You are editing an existing complete configuration with specific projects. It is retained for managing existing resources. New platform configurations contain Application Landing Zone Templates instead.",
  "Du bist bereits Mitglied. Bestehende Rollen werden durch eine Einladung nicht geändert.":
    "You are already a member. An invitation does not change existing roles.",
  "Du darfst die Mitglieder dieses Arbeitsbereichs nicht verwalten.":
    "You may not manage this workspace's members.",
  "Du darfst Einladungen in diesem Arbeitsbereich nicht verwalten.":
    "You may not manage invitations in this workspace.",
  "Du hast für diese Änderung keine Berechtigung. Lade die Seite neu, um aktuelle Rechte zu sehen.":
    "You are not authorized to make this change. Reload the page to see current permissions.",
  "Du hast in diesem Arbeitsbereich keinen Zugriff auf diese Konfiguration.":
    "You cannot access this configuration in this workspace.",
  "Du kannst höchstens 20 persönliche Profile speichern. Entferne zuerst nicht mehr benötigte Profile.":
    "You can save at most 20 personal profiles. Remove unused profiles first.",
  "Du trittst als @": "You are joining as @",
  "E-Mail-Adresse des in STACKIT registrierten Verantwortlichen für diese Sandbox.":
    "Email address of the person responsible for this sandbox, registered in STACKIT.",
  "E-Mail-Adresse des in STACKIT registrierten Verantwortlichen für dieses Projekt.":
    "Email address of the person responsible for this project, registered in STACKIT.",
  "E-Mail-Adresse des in STACKIT registrierten Verantwortlichen.":
    "Email address of the responsible person registered in STACKIT.",
  "E-Mail-Claim": "Email claim",
  "Editor verfügbar": "Editor available",
  "Eigene Bereiche für Finanzanwendungen und Forschungsprojekte.":
    "Separate areas for financial applications and research projects.",
  "Eigene Einstellung": "Custom setting",
  "Eigene Observability-Instanz in diesem Projekt, zusätzlich zum zentralen Plattformdienst. Accelerator-Standard: ausgeschaltet. Plan und Zugriffsnetze stehen unter den weiteren Projektdiensten.":
    "A dedicated Observability instance in this project, in addition to the central platform service. Accelerator default: disabled. The service plan and access networks are under additional project services.",
  "Eigene Projektrollen": "Custom project roles",
  "Eigene Secrets-Manager-Instanz in diesem Projekt. Accelerator-Standard: eingeschaltet.":
    "A dedicated Secrets Manager instance in this project. Accelerator default: enabled.",
  "Eigene Vertrauensregel hinzufügen": "Add custom trust rule",
  "Eigenes Projektnetz (noch nicht ausführbar)":
    "Own project network (not yet executable)",
  "Eigenständige Landing-Zone-Projekte aus dem nächsten Schritt. Public bedeutet hier keine automatische Freigabe ins Internet.":
    "Standalone landing-zone projects from the next step. Public does not automatically grant internet access here.",
  "Ein bisheriger Konfigurator-State muss zuerst explizit übernommen werden. Es wird kein neuer State angelegt.":
    "An existing configurator state must first be explicitly adopted. No new state will be created.",
  "Ein zugänglicher Arbeitsbereich mit diesem Namen und dieser Organisations-ID existiert bereits. Bitte wähle ihn in der Liste aus.":
    "An accessible workspace with this name and organization ID already exists. Please select it from the list.",
  "Eindeutige Kennung": "Unique identifier",
  "Eindeutige Kennung im Accelerator. Änderungen an bestehenden Namen können einen Ersatz auslösen.":
    "Unique accelerator identifier. Changing existing names can trigger replacement.",
  "Eindeutige Kennung:": "Unique identifier:",
  "Eine Bedingung für die Zielgruppe „aud“ ist erforderlich.":
    "An audience (aud) condition is required.",
  "Eine eigenständige virtuelle Maschine im SNA-Netz des Plattform-Clusters, kein Kubernetes-Pod. Im aktuellen Accelerator wird sie nur mit diesem Cluster-Projekt erstellt und benötigt dessen SNA-Anbindung. Ein unabhängig konfigurierbarer Bastion-Host wird in Issue #87 verfolgt. Sie stellt noch keinen Netzwerkzugang für den Configurator-Runner her.":
    "A standalone virtual machine in the platform cluster's SNA network, not a Kubernetes pod. The current accelerator creates it only with this cluster project and requires its SNA connection. An independently configurable bastion host is tracked in issue #87. It does not yet establish network access for the configurator runner.",
  "Eine leere feste ACL begrenzt den Zugriff nicht. Für eine Bestellauswahl gültige CIDRs in die erlaubten Werte aufnehmen. Keine automatische Freigabe bei einer fehlenden Netzwerkreferenz.":
    "An empty fixed ACL does not restrict access. Include valid CIDRs in allowed values for order-time selection. A missing network reference does not grant access automatically.",
  "Eine neue Plattformkonfiguration mit Application Landing Zone Templates anlegen? Der gespeicherte Altbestand bleibt unverändert. Dies migriert keine Cloud-Ressourcen und keinen State.":
    "Create a new platform configuration with Application Landing Zone Templates? The saved existing configuration remains unchanged. This does not migrate cloud resources or state.",
  "Eine Verbindung enthält zwei Tunnel zur Gegenstelle. Die Schlüssel werden später über eine geschützte Zugangsanbindung bereitgestellt und gehören nicht in diese Konfiguration.":
    "A connection contains two tunnels to the peer. Keys are supplied later through protected credential integration and do not belong in this configuration.",
  "Eingaben und Verknüpfungen": "Inputs and bindings",
  Eingeschaltet: "Enabled",
  "Einige Dateien können nicht angezeigt werden. Aktuell werden maximal 30 Konfigurationen dieser Template-Version unterstützt.":
    "Some files cannot be displayed. Currently, at most 30 configurations of this template version are supported.",
  "Einladung annehmen": "Accept invitation",
  "Einladung schließen": "Close invitation",
  "Einladung widerrufen": "Revoke invitation",
  "Einladung zu einem Arbeitsbereich": "Workspace invitation",
  "Einladungslink – jetzt kopieren": "Invitation link – copy now",
  "Einladungslink erstellen": "Create invitation link",
  "Einstellungen werden geladen …": "Loading settings …",
  Einstieg: "Getting started",
  Eintrag: "Entry",
  "Eintrag entfernen:": "Remove entry:",
  "Eintrag zu": "Entry for",
  Einträge: "Entries",
  "Einzelkonfiguration und SNA-Liste sind gleichzeitig gesetzt. Bitte die gewünschte Variante beibehalten und die andere ausdrücklich entfernen.":
    "Both the single configuration and SNA list are set. Keep the intended variant and explicitly remove the other.",
  "Einzelne Firewall-Konfiguration": "Single firewall configuration",
  Ende: "End",
  Endpoint: "Endpoint",
  "Entfernte Subnetze": "Remote subnets",
  Entrypoint: "Entrypoint",
  Entwicklung: "Development",
  Entwurf: "Draft",
  "Entwurf ·": "Draft ·",
  "Entwurf bearbeiten": "Edit draft",
  "Entwurf prüfen": "Review draft",
  "Entwurf prüfen →": "Review draft →",
  "Erklärung für Besteller:": "Explanation for orderers:",
  "Erstelle eine Plattformkonfiguration mit zentralen Diensten und Application Landing Zone Template-Entwürfen. Die Beispielprojekte der Accelerator-Vorlage werden zu Vorlagen, nicht direkt zu Anwendungsprojekten. Veröffentlichung und Bestellung folgen im Ansicht Application Landing Zones.":
    "Create a platform configuration with shared services and Application Landing Zone Template drafts. Accelerator example projects become templates, not application projects directly. Publishing and ordering follow in the Application Landing Zones view.",
  "Erstelle einen einmaligen Link, gültig für sieben Tage. Die Person meldet sich an und bestätigt den Beitritt. Teile den Link nur mit der gewünschten Person: Wer ihn besitzt, kann die gewählten Rollen erhalten.":
    "Create a single-use link valid for seven days. The person signs in and confirms joining. Share the link only with the intended person: anyone who has it can receive the selected roles.",
  "Erstelle zuerst einen Entwurf oder öffne eine gespeicherte Konfiguration.":
    "Create a draft first or open a saved configuration.",
  "Erstellt Kubernetes-Namespaces und zugehörige Dienste auf dem Plattform-Cluster für ausgewählte Landing-Zone-Projekte. Die Kennung wählt das Projekt. Regionale Clusterzuordnung ist noch eingeschränkt (#80).":
    "Creates Kubernetes namespaces and related services on the platform cluster for selected landing-zone projects. The identifier selects the project. Regional cluster assignment remains limited (#80).",
  "Erstellt STACKIT Observability im zentralen Management-Projekt. Diese Instanz wird derzeit nicht automatisch für das Cluster-Monitoring wiederverwendet (Issue #88). Der STACKIT Telemetry Router gehört separat zur Audit-Protokollierung.":
    "Creates STACKIT Observability in the central management project. This instance is not currently reused automatically for cluster monitoring (issue #88). STACKIT Telemetry Router belongs separately to audit logging.",
  "Erwarteter Wert": "Expected value",
  "Erweiterte Connectivity-Einstellungen": "Advanced connectivity settings",
  "Erweiterte Tunnel-Einstellungen": "Advanced tunnel settings",
  "Es läuft bereits ein Plan in deinem Arbeitsbereich.":
    "A plan is already running in your workspace.",
  "Export fehlgeschlagen.": "Export failed.",
  "Externe IP": "External IP",
  "Externe IP der Ersatz-Appliance": "External IP of the replacement appliance",
  "Externes Netz (CIDR)": "External network (CIDR)",
  "Fest vorgegeben": "Fixed value",
  "Fester Name der Observability-Instanz (optional)":
    "Fixed Observability instance name (optional)",
  "field shared-field": "field shared-field",
  "Finance & Research": "Finance & Research",
  "Firewall-Administrator": "Firewall administrator",
  "Firewall-Regeln": "Firewall rules",
  "Firewall-Zugang initialisieren": "Initialize firewall access",
  "Firewalls je Netzwerkbereich": "Firewalls per network area",
  "Fork bei GitHub erstellen ↗": "Create fork on GitHub ↗",
  "Forks aktualisieren": "Refresh forks",
  "Frei definierbare zusätzliche Tabellen sind kein aktuelles Root-Feature. Statische VPN-Routen werden je VPN-Verbindung konfiguriert. Inter-Region-Verbindungen entstehen nicht automatisch.":
    "Custom additional tables are not currently a root-module feature. Static VPN routes are configured per VPN connection. Inter-region connections are not created automatically.",
  "Freigabe fehlgeschlagen.": "Approval failed.",
  "Freigabe gesperrt. Prüfe den Ausführungsstatus und erstelle bei Bedarf einen neuen Plan.":
    "Approval blocked. Check execution status and create a new plan if needed.",
  "Freigegebener Plan": "Approved plan",
  "Freigegebener Plattformvertrag": "Approved platform contract",
  "Für alle Ordner gilt die unter Grundlagen angegebene technisch verantwortliche Person. Anzeigenamen ändern weder interne Kennungen noch Projektkürzel.":
    "The technical contact from Basics applies to all folders. Display names do not change internal identifiers or project prefixes.",
  "Für die vorhandene Backend-Datei fehlt die verifizierte Bindung. Bitte das bisherige State-Backend wieder zuordnen und gegebenenfalls den Recovery-Export sichern.":
    "The existing backend file has no verified binding. Reassign the previous state backend and preserve the recovery export if needed.",
  "Für diese Aktion benötigst du die Rolle Administrator oder Deployer.":
    "This action requires the Administrator or Deployer role.",
  "Für diese Verknüpfung zuerst ein lokales Projektnetz aktivieren.":
    "Enable a local project network first for this binding.",
  "Für erfahrene Anwender: Issuer, Audience und mindestens eine zusätzliche Eingrenzung müssen zum tatsächlichen Token deiner Pipeline passen. Der neue Entwurf ist vor dem Speichern zu vervollständigen.":
    "For experienced users: the issuer, audience and at least one additional restriction must match your pipeline's actual token. Complete the new draft before saving.",
  "Für Plattformkonfigurationen benötigst du die Rolle Platform Engineer.":
    "Platform configurations require the Platform Engineer role.",
  "Für Public-Projekte ist die öffentliche Egress-Adresse noch nicht qualifiziert. Ein lokales Projektnetz allein liefert keine nachgewiesene Quelladresse für die Observability-ACL.":
    "The public egress address for public projects is not yet qualified. A local project network alone does not provide a verified source address for the Observability ACL.",
  "Für spätere Instanzen fest vorgegeben.": "Fixed for future instances.",
  Gast: "Guest",
  Gateway: "Gateway",
  "Gateway- und Verbindungsoptionen": "Gateway and connection options",
  "Gateway-Unterstützung": "Gateway support",
  Gegenstellenadresse: "Peer address",
  "geladen. Bestehende Konfigurationswerte bleiben unverändert.":
    "loaded. Existing configuration values remain unchanged.",
  "Gemeinsame interne IP": "Shared internal IP",
  "Geplante Organisationsstruktur · keine Abfrage bestehender Ressourcen":
    "Planned organization structure · No existing resources queried",
  "Geprüft am": "Checked on",
  "Geprüftes Identitätsmerkmal": "Verified identity attribute",
  "Geschützte Deployment-Zugänge": "Protected deployment credentials",
  "Gespeicherte Konfiguration": "Saved configuration",
  "Gespeicherte Konfiguration aus der Datenbank löschen? Der aktuelle Entwurf bleibt erhalten.":
    "Delete the saved configuration from the database? The current draft is retained.",
  "Gespeicherte Konfiguration auswählen": "Select saved configuration",
  "Gespeicherte Konfiguration gelöscht. Der aktuelle Entwurf bleibt erhalten.":
    "Saved configuration deleted. The current draft is retained.",
  "Gespeicherte Konfiguration öffnen": "Open saved configuration",
  "Gespeicherte Konfiguration, Ziel und Zugang nachvollziehbar verbinden.":
    "Bind a saved configuration, target and credentials with traceable evidence.",
  "Gespeicherte Konfigurationen": "Saved configurations",
  "Gespeicherten Zugang wählen": "Select saved credentials",
  "Gesperrt · Kein Cloud-Plan ausgeführt": "Blocked · No cloud plan executed",
  GET: "GET",
  "Getrennte Netzwerkbereiche für regulierte und gemeinsam genutzte Workloads.":
    "Separate network areas for regulated and shared workloads.",
  "Getrennte Netzwerkbereiche und Projekt-Templates für verschiedene Bereiche innerhalb einer Organisation.":
    "Separate network areas and project templates for different areas within an organization.",
  "Getrennte Umgebungen für Produktion, Test und Entwicklung mit Firewall.":
    "Separate production, test and development environments with a firewall.",
  "Gib einen Profilnamen an und wähle eine JSON-Schlüsseldatei mit höchstens 24 KiB.":
    "Enter a profile name and select a JSON key file of at most 24 KiB.",
  Git: "Git",
  "Git-Leistungsklasse": "Git service plan",
  "Git-Service": "Git service",
  "Git-Version": "Git version",
  gitFlavors: "gitFlavors",
  "GitHub hat den Commit abgelehnt: mögliche parallele Änderung oder Branch-Regel. Dein Entwurf bleibt erhalten. Bitte den GitHub-Stand prüfen.":
    "GitHub rejected the commit: a concurrent change or branch rule may be responsible. Your draft is retained. Check the GitHub version.",
  "GitHub ist derzeit nicht verfügbar.": "GitHub is currently unavailable.",
  "GitHub verbinden": "Connect GitHub",
  "GitHub-Actions-Zugang hinzufügen": "Add GitHub Actions access",
  "GitHub-Anfrage läuft …": "GitHub request in progress …",
  "GitHub-Forks": "GitHub forks",
  "GitHub-Repository": "GitHub repository",
  "GitHub-Vertrauensregel übernehmen": "Use GitHub trust rule",
  "GitHubs Zugriffslimit ist erreicht. Bitte später erneut versuchen.":
    "GitHub's rate limit has been reached. Please try again later.",
  "Größte Präfixlänge": "Largest prefix length",
  Grundlagen: "Basics",
  "Gültigkeit (Stunden)": "Validity (hours)",
  "header-user account": "header-user account",
  Herkunft: "Source",
  "Hier sind noch keine optionalen Komponenten aktiviert.":
    "No optional components are enabled here yet.",
  "Hinterlege den STACKIT-Service-Account für deine späteren Deployments. Nur du kannst diese Profile in deinem Arbeitsbereich verwalten.":
    "Store the STACKIT service account for your later deployments. Only you can manage these profiles in your workspace.",
  hinzufügen: "add",
  "Hinzufügen:": "Add:",
  Hochverfügbarkeit: "High availability",
  "Hub & Spoke": "Hub & Spoke",
  "Hub & Spoke mit Firewall": "Hub & Spoke with firewall",
  "IaaS-Maschinentypen": "IaaS machine types",
  "IaaS-Zonen": "IaaS zones",
  "Ich bestätige: Zielorganisation und State-Zuordnung passen zur Landing Zone.":
    "I confirm: the target organization and state binding match the landing zone.",
  "Identität der Pipeline": "Pipeline identity",
  Identitätsaussteller: "Identity issuer",
  Identitätsbedingungen: "Identity conditions",
  "Im Fork speichern": "Save to fork",
  "Im gewählten S3-Backend fehlt der State. Starte für eine bestehende Landing Zone keinen Bootstrap.":
    "The selected S3 backend has no state. Do not bootstrap an existing landing zone.",
  "Im regionalen Modell müssen Landing-Zone-Projekte ihre Region ausdrücklich angeben. Eine Region kann zunächst ohne SNA vorbereitet werden.":
    "In the regional model, landing-zone projects must explicitly specify their region. A region can initially be prepared without an SNA.",
  "In einen anderen Fork wechseln? Der aktuelle Entwurf wird dort nur als neue Kopie gespeichert.":
    "Switch to another fork? The current draft will only be saved there as a new copy.",
  "info-banner legacy-copy-banner": "info-banner legacy-copy-banner",
  Initialisierung: "Initialization",
  "Installiere die GitHub-App auf dem gewünschten Fork mit „Only select repositories“. Danach hier die Forks aktualisieren. Die Fork-Erstellung bestätigst du direkt bei GitHub.":
    "Install the GitHub App on the desired fork using Only select repositories. Then refresh the forks here. Confirm fork creation directly on GitHub.",
  Instanz: "Instance",
  Instanziierungsvariable: "Instantiation variable",
  Integritätsverfahren: "Integrity algorithm",
  "Interne IP": "Internal IP",
  "Interne IP der Ersatz-Appliance": "Internal IP of the replacement appliance",
  "Interne Weiterleitung über externe Adresse":
    "Internal forwarding via external address",
  "Internes Netz (CIDR)": "Internal network (CIDR)",
  "Invalid connectivity contract": "Invalid connectivity contract",
  "IP-Version": "IP version",
  "Issue #": "Issue #",
  "Ist genau gleich": "Equals exactly",
  "Jede Region enthält ihre STACKIT Network Areas (SNAs) und die zugehörigen Connectivity-Dienste. Gleiche SNA-Kennungen verbinden Regionen nicht automatisch.":
    "Each region contains its STACKIT Network Areas (SNAs) and associated connectivity services. Matching SNA identifiers do not connect regions automatically.",
  Katalogregion: "Catalogue region",
  Katalogzugang: "Catalogue credentials",
  "Live-Produktoptionen sind nicht verfügbar. Du kannst den Entwurf weiter bearbeiten. Prüfe für aktuelle Produktoptionen die Zugänge im Arbeitsbereich.":
    "Live product options are unavailable. You can continue editing the draft. Check workspace credentials for current product options.",
  "Kein aktueller Plan verfügbar. Erstelle und prüfe einen Plan.":
    "No current plan is available. Create and review a plan.",
  "Kein Application Landing Zone Template im aktuellen Entwurf.":
    "No Application Landing Zone Template in the current draft.",
  "Kein Entwurf in diesem Tab": "No draft in this tab",
  "Kein lesender Zugriff auf diese Organisation. Prüfe Organisations-ID und Service-Account-Berechtigungen.":
    "No read access to this organization. Check the organization ID and service-account permissions.",
  "Kein Netz": "No network",
  "Kein passendes Template gefunden": "No matching template found",
  "Kein Projektnetz": "No project network",
  "Kein Rollenkatalog geladen und keine eigene Projektrolle definiert.":
    "No role catalogue loaded and no custom project role defined.",
  "Kein VPN-Gateway konfiguriert.": "No VPN gateway configured.",
  "Kein zugängliches Referenzprojekt gefunden.":
    "No accessible reference project found.",
  "Keine Berechtigung für diese Ausgabe.":
    "You are not authorized to view this output.",
  "keine Einträge": "no entries",
  "Keine Einträge": "No entries",
  "Keine Gültigkeit bestätigt": "No validity confirmed",
  "Keine Konfigurationen gespeichert.": "No configurations saved.",
  "Keine offenen Einladungen.": "No pending invitations.",
  "Keine Projekte in dieser Konfiguration": "No projects in this configuration",
  "Keine Rollen für diesen Filter.": "No roles match this filter.",
  Kennung: "Identifier",
  "Kennung ändern": "Change identifier",
  "Kennung der neuen VPN-Verbindung": "New VPN connection identifier",
  "Kennung und zugehörige Namespace-Referenzen umbenennen?":
    "Rename the identifier and associated namespace references?",
  "Kennzeichnet den Einsatzzweck und ergänzt den Ressourcennamen: dev, test, staging oder prod.":
    "Indicates the purpose and extends the resource name: dev, test, staging or prod.",
  Kennzeichnungen: "Labels",
  "Kleinbuchstaben, Ziffern und Bindestriche. Jede Kennung darf nur einmal vorkommen.":
    "Lowercase letters, digits and hyphens. Each identifier must be unique.",
  "Kleinste Präfixlänge": "Smallest prefix length",
  Knotengruppen: "Node pools",
  "Komponente hinzufügen": "Add component",
  "Komponente hinzufügen in": "Add component to",
  "Konfiguration erstellen": "Create configuration",
  "Konfiguration in der Datenbank gespeichert.":
    "Configuration saved to the database.",
  "Konfiguration konnte nicht geladen werden.":
    "Could not load the configuration.",
  "Konfiguration prüfen": "Review configuration",
  "Konfiguration schließen:": "Close configuration:",
  "Konfiguration speichern": "Save configuration",
  "Speicheroptionen öffnen →": "Open save options →",
  "Der aktuelle Entwurf enthält nicht gespeicherte Änderungen. Die Vorbereitung verwendet den gespeicherten Stand ohne diese Änderungen. Trotzdem fortfahren?":
    "The current draft contains unsaved changes. Preparation uses the saved version without those changes. Continue anyway?",
  "Konfiguration wechseln? Nicht gespeicherte Änderungen am Entwurf gehen verloren.":
    "Switch configuration? Unsaved draft changes will be lost.",
  "Konfiguration wird validiert": "Validating configuration",
  "Konfigurationen →": "Configurations →",
  "Konfigurationen in deinem Arbeitsbereich speichern und wieder öffnen.":
    "Save and reopen configurations in your workspace.",
  "Konfigurationen konnten nicht geladen werden. Bitte aktualisieren.":
    "Could not load configurations. Please refresh.",
  "Konfigurations-Commit": "Configuration commit",
  "Konfigurationsdaten ansehen": "View configuration data",
  Konfigurationsschritte: "Configuration steps",
  Konfigurieren: "Configure",
  Kontaktadresse: "Contact address",
  Kubernetes: "Kubernetes",
  "Kubernetes automatisch aktualisieren": "Update Kubernetes automatically",
  "Kubernetes-Dienstkonto": "Kubernetes service account",
  "Kubernetes-Namespace-Dienste": "Kubernetes namespace services",
  "Kubernetes-Namespace-Name": "Kubernetes namespace name",
  "Kubernetes-Speicherklasse": "Kubernetes storage class",
  "Kubernetes-Werkzeug installieren": "Install Kubernetes tool",
  "Kubernetes-Zugriff": "Kubernetes access",
  kubernetesVersions: "kubernetesVersions",
  "Landing Zone": "Landing Zone",
  "Landing Zone Configurator": "Landing Zone Configurator",
  "Landing Zone entfernen": "Remove landing zone",
  "Landing Zones": "Landing Zones",
  "Landing Zones bilden deine Workloads ab. Sandboxes bieten Platz zum Experimentieren.":
    "Landing zones represent your workloads. Sandboxes provide space for experimentation.",
  "Landing Zones mit zentraler Netzwerkanbindung. In Standalone bleibt dieser Ordner leer.":
    "Landing zones with a central network connection. This folder stays empty in standalone configurations.",
  "Landing-Zone-Projekte": "Landing-zone projects",
  "Laufwerksgröße (GB)": "Disk size (GB)",
  "Lege fest, was vorgegeben ist und was ein Application Owner bei der Bestellung auswählen darf. Alle weiteren Einstellungen, Region und SNA bleiben fest. Organisation und verantwortliche Person stammen später aus dem verifizierten Kontext.":
    "Specify fixed values and what an Application Owner may select when ordering. All other settings, the region and SNA remain fixed. The organization and responsible person come from the verified context later.",
  "Legt eine neue Konfiguration an.": "Creates a new configuration.",
  Leistungsklasse: "Service plan",
  "Leistungsplan und Verfügbarkeitszonen müssen in der gewählten Region verfügbar sein. Diese Produktkataloge werden hier noch nicht live abgefragt.":
    "The service plan and availability zones must be available in the selected region. These product catalogues are not yet queried live here.",
  "Lesbarer Name im Konfigurator, z. B. Kundenportal. Die Ressourcennamen entstehen aus den Kürzeln und der Umgebung.":
    "Readable name in the configurator, for example Customer portal. Resource names are derived from prefixes and the environment.",
  "Lesbarer Unternehmensname für die Konfiguration.":
    "Readable company name for the configuration.",
  Leseberechtigte: "Readers",
  "Link kopieren": "Copy link",
  "Link kopiert.": "Link copied.",
  "Lokal, ohne SNA": "Local, without SNA",
  "Lokale Adresse": "Local address",
  "Lokale Subnetze": "Local subnets",
  "Lokale Vorschau des späteren Bestellformulars. Es werden keine Ressourcen erstellt und keine Cloud-Zugriffe ausgeführt. Veröffentlichung und Bestellungen für Application Landing Zones folgen separat.":
    "Local preview of the future order form. No resources are created and no cloud access is performed. Publishing and ordering Application Landing Zones follow separately.",
  "Lokaler Entwurf": "Local draft",
  "Lokales Projektnetz anlegen": "Create local project network",
  machineImages: "machineImages",
  machineTypes: "machineTypes",
  Management: "Management",
  "Management und aktivierte Plattformdienste. Anzeigename: 1–40 Zeichen.":
    "Management and enabled platform services. Display name: 1–40 characters.",
  "Management-State-Bucket · Anlage im ersten Apply":
    "Management state bucket · Created during first Apply",
  Mandantentrennung: "Tenant isolation",
  Maschinentyp: "Machine type",
  "Maximal 100 Vorbereitungen. Entferne zuerst nicht mehr benötigte Einträge.":
    "At most 100 preparations. Remove unused entries first.",
  "Maximale Anzahl": "Maximum count",
  "Mehrere Netzwerkbereiche": "Multiple network areas",
  "Mehrere Netzwerkbereiche verwalten": "Manage multiple network areas",
  "Mehrere Regionen": "Multiple regions",
  "Melde dich an, um eigene Zugänge zu verwalten.":
    "Sign in to manage your credentials.",
  "Melde dich an, um einen Arbeitsbereich zu öffnen oder zu erstellen.":
    "Sign in to open or create a workspace.",
  "Melde dich oben an, um Deployments vorzubereiten. GitHub ist dafür nicht erforderlich.":
    "Sign in above to prepare deployments. GitHub is not required.",
  "Melde dich über die Schaltfläche oben an. Auch bei deiner ersten Anmeldung wird dein Benutzer automatisch angelegt. Danach kannst du die Einladung prüfen und bestätigen.":
    "Sign in using the button above. Your user is created automatically on first sign-in. You can then review and confirm the invitation.",
  "Metrikaufbewahrung (Tage)": "Metric retention (days)",
  Metrikpfad: "Metric path",
  Metrikquellen: "Metric sources",
  "Mindestens ein Mitglied muss die Mitgliederverwaltung behalten.":
    "At least one member must retain member-management permissions.",
  "Mindestversion von Kubernetes": "Minimum Kubernetes version",
  "Minimale Anzahl": "Minimum count",
  "Missing root element": "Missing root element",
  "Mit GitHub anmelden": "Sign in with GitHub",
  "Mit STACKIT anmelden": "Sign in with STACKIT",
  "STACKIT bestätigen": "Confirm STACKIT",
  "Du bist im Configurator angemeldet. Für geschützte STACKIT-Aktionen ist eine aktuelle Bestätigung erforderlich.":
    "You are signed in to the Configurator. Protected STACKIT actions require a current confirmation.",
  Mitglied: "Member",
  "Mitglied einladen": "Invite member",
  "Mitglied entfernen": "Remove member",
  Benutzerverwaltung: "User management",
  "Mitglieder in": "Members in",
  "Mitglieder verwalten": "Manage members",
  "Mitgliedschaft speichern": "Save membership",
  Modus: "Mode",
  "muted empty-folder": "muted empty-folder",
  "muted topology-note": "muted topology-note",
  "Nach Treffer nicht weiter prüfen": "Stop checking after match",
  "Nächster Router über die Firewall": "Next router via firewall",
  Name: "Name",
  "Name der Ersatz-Appliance": "Replacement appliance name",
  "Name der Konfiguration": "Configuration name",
  "Name der neuen Vertrauensregel": "New trust rule name",
  "Name der Vertrauensregel": "Trust rule name",
  "Name des Arbeitsbereichs": "Workspace name",
  "Name des Templates": "Template name",
  "Name für das separate Projekt zum Experimentieren.":
    "Name for the separate experimentation project.",
  Namensauflösung: "Name resolution",
  Namenspräfix: "Name prefix",
  "Namenspräfix für Ressourcen:": "Resource name prefix:",
  namespaceServices: "namespaceServices",
  "nav-item active": "nav-item active",
  Netzgröße: "Network size",
  "Netzgröße (IPv4-Präfixlänge)": "Network size (IPv4 prefix length)",
  Netzwerk: "Network",
  "Netzwerk-Hub": "Network hub",
  Netzwerkbereich: "Network area",
  Netzwerkschnittstelle: "Network interface",
  Netzwerkschnittstellen: "Network interfaces",
  Netzwerkzuordnung: "Network assignment",
  "Neue eindeutige Kennung. Dies kann Ressourcenadressen ändern.":
    "New unique identifier. This may change resource addresses.",
  "Neue Kennung für": "New identifier for",
  "Neue Konfiguration": "New configuration",
  "Neue Kopie vorbereiten": "Prepare new copy",
  "Neue Landing Zone": "New landing zone",
  "Neue Sandbox": "New sandbox",
  "Neue Vertrauensregel": "New trust rule",
  "Neues Projekt": "New project",
  "nicht aktiviert": "not enabled",
  "Nicht gebunden": "Not bound",
  "Nicht gesetzt": "Not set",
  "Gesamten Vorschlag übernehmen": "Accept entire proposal",
  "Ausgewählte Felder übernehmen": "Accept selected fields",
  "{{selected}} von {{total}} Feldern ausgewählt.":
    "{{selected}} of {{total}} fields selected.",
  "Nicht ausgewählte Vorschläge bleiben für später erhalten.":
    "Unselected suggestions remain available for later.",
  "Diese Feldauswahl kann nicht sicher übernommen werden. Wähle zusammengehörige Pflichtfelder gemeinsam; die Konfiguration bleibt unverändert.":
    "This field selection cannot be accepted safely. Select related required fields together; the configuration remains unchanged.",
  "nicht im geladenen Katalog": "not in the loaded catalogue",
  "nicht unterstützt": "unsupported",
  "Nicht verfügbar": "Unavailable",
  "Noch auszufüllen": "Still required",
  "Noch erforderlich: geschützte Tunnel-Schlüssel, Einrichtung der Gegenstelle und Prüfung der Erreichbarkeit":
    "Still required: protected tunnel keys, peer configuration and reachability verification",
  "Noch kein passender Fork gefunden. Prüfe die App-Installation":
    "No matching fork found yet. Check the app installation",
  "Noch keine Application Landing Zone Templates definiert.":
    "No Application Landing Zone Templates defined yet.",
  "Noch keine Bestellungen.": "No orders yet.",
  "Noch keine eigene Ausführung": "No personal execution yet",
  "Noch keine kompatiblen Konfigurationen vorhanden.":
    "No compatible configurations yet.",
  "Noch keine OpenTofu-Ausgabe vorhanden.": "No OpenTofu output yet.",
  "Noch keine persönlichen Zugänge geladen.":
    "No personal credentials loaded yet.",
  "Noch keine veröffentlichten Application Landing Zone Templates.":
    "No published Application Landing Zone Templates yet.",
  "Noch keine Vorbereitungen geladen.": "No preparations loaded yet.",
  "Noch nicht abgeschlossen": "Not completed yet",
  "Noch nicht ermittelt": "Not determined yet",
  "noopener noreferrer": "noopener noreferrer",
  "Nur ausgewählte Rollen": "Selected roles only",
  "Nur leere, unbestätigte Arbeitsbereiche ohne weitere Mitglieder können gelöscht werden. Entferne zunächst weitere Mitglieder. Konfigurationen, Zugänge oder Deployment-Daten verhindern das Löschen.":
    "Only empty, unverified workspaces without additional members can be deleted. Remove additional members first. Configurations, credentials or deployment data prevent deletion.",
  "Nur Tokens dieses vertrauenswürdigen OIDC-Ausstellers sollen akzeptiert werden.":
    "Only tokens from this trusted OIDC issuer should be accepted.",
  Observability: "Observability",
  "Observability bereitstellen": "Provision Observability",
  "Observability stellt zentrales Monitoring bereit. Die separate Audit-Protokollierung nutzt einen Telemetry Router, der Audit-Ereignisse an STACKIT Logs und das Object-Storage-Archiv verteilt. Der Archiv-Bucket gehört auch bei deaktivierter Audit-Protokollierung zur Management-Infrastruktur.":
    "Observability provides central monitoring. Separate audit logging uses a Telemetry Router to distribute audit events to STACKIT Logs and the Object Storage archive. The archive bucket belongs to management infrastructure even when audit logging is disabled.",
  "Observability-Starter-EU01": "Observability-Starter-EU01",
  observabilityPlans: "observabilityPlans",
  "oder lade weitere Repositories": "or load more repositories",
  "Offene Einladungen": "Pending invitations",
  "Öffentliche IP zuweisen": "Assign public IP",
  "Öffentliche IP-Adresse der Gegenstelle": "Peer public IP address",
  "Öffentlicher SSH-Schlüssel": "Public SSH key",
  "Öffne eine gespeicherte Konfiguration oder beginne mit einem Template.":
    "Open a saved configuration or start with a template.",
  öffnen: "open",
  Öffnen: "Open",
  "Ohne eigene Einstellung ist diese Sperre im Accelerator eingeschaltet. Aufbewahrungsregeln vor dem Deployment prüfen.":
    "Without a custom setting, this protection is enabled in the accelerator. Review retention rules before deployment.",
  "Ohne Plattformvertrag · Plan gesperrt":
    "No platform contract · Plan blocked",
  "Ohne Vertragsbindung · Plan gesperrt": "No contract binding · Plan blocked",
  "OpenTofu hat die Konfiguration abgewiesen.":
    "OpenTofu rejected the configuration.",
  "OpenTofu initialisiert": "Initializing OpenTofu",
  "OpenTofu konnte die Provider nicht initialisieren.":
    "OpenTofu could not initialize the providers.",
  "OpenTofu konnte keinen vollständigen Plan erstellen. Prüfe die Rechte des Zugangs und die Konfiguration.":
    "OpenTofu could not create a complete plan. Check credential permissions and the configuration.",
  "OpenTofu-Ausgabe": "OpenTofu output",
  "OpenTofu-Ausgabe wird geladen…": "Loading OpenTofu output…",
  "Optional: Eine externe Pipeline darf sich mit ihrem kurzlebigen OIDC-Token am Management-Service-Account der Landing Zone anmelden. Sie erhält dessen Berechtigungen. Für eine kleine Landing Zone und den aktuellen Configurator-Runner ist diese Komponente nicht erforderlich.":
    "Optional: an external pipeline can sign in to the landing zone's management service account using its short-lived OIDC token. It receives that account's permissions. This component is unnecessary for a small landing zone and the current configurator runner.",
  "Optionale Komponenten": "Optional components",
  Ordner: "Folders",
  Organisation: "Organization",
  "Organisation · Bezeichnung aus Konfiguration":
    "Organization · Name from configuration",
  "Organisation / Unternehmen": "Organization / company",
  "Organisations-ID": "Organization ID",
  Organisationsauditoren: "Organization auditors",
  Organisationsverantwortliche: "Organization owners",
  "Originale Accelerator-Quelldaten ansehen":
    "View original accelerator source data",
  "panel common-editor": "panel common-editor",
  "panel fork-workspace": "panel fork-workspace",
  "Passe deine Landing Zone an. Die Strukturansicht aktualisiert sich mit deinen Angaben.":
    "Customize your landing zone. The structure view updates with your details.",
  "Passendes Ziel wählen": "Select matching target",
  "Persönliche STACKIT-Service-Accounts für spätere Deployments verwalten.":
    "Manage personal STACKIT service accounts for later deployments.",
  "Persönlicher Arbeitsbereich": "Personal workspace",
  "Persönlicher Zugang": "Personal credentials",
  "Pflichtangabe bei Bestellung": "Required when ordering",
  "Plan abbrechen": "Cancel plan",
  "Plan abgebrochen": "Plan cancelled",
  "Plan abgelaufen oder keine Gültigkeit bestätigt. Erstelle einen neuen Plan.":
    "The plan expired or has no confirmed validity. Create a new plan.",
  "Plan abgelaufen oder keine Gültigkeit bestätigt. Erstelle und prüfe einen neuen Plan.":
    "The plan expired or has no confirmed validity. Create and review a new plan.",
  "Plan abgeschlossen": "Plan completed",
  "Plan fehlgeschlagen": "Plan failed",
  "Plan fehlgeschlagen.": "Plan failed.",
  "Plan gesperrt": "Plan blocked",
  "Plan läuft": "Plan running",
  "Plan wird berechnet": "Calculating plan",
  "Plan-Ausführung ist in dieser Umgebung noch nicht aktiviert oder nicht verfügbar.":
    "Plan execution is not yet enabled or is unavailable in this environment.",
  "Plan-Input gehört nicht zu dieser Bestellung.":
    "The plan input does not belong to this order.",
  "Plan-Input geprüft · Kein Cloud-Plan ausgeführt":
    "Plan input verified · No cloud plan executed",
  "Plan-Input konnte nicht geprüft werden.": "Could not verify the plan input.",
  "Plan-Input prüfen": "Verify plan input",
  "Pläne konnten nicht geladen werden.": "Could not load plans.",
  Planstatus: "Plan status",
  "Plant eine eigene Secrets-Manager-Instanz für dieses Projekt ein.":
    "Plans a dedicated Secrets Manager instance for this project.",
  "Platform Engineer": "Platform Engineer",
  Plattform: "Platform",
  "Plattform-Grundlage ohne zentralen Netzwerk-Hub mit Vorlagen für eigenständige Projekte und Sandboxes.":
    "Platform foundation without a central network hub, with templates for standalone projects and sandboxes.",
  "Plattform-Kubernetes": "Platform Kubernetes",
  "Plattform-Outputs · JSON-Vertrag": "Platform outputs · JSON contract",
  "Plattformentwurf · zentrale Dienste und Application Landing Zone Templates. Anwendungsprojekte entstehen später durch Bestellungen von Application Ownern.":
    "Platform draft · Shared services and Application Landing Zone Templates. Application projects are created later through orders placed by Application Owners.",
  Plattformrevision: "Platform revision",
  Plattformvertrag: "Platform contract",
  "Plattformvertrag exportieren": "Export platform contract",
  "Plattformvertrag freigeben": "Approve platform contract",
  "Plattformvertrag freigegeben. Es wurden keine Cloud-Ressourcen geändert.":
    "Platform contract approved. No cloud resources were changed.",
  "Plattformvertrag ist zu groß.": "The platform contract is too large.",
  Plattformziel: "Platform target",
  POLICY_BASED: "POLICY_BASED",
  "Policy-based: Pro Verbindung werden die lokalen und entfernten Netze angegeben, deren Verkehr über das VPN laufen soll.":
    "Policy-based: each connection specifies the local and remote networks whose traffic should pass through the VPN.",
  Portweiterleitungen: "Port forwarding",
  POST: "POST",
  "Präfix für Ressourcennamen. Bereits verwendete Kürzel nur bewusst ändern.":
    "Resource name prefix. Change existing prefixes only deliberately.",
  "Präfixlänge des Cluster-Netzes": "Cluster network prefix length",
  "Präfixlänge des Projektnetzes": "Project network prefix length",
  "Private Kubernetes-API über SNA": "Private Kubernetes API via SNA",
  Produktion: "Production",
  "Produktion & Entwicklung": "Production & development",
  "Produktoptionen aktualisieren": "Refresh product options",
  "Produktoptionen für": "Product options for",
  "Produktoptionen konnten nicht geladen werden. Zugang, Projektberechtigungen und Erreichbarkeit prüfen.":
    "Could not load product options. Check credentials, project permissions and reachability.",
  "Profile konnten nicht geladen werden. Bitte aktualisieren.":
    "Could not load profiles. Please refresh.",
  Profilname: "Profile name",
  projectPermissions: "projectPermissions",
  projectRoles: "projectRoles",
  "Projekt ·": "Project ·",
  "Projekt aus der Konfiguration entfernen? Bestehende Ressourcen würden erst durch ein gesondertes Apply geändert.":
    "Remove the project from the configuration? Existing resources would only change through a separate Apply.",
  "Projekt entfernen": "Remove project",
  "Projekt hinzufügen": "Add project",
  "Projekt-Templates": "Project templates",
  Projektart: "Project type",
  "Projektart und Zielordner ändern? Bei bestehenden Ressourcen kann dies einen Umzug oder Ersatz auslösen. Ein Apply wird nicht gestartet.":
    "Change project type and target folder? Existing resources may be moved or replaced. No Apply will be started.",
  Projektberechtigungen: "Project permissions",
  "Projektdienste und Rechte": "Project services and permissions",
  Projekte: "Projects",
  "Projekte (Bestand)": "Projects (existing)",
  "Projekte & Sandboxes": "Projects & sandboxes",
  Projektkürzel: "Project prefix",
  Projektname: "Project name",
  Projektnetz: "Project network",
  Projektrollen: "Project roles",
  "Projektrollen durchsuchen": "Search project roles",
  Projektverantwortlich: "Project owner",
  "Projektverantwortliche Person (verifizierte STACKIT-Identität)":
    "Project owner (verified STACKIT identity)",
  "Projektverantwortliche Person wird bei der Instanziierung zugeordnet":
    "The project owner is assigned during instantiation",
  Protokoll: "Protocol",
  "Protokollaufbewahrung (Tage)": "Log retention (days)",
  Prüfen: "Check",
  "Prüfung abgeschlossen. Bitte beachte das Ergebnis am Profil.":
    "Check completed. Please review the result on the profile.",
  "Prüfung läuft …": "Checking …",
  "Prüfung nicht erfolgreich.": "Check unsuccessful.",
  Public: "Public",
  "Public-Projekte sind unabhängig vom zentralen Netzwerk. Corporate-Projekte gehören zu einem vorhandenen Bereich ihrer Region. Sandboxes sind eigenständige Experimentierprojekte.":
    "Public projects are independent of the central network. Corporate projects belong to an existing area in their region. Sandboxes are standalone experimentation projects.",
  PUT: "PUT",
  "Quellauswahl umkehren": "Invert source selection",
  Quellnetz: "Source network",
  Quellport: "Source port",
  "Referenzprojekt-ID": "Reference project ID",
  "Regeln für Kubernetes-Secrets": "Kubernetes secret rules",
  Region: "Region",
  "Region hinzufügen": "Add region",
  "Region wählen": "Select region",
  "Region:": "Region:",
  "Regionale Netzwerk-Hubs und Projekt-Templates für eu01 und eu02.":
    "Regional network hubs and project templates for eu01 and eu02.",
  Regionen: "Regions",
  "Registrierung fehlgeschlagen.": "Registration failed.",
  Reihenfolge: "Order",
  "Required standalone template is missing":
    "Required standalone template is missing",
  Ressourcen: "Resources",
  "Ressourcen-ID": "Resource ID",
  Ressourcenart: "Resource type",
  Revision: "Revision",
  Richtung: "Direction",
  Rolle: "Role",
  Rollen: "Roles",
  "Rollen bearbeiten": "Edit roles",
  "Rollen bearbeiten:": "Edit roles:",
  "Rollen für die projektverantwortliche Person": "Roles for the project owner",
  "Rollen:": "Roles:",
  Rollenzuweisungen: "Role assignments",
  ROUTE_BASED: "ROUTE_BASED",
  "Route-based: Pro Verbindung werden die statischen Routen zu den entfernten Netzen konfiguriert.":
    "Route-based: each connection configures static routes to remote networks.",
  Routen: "Routes",
  Routing: "Routing",
  "Routing-Tabellen und Routen": "Routing tables and routes",
  "Routing:": "Routing:",
  Routingverfahren: "Routing mode",
  "Runner wird vorbereitet": "Preparing runner",
  S3: "S3",
  "S3 Access Key": "S3 Access Key",
  "S3 Secret Access Key": "S3 Secret Access Key",
  "S3-Backend registriert. Es wurde kein Plan oder Apply ausgeführt.":
    "S3 backend registered. No Plan or Apply was executed.",
  "S3-Lockfile": "S3 lockfile",
  Sandbox: "Sandbox",
  "Sandbox entfernen": "Remove sandbox",
  "Sandbox-Einstellungen bleiben vorerst fest vorgegeben. Ihre Parameter müssen gesondert gegen das Sandbox-Modul qualifiziert werden.":
    "Sandbox settings remain fixed for now. Their parameters must be qualified separately against the sandbox module.",
  "Sandbox-Name": "Sandbox name",
  "Sandbox-Projekte zum Experimentieren.":
    "Sandbox projects for experimentation.",
  "Sandbox-Verantwortlich": "Sandbox owner",
  Sandboxes: "Sandboxes",
  "Sandboxes haben ein eigenes Ressourcenmodell. Für eine andere Art ein neues Projekt anlegen.":
    "Sandboxes have their own resource model. Create a new project for another type.",
  Schlüsselaustausch: "Key exchange",
  "Schlüsselaustausch-Gruppen": "Key exchange groups",
  Schlüsselbund: "Key ring",
  Schlüsselname: "Key name",
  Schlüsselversion: "Key version",
  Schlüsselwechselintervall: "Key rotation interval",
  "Secrets Manager bereitstellen": "Provision Secrets Manager",
  "Secrets Manager integrieren": "Integrate Secrets Manager",
  "Secrets Manager vorsehen": "Include Secrets Manager",
  "Service-Account-Föderation": "Service account federation",
  "Service-Account-Föderation für CI/CD":
    "Service account federation for CI/CD",
  "Service-Account-Schlüssel (JSON)": "Service account key (JSON)",
  "shared-field optional-field": "shared-field optional-field",
  "Sicher gespeichert · Berechtigungen noch nicht geprüft":
    "Securely saved · Permissions not yet verified",
  "Sicher gespeichert · letzte Prüfung siehe unten":
    "Securely saved · Latest check below",
  Sicherheit: "Security",
  "SKE-Betriebssysteme": "SKE operating systems",
  "SKE-Knoten: Betriebssysteme": "SKE nodes: operating systems",
  "SKE-Maschinentypen": "SKE machine types",
  "SKE-Speichertypen": "SKE storage types",
  "SKE-Zonen": "SKE zones",
  SNA: "SNA",
  "SNAs trennen beispielsweise Produktion, Entwicklung oder Mandanten. Corporate-Projekte referenzieren ihre Kennung.":
    "SNAs separate production, development or tenants, for example. Corporate projects reference their identifiers.",
  "Speicher-Leistungsklasse": "Storage service plan",
  "Speichern und zur Bereitstellung": "Save and prepare deployment",
  Speicherort: "Storage location",
  "Speichert eine neue Revision der geöffneten Konfiguration.":
    "Saves a new revision of the open configuration.",
  Speichertyp: "Storage type",
  "Speicherung unvollständig · bitte löschen und neu anlegen":
    "Save incomplete · Please delete and recreate",
  "Speicherziel:": "Save target:",
  "SSH-Schlüsseldatei auf dem Runner": "SSH key file on the runner",
  "Stabile ID innerhalb dieser Konfiguration, z. B. kundenportal-prod. Sie ordnet die Landing Zone ihrem Deployment zu. Nach dem ersten Deployment nur mit geplanter Migration ändern.":
    "Stable ID within this configuration, for example customerportal-prod. It associates the landing zone with its deployment. After the first deployment, change it only with a planned migration.",
  STACKIT: "STACKIT",
  "STACKIT – zum Arbeitsbereich": "STACKIT – go to workspace",
  "STACKIT Accelerator": "STACKIT Accelerator",
  "STACKIT Git": "STACKIT Git",
  "STACKIT hat die Anmeldung abgelehnt. Prüfe, ob der Schlüssel gültig und aktiv ist.":
    "STACKIT rejected sign-in. Check whether the key is valid and active.",
  "STACKIT ist momentan nicht erreichbar oder hat unerwartet geantwortet. Bitte später erneut prüfen.":
    "STACKIT is currently unreachable or returned an unexpected response. Please check again later.",
  "STACKIT Kubernetes Engine": "STACKIT Kubernetes Engine",
  "STACKIT Network Area": "STACKIT Network Area",
  "STACKIT Network Area (SNA, Einzelkonfiguration)":
    "STACKIT Network Area (SNA, single configuration)",
  "STACKIT Network Area (SNA)": "STACKIT Network Area (SNA)",
  "STACKIT Network Areas (SNAs)": "STACKIT Network Areas (SNAs)",
  "STACKIT Observability": "STACKIT Observability",
  "Namespace des Plattformvertrags": "Platform contract namespace",
  "STACKIT Organisations-ID": "STACKIT organization ID",
  "STACKIT Region, in der die Ressourcen angelegt werden sollen.":
    "STACKIT region where resources should be created.",
  "STACKIT VPN": "STACKIT VPN",
  "STACKIT VPN ·": "STACKIT VPN ·",
  "STACKIT VPN hinzufügen": "Add STACKIT VPN",
  "STACKIT VPN-Dokumentation": "STACKIT VPN documentation",
  "STACKIT VPN-Gateway erstellen": "Create STACKIT VPN gateway",
  "STACKIT-Angebote können derzeit im persönlichen Arbeitsbereich geladen werden. Für diesen Organisationsarbeitsbereich muss zunächst die STACKIT-Zuordnung verifiziert werden.":
    "STACKIT offerings can currently be loaded in the personal workspace. This organizational workspace first requires verification of its STACKIT assignment.",
  "STACKIT-Anmeldung": "STACKIT sign-in",
  "STACKIT-Anmeldung derzeit nicht erreichbar.":
    "STACKIT sign-in is currently unavailable.",
  "STACKIT-Anmeldung fehlgeschlagen. Bitte erneut versuchen.":
    "STACKIT sign-in failed. Please try again.",
  "STACKIT-Anmeldung nicht abgeschlossen. Bitte erneut versuchen.":
    "STACKIT sign-in was not completed. Please try again.",
  "STACKIT-Identität": "STACKIT identity",
  "STACKIT-Organisations-ID:": "STACKIT organization ID:",
  "STACKIT-Produktkataloge werden geladen.":
    "Loading STACKIT product catalogues.",
  "STACKIT-Produktoptionen laden": "Load STACKIT product options",
  "STACKIT-Projektberechtigungen": "STACKIT project permissions",
  "STACKIT-Projektrollen": "STACKIT project roles",
  "STACKIT-Provider: Service-Account-Föderation":
    "STACKIT provider: service account federation",
  "STACKIT-Rollenvorlage": "STACKIT role template",
  "STACKIT-Seite: Gateway und konfigurierte Verbindungen":
    "STACKIT side: gateway and configured connections",
  "STACKIT-Standard": "STACKIT default",
  Staging: "Staging",
  Standalone: "Standalone",
  "Standalone-Projekte werden ohne Anbindung an einen zentralen Netzwerk-Hub erstellt. Dafür setzen wir die Netzwerkzuordnung der Vorlage ausdrücklich auf eigenständig.":
    "Standalone projects are created without a connection to a central network hub. The template's network assignment is explicitly set to standalone for this purpose.",
  Standard: "Default",
  "Standard-DNS-Resolver": "Default DNS resolver",
  "Standard-Gültigkeit (Sekunden)": "Default validity (seconds)",
  "Standard-Präfixlänge": "Default prefix length",
  Standardregion: "Default region",
  "State-Backend": "State backend",
  "State-Backends konnten nicht geladen werden.":
    "Could not load state backends.",
  "State-Key": "State key",
  "State-Locking": "State locking",
  "State-Migration": "State migration",
  "State-Prüfung fehlgeschlagen.": "State check failed.",
  "State-Sicherung oder Backend-Migration fehlgeschlagen. Prüfe die Wiederherstellung vor weiteren Aktionen.":
    "State backup or backend migration failed. Check recovery before taking further action.",
  "State-Zuordnung aktualisieren": "Refresh state binding",
  "State-Zuordnung aktualisiert.": "State binding refreshed.",
  "Statische Routen": "Static routes",
  "Statistik aktivieren": "Enable statistics",
  "Status unbekannt": "Unknown status",
  "step active": "step active",
  "steps shared-steps": "steps shared-steps",
  "Struktur deiner Landing Zone": "Your landing zone structure",
  "Struktur deiner Plattform": "Your platform structure",
  "Komponenten in {{value0}}": "Components in {{value0}}",
  "Unbenannte Komponente": "Unnamed component",
  "DNS-Zone": "DNS zone",
  "VPN-Gateway": "VPN gateway",
  "STACKIT Logs": "STACKIT Logs",
  "Telemetry Router": "Telemetry Router",
  "Object Storage Bucket": "Object storage bucket",
  "Kubernetes-Cluster": "Kubernetes cluster",
  "KMS-Schlüsselbund": "KMS keyring",
  "KMS-Schlüssel": "KMS key",
  "Virtuelle Maschine": "Virtual machine",
  "Stündliche Metriken aufbewahren (Tage)": "Hourly metric retention (days)",
  Subdomain: "Subdomain",
  "Suche zurücksetzen": "Reset search",
  "summary-list plan-counts": "summary-list plan-counts",
  "Systemabbild automatisch aktualisieren": "Update system image automatically",
  "Systemabbild-ID": "System image ID",
  "Systemkomponenten zulassen": "Allow system components",
  "Systemlaufwerk (GB)": "System disk (GB)",
  "Projektrolle der Workload-Automation": "Workload automation project role",
  "Technisch verantwortlich": "Technical contact",
  "Technische STACKIT-Zugänge konnten nicht geladen werden.":
    "Could not load technical STACKIT credentials.",
  "Technischer STACKIT-Zugang": "Technical STACKIT credentials",
  "Template ·": "Template ·",
  "Template-Übersicht": "Template overview",
  "Template auswählen:": "Select template:",
  "Template bearbeiten:": "Edit template:",
  "Ausgewähltes Template": "Selected template",
  "Wähle ein Template aus, um seine Einstellungen zu bearbeiten.":
    "Select a template to edit its settings.",
  "Lokales Netz": "Local network",
  "Ohne lokales Netz": "No local network",
  "Lokales Netz: Accelerator-Standard": "Local network: accelerator default",
  "Keine zentrale Netzanbindung": "No central network connection",
  "Eigenständige Sandbox": "Independent sandbox",
  "Zielordner nicht definiert": "Target folder not defined",
  "SNA nicht gefunden": "SNA not found",
  "Anwendungsprojekte entstehen erst durch Bestellungen.":
    "Application projects are created only through orders.",
  "Template ansehen": "View template",
  "Template entfernen": "Remove template",
  "Template hinzufügen": "Add template",
  "Template wählen": "Select template",
  "Name der neuen Vorlage": "New template name",
  "Die technische Kennung wird automatisch aus dem Namen erstellt.":
    "The identifier is generated from the name.",
  "Gib einen Vorlagennamen mit maximal 256 Zeichen ein.":
    "Enter a template name of up to 256 characters.",
  "Template-Kennung": "Template identifier",
  "Template-Kennung:": "Template identifier:",
  Templates: "Templates",
  "Templates durchsuchen": "Search templates",
  tenantId: "tenantId",
  "Terraform-Variablen · JSON": "Terraform variables · JSON",
  Test: "Test",
  "Testeingaben zurücksetzen": "Reset test inputs",
  "text-button danger": "text-button danger",
  "tfvars herunterladen": "Download tfvars",
  "Accelerator-Beispiel herunterladen": "Download Accelerator example",
  "Accelerator-Beispiel zum Download bereitgestellt.":
    "Accelerator example ready to download.",
  "Accelerator-Export fehlgeschlagen.": "Accelerator export failed.",
  "Für den Accelerator-Export müssen die Template-Regionen zur nativen Plattformkonfiguration passen. Public/Corporate benötigen bei abweichender Region eine passende Mehrregionen-Konfiguration; Sandboxes verwenden die Plattformregion.":
    "For Accelerator export, template regions must match the native platform configuration. Public/Corporate projects in a different region require a matching multi-region configuration; Sandboxes use the platform region.",
  "Für den Accelerator-Export die symbolische Observability-Netzbindung durch explizite Zugriffsquellen ersetzen.":
    "For Accelerator export, replace the symbolic Observability network binding with explicit access sources.",
  "Der Accelerator-Download enthält die Plattform und je einen Projekteinstieg pro Application-Template. Beispieladressen und Projektangaben vor Plan/Apply anpassen; nicht benötigte Einträge entfernen. Speichern und Ausführen im Configurator bleiben davon unabhängig.":
    "The Accelerator download includes the platform and one example project per Application template. Before Plan/Apply, replace example addresses and project details; remove unwanted entries. Saving and executing in the Configurator remain separate.",
  "tfvars zum Download bereitgestellt.": "tfvars ready to download.",
  "tfvars-Prüfsumme": "tfvars checksum",
  "Token-Aussteller (Issuer-URL)": "Token issuer (issuer URL)",
  "Token-Merkmal (Claim)": "Token attribute (claim)",
  "topology network-topology": "topology network-topology",
  "Trace-Aufbewahrung (Tage)": "Trace retention (days)",
  "Transfernetz (CIDR)": "Transfer network (CIDR)",
  "tree-node folder-node": "tree-node folder-node",
  "tree-node template-node": "tree-node template-node",
  Tunnel: "Tunnel",
  "Tunnel 1": "Tunnel 1",
  "Tunnel 2": "Tunnel 2",
  "Tunnel-Endpunkte": "Tunnel endpoints",
  "Über diese Vorlage": "About this template",
  Übertragungsverfahren: "Transmission mode",
  "Überwachte Ressourcen": "Monitored resources",
  Umgebung: "Environment",
  "Unbenannte Sandbox": "Unnamed sandbox",
  "Unbenannter Ordner": "Unnamed folder",
  "Unbenanntes Template": "Unnamed template",
  "Ungeprüfter Eingabetyp": "Unverified input type",
  "Ungültige GitHub-Weiterleitung.": "Invalid GitHub redirect.",
  "Ungültiger Plattformvertrag.": "Invalid platform contract.",
  Unternehmen: "Company",
  Unternehmenskürzel: "Company prefix",
  userId: "userId",
  "UUID eines vorhandenen STACKIT-Projekts":
    "UUID of an existing STACKIT project",
  Validierung: "Validation",
  Verantwortlich: "Owner",
  "Verantwortlich für die Sandbox": "Sandbox owner",
  "Verbinde eine gespeicherte Konfiguration mit deinem persönlichen Zugang. Wir prüfen Anmeldung und Zielorganisation und halten die genaue gespeicherte Revision fest. GitHub ist optional.":
    "Connect a saved configuration to your personal credentials. We verify sign-in and the target organization and record the exact saved revision. GitHub is optional.",
  "Verbinde einen beschreibbaren Accelerator-Fork. Der Configurator speichert deine Entwürfe im Branch":
    "Connect a writable accelerator fork. The configurator saves your drafts on branch",
  "Verbindung entfernen": "Remove connection",
  "Verbindung und Gegenstelle konfigurieren": "Configure connection and peer",
  "Verbindung:": "Connection:",
  Verbindungen: "Connections",
  "Verbindungen mit jeweils zwei Tunneln pro SNA":
    "Connections with two tunnels each per SNA",
  "Verbindungen protokollieren": "Log connections",
  "Verbindungen und Tunnel": "Connections and tunnels",
  "Verfügbare Komponenten": "Available components",
  "Verfügbare Templates": "Available templates",
  Verfügbarkeitszone: "Availability zone",
  "Verfügbarkeitszone der Ersatz-Appliance":
    "Replacement appliance availability zone",
  Verfügbarkeitszonen: "Availability zones",
  "Verfügbarkeitszonen der beiden Tunnel": "Availability zones of both tunnels",
  "Vergibt die STACKIT-IAM-Rolle auditor auf diesem Ordner. Es werden keine Configurator-Mitgliedschaften angelegt.":
    "Assigns the STACKIT IAM auditor role on this folder. No configurator memberships are created.",
  "Vergibt die STACKIT-IAM-Rolle organization.auditor auf Organisationsebene. Dies ist keine Configurator-Mitgliedschaft.":
    "Assigns the STACKIT IAM organization.auditor role at organization level. This is not a configurator membership.",
  "Vergibt die STACKIT-IAM-Rolle owner auf diesem Ordner. Diese Cloud-Berechtigungen sind unabhängig von Rollen im Configurator.":
    "Assigns the STACKIT IAM owner role on this folder. These cloud permissions are independent of configurator roles.",
  "Vergibt die STACKIT-IAM-Rolle owner auf Organisationsebene an diese Personen. Das sind weitreichende Cloud-Berechtigungen, keine Platform-Engineer-Rollen im Configurator.":
    "Assigns these people the STACKIT IAM owner role at organization level. These are extensive cloud permissions, not Platform Engineer roles in the configurator.",
  Vergleich: "Comparison",
  Vergleichsoperation: "Comparison operator",
  Vergleichswert: "Comparison value",
  "Veröffentlichte Application Landing Zone Templates":
    "Published Application Landing Zone Templates",
  "Veröffentlichung fehlgeschlagen.": "Publishing failed.",
  "Verschlüsselte Laufwerke": "Encrypted disks",
  Verschlüsselungsverfahren: "Encryption algorithm",
  Version: "Version",
  "Version des Firewall-Zugangs": "Firewall credential version",
  "Version nicht im aktuellen Katalog": "Version not in the current catalogue",
  "Version veröffentlichen": "Publish version",
  Versionsnachweise: "Version evidence",
  "Versuche einen anderen Suchbegriff.": "Try another search term.",
  "Vertrauensregel entfernen": "Remove trust rule",
  "Verwaltet Plattform und künftig veröffentlichte Application Templates.":
    "Manages the platform and future published application templates.",
  Verwaltung: "Administration",
  "Verwende die heruntergeladene STACKIT-Schlüsseldatei mit enthaltenem privatem RSA-Schlüssel. Bestehende Projekte und Berechtigungen werden dadurch nicht verändert.":
    "Use the downloaded STACKIT key file containing the private RSA key. This does not change existing projects or permissions.",
  "Verwendet ausschließlich die gespeicherte Version. Änderungen im lokalen Entwurf zuerst speichern und dann erneut auswählen.":
    "Uses only the saved version. Save local draft changes first, then select it again.",
  "Verwendet künftig freigegebene Application Templates. Der Application-Katalog ist noch nicht verfügbar.":
    "Uses approved application templates in the future. The application catalogue is not yet available.",
  "Virtuelle Router-ID": "Virtual router ID",
  volumeTypes: "volumeTypes",
  "Vorauswahl anbieten": "Offer default selection",
  "Vorbereitet · Apply erst nach Planprüfung und Freigabe":
    "Prepared · Apply only after plan review and approval",
  "Vorbereitung entfernen": "Remove preparation",
  "Vorbereitung entfernt.": "Preparation removed.",
  "Vorbereitung gespeichert. Die gespeicherte Konfiguration und Zielorganisation sind festgehalten. Es wurde kein Plan oder Apply ausgeführt.":
    "Preparation saved. The saved configuration and target organization are recorded. No Plan or Apply was executed.",
  "Vorbereitungen aktualisieren": "Refresh preparations",
  "Vorbereitungen konnten nicht geladen werden.":
    "Could not load preparations.",
  "Voreinstellung des Accelerators": "Accelerator default",
  "Vorhandene Netzwerkbereichs-ID": "Existing network area ID",
  "Vorhandener übergeordneter Ordner": "Existing parent folder",
  Vorlage: "Template",
  "Vorlage aus dem Accelerator-Repository.":
    "Template from the accelerator repository.",
  "Vorlagen für spätere Bestellungen durch Application Owner. Diese Einträge sind keine Projekte im Plattform-Deployment.":
    "Templates for future orders by Application Owners. These entries are not projects in the platform deployment.",
  VPN: "VPN",
  "VPN-Konfigurationsschritte": "VPN configuration steps",
  "VPN-Leistungsklasse": "VPN service plan",
  "VPN-Schlüssel, Firewall-Passwörter, API-Secrets und Kubeconfigs gehören nicht in diese Konfiguration. Ihre zusätzlichen geschützten Bindings und die Ausführung des neuen Formats folgen separat.":
    "VPN keys, firewall passwords, API secrets and kubeconfigs do not belong in this configuration. Additional protected bindings and execution of the new format follow separately.",
  "VPN-Verbindung hinzufügen": "Add VPN connection",
  vpnPlans: "vpnPlans",
  "Wähle die passende Grundlage für deine Cloud-Umgebung.":
    "Select the right foundation for your cloud environment.",
  "Wähle eine gespeicherte Vorbereitung. Neue Vorbereitungen legst du im Reiter Vorbereitung an.":
    "Select a saved preparation. Create new preparations in the Preparation tab.",
  "Wähle eine Komponente. Erst ihre Konfiguration verändert den Entwurf.":
    "Select a component. Only configuring it changes the draft.",
  Wartungsfenster: "Maintenance window",
  Weiter: "Continue",
  "Weiter →": "Continue →",
  "Weiter zu Ordnern →": "Continue to folders →",
  "Weiter zu Projekten →": "Continue to projects →",
  "Weitere Connectivity-Region": "Additional connectivity region",
  "Weitere Projektdienste und Rechte":
    "Additional project services and permissions",
  "Weitere Repositories prüfen": "Check more repositories",
  "Weitere Routing-Einstellungen (vorhandene Werte bleiben erhalten)":
    "Additional routing settings (existing values are retained)",
  "Weitere Template-Einstellungen": "Additional template settings",
  "Weiterleitungsziel-IP": "Forwarding target IP",
  "Weiterleitungsziel-Port": "Forwarding target port",
  "Welche Tokens dürfen verwendet werden?": "Which tokens may be used?",
  "Wer betreibt diese Landing Zone und wo soll sie entstehen?":
    "Who operates this landing zone and where should it be created?",
  "werden mit dieser Konfiguration gespeichert. Nach der Veröffentlichung können Application Owner die Vorlagen bestellen.":
    "are saved with this configuration. Once published, the templates are available for Application Owners to order.",
  "Wert wählen": "Select value",
  "Wertquelle:": "Value source:",
  "Wiederherstellung erforderlich": "Recovery required",
  "Wird als Präfix für Ressourcennamen verwendet.":
    "Used as a prefix for resource names.",
  "Wird aus der Ressourcenverknüpfung ermittelt":
    "Determined from the resource binding",
  "Wird geladen …": "Loading …",
  "Wird gespeichert": "Saving",
  "Wird im Ressourcennamen verwendet, unabhängig von der stabilen Kennung.":
    "Used in the resource name, independently of the stable identifier.",
  "Wird im Ressourcennamen verwendet. Die stabile Kennung ordnet dagegen die Konfiguration zu.":
    "Used in the resource name. The stable identifier instead identifies the configuration.",
  "Wirksame Template-Vorgaben": "Effective template defaults",
  "Wirksame Werte und Herkunft": "Effective values and sources",
  "X-LZC-CSRF": "X-LZC-CSRF",
  "Zeitlich begrenzter Notfallzugriff": "Time-limited emergency access",
  "Zentrale Konnektivität für gemeinsam vernetzte und eigenständige Projekte.":
    "Central connectivity for shared-network and standalone projects.",
  "Zentrale Netzwerkanbindung": "Central network connection",
  "Zentrale STACKIT Observability": "Central STACKIT Observability",
  "Hub-and-Spoke mit einer zentralen STACKIT Network Area und einer OPNsense-Firewall.":
    "Hub-and-spoke with a central STACKIT Network Area and an OPNsense firewall.",
  "Zertifikatsprüfung deaktivieren": "Disable certificate verification",
  "Ziel:": "Target:",
  "Zielauswahl umkehren": "Invert target selection",
  Zielgruppe: "Audience",
  Zielnetz: "Target network",
  "Zielordner:": "Target folder:",
  "Zielorganisation (UUID)": "Target organization (UUID)",
  Zielport: "Target port",
  Zonen: "Zones",
  Zugang: "Credentials",
  "Zugang aus dem Configurator entfernt. Zum Widerrufen des STACKIT-Schlüssels nutze die Service-Account-Verwaltung im Portal.":
    "Credentials removed from the configurator. Revoke the STACKIT key using service-account management in the portal.",
  "Zugang gelöscht · Vorbereitung kann nicht verwendet werden":
    "Credentials deleted · Preparation cannot be used",
  "Zugang löschen": "Delete credentials",
  "Zugang prüfen": "Check credentials",
  "Zugang prüfen und Vorbereitung speichern":
    "Check credentials and save preparation",
  "Zugang sicher speichern": "Save credentials securely",
  Zugänge: "Credentials",
  "Zugänge aktualisieren": "Refresh credentials",
  "Zugelassene Netze": "Allowed networks",
  "Zugelassene Netzwerkbereiche": "Allowed network areas",
  "Zugelassene SSH-Netze": "Allowed SSH networks",
  "Zugelassener Branch": "Allowed branch",
  Zugriffsregeln: "Access rules",
  "zum erneuten Bearbeiten und": "for further editing and",
  "Zum Inhalt": "Skip to content",
  "Zum Wiederfinden, z. B. Entwicklung · Team Plattform. Das Profil legt noch kein Deployment-Ziel fest.":
    "For identification, for example Development · Platform team. The profile does not yet set a deployment target.",
  "Zuordnung noch nicht verifiziert": "Assignment not yet verified",
  "Zuordnung verifiziert": "Assignment verified",
  Zurück: "Back",
  Zusammenfassung: "Summary",
  Zusatzinformationen: "Additional information",
  "Zusätzliche Berechtigung für Platform Engineers. Eigene Rollen können nur durch ein anderes berechtigtes Mitglied erweitert werden. Mindestens ein Mitglied muss diese Berechtigung behalten.":
    "Additional permission for Platform Engineers. Only another authorized member can extend your roles. At least one member must retain this permission.",
  "Zusätzliche Verantwortliche": "Additional owners",
  "Revision {{value0}}{{value1}}": "Revision {{value0}}{{value1}}",
  "Revision {{value0}}": "Revision {{value0}}",
  "{{value0}} · Version {{value1}} veröffentlicht. Cloud-Ausführung bleibt gesperrt.":
    "{{value0}} · Version {{value1}} published. Cloud execution remains blocked.",
  "{{value0}}, Version {{value1}}, {{value2}}, {{value3}}":
    "{{value0}}, version {{value1}}, {{value2}}, {{value3}}",
  "Lokales Projektnetz{{value0}}": "Local project network{{value0}}",
  "Plattformvertrag gebunden · Ziel {{value0}}":
    "Platform contract bound · Target {{value0}}",
  "Bei Bestellung verifiziert: {{value0}}":
    "Verified when ordering: {{value0}}",
  "STACKIT-Produktkataloge geladen ({{value0}}).":
    "STACKIT product catalogues loaded ({{value0}}).",
  " Nicht verfügbar: {{value0}}.{{value1}}":
    " Unavailable: {{value0}}.{{value1}}",
  "Ordner · {{value0}}": "Folder · {{value0}}",
  "Konfiguration öffnen: {{value0}}": "Open configuration: {{value0}}",
  "Deployment vorbereiten: {{value0}}": "Prepare deployment: {{value0}}",
  "Konfiguration löschen: {{value0}}": "Delete configuration: {{value0}}",
  "Zugang „{{value0}}“ aus dem Configurator löschen? Der Schlüssel wird in STACKIT selbst nicht widerrufen.":
    "Delete credentials '{{value0}}' from the configurator? The key is not revoked in STACKIT itself.",
  "Datenbank · Revision {{value0}}": "Database · Revision {{value0}}",
  "Vorbereitung „{{value0}}“ entfernen? Konfiguration und Cloud-Ressourcen bleiben bestehen.":
    "Remove preparation '{{value0}}'? The configuration and cloud resources remain.",
  "Vertrauensregel {{value0}}": "Trust rule {{value0}}",
  "Erstbereitstellungsplan noch nicht verfügbar: {{value0}}":
    "Initial deployment plan not yet available: {{value0}}",
  "Connectivity {{value0}}": "Connectivity {{value0}}",
  "Verfügbare Connectivity-Komponenten {{value0}}":
    "Available connectivity components {{value0}}",
  "Connectivity {{value0}} aus der Konfiguration entfernen? Zugehörige SNAs und Dienste würden bei einem späteren Apply entfernt. Referenzierte SNAs müssen zuerst umgeordnet werden.":
    "Remove connectivity {{value0}} from the configuration? Associated SNAs and services would be removed during a later Apply. Referenced SNAs must first be reassigned.",
  "STACKIT Organisation: {{value0}} · Zuordnung noch nicht verifiziert":
    "STACKIT organization: {{value0}} · Assignment not yet verified",
  "Arbeitsbereich öffnen: {{value0}}": "Open workspace: {{value0}}",
  "Zu {{value0}} wechseln": "Switch to {{value0}}",
  "Arbeitsbereich „{{value0}}“ löschen? Das ist nur für leere, unbestätigte Entwürfe ohne weitere Mitglieder möglich. STACKIT-Ressourcen werden nicht verändert.":
    "Delete workspace '{{value0}}'? This is possible only for empty, unverified drafts without additional members. STACKIT resources are not changed.",
  "STACKIT Organisation: {{value0}} · {{value1}}":
    "STACKIT organization: {{value0}} · {{value1}}",
  "Apply: {{value0}}": "Apply: {{value0}}",
  "{{value0}} deaktivieren? Zugehörige Konfigurationen werden entfernt. Abhängige Dienste anschließend prüfen.":
    "Disable {{value0}}? Associated configurations will be removed. Check dependent services afterwards.",
  "Standard: {{value0}}": "Default: {{value0}}",
  "Eintrag „{{value0}}“ entfernen? Abhängige Projekte und Dienste anschließend prüfen.":
    "Remove entry '{{value0}}'? Check dependent projects and services afterwards.",
  "Eingaben und Verknüpfungen: {{value0}}": "Inputs and bindings: {{value0}}",
  "Fester Wert: {{value0}}": "Fixed value: {{value0}}",
  "Erlaubte Werte: {{value0}}": "Allowed values: {{value0}}",
  "Vorauswahl: {{value0}}": "Default selection: {{value0}}",
  "Bestellung: {{value0}}": "Order: {{value0}}",
  "Konnektivität · {{value0}} · {{value1}}":
    "Connectivity · {{value0}} · {{value1}}",
  "Landing Zone · {{value0}} · {{value1}}":
    "Landing Zone · {{value0}} · {{value1}}",
  "Bestehender übergeordneter Ordner · {{value0}}":
    "Existing parent folder · {{value0}}",
  "Verfügbarkeitszone für {{value0}}": "Availability zone for {{value0}}",
  "{{value0}}: Gegenstellenadresse für {{value1}}":
    "{{value0}}: peer address for {{value1}}",
  "VPN-Verbindung {{value0}} aus der Konfiguration entfernen?":
    "Remove VPN connection {{value0}} from the configuration?",
  "Freigabe ausstehend": "Awaiting approval",
  "Bestellung freigegeben": "Order approved",
  "Bestellung abgelehnt": "Order rejected",
  "Keine Bestellfreigabe erforderlich": "No order approval required",
  "Bestellungen aktualisieren": "Refresh orders",
  "Entschieden am": "Decided at",
  Begründung: "Reason",
  "Keine Begründung angegeben": "No reason provided",
  Bestellentscheidung: "Order decision",
  "Bestellentscheidung bestätigen": "Confirm order decision",
  "Bestellung freigeben": "Approve order",
  "Bestellung ablehnen": "Reject order",
  "Bestellentscheidung fehlgeschlagen.": "Order decision failed.",
  "Die Bestellung wurde bereits anders entschieden. Bitte die Bestellungen aktualisieren.":
    "The order already has a different decision. Refresh the orders.",
  "Diese Bestellung benötigt keine Freigabe.":
    "This order does not require approval.",
  "Die Bestellung ist noch nicht freigegeben oder wurde abgelehnt.":
    "The order has not been approved or was rejected.",
  "Bestellentscheidungen sind auf diesem Server noch nicht verfügbar.":
    "Order decisions are not yet available on this server.",
  "Unterbrochene Recovery prüfen": "Inspect interrupted recovery",
  "Ursprünglicher State-SHA256": "Original state SHA256",
  "Geprüfte verwaiste Sperre": "Verified orphan lock",
  "Keine Sperre": "No lock",
  "Eine Recovery ist noch offen. Schließe zuerst den Abgleich dieser Bestellung ab.":
    "Recovery is still open. Complete reconciliation of this order first.",
  "STACKIT-Anmeldung erneuern": "Renew STACKIT sign-in",
  "Die STACKIT-Anmeldung muss erneuert werden. Deinen Entwurf kannst du weiterhin speichern; Cloud-Aktionen benötigen die erneute Anmeldung.":
    "Your STACKIT sign-in needs renewal. You can still save your draft; cloud actions require signing in again.",
  "STACKIT konnte gerade nicht geprüft werden. Dein Entwurf bleibt erhalten; versuche es gleich erneut.":
    "STACKIT could not be checked right now. Your draft is preserved; try again shortly.",
  "Deine Sitzung ist abgelaufen. Dein Entwurf bleibt hier erhalten und kann heruntergeladen werden. Melde dich erneut an, um ihn im selben Arbeitsbereich zu speichern.":
    "Your session has expired. Your draft is preserved here and can be downloaded. Sign in again to save it in the same workspace.",
  "Abmelden? Nicht gespeicherte Änderungen bitte zuerst speichern oder herunterladen.":
    "Sign out? Save or download unsaved changes first.",
  "Vorschlag verwerfen": "Discard proposal",
  "Vorschlag verworfen.": "Proposal discarded.",
  "Vorschlag verworfen. Gespräch und Konfigurationsentwurf bleiben erhalten.":
    "Proposal discarded. The conversation and configuration draft are preserved.",
  "Ausführungsstand der Bestellung": "Order execution version",
  "Ursprüngliche Templatequelle": "Original template source",
  "Gewünschter Ausführungsstand": "Desired execution version",
  "Zuletzt angewendete Quelle": "Last applied source",
  "Noch kein erfolgreicher Apply": "No successful Apply yet",
  "Verfügbarkeit des Ausführungsstands": "Execution source availability",
  Unterstützt: "Supported",
  Zurückgezogen: "Withdrawn",
  "Runner-Paket nicht verfügbar": "Runner package unavailable",
  "Vorgesehener Upgrade-Pfad": "Designated upgrade path",
  "Hindernisse für ein Upgrade": "Upgrade blockers",
  "Ausführungsstand explizit aktualisieren":
    "Explicitly upgrade execution version",
  "Ziel-Ausführungsstand": "Target execution version",
  "Provider-Lock SHA256": "Provider lock SHA256",
  Vertragsversion: "Contract version",
  "Ausführungsbindung aktualisieren": "Update execution binding",
  "Ich aktualisiere dieselbe Bestellung mit demselben State. Den neuen Plan prüfe ich einschließlich Ersetzungen und Löschungen. Jetzt wird keine Infrastruktur geändert und kein Plan oder Apply gestartet.":
    "I am upgrading the same order with the same state. I will review the new Plan, including replacements and deletions. No infrastructure is changed and no Plan or Apply starts now.",
  "Ausführungsstand aktualisiert. Bestellung und State bleiben erhalten. Starte und prüfe als Nächstes einen neuen Plan; es wurde kein Plan oder Apply ausgeführt.":
    "Execution version updated. The order and state are preserved. Start and review a new Plan next; no Plan or Apply was executed.",
  "Dieser Ausführungsstand wurde zurückgezogen. Prüfe den angebotenen Upgrade-Pfad für dieselbe Bestellung und denselben State.":
    "This execution version was withdrawn. Review the available upgrade path for the same order and state.",
  "Das gebundene Runner-Paket ist derzeit nicht verfügbar. Die Bestellung und ihr State bleiben erhalten. Prüfe die verfügbaren Ausführungsstände oder aktualisiere den Status.":
    "The bound runner package is currently unavailable. The order and its state are preserved. Review available execution versions or refresh status.",
  "Der Ausführungsstand hat sich zwischenzeitlich geändert. Lade den Status erneut und prüfe die Auswahl.":
    "The execution version changed in the meantime. Refresh status and review the selection.",
  "Ein Upgrade ist derzeit gesperrt. Prüfe die angezeigten Hindernisse; die bestehende Bestellung bleibt erhalten.":
    "Upgrade is currently blocked. Review the listed blockers; the existing order is preserved.",
  "Bestätige die Prüfung des neuen Plans und die Beibehaltung von Bestellung und State.":
    "Confirm that you will review a new Plan and retain the existing order and state.",
  "Die Ausführungsbindung passt nicht mehr zum Prüfstand. Lade den Status erneut; Bestellung und State bleiben erhalten.":
    "The execution binding no longer matches the reviewed version. Refresh status; the order and state are preserved.",
  "Eine Ausführung ist noch aktiv. Warte auf ihren Abschluss, bevor du den Ausführungsstand änderst.":
    "An execution is still active. Wait for it to finish before changing the execution version.",
  "Der Ausführungsstatus ist derzeit nicht verfügbar. Die bestehende Bestellung und ihr State bleiben erhalten. Aktualisiere den Status später erneut.":
    "Execution status is currently unavailable. The existing order and its state are preserved. Refresh status later.",
  "Du hast derzeit keine Berechtigung, diese Ausführungsbindung zu ändern.":
    "You currently have no permission to change this execution binding.",
  "Das gebundene Runner-Paket dieser Bestellung ist derzeit nicht verfügbar. Prüfe den Ausführungsstand und den angebotenen Upgrade-Pfad für dieselbe Bestellung; ihr State bleibt erhalten.":
    "The bound runner package for this order is currently unavailable. Review its execution version and the offered upgrade path for the same order; its state is preserved.",
  "Eine Ausführung oder die Klärung eines fehlgeschlagenen Apply ist noch offen. Schließe sie vor einem Upgrade ab.":
    "An execution or failed Apply reconciliation is still pending. Complete it before upgrading.",
  "Eine Runner-Berechtigung ist noch aktiv. Warte auf ihren Ablauf, bevor du den Ausführungsstand änderst.":
    "A runner capability is still active. Wait for it to expire before changing the execution version.",
  "Eine geführte State-Wiederherstellung ist noch aktiv. Schließe sie vor einem Upgrade ab.":
    "Guided state recovery is still active. Complete it before upgrading.",
  "Eine Apply-Freigabe ist noch aktiv. Kläre die bestehende Ausführung vor einem Upgrade.":
    "An Apply grant is still active. Reconcile the existing execution before upgrading.",
  "Ein Runner hält noch eine Ausführungsberechtigung. Kläre die bestehende Ausführung vor einem Upgrade.":
    "A runner still holds an execution claim. Reconcile the existing execution before upgrading.",
  "Das gewünschte Runner-Paket ist nicht als Upgrade freigegeben oder derzeit nicht verfügbar. Prüfe den angebotenen Upgrade-Pfad für dieselbe Bestellung.":
    "The requested runner package is not approved for upgrade or is currently unavailable. Review the offered upgrade path for the same order.",
  "Aktuell gewünschte Template-Version": "Currently desired template version",
  "Antworten für die Zielversion": "Answers for the target version",
  "Ausgangsversion für das Upgrade": "Upgrade source version",
  "Beibehaltene und neue Antworten": "Retained and new answers",
  "Bisherige Version": "Previous version",
  "Bitte beantworten": "Please answer",
  "Das Plattformziel ist nicht mehr verfügbar.":
    "The platform target is no longer available.",
  "Das Upgrade würde die Identität bestehender Ressourcen verändern und ist gesperrt.":
    "The upgrade would change existing resource identities and is blocked.",
  "Das Upgrade würde eine bestehende Komponente entfernen und ist gesperrt.":
    "The upgrade would remove an existing component and is blocked.",
  "Der Upgrade-Prüfstand hat sich geändert. Lade die Updates erneut und prüfe den Vergleich.":
    "The reviewed upgrade changed. Reload updates and review the comparison.",
  "Der gewünschte Upgrade-Stand ist gespeichert. Erstelle und prüfe jetzt separat einen neuen Plan. Es wurde kein Plan oder Apply gestartet.":
    "The desired upgrade is saved. Create and review a new Plan separately. No Plan or Apply was started.",
  "Der neue gespeicherte Plan benötigt eine separate Platform-Owner-Freigabe.":
    "The new saved Plan requires separate Platform Owner approval.",
  "Die Ausführungsquelle ändert sich.": "The execution source changes.",
  "Die Dienstkonfiguration ändert sich.": "The service configuration changes.",
  "Die Netzwerkkonfiguration ändert sich.":
    "The network configuration changes.",
  "Die Upgrade-Antwort konnte nicht sicher gelesen werden. Lade die Updates erneut.":
    "The upgrade response could not be read safely. Reload updates.",
  "Die Upgrade-Prüfung ist derzeit nicht verfügbar. Bestellung, gewünschter Stand und State bleiben erhalten.":
    "Upgrade review is currently unavailable. The order, desired version and state are preserved.",
  "Die Zielversion ist noch nicht vollständig für die Ausführung qualifiziert.":
    "The target version is not yet fully qualified for execution.",
  "Die Zielversion ist stillgelegt und kann nicht übernommen werden.":
    "The target version is retired and cannot be selected.",
  "Die bisherigen Antworten passen noch nicht vollständig zur Zielversion.":
    "The existing answers are not yet fully compatible with the target version.",
  "Die gewünschte Version hat sich geändert. Lade die Updates erneut; Bestellung und State bleiben erhalten.":
    "The desired version changed. Reload updates; the order and state are preserved.",
  "Diese Freigabe gilt nur für den angezeigten gespeicherten Plan und seine Upgrade-Bindung. Ein späterer oder geänderter Plan benötigt eine neue Prüfung; hier wird kein Apply gestartet.":
    "Approval applies only to this saved Plan and its upgrade binding. A later or changed Plan requires a new review; no Apply starts here.",
  "Diese Änderung muss geprüft werden.": "This change requires review.",
  "Diesen Upgrade-Plan freigeben": "Approve this upgrade Plan",
  "Dieser Upgrade-Plan wurde bereits separat freigegeben.":
    "This upgrade Plan already has separate approval.",
  "Dieses Upgrade ist blockiert. Eine Bestätigung kann die Sicherheitsgrenzen nicht aufheben.":
    "This upgrade is blocked. Confirmation cannot override the safety boundaries.",
  "Dieses Upgrade ist derzeit gesperrt. Prüfe die angezeigten Hindernisse; Bestellung und State bleiben erhalten.":
    "This upgrade is currently blocked. Review the blockers; the order and state are preserved.",
  "Du hast derzeit keine Berechtigung für diese Upgrade-Aktion.":
    "You currently have no permission for this upgrade action.",
  "Ein Regionswechsel ist hier nicht zulässig.":
    "Changing region is not allowed here.",
  "Ein Wechsel der Network Area ist hier nicht zulässig.":
    "Changing Network Area is not allowed here.",
  "Ein Wechsel der Template-Familie ist hier nicht zulässig.":
    "Changing template family is not allowed here.",
  "Ein Wechsel des State-Backends ist hier nicht zulässig.":
    "Changing state backend is not allowed here.",
  "Ein Wechsel des übergeordneten Containers ist hier nicht zulässig.":
    "Changing parent container is not allowed here.",
  "Ein Wechsel zwischen Public und Corporate ist hier nicht zulässig.":
    "Changing between Public and Corporate is not allowed here.",
  "Ein neuer Bestellparameter muss ausdrücklich beantwortet werden.":
    "A new order parameter needs an explicit answer.",
  "Eine Ausführung oder Recovery ist noch offen. Schließe sie ab, bevor du ein Upgrade auswählst.":
    "An execution or recovery remains unresolved. Complete it before selecting an upgrade.",
  "Eine nicht freigegebene Konfigurationsänderung blockiert dieses Upgrade.":
    "An unapproved configuration change blocks this upgrade.",
  "Freigegebene Zielversion": "Approved target version",
  "Für diese Bestellung ist noch kein neuer Upgrade-Pfad freigegeben.":
    "No new upgrade path has been approved for this order yet.",
  "Gewünschten Upgrade-Stand übernehmen": "Select desired upgrade",
  "Gewünschter Plattformvertrag": "Desired platform contract",
  "Ich habe die tatsächlichen Änderungen dieses gespeicherten Plans geprüft und gebe nur diesen Upgrade-Plan frei. Der normale Apply-Schritt bleibt separat.":
    "I reviewed the actual changes in this saved Plan and approve only this upgrade Plan. The normal Apply step remains separate.",
  "Ich veröffentliche nur den Upgrade-Pfad und seine Richtlinie. Keine bestehende Bestellung, kein State und keine Cloud-Ressource wird dadurch verändert.":
    "I am publishing only the upgrade path and its policy. This changes no existing order, state or cloud resource.",
  "Ich übernehme nur den gewünschten Stand derselben Bestellung. Ich erstelle und prüfe danach einen neuen Plan; diese Aktion startet und genehmigt keinen Apply.":
    "I am selecting only the desired version of the same order. I will create and review a new Plan afterwards; this action neither starts nor approves Apply.",
  "Löschungen, Ersetzungen und unzulässige Zielwechsel bleiben gesperrt. Eine Bestätigung hebt diese Sperren nicht auf.":
    "Deletions, replacements and unsupported target changes remain blocked. Confirmation does not override these blocks.",
  "Nach der Planprüfung gilt die direkte Apply-Richtlinie.":
    "The direct Apply policy applies after Plan review.",
  "Netzwerkvorgaben der Plattform ändern sich.":
    "Platform network requirements change.",
  "Neue Antwort erforderlich:": "New answer required:",
  "Neue Template-Versionen ändern bestehende Bestellungen nicht. Veröffentliche einen geprüften Pfad innerhalb derselben Template-Familie, damit Auftraggeber ihn unter Updates auswählen können.":
    "New template versions do not change existing orders. Publish a reviewed path within the same template family so requesters can select it under Updates.",
  "Neue Version derselben Template-Familie":
    "New version of the same template family",
  "Projektrollen oder Automatisierungsrechte ändern sich.":
    "Project roles or automation permissions change.",
  "Reguläres Upgrade": "Ordinary upgrade",
  "Schlüssel oder Rotationseinstellungen ändern sich.":
    "Keys or rotation settings change.",
  "Sensitive Änderungen dieses Pfades dürfen nach einem neuen Plan direkt angewendet werden, sofern beide Versionen direkte Bereitstellung erlauben. Andernfalls bleibt eine separate Plan-Freigabe erforderlich.":
    "Sensitive changes on this path may be applied directly after a new Plan if both versions allow direct deployment. Otherwise separate Plan approval remains required.",
  "Sensitive Änderungen: direkte Richtlinie":
    "Sensitive changes: direct policy",
  "Sensitive Änderungen: separate Plan-Freigabe":
    "Sensitive changes: separate Plan approval",
  "Sensitives Upgrade": "Sensitive upgrade",
  "Template- und Plattform-Updates": "Template and platform updates",
  Updates: "Updates",
  "Updates für dieselbe Bestellung": "Updates for the same order",
  "Updates aktualisieren": "Refresh updates",
  "Updates behalten dieselbe Bestellung und denselben State. Ein gewünschter Stand ist noch kein erfolgreich angewendeter Stand.":
    "Updates retain the same order and state. A desired version has not yet been successfully applied.",
  "Upgrade blockiert": "Upgrade blocked",
  "Upgrade prüfen": "Review upgrade",
  "Upgrade wählen": "Select upgrade",
  "Upgrade-Pfad veröffentlichen": "Publish upgrade path",
  "Upgrade-Pfad veröffentlicht. Bestehende Bestellungen bleiben unverändert, bis ihr Auftraggeber ausdrücklich ein Upgrade prüft und auswählt. Es wurde kein Plan oder Apply gestartet.":
    "Upgrade path published. Existing orders remain unchanged until their requester explicitly reviews and selects an upgrade. No Plan or Apply was started.",
  "Upgrade-Pfade veröffentlichen": "Publish upgrade paths",
  "Upgrade-Plan separat freigeben": "Approve upgrade Plan separately",
  "Ursprüngliche Template-Version": "Original template version",
  "Version wählen": "Select version",
  "Veröffentlichte Upgrade-Pfade": "Published upgrade paths",
  "Zuletzt erfolgreich angewendete Template-Version":
    "Last successfully applied template version",
  "Gespeicherte Upgrade-Pfade": "Saved upgrade paths",
  "Diese Liste zeigt die gespeicherten Freigaben aller Template-Familien im Arbeitsbereich. Die Auswahl im Formular veröffentlicht noch keinen Pfad.":
    "This list shows the saved releases for all template families in the workspace. Selecting versions in the form does not publish a path.",
  "Upgrade-Pfade aktualisieren": "Refresh upgrade paths",
  "Noch keine Upgrade-Pfade veröffentlicht.":
    "No upgrade paths have been published yet.",
  "Die gespeicherten Upgrade-Pfade wurden noch nicht geladen.":
    "Saved upgrade paths have not been loaded yet.",
  "Die Liste konnte nicht aktualisiert werden. Angezeigt wird der zuletzt geladene Stand.":
    "The list could not be refreshed. The last loaded version is displayed.",
  Ausgangsversion: "Source version",
  Zielversion: "Target version",
  "Sensitive Änderungen": "Sensitive changes",
  "Direkt, sofern beide Versionen es erlauben":
    "Direct, if both versions permit it",
  "Separate Plan-Freigabe erforderlich": "Separate Plan approval required",
  "Veröffentlicht · Für Bestellungen auf genau dieser Ausgangsversion":
    "Published · For orders on this exact source version",
  "Neuen Upgrade-Pfad veröffentlichen": "Publish a new upgrade path",
  "Beide Versionen erlauben direkte Bereitstellung. Für sensitive Änderungen kannst du dennoch eine separate Plan-Freigabe verlangen.":
    "Both versions allow direct deployment. You can still require separate Plan approval for sensitive changes.",
  "Mindestens eine Version verlangt eine separate Plan-Freigabe. Dieser Pfad kann diese Richtlinie nicht aufheben.":
    "At least one version requires separate Plan approval. This path cannot override that policy.",
  "Dieser Upgrade-Pfad ist bereits veröffentlicht. Du findest ihn oben in den gespeicherten Pfaden.":
    "This upgrade path is already published. You can find it in the saved paths above.",
  "Dieser Upgrade-Pfad passt nicht zu den gewählten Versionen oder Richtlinien. Direkte Anwendung ist nur möglich, wenn beide Versionen direkte Bereitstellung erlauben. Es wurde kein Pfad veröffentlicht.":
    "This upgrade path does not match the selected versions or policies. Direct application is possible only if both versions allow direct deployment. No path was published.",
  "Dieser Upgrade-Pfad ist bereits mit einer anderen Richtlinie veröffentlicht. Lade die gespeicherten Pfade erneut. Die bestehende Freigabe bleibt unverändert.":
    "This upgrade path is already published with a different policy. Refresh the saved paths. The existing release remains unchanged.",
  "Der Plattformnachweis der Zielversion ist nicht aktuell bestätigt oder ihre Backend-Anbindung ist nicht verfügbar. Der Platform Owner muss die Plattformanbindung prüfen; eine Plan-Freigabe behebt diesen Blocker nicht.":
    "The target version has no confirmed current platform proof or its backend binding is unavailable. The Platform Owner must check the platform binding; Plan approval does not resolve this blocker.",
  "Kläre zuerst die aufgeführten Hindernisse. Dieses Upgrade kann noch nicht übernommen oder per Plan-Freigabe entsperrt werden.":
    "Resolve the listed blockers first. This upgrade cannot yet be selected or unblocked through Plan approval.",
  "Übernimm zuerst den gewünschten Upgrade-Stand und erstelle einen neuen Plan. Nach erfolgreichem Plan findet der Platform Owner in dieser Bestellung unter Plan die Aktion „Diesen Upgrade-Plan freigeben“. Apply bleibt ein separater Schritt.":
    "First select the desired upgrade version and create a new Plan. Once the Plan succeeds, the Platform Owner can use “Approve this upgrade Plan” in this order’s Plan tab. Apply remains a separate step.",
  "Template-Upgrade in zwei Schritten": "Template upgrade in two steps",
  "Änderungen prüfen": "Review changes",
  "Prüfung abgeschlossen": "Review complete",
  "Zielversion auswählen und Änderungen ansehen":
    "Select a target version and review changes",
  "Upgrade-Ziel speichern": "Save upgrade target",
  "Erst nach der Prüfung bestätigen; Plan und Apply folgen separat.":
    "Confirm after review; Plan and Apply follow separately.",
  "1. Zielversion auswählen und Änderungen prüfen":
    "1. Select a target version and review changes",
  "Änderungen werden geprüft …": "Reviewing changes …",
  "Auswahl ändern und erneut prüfen": "Change selection and review again",
  "Das Upgrade-Ziel wird gespeichert …": "Saving the upgrade target …",
  "Die Änderungen werden geprüft. Es wird kein Cloud-Plan gestartet.":
    "Reviewing the changes. No Cloud Plan is started.",
  "2. Vergleich prüfen und Upgrade-Ziel speichern":
    "2. Review the comparison and save the upgrade target",
  "Prüfergebnis: Hindernisse zuerst klären":
    "Review result: resolve blockers first",
  "Schritt 1 ist abgeschlossen. Prüfe die Änderungen und bestätige anschließend die Zielversion. Damit wird noch keine Infrastruktur geändert.":
    "Step 1 is complete. Review the changes and then confirm the target version. This does not change infrastructure yet.",
  "Upgrade-Ziel wird gespeichert …": "Saving upgrade target …",
  "Zurück: Zielversion und Antworten": "Back: target version and answers",
  "Weiter: Änderungen prüfen": "Next: review changes",
  "Upgrade-Ziel speichern und weiter": "Save upgrade target and continue",
  "Nächster Schritt: Plan": "Next step: Plan",
  "Upgrade-Ziel ist gespeichert": "Upgrade target saved",
  "Erstelle jetzt einen neuen Plan für diesen gespeicherten Stand. Prüfe dort die tatsächlichen Änderungen und eine gegebenenfalls erforderliche Platform-Owner-Freigabe. Erst danach kannst du Apply ausdrücklich starten.":
    "Create a new Plan for this saved target. Review the actual changes and any required Platform Owner approval there. Afterwards you can explicitly start Apply.",
  "Weiter: Neuen Plan prüfen": "Next: review a new Plan",
  "Die technische Ausführung ist einsatzbereit. Für Änderungen an Template-Rechten verwende den Template-Upgrade-Assistenten oben.":
    "Technical execution is ready. Use the template upgrade wizard above to change template permissions.",
  "Optionale technische Wartung": "Optional technical maintenance",
  "Technische Ausführung prüfen": "Check technical execution",
  "Ein kürzlich gestarteter Plan oder Apply hat noch eine zeitlich begrenzte Ausführungsfreigabe. Warte auf deren Ablauf und aktualisiere dann den Status, bevor du die technische Ausführung änderst.":
    "A recently started Plan or Apply still has a time-limited execution grant. Wait for it to expire, then refresh the status before changing technical execution.",
  "Schritt 3: Erstelle einen neuen Plan für das gespeicherte Upgrade-Ziel. Prüfe die Ressourcen und hole gegebenenfalls die angezeigte Freigabe ein. Danach führt dich Weiter zur Apply-Bestätigung.":
    "Step 3: create a new Plan for the saved upgrade target. Review the resources and obtain any required approval shown. Next then takes you to Apply confirmation.",
  "Weiter: Apply vorbereiten": "Next: prepare Apply",
  "Upgrade anwenden": "Apply upgrade",
  "4. Upgrade anwenden": "4. Apply upgrade",
  "Der geprüfte Plan ist bereit. Erst die folgende Apply-Aktion ändert die Infrastruktur. Die Berechtigungen und die Gültigkeit dieses Plans werden beim Start erneut geprüft.":
    "The reviewed Plan is ready. Only the following Apply action changes infrastructure. Permissions and Plan validity are checked again when it starts.",
  "Zurück: Plan prüfen": "Back: review Plan",
  "Upgrade-Schritte": "Upgrade steps",
  "Zielversion auswählen": "Select target version",
  "Änderungen prüfen und Ziel speichern": "Review changes and save target",
  "Zurück: Upgrade-Ziel": "Back: upgrade target",
  "Upgrade jetzt anwenden": "Apply upgrade now",
  "Aktualisiere eine bestehende Landing Zone Schritt für Schritt. Bestellung und State-Zuordnung bleiben erhalten.":
    "Update an existing landing zone step by step. The order and State assignment are preserved.",
  "Für diese Zielversion fehlt ein gemeinsamer freigegebener Ausführungsstand. Der Platform Owner muss den Upgrade-Pfad prüfen. Bestellung und State bleiben erhalten.":
    "This target version has no shared approved execution source. The Platform Owner must review the upgrade path. The order and State are preserved.",
  "Das benötigte Ausführungspaket ist derzeit nicht verfügbar. Aktualisiere die Updates später erneut. Bestellung und State bleiben erhalten.":
    "The required execution package is currently unavailable. Refresh updates again later. The order and State are preserved.",
  "Der Plattformnachweis hat sich seit der Prüfung geändert. Lade die Updates erneut und prüfe den aktuellen Plattformstand. Bestellung und State bleiben erhalten.":
    "The platform proof has changed since the review. Refresh updates and review the current platform status. The order and State are preserved.",
  "Eine frühere Plan-Freigabe wurde bereits verwendet. Die Aktualisierung konnte nicht gespeichert werden. Bestellung und State bleiben erhalten. Fehlercode: application_grant_consumed.":
    "An earlier Plan grant has already been consumed. The update could not be saved. The order and State are preserved. Error code: application_grant_consumed.",
  "Die State-Backend-Zuordnung widerspricht der bereits gespeicherten Zuordnung. Es wurde nichts umgestellt. Fehlercode: application_backend_binding_conflict.":
    "The State backend assignment conflicts with the saved assignment. Nothing was switched. Error code: application_backend_binding_conflict.",
  "Die Aktualisierung konnte wegen eines Ausführungskonflikts nicht gespeichert werden. Lade die Updates erneut. Bestellung und State bleiben erhalten. Fehlercode: application_request_conflict.":
    "The update could not be saved because of an execution conflict. Refresh updates. The order and State are preserved. Error code: application_request_conflict.",
  "Dieser Plan entfernt oder ersetzt Projektrollen beziehungsweise Rollenzuweisungen. Solche Rechteänderungen sind nach der veröffentlichten Freigaberichtlinie zulässig; Löschungen oder Ersetzungen bestehender Infrastruktur bleiben gesperrt.":
    "This plan removes or replaces project roles or role assignments. These permission changes follow the published approval policy; deleting or replacing existing infrastructure remains blocked.",
  "Der neue Plan prüft die tatsächlichen Rechteänderungen. Löschungen oder Ersetzungen bestehender Infrastruktur und unzulässige Zielwechsel bleiben gesperrt.":
    "The new plan checks the actual permission changes. Deleting or replacing existing infrastructure and disallowed target changes remain blocked.",
  "Ausführung des Upgrades": "Upgrade execution",
  "Eigenständig durchführen": "Requester self-service",
  "Richtlinie aktualisieren": "Update policy",
  "Freigaberichtlinie bearbeiten": "Edit approval policy",
  "Die Freigabe dieses Upgrade-Pfads gilt unabhängig von der Richtlinie für neue Bestellungen. Bestehende Upgrade-Ziele und Pläne behalten ihre gespeicherte Freigabe.":
    "This upgrade path policy is independent of new-order policy. Existing upgrade targets and plans retain their recorded approval policy.",
  "Eigenständig: Der Application Owner prüft einen frischen Plan und bestätigt Apply selbst. Unerlaubte Löschungen und Ersetzungen bleiben gesperrt.":
    "Self-service: the Application Owner reviews a fresh plan and confirms Apply. Disallowed deletions and replacements remain blocked.",
  "Wartet auf Platform-Owner-Freigabe. Dieser gespeicherte Plan muss nicht erneut erstellt werden, solange er aktuell und gültig ist.":
    "Waiting for Platform Owner approval. This saved plan does not need to be recreated while it remains current and valid.",
  "Aktualisierte Freigaberichtlinie verfügbar":
    "Updated approval policy available",
  "Der Platform Owner hat die Richtlinie dieses Upgrade-Pfads geändert. Dein bisheriger Plan behält seine frühere Freigabebindung. Du kannst dieselbe Zielversion mit der aktuellen Richtlinie neu vorbereiten.":
    "The Platform Owner changed this upgrade path policy. Your existing plan retains its previous approval binding. You can prepare the same target version again with the current policy.",
  "Neue Richtlinie": "New policy",
  "Direkte Durchführung nach Plan-Prüfung": "Self-service after plan review",
  "Separate Platform-Owner-Freigabe erforderlich":
    "Separate Platform Owner approval required",
  "Ich übernehme die aktuelle Richtlinie für dasselbe Upgrade-Ziel. Dafür ist ein neuer Plan erforderlich; es wird kein Apply gestartet.":
    "I adopt the current policy for the same upgrade target. This requires a new plan; no Apply is started.",
  "Aktuelle Richtlinie übernehmen": "Adopt current policy",
  "Die aktuelle Freigaberichtlinie ist übernommen. Erstelle jetzt einen neuen Plan. Zielversion, Einstellungen und State bleiben erhalten; der alte Plan bleibt für Apply gesperrt.":
    "The current approval policy has been adopted. Create a new plan. The target version, settings and state are retained; the old plan remains blocked for Apply.",
  "Für dieses Upgrade wurde inzwischen eine neue Freigaberichtlinie veröffentlicht. Übernimm sie unter Updates und erstelle danach einen neuen Plan. Der bisherige Plan wird nicht nachträglich freigegeben.":
    "A new approval policy has been published for this upgrade. Adopt it under Updates, then create a new plan. The existing plan is not approved retroactively.",
  "Zu den Update-Optionen": "Go to update options",
  "Angekündigter Rückbau": "Retirement notices",
  Rückbau: "Retirement",
  "Keine angekündigten Rückbauten.": "No retirement notices.",
  Stilllegen: "Retire",
  "Der Rückbau ist auf dieser Instanz nicht aktiviert.":
    "Retirement is not enabled on this instance.",
  "Noch keine angewendete Plattform für den Rückbau verfügbar.":
    "No applied platform is available for retirement yet.",
  "Landing Zones stilllegen": "Retire landing zones",
  "Rückbau angekündigt": "Retirement announced",
  "Laufende Ausführungen klären": "Reconcile running executions",
  "Rückbau vorbereitet": "Retirement prepared",
  "Ressourcen werden entfernt": "Removing resources",
  "STACKIT-Projektlöschung abwarten": "Waiting for STACKIT project removal",
  "Leere Ordner entfernen": "Remove empty folders",
  "Rückbau pausiert": "Retirement paused",
  "Prüfung erforderlich": "Review required",
  "Rückbau abgebrochen": "Retirement cancelled",
  "Der Rückbaustand hat sich geändert. Aktualisiere den Status und prüfe die Auswahl erneut.":
    "The retirement has changed. Refresh the status and review your selection.",
  "Für diese Aktion fehlen die aktuelle Plattformberechtigung oder der Organisationsnachweis.":
    "This action requires current platform authorization and organization verification.",
  "Der föderierte Plattform-Rückbau kann die zugehörigen Application Landing Zones noch nicht gemeinsam zurückbauen. Prüfe deren Rückbaustatus vor dem Start.":
    "Federated platform retirement cannot yet retire the associated Application Landing Zones together. Check their retirement status before starting.",
  "Diese Aktion ist im aktuellen Rückbaustand nicht verfügbar. Prüfe laufende Ausführungen und Wiederherstellungsschritte.":
    "This action is unavailable at the current retirement stage. Review running executions and recovery steps.",
  "Eine Plattformausführung oder Wiederherstellung ist noch ungeklärt.":
    "A platform execution or recovery remains unresolved.",
  "Eine Application-Ausführung oder Wiederherstellung ist noch ungeklärt.":
    "An application execution or recovery remains unresolved.",
  "Das angekündigte Vorbereitungsfenster läuft noch.":
    "The announced preparation window has not ended.",
  "Der Rückbaustatus konnte nicht geladen werden. Prüfe Anmeldung und Arbeitsbereich.":
    "Retirement status could not be loaded. Check your sign-in and workspace.",
  "Der Rückbau wurde nicht geändert. Aktualisiere den Status und prüfe deine Berechtigung.":
    "The retirement was not changed. Refresh the status and check your permissions.",
  "Mit dem Rückbaustart werden neue Bestellungen und Erweiterungen gesperrt. Betroffene Besteller werden vorab informiert und können ihre Daten sichern oder selbst bereinigen.":
    "Starting retirement blocks new orders and expansions. Affected requesters receive advance notice and can export their data or clean up their applications.",
  "Plattform auswählen": "Select platform",
  Applications: "Applications",
  "Grund für den Rückbau": "Reason for retirement",
  "Löschung frühestens ab (UTC)": "Do not delete before (UTC)",
  "Ich bestätige die Stilllegung der ausgewählten Plattform und die Information der betroffenen Besteller.":
    "I confirm retirement of the selected platform and notification of affected requesters.",
  "Rückbau ankündigen und Neuanlagen sperren":
    "Announce retirement and block new deployments",
  "Löschung frühestens ab:": "Do not delete before:",
  "Eine Rückbauvoraussetzung ist noch offen.":
    "A retirement prerequisite remains unresolved.",
  "Status prüfen": "Check status",
  "Rückbau fortsetzen": "Continue retirement",
  "Rückbau wiederaufnehmen": "Resume retirement",
  "Rückbauschritte ausblenden": "Hide retirement steps",
  "Rückbaudetails anzeigen": "View retirement details",
  "Projekt des Service Accounts wird geprüft …":
    "Checking the service account's project…",
  "Projektzuordnung erneut prüfen": "Check project assignment again",
  "Projekt des Service Accounts": "Service account's project",
  "Projektzuordnung geprüft.": "Project assignment verified.",
  "Projektdetails zum Service Account": "Service account project details",
  "Das Projekt des Service Accounts konnte nicht ermittelt werden. Prüfe den ausgewählten Zugang und seine Berechtigungen.":
    "The service account’s project could not be determined. Check the selected credentials and their permissions.",
  "Rückbau pausieren": "Pause retirement",
  "Rückbau abbrechen": "Cancel retirement",
  "Rückbau abbrechen und Neuanlagen nach Prüfung wieder zulassen? Bereits gelöschte Ressourcen werden nicht wiederhergestellt.":
    "Cancel retirement and allow new deployments after verification? Resources already deleted will not be restored.",
  "Diese Landing Zone wird stillgelegt. Neue Bestellungen, Erweiterungen und alte Ausführungsfreigaben sind gesperrt. Prüfe den Rückbaustatus.":
    "This landing zone is being retired. New orders, expansions and old execution approvals are blocked. Review its retirement status.",
  "Diese Plattform wird stillgelegt. Neue Application-Bestellungen sind gesperrt.":
    "This platform is being retired. New application orders are blocked.",
  "Dienste über ihre Control Plane bereinigen":
    "Clean up services through their control planes",
  "Application-Ressourcen und Projekt entfernen":
    "Remove application resources and project",
  "Plattformressourcen und Projekte entfernen":
    "Remove platform resources and projects",
  "Leere Ordner abschließend entfernen": "Finalize empty folder deletion",
  "Der Runner sichert noch einen unterbrochenen State. Beende ihn nicht und prüfe den Status später erneut.":
    "The runner is still saving interrupted state. Do not stop it; check the status again later.",
  "Der Runner ist noch nicht nachweislich beendet. Prüfe den Status später erneut.":
    "The runner has not been confirmed stopped. Check the status again later.",
  "Die Ausführung benötigt eine Wiederherstellungsprüfung. Ein erneutes Apply ist gesperrt.":
    "This execution needs a recovery review. Another Apply is blocked.",
  "Das Steuerungsprojekt oder der Service Account gehört zum Rückbauziel. Verwende einen unabhängigen Zugang.":
    "The control project or service account belongs to the retirement target. Use independent credentials.",
  "Der State wurde bereits für den Rückbau übernommen. Ein normaler Abbruch ist nicht mehr möglich.":
    "State has already been handed over for retirement. Ordinary cancellation is no longer available.",
  "Der Runner enthält die angewendete Quellversion nicht. Der Rückbau benötigt ein passendes Runner-Paket.":
    "The runner does not contain the applied source revision. Retirement requires a matching runner package.",
  "Ein Ordner enthält ein Projekt außerhalb des erfassten Rückbauumfangs. Prüfe die Zuordnung vor dem Fortsetzen.":
    "A folder contains a project outside the captured retirement scope. Review its assignment before continuing.",
  "Der unabhängige Service Account konnte nicht bestätigt werden. Prüfe Profil und Projektzuordnung.":
    "The independent service account could not be verified. Check the selected profile and its STACKIT permissions.",
  "Der State hat sich geändert. Prüfe den Status und erstelle einen neuen Plan.":
    "State has changed. Review the status and create a new plan.",
  "Rückbauschritte und Freigaben": "Retirement steps and approvals",
  "Jede Phase benötigt einen eigenen geprüften Plan und eine ausdrückliche Freigabe. Ein Rückbaustart löscht noch keine Ressourcen.":
    "Each phase requires a reviewed plan and explicit approval. Announcing retirement does not delete resources.",
  "Termin ändern und Besteller informieren":
    "Change date and notify requesters",
  "Rückbauzugang erneut bestätigen": "Reconfirm retirement credentials",
  "Unabhängigen Rückbauzugang vorbereiten":
    "Prepare independent retirement credentials",
  "Projekt-ID des unabhängigen Service Accounts":
    "Independent service account's home project ID",
  "Der Service Account und die Configurator-Datenbank müssen außerhalb der zu löschenden Landing Zone bestehen bleiben. Prüfe Datenexporte, Aufbewahrungsregeln und den verbleibenden State im bisherigen Backend.":
    "The service account and Configurator database must survive outside the landing zone being deleted. Review data exports, retention rules and remaining state in the original backend.",
  "Ich bestätige, dass der Rückbauzugang und seine Berechtigungen erhalten bleiben.":
    "I confirm that the retirement credentials and their permissions will remain available.",
  "Ich bestätige die Übernahme des States für den Rückbau. Die bisherigen Ausführungswege bleiben gesperrt; ein normaler Abbruch ist danach nicht möglich.":
    "I confirm the state handover for retirement. Previous execution paths remain blocked; ordinary cancellation will no longer be available.",
  "Rückbauzugang prüfen und State übernehmen":
    "Verify retirement credentials and hand over state",
  "Rückbauplan erstellen": "Create retirement plan",
  Rückbauplan: "Retirement plan",
  Rückbauausführung: "Retirement execution",
  "Wird gestartet": "Starting",
  "Wird initialisiert": "Initializing",
  "Wird validiert": "Validating",
  "Plan wird erstellt": "Creating plan",
  "STACKIT hat die Folder-Löschung noch nicht zugelassen. Die fehlgeschlagene Ausführung bleibt dokumentiert. Prüfe den Status später und erstelle einen neuen Folder-Plan.":
    "STACKIT has not yet allowed folder deletion. The failed execution remains recorded. Check again later and create a new folder plan.",
  "Löschumfang prüfen": "Review deletions",
  "Abschluss erneut prüfen": "Check completion again",
  "Ausführungsstatus prüfen": "Check execution status",
  "Die Ausführung ist beendet. Das Ergebnis wird automatisch geprüft.":
    "Execution has finished. The result is being checked automatically.",
  "Die Abschlussprüfung konnte noch nicht beendet werden. Sie wird automatisch wiederholt.":
    "The completion check has not finished yet. It will retry automatically.",
  "Die Löschfreigabe ist nach der Abschlussprüfung verfügbar.":
    "Deletion approval will be available after the completion check.",
  "Dieser Plan ist nicht mehr freigabefähig. Prüfe den Status und erstelle gegebenenfalls einen neuen Plan mit deinem Zugang.":
    "This plan is no longer eligible for approval. Check the status and, if needed, create a new plan with your credentials.",
  "Unterbrochenen State prüfen": "Review interrupted state",
  "Geplanter Löschumfang": "Planned deletions",
  "Das gesamte Projekt einschließlich manuell angelegter Ressourcen wird gelöscht.":
    "The entire project will be deleted, including manually created resources.",
  "Mit dem Projekt": "With the project",
  "Einzeln über OpenTofu": "Individually through OpenTofu",
  "Ressourcen zur Löschung": "resources to delete",
  "Datenexporte, Backups und Aufbewahrungspflichten sind geprüft.":
    "Data exports, backups and retention requirements have been reviewed.",
  "Ich bestätige die unwiderrufliche Löschung genau dieses geprüften Umfangs.":
    "I confirm permanent deletion of exactly this reviewed scope.",
  "Geprüften Rückbauplan ausführen": "Apply reviewed retirement plan",
  "State-Wiederherstellung prüfen": "Review state recovery",
  "Der ursprüngliche Apply wird dadurch nicht erfolgreich. Prüfe die bereits entfernten Ressourcen und bestätige den unterbrochenen State erst nach nachgewiesenem Runner-Stopp. Danach ist ein neuer Plan erforderlich.":
    "This does not make the original Apply successful. Review resources already removed and approve interrupted state only after the runner is confirmed stopped. A new plan is required afterwards.",
  "Verbleibende Ressourcen": "remaining resources",
  "Ich habe den unterbrochenen State und den Löschumfang geprüft und werde einen neuen Plan erstellen.":
    "I have reviewed the interrupted state and deletions and will create a new plan.",
  "Geprüften State für einen neuen Plan übernehmen":
    "Adopt reviewed state for a new plan",
  "Service-Account-Profil": "Service account profile",
  "Status aktualisieren": "Refresh status",
  "Diese Landing Zone benötigt für den Rückbau einen Runner mit Zugang zu ihren privaten Control Planes. Der State wurde nicht übernommen.":
    "This landing zone needs a runner that can reach its private control planes for retirement. State has not been handed over.",
  "Vor dem Rückbau ist eine gesondert geprüfte Migration des ursprünglichen Terraform-States zu OpenTofu erforderlich. Der State wurde nicht übernommen.":
    "Retirement first requires a separately reviewed migration of the original Terraform state to OpenTofu. State has not been handed over.",
  "Die ursprünglichen Eingaben können mit diesem Quellpaket nicht sicher rekonstruiert werden. Der State wurde nicht übernommen.":
    "The original inputs cannot be safely reconstructed with this source package. State has not been handed over.",
  "Kein nativer Abschlussnachweis verfügbar. Prüfe den Status und die Abschlussprüfung, bevor du fortfährst.":
    "No native completion receipt is available. Check the status and completion check before continuing.",
  "Die Ausführungsumgebung konnte nicht gestartet werden. Es liegt kein OpenTofu-Ergebnis vor. Aktualisiere den Status und erstelle einen neuen Plan.":
    "The execution environment could not be started. No OpenTofu result is available. Refresh the status and create a new plan.",
  "Plan erstellen": "Create plan",
  "Speichern und Plan erstellen": "Save and create plan",
  "Plan erstellen: {{value0}}": "Create plan: {{value0}}",
  "Der aktuelle Entwurf enthält nicht gespeicherte Änderungen. Der Plan verwendet den gespeicherten Stand ohne diese Änderungen. Trotzdem fortfahren?":
    "The current draft has unsaved changes. The plan will use the saved version without those changes. Continue?",
  "Öffne eine Konfiguration, um einen Plan zu erstellen.":
    "Open a configuration to create a plan.",
  "Ausführungsnachweise konnten nicht geladen werden.":
    "Execution evidence could not be loaded.",
  "Die Konfiguration wurde geändert. Öffne den aktuellen Stand und erstelle einen neuen Plan.":
    "The configuration has changed. Open the current version and create a new plan.",
  "Die Konfiguration konnte nicht gespeichert werden. Dein Entwurf bleibt erhalten.":
    "The configuration could not be saved. Your draft is preserved.",
  "Der Plan konnte nicht gestartet werden. Prüfe den Ausführungsverlauf und versuche es erneut.":
    "The plan could not be started. Check the execution history and try again.",
  "Konfiguration wird gespeichert und geprüft …":
    "Saving and checking configuration…",
  "Zugang und Ziel werden geprüft …": "Checking credentials and target…",
  "Plan wird gestartet …": "Starting plan…",
  "Apply erneut versuchen": "Retry Apply",
  "Die Wiederholung berechnet einen neuen Plan auf dem aktuellen State. Prüfe ihn und gib Apply anschließend erneut frei. Bereits ausgeführte Änderungen bleiben berücksichtigt.":
    "Retry creates a new plan against the current state. Review it and approve Apply again. Previously completed changes remain accounted for.",
  Stand: "Version",
  "Aktueller Entwurf · wird vor dem Plan gespeichert":
    "Current draft · saved before planning",
  "Aktueller gespeicherter Stand": "Current saved version",
  "Deployment-Zugang": "Deployment credentials",
  "Zugang hinzufügen": "Add credentials",
  "Zurück zum Plan": "Back to plan",
  "Lege hier einen Deployment-Zugang an. Danach kannst du den Plan direkt starten.":
    "Add deployment credentials here, then start your plan directly.",
  "State-Zuordnung und Ausführungsdetails":
    "State binding and execution details",
  "Verwendet den aktuell freigegebenen Ausführungsstand. Apply übernimmt den geprüften Zugang und die State-Zuordnung aus diesem Plan.":
    "Uses the currently approved execution version. Apply inherits the verified credentials and state binding from this plan.",
  "Die bestehende State-Zuordnung wird geprüft. Apply benötigt anschließend deine separate Freigabe.":
    "The existing state binding is checked. Apply then requires your separate approval.",
  "Ich bestätige Zielorganisation und State-Zuordnung für diesen Plan.":
    "I confirm the target organization and state binding for this plan.",
  "Konfigurationsstand:": "Configuration version:",
  "Nach dem Speichern": "After saving",
  "Zugeordnetes S3-Backend": "Bound S3 backend",
  "Der bisherige Zugang ist nicht mehr verfügbar. Wähle einen Zugang oder lege ihn hier an.":
    "The previous credentials are no longer available. Choose credentials or add them here.",
  "Für Firewall-HA fehlt ein OPNsense-Administrationszugang. Ergänze im Plan-Dialog ein passendes Zugangsprofil und erstelle einen neuen Plan.":
    "Firewall HA needs OPNsense administration credentials. Add a matching credential profile in the plan dialog and create a new plan.",
  "Die gespeicherte Konfiguration wurde geändert. Öffne den aktuellen Stand und erstelle einen neuen Plan.":
    "The saved configuration has changed. Open the current version and create a new plan.",
  "Die Konfiguration wurde seit dem Planstart geändert. Erstelle einen neuen Plan.":
    "The configuration has changed since this plan was started. Create a new plan.",
  "Der Zugang wurde geändert. Wähle den aktuellen Zugang und erstelle einen neuen Plan.":
    "The credentials have changed. Choose the current credentials and create a new plan.",
  "Der Plan verwendet einen anderen Ausführungsstand als der installierte Runner. Erstelle einen neuen Plan mit dem aktuell freigegebenen Stand. Bestehende States und Nachweise bleiben erhalten.":
    "The plan uses a different execution version from the installed runner. Create a new plan with the currently approved version. Existing state and evidence are retained.",
  "Die Zielorganisation des Plans passt nicht zur gespeicherten Konfiguration. Prüfe die Organisation und erstelle einen neuen Plan.":
    "The plan target organization does not match the saved configuration. Check the organization and create a new plan.",
  "Der Fork wurde geändert. Öffne den aktuellen Stand und erstelle einen neuen Plan.":
    "The fork has changed. Open the current version and create a new plan.",
  "Die Backend-Zuordnung stimmt nicht mehr. Prüfe sie im Plan-Dialog und erstelle einen neuen Plan.":
    "The backend binding has changed. Check it in the plan dialog and create a new plan.",
  "Zu viele offene Plan-Anfragen. Lass nicht verwendete Ausführungsnachweise durch den Betreiber prüfen.":
    "Too many pending plan requests. Ask the operator to review unused execution evidence.",
  "Der aktuelle Ausführungsstand ist für neue Pläne nicht freigegeben. Bitte die Runner-Konfiguration prüfen lassen.":
    "The current execution version is not approved for new plans. Ask the operator to check the runner configuration.",
  "Der Plan-Auftrag enthält ungültige oder zur aktuellen API-Version unpassende Angaben. Lade die Seite neu und öffne die gespeicherte Konfiguration erneut.":
    "The plan request contains invalid or incompatible API fields. Reload the page and reopen the saved configuration.",
  "Diese Konfiguration gehört zu einer noch bestehenden Landing Zone. Baue die Instanz zuerst vollständig zurück.":
    "This configuration belongs to an existing Landing Zone. Complete its retirement before deleting the configuration.",
  "Für diese Konfiguration läuft noch eine Ausführung oder eine Wiederherstellung ist offen. Schließe diese zuerst ab.":
    "An execution or recovery is still pending for this configuration. Complete it before deleting the configuration.",
  "Löschen derzeit nicht möglich.": "Deletion is currently unavailable.",
  "Konfiguration „{{value0}}“ endgültig löschen? Der gespeicherte Stand und der zugehörige Chat werden entfernt. Der aktuelle Entwurf bleibt erhalten.":
    "Permanently delete configuration “{{value0}}”? Its saved contents and conversation will be removed. The current draft is retained.",
  "Konfiguration löschen": "Delete configuration",
  "Der Arbeitsbereich kann erst gelöscht werden, wenn alle Landing Zones vollständig zurückgebaut und alle Ausführungen abgeschlossen sind.":
    "Complete retirement of all Landing Zones and finish all executions before deleting this workspace.",
  "Arbeitsbereich „{{value0}}“ endgültig löschen? Alle gespeicherten Konfigurationen und Chats werden gelöscht. Mitglieder verlieren den Zugriff. Bestehende Landing Zones müssen zuerst vollständig zurückgebaut werden.":
    "Permanently delete workspace “{{value0}}”? All saved configurations and conversations will be deleted. Members will lose access. Existing Landing Zones must be fully retired first.",
  "Der Arbeitsbereich enthält noch bestehende Landing Zones. Baue diese zuerst vollständig zurück.":
    "This workspace still contains existing Landing Zones. Complete their retirement first.",
  "Im Arbeitsbereich läuft noch eine Ausführung oder eine Wiederherstellung ist offen. Schließe diese zuerst ab.":
    "An execution or recovery is still pending in this workspace. Complete it before deleting the workspace.",
  "Ich bestätige die endgültige Löschung aller Inhalte und Versionen der oben aufgeführten Buckets.":
    "I confirm the permanent deletion of all contents and versions in the buckets listed above.",
  "Erstelle einen neuen Rückbauplan und bestätige die Löschung der Bucket-Inhalte.":
    "Create a new retirement plan and confirm deletion of bucket contents.",
  "Der Compliance Lock des Projekts blockiert die Löschung. Der Configurator prüft den Status erneut.":
    "The project compliance lock prevents deletion. The Configurator will check again.",
  "STACKIT löscht das Projekt. Der Configurator prüft den Abschluss automatisch.":
    "STACKIT is deleting the project. The Configurator checks for completion automatically.",
  "Der Compliance Lock des Projekts blockiert die Löschung.":
    "The project compliance lock prevents deletion.",
  "Bucket-Inhalte sind durch Aufbewahrungsfristen oder Legal Hold geschützt. Die Bereinigung umgeht diese Sperren nicht.":
    "Bucket contents are protected by retention periods or legal hold. Cleanup does not bypass these protections.",
  "Die Bucket-Bereinigung konnte nicht abgeschlossen werden. Prüfe die Ausgabe und den Bereinigungszugang.":
    "Bucket cleanup could not complete. Check the output and cleanup access.",
  "Der unabhängige Zugang benötigt Zugriff auf Object Storage und die Inhalte der zu löschenden Buckets.":
    "The independent account needs Object Storage access and access to the contents of the buckets being deleted.",
  "Die Buckets sind noch nicht vollständig leer. Prüfe laufende Schreibzugriffe und die Ausgabe; erstelle danach einen neuen Plan.":
    "The buckets are not completely empty. Check ongoing writes and the output, then create a new plan.",
  "Der kurzlebige Bereinigungszugang konnte nicht sicher erstellt oder entfernt werden. Prüfe die Object-Storage-Zugänge des betroffenen Projekts.":
    "The temporary cleanup access could not be safely created or removed. Check Object Storage credentials in the affected project.",
  "Der Bucket-Umfang stimmt nicht mit dem geprüften Rückbauplan überein. Erstelle einen neuen Plan.":
    "The bucket scope does not match the reviewed retirement plan. Create a new plan.",
  "Stand:": "Updated:",
  Genehmigen: "Approve",
  Ablehnen: "Reject",
  "(UTC)": "(UTC)",
  "Budget- und Laufzeitregeln sind auf dieser Instanz noch nicht verfügbar. Kontaktiere den Betreiber.":
    "Budget and lifetime policies are not available on this instance yet. Contact the operator.",
  "Automatische Projektlöschung ist auf dieser Instanz noch nicht verfügbar. Wähle eine Benachrichtigung oder kontaktiere den Betreiber.":
    "Automatic project deletion is not available on this instance yet. Select notification or contact the operator.",
};
