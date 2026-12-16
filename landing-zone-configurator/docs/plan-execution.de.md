<a id="initial-provisioning-plans"></a>

# Erstbereitstellungspläne

[English](plan-execution.md) | [Deutsch](plan-execution.de.md)

[Privaten Cluster nach erfolgreichem Plattform-Apply prüfen](../../private-runner/cycle/README.de.md)

Stand: 2026-10-02. Umsetzung auf `feature/landing-zone-configurator`.

<a id="what-the-user-can-test-after-a-successful-release"></a>

## Was der Benutzer testen kann (nach erfolgreichem Release)

1. Öffne die aktuelle Konfiguration und wähle **Plan erstellen** oder bei Änderungen **Speichern und Plan erstellen**.
2. Wähle im Dialog den Deployment-Zugang. Über **Zugang hinzufügen** lässt sich ein fehlendes Profil direkt anlegen. Prüfe Zielorganisation und State-Zuordnung.
3. Bestätige und starte den Plan. Der Server hält die Vorbereitung intern unveränderlich fest und prüft gespeicherte Revision, Zugang, Ausführungsquelle und State-Identität. Apply bleibt eine eigene Freigabe.
4. Verfolge Initialisierung, Validierung und Planung. Neuladen erhält Job und Ergebnis. Nach einem Plan-Fehler bleibt **Neuen Plan erstellen** direkt verfügbar.
5. Nach einem Apply-Fehler erzeugt **Apply erneut versuchen** einen neuen Plan für dieselbe Konfiguration und denselben State, möglichst mit dem bisherigen Zugang. Eine Checkpoint-Sperre muss zuerst ausdrücklich abgeglichen werden. Verbrauchte gespeicherte Pläne oder unklare Cloud-Operationen werden nicht blind wiederholt.
6. Bei Bedarf einen laufenden Plan abbrechen. Dies widerruft den Broker-Zugang; Cleanup beendet den Runner unabhängig.

Betreiber können vorbereitete Einmal-Runner über die Eingabe `runner_pool_size`
des manuellen Releases aktivieren. Ein bereiter Runner übernimmt einen
autorisierten Auftrag ohne weiteren CF-Containerstart; ohne frische Reserve wird
der bestehende Kaltstart verwendet. Der Runner wird nach diesem Auftrag entfernt
und niemals zwischen Mandanten geteilt. Dies verkürzt die Vorbereitung, nicht
OpenTofus auftragsbezogene Backend-Initialisierung, State-Lock, Validierung oder
Planberechnung. Gespeicherte Vorbereitung und Apply-Freigabe bleiben unverändert.
Standard ist Kapazität null; siehe
[Deployment-Steuerung](../deploy/cloud-foundry/README.de.md).

Eine gleichzeitige Bereitschaftsmeldung kann einen bereiten Eintrag kurz sperren.
Vor dem Kaltstart versucht der Dispatch die Reservierung höchstens vier weitere
Male im Abstand von 50 ms, solange ein frischer Kandidat im selben an die Quelle
gebundenen Pool sichtbar bleibt. Ohne Reserve sowie bei veralteter oder bereits
zugewiesener Reserve gilt weiterhin der Kaltstart. Dieses begrenzte Warten
wiederholt niemals eine gespeicherte Zuweisung oder einen unklaren Datenbankfehler.

Die Bereinigung eines Application-Runners erfordert einen dauerhaft gespeicherten
Dispatch mit `succeeded` oder `failed` und die exakte Zuordnung von Job, App und
Quell-Droplet. Die Pool-Wartung entfernt danach die einmalige CF-App, auch bei
abgeschlossenen Runnern älterer Releases.
Laufende Jobs und Fälle mit `reconciliation_required` bleiben erhalten; allein der
Lease-Ablauf erlaubt niemals das Löschen eines verbrauchten Application-Runners.
`runner_pool_size` zählt die Bereitschaftskapazität, nicht parallel laufende Jobs.
In CF muss Speicher für aktive Jobs und zusätzlich 1 GiB für das Staging des
Templates frei bleiben.

Der Besteller kann einen beendeten Application-Plan ohne Abschlussmeldung
ausdrücklich als fehlgeschlagen abschließen. `POST
/api/v1/applications/jobs/{id}/complete-interrupted-plan` erfordert aktuellen
Mandanten, Origin, CSRF und `{"confirmPlanCompletion":true}`. Kurze
Mandantentransaktionen autorisieren den Besteller und binden App, Quelle und
Backend; CF- und S3-Leseprüfungen laufen außerhalb der Datenbanktransaktionen,
damit die Prüfung eines laufenden Plans dessen Meldungen nicht blockiert.
Exakte App-Zuordnung, Quell-SHA-256, beendete Warm-Prozessinstanzen oder terminale
Einmal-Tasks, wiederholte State-/Sperrprüfungen und erneute Autorisierung gehen
einem unveränderlichen Nachweis und dem Abschluss `failed/cancelled` voraus.
Fehlender State ist nur ohne Apply-Historie zulässig. Die alten
Broker-Meldewege schließen; historische Tickets, Nachweise und State bleiben
erhalten. Ein neuer Plan ist eine separate autorisierte Aktion. Unbekannte oder
fehlende Apps/Prozessnachweise, aktive Prozesse/Tasks, gespeicherte Plan-Artefakte,
Recovery-Nachweise und sämtliche Apply-Jobs bleiben gesperrt. Ablauf einer
Berechtigung beweist niemals das Ende eines Runners.

Bei einem unterbrochenen regulären Application-Apply kann der Besteller
`POST /api/v1/applications/jobs/{id}/inspect-interrupted-apply` mit
`{"confirmInterruptedApply":true}` und denselben Session-/Mandanten-/Origin-/CSRF-
Prüfungen ausdrücklich aufrufen. Kurze Transaktionen binden die exakte Bestellung,
den ursprünglichen gespeicherten Plan, das Backend und den übernommenen Runner;
unabhängige CF-Prüfungen von Stillstand und Quelle laufen außerhalb dieser
Transaktionen. Ein aktueller Nachweis und eine erneute Bindungsprüfung erzeugen
einen unveränderlichen Nachweis und setzen `reconciliation_required/cancelled`.
Damit schließen Broker-Eingabe und -Meldewege, ohne einen vom Worker gemeldeten
Fehler `apply_failed` vorzutäuschen. Die Aktion liest oder verändert weder State
noch Sperren, widerruft oder verlängert keine historischen Freigaben, stoppt oder
löscht keinen Runner und genehmigt keinen neuen Plan oder Apply. Bestehende
Operator-Prüfungen und Ablaufbedingungen bleiben erforderlich. State und Sperre
werden im Nachweis ausdrücklich als ungeprüft erfasst.

**Keine Kunden-Ausführung in dieser Abnahme.** Der Benutzer verlangt ausdrücklich
eine neue Freigabe vor jedem Kunden-Apply; Infrastrukturfreigaben gelten nicht dafür.
Der ältere Erstbereitstellungsplan bleibt plan-only. Der neue Plattformpfad besitzt
einen gated Apply-Endpunkt: nur bei aktivierter Execution, passendem unveränderlichem
Planartefakt/Hash, bestätigter Zielorganisation und erneut geprüften Zugriffs-,
Quell- und State-Bindungen. Ein Export ist keine Apply-Freigabe. Kein Destroy-Pfad.

Ein erfolgreicher Plan ist nicht automatisch fuer Apply freigegeben. Der Server
liefert zu einer gesperrten Freigabe einen Fehlercode und bei nicht unterstuetzten
Komponenten die betroffenen Felder mit Begruendung. Plan- und Apply-Seite zeigen
diese Sperre an; der Apply-Button bleibt sichtbar, aber deaktiviert. Ein
freigabefaehiger Plan zeigt weiterhin die explizite Pruefbestaetigung und verlangt
die exakte UUID der Zielorganisation. Alle Bedingungen werden vor Apply erneut
serverseitig geprueft.

Firewall-Infrastruktur und natives HA können den gespeicherten Plattformplan
anwenden. HA benötigt zusätzlich einen ausdrücklich angegebenen
OPNsense-Administrationszugang, gebunden an Profil und Secret-Version der
Vorbereitung. Ohne diese Bindung wird die Vorbereitung mit
`firewall_administration_required` abgewiesen; alte HA-Pläne benötigen ein neues
Zugangsprofil, eine neue Vorbereitung und einen neuen Plan. Einzelne
Firewall-Instanzen benötigen keinen Appliance-Administrationszugang.
Policy-/API-Key-Bootstrap und VPN-PSKs bleiben separat gesperrt und werden niemals
stillschweigend ausgelassen. Siehe
[Zugang einrichten](deployment-credentials.de.md#optional-firewall-ha-administration).
Broker und nativer HA-Administrationsvertrag werden lokal getestet; echte
Appliance-Erreichbarkeit und HA-Failover benötigen weiterhin eine separat
genehmigte Cloud-Qualifikation. Ein erfolgreicher Plan allein beweist beides nicht.

<a id="platform-drafts-with-project-templates"></a>

## Plattformentwürfe mit Projekt-Templates

Neue Editor-Konfigurationen enthalten Projekt-Template-Entwürfe statt konkreter
Anwendungsprojekte. Ihr tfvars-Export und damit ihr Erstbereitstellungsplan enthalten
**nur die Plattform**, keine Instanzen dieser Vorlagen. Alte Gesamtkonfigurationen
behalten ihre bisherigen Projekte. [Details und Bestandsschutz](project-template-drafts.de.md).

<a id="application-plan-input-and-platform-contract"></a>

## Application-Plan-Input und Plattformvertrag

Der Application-Katalog besitzt einen eigenen Freigabe- und Bestellpfad.
`Plan-Input prüfen` startet keinen CF-Task und legt keinen State an; es zeigt
serverseitig geprüfte Terraform-Variablen und den Entrypoint. Ein tatsächlicher
Cloud-Plan wird über den separat aktivierten Application-Runner ausgeführt.

Ein Platform Engineer kann im Application-Katalog einen JSON-Vertrag aus bereits
angewendeten, geprüften Plattform-Outputs laden. Das Dokument ist kein Terraform-State
und enthält keine Credentials. Minimaler Importvertrag:

```json
{
  "schema_version": 1,
  "organization_id": "00000000-0000-4000-8000-000000000001",
  "targets": {
    "public": {
      "folder_id": "00000000-0000-4000-8000-000000000002",
      "region": "eu01",
      "corporate": false,
      "network_area_id": null,
      "firewall_next_hop_ip": null,
      "ipv4_nameservers": null
    }
  }
}
```

Die UUIDs sind Platzhalter und müssen aus der tatsächlich angewendeten Plattform
kommen. Die Freigabe ist eine bewusste PE-Prüfung der Outputs, **keine automatische
Bestätigung, dass ein angegebener Ordner existiert oder zur Organisation gehört**.
Diese Ressourcenprüfung bleibt vor einer zukünftigen Job-/Credential-Freigabe nötig.

- GET/POST `/api/v1/applications/platform-contracts`: aktuelle Tenant-Mitgliedschaft;
  POST zusätzlich PE-Rolle, gültige menschliche STACKIT-Identität, Origin/CSRF,
  `confirmApproval: true` und gespeicherten SA-Zugang. Optional `credentialProfileId`;
  bei genau einem gespeicherten Profil automatische Auswahl. Organisationszugriff
  wird technisch geprüft, ohne eine zweite menschliche OAuth-Anmeldung zu verlangen.
- Tenant und Revision werden serverseitig bestimmt. Migration 014 persistiert
  unveränderliche Vertragsversionen mit Forced RLS und technischem Prüf-/Versionsnachweis.
  Ein Zugangstest oder Vertrag ist keine Apply-Freigabe.
- POST `/api/v1/applications/templates` kann `platformRevision` und `targetKey`
  gemeinsam binden. Region und Projektart müssen zum Vertragsziel passen;
  tenantfremde Vertrags-IDs werden nicht sichtbar. Änderung erzeugt eine neue Version.
- POST `/api/v1/applications/instances/:id/plan-input` akzeptiert nur `{}`.
  Der Besitzer wird aus Session und Bestellung ermittelt; fremde Bestellungen und
  Client-Identitäts-/Backend-Overrides werden abgewiesen. Identitätsablauf, Widerruf,
  Rollenentzug und geänderte Besteller-E-Mail werden erneut geprüft.
- Der Compiler verwendet exakt die Vertrags- und Template-Version der Bestellung,
  feste Parameterregeln und den eigenen Instanz-State-Key. Der aktuelle geprüfte
  Application-Quellstand unterstützt Public-Projekte mit oder ohne lokales Netz
  und Corporate-Projekte am ausgewählten Plattformziel, optional mit Secrets Manager
  und Observability. Namespace-Dienste des Accelerators gehören ausschließlich zu
  Platform Kubernetes und bleiben von Application-Projektbestellungen ausgeschlossen.
  Namespaces in Clustern innerhalb einer Application Landing Zone sind Teil des Workloads;
  mögliche spätere Building Blocks gehören nicht zu diesem Ausführungsvertrag. Die private/SNA-Ausführung
  für Platform Kubernetes bleibt unter #37 vertagt. Ältere unveränderliche Quellversionen behalten die frühere Einschränkung
  auf Public-Projekte mit lokalem Netz.
  Die Antwort meldet ausdrücklich `cloudPlanExecuted: false` und
  `executionEnabled: false`; keine Schlüssel werden an den Browser geliefert.
  Die unveraenderliche Versions-/Bestellpolicy wird als `applyPolicy` uebernommen
  (`approval-required` oder `direct`); `requiresExplicitApplyApproval: true`
  bleibt fuer beide gesetzt. Eine direkte Policy ist keine Ausfuehrungsfreigabe.

Tatsächliche Application-Plans und -Applies verwenden das separat paketierte,
unveränderliche Application-Root, instanzbezogenen S3-State und auftragsgebundene
serverseitige Credential-Grants. Die Laufzeitfähigkeiten zeigen, ob der konfigurierte
Application-Runner aktiviert ist. `executionEnabled: false` bei Compiler- oder
Vorschauantworten bedeutet, dass diese Aufrufe keine Cloud-Ausführung gestartet haben;
es bedeutet nicht, dass die gesamte Laufzeit deaktiviert ist. Ein gespeicherter
Apply bleibt separat zu bestätigen und an das genaue Planartefakt gebunden.
Ein Quell-Merge aktiviert oder deployt diese Laufzeit nicht.

Die Application-Ausführungslogs sind ein verschlüsselter, begrenzter
Fortschrittsstand. Migration 063 erlaubt den Austausch von Inhalt, Hash und
Kürzungskennzeichen nur während des exakt gebundenen aktiven Dispatchs und unter
den bestehenden Sitzungs-, Delegierungs-, Claim- und Ticketprüfungen. Artefakte,
Recovery- und Bindungsmetadaten bleiben unveränderlich; abgeschlossene Logs
können nicht überschrieben werden. Der Auftraggeber kann gespeicherte
Planfehlerdetails in der Oberfläche lesen, ohne einen weiteren Job zu starten.
Zuvor abgewiesene Log-Aktualisierungen lassen sich aus dem ersten gespeicherten
Fortschrittsstand nicht rekonstruieren.


<a id="common-editor-and-execution-scope"></a>

Application-Plan, Apply und Destroy verwenden denselben authentifizierten
NDJSON-Kanal, begrenzten Wiederverbindungsmechanismus und dieselbe Konsole mit
Mitlaufen/Pause wie die Plattform-Ausführung. Der Endpunkt ist
`GET /api/v1/applications/jobs/:id/output`; JSON-Schnappschüsse bleiben kompatibel.
Verschlüsselte Ausgabe ist während eines aktiven Jobs `live`, auch nach dem ersten
gespeicherten Schnappschuss; `execution` bezeichnet einen beendeten Job. Sitzung,
Arbeitsbereich und Bestellerberechtigung werden während der Übertragung erneut
geprüft. Gespeicherte Änderungen benachrichtigen lokale Abonnenten; andere Instanzen
prüfen spätestens nach einer Sekunde. Einklappen, Navigation und Abmelden beenden
den Kanal. Das Anzeigen von Logs erteilt keine Ausführungsberechtigung.

Ein Plattformplan mit abhängigen Applications kann vor Apply eine Bestätigung der
Auswirkungen benötigen. Die Plan-Ansicht erklärt die Voraussetzung und führt zu
**Apply → Plattformauswirkungen prüfen**. Dort bestätigst du genau den gespeicherten
Plan und prüfst und genehmigst anschließend Apply separat. Unbekannte Auswirkungen,
destruktive Änderungen gemeinsamer Ressourcen und aktive abhängige Ausführungen
bleiben gesperrt; die Bestätigung umgeht diese Prüfungen nicht und verlängert auch
nicht die Gültigkeit des Plans.

## Gemeinsamer Editor und Ausführungsumfang

Schema v3 wird für eine konservative Standalone-Teilmenge unterstützt: eu01,
Organisations-Owner/Auditor, Ordner samt Namen und Owner-/Leseberechtigungen,
optional ein übergeordneter Ordner (UUID), explizit Public-Projekte in bestehenden
Gesamtkonfigurationen, Sandbox-Projekte, Grundeinstellungen und die bisherige
Secrets-Manager-Option. Leere oder nicht gesetzte Ordnerbeschreibungen sind zulässig;
gefüllte Beschreibungen werden bis zur Behebung von #82 gezielt abgewiesen, weil der
Accelerator sie nicht übernimmt. Unterstützte Konnektivität umfasst SNA und
Firewall-/HA-Infrastruktur unter dem oben beschriebenen geschützten
Ausführungsvertrag. Kubernetes, regionale Konnektivität, Firewall-Policy/-Bootstrap,
VPN-Verbindungen mit PSKs und andere nicht unterstützte Dienste bleiben für diesen
Runner gesperrt. Die Prüfung erfolgt anhand
der effektiven Konfiguration, nicht anhand des Template-Namens. UI, Vorbereitung
und Broker verwenden `initialPlanIssues`; vor Übergabe der Zugangsdaten an den
Runner wird erneut geprüft. JSON und tfvars bleiben an dieselbe Git-Revision und
den unveränderten Export-Hash gebunden. Legacy-Dokumente bleiben unterstützt.

Die Organisationstenant-Sperren gelten weiter. Der ältere Erstbereitstellungsplan
verwendet leeren State. Im neuen Plattformpfad wird bestehender State ausschließlich
über die geprüfte Backend-Bindung verwendet; fehlende oder widersprüchliche Bindungen
dürfen keinen stillen Neustart mit leerem State auslösen.
Erweiterte Ausführung: [#89](https://github.com/stackitcloud/stackit-landing-zone/issues/89).

<a id="workflow-and-limitations"></a>

## Ablauf und Grenzen

**Private Kubernetes-APIs:** Der aktuelle CF-Runner hat keinen nachgewiesenen
Zugriff auf Kunden-SNAs. Ein erfolgreicher STACKIT-Zugangstest belegt diesen
Netzwerkpfad nicht. Auch Plan/Refresh mit Kubernetes-/Helm-Providern kann ihn
benötigen. Die zweistufige Ausführung aus
[#37](https://github.com/stackitcloud/stackit-landing-zone/issues/37) ist noch offen
und wird separat umgesetzt. Anforderungen an Ausführungssperren bei Erweiterung
des bisherigen Standalone-Vertrags stehen im
[Grenzenregister](accelerator-limitations.de.md#private-kubernetes-api-ausführungsgrenze).


- POST `/api/v1/plans` verlangt Session, exakten Origin, CSRF-Token und
  `confirmNewDeployment: true`. Nur eine eigene Vorbereitung mit eigenem
  gespeichertem Credential und Rolle admin/deployer wird akzeptiert.
- GitHub-Fork-Zugriff, festgehaltener Head und generierter tfvars-Export werden
  mit dem GitHub-Benutzertoken erneut geprüft. Geänderter Fork-Head erfordert eine
  neue Vorbereitung; es wird keine andere Version still übernommen.
- SQL 004/005 persistiert Aufträge mit Forced RLS, Vorbereitung, Status, Engine-
  und Provider-Lock-Version sowie CF-Droplet-Referenz. Ein aktiver Auftrag pro
  Benutzer/Mandant, höchstens 20 Starts in 24 Stunden; Liste zeigt letzte 100.
- Der Dispatcher verwaltet ausschließlich die separate Organisation
  `lzc-dev-runners`, Space `plans`, SSH deaktiviert. Für jeden Auftrag erstellt er
  eine App ohne Route/Service-Bindings und kopiert das geprüfte Runner-Droplet.
  CF-Manager-Credentials verbleiben im vertrauenswürdigen API-Backend/Release.
- Der Runner erhält drei App-Variablen: Auftrags-ID, feste Broker-URL, zufälliges
  256-Bit-Ticket. In PostgreSQL liegt nur dessen Hash. Gültigkeit maximal 25 Minuten.
  Eine eng begrenzte SECURITY-DEFINER-Funktion löst das Ticket auf genau einen
  aktiven Auftrag auf; danach gelten Eigentümer-/Tenant-RLS und Rollenprüfung.
- Eingaben werden einmal ausgegeben, nach erneuter Rollen-, Profil-, Versions-
  und Organisationsprüfung. Andere Profile oder Mandanten sind nicht auswählbar.
  Die Terraform-Unterprozesse erhalten eine explizite Umgebung ohne Broker-Ticket.
- Fester Accelerator-Commit `a256f6896d11134fdc351786f1be5eba4e56b2e2`, OpenTofu
  1.12.6, Provider-Lock SHA-256
  `a52433c424472d6e618caa3a94579bbcd19b60b759d053cf0d5caf9ac6872888`.
  CI baut nur Upstream-Code dieses Commits und einen Linux-Provider-Mirror.
- OpenTofu 1.12.6 exportiert im Saved-Plan-JSON 1.2 kein Terraform-Feld `complete`.
  Der Worker darf Vollständigkeit für dieses genaue Format nur nach Prüfung der
  gepinnten Engine und seinem festen vollständigen Plan-Befehl ohne Targeting
  bestätigen. Der Summary-Parser verlangt diesen expliziten Engine-Kontext;
  fehlender Kontext, unbekannte Versionen/Formate oder Deferred-Metadaten bleiben
  `not-reported`, ein gemeldeter Teilplan bleibt `incomplete`. Fehlerstatus,
  offene/fehlgeschlagene Checks und alle Artefakt-/State-/Freigabebindungen
  sperren Apply weiterhin. Vorher gespeicherte Summaries werden nicht umgeschrieben.
- Direkte Befehle in `deploy/runner/run-plan.sh`: init mit readonly Lock, validate,
  plan mit detailed exit code und show. Kein frei wählbarer Befehl. Der neue
  Plattformpfad darf Apply nur mit dem freigegebenen gespeicherten Plan ausführen.
- Ergebnisprojektion enthält nur Zahlen, Status und feste Fehlercodes; keine
  Adressen, Attributwerte, Output-Namen, Rohdiagnosen oder Geheimnisse. Auch nicht
  als sensitive markierte Werte werden nicht in diese Summary exportiert.
  Separat zeigt der Runner dem berechtigten Plan-Eigentümer unter
  **OpenTofu-Ausgabe** die normale CLI-Textdarstellung: Live-Logs aus dem privaten
  aktiven Job oder `tofu show -no-color` des exakt hash-/paketgebundenen,
  verschlüsselt gespeicherten Planartefakts. Sitzung, Deployment-Rolle und
  Eigentümer-/Tenant-RLS werden vor jedem Zugriff geprüft; Antworten sind
  `no-store`. Ressourcenadressen und normale Attributwerte sind dort sichtbar,
  sensitive Werte bleiben durch OpenTofu maskiert. Bekannte Credential-Felder
  werden aus Live-Logs zusätzlich entfernt. Plan-Binary und `show -json` bleiben
  serverseitig. Es laufen kein neuer Cloud-Plan, kein Apply und kein Backend-Init;
  die Inspektion verwendet nur backendfreies Init und Show ohne geerbte Secrets.
  Die Apply-Ablauffrist bleibt unabhängig von der read-only Anzeige, solange das
  verschlüsselte Artefakt vorhanden ist.
- Aktive Plattformaufträge öffnen einen NDJSON-Live-Kanal auf
  `GET /api/v1/plans/:id/output` mit `Accept: application/x-ndjson`.
  JSON-Snapshots bleiben für Historie und bestehende Clients erhalten. Der Worker
  liest vollständige Log-Zeilen alle 500 ms und überträgt nur geänderte,
  redigierte Mitschnitte. Nach dem verschlüsselten Commit benachrichtigt die API
  ihre lokalen Abonnenten; andere API-Instanzen prüfen spätestens nach einer
  Sekunde erneut. Unveränderte Ausgabe erzeugt nur ein Heartbeat, keinen neuen
  Mitschnitt. Sitzung, Workspace, Deployment-Rolle und Eigentümerschaft werden
  während der Verbindung erneut geprüft, nicht nur beim Öffnen.
  Verbindungen enden nach spätestens 35 Sekunden und werden bei weiterhin
  aktivem Auftrag erneut geöffnet. Collapse, Navigation und Abmeldung brechen
  sie ab. Pro Eigentümer/Tenant sind je API-Instanz höchstens acht Verbindungen
  erlaubt; langsame Leser erzeugen Backpressure statt unbegrenzter Warteschlangen.
- Der Plan verwendet OpenTofus native `-json`-UI-Ereignisse für tatsächliche
  Fortschrittsmeldungen, auch bevor der fertige Diff existiert. Nur menschliche
  Meldungen des unterstützten UI-Protokolls werden projiziert; rohe Ereignisse,
  Metadaten und Output-Werte werden nicht an den Browser gesendet.
  Unvollständige Zeilen bleiben zurückgehalten, ungültige Ereignisse erhalten
  einen sichtbaren festen Fehlerhinweis. Anschließend ergänzt
  `tofu show -no-color plan.bin` den vollständigen normalen Plantext.
  Init, Validate, Apply und Migration behalten ihre native CLI-Ausgabe.
  Es gibt keine geschätzten Prozentwerte: wenn OpenTofu während einer Operation
  keine Meldung erzeugt, bleiben Phase und Laufzeit sichtbar.
- Während des Laufs und vor dem terminalen Ergebnis sichert der Worker den redigierten CLI-Mitschnitt
  von Init/Validate/Plan/Apply/Migration über `POST /api/runner/output`. Das
  auftragsspezifische Ticket muss gültig und die Eingabe bereits beansprucht sein;
  der Text darf bis zum Abschluss aktualisiert werden, danach ist er eingefroren. Migration 020 legt
  dafür private Output-Spalten unter der bestehenden Eigentümer-/Tenant-RLS an.
  Der Broker verschlüsselt maximal 2 MiB mit AEAD und auftragsspezifischer AAD.
  Erfolgs- und Fehlerausgaben bleiben nach Cleanup und Reload lesbar, ohne laufenden
  Runner. Kürzungen sind gekennzeichnet. Ein harter Prozessabbruch oder gescheiterter
  Upload kann weiterhin historische Ausgabe verlieren; die best-effort Sicherung
  löst weder einen Apply-Retry aus noch ersetzt sie den dauerhaften State-Recovery-
  Empfangsnachweis. Apply-Nachweise zeigen den exakten Plan, SHA-256,
  Zielorganisation, das State-Backend des Auftrags und die Abschlusszeit.
  Ein inkompatibles natives Runner-Paket sperrt Apply bereits vor Dispatch;
  ein neuer Plan mit erneuter Prüfung und Freigabe ist erforderlich.
- Task: 1 GiB RAM, 4 GiB Disk, 18 Minuten Engine-Frist, private Dateien begrenzt.
  SQL-Frist: 25 Minuten. Maintenance alle 30 Sekunden, Cleanup nach mindestens
  30 Sekunden terminalem Status. Auch nach API-Neustart werden Aufträge abgeräumt.
  Bei CF-/Netzfehlern kann Cleanup länger dauern; Ticket-Ablauf bleibt unabhängig.
- Kein automatischer Dispatch-Wiederholungsversuch. Ein Prozessverlust vor Start
  führt zu Abbruch/Ablauf statt stiller Neuausführung. Es gibt noch keinen allgemeinen
  Queue-Scheduler und keine dauerhafte Runner-Heartbeat-Überwachung. Der neue
  Plattformpfad speichert Planartefakte verschlüsselt und bindet sie an Quelle,
  Engine und State-Version. CF-Quoten begrenzen die Gesamtkapazität zusätzlich.
- Vorbereitungen mit Plan-Nachweisen werden nicht gelöscht. Archivierung und
  Aufbewahrungsfristen der Metadaten sind ein nachfolgender Schritt.

<a id="state-lifecycle-according-to-lza"></a>

## State-Lebenszyklus gemäß LZA

Entscheidung des Benutzers: bestehenden
[LZA-Bootstrap](https://github.com/stackitcloud/stackit-landing-zone/blob/main/docs/getting-started.md)
übernehmen. Der gespeicherte Zugang ist der Bootstrap-Service-Account; Projekt und
Account werden nicht erneut angelegt. Ein Plan legt weder Management-Projekt noch
Bucket an. Im neuen Plattformpfad dient das dauerhafte, verschlüsselte HTTP-Backend
nur dem Bootstrap, nicht als permanenter Ersatz für den Kunden-S3-State.

Beim separat freigegebenen ersten Apply erzeugt das Management-Modul den
Kunden-State-Bucket samt Credentials. Danach migriert der Runner mit
`tofu init -migrate-state`; die API bestätigt die Migration erst nach Abgleich von
State-Hash und Remote-Version/ETag sowie gebundener State-Version. Erst danach
wird der HTTP-Primärstate entfernt. Anschließend wird der verifizierte
Management-Service-Account verwendet. Das S3-Backend nutzt `use_lockfile = true`.
Application-Instanzen erhalten jeweils eigene Keys
`applications/<tenant-id>/<instance-id>/terraform.tfstate`; Plattform-,
Application- und Configurator-Infrastruktur-States bleiben getrennt.

Legacy-State-Zuordnungen sind mit `legacy_state_migration_required` gesperrt und
benötigen eine explizite Zuordnung/Migration, keinen neuen leeren State. Bei
`state_failed` oder unbestätigter Migration ist vor Wiederaufnahme ein expliziter
State-Abgleich erforderlich; eine abgeschlossene S3-Kopie kann wie unten
beschrieben ohne erneuten Apply bestätigt werden. Andere Recovery-Fälle
benötigen weiterhin einen geschützten Export. Der Runner übermittelt einen geprüften,
verschlüsselten Recovery-Nachweis und entfernt lokale Fehlerstates erst nach
passender dauerhafter Empfangsbestätigung. Das garantiert keine automatische
vollständige Wiederherstellung nach jedem harten Runner-Verlust; Abgleich und
operative Recovery bleiben erforderlich. Die unabhängige Prüfung in [Issue #262](https://github.com/stackitcloud/stackit-landing-zone/issues/262) zeigt, dass bedingte S3-Schreibzugriffe am geprüften EU01-Endpunkt keinen gegenseitigen Ausschluss erzwingen. Die Serialisierung verwalteter Ausführungen liegt deshalb in der Datenbank. Kein Kunden-Apply wurde in dieser Umsetzung ausgeführt.

<a id="correcting-configuration-after-a-failed-bootstrap-apply"></a>

## Konfiguration nach fehlgeschlagenem Bootstrap-Apply korrigieren

Migration `034_platform_reconciliation.sql` ergaenzt einen ausdruecklichen,
auditierten UI-Abgleich. In der Apply-Ansicht liest erst **Checkpoint pruefen**
den verschluesselten Bootstrap-Checkpoint des eigenen fehlgeschlagenen Applys.
Die Antwort enthaelt nur State-Version, SHA256, Serial, Lock-/Migrationsstatus
und Ressourcenanzahlen nach Typ; keine Attribute, Outputs oder Rohstates.

**Erneute Planung freigeben** erfordert eine gesonderte Bestaetigung zum
unveraenderten Erhalten des States. Die API prueft die angezeigte Version und
Pruefsumme erneut in einer Transaktion. Nur ein regulaer mit `apply_failed`
beendeter, bereits gestarteter Apply mit lesbarem Bootstrap-Checkpoint,
positiver State-Version, ohne gehaltenen Lock, offene Migration oder separaten
Recovery-State ist freigebbar. Ein unveraenderlicher, tenant-/ownergebundener
Auditbeleg bindet Apply, echte Sitzung, State-Key, Version und Pruefsumme.
Gleichzeitige identische Bestaetigungen erzeugen nur einen Beleg. Der Run wird
als fehlgeschlagen abgeschlossen; State, Version, Lock und Backend bleiben
unveraendert. Es erfolgen weder Cloud-Zugriffe noch ein automatischer Plan/Apply.

Danach kann der Benutzer die korrigierte Konfiguration speichern und daraus
direkt einen neuen Plan gegen denselben bestehenden State starten. Fuer Apply ist erneut die separate Pruefung und Freigabe des neuen
gespeicherten Plans erforderlich. Der alte Plan bleibt verbraucht. Bei einem
zwischenzeitlich veraenderten Checkpoint ist eine neue Pruefung erforderlich.
Unklare Runner-Abbrueche, nicht verifizierbare Migrationen und separate Recovery-
States bleiben gesperrt und benoetigen einen gesonderten operativen Abgleich.
Es gibt keine automatische Entsperrung, State-Loeschung, Import- oder
Destroy-Aktion. Die Migration muss vor Nutzung der neuen API aktiviert sein.

### Erneute Planung nach einem fehlgeschlagenen Apply mit S3

Eine abgeschlossene Bootstrap-Migration behält `pending_backend_id` als Nachweis. Entspricht diese Referenz dem aktiven Backend und wurde der Bootstrap-Ciphertext entfernt, ist die Migration abgeschlossen. Ein anderes vorgemerktes Backend oder ein noch vorhandener Bootstrap-State bleibt gesperrt.

Nach einem gemeldeten S3-Fehler `apply_failed` stoppt die Hintergrundwartung nach
einer kurzen Abschlussfrist genau den geprüften Runner. Die App bleibt zur Prüfung
gestoppt; die normale Bereinigung folgt dem Abgleich. Dies gibt den Lauf nicht frei
und verändert keinen State. Timeouts, unklare Fehler, separate Recovery-States und
offene Migrationen sind ausgeschlossen. Ein Wartungszeitpunkt verhindert nur
wiederholte Stop-Anfragen; Checkpoint und Bestätigung prüfen den aktuellen CF-App-,
Task- und Prozesszustand weiterhin unabhängig.

Bei einem bestehenden S3-Backend prüft die Recovery den registrierten Remote-State
anstelle eines Bootstrap-Checkpoints. Nur der Eigentümer eines mit `apply_failed`
beendeten Laufs darf die erneute Planung bestätigen. Genau dieser Runner muss
beendet oder bereits bereinigt sein; lokale Locks, offene Migrationen und separate
Recovery-States verhindern den Abgleich. Der S3-Lock wird vor und nach jedem Lesen
geprüft. Die Antwort enthält nur Ressourcenanzahlen, Serial, State-Version,
Inhaltshash und Remote-Objektidentität.

Die Bestätigung prüft Version, Hash und Objektidentität mit einem zweiten Lesen
ohne S3-Lock erneut. Ein geändertes Objekt macht die Bestätigung ungültig. Die
Transaktion speichert unveränderliche Nachweise, aktualisiert bei Bedarf lokale
Remote-Identität und Version und setzt den Lauf auf fehlgeschlagen. Sie verändert
S3 nicht, stellt keinen State wieder her, entfernt keine Locks, startet keinen
Runner und wiederholt keinen Apply. Ein neuer Plan gegen dieselbe Konfiguration
und denselben State ist erforderlich. Unklare Unterbrechungen bleiben gesperrt.
Unabhängige externe Schreiber liegen weiterhin außerhalb der Serialisierung durch
die Anwendung.

### Weltweit eindeutige Bucket-Namen

Object-Storage-Bucket-Namen gelten STACKIT-weit. `bucket_naming = "project-id"`
ist der Standard für Management- und Workload-Buckets. Namen enthalten die
vollständige ID ihres Projekts und ein Zwecksuffix (`default`, `tfstate`, bei
Bedarf `audit-logs`). Nur der lesbare Präfix wird auf insgesamt höchstens 63 Zeichen
gekürzt.

Vor dem Upgrade einer Installation mit bereits angelegten bisherigen Bucket-Namen
`bucket_naming = "legacy"` explizit im Root bzw. Kindmodul setzen. Andernfalls plant
OpenTofu Ersetzungen; diese Änderung migriert weder Bucket-Inhalte noch die
Backend-Konfiguration. Vorhandenen State beibehalten und den vollständigen Plan
prüfen. Ein teilweise ausgeführter Bootstrap ohne Bucket-Instanzen kann mit seiner
bestehenden Projekt-ID den neuen Standard verwenden. Configurator-Ausführung
benötigt zusätzlich einen geprüften Runner-Pin mit diesem nativen Vertrag; eine
Quellcodeänderung allein aktualisiert keinen gehosteten Runner.
Siehe [den erfassten Namensfehler](https://github.com/stackitcloud/stackit-landing-zone/issues/127).

### Mehrere Fehler bei einem teilweise ausgeführten Bootstrap-Apply

Unabhängige Zweige können fehlschlagen, nachdem andere Ressourcen bereits erstellt
wurden. Konfigurationsidentität und Bootstrap-Checkpoint beibehalten. Vor der
Freigabe eines neuen Plans den Checkpoint prüfen; weder den verbrauchten Plan
wiederholen noch eine neue leere Bereitstellung bestätigen. Nach den Korrekturen
den neuen Plan auf unerwartete Ersetzungen oder Löschungen prüfen und Apply
separat freigeben.

Ein Monitoring-Serviceplan unterstützt keine Logs-/Trace-Aufbewahrung. Diese
Felder auslassen oder explizit auf null setzen; Root und Management-Modul erhalten
null und weisen explizite Monitoring-Werte vor Apply zurück. Andere Tarife nutzen
bei ausgelassenen Werten ihren Servicestandard; explizite Werte bleiben erhalten.

Ein Object-Storage-Fehler `bucket.name_conflict` belegt keine Zugehörigkeit des
Buckets zu dieser Bereitstellung. Vor Import oder gezielter Namenskorrektur den
Checkpoint mit einer autorisierten Abfrage im exakten Management-Projekt
abgleichen. Dafür nicht `company_code` ändern: Das betrifft viele bestehende
Ressourcen. Ein sensibler HA-Provisioner kann seine Fehlerausgabe verbergen;
erstellte VMs belegen weder eine erfolgreiche Anmeldung noch die HA-Konfiguration.

<a id="completing-a-successful-apply-with-pending-s3-confirmation"></a>

### Erfolgreichen Apply mit offener S3-Bestaetigung abschliessen

OpenTofu 1.12.6 verwendet bei der HTTP-zu-S3-Migration eine neue Lineage und
Serial 1. Das ist mit dem echten, gepinnten Runner-Binary und ausschliesslich
synthetischen lokalen HTTP-/S3-Endpunkten reproduziert, auch nach mehreren
Ausgangs-State-Schreibvorgaengen. Die fruehere Forderung nach identischem
Gesamt-Hash, Lineage und Serial lehnte diese erfolgreiche Kopie ab.
`migrationStateMatches` akzeptiert neben einer exakten Vollkopie nur diese
nachgewiesene Transformation: Quellversion 1.12.6, neue Lineage, Ziel-Serial 1
und ansonsten exakt gleicher kanonischer State-Inhalt. Ressourcen, Attribute,
Outputs, Format, Version und alle weiteren Felder bleiben vollstaendig geprueft.
Nur die Reihenfolge der obersten `check_results`-Liste wird beim gepinnten
nativen Migrationsvergleich normalisiert. Alle vollstaendigen Pruefeintraege
einschliesslich ihrer verschachtelten Inhalte und mehrfacher Eintraege bleiben
erhalten; es wird nichts entfernt oder auf erfolgreiche Statuswerte reduziert.
Diese Reihenfolgeaenderung ist mit echten OpenTofu-Validierungen reproduziert.
Globale State-Hashes, Quell-Sicherungsbelege und andere Array-Reihenfolgen
bleiben unveraendert. Geaenderte Pruefergebnisse oder Ressourcen bleiben gesperrt.
Unbekannte Versionen oder beliebige Serial-/Inhaltsaenderungen werden nicht
freigegeben. Das Host-Binary darf nicht als Runner-Version angenommen werden;
der Native-Test verwendet `LZC_NATIVE_TOFU_BINARY` und prueft die echte Version.

Bei einem regulaer beendeten `state_failed` mit gebundener offener Migration
liest **Checkpoint pruefen** auf ausdruecklichen Klick den verschluesselten
Bootstrap-State und den bereits registrierten S3-State. Es werden nur aggregierte
Metadaten angezeigt, einschliesslich S3-Pruefstand, Serial und dem Bool-Wert,
ob die Lineage erhalten blieb. Ohne Lock, separate Recovery oder abweichenden
Inhalt kann der Benutzer die eigene **Backend-Migration bestaetigen**.

Diese Bestaetigung bindet Quellversion, Quell-SHA und den exakten Remote-
Objektstand. Vor Abschluss werden alle Belege erneut geprueft. In derselben
Transaktion erfolgen der bereits vorhandene CAS-Backend-Wechsel, der
unveraenderliche Auditbeleg und der Abschluss des Applys als `succeeded`.
Erst nach erfolgreichem S3-Abgleich wird der temporaere Bootstrap-Primaerstate
entfernt. Identische parallele Bestaetigungen sind idempotent. Kein Runner,
Apply, S3-Schreibzugriff, Import, Unlock oder Destroy wird dabei gestartet.
Bei einem geaenderten Pruefstand bleiben Bootstrap-Sicherung und Recovery-
Sperre erhalten. Eine neue Schema-Migration ist hierfuer nicht erforderlich.

<a id="local-activation-on-2026-10-06"></a>

### Lokale Aktivierung am 2026-10-06

Nach ausdruecklicher Freigabe wurden die laufende Kunden-DB privat gesichert,
der vollstaendige Dump in einer getrennten loopbackgebundenen PostgreSQL-17-
Instanz restauriert und dort mit dem echten Migrator auf Migration 034 gebracht.
Zeilenzahlen und Hashes aller 32 bestehenden Tabellen in `lzc` und `lzc_auth`
blieben unveraendert. Erst danach wurde die API ohne laufende Kundenjobs neu
gestartet. Derselbe Vergleich bestand auch nach der Live-Migration.

Die Live-DB enthaelt nun Migrationen 001 bis 034; die neue Audit-Tabelle ist leer
und hat erzwungene RLS. Der fehlgeschlagene Apply bleibt `recovery_required`.
Das bisherige unveraenderliche Platform-Runner-Paket bleibt aktiv;
Application-Ausfuehrung bleibt ausdruecklich deaktiviert. API und UI-Proxy
antworten auf Health-Pruefungen mit 200, die neuen Checkpoint-/Freigaberouten
ohne Anmeldung mit 401 und der deaktivierte Application-Runner mit 404.
Die UI liefert den qualifizierten aktuellen Build. Die temporaere Restore-
Instanz samt eigenem Volume wurde entfernt; privater Dump und Hash-Nachweise
bleiben fuer Wiederherstellung erhalten.

Diese Aktivierung pruefte ausschliesslich Sicherung, Schema, Datenbewahrung
und Zugriffssperren. Der Kunden-Checkpoint wurde weder entschluesselt noch
freigegeben. Die echte Checkpoint-Pruefung und Bestaetigung erfolgen durch den
Benutzer in seiner angemeldeten UI. Es wurde kein Cloud-Plan/Apply gestartet.

<a id="activation-of-the-s3-completion-fix-on-2026-10-06"></a>

### Aktivierung des S3-Abschluss-Fixes am 2026-10-06

Nach dem vom Benutzer gemeldeten erfolgreichen Apply und `init -migrate-state`
wurde der aktuelle DB-Stand erneut privat gesichert. Vor dem reinen Code-
Neustart liefen keine Platform- oder Application-Jobs. Zeilenzahlen und Hashes
aller 33 bestehenden Tabellen, nun einschliesslich Recovery-Belegen, blieben
nach dem Neustart unveraendert. Migrationen 001 bis 034, das gebundene native
Platform-Paket und die deaktivierte Application-Ausfuehrung bleiben bestehen.
API und UI-Proxy `/healthz` antworten mit 200; Checkpoint-/Freigaberouten ohne
Anmeldung mit 401 und der deaktivierte Application-Runner mit 404.

Der aktuelle Build besteht das kanonische Gate mit 376 Unit-Tests sowie alle
42 isolierten PostgreSQL-Brokerfaelle, 16 Backend-Tests einschliesslich echter
lokaler OpenTofu-1.12.6-Migration und 12 betroffene Desktop-/Mobil-Browserfaelle.
Die Browser- und Brokerfaelle verwenden kontrollierte Testdaten; sie belegen
nicht den erfolgreichen S3-Abgleich des Kundenlaufs. Dieser wurde bei der
Aktivierung weder gelesen noch bestaetigt und bleibt ein ausdruecklicher
UI-Schritt des Benutzers. Es wurde kein Kunden-Apply wiederholt.

<a id="demonstrated-check-ordering-and-correction-on-2026-10-06"></a>

### Nachgewiesene Check-Reihenfolge und Korrektur am 2026-10-06

Nach ausdruecklicher Freigabe wurde genau der offene Migrationsfall lokal
entschluesselt und dessen gebundener S3-State ausschliesslich lesend verglichen.
Es wurden nur maskierte Strukturpfade und Gleichheits-/Anzahlmetadaten
ausgegeben, keine Werte, Schluessel oder Rohstates. Alle 36 vollstaendigen
Pruefeintraege waren gleich, aber anders angeordnet; Ressourcen, Attribute und
Outputs waren identisch. Der korrigierte Vergleich besteht auch fuer diesen
State. Der vorherige Vergleich wurde mit 24 echten lokalen OpenTofu-
Validierungen als fehlschlagender Native-Regressionsfall reproduziert.

Nach frischem privaten Backup und null aktiven Jobs wurde nur die API mit
unveraendertem Platform-Paket neu gestartet. Alle 30 Nicht-Authentifizierungs-
Tabellen, insbesondere States, Backends, Plans, Artefakte und Recovery-Belege,
blieben unveraendert. Parallel wurden eine weitere Sitzung und Aenderungen an
Identitaets-/Zugangsmetadaten beobachtet; diese drei Tabellen sind deshalb
nicht als unveraendert ausgewiesen und wurden nicht zurueckgesetzt.
Keine Schema-Migration oder S3-Schreibaktion wurde durchgefuehrt; die eigentliche
Backend-Bestaetigung bleibt ein gesonderter Benutzer-UI-Schritt.
Das Gate besteht mit 387 Unit-Tests, 27 Backend-Tests einschliesslich nativer
Migration und allen 42 isolierten PostgreSQL-Brokerfaellen.

<a id="portable-github-export"></a>

## Portabler GitHub-Export

Der Export schreibt atomar `landing-zone.json`, `landing-zone.tfvars` und eine
kurze CLI-Anleitung unter `src/config/custom/<configuration-id>/`. Bei einer
serverseitig verifizierten S3-Bindung kommt `backend.tf.json` hinzu: vollständige
Standard-Terraform-Backend-Konfiguration ohne AWS-/SA-Schlüssel oder State-Datei.
Nur `backend_not_found` erlaubt einen neuen Bootstrap-Export ohne Backend;
Service- und Berechtigungsfehler brechen das Speichern ab. Eine vorhandene
Backend-Datei muss exakt dem deterministischen Git-Blob-Hash des geprüften
Deskriptors entsprechen. Andernfalls gilt `backend_configuration_changed`;
fehlt die Bindung, gilt `backend_configuration_missing` statt Metadatenverlust.

Beim ersten DB-zu-GitHub-Export bleibt die Konfigurations-ID erhalten. Eine
bereits geöffnete Git-Konfiguration behält ihre eigene ID. Bei abweichender
Quell-ID exportiert der Server den gebundenen Deskriptor ohne Alias- oder
State-Mutation; eine neue Vorbereitung muss den registrierten Backend-ID
ausdrücklich auswählen. Für unabhängigen CLI-Betrieb: geprüften Accelerator-Code
verwenden, ursprünglichen Backend-Block in `src/backend.tf` deaktivieren,
exportierte Backend-Datei nach `src/backend.tf.json` kopieren und genau einen
aktiven Backend-Block behalten. AWS-Zugang aus dem Management Secrets Manager
gemäß LZA in die Umgebung laden, dann `tofu init` und
`tofu plan -var-file=config/custom/<configuration-id>/landing-zone.tfvars`.
Ohne S3-Bindung zuerst LZA-Bootstrap und verifizierte State-Migration abschließen.

<a id="acceptance"></a>

## Abnahme

- [x] API: Session/CSRF, striktes Eingabeschema, Erstbereitstellungsbestätigung,
  persönliches GitHub-Token und kein Apply-Endpunkt getestet.
- [x] PostgreSQL: fremde Aufträge, konkurrierender Start, Ticket-Replay, Status-
  Reihenfolge, Ablauf und gezieltes Cleanup getestet.
- [x] CF-Client: eigene App, feste Befehle, nur drei Job-Variablen und keine Route.
- [x] Desktop/Mobil: Plan-Start, laufender Status, Ergebnis nach Reload, kein Apply.
- [x] Lokaler echter OpenTofu-Vertragstest ohne Cloud-Zugang und ohne Apply.
- [x] Separate CF-Organisation samt Manager per Plattform-IaC erstellt.
- [x] Runner-Space/Rollen per Runtime-IaC erfolgreich angewendet.
- [x] Linux-Paket, Provider-Mirror und CF-Engine-Test erfolgreich.
- [x] Live-App: separaten Runner ohne Service-Bindings prüfen, ungültiges Ticket
  darf keinen Kundenauftrag ausführen; Probe-App entfernen.
- [ ] Erster persönlicher Kunden-Plan durch den Benutzer.

<a id="live-acceptance-on-2026-09-30"></a>

## Live-Abnahme vom 2026-09-30

[Release 36727211809](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36727211809)
für `b5686ef` erfolgreich: CF-Engine init/validate, Datenbankmigrationen,
PostgreSQL-/Secrets-Manager-Verbindungen, separate Probe-App und öffentliche
Route. Runner-Verwaltungsidentität hat keinen Zugriff auf die Configurator-App;
Probe-App ohne Routen oder Service-Bindings. Zufälliges, nicht registriertes Ticket
führte zu einem fehlgeschlagenen Task. Dies ist eine Infrastruktur-/Isolationsprobe,
noch kein erfolgreicher persönlicher Kunden-Plan.

Gemessen vom Dispatch bis zur Task-Erstellung: **3.907 ms**; bis zum beobachteten
Task-Ende: **12.244 ms**. Ein Einzelwert, keine Latenzgarantie. Die Probe nutzt die
vorab gestagte Vorlage, keinen `cf push` pro Auftrag. Reguläre Jobausführung hat
zusätzlich Eingabe-/Zugriffsprüfung und OpenTofu-Laufzeit. Kein Kunden-Apply.

<a id="sources"></a>

## Quellen

[OpenTofu JSON-Format](https://opentofu.org/docs/internals/json-format/),
[Plan-Exitcodes](https://opentofu.org/docs/cli/commands/plan/),
[CF V3 Droplet-Kopie](https://v3-apidocs.cloudfoundry.org/version/3.199.0/index.html#copy-a-droplet),
[CF V3 Tasks](https://v3-apidocs.cloudfoundry.org/version/3.199.0/index.html#create-a-task).

<a id="release-of-the-v3-standalone-plan-path-2026-10-01"></a>

## Release des v3-Standalone-Planpfads (2026-10-01)

Commit `9aa3322`, [Release 36849188406](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36849188406)
und [Validierung 36849188417](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36849188417)
erfolgreich. Lokal 123 Unit-, 22 PostgreSQL- und 38 Browserprüfungen; echter
OpenTofu-Plan-Summary-Test und vier native Application-Root-Verträge mit 1.12.6.
Die Datenbankprüfung umfasst Legacy/v3 und die erneute Sperrprüfung im Broker.
Die Live-App liefert das neue Bundle, Health 200 und anonym geschützte APIs 401.
Dies ist keine persönliche Kunden-Plan-Abnahme und kein Kunden-Apply.

<a id="governance-qualification-and-service-account-federation-2026-10-01"></a>

## Governance-Qualifikation und Service-Account-Föderation (2026-10-01)

Die Freigabe der Governance-Eingaben wird zusätzlich mit dem tatsächlich
verwendeten Governance-Modul geprüft: `npm run test:plan` ruft den separaten
`test-governance-contract.sh` auf. Quellhashes binden die Prüfung an den
Accelerator-Pin. OpenTofu 1.12.6 plant mit Mock-Providern in bereinigter Umgebung,
ohne Cloud-Credentials und ohne Apply. Geprüft werden Organisationsrollen
`owner`/`organization.auditor`, Ordnerrollen `owner`/`auditor`, das Auslassen
doppelter Ordnerzuweisungen für Organisations-Owner, beide Elternvarianten sowie
die Ablehnung nicht leerer Ordnerbeschreibungen.
Diese lokale Qualifikation ersetzt keinen Plan gegen die konkrete Kundenorganisation.

Der geprüfte Quellnachweis liegt unter
`app/integration/fixtures/governance/source.json`. Bei Änderungen am Plattform-
Runner-Pin die Root- und Governance-Dateihashes gegen genau diesen Commit prüfen
und alle vorhandenen Governance-Pläne erneut ausführen. Die strikten Revisions-/
Hashprüfungen sowie Rollen- und Eigentümer-Assertions bleiben erhalten. Die
PR-Validierung führt den vollständigen Ablauf `npm run test:plan` einschließlich
dieser Qualifikation aus; Release-Builds wiederholen ihn vor der Paketierung des
isolierten Runners.

**Service-Account-Föderation für CI/CD** ist eine optionale Editor-Komponente.
Sie regelt, welche OIDC-Tokens externer Pipelines den Management-Service-Account
nutzen dürfen; sie ist keine Benutzeranmeldung am Configurator.
`issuer` ist der vertrauenswürdige Aussteller, `aud` die Token-Zielgruppe und
`sub` beispielsweise das konkrete GitHub-Repository mit Branch. Bedingungen
verwenden den vom gepinnten Provider unterstützten Vergleich `equals`; `aud`
ist erforderlich. Die GitHub-Vorlage begrenzt `sub` auf einen angegebenen Branch
und gilt nicht unverändert für Jobs mit GitHub Environments.

Die Komponente richtet keinen Workflow oder Token-Austausch ein und entfernt
keine bestehenden Schlüssel. Für den aktuellen Configurator-Runner und einen
kleinen Erstbereitstellungsplan ist sie nicht erforderlich. Ihre Ausführung
bleibt bis zur gesonderten Runner-Qualifikation gesperrt; Speichern und Bearbeiten
der Konfiguration bleiben möglich.

Quelle: [STACKIT Provider 0.114.0 – Service Account Federated Identity Provider](https://registry.terraform.io/providers/stackitcloud/stackit/0.114.0/docs/resources/service_account_federated_identity_provider).

<a id="release-evidence"></a>

### Release-Nachweis

- Quellstand `64e33cb`, [Release 36856248765](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36856248765) und [Validierung 36856248770](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36856248770) erfolgreich.
- Lokal: 140 Unit-Tests, Desktop-/Mobil-Browserprüfung einschließlich Überlaufprüfung, drei Governance-Mockpläne sowie die vorhandenen OpenTofu-Plan-/Application-Vertragstests erfolgreich.
- Live: SPA und Assets HTTP 200 (`index-CnPzJNzo.js`, `index-DoULK2fp.css`), `/healthz` HTTP 200, anonyme Session HTTP 401. Release-Verbindungstests erfolgreich.
- Kein Kunden-Apply, keine Abnahme eines echten Kunden-Plans und kein Merge nach main.

<a id="limited-platform-credential-grants"></a>

## Begrenzte Plattform-Credential-Grants

Lokal implementiert am 2026-10-05, noch nicht in der laufenden Kunden-API
aktiviert: Migration `025_plan_credential_grants.sql` legt bei ausdruecklichem
Plan-Start beziehungsweise bestehender ausdruecklicher Apply-Freigabe einen
Grant in derselben Transaktion an. Es gibt keine allgemeine Credential-
Delegation und keine automatische Nachruestung fuer alte wartende Jobs.

Der unveraenderliche Beleg bindet Job, Tenant, Benutzer, Vorbereitung,
Organisation, Credential-Profil, Secret-Version, Key-ID, Manifest-Hash und
Operation (`plan` oder `apply`). Seine Gueltigkeit endet spaetestens mit
Job-Ticket oder ausstellender Sitzung. Er enthaelt keine Schluessel oder Tokens.
SQL prueft die Bindung an den echten Job und dessen Vorbereitungsdaten;
RLS begrenzt Zugriff auf den eigenen aktuell autorisierten Deployment-Benutzer.

Der Runner beansprucht den Grant einmalig, bevor die technische Credential-
Pruefung oder der Secret-Abruf stattfinden. Fehlende, abgelaufene, widerrufene
oder abweichende Grants sperren diese Nutzung. Vor Rueckgabe von Schluessel,
Backend und gegebenenfalls gespeichertem Plan werden Grant, Ablauf und
initialisierender Job erneut geprueft. Ein fehlgeschlagener Claim wird nicht
zurueckgesetzt; ein neuer Auftrag verlangt eine neue ausdrueckliche Freigabe.
Parallele Input-Anfragen koennen nur einmal Credentials erhalten.

`POST /api/v1/plans/{id}/credential-grant/revoke` verlangt Origin, CSRF, den
aktuellen `x-lzc-tenant` und ausschliesslich
`{"confirmCredentialGrantRevocation":true}`. Wiederholter Widerruf liefert
denselben Beleg. Normales Plan-Abbrechen widerruft einen noch ungenutzten
Grant ebenfalls. Bereits beanspruchte Grants liefern
`credential_grant_already_consumed`; bereits uebertragene Credentials koennen
nicht aus einem Runner zurueckgeholt werden. Laufender Worker, Cloud-IAM-
Schluesselrotation und Recovery muessen bei einem solchen Vorfall gesondert
behandelt werden. Ticketgebundene Ergebnis-/Recovery-Endpunkte bleiben
unveraendert und sind nicht erneut Credential-Ausgabe.

Diese Grenze beschraenkt den Credential-Abruf, nicht die Cloud-IAM-Rechte des
Schluessels oder eine bereits laufende Operation. Least-Privilege-Qualifikation,
Application-Root-/Instanz-Dispatch mit eigenem State und Grant sowie echte
Zwei-Organisations-/Widerrufsabnahme bleiben #91/#93. AO erhalten durch diesen
Schritt keinen Zugriff auf Plattform-Credentials. 31 echte isolierte PostgreSQL-
Broker-/Grantfaelle und der kanonische Gesamtcheck bestehen.

<a id="local-application-runner-root-2026-10-05"></a>

## Lokaler Application-Runner-Root (2026-10-05)

Der Feature-Zwischenstand ist lokal als `4ad9367` gesichert. Der separate
Application-Quell-Pin ist `4d15d7870afa323badd93559d8b37c5a8d138dcf`;
Backend, Provider und Versionsanforderungen liegen in getrennten Dateien.
Der bisherige Plattform-Pin `a256f6896d11134fdc351786f1be5eba4e56b2e2`
und bereits gebundene Runner-Pakete bleiben unveraendert.

Mit `LZC_LOCAL_RUNNER_PACKAGE=true` und `LZC_PACKAGE_APPLICATION_ROOT=true`
packt das Build-Skript zusaetzlich ausschliesslich `src/application` und
`src/modules/landing-zone` aus dem festen Git-Pin als `application-src`.
Ein neuer, noch nicht existierender `LZC_RUNNER_PACKAGE_DIR` ist zu verwenden.
Der eigene Provider-Lock pinnt STACKIT 0.114.0 und time 0.14.1, mit geprueften
Checksummen fuer Darwin ARM64 und Linux AMD64. Seine SHA-256 ist
`d40debbff204aee590c2a76d09f6ad3234643329b438fd5c6497de60687f6fa5`.
Die Application-Paketierung ist fuer den produktiven Build bewusst gesperrt.

Die neuen Worker-Modi `application-plan` und `application-apply` verlangen
den festen Application-Pin/Lock und eine strikte Bindung aus `tenantId` und
`instanceId`. Der S3-Key muss exakt
`applications/<tenantId>/<instanceId>/terraform.tfstate` sein; Lockfile ist
verpflichtend. Bootstrap-/Plattform-State und freie Root-Pfade werden abgewiesen.
Das Arbeitsverzeichnis behaelt den relativen Modulpfad, liegt aber getrennt
vom Plattform-Root. Apply verwendet nur den gespeicherten Plan, ohne Replan
oder Bootstrap-Migration. Bei fehlgeschlagener Recovery-Uebertragung bleiben
nur der private Application-Recovery-State und seine Verzeichnisse erhalten.

Dies ist noch kein Application-Broker-Dispatch oder Cloud-IAM-Scope:
`executionEnabled: false` bleibt bestehen. Instanz-Jobs, eigene echte Locks,
PE-autorisierte Credential-Grants, Ablauf/Widerruf, Quoten und explizite Upgrades
muessen noch angebunden werden. Der neue Quell-Pin braucht eine ausdrueckliche
neue Template-Veroeffentlichung; gespeicherte Versionen/Plans werden nicht
umgebunden. Kein aktives Paket wurde ausgetauscht und keine Kundenoperation
gestartet. Die Worker-Tests verwenden eine kontrollierte Engine, waehrend
Paket-Init/Validate und die nativen Mock-Vertragstests echtes OpenTofu verwenden.

<a id="prepared-application-jobs-and-grant-evidence-2026-10-05"></a>

## Vorbereitete Application-Jobs und Grant-Belege (2026-10-05)

Der Begriff Quell-Pin bezeichnet eine feste Git-Commit-ID des Accelerator-
Terraform-Codes, keine Zugangsdaten oder persoenliche PIN. Neue Publikationen
koennen `acceleratorRevision` ausdruecklich auf den qualifizierten Application-
Commit `4d15d7870afa323badd93559d8b37c5a8d138dcf` setzen. Dies erzeugt eine neue
immutable Template-Version; der bisherige Default und alle Altversionen bleiben
unveraendert. Andere Commits werden abgewiesen. Die API-Pin-Auswahl ist noch
nicht als zusaetzlicher UI-Publikationsschritt angebunden.

Migration 026 speichert Jobs mit Status `prepared` und SQL-abgeleitete Grant-
Belege. `POST /api/v1/applications/instances/{id}/jobs` verlangt genau
`{"idempotencyKey":"<uuid>","confirmPlan":true}`. Session, aktueller Tenant,
Origin und CSRF werden geprueft; Rolle, verifizierte Bestelleridentitaet,
Eigentum, Version/Policy und Compiler-Eingaben werden erneut aus den gespeicherten
Datensaetzen gelesen. Nur der qualifizierte Application-Quellstand wird angenommen.
Ein transaktionaler Lock serialisiert den Idempotenzschluessel. Wiederholung
liefert denselben gueltigen Auftrag; abgelaufener oder widerrufener Grant wird
nicht durch Retry erneuert. Ein frischer Auftrag braucht einen neuen Schluessel
und eine erneute ausdrueckliche Bestaetigung.

Der SQL-Trigger prueft die echte Session, die verifizierte Organisation,
aktuelle PE-Mitgliedschaft des Vertragsfreigebers und aktuelle Bestelleridentitaet.
Er leitet Organisation, Profil-/Secret-Version/Key-ID, Besteller, Instanz,
Template-/Vertragsversion, Quellstand, Compiler-Hash, Operation und State-Key
ab. Der Ablauf ist durch echte Session, Human-Token und maximal 25 Minuten
begrenzt. Die App-Rolle darf keine Grants direkt einfuegen oder Bindungen
veraendern; Tenant-/Owner-RLS und unveraenderliche Belege bleiben erzwungen.

`POST /api/v1/applications/jobs/{id}/credential-grant/revoke` verlangt genau
`{"confirmCredentialGrantRevocation":true}` mit denselben HTTP-Grenzen.
Besteller oder vertragsfreigebender aktueller PE duerfen innerhalb des Tenants
widerrufen. Wiederholung liefert denselben Zeitbeleg; Widerruf kann nicht
zurueckgesetzt werden.

Die Job-Antwort enthaelt nur ID, Instanz, Status und Ablauf sowie
`executionEnabled:false` und `cloudPlanExecuted:false`. Keine Credentials,
kein Ticket und kein Runner-Start. Ein Grant-Beleg ist noch keine einmalige
Credential-Uebergabe, State-Datei oder Cloud-Operation. Die einmalige Ausgabe
unter erneuter Autoritaets-/Profilpruefung und der echte instanzgebundene
S3-State-/Lock-Zugang muessen vor Dispatch weiter integriert werden.

<a id="explicit-application-backend-approval-2026-10-05"></a>

## Explizite Application-Backend-Freigabe (2026-10-05)

Migration 027 ergaenzt einen unveraenderlichen Backend-Beleg fuer einen gueltigen
vorbereiteten Application-Job. `POST /api/v1/applications/jobs/{id}/backend-approval`
verlangt genau `{"stateBackendId":"<uuid>","confirmBackendApproval":true}` mit
Session-/Origin-/CSRF-/Tenant-Pruefung. Nur der aktuelle PE, der den Plattform-
Vertrag freigegeben hat, darf bestaetigen. SQL prueft erneut Job- und Grant-Ablauf,
Widerruf, Besteller-Session, Mitgliedschaften, Organisation und beide aktuellen
menschlichen Identitaeten. Der Backend-Datensatz muss zum selben Tenant gehoeren.

Der S3-Descriptor wird aus dem registrierten Backend abgeleitet, sein Key ist
zwingend `applications/<tenantId>/<instanceId>/terraform.tfstate`, Lockfile bleibt
verpflichtend. Freigabe-Session und Backend-Bindung sind immutable. Die Laufzeit
ist das Minimum aus Grant, echter PE-Session und PE-Identitaet. Parallele gleiche
Freigaben sind idempotent; Backend-Wechsel liefert 409. Abgelaufene oder nicht
mehr aktive Freigabesessions werden auch mit einer neuen Session nicht erneuert.

Die Antwort enthaelt nur Job-/Backend-ID, State-Key, Ablauf und
`executionEnabled:false`. AO kann den nicht geheimen Beleg lesen, aber weiterhin
keine Backend-Credentials. Die SQL-Funktion liest weder Credentials noch echten
S3-State. Die API validiert den gespeicherten Descriptor mit dem vorhandenen
S3-Vertrag. Ein Freigabebeleg ersetzt keine einmalige Credential-Ausgabe, echte
S3-Zugriffs-/Lock-Pruefung, Runner-Ticket oder Cloud-Plan/Apply.

<a id="internal-one-time-application-claim-2026-10-05"></a>

## Interner einmaliger Application-Claim (2026-10-05)

Migration 028 stellt die atomare Verbrauchsstufe bereit. Die interne
`claimJobGrant`-Methode benoetigt die tatsaechliche weiterhin gueltige
PE-Backend-Freigabesession, nicht eine rekonstruierte PE-Identitaet aus dem
AO-Aufruf. SQL prueft alle Backend-/Grant-Autoritaetsgrenzen erneut und sperrt
die Grant-Zeile, bevor der immutable Claim-Beleg erzeugt wird. Zwei konkurrierende
Claims ergeben einen Erfolg und einen Konflikt. Eine andere echte Session
desselben PE darf den Claim nicht uebernehmen.

Claim und Widerruf serialisieren dieselbe Zeile; nur eines kann erfolgreich sein.
Nach Verbrauch wird kein Widerruf mit behaupteter Credential-Rueckholung bestaetigt,
sondern 409 zurueckgegeben. Retry der urspruenglichen Job-Vorbereitung liefert
keinen falschen `prepared`-Beleg. Die App-Rolle darf Claims weder direkt schreiben
noch zuruecksetzen oder loeschen.

Kein Browser-/Runner-Endpunkt fuer diese Methode ist registriert. Sie gibt nur
Job-ID, Claimzeit und Ablauf zurueck; keine Credentials, Ticket oder Runner-Start.
Die anschliessende technische Profil-/Version-/Key-Pruefung, sichere Secret-
Ausgabe, abschliessende Autoritaetspruefung und ticketgebundene Dispatch-Integration
sind weiterhin erforderlich. Der interne Claim allein aktiviert keine Ausfuehrung.

<a id="guided-application-state-recovery"></a>

## Geführte Application-State-Recovery

Migration `070` ergänzt mandantengetrennte Anfragen, einmalige Tasks sowie
unveränderliche Schreibabsichten und Belege. Der bestehende Beleg des
unterbrochenen Applies bleibt erforderlich. Migrationen `071`/`072` ergänzen den
ausdrücklichen Widerruf verlorener Zugänge und die Selbstbedienung des ursprünglichen
Bestellers. Dieser oder der Vertragsfreigeber prüft mit echter aktueller Sitzung
und verifizierter STACKIT-Identität. Alte
Apply-Freigaben/Tickets müssen abgelaufen sein. Eine Anfrage erteilt weder eine
Apply-Freigabe noch Schreibrechte auf State. Normale Jobanlage und Recovery
nutzen dieselbe Instanzsperre; eine offene Recovery blockiert andere Jobs dieser
Bestellung.

Authentifizierte UI-Endpunkte unter `/api/v1/applications` fordern einen Abgleich
an (`jobs/{id}/state-recovery`) und prüfen, bestätigen oder untersuchen einen
Vorschlag (`state-recoveries/{id}/{assess|commit|inspect}`). Öffentliche Ansichten
enthalten weder State, Cloud-Schlüsselmaterial, natives Plan-JSON noch
Backend-Zugangsdaten. Vom Aufrufer vorgegebene Importadressen, Ressourcen-IDs,
Befehle oder hochgeladene States werden nicht ausgeführt. Adressen und IDs
stammen ausschließlich aus dem versionierten Serverkatalog und vollständigen
lesenden Inventaren des gebundenen Projekts. Unbekannte Listenantworten,
abgelehnte Dienstabfragen, mehrdeutige Ressourcen und nicht freigegebene Recovery
fehlenden privaten Materials sperren den Ablauf.

Der Application-CF-Dispatcher erstellt eine Kopie des gepinnten Runner-Droplets
als `lzc-recovery-{taskId}` ohne öffentliche Route. `state-recovery-main.js` nutzt
separate Broker-Endpunkte `/api/application-state-recovery/{input,fence,result}`,
ein einmaliges opakes Ticket und eine unveränderliche Quellbindung. Jeder Task
hält eine unveränderliche verschlüsselte Eingabekopie. Die Vorschlagsvorbereitung
entfernt das S3-Backend vor nativem Init/Import/Plan und erhält keine
S3-Zugangsdaten. Sie bewahrt alle ursprünglichen Ressourceninstanzen/privaten
Felder, Lineage und ursprünglichen Root-Outputs in der lokalen Importkopie;
der reguläre neue Plan berechnet Outputs später neu. Die diagnostische Vorschau
erlaubt nur Neuanlagen und unveränderte Ressourcen. Komprimierte Artefakte haben
eigene Größenlimits und Klartextprüfsummen; Originale und Kopien sind
verschlüsselt gespeichert.

Die Übernahme erfordert die ausdrückliche menschliche Freigabe beider
State-Prüfsummen, der genauen verwaisten Sperre und eines neuen Plans. Sie prüft
den alten Runner zweimal, ursprünglichen S3-State und Sperre zweimal sowie
Quelle, Zugangsdatenversion und Cloud-Inventar. Der Worker wiederholt die native
lesende Vorbereitung vor den dauerhaften, einmaligen Absichten `unlock` und
`publish`. Nur die geprüfte verwaiste ID darf an natives `force-unlock` gehen;
`state push -lock-timeout=0s` nutzt niemals `-force` oder `-lock=false`. Es gibt
keinen Infrastruktur-Apply-/Destroy-Befehl. Die API bestätigt entfernte
Kandidatensemantik, nicht zurückgesetzte Serial und freie Sperre, bevor sie
atomar einen unveränderlichen Beleg und die bestehende Freigabe für einen neuen
Plan speichert. State-/Lock-Schreiben und verlorene HTTP-Antworten werden nie
automatisch wiederholt.

Eine frische Prüfersitzung kann einen unklaren Ausgang untersuchen. Tasks ohne
bereits ausgegebene Eingaben werden vor dem Aufräumen dauerhaft widerrufen.
Andernfalls muss der genaue Recovery-Runner unabhängig beendet sein. Passender
veröffentlichter State und freie Sperre können den Beleg ohne Wiederholung von
Schreibvorgängen abschließen; jedes andere Ergebnis bleibt ungeklärt. Temporäre
Arbeitsverzeichnisse werden beim Verlassen entfernt, deterministisches
CF-Aufräumen folgt dem gespeicherten Abschluss, und abgelaufene Tickets dürfen
keine Eingaben mehr erhalten.

Der quellgebundene Übernahmekatalog deckt die verwalteten Ressourcentypen des
gepinnten Application-Einstiegspunkts ab, einschließlich Corporate-Routing,
eigener Rollen, Buckets, Credential-Gruppen, Secrets Manager und Observability.
Fehlt das Projekt im State, sucht ein begrenzter, vollständig paginierter Scan
im genauen Zielordner. Application-Labels, Geltungsbereich, Identitäten und native
Vorschau müssen übereinstimmen; fremde SNA-Tabellen werden nicht übernommen.
Neue bestellbare Ressourcentypen benötigen eine Recovery-Strategie im Katalog;
CI gleicht diesen mit dem nativen Quellcode ab. Die deterministische Matrix
prüft alle 8.192 Kombinationen vorhandener/fehlender Einträge der dreizehn
importierbaren Ressourceninstanzen im vollständigen Corporate-Testfall, ohne
pro Ressource einen Job zu provisionieren und abzubrechen.

Fehlendes privates Material von Automation-Schlüsseln/S3-Zugängen erzeugt eine
prüfbare Widerrufsliste statt erfundener Geheimnisse oder leerer Imports. Eine
zusätzliche Checkbox und die genaue Liste im Commit-Request geben jeden gezielten
Widerruf frei. Der Broker speichert vor dem DELETE an einen festen Endpunkt einen
dauerhaften einmaligen `revoke:<identity-hash>`-Intent, ohne Wiederholung.
Nachfolgende Freigabeschranken prüfen unabhängig, dass alle freigegebenen Schlüssel
fehlen und das übrige Inventar identisch ist. Erst danach beginnen Entsperren und
Veröffentlichen. Vollständig gespeicherte Zugänge bleiben unverändert. Einträge mit bloßer ID ohne nutzbares privates Material dürfen nur über dieselbe geprüfte Liste und natives lokales `state rm` aus der geschützten Kopie entfernt werden; die Prüfung weist das Entfernen vollständiger Credentials oder anderer State-Einträge ab. Ersatz entsteht
über einen neuen regulären Plan/Apply. Ein beendeter Task ohne Entsperr-/Schreib-
Intent kann erst nach Nachweis von Original-State/Lock und erlaubtem Inventar-
Unterschied abgeschlossen werden. Native Schreibvorgänge werden nicht wiederholt.

Der ursprüngliche Besteller darf mit der ungekündigten ursprünglichen Plattform-
Ausführungsdelegation, aktueller verifizierter passender Identität und Mitgliedschaft
abgleichen, freigeben und prüfen. Zugangsdaten bleiben intern und an diese Delegation
gebunden. Separate SQL-Kontexte lassen die manuelle Operator-Bestätigung unverändert;
die neue Wiederplanungsfreigabe verlangt einen unveränderlichen Abschlussnachweis
der geführten Recovery. Fremde Bestellungen/Mandanten, entfernte Mitgliedschaft und
widerrufene/geänderte Delegationen werden abgewiesen. Der ursprünglich freigebende
Platform Owner behält Zugriff.

[Issue #157](https://github.com/stackitcloud/stackit-landing-zone/issues/157)
verfolgt diese Abnahme. Lokale Zwischen-State-Persistenz bleibt
[Issue #140](https://github.com/stackitcloud/stackit-landing-zone/issues/140).

Lokale Recovery-Import-Serials werden vor Freigabe auf genau einen entfernten Nachfolger (`Original + 1`) normalisiert. Der Server weist überhöhte Kandidaten zurück. Ein nativer OpenTofu-Test schiebt beim Sperrerwerb einen konkurrierenden State mit gleicher/höherer Serial ein und weist nach, dass er nicht überschrieben wird.

## Aufbewahrung der CF-Ausführungs-Apps

Abgeschlossene Plattform-Runner werden frühestens 30 Sekunden nach dem gespeicherten
Abschluss beim nächsten 30-Sekunden-Wartungslauf gelöscht. Der Warm-Pool wird alle
fünf Sekunden gepflegt; eindeutig abgeschlossene Application-Runner werden dort
verworfen und bei Bedarf ersetzt. Das betrifft CF-Apps, nicht Jobhistorie oder State.

Zusätzlich prüft die API jede Minute höchstens 50 Apps im konfigurierten Runner-Space
und setzt den nächsten Lauf auf der folgenden Seite fort. Gestoppte `lzc-plan-<UUID>`
und `lzc-warm-<UUID>` können ab einem App-Alter von 24 Stunden bereinigt werden:
Die Datenbank muss einen abgeschlossenen, abgelaufenen Job oder einen ausgemusterten
Slot bestätigen. Laufende/ungeklärte Jobs, aktive Recovery und gültige Tickets schützen
die App. Ein abgeglichener Application-Abbruch benötigt einen gespeicherten
Recovery-Neuplan-Nachweis. Unbekannte Apps werden nur mit der bei Neuanlage gesetzten
Herkunftsmarkierung dieser Configurator-Origin gelöscht. Unmarkierte, nicht zuordenbare
Altbestände brauchen einen Operator-Abgleich; Namen allein belegen keine Zugehörigkeit.

Unmittelbar vor DELETE werden Identität/Space, gestoppter Zustand, fehlende Routes und
Service-Bindings, ausschließlich beendete Tasks/Prozesse und die Datenbankfreigabe
erneut geprüft. Unvollständige oder nicht erreichbare Prüfungen verhindern die Löschung.
Erfolg erzeugt einen separaten Bereinigungsnachweis. Vorlage und Recovery-Apps werden
von diesem Lauf nicht gelöscht. Fehler erscheinen ohne Zugangsdaten als
`runner_retention_failed` im API-Log; der nächste Lauf versucht die Bereinigung erneut.

Die Log-Zusammenfassung `runner_retention` enthält nur Anzahlen geprüfter, gelöschter,
geschützter und nicht zuordenbarer Apps. So werden ungeklärte Altbestände sichtbar.

Auch abgeglichene Warm-Runner-Abbrüche werden im normalen Pool ausgemustert, selbst
wenn CF nach Prozessende weiter STARTED anfordert. Erforderlich sind der bestehende
gültige Recovery-Neuplan-Nachweis, abgelaufene Runner-Tickets und keine aktive geführte
Recovery. Ein durch späteren separaten Recovery-State ungültiger Nachweis schützt die App erneut.

Vor DELETE wird eine zugeordnete Absicht dauerhaft gespeichert. Ist CF nach der
kurzen unmittelbaren Prüfung noch nicht fertig, bestätigt ein späterer Wartungslauf
die Abwesenheit derselben App-GUID und speichert die Quittung atomar. Offene Prüfungen
überstehen API-Neustarts und werden fair in Gruppen von 50 abgearbeitet. Sie führen
selbst kein DELETE aus; bestehende Apps durchlaufen vor einem erneuten Versuch alle
normalen Berechtigungs- und CF-Prüfungen.

### Fehler beim Runner-Start

Bleibt ein Application-Plan oder Apply bei **Startet** stehen, verwende beim Job
**Runner-Start prüfen**. Die Prüfung kontrolliert zweimal die genaue Runner-App,
die Ausführungsquelle und den beendeten Task beziehungsweise Prozess. Sie schließt
den Job nur ab, wenn sein Ausführungsticket nie abgerufen wurde, weder eine
Zugangsdatenanforderung noch ein Worker-Bericht vorliegt und eine abschließende
Datenbanktransaktion dieselbe Bindung bestätigt. Die ungenutzte Jobberechtigung
wird widerrufen und ein unveränderlicher Startfehlernachweis gespeichert. Danach
kann der Application Owner dieselbe Bestellung neu planen; der alte Apply wird
nicht wiederholt. Infrastruktur, entfernter State und State-Sperren werden nicht
verändert. Ein laufender Runner, eine nicht verfügbare Beobachtung oder Hinweise
auf eine begonnene Ausführung lassen den Job gesperrt. Ein bereits begonnener,
unterbrochener Apply verwendet das bestehende Recovery-Verfahren.

[State-Serialisierung in der Datenbank und S3-Locking-Grenzen](../../docs/state-locking.de.md).

## Aufbewahrung der Deployment-Laufzeit

Ein Deployment behält die qualifizierte Laufzeit seines ersten beanspruchten
Schreibauftrags. OpenTofu-Binärdatei, Provider-Lockdatei, Accelerator-Quellstand
und Firewall-Image bleiben diesem Deployment für spätere Pläne, Drift-Prüfungen
und den Rückbau zugeordnet. Ein neues Release stellt die Standardlaufzeit für
neue Deployments bereit. Es aktualisiert einen bestehenden State nicht
stillschweigend. Ein noch nicht ausgeführter Plan kann durch einen neuen Plan
ersetzt werden; ein bereits beanspruchter Schreibauftrag behält seine erfasste
Laufzeit auch nach einem Fehler mit erforderlicher Abschlussprüfung.

Jede Runner-Vorlage besitzt einen unveränderlichen Namen mit Fingerprint und
ein qualifiziertes aktuelles Droplet. Das Release-Deployment bewahrt die
Inspektionspakete der bisherigen API vor dem Staging einer Komponente auf.
Dafür lädt es deren Droplet über die authentifizierte CF-Control-Plane,
prüft dessen SHA-256, extrahiert ausschließlich Inspektionsdateien und prüft
deren Laufzeitidentitäten. API-Zugangsdaten, Anwendungsdaten und
Auftragsverzeichnisse werden nicht kopiert. Der erzeugte Katalog
`retained-runners.json` enthält Vorlagen-/Droplet-IDs, Inspektionsidentitäten,
Engine-Version und Integritätsprüfsummen. Er enthält keine Kundenzugangsdaten
und keinen State.

Die API verwendet das passende aufbewahrte Paket zur Inspektion gespeicherter
Pläne; der isolierte Runner führt das zugehörige aufbewahrte CF-Droplet aus.
Fehlt eine Laufzeit oder stimmt sie nicht überein, bleibt der Vorgang gesperrt.
Es erfolgt kein Ausweichen auf die neueste Engine. Die Wiederverwendung eines
identischen qualifizierten Runners erzeugt keine weitere Laufzeit.
Historische Vorlagen und Inspektionspakete bleiben verfügbar, solange ein
Deployment oder ein wiederherstellbarer Schreibauftrag auf sie verweist.
Scheitert die Aufbewahrung, stoppt das Deployment vor dem Staging. Die Kapazität
ist auf 32 Pakete begrenzt; an dieser Grenze prüft der Betreiber die referenzierten
Deployments, statt automatisch Pakete zu löschen. Die API-Disk-Quota muss die
aufbewahrten Pakete aufnehmen können.

Der Build ermittelt die Fähigkeiten des aktuellen OpenTofu-Pakets. Beim Deployment prüft die Pipeline die historischen Pakete und signiert den Katalog zusammen mit dem Cloud-Foundry-Space, den Vorlagen und den Droplets der Runner. Die API enthält den öffentlichen Prüfschlüssel. Der temporäre Signaturschlüssel bleibt im Deployment-Job und wird nach dem Signieren entfernt.

Beim Start prüft jede API-Instanz in Cloud Foundry diese Signatur und registriert die unterstützten Versionen. Dabei öffnet sie keine Archive und startet kein OpenTofu. Bei fehlender oder widersprüchlicher Zuordnung bricht der Start ab. Erst beim Anzeigen eines gespeicherten Plans bereitet die API das passende Paket vor und prüft vor dem Aufruf von OpenTofu dessen Prüfsumme. Gleichzeitige Anfragen teilen nur die Paketvorbereitung. Bei einem Fehler bleiben andere Versionen verfügbar. Ein automatischer Wechsel auf eine andere Version ist ausgeschlossen.

Identische vollständige native Inspektionsidentitäten teilen sich ein komprimiertes Inspektionsarchiv. Jeder Executor behält seine ursprünglichen Vorlagen- und Droplet-IDs sowie die Prüfsumme seines ursprünglich erfassten Quellpakets. Stimmt ein aufbewahrtes Paket exakt mit dem aktuellen nativen Paket überein, verwendet die API dieses Paket nach Prüfung der ursprünglichen Identitäten, Engine und Image-Prüfsumme. Widersprüchliche Identitäten oder Archivprüfsummen stoppen den Start.

Die lesende Inspektion eines gespeicherten Plans kopiert die Konfiguration und verwendet den qualifizierten Provider-Mirror. Das große Firewall-Image wird nicht zusätzlich in das temporäre Arbeitsverzeichnis kopiert. Das vollständige Originalpaket einschließlich Image bleibt fingerprintgeprüft. So bleibt die Plan-Inspektion innerhalb des API-Festplattenlimits und verwendet weiterhin die ursprüngliche native Laufzeit.

Historische Pakete verwenden XZ-Kompression. Bestehende Gzip-Archive bleiben lesbar. Die Pipeline verwendet beim Entpacken jedes XZ-Archivs das neue Release als Quelle für gemeinsam genutzte Dateien. Sie übernimmt das Archiv nur, wenn die referenzierten Dateien übereinstimmen, die native Prüfung erfolgreich ist und die SHA-256-Prüfsumme der Kopie stimmt. Bei geänderten Abhängigkeiten erstellt die Pipeline das betroffene Archiv neu. Historische Firewall-Images lädt sie im temporären Deployment-Verzeichnis einmal pro Prüfsumme und teilt die Datei über Hardlinks. Die Prüfung jedes einzelnen Pakets bleibt erhalten.

Cloud Foundry setzt das hochgeladene Paket aus neuen und zwischengespeicherten Dateien zusammen. Wenn der Speicher es unterstützt, lädt die Pipeline das fertige ZIP in bis zu vier parallelen Teilabrufen herunter. Vor dem Staging prüft sie das vollständige Dateiinventar.

### Abnahme unterschiedlicher Engine-Versionen

Neue Deployments verwenden die qualifizierte Release-Engine OpenTofu 1.12.6. Ein
historisches Plattform-Deployment mit 1.12.5 kann sein ursprünglich geprüftes
Paket weiterverwenden; die Auswahl einer älteren Engine ist keine
Benutzereinstellung. Die API speichert die tatsächliche Engine des gewählten
Pakets im Plan und übernimmt sie unverändert in den Apply. Eine abweichende
Engine im gespeicherten Plan wird vor dem Dispatch abgewiesen. Die
Laufzeitübernahme liest die Engine aus dem geprüften ursprünglichen Binary,
anstatt jedes Paket mit der aktuellen Release-Version zu beschriften.
Paketprüfsummen und die ursprüngliche Writer-Bindung bleiben verpflichtend;
eine erlaubte Versionsnummer allein autorisiert kein anderes Paket.

Die native Kompatibilitätsprüfung führt echte Binaries von 1.12.5 und 1.12.6 durch
Plan, Apply, einen unveränderten Folgeplan und Destroy mit kurzlebigen
Builtin-Ressourcen. Zusätzlich muss jede Engine den gespeicherten Plan der
anderen Engine abweisen. Diese providerfreie Prüfung ergänzt die
PostgreSQL-Broker-Tests; sie ersetzt keine Cloud- oder Firewall-Abnahme. Aufruf
mit geprüften Binaries:

```sh
node landing-zone-configurator/tools/runtime-qualification/engines.mjs /path/to/tofu-1.12.5 /path/to/tofu-1.12.6
```
