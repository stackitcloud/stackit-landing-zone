# So authentifiziert sich der Configurator bei STACKIT

Das Zugangsprofil eines Workspaces legt fest, mit welchem Service Account OpenTofu in deiner STACKIT-Organisation arbeitet. Wie der Configurator Zugriff erhält, hängt vom Anmeldeverfahren und der jeweiligen Installation ab.

| | Profil mit Schlüsseldatei | Föderiertes Profil |
| --- | --- | --- |
| Was du bereitstellst | Eine JSON-Datei des Service Accounts mit privatem RSA-Schlüssel | Die E-Mail-Adresse des Service Accounts und eine Vertrauensbeziehung in deinem Bootstrap-Projekt |
| Was der SaaS-Dienst benötigt | Zugriff auf den hinterlegten privaten Schlüssel, um Aufträge zu authentifizieren | Die Kennungen von Workspace und Profil sowie die Adresse des Service Accounts. Der SaaS-Dienst verwendet seinen eigenen Signaturschlüssel. |
| Wie du den Zugang entziehst | Widerrufe den hochgeladenen Schlüssel bei STACKIT. Prüfe vorher, wer diesen Schlüssel ebenfalls verwendet. | Entferne die Vertrauensbeziehung bei STACKIT, um die Ausgabe neuer Tokens zu verhindern. Bereits ausgegebene Zugriffstokens können bis zu ihrem Ablauf gültig bleiben. |

## So erhält ein föderierter Lauf Zugriff

Du legst für deinen Service Account fest, welchem Configurator-Aussteller er für welchen Workspace und welches Profil vertraut. Bei einem autorisierten Lauf erhält der Runner einen kurzlebigen signierten Nachweis. STACKIT prüft ihn gegen die Vertrauensbeziehung und stellt ein Zugriffstoken für den Service Account aus. Beschränke seine Berechtigungen auf die Projekte und Aktionen, die der Configurator verwalten soll. Wer den vertrauenswürdigen Aussteller kontrolliert, könnte die delegierten Rechte ausüben.

![Bootstrap-Projekt des Kunden, SaaS-Aussteller und Runner bei einem föderierten Lauf](architecture/workload-federation.de.svg)

## Verfügbarkeit und bestehende Profile

Die Föderation wird in Dev erprobt. Ein isolierter lesender OpenTofu-Plan konnte sich nach dem Widerruf seines alten Schlüssels erfolgreich authentifizieren. Für gehostete Applies, Application-Bestellungen und zeitgesteuerte Aktionen steht der Ende-zu-Ende-Test aus. Prüfe bei einer bestehenden Installation das Anmeldeverfahren deines Profils.

Beim Einrichten der Vertrauensbeziehung bleiben bereits ausgestellte Schlüssel gültig. Zur Migration gehören auch separat vom Deployment erzeugte Zugangsdaten, einschließlich möglicher Kopien im OpenTofu-State und in Sicherungen.

### Bestehendes Schlüsselprofil umstellen

1. Öffne das bestehende Zugangsprofil und wähle **Föderation für dieses Profil einrichten**. Hinterlege Aussteller, Audience und Subject beim zugehörigen Service Account in STACKIT. Wähle **Föderation prüfen**.
2. Prüfe anhand der angezeigten Schlüssel-ID, welche Deployments, Tools und Pipelines den Schlüssel verwenden, auch in anderen Umgebungen. Stelle diese Verbraucher um und widerrufe dann den Schlüssel bei STACKIT. [Service-Account-Schlüssel verwalten](https://docs.stackit.cloud/platform/access-and-identity/service-accounts/how-tos/manage-service-account-keys/)
3. Trage die ID des Projekts ein, in dem der Service Account angelegt wurde. Wähle **Widerruf prüfen und gespeicherte Schlüsselkopien löschen**. Der Configurator ruft über die Föderation die Konten des Projekts und die Schlüsselliste des passenden Kontos ab. Anschließend löscht er alle Versionen des Profilschlüssels im Secrets Manager. Die Profil-ID bleibt erhalten. Erstelle für unterstützte Deployments einen neuen Plan.

Bei Profilen mit Firewall-Zugangsdaten ist eine separate Rotation erforderlich. Für bestehende Deployment-States, ältere Artefakte und Sicherungen gelten eigene Aufbewahrungs- und Bereinigungsverfahren.
