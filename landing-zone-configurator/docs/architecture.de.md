<a id="stackit-target-architecture-of-the-landing-zone-configurator"></a>

# STACKIT-Zielarchitektur des Landing Zone Configurators

[English](architecture.md) | [Deutsch](architecture.de.md)

Der Editor-Chat verwendet den [gemeinsamen Beratungsablauf](assistant-consultation.de.md) mit lesenden Werkzeugen und Vorschlagsvalidierung. Die frühere separate Intent-Erkennung wird dort nicht mehr verwendet.

Das vorgeschlagene [Repository-Trennungskonzept](../../docs/repository-separation-concept.de.md) priorisiert einen schlanken nativen Accelerator. Der Configurator würde native Releases als geprüfte versionierte Abhängigkeit konsumieren; der Umzug ist nicht umgesetzt.

Die vorgeschlagene [Kundeninstallation als Software](customer-installation-concept.de.md) beschreibt Bootstrap, lokale Passkeys/optionales Firmen-SSO und delegierte Cloud-Ausführung getrennt von der heutigen gehosteten Betriebsart. Sie ist noch nicht implementiert.

Der vorgeschlagene [private Ausführungsweg über STACKIT Git und VM-Runner](../../docs/private-runner-concept.de.md) ist separat dokumentiert. Der Configurator würde als optionaler Auftraggeber dieselben Kundenpipelines nutzen; dies ersetzt die hier beschriebene CF-Ausführung noch nicht.

Die vorgeschlagenen [Budget- und Lebensdauerregeln für Applications](../../docs/application-budget-lifetime-concept.de.md) ergänzen Template-Grenzen, Erweiterungssperren und optionalen automatischen Projektrückbau. Sie sind noch nicht implementiert.

Diese Referenz beschreibt die implementierten Komponenten und ihre
Vertrauensgrenzen. Beide gehosteten Umgebungen verwenden STACKIT OIDC; eine eigene
Passwortverwaltung ist nicht vorgesehen. Produktion hat getrennte Infrastruktur,
drei Web/API-Repliken, ein PostgreSQL-Replica-Set und geschützte Release-Aktivierung.
Siehe [Produktionsbetrieb und Qualifikationsgrenzen](production.de.md),
[Umfang und Grenzen](mvp-scope.de.md) sowie [Entwicklungsreferenzen](development.de.md).

<a id="technical-presentation-view"></a>

## Technische Praesentationssicht

![STACKIT-Zielarchitektur des Landing Zone Configurators](architecture/stackit-overview.svg)

[Uebersicht als SVG in voller Groesse](architecture/stackit-overview.svg) ·
[PNG fuer Praesentationen](architecture/stackit-overview.png)

Die Uebersicht ist eine bewusst vereinfachte 16:9-Praesentationsgrafik:
Kernkomponenten mit jeweils einem Titel und Untertitel. Sie zeigt den
Hauptablauf UI -> Backend -> Runner -> Landing Zone und die angebundenen
Identitaets-, Repository-, Datenbank- und KI-Dienste. Linien zeigen grundlegende
Beziehungen, keine einzelnen Protokolle oder Datenfluesse. Die blaue
Hinterlegung kennzeichnet die STACKIT-Infrastruktur; nur GitHub mit dem
Accelerator-Repository liegt ausserhalb. Die dunklere CF-Flaeche umfasst
Web UI, Configurator API und Runner.

Editor und Chat sind Teile derselben Web UI. Die Configurator API beherbergt
die Assistant-Logik, Wissen, Validierung und Orchestrierung. Model Serving stellt
die beiden Modellrollen fuer Antworten und Intent-Erkennung bereit; es betreibt
nicht den eigentlichen Configurator-Assistenten. Zwei Modellrollen muessen nicht
zwei verschiedene Modelle sein: ohne separaten Intent-Override verwenden beide
Rollen das konfigurierte Antwortmodell.

GitHub und das darin liegende Accelerator-Repository sind an die API angebunden:
die API arbeitet mit den daraus abgeleiteten Templates und Eingabevertraegen.
Diese werden versioniert im Build uebernommen; die Grafik behauptet keinen
Live-Download beliebiger Repository-Staende. Der Runner fuehrt den dazu passenden
gepinnten Accelerator-/Provider-Stand mit OpenTofu aus.

Die CF-Gruppierung zeigt die Hosting-Plattform, keine gemeinsame CF-Organisation
oder Service-Bindings aller Komponenten. Web UI und API werden gemeinsam
ausgeliefert; Runner bleiben isoliert. Router, Secrets-/State-Verwaltung,
CI/CD und Migrationen sind in der Praesentationsansicht bewusst ausgeblendet.
Die SVG ist direkt editierbar.

<a id="logical-presentation-view"></a>

## Logische Praesentationssicht

![Von Vorlagen zu Landing Zones](architecture/landing-zone-logical.svg)

[Logische Sicht als SVG](architecture/landing-zone-logical.svg) ·
[PNG fuer Praesentationen](architecture/landing-zone-logical.png)

Die zweite Zeichnung zeigt den fachlichen Zusammenhang ohne Laufzeitdienste:

- Der **Platform Engineer** nutzt Plattform-Templates als Ausgangsbasis,
  erstellt die Plattformkonfiguration und stellt die **Platform Landing Zone**
  bereit.
- In diesem Entwurf definiert er auch **Application-Templates** und gibt
  gepruefte Versionen fuer den Katalog frei.
- Der **Application Owner** waehlt eine freigegebene Vorlage und ergaenzt die
  konkreten Projektparameter in einer Bestellung. Daraus entstehen
  **Application Landing Zones** auf Basis der gemeinsamen Plattform.

Ergaenzungen in der logischen Sicht:

- **GitHub Repository / Landing Zone Configurator:** Versionsbasis der
  Anwendung und ihrer Konfigurationsvertraege. Der Configurator-Code liegt
  derzeit im Unterverzeichnis `landing-zone-configurator` des gemeinsamen
  `stackitcloud/stackit-landing-zone`-Repos; die Zeichnung behauptet kein
  zusaetzliches eigenstaendiges Repository. Kundenkonfigurationen koennen
  separat in persoenlichen Accelerator-Forks versioniert werden. Die Linie
  bedeutet nicht, dass Kundendokumente im Configurator-Quellrepo landen.
- **Gruene KI-Markierung:** Unterstuetzung bei der Plattformkonfiguration und
  den Application-Template-Entwuerfen. Sie bezeichnet Vorschlaege und
  Rueckfragen, nicht automatische Veroeffentlichung, Rollenvergabe oder
  Cloud-Ausfuehrung. Bei bereits freigegebenen Templates bezieht sich die
  Markierung auf deren vorgelagerten Entwurf, nicht auf eine stille Aenderung
  veroeffentlichter Versionen.
- **Platform Engineer -> Application Owner / berechtigt:** Vergabe der
  tenantgebundenen Mitgliedschaft beziehungsweise Katalogberechtigung.
  Mitgliederverwaltung setzt die separat delegierte Verwaltungsfaehigkeit
  voraus; die Platform-Engineer-Rolle allein verleiht sie nicht automatisch.
- **STACKIT Service Account:** Autorisierter technischer Cloud-Zugang fuer
  die Bereitstellung von Plattform und Anwendungen. Er ist kein Benutzerlogin
  und ersetzt weder die Configurator-Rollen noch eine erforderliche Freigabe.
  Zugangsdaten werden nicht an den Application Owner herausgegeben; die
  Nutzung erfolgt serverseitig und auftragsgebunden.

Die Pfeile verdichten bewusste Arbeitsschritte, keine automatische
Veroeffentlichung oder Apply-Freigabe. Die Plattformkonfiguration erzeugt nicht
bereits die Anwendungsinstanzen. Template-Versionen und konkrete Bestellungen
bleiben getrennte Objekte; Rollen gelten pro Arbeitsumgebung.

Stilllegung und Kataloglöschung werden als getrennte, nur ergänzbare Nachweise
gespeichert. Stillgelegte Versionen erscheinen im Archiv für Platform Engineers.
Die Löschfunktion prüft die aktuelle Mandantensitzung und Platform-Engineer-Rolle
erneut, verwendet dieselbe transaktionale Advisory-Sperre wie Bestellung und
Stilllegung und lehnt jede historische Bestellung ab, auch bereits gelöschte.
Nur unbenutzte stillgelegte Versionen können aus dem Archiv entfernt werden.
Veröffentlichungsdokumente, Versionsnummern, Löschnachweise, Bestellungen und
State-Zuordnungen bleiben unveränderlich; eine neue Veröffentlichung kann keine
gelöschte Versionsnummer erneut verwenden.

<a id="technical-detail-reference"></a>

Der Rückbau unterstützt manuelle Freigaben je Phase oder eine ausdrückliche
Gesamtfreigabe **nach geprüfter Vorbereitung**. Die automatische Ausführung nutzt
eine eigene dauerhafte, an Ressourcen und Quellen gebundene Delegation; sie erzeugt
oder verlängert keine Benutzersitzung. Datenbank-Leases koordinieren Replikas.
Jede Phase durchläuft weiterhin den vorhandenen nativen Plan/Apply-Broker samt
State-Nachweisen. Projekt-Purge, Widerruf und Fehlermeldungen beschreibt die
[Rückbauanleitung](retirement.de.md).

## Technische Detailreferenz

Fuer die vollstaendigen Beziehungen, die separate CF Control Plane,
die Migration-App und die Remote-State-Pruefung gibt es zusaetzlich die
[Detailzeichnung als SVG](architecture/stackit-target.svg) und ihre
[editierbare Mermaid-Quelle](architecture/stackit-target.mmd).

**Leserichtung der Detailzeichnung:** Pfeile zeigen Aufrufe beziehungsweise den bezeichneten
Datenfluss. Doppelpfeile fassen Anfrage und Antwort zusammen. Gestrichelte
Pfeile beschreiben den Release-/Migrationspfad, nicht Kunden-Provisionierung.
Die Boxen unterscheiden Betreiber-Laufzeit, Runner-Isolation, Managed Services,
GitHub und Kundenressourcen; sie sind keine Zusage privater Netzwerkverbindungen.
Die STACKIT-API-Box steht fuer die adressierte Zielorganisation, nicht fuer
physisch darin betriebene API-Server.

<a id="deployment-and-responsibilities"></a>

## Bereitstellung und Verantwortlichkeiten

| Komponente | Bereitstellungsmodell | Aufgabe |
|---|---|---|
| Web UI | React-SPA, vom CF-Webprozess ausgeliefert | Editor und Chat, Templates, Auftragsstatus und ausdrueckliche Freigaben |
| Configurator API | Node.js/Fastify in derselben CF-App | Authentifizierung, Mandanten/Rollen, Validierung, Konfigurationscompiler, KI-Assistent, GitHub-Integration und Job-Broker |
| CF Router | Cloud-Foundry-Routing und HTTPS-Route | Browserzugang zur UI und API; keine direkte Browserverbindung zu DB oder Secrets Manager |
| Runner | Eigene CF-Organisation und Space; warmer Einmal-Prozess oder kalte App/Task je Auftrag | Gepinnte OpenTofu-/Provider-/Accelerator-Ausfuehrung; danach Cleanup |
| PostgreSQL Flex | STACKIT Managed Database | Sessions, Mitgliedschaften, Entwuerfe, Templates, Jobs, Audit sowie verschluesselte Plan-/Recovery-Artefakte |
| Secrets Manager | STACKIT Managed Service | Geschuetzte Service-Account-Schluessel, GitHub-Tokens und Backend-Zugangsdaten |
| Model Serving | STACKIT AI Model Serving | Vom Backend genutzte Modelle fuer Antworten und Intent-Erkennung |
| STACKIT IDP | STACKIT Production; eigener Client je Anwendungsumgebung | OIDC Authorization Code Flow mit PKCE S256; Dev-CF-App bedeutet nicht Dev-IDP |
| GitHub | Externe Plattform | Optionale Benutzerverbindung fuer Forks, Konfigurationen und Pull Requests; getrennt vom STACKIT-Login |
| Landing Zone Accelerator Repo | `stackitcloud/stackit-landing-zone` auf GitHub | Versionierte Infrastrukturquelle; freigegebene Revision wird im Build gepinnt und paketiert |
| GitHub Actions | Geschuetzte CI/CD-Pipeline | Tests, Release-Artefakte, Promotion, Runner-Staging und Migrationen |
| Object Storage / S3 | State-Backend der Kunden-Landing-Zone | Dauerhafter OpenTofu-State, Lockfiles und getrennte State-Keys |
| STACKIT APIs / Zielressourcen | Ausgewaehlte Kundenorganisation und Projekte | Technischer Berechtigungsnachweis, Kataloge und freigegebene Provisionierung |
| Migration-App | Kurzlebige CF-App ohne Route | Versionierte DB-Migrationen mit separater Owner-Rolle; keine Owner-Credentials im Webprozess |

**UI und Backend sind logische Dienste, keine bereits beschlossenen getrennten
CF-Microservices.** Das aktuelle Release liefert beide in einer CF-App aus.
Eine spaetere physische Trennung ist moeglich, aber nicht Teil dieser Zeichnung.
Auch die Backend-Funktionen sind momentan Module eines API-Prozesses.

<a id="optional-one-shot-warm-runner-pool"></a>

## Optionaler Pool vorbereiteter Einmal-Runner

`LZC_RUNNER_POOL_SIZE=0` behält den Kaltstart bei. Die Werte `1`–`4` halten diese
Anzahl wartender CF-Prozesse ohne Route mit bereits geladenem, gepinntem Paket vor.
Der manuelle Entwicklungsrelease bietet dieselbe Auswahl `runner_pool_size`.
Jede Reserve benötigt 1 GiB RAM und ein Disk-Budget von 4 GiB; laufende Aufträge
und Ersatz-Runner benötigen zusätzliche Quota. Dies ist kein Dienst zur Ausführung
beliebigen Terraform-Codes.

Die API speichert betreiberseitige Slot-Metadaten in PostgreSQL, unabhängig von
Mandantenkonfigurationen. Eine frische Bootstrap-Berechtigung kann nur den eigenen
Slot abfragen. Wartende Runner halten keine Kundenzugänge, keinen State und kein
Arbeitsverzeichnis. Die Zuweisung reserviert atomar einen frischen Heartbeat samt
passender Origin-/Template-/Droplet-Bindung, erfasst die Ausführungsidentität des
Auftrags und veröffentlicht erst dann eine verschlüsselte, auftragsgebundene
Berechtigung. Beim Abruf werden der verschlüsselte Inhalt gelöscht und das
Bootstrap-Token entzogen. Der Worker übernimmt genau einen Auftrag und verwendet
den unveränderten autorisierten Job-Broker. Er übernimmt niemals einen weiteren
Mandantenauftrag in derselben Umgebung.

Bei bereiter Kapazität entfallen CF-App-Erstellung, Droplet-Kopie und Prozessstart
je Auftrag. Backend-Initialisierung, State-Lock, Quellprüfung und ausdrückliche
Freigabe des gespeicherten Plans bleiben erforderlich. Ein leerer Pool verwendet
den bestehenden Kaltstart; Zuweisungs-/Erfassungsfehler führen nicht unbemerkt zu
einer Wiederholung auf einem anderen Runner. Die Reserve wird aufgefüllt;
abgelaufene oder nicht mehr erreichbare Slots werden entfernt. Kapazität null
baut wartende Reserve ab, ohne aktive Aufträge zu beenden. Alte Paketidentitäten
können nicht von einem neuen Release vergeben werden.

Die Release-Prüfung belegt einen warmen Slot mit einem absichtlich unbekannten
Auftrag, der keine Ausführungszugänge abrufen kann, und prüft Übernahme, Bereinigung
und Ersatzbereitschaft. Exportiert werden nur begrenzte Zeitmesswerte. Dies ist
weder ein Kunden-Plan/-Apply noch eine Firewall-Failover-Abnahme.

<a id="the-four-key-flows"></a>

## Die vier wesentlichen Ablaeufe

<a id="1-login-and-organization-access"></a>

### 1. Anmeldung und Organisationszugriff

Der Browser wird zum STACKIT IDP umgeleitet. Der Backend-Callback tauscht den
Authorization Code mit PKCE aus, prueft die Identitaet und erzeugt eine opaque
Configurator-Session. Organisationszugriff und Bindungsautoritaet werden separat
ueber die vorgesehenen STACKIT-APIs geprueft. Login, Mandantenmitgliedschaft und
Cloud-Berechtigungen sind unterschiedliche Nachweise.

GitHub bleibt eine optionale zweite Verbindung **fuer Repository-Funktionen**,
nicht der Ersatz fuer STACKIT-Login oder Organisationsrechte.

<a id="2-draft-and-assistant"></a>

### 2. Entwurf und Assistant

UI-Eingaben und Assistant-Vorschlaege durchlaufen dieselben nativen
Konfigurationsvertraege. Nur das Backend ruft Model Serving auf. Es uebergibt
den begrenzten Konfigurationskontext, keine Service-Account-Schluessel oder
GitHub-Tokens. Der Modellaufruf startet weder einen Runner noch einen Apply.
Vorschlagsuebernahme, Speicherung, Plan und Apply bleiben getrennte Schritte.

<a id="3-approved-execution"></a>

### 3. Freigegebene Ausfuehrung

Das Backend prueft Rolle, Mandant, Ziel, Konfigurations-/Quellversion,
State-Bindung und die erforderliche Freigabe. Es dispatcht den Auftrag ueber
die CF API in die **separate Runner-Organisation**. Der Runner erhaelt nur
auftragsspezifische Inputs und Credentials ueber ein begrenztes Job-Ticket.
Er besitzt keine Configurator-DB-/Secrets-Manager-Service-Bindings und keine
CF-Dispatcher-Zugangsdaten.

Der Runner meldet Status und Ergebnisse an den Broker zurueck; dieser persistiert
sie in PostgreSQL. Die Cloud-Operationen verwenden den explizit autorisierten
Service-Account, nicht das menschliche Login-Token. Plan und Apply sind
unterschiedliche Operationen; Apply setzt den geprueften gespeicherten Plan
und die passende Freigabe voraus.

<a id="execution-and-state"></a>
### Ausführung und State

**State ist nicht gleich Konfigurationsdatenbank:** Der erste Plattform-Bootstrap
verwendet temporaer das persistente, verschluesselte HTTP-State-Backend der API.
Erst nach dem freigegebenen Bootstrap-Apply wird der State in den vom Accelerator
erzeugten Kunden-S3-Bucket migriert und verifiziert. Plattform- und
Application-States erhalten getrennte Keys mit Lockfiles. Der
Configurator-eigene Infrastruktur-State ist wiederum davon getrennt.

Planartefakte werden vom Backend verschluesselt in PostgreSQL gespeichert.
CI-Release-Artefakte liegen in GitHub Actions. Der zusaetzlich in der Betreiber-IaC
definierte Artifacts-Bucket ist **kein** Beleg dafuer, dass diese Artefakte bereits
dorthin ausgelagert werden; er wird deshalb nicht als aktiver Datenpfad gezeichnet.

<a id="4-software-supply-chain"></a>

### 4. Software-Lieferkette

CI baut und testet eine festgelegte Accelerator-Revision, den API-/UI-Release
und das Runner-Paket. Das qualifizierte Artefakt wird ueber eine geschuetzte
Promotion ausgeliefert; Runner-Jobs laden nicht beliebig den aktuellen
Repository-Head. Versionierte DB-Migrationen laufen vorher in einer separaten
kurzlebigen Migration-App. Application-Release und Kunden-Plan/Apply sind
unabhaengige Freigaben.

<a id="key-additions-to-the-original-component-list"></a>

## Wesentliche Ergaenzungen zur urspruenglichen Komponentenliste

1. **Secrets Manager:** notwendig fuer die technische Credential-Verwaltung.
2. **Object Storage / State-Backend inklusive Locking:** notwendig fuer
   reproduzierbare und konfliktfreie Infrastrukturverwaltung.
3. **STACKIT APIs und Kundenressourcen:** machen sichtbar, was der Runner
   tatsaechlich verwaltet und mit welchen technischen Credentials.
4. **CF Router und Control Plane:** trennen Benutzerzugang von Task-Dispatch.
5. **CI/CD, Release-Artefakte und Migration-App:** zeigen Quelle, Lieferkette und
   die Trennung von DB-Owner- und Runtime-Berechtigungen.

Fuer eine produktionsreife Betriebsarchitektur sind ausserdem festzulegen:

- Zentrale Logs, Metriken, Alarmierung und deren Aufbewahrung. CF-Logs und
  Datenbank-Audit ersetzen kein vollstaendiges Monitoring-/Alerting-Konzept.
  Eine konkrete Observability-/Telemetry-Router-Anbindung des **Configurators**
  wird hier nicht als bereits eingerichtet dargestellt.
- Verifizierte DB-Backups, Secret-/Artefaktschluessel-Recovery, S3-Versionierung
  und Wiederherstellungstests. Der Verlust des bestehenden Artefaktschluessels
  darf nicht durch spontane Rotation verdeckt werden.
- Produktion verwendet drei Web/API-Prozesse, PostgreSQL für gemeinsamen Login-/
  Sitzungs-/Job-Zustand, ein Datenbank-Replica-Set und Rolling-Aktivierung. Dev
  bleibt eine Einzelinstanz. Platzierung, Ausfallübungen und gemessene
  Wiederherstellungsziele benötigen gesonderte Nachweise; siehe
  [Produktionsbetrieb](production.de.md).
- Netzwerkpfade, ACLs und Egress-Regeln. Ein CF-Runner hat nicht automatisch
  Zugriff auf private Kubernetes-/Helm-/Firewall-Endpunkte in Kunden-SNAs.
  Diese Ausfuehrungsgrenze bleibt separat zu loesen (#37).
- Produktionsdeployments verwenden getrennte Space-begrenzte Anwendungs-/Runner-
  Identitäten und ein auf erlaubte Felder begrenztes Release-Binding. Die
  projektbegrenzte Provisionierungsidentität bleibt getrennt. Den registrierten
  OIDC-Client und seine exakten Redirects gesondert qualifizieren.

Es wird **kein** zusaetzlicher Queue-Service vorausgesetzt: Auftragsmetadaten
liegen in PostgreSQL, der Broker dispatcht CF-Tasks. Ein allgemeiner Scheduler
waere eine eigene spaetere Architekturentscheidung.

<a id="background-and-further-reading"></a>

## Grundlagen und Weiterfuehrung

- [CF-Release und Service-Bindings](../deploy/cloud-foundry/README.de.md)
- [Runner-Paket und Accelerator-Pin](../deploy/runner/README.de.md)
- [Plan-Ausfuehrung, Broker und State-Lebenszyklus](plan-execution.de.md)
- [Login und Organisationsnachweis](github-login.de.md)
- [Plattform-/Application-Vertraege](platform-application-architecture.de.md)
- [PostgreSQL Flex](../infra/platform/2-database.tf),
  [Secrets Manager](../infra/platform/3-secrets.tf) und
  [Model Serving](../infra/platform/5-model-serving.tf)

Die Detail-SVG wird lokal mit Mermaid CLI 11.12.0 aus der Mermaid-Quelle gerendert.
Die Uebersicht verwendet ausschliesslich lokale SVG-Formen und Systemschriften.
Keine Zugangsdaten, Konfigurationen oder Diagrammquellen werden an einen
Online-Renderer gesendet.

### Geführte State-Recovery

Die Recovery unterbrochener Application-Applies nutzt separate quellgebundene CF-Tasks, verschlüsselte Original-/Kandidaten-States und unveränderliche Schreibabsichtsbelege. Die Vorbereitung importiert nur in eine lokale Kopie ohne S3-Zugangsdaten. Der ursprüngliche Application Owner (mit gültiger Plattform-Ausführungsdelegation) oder freigebende Platform Owner erlaubt ausdrücklich das Lösen der genauen verwaisten Sperre und die native State-Veröffentlichung; unabhängige entfernte Prüfung erlaubt anschließend einen neuen Plan derselben Bestellung. Verlorene Automation-/S3-Geheimnisse benötigen einen separat bestätigten, einmaligen gezielten Widerruf; unvollständige Credential-Einträge mit bloßer ID dürfen nur über die geprüfte Liste entfernt werden. Andere Ressourcenidentitäten bleiben erhalten. Unklare Ergebnisse werden ohne Wiederholung untersucht. Die manuelle Operator-Bestätigung bleibt unverändert. Der [Ausführungsvertrag](plan-execution.de.md#guided-application-state-recovery) beschreibt den begrenzten Übernahmekatalog und die ausstehende Abnahme.

### Zulassung von Application-Bestellungen

Migration 074 ergänzt eine arbeitsbereichsweite Grenze für Bestellreservierungen.
Ohne ausdrücklich gesetzte Grenze durch den Platform Owner bleibt das Verhalten
unbegrenzt. Ein unveränderlicher Revisionsnachweis erfasst jede Änderung; die
Prüfungen von Sitzung, Arbeitsbereich und Rolle werden in SECURITY-DEFINER-Funktionen
mit festem Suchpfad wiederholt. Runtime-Aufrufer können nur ein berechtigtes
Aggregat lesen, nicht das private Inventar anderer Besteller. Ein neuer
Bestell-INSERT wird über eine Advisory-Sperre je Arbeitsbereich mit
Kontingentänderungen serialisiert. Die volatile Zählung nutzt nach dem Warten
einen frischen READ-COMMITTED-Snapshot; die idempotente Wiederholung einer
bestehenden Anfrage erfolgt vor der Zulassungsprüfung. Kein Kontingentpfad
fordert nach der Kontingentsperre eine Veröffentlichungs- oder Instanzsperre an.

Gelöschte Bestellungen ohne bisherigen Apply geben Kapazität frei. Ein
fehlgeschlagener oder teilweiser Apply bleibt auch nach Archivierung reserviert;
ein erfolgreicher Destroy gibt Kapazität erst nach dauerhafter Archivierung frei.
Bestehende Reservierungen, Ausführungs-/Recovery-Rechte, State und veröffentlichte
Versionen bleiben beim Senken der Grenze unverändert. Die Kontrolle begrenzt
weder direkte Cloud-Ressourcenerstellung noch Cloud-Dienstkontingente oder die
Runner-Nebenläufigkeit; deren Abnahme bleibt in #93 getrennt offen.

### Upgrades bestehender Bestellungen und gemeinsame Plattformauswirkungen

[Application-Upgrades](application-upgrades.de.md) speichern gewünschte Template-
und Plattformbindungen als unveränderliche Folgeeinträge neben der unabhängigen
Ausführungsquellenbindung. Neue Jobs verwenden den wirksamen Snapshot; Recovery
unterbrochener Jobs und historische Artefakte deren eingefrorenen Job-Snapshot.
Ursprüngliche Bestellungen und Veröffentlichungen bleiben unverändert. Instanz,
Projekt, State und Backend bleiben identisch; die Übernahme startet keine Ausführung.

Der vollständige native Plan liefert eine begrenzte Risikozusammenfassung.
Standard-Upgrades sperren Löschungen, Ersetzungen sowie unbekannte oder unvollständige
Nachweise im Server und bei SQL-Zulassung. Erforderliche Freigaben binden Kandidaten-
Hash, tatsächliche neue Planbindung und Artefakt-Hash. Die strengere Deployment-
Richtlinie beider Versionen gilt; sensibler direkter Self-Service benötigt eine
ausdrückliche Veröffentlichung und direkte Richtlinien beider Versionen.

Die Plattform-Apply-Zulassung serialisiert mit Änderungen der Application-
Abhängigkeiten. Auswirkungsprüfung und sensible Bestätigung binden Plan, Artefakt,
State-Stand und Abhängigkeitssatz. Die Ausgabe von Zugangsdaten und Runner-Eingaben
prüft den unveränderlichen Apply-Nachweis erneut. Gemeinsame destruktive oder
ungeklärte Änderungen mit Abhängigkeiten bleiben gesperrt. Ein späteres
Application-Vertragsupgrade verzögert keine bereits ausgeführte gemeinsame
Firewall-Änderung.
