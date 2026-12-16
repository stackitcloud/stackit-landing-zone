# Gestufter Rückbau von Landing Zones

[English](retirement.md) | [Deutsch](retirement.de.md)

## Konfiguration ohne Cloud-Zugang endgültig vergessen

Workspace-Verantwortliche mit der Rolle Platform Engineer wählen **Konfiguration
endgültig vergessen** in der Konfigurationsliste oder im Editor. Dieser Weg löscht
lokale Daten, etwa nach dem separaten Entfernen einer Schulungsorganisation.
Ein aktueller STACKIT-Organisationsnachweis oder ein Betreiber-Ticket ist dafür
nicht erforderlich. Damit wird keine Cloud-Löschung bestätigt.

Prüfe die Anzahlen der zugehörigen lokalen Datensätze, gib den Konfigurationsnamen
ein und bestätige die endgültige Löschung sowie deine Verantwortung für die
separate Cloud-Bereinigung. Die Transaktion entfernt Entwurf, Chat, States,
Plan-/Apply-Daten, eindeutig zugehörige Veröffentlichungen und Application-
Bestellungen, Rückbauversuche und deren Benachrichtigungen. Ausschließlich dafür
verwendete Backend-Registrierungen werden entfernt. Gemeinsam genutzte Backends,
Zugangsprofile, Workspace und Benutzer bleiben erhalten. Externe State-Objekte,
Cloud-Ressourcen und anbieterseitige Historien werden nicht geändert. Der aktuell
geladene Entwurf wird in diesem Browser geleert, wenn er zur gelöschten Konfiguration
gehört. Ein minimaler Löschvermerk enthält IDs, Akteur, Zeitpunkt, Anzahlen und
Prüfhash, keine Konfigurationsinhalte und keinen State.

Laufende oder ungeklärte Ausführungen und Scheduler-/Versandaufträge sperren
diese ausdrückliche lokale Löschung nicht. Ihre gespeicherten Ausführungsfreigaben,
Tickets und geplanten Aufträge werden in derselben Transaktion entfernt.
Warm-Runner-Zuweisungen werden entzogen. Der Configurator beendet seine zugehörigen
einmaligen Runner über eine interne Warteschlange. Sie bleibt auch bei API-Neustarts
und vorübergehenden Cloud-Foundry-Fehlern erhalten und enthält ausschließlich
technische Runner-/Konfigurationskennungen und Zeitpunkte, keine States oder
Zugangsdaten. Die Abschaltung erfolgt asynchron: Eine bereits laufende Cloud-Aktion
oder ein begonnener Mailversand kann vorher noch enden. Die lokale Löschung macht
deren Wirkung nicht rückgängig und widerruft keine bereits ausgestellten kurzlebigen
STACKIT-Tokens.

Gemeinsam genutzte States bleiben geschützt, damit keine andere Konfiguration
beschädigt wird. Eine andere Konfigurationsrevision oder ein geänderter Umfang
zugehöriger Datensätze erfordert eine neue Vorschau. Reine Ausgabe-/Statusänderungen
machen sie nicht ungültig. Das normale Löschen und dessen Rückbauprüfungen bleiben
unverändert.

Bei unerwarteten Löschfehlern zeigt der Dialog auch auf Mobilgeräten eine
verständliche Erklärung, HTTP-Status, öffentlichen Fehlercode und Diagnose-ID.
Mit dieser ID findet der Betreiber das zugehörige strukturierte Serverereignis,
ohne Datenbankdetails oder Konfigurationsinhalte offenzulegen. Die Eingaben zur
Bestätigung bleiben erhalten. Bei einem Verbindungsfehler kann der Ausgang
unklar bleiben: Aktualisiere vor einer erneuten Löschung die Konfigurationsliste.
Destruktive Anfragen werden nicht automatisch wiederholt.

Ausgeführte Plan-/Apply-Paare werden gemeinsam gelöscht. Ihre erforderliche
Plan-Verknüpfung und die CHECK-/FK-Regeln der Datenbank bleiben bis zur atomaren
Löschung erhalten.

## Abschlussprüfung erneut anstoßen

Ein erfolgreicher nativer Apply kann wegen einer fehlgeschlagenen anschließenden
Cloud-Prüfung offen bleiben. Der Rückbau zeigt den Fehler direkt bei der Ausführung.
Beim zeitgesteuerten Application-Rückbau wählt der ursprüngliche Verantwortliche
**Abschlussprüfung erneut anstoßen**, solange die vorhandene Gesamtfreigabe gültig
ist. Dies prüft nur den Abschluss des beendeten, erfolgreichen Löschlaufs erneut.
Es startet keinen neuen Plan oder Apply und verlängert keine Freigabe. State-
Prüfsumme, Umfang, Zugangsfreigabe und Nachweis des beendeten Runners werden erneut
geprüft. Eine ausstehende STACKIT-Projektlöschung prüft der Scheduler später weiter.
Fehlgeschlagene native Applies und unterbrochene States benötigen weiterhin die
vorhandene Wiederherstellung beziehungsweise einen neuen Plan.

Das [Lifecycle-Konzept](../../docs/destroy-lifecycle-concept.de.md) beschreibt
Verantwortung und gestuften Rückbau. Die Configurator-Implementierung wird über
`LZC_RETIREMENTS_ENABLED` ausdrücklich aktiviert; Standard ist `false`. Voraussetzung
sind ein qualifiziertes Runner-Paket und unabhängig weiterbestehende
Steuerungsinfrastruktur. Die freigegebene Qualifikation verwendet eine neue
Wegwerf-Landing-Zone in Dev. Lokale Tests ersetzen keine Produktionsabnahme;
eine Aktivierung in Produktion ist eine gesonderte Entscheidung.

Für eine über Workload Federation ausgerollte Plattform verwendet der Rückbau das Zugangsprofil, mit dem ihr verschlüsselter HTTP-State geschrieben wurde. Öffne **Rückbau** im Workspace der Plattform. Ist der Rückbau einer zugehörigen Application Landing Zone noch offen, meldet der Configurator dies vor dem Start des eigenständigen Plattform-Rückbaus. Während du die zugehörigen Bestellungen prüfst, bleibt die Plattform verfügbar.

## Auf die endgültige Projektlöschung warten

Nach einem erfolgreichen Application-Destroy kann STACKIT das Projekt noch als
`DELETING` führen. Der Configurator zeigt **Projekt gelöscht – wartet auf endgültige
Bestätigung**, **Keine Aktion erforderlich** und den nächsten automatischen
Prüftermin. Die Löschung ist bereits ausgeführt; offen ist nur die lesende
Abschlussprüfung. Bei einer Application Landing Zone folgt kein weiterer
Löschschritt. Beim Plattform-Rückbau bleibt dagegen die anschließende Ordnerlöschung
als eigene Phase erhalten. Die ursprüngliche Freigabe, der Berechtigungsnachweis
und die State-Prüfungen bleiben erforderlich.

Schlägt eine Statusabfrage fehl, bleibt der zuletzt bestätigte Stand mit seinem
Prüfzeitpunkt sichtbar. **Anzeige aktualisieren** wiederholt die Statusabfrage;
es startet keinen weiteren Destroy.


## Native Laufzeit und Ressourcenprüfung

Ein gespeicherter Rückbauplan und sein Apply verwenden dasselbe unveränderliche
Runner-Paket. Ein neuer Plattformplan für Projekte oder Ordner kann den gewarteten
Worker verwenden, wenn OpenTofu-Version, geprüfte Rückbauquelle und Provider-Lock
exakt zur ursprünglichen Laufzeit passen. Die Bereinigung privater Control Planes
behält ihre ursprüngliche Quelle und die qualifizierten Firewall-Fähigkeiten.
Ein neuerer Standardquellstand macht ältere unterstützte HA-Installationen nicht
ungültig. Ein Wechsel der Engine benötigt eine separate Prüfung.

Die Vorbereitung akzeptiert eine OPNsense-Policy auf dem geprüften öffentlichen
Firewall-Paar der Plattform, wenn dessen ursprünglicher Runner den einmaligen
Zugang und die Policy-Ausführung für diese Quelle unterstützt. Die Bereinigung
fordert frische Zugangsdaten an und bestätigt die Appliance-Zertifikate über
denselben laufgebundenen Kanal wie Plan/Apply. Sie speichert kein wiederverwendbares
Firewall-Passwort. Kubernetes, Helm, andere OPNsense-Module und ungeprüfte
Runner-Pakete bleiben vor der State-Übergabe gesperrt; ihre Control Planes
benötigen einen separat qualifizierten Ausführungsweg.
Bei einer föderierten Plattform ist dieser Zugangskanal an das Föderationsprofil
der angewendeten Plattform und die aktuelle Rückbaufreigabe gebunden. Er benötigt
keinen gespeicherten privaten Service-Account-Schlüssel.

Boot-Volumes werden vor ihren Servern angelegt. Erst beim Refresh kann deshalb
die berechnete Zuordnung zu einem bereits geprüften Server desselben Projekts
sichtbar werden. Diese Metadatenänderung wird akzeptiert; Volume-Identität und
freigegebener Ressourcenumfang bleiben gleich. Ein ungeprüfter Server sowie eine
geänderte Zuordnung, Projekt- oder Volume-ID bleiben gesperrt. Eine gelöste
Zuordnung wird nur akzeptiert, wenn der geprüfte Server beim teilweisen Rückbau
bereits aus dem maßgeblichen State entfernt wurde.

## Ablauf für den Platform Owner

Der Rückbau ist direkt nach einem erfolgreichen Plattform-Apply verfügbar. Weder
eine Application-Plattformanbindung noch veröffentlichte Application-Templates
sind dafür erforderlich. Die Auswahl verwendet den aktuellen, entsperrten State
und dessen erfolgreichen Apply im aktiven Workspace. Vor der Ankündigung werden
die nativen Ordner aus diesem State gelesen und zusammen mit den bestehenden
Application-Bereichen gesperrt. Ein nachweislich abgeschlossener S3-Backend-Wechsel
bleibt gültig, auch wenn seine Migrationsmarker als Nachweis erhalten bleiben.
Offene, widersprüchliche oder unbelegte Wechsel bleiben blockiert. Das Lesen
dieser Nachweise startet keinen weiteren Plan/Apply und ändert keine Cloud-Ressourcen.

1. Unter **Deployments → Stilllegen** (`/deployments/retire`) die genaue angewendete
   Plattform auswählen und den Rückbau mit Grund und Löschtermin ankündigen.
   Der eigene Reiter enthält Ankündigungen, Ausführungsfreigaben und den Wartezustand
   bis zur endgültigen Projektlöschung; der Verlauf bleibt separat.
   Sieben Tage sind vorbelegt; der
   Platform Owner kann den Termin bis zur State-Übernahme ändern. Besteller erhalten
   Ankündigung und Terminänderungen im Benachrichtigungszentrum. Sie können Daten
   exportieren oder ihre Applications selbst bereinigen. Zustimmung oder vorherige
   Selbstlöschung sind keine Voraussetzung. E-Mails folgen der persönlichen
   Einstellung für das Thema `retirement`.
2. Neue Bestellungen, Veröffentlichungen, Erweiterungen, Quell-Upgrades und alte
   Ausführungsfreigaben werden sofort gesperrt. Bereits laufende Schreibprozesse
   prüfen und abgleichen. Pausieren öffnet keine Neuanlagen; Fortsetzen entwertet
   frühere Generationen.
3. Nach dem Vorbereitungsfenster im automatisch geöffneten aktuellen Rückbau das gespeicherte
   Zugangsdatenprofil des tatsächlich handelnden Owners auswählen. Das Projekt, in dem der Account angelegt wurde,
   wird automatisch ermittelt und nach Abgleich der Service-Account-Identität mit
   STACKIT unter den optionalen Projektdetails mit Name und ID angezeigt. Bei bestehenden Profilen ohne Projektmetadaten
   wird der authentifizierte Account-Kontext mit den API-Antworten abgeglichen. Weder ein
   erneuter Upload noch eine manuelle Projekt-ID sind erforderlich. Scheitert die
   Prüfung, bleibt die State-Übernahme gesperrt; die Prüfung lässt sich direkt erneut
   starten.
   Erhalt des Zugangs, Datenexport/Aufbewahrung und State-Übernahme bestätigen.
   Geprüft werden Organisation, Ressourcenzuordnung, bekannte Unterprojekte,
   Quellverfügbarkeit, Runner-Stopp und die Lage von Steuerungsprojekten und
   Bereinigungsidentität außerhalb sämtlicher erfasster Rückbauziele. Operator-Projekt-IDs
   stammen aus der vertrauenswürdigen Deployment-Bindung; Kundenzugangsdaten benötigen
   keine Rechte auf die SaaS-Betreiberorganisation. Der kundeneigene Bereinigungsaccount,
   sein Projekt und dessen Zuordnung werden separat mit dem Kundenzugang geprüft.
4. Jeden ursprünglichen Plattform-/Application-State ausdrücklich in die
   verschlüsselte Verwahrung der bestehenden Configurator-Datenbank übernehmen.
   Das ist ein Wechsel der State-Autorität, kein zweiter aktiver State. Ursprüngliche
   Quell-/Backend-Identitäten und unveränderliche Snapshots bleiben dokumentiert.
   Alte Factory- und Backend-Zugriffe bleiben gesperrt. Ein normaler Abbruch ist
   nach dieser Übernahme nicht mehr möglich.
5. Zuerst abhängige Applications entfernen. Der Platform Owner prüft je Scope einen
   nativen Plan mit sichtbaren Ressourcenadressen und IDs. Nur genau dessen
   gespeichertes Artefakt darf mit demselben Runner-Paket, Quellstand, Provider-Lock,
   State-Stand, Owner und derselben Generation ausgeführt werden. Die Freigabefrist
   beträgt 30 Minuten. Datenexport/Aufbewahrung und Löschung sind pro Apply separat
   zu bestätigen.
6. Auf der Plattform zunächst Ressourcen privater Provider mit ursprünglicher
   Quelle und erreichbaren Control Planes entfernen, anschließend
   Plattformressourcen und Projekte über das reduzierte native Rückbau-Root.
   Folder und gemeinsame Organisationsberechtigungen bleiben verwaltet.
   Nie ausgeführte Bestellungen werden beim geprüften Plattform-Apply archiviert.
   Application-Rückbau wird dem tatsächlichen Owner zugeschrieben; Besteller werden
   nicht impersoniert.
7. Die tatsächliche endgültige STACKIT-Projektlöschung abwarten. Folder benötigen
   einen neuen Plan und ein ausdrückliches Apply. HTTP 409 bei der Folder-Löschung
   bleibt eine fehlgeschlagene native Ausführung. Nach Stopp- und State-Prüfung geht
   der Rückbau zurück nach `WAITING_FOR_PURGE`. Weder Zeitablauf noch eine leere
   Projektliste beweisen die endgültige Löschung. Der abschließende Lauf muss mit
   passenden nativen Löschbelegen erfolgreich sein. Gemeinsame Organisations-IAM
   bleibt erhalten.
8. Nachweise und Abschlussmeldungen bleiben außerhalb der gelöschten Landing Zone
   verfügbar. Gelöschte Ressourcen werden nicht automatisch wiederhergestellt.

## Optionale automatische Ausführung

Nach dem Vorbereitungsfenster und der geprüften State-Übernahme stehen **Manuell**
(Standard) und **Automatisch** zur Wahl. Bestehende Rückbauten bleiben manuell. Die
Gesamtfreigabe zeigt alle verbleibenden Ressourcen einschließlich abhängiger
Applications und bestätigt ausdrücklich Löschung, Datenexport/Aufbewahrungsprüfung
sowie dauerhafte Löschung der Bucket-Inhalte und Versionen. Sie ist an Generation,
Organisation, Bereinigungsprofil samt Schlüsselversion, genaue Ressourcenidentitäten,
State-Lineage und native Quell-/Provider-/Eingabeprüfsummen gebunden und gilt 30 Tage.

Die App durchläuft abhängige Applications, Bereinigung privater Provider,
Projektlöschung und abschließende Folder der Reihe nach. Jede Phase erhält einen
frischen nativen Plan; nur dessen geprüftes gespeichertes Artefakt wird ausgeführt.
Aktuelle Phase, nächste Prüfung, native Ausgabe und Historie bleiben sichtbar.
Eine weitere Browsersitzung ist nicht nötig. Die Delegation verlängert keine
Anmeldesitzung: Jede Zugangsdatenfreigabe und jedes Apply prüfen aktuelle
Arbeitsbereichsberechtigung, Profilbindung und unabhängigen Cloud-Zugang erneut.

Der erste automatische Folder-Versuch erfolgt sieben Tage nach der erfolgreichen
Projektlöschung, auch bei Aktivierung für einen bestehenden teilweise ausgeführten
Rückbau. STACKIT-Projekte können nach der Löschung noch bis zu sieben Tage unsichtbar
bestehen ([Upstream-Issue](https://github.com/stackitcloud/terraform-provider-stackit/issues/1075)).
Zeitablauf und leere Listen beweisen keinen Purge; erst die erfolgreiche native
Folder-Löschung beendet den Rückbau. Ein bekannter HTTP-409-Konflikt mit verbleibenden
Projekten wird als fehlgeschlagener nativer Versuch abgeglichen und danach einmal
täglich mit neuem Plan wiederholt, höchstens acht Folder-Applies je Freigabe.
Andere Fehler stoppen die Automatik und benachrichtigen den Freigebenden.
Unterbrochener oder ungeklärter State benötigt immer eine menschliche Recovery-Prüfung.

**Automatik beenden und manuell fortsetzen** widerruft weitere automatische
Ausführungen. Bereits gestartete Löschungen können noch enden und ihren State
speichern; abgeschlossene Löschungen sind nicht rückgängig zu machen. Manuelles
Fortsetzen benötigt einen neuen Plan mit Freigabe. Pause/Abbruch, Generationswechsel,
Berechtigungsverlust, Schlüsselrotation oder Änderungen am freigegebenen Umfang
machen die Automatik ungültig. Erfolg und Fehler werden über die vorhandene Inbox
und die persönliche E-Mail-Einstellung zum Thema `retirement` gemeldet.
Aufbewahrungsfristen und Legal Holds werden nicht umgangen.

## State, Zugangsdaten und unterbrochene Ausführungen

Migrationen 103–106 und 113–114 speichern Absicht, genaue State-/Folder-/Revisionsbindung,
Besteller, Generationen, unveränderliche Ereignisse, verschlüsselte Snapshots,
Kontrollfreigaben, HTTP-State-Verwahrung und eigene Rückbaujobs. Die Runtime darf
diese Tabellen nicht direkt verändern. Eine kurze Transaktionssperre ordnet neue
Zugriffe und die späte Freigabe von Zugangsdaten; sie besteht nicht während einer
mehrtägigen Wartezeit.

Die Ausführung behält ihren eigenen Cloud-Foundry-Job-Broker und Retirement-Worker.
Sie nutzt dieselben vorbereiteten Einmal-Runner wie Plattform- und Application-
Aufträge; nur ohne freie Reserve wird ein kalter Runner gestartet. Die verschlüsselte
Zuweisung wählt den Worker, erhält das unveränderliche Paket samt Quellpfad
und wird genau einmal verbraucht. Die bisherige
Bestellerbindung der Application-Ausführung wird weder erweitert noch ausgeliehen.
Migration 112 gibt verbrauchte Reserven erst nach genauer App-/Quellzuordnung,
bestätigtem Prozessstopp und dauerhaftem Abschlussabgleich zur Bereinigung frei.
Ungeklärte State-Recovery bleibt geschützt. Jede Zugangsdatenfreigabe prüft den real freigebenden Owner und seine Sitzung (oder die ausdrückliche automatische Delegation),
Profil-/Schlüsselversion, Organisationszugriff, Generation sowie Quelle/Paket erneut.
Native State-Zugriffe verwenden ein anwendungskontrolliertes HTTP-Backend mit
Datenbanksperre pro Job. Plan-Jobs können keinen State schreiben. Ein nachgewiesen
beendeter Runner gibt ausschließlich seinen eigenen HTTP-Lock frei.

Ein Callback beweist weder Runner-Stopp noch erfolgreichen Rückbau. Vor dem nächsten
Schritt die tatsächliche CF-App und Paketidentität prüfen. Ein gestoppter Plan oder
ein vor der Apply-Phase beendeter Apply kann bei unverändertem State-Stand für einen
neuen Plan geklärt werden; das fehlende native Ergebnis bleibt unbekannt. Ein Apply,
der die Apply-Phase erreicht hat, bleibt ohne vertrauenswürdigen State-/Ergebnisabgleich
gesperrt. Ein fehlgeschlagener Apply bleibt fehlgeschlagen, auch wenn nach
Abgleich ein neuer Plan möglich wird. Bei `errored.tfstate` bleibt der Worker aktiv,
bis die verschlüsselte Sicherung bestätigt wurde. Während einer ausstehenden
Sicherung den CF-Task nicht beenden. Wiederholte Sicherungsuploads werden ohne
wiederholte Cloud-Aktion bestätigt. Nach tatsächlichem Stopp darf der Owner
Identität und entfernte Ressourcen prüfen und diesen State ausdrücklich übernehmen.
Danach ist ein neuer Plan erforderlich; das alte Artefakt wird nicht erneut benutzt.
Fehlt ein vertrauenswürdiger State oder Nachweis, Sperre erhalten und Wiederherstellung
klären. Keine Datenbankphase umschreiben und keine State-Einträge verwerfen.

### Bucket-Inhalte und bestehende Teilrückbauten

Die bisherigen S3-Objekte sind nach Übernahme eingefrorene Nachweise und keine
aktiven Backends. Der State-Bucket ist normalerweise auch ohne hochgeladene
Anwendungsdaten nicht leer: Er enthält den bisherigen State und gegebenenfalls
ältere Versionen. Benötigte Daten exportieren und unabhängige Datenbanksicherungen
erhalten, bevor die Löschung bestätigt wird.

Ein frischer Plan zeigt die zu löschenden Buckets, erstellt aber keine S3-Zugänge
und verändert keine Inhalte. Die bestehende Apply-Prüfung verlangt eine zusätzliche
Bestätigung zur endgültigen Löschung **aller Inhalte und Versionen** genau dieser
Buckets. Die API erzwingt diese Bestätigung; die Bereinigungspolicy ist an die
verschlüsselten Auftragseingaben gebunden. Ältere Pläne benötigen einen neuen Plan
und eine neue Freigabe.

Vor dem nativen Apply erstellt der Runner mit dem unabhängigen Bereinigungs-Service-
Account eine eigene Credentials-Gruppe und einen eine Stunde gültigen Access Key im
jeweiligen Zielprojekt. Der Account benötigt Rechte zum Anlegen/Löschen von Object-
Storage-Zugängen und durch Bucket-Policies erlaubten S3-Zugriff. Der ursprüngliche
Automation-Service-Account, bisherige S3-Zugänge und bereits gelöschte Vault-Secrets
werden nicht verwendet. Zulässig sind ausschließlich die geprüften Projekt-/Region-/
Bucket-Identitäten der Löschliste; geschützte Steuerungsprojekte werden abgewiesen.

Der Runner erfasst Versionen, Löschmarker und Multipart-Uploads und prüft vor der
Inhaltslöschung Aufbewahrung und Legal Hold. Er entfernt Versionen/Marker in Batches,
bricht Uploads ab, bestätigt leere Ziel-Buckets und entfernt seine temporären Keys/
Gruppen **vor** dem unveränderten gespeicherten OpenTofu-Apply. Governance-/Compliance-
Aufbewahrung und Legal Hold werden nie umgangen. Der Fortschritt zeigt Bucket-Namen
und Anzahlen, aber keine privaten Objektnamen, Zugangsdaten oder Inhalte.

Die Bereinigung ist durch das Auftragszeitlimit und insgesamt 50.000 Inventareinträge
über alle Buckets begrenzt. Externe Schreiber im Rahmen der Rückbausperre anhalten.
Neue Schreibzugriffe, Schutzfristen, Zugriffsfehler, teilweise S3-Fehler oder eine
fehlgeschlagene Entfernung der Zugänge stoppen vor dem nativen Apply. Es gibt weder
endloses Leeren noch blindes Wiederholen nativer Aktionen. Bereits gelöschte Inhalte
bleiben gelöscht. Bei einem reinen Bereinigungsfehler wird ein bestätigt unveränderter
State gemeldet; nach Abschlussprüfung ist ein neuer Plan möglich. Große Inventare
benötigen eine gesondert geprüfte Bereinigung. Temporäre Keys laufen nach einer Stunde
ab, auch wenn ein Prozess verloren geht; verbliebene `lzc-retire-…`-Gruppen nach einer
unterbrochenen Bereinigung prüfen.

Bei einem bestehenden fehlgeschlagenen Rückbau mit bereits entfernten S3-Zugängen:
App neu laden, **Retire** öffnen, den bisherigen Lauf abgleichen beziehungsweise die
angezeigte State-Wiederherstellung durchführen, bei Aufforderung die unabhängige
Zugangsfreigabe erneuern und einen **neuen Plan für denselben Rückbau** erstellen.
Bei dessen Apply die Bucket-Inhaltslöschung bestätigen. Bereits entfernte Ressourcen
bleiben entfernt. Weder Import noch neue Landing Zone, manuelle Datenbankänderung
oder Wiederverwendung des alten Plans sind erforderlich. Verbliebene Buckets und
Projekt werden nach erfolgreicher Inhaltsbereinigung entfernt; die abschließende
Folder-Löschung wartet weiterhin auf den tatsächlichen Projekt-Purge.

### Fortschritt und Fehlerdiagnose

Der aktuelle Rückbau steht getrennt von abgebrochenen und abgeschlossenen Versuchen.
Jede Landing Zone hat ihren eigenen aktuellen Ablauf; ein älterer Versuch ersetzt
keinen ungeklärten aktiven Rückbau. Der **Rückbauverlauf** ist zunächst eingeklappt
und lädt Ausführungsdetails erst beim Öffnen eines Versuchs. Historische Versuche
sind nur lesbar: Sie bieten Ausgabe und Nachweise, aber keine Plan-, Apply-,
Zugangsdaten- oder Wiederherstellungsaktionen.

Jeder aktuelle Bereich führt Phase, nächste Aktion, neuesten Lauf, native Ausgabe
und die genaue Löschfreigabe zusammen. Erledigte Schritte und überholte Läufe
wandern in den eingeklappten Ausführungsverlauf. Ungeklärte Ausführungen und
State-Wiederherstellungen bleiben auch dann sichtbar, wenn ein neuerer Lauf
existiert. Application-Bereiche stehen vor der von ihnen blockierten Plattform.
Eine vorbereitete Zugangsfreigabe wird während ihrer Gültigkeit nicht erneut
angefordert. Pausieren, Abbrechen und ausdrückliche Statusprüfungen stehen unter
**Rückbau verwalten**; bei einem pausierten Rückbau ist **Rückbau wiederaufnehmen**
die primäre Aktion. Status, Ausgabe und ungeklärte Arbeit bleiben sichtbar;
Ausführung und automatische Abschlussprüfungen pausieren bis zur Wiederaufnahme.
Die erneute Bestätigung des Rückbauzugangs bleibt in optionalen eingeklappten
Details erreichbar. Stammt ein gemeldeter Lauf aus der Zeit vor Pause und
Wiederaufnahme, kann sein ausführender Owner den Abschluss ausdrücklich prüfen.
Über Generationen hinweg erfolgt kein automatischer Abgleich; der alte Plan
wird nicht mehr zur Löschfreigabe angeboten. Nach Klärung des Laufs einen neuen
Plan erstellen.

Lasse die Rückbauschritte geöffnet, um den aktiven Auftrag zu verfolgen. Status und
OpenTofu-Ausgabe aktualisieren sich automatisch. Die Ausgabe nutzt denselben
laufenden NDJSON-Transport wie Plattform- und Application-Plan/Apply, einschließlich
Wiederverbindung und Zugriffsprüfung während des Streams. Ein kalter Runner kann
bis zu fünf Minuten für die Paketkopie vor dem OpenTofu-Start benötigen; die
Beobachtung dieser Kopie wiederholt keinen Auftrag und startet keinen zweiten.
Ein Startfehler hat keinen nativen Ausführungsnachweis und wird getrennt von
einem OpenTofu-Fehler angezeigt. Jeder Auftrag behält seine eigene
begrenzte, bereinigte Ausgabe; rohe States und maschinenlesbares Saved-Plan-JSON
werden nie angezeigt. Für ältere Aufträge aus der Zeit vor der Ausgabeerfassung
kann keine gespeicherte Ausgabe vorliegen.

Ein nativer Plan kann erfolgreich sein, während seine serverseitige Annahme
fehlschlägt. Der technische Fehlercode unterscheidet die Prüfung des gespeicherten
Plans, die Umfangsprüfung, ein geändertes Artefakt und die Speicherung. Diese
Prüfungen bleiben vor Apply verpflichtend; Diagnosecodes enthalten keine nativen
Fehlertexte, Zugangsdaten oder State-Werte.
Fehler der Inspektion unterscheiden zusätzlich Kapazität, Paketintegrität,
Initialisierung, Darstellung, Speicherrechte sowie die native Schema-, Provider-
und Engine-Kompatibilität. Die ursprüngliche native Ausnahme wird nie ausgegeben.

Die Inspektion verwendet die an die Auftragsphase gebundene Quelle und unveränderte
Provider-Lockdatei: den dedizierten Adapter für Projekte und Ordner, die versionierte
Application-Quelle für Application-Rückbau und die angewendete Plattform-Quelle für
die Control-Plane-Bereinigung. Die gebundene OpenTofu-Engine bleibt erhalten. Ein
neueres Schema der normalen Plattform ersetzt nie das Schema des Rückbauplans.

Die Schrittliste zeigt die Bereinigung von Diensten und Control Planes, das Entfernen
der Projekte und die zeitversetzte Ordnerlöschung. Prüfe vor der Apply-Freigabe die
konkrete Löschliste aus dem erfolgreichen nativen Plan. Technische Quell- und
Provider-Nachweise stehen unter optionalen Details. Solange die Schritte geöffnet
sind, prüft die App nach gemeldetem Abschluss deines Auftrags automatisch den
zugehörigen Runner und das Ergebnis. Eine vorübergehend nicht verfügbare
Abschlussprüfung wird wiederholt und als ausstehend angezeigt; die Löschfreigabe
bleibt gesperrt, bis die bestehenden serverseitigen Prüfungen erfolgreich sind.
Eine zusätzliche Runner-Stopp-Aktion ist nicht erforderlich. Die Prüfung startet
niemals einen Plan oder Apply. Läufe ohne natives Ergebnis und unterbrochene
State-Wiederherstellungen erfordern weiterhin eine ausdrückliche Status- oder
Wiederherstellungsprüfung; ausstehende Sicherungsuploads werden nie automatisch
beendet.

Snapshot-Prüfungen verwenden das unveränderte State-Dokument des HTTP-Backends.
`tofu state pull` kann `check_results` normalisieren oder umsortieren; diese
Darstellung wird zur Inventarprüfung verwendet, nicht als bytegleicher Nachweis.
Derselbe Abgleich mit dem maßgeblichen Dokument bindet die Nachweise nach einem
Apply. State-Version, Sperren und Löschfreigaben werden weiterhin geprüft.

## API und Deployment

Browser-APIs benötigen eine aufgelöste Sitzung, den expliziten Arbeitsbereich und
bei Änderungen CSRF-/Origin-Prüfung. Application Owner sehen nur betroffene Hinweise;
Ausführung benötigt Plattformrolle und aktuellen Organisationsnachweis.

| Endpoint | Zweck |
| --- | --- |
| `GET /api/v1/retirements`, `/candidates` | Status und Auswahl der genau angewendeten Plattform |
| `POST /api/v1/retirements` | Absicht, Termin, Benachrichtigung und dauerhafte Neuanlagensperre |
| `POST /api/v1/retirements/:id` | Generationsgebunden prüfen, pausieren, fortsetzen, vor Übernahme abbrechen oder Termin ändern |
| `GET /api/v1/retirements/:id/execution` | Sichere Scope-/Job-Übersicht ohne Zugangsdaten, Roh-State oder Roh-Plan |
| `GET /api/v1/retirements/:id/jobs/:jobId/output` | Für den Workspace autorisierte, bereinigte native Ausgabe eines Auftrags lesen |
| `POST /api/retirement-runner/output` | Begrenzten Fortschritt mit dem Runner-Zugang genau dieses Auftrags melden |
| `POST /api/v1/retirements/:id/credential-project` | Projekt des Accounts im gewählten Profil ermitteln und prüfen; keine State-Übernahme oder Ausführung |
| `POST /api/v1/retirements/:id/prepare` | Unabhängigen Zugang prüfen und State ausdrücklich übernehmen |
| `GET` / `POST /api/v1/retirements/:id/automation` | Restumfang prüfen / ausdrückliche Gesamtfreigabe nach State-Übernahme erteilen |
| `POST /api/v1/retirements/:id/automation/revoke` | Weitere automatische Ausführungen stoppen; Löschungen und Nachweise erhalten |
| `POST /api/v1/retirements/:id/plans` | Nativer Plan mit gebundener Quelle für einen freigegebenen Scope |
| `GET .../:id/jobs/:jobId/preview` | Genaue Ressourcenliste zur Löschung |
| `POST .../:id/jobs/:jobId/apply` | Explizite Freigabe des gespeicherten Artefakts |
| `POST .../:id/jobs/:jobId/inspect` | Runner-Stopp, gespeicherten State und Ergebnis vor Fortschritt prüfen |
| `GET` / `POST .../:id/jobs/:jobId/recovery` | Unterbrochenen State prüfen / nach Stopp ausdrücklich übernehmen |

`/api/retirement-runner/*` verwendet eine separate Berechtigung für genau einen Job;
Browser-Cookies berechtigen nicht. HTTP-State-Zugänge gelten nur für diesen Job/State.
Änderungen an Quelle, Artefakt oder State, zusätzliche Ressourcen und Verschwinden
beim Refresh werden zurückgewiesen. Öffentliche Antworten und Logs enthalten keine
rohen nativen Pläne oder privaten States.

Der Release-Workflow übernimmt `LZC_RETIREMENTS_ENABLED` aus der ausdrücklichen
Environment-Variable und bindet `LZC_RETIREMENT_CONTROL_PROJECT_IDS` an das
Operatorprojekt `LZC_PROJECT_ID`. Staging deaktiviert Rückbau grundsätzlich.
Bei fehlenden Ausführungsabhängigkeiten oder ungültiger Katalogsignatur bricht der Start ab. Die Prüfung nativer Pakete erfolgt beim Deployment und vor der Plananzeige. Produktion bleibt ohne gesonderte Aktivierung/Freigabe aus;
ein automatischer Produktionsrollout ist damit nicht verbunden.

## Grenzen und Qualifikation

Die initiale automatische Erfassung ist auf 100 abhängige Applications und zusammen
64 MiB unverschlüsselte Nachweisdaten begrenzt. Größere, gemeinsame oder uneindeutige
Scopes benötigen eine gesonderte Stapelprüfung. Unbekannte Provider, fehlende historische
Quellen, Projekte außerhalb erfasster Folder, fremde Unterprojekte oder unerreichbare
Control Planes blockieren die Ausführung statt den Umfang auszuweiten. Vor der
State-Übernahme verweigert das gehostete CF-Profil Kubernetes-/Helm-Workloads,
fremde OPNsense-Module und unqualifizierte Runner-Pakete. Diese zuerst mit der
ursprünglich erreichbaren Umgebung bereinigen. Die gehostete Bereinigung privater
Provider unterstützt die enthaltenen Vault-/Grafana-Profile und das geprüfte öffentliche
OPNsense-Plattformpaar mit seinem ursprünglichen qualifizierten Runner,
Einmal-Zugangsdaten und unabhängig bestätigten Zertifikaten. Die Voraussetzungen
stehen im Abschnitt zur nativen Laufzeit und Ressourcenprüfung.
Terraform-Registry-Identitäten benötigen vor Übernahme eine separat geprüfte
OpenTofu-Migration. Auch die eingefrorenen Eingaben müssen vorher sicher rekonstruierbar
sein. Für private SNA-Control-Planes bleibt eine ursprünglich erreichbare Ausführungsumgebung nötig;
Cloud Foundry wird durch diese Funktion nicht zum SNA-Runner.

Das unabhängige [OpenTofu-Runbook](../../src/retirement/README.de.md) gilt für ohne
Configurator erstellte Landing Zones. Es benötigt weder Import noch Configurator-DB
oder zusätzlichen Backend-Dienst; ursprünglichen State und weiterbestehendes Backend
verwenden. Organisatorischer Einzelzugriff ersetzt die Configurator-Neuanlagensperre.

Lokale Prüfungen umfassen Offline-Guards, Loopback-Tests mit echtem gepinntem Provider,
PostgreSQL-Autoritäts-/State-/Freigabe-/Recovery-Abläufe und Browserprüfung auf Desktop
und Mobilgerät. Sie verändern keine realen STACKIT-Ressourcen.
Die CI initialisiert außerdem das erzeugte HTTP-Backend des Workers mit gepinntem
OpenTofu und führt einen gespeicherten synthetischen Plan mit neuem Job-Zugang aus.
Das prüft State-Sperren, Zugangsdatenwechsel und Löschung ohne Cloud-Zugriff.
Reale Dev-Ergebnisse separat dokumentieren, einschließlich einer noch offenen Projektlöschwartezeit.
Wartenden Rückbau niemals als abgeschlossen ausweisen. Bestehende Demo-Umgebungen
bleiben bei der Qualifikation erhalten.
