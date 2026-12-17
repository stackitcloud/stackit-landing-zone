<a id="import-configurations"></a>
# Konfigurationen importieren

[English](configuration-import.md) | [Deutsch](configuration-import.de.md)

Platform Engineers importieren Accelerator-Variablendateien unter
**Konfigurationen → Konfiguration importieren**. Das funktioniert auch mit
kompatiblen Dateien aus einem MCP-Server oder einem anderen Werkzeug.

1. Wähle eine `.tfvars`- oder `.tfvars.json`-Datei mit höchstens 256 KiB aus.
2. Gib einen Namen für die neue Konfiguration an und wähle **Vorschau erstellen**.
3. Prüfe Unternehmen, Region und enthaltene Einstellungen. Korrigiere gemeldete
   Fehler in der Quelldatei und wähle sie anschließend erneut aus.
4. Wähle **Als neue Konfiguration importieren**. Die gespeicherte Konfiguration
   öffnet sich im Editor und steht den berechtigten Platform Engineers des
   Arbeitsbereichs gemeinsam zur Verfügung.

Der Import legt immer eine neue Konfiguration an. Er überschreibt keine bestehende
gespeicherte Konfiguration und startet weder Plan noch Apply. Bevor ein
ungespeicherter Editor-Entwurf ersetzt wird, fragt die Oberfläche nach.

Die Dateiauswahl zeigt alle Dateitypen, damit Browser auch `.tfvars`-Dateien ohne
Dateitypzuordnung im Betriebssystem auswählen lassen. Die Vorschau prüft den
Inhalt, bevor etwas gespeichert wird.

<a id="accepted-values"></a>
## Unterstützte Werte

Die Datei enthält native Accelerator-Eingabenamen und konkrete Werte. Kommentare,
Maps, Listen, Wahrheitswerte, Zahlen und null-Werte werden unterstützt. Ausgelassene
Eingaben bleiben ausgelassen; Einstellungen einer Beispielvorlage werden nicht
hinzugemischt. JSON-Zeichenketten bleiben wörtliche Daten. HCL-Referenzen,
Funktionsaufrufe und Ressourcen-, Provider- oder Modulblöcke werden abgelehnt.
Unbekannte Felder und unpassende Werttypen werden gemeldet statt stillschweigend
entfernt.

Ersetze HCL-Comprehensions und Splats vor dem Import durch konkrete Werte. Tiefe
Verschachtelungen und Zahlen außerhalb des unterstützten Zahlenbereichs werden
vor der Serialisierung abgelehnt; Variablendateien liefern Daten und führen
keine Berechnungen aus.

Service-Account-JSON-Schlüssel, Firewall-Passwörter, VPN-Secrets und andere
geschützte Eingaben gehören nicht in die Variablendatei. Verwende die normalen
Zugangsprofil- und Zugangsdatenabläufe. Der Import lehnt geschützte
Accelerator-Eingaben ab und sendet Dateiinhalte weder an den Assistant noch an
einen Modelldienst.

Schemakompatibilität bestätigt noch keine vollständige Deployment-Konfiguration.
Prüfe fachliche Abhängigkeiten im Editor und wähle beim Erstellen eines Plans ein
berechtigtes Zugangsprofil.

<a id="existing-environments-and-configurator-settings"></a>
## Bestehende Umgebungen und Configurator-Einstellungen

Eine Variablendatei enthält keinen OpenTofu-State und keine Ausführungsfreigaben.
Ihr Import übernimmt keine bestehenden Ressourcen, Deployments oder
Zugangsprofile. Ein Apply gegen eine bestehende Umgebung erfordert eine
ausdrücklich geprüfte State-Zuordnung.

Configurator-spezifische Informationen wie Chatverlauf, Workspace-Mitgliedschaften
und Budget-/Laufzeitregeln von Templates werden nicht aus einer nativen
Variablendatei rekonstruiert. Native Application-Projekteinträge bleiben native
Konfigurationseinträge; sie werden nicht automatisch zu gehosteten Bestellungen
oder veröffentlichten Projektvorlagen.

## Vorlagen nach dem Import ergänzen

Öffne die bereits gespeicherte Konfiguration und wähle **Application Landing Zones → Vorlagen**.
Du kannst direkt eine Vorlage anlegen. Enthält die Konfiguration bereits Projekte,
kannst du auch **Vorlage aus vorhandenem Projekt erstellen** aufklappen und ein
Quellprojekt auswählen. Prüfe die Dienste, Netzwerkeinstellungen und Zugriffsrechte.
Die Vorlage erhält ein eigenes Berechtigungsprofil. Der Owner und die direkten
Rollenzuweisungen des Projekts werden nicht übernommen.

Speichere die geöffnete Konfiguration. Ihre ID bleibt erhalten. Ein erneuter Import
oder ein neues Deployment ist dafür nicht erforderlich. Erst nach der Veröffentlichung
können Application Owner die Vorlage bestellen.

<a id="processing-and-operator-setup"></a>
## Verarbeitung und Betreiber-Einrichtung

Die Vorschau benötigt dieselbe authentifizierte Workspace-Berechtigung wie die
Konfigurationsbearbeitung und prüft Anfrageursprung und CSRF. Die Quelle wird im
Arbeitsspeicher an den fest versionierten HCL-Adapter übergeben, ohne OpenTofu,
Netzwerkauflösung oder Dateizugriff durch Ausdrücke. Parserdiagnosen enthalten
feste Fehlercodes und Positionen, keine Eingabewerte. Die Vorschau speichert
nichts. Erst die ausdrückliche Bestätigung speichert die validierte Konfiguration
über den bestehenden Workspace-Konfigurationsdienst.

Die API enthält das statische Programm `apps/api/assets/hcl-import`. Die
Release-Paketierung baut es mit Go 1.27.5 aus den fest versionierten
Go-Abhängigkeiten; lokal und für Tests erzeugt `npm run import:build` das Programm
mit derselben verfügbaren Go-Toolchain. Pro API-Instanz gelten maximal zwei
gleichzeitige Parserprozesse, 256 KiB Quelldaten, 2 MiB Ausgabe und fünf Sekunden
Laufzeit. Der Kindprozess erhält keine Anwendungszugangsdaten in seiner Umgebung.
