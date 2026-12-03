# Sicherheit des Configurators

[English](security.md) | [Deutsch](security.de.md)

Der Configurator kann mit Kundenzugängen Ressourcen anlegen, ändern und zurückbauen. Besonders wichtig ist deshalb die Trennung der Workspaces. Wer einen State liest, ein Zugangsprofil nutzt oder einen Auftrag freigibt, muss für den jeweiligen Workspace und Vorgang berechtigt sein.

| Grenze | Schutz und Nachweis |
| --- | --- |
| Browser → API | Die API prüft Sitzung, Mitgliedschaft und Berechtigungen. Die UI kann separat laufen. Für Zugriffstests werden Identitäten aus verschiedenen Workspaces benötigt. Siehe [Architektur](architecture.de.md) und [Tests zur Mandantentrennung](../app/tests/tenant-policy.test.ts). |
| Assistant → Deployment | Die Übernahme eines Vorschlags ändert den Entwurf. Speichern, Plan und Apply durchlaufen eigene Berechtigungsschritte. Siehe [Assistant-Beratung](assistant-consultation.de.md). |
| API → Runner | Die Vorbereitung bindet Konfigurationsrevision und Zugangsversion. Der Runner erhält Eingaben für seinen autorisierten Auftrag. Die Release-Tests prüfen die Vermittlung von Plan und Apply, Datenbankmigrationen und Mandantentrennung. Siehe [Deployment-Zugänge](deployment-credentials.de.md) und [Plan-Ausführung](plan-execution.de.md). |
| Quellcode → Produktion | GitHub prüft vor dem Deployment die Herkunft des Archivs und die Quellrevision. Die Produktion nutzt ein geschütztes Environment. Siehe [Release-Workflow](../../.github/workflows/configurator-production.yml). |

Die [Broker-Tests](../app/tests/platform-plan.test.ts) prüfen unter anderem abgelaufene Zugriffsfreigaben und konkurrierende Anfragen nach Zugangsdaten für denselben Auftrag. Die [Profiltests](../app/tests/credentials.test.ts) prüfen die verschlüsselte Speicherung, die Eigentümerbindung und das Entfernen lokaler Profile.

## Was geprüft wird

- Secret Scanning und Push Protection erkennen unterstützte Zugangsdatenmuster. CodeQL analysiert die unterstützten Quellsprachen. Maintainer prüfen Meldungen im Bereich „Security“ des Repositorys.
- Dependabot überwacht npm-Abhängigkeiten der Anwendung, den Go-Adapter, OpenTofu-Provider und Workflow-Aktionen. Die Abhängigkeitsprüfung im PR meldet neu eingeführte Abhängigkeiten mit bekannten hohen oder kritischen Schwachstellen.
- Vor der Veröffentlichung eines neuen Produktionsrelease inventarisiert Syft die entpackte Anwendung und den Runner. Grype gleicht die Komponenten mit seiner Schwachstellendatenbank ab. Ein hoher oder kritischer Treffer oder ein unvollständiger Scan stoppt die Veröffentlichung. Das Release enthält eine Paketliste mit der SHA-256-Prüfsumme des geprüften Gesamtarchivs. Der Deployment-Workflow prüft zusätzlich dessen Herkunft.
- Die Aussagekraft hängt von der Paketerkennung und den verfügbaren Schwachstellenmeldungen ab. Die Cloud-Foundry-Laufzeitumgebung, kundenseitig angelegte Ressourcen und fachliche Berechtigungsfehler erfordern eigene Prüfungen. Auch für bereits veröffentlichte Versionen können später neue Meldungen erscheinen.

## Vorgehen bei einem Befund

Bei einer blockierten Veröffentlichung bewertet der Release-Verantwortliche den Befund mit dem zuständigen Komponentenverantwortlichen. Der folgende Aufruf wiederholt den Scan unter Linux amd64 für ein anhand der Prüfsumme verifiziertes Release-Archiv. Nach einem Update der Abhängigkeit oder einem Neubau der betroffenen Binärdatei werden die Prüfungen wiederholt. Änderungen an Workspace-Rollen, Auftragsvergabe, State oder Zugängen erfordern zusätzlich eine erneute Prüfung der Zugriffsgrenzen.

```sh
bash landing-zone-configurator/infra/ci/scan-release.sh configurator-release.tar.gz inventory.json
```

Ein optionaler dritter Parameter bezeichnet ein **neues privates Verzeichnis** für den detaillierten Scannerbericht. Diesen Bericht nur im geschützten Vorfallkanal auswerten.

Einen Verdacht bitte vertraulich an den Betreiber oder über den [privaten GitHub-Meldekanal](https://github.com/stackitcloud/stackit-landing-zone/security/advisories/new) melden. Für die Erstmeldung genügen Release-Version, Komponente und beobachtetes Verhalten. Zugangsdaten, State, Planinhalte, Kundenkennungen und detaillierte Befunde gehören in den geschützten Vorfallkanal. Bei offengelegten Zugängen den Schlüssel beim Aussteller widerrufen und seine Nutzung prüfen. Der [Produktionsleitfaden](production.de.md) beschreibt Schlüsselverwaltung und Wiederherstellung.
