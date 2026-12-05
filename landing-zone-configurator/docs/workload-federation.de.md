# So authentifiziert sich der Configurator bei STACKIT

[English](workload-federation.md) | [Deutsch](workload-federation.de.md)

Das Zugangsprofil eines Workspaces legt fest, mit welchem Service Account OpenTofu in deiner STACKIT-Organisation arbeitet. Wie der Configurator Zugriff erhält, hängt vom Anmeldeverfahren und der jeweiligen Installation ab.

| | Profil mit Schlüsseldatei | Föderiertes Profil |
| --- | --- | --- |
| Was du bereitstellst | Eine JSON-Datei des Service Accounts mit privatem RSA-Schlüssel | Die E-Mail-Adresse des Service Accounts und eine Vertrauensbeziehung in deinem Bootstrap-Projekt |
| Was der SaaS-Dienst benötigt | Zugriff auf den hinterlegten privaten Schlüssel, um Aufträge zu authentifizieren | Die Kennungen von Workspace und Profil sowie die Adresse des Service Accounts. Der SaaS-Dienst verwendet seinen eigenen Signaturschlüssel. |
| Wie du den Zugang entziehst | Widerrufe den hochgeladenen Schlüssel bei STACKIT. Prüfe vorher, wer diesen Schlüssel ebenfalls verwendet. | Entferne die Vertrauensbeziehung bei STACKIT, um die Ausgabe neuer Tokens zu verhindern. Bereits ausgegebene Zugriffstokens können bis zu ihrem Ablauf gültig bleiben. |

Platform Engineers desselben Workspaces können mit dessen föderiertem Profil Änderungen an einer gespeicherten Konfiguration gegen den bestehenden State planen. Sie sehen die Vorbereitungen und den Verlauf der Läufe. Jeder neue Auftrag erhält eine eigene Autorisierung und hält fest, wer ihn gestartet hat. Die Rolle Application Owner allein gewährt keinen Zugriff auf Plattform-Deployments.

## So erhält ein föderierter Lauf Zugriff

Du legst für deinen Service Account fest, welchem Configurator-Aussteller er für welchen Workspace und welches Profil vertraut. Bei einem autorisierten Lauf erhält der Runner einen kurzlebigen signierten Nachweis. STACKIT prüft ihn gegen die Vertrauensbeziehung und stellt ein Zugriffstoken für den Service Account aus. Beschränke seine Berechtigungen auf die Projekte und Aktionen, die du über den Configurator verwaltest. Wer den vertrauenswürdigen Aussteller kontrolliert, könnte die delegierten Rechte ausüben.

![Bootstrap-Projekt des Kunden, SaaS-Aussteller und Runner bei einem föderierten Lauf](architecture/workload-federation.de.svg)

## Wo die Daten bei einem föderierten Plattformlauf liegen

| Komponente | Daten und Speicherdauer | Schutz und Zugriff |
| --- | --- | --- |
| Bootstrap-Projekt des Kunden | Service Account, IAM-Rollen und Vertrauensregel bleiben bestehen, bis du sie änderst. Die Regel enthält Aussteller, Audience und das Subject des Profils im Workspace. | Die Kunden-IAM regelt, wer Vertrauen oder Rollen ändern darf. Für die Registrierung eines föderierten Profils genügt die Adresse des Service Accounts. Du lädst keinen privaten Kundenschlüssel hoch. |
| Weboberfläche und öffentliche Endpunkte des Ausstellers | Die Oberfläche zeigt Profildaten und die Werte zum Einrichten der Vertrauensregel. Über Discovery und JWKS veröffentlicht der Aussteller seine Metadaten und die öffentlichen Signaturprüfschlüssel. | Mit diesen öffentlichen Werten lassen sich Signaturen prüfen. Die API signiert Nachweise auf dem Server. |
| PostgreSQL-Datenbank des Configurators | Profilnamen, Service-Account-Adressen, Workspace- und Profil-IDs, gespeicherte Konfigurationen, Konfigurationsstände der Vorbereitung, Laufstatus, Zeitstempel, Planzusammenfassungen und Prüfsummen liegen als reguläre Datenbankfelder vor. Aus Workspace- und Profil-ID bildet die API das Subject der Vertrauensregel. | Die API prüft Workspace-Berechtigungen. PostgreSQL beschränkt den Zugriff auf Zeilenebene. Eine Datenbankrolle mit Leserecht auf die betreffenden Zeilen kann diese Felder lesen. Passwörter, private Schlüssel und Tokens gehören deshalb nicht in Konfigurationseingaben. |
| PostgreSQL-Datenbank des Configurators, Ausführungsdaten | Der gespeicherte Binärplan, die gespeicherte OpenTofu-Ausgabe, der State im föderierten HTTP-Backend und eine gegebenenfalls angenommene Wiederherstellungskopie liegen verschlüsselt vor. | Die API verwendet AES-256-GCM mit einem frischen Zufallswert und bindet jeden Schreibvorgang kryptografisch an seinen Kontext. Zum Entschlüsseln braucht man zusätzlich zu den Datenbankfeldern den Artefaktschlüssel. Die API kann die Daten für berechtigte Vorgänge entschlüsseln. |
| Deployment-Pipeline und API-App in Cloud Foundry | Der SaaS-Dienst hat einen eigenen Signaturschlüssel und einen separaten Schlüssel für die Verschlüsselung der Ausführungsdaten. Das Deployment übernimmt beide aus geschützten GitHub-Environment-Secrets in die Laufzeitumgebung der API-App. Während des Deployments entstehen auch temporäre Variablendateien mit beschränkten Dateirechten. | Wer die Laufzeit-Secrets der API lesen oder ihren Code ändern kann, gehört zum Kreis der privilegierten Betreiber. Mit dem Signaturschlüssel lassen sich delegierte Kundenrechte nutzen. Wer Artefaktschlüssel und verschlüsselte Daten besitzt, kann die Daten entschlüsseln. |
| Isolierter OpenTofu-Runner | Während eines Jobs liest der Provider einen signierten Nachweis aus einer privaten Datei und tauscht ihn gegen ein STACKIT-Zugriffstoken. Der Nachweis gilt zwei Minuten und kann während des Jobs erneuert werden. Der Runner verarbeitet auch Konfigurationseingaben und Plandateien lokal. | Der Runner-Prozess kann die Arbeitsdateien lesen. Die Dateirechte schützen den Zugriff, die Dateiinhalte sind dabei nicht durch die Anwendung verschlüsselt. Nach Abschluss räumt der Runner das Arbeitsverzeichnis auf. Scheitert auch die Übertragung der Wiederherstellungskopie, bleibt die lokale State-Datei zur Wiederherstellung im Dateisystem des Runners. |
| STACKIT-Tokendienst und Configurator-API | STACKIT prüft den Nachweis und stellt ein zeitlich begrenztes Zugriffstoken aus. Auch die API tauscht für Vertrauens- und Berechtigungsprüfungen Nachweise ein und verwendet das erhaltene Token im Arbeitsspeicher. | Das Zugangsprofil benötigt kein dauerhaft gespeichertes STACKIT-Zugriffstoken. Entfernst du die Vertrauensregel, sind weitere Token-Austausche gesperrt. |

Bei migrierten Profilen hält PostgreSQL die Zuordnung zwischen Workspace, Profil, Service Account und früherer Schlüssel-ID als Prüfsumme fest. Damit kann der Configurator eine bestehende Bestellung auch nach dem Widerruf ihrem ursprünglichen Zugangsprofil zuordnen. Frühere Planfreigaben behalten ihren ursprünglichen Bezug.

**Secrets Manager und Object Storage.** Bei einem neuen föderierten Profil wird keine Kunden-Schlüsseldatei im Secrets Manager abgelegt. Für den föderierten Plattformlauf nimmt der Configurator den State über sein HTTP-Backend entgegen und speichert ihn in PostgreSQL. Ein früher verwendetes S3-Backend, alte Secrets und bereits angelegte Sicherungen müssen bei der Migration separat berücksichtigt werden.

**Was Projektzugriff bedeutet.** Wer das Ressourceninventar des STACKIT-Projekts einsehen darf, erhält dadurch allein keinen Zugriff auf die Datenbank oder die Laufzeitumgebung der API. Prüfe getrennt, wer Datenbankzeilen lesen, Cloud-Foundry-Laufzeit-Secrets einsehen, API-Code deployen oder die Release-Umgebung administrieren darf. Eine Datenträgerverschlüsselung schützt das Speichermedium. Berechtigte Datenbankleser können reguläre Felder weiterhin lesen. Der Configurator verschlüsselt Ausführungsdaten auf Anwendungsebene. Profil- und Konfigurationsdaten bleiben für privilegierte Datenbankleser lesbar. Die Signatur- und Entschlüsselungsschlüssel liegen in der Verantwortung des SaaS-Betreibers.

## Verfügbarkeit und bestehende Profile

Die Föderation wird in Dev erprobt. Ein isolierter lesender OpenTofu-Plan konnte sich nach dem Widerruf seines alten Schlüssels erfolgreich authentifizieren. Für gehostete Applies, Application-Bestellungen und zeitgesteuerte Aktionen steht der Ende-zu-Ende-Test aus. Prüfe bei einer bestehenden Installation das Anmeldeverfahren deines Profils.

Beim Einrichten der Vertrauensbeziehung bleiben bereits ausgestellte Schlüssel gültig. Zur Migration gehören auch separat vom Deployment erzeugte Zugangsdaten, einschließlich möglicher Kopien im OpenTofu-State und in Sicherungen.

### Bestehendes Schlüsselprofil umstellen

1. Öffne das bestehende Zugangsprofil und wähle **Föderation für dieses Profil einrichten**. Hinterlege Aussteller, Audience und Subject beim zugehörigen Service Account in STACKIT. Wähle **Föderation prüfen**.
2. Übertrage einen vorhandenen Firewall-Zugang wie unten beschrieben. Wähle **Dieses Profil auf Föderation umstellen**. Der Configurator prüft die Vertrauensbeziehung erneut und löscht alle Versionen der Schlüsselkopie dieses Profils im Secrets Manager. Erst dann verwendet das bestehende Profil für neue unterstützte Läufe die Föderation. Erstelle einen neuen Plan. Wenn du bisher nur einen Plattform-Plan erstellt hast, kann der Configurator dessen leeren lokalen State beim Wechsel übernehmen. Bei bereits umgestellten Profilen passiert das beim nächsten neuen Plan. Voraussetzung sind dasselbe Profil, dieselbe Konfiguration und ein abgeschlossener Runner. Ein früherer Apply, ein externer State oder eine laufende Wiederherstellung erfordern eine separate Prüfung. Bestehende Application Landing Zones mit S3-State unterstützen im föderierten Modus derzeit weder neue Cloud-Pläne noch einen automatischen Rückbau.
3. **Föderation aktiv · Widerruf des alten Schlüssels ausstehend** zeigt an, dass der Schlüssel bei STACKIT noch zu prüfen ist. Stelle andere Nutzer derselben Schlüssel-ID um und widerrufe den Schlüssel bei STACKIT. Gib die Projekt-ID des Service Accounts ein und wähle **Widerruf bei STACKIT prüfen**. Der Configurator prüft die Schlüsselliste des Kontos und entfernt den Hinweis, sobald die Schlüssel-ID dort fehlt.

### Zugang zur OPNsense-Firewall

Das STACKIT-Zugangsprofil und der Administrator auf der Firewall haben unterschiedliche Aufgaben. Die Föderationsprüfung testet die STACKIT-Anmeldung. Sie verändert weder das OPNsense-Konto noch sein Passwort.

**Bestehendes Profil mit Firewall-Zugang migrieren (EU01)**

Der Configurator prüft das Ziel anhand des erfolgreich bereitgestellten Management-Backends und des aktuellen STACKIT-Inventars. Das funktioniert in EU01 für Management-Buckets mit der Projekt-ID im Namen. Bei fehlender Zuordnung bleibt der bestehende Zugang erhalten.

1. Öffne dein Zugangsprofil und prüfe die Föderation. Trage unter **Föderation für dieses Profil einrichten** die Instanz-ID des Secrets Managers deines Management-Projekts ein. Gib unter **Anmeldung am Secrets Manager** Benutzername und Passwort eines Secrets-Manager-Benutzers mit Lese- und Schreibzugriff auf den Zielpfad ein. Ein vorhandener Benutzer mit diesen Rechten genügt. Alternativ kannst du ein vorhandenes Vault-Token verwenden.
2. Wähle **Firewall-Zugang übertragen und prüfen**. Der Configurator kopiert Benutzername und Passwort unverändert an den angezeigten Secret-Pfad und liest sie zur Bestätigung zurück. Er überschreibt keinen abweichenden Eintrag. Der STACKIT-Privatschlüssel wird nicht übertragen. Das Token wird nur für diesen Aufruf verwendet.
3. Öffne das Secret im Kundenprojekt und bestätige für dich, dass du es abrufen kannst. Schließe dann die Schlüsselumstellung wie oben beschrieben ab. Die Profil-ID bleibt erhalten. Der Abschluss löscht die Versionen des alten Profilsecrets. Für frühere States, Artefakte und Sicherungen gelten eigene Aufbewahrungsfristen.

Bei der Anmeldung mit Benutzername und Passwort verarbeitet die Configurator-API die Zugangsdaten für diese Anfrage im Arbeitsspeicher. Sie meldet sich über HTTPS am STACKIT Secrets Manager in EU01 an und verwendet das erhaltene Token für die Übertragung und Prüfung. Anschließend fordert sie dessen Widerruf an, auch bei einem Übertragungsfehler. Benutzerpasswort und temporäres Token werden nicht gespeichert.

**Zugang für ein neues Profil anlegen (EU01).** Nach dem erfolgreichen Plattform-Apply des Management-Projekts öffnest du das föderierte Zugangsprofil. Gib die Apply-ID und die UUID der Secrets-Manager-Instanz ein und melde dich mit denselben Optionen am Secrets Manager an. Der Configurator prüft Projekt und Instanz anhand des aktuellen föderierten States und der STACKIT-API. Er erzeugt ein zufälliges Administrationspasswort, schreibt den Zugang in deinen Secrets Manager und liest ihn zur Bestätigung zurück. Bei einer Wiederholung verwendet er den vorhandenen Eintrag. Dieser Schritt richtet den Zugang im Secrets Manager ein.

**Neue Installation und HA-Betrieb.** Der native Accelerator verwendet das Administrationspasswort zur Initialisierung neuer Appliances und bei HA auch zur Konfiguration der Knoten. Änderungen an Firewall-Regeln und NAT können eine erneute Synchronisierung mit dem zweiten Knoten auslösen. In einem neuen föderierten SaaS-Profil gibt es derzeit keine einmalige Passworteingabe für einen HA-Apply. Gib das Passwort niemals in Chat, Konfigurationsfelder oder OpenTofu-Ausgaben ein.

**Vertrauensgrenze.** Für den Zugriff auf das gespeicherte Passwort gelten die Berechtigungen im Kundenprojekt wie bei anderen Kunden-Secrets. Dazu zählen auch Rechte, neue Secrets-Manager-Benutzer anzulegen oder solche Berechtigungen zu erteilen.
