# Wie der Configurator mit Deployment-Zugangsdaten umgeht

[English](workload-federation.md) | [Deutsch](workload-federation.de.md)

Wenn Sie OpenTofu über den gehosteten Configurator ausführen, gelten bei STACKIT die Rechte eines Service Accounts in Ihrer Organisation. Sie wählen das Konto und vergeben seine IAM-Rollen. **Deployments in Produktion verwenden derzeit einen Service-Account-Schlüssel.** Der schlüssellose Zugang über Workload Identity Federation ist für gehostete Aufträge in Entwicklung.

## Wo wird mein hochgeladener Schlüssel gespeichert?

Beim Speichern eines Zugangsprofils überträgt der Browser den Inhalt der Datei `credentials.json` per HTTPS an die Configurator-API. Die API speichert die Schlüsseldaten einschließlich des privaten RSA-Schlüssels als verschlüsseltes Secret in der STACKIT-Secrets-Manager-Instanz des Configurators im Betreiberprojekt. Der Profileintrag in der Configurator-Datenbank enthält Metadaten wie Profilinhaber, Workspace, E-Mail-Adresse des Service Accounts und Schlüssel-ID. Die Datei gelangt nicht in Git. Die Oberfläche zeigt die Profildetails an und bietet keinen Download des Schlüssels an.

## Wer kann den Schlüssel verwenden?

Ein Zugangsprofil gehört seinem Inhaber im jeweiligen Workspace. Das Teilen einer Konfiguration gibt anderen Mitgliedern keinen Zugriff auf den privaten Schlüssel. Für einen freigegebenen Auftrag prüft das Backend die Zuordnung zum Profil, bevor es dem ausführenden OpenTofu-Runner die Zugangsdaten bereitstellt.

**Das gehostete Backend kann den gespeicherten Schlüssel lesen.** Die Verschlüsselung schützt die ruhenden Daten. Für die Ausführung von Aufträgen benötigt das Backend jedoch Lesezugriff. Wer als Betreiber das Backend kontrolliert oder über ausreichende Leserechte im zugehörigen Secrets Manager verfügt, kann den Schlüssel auslesen und die Rechte des Service Accounts ausüben. Berücksichtigen Sie diesen Zugriff bei der Rollenvergabe.

## Wie entziehe ich den Zugriff?

Widerrufen Sie den Schlüssel am Service Account in STACKIT. Der Schlüssel kann dann keine neuen Zugriffstoken mehr anfordern. Bereits ausgestellte Token können bis zu ihrem Ablauf gültig bleiben. Löschen Sie das Zugangsprofil im Configurator, um die dort gespeicherten Secret-Versionen und den Profileintrag zu entfernen. Wenn Sie nur das Profil löschen, bleibt der Schlüssel bei STACKIT gültig. Weitere Zugangsdaten, die beim Deployment entstehen, etwa für Object Storage, werden separat verwaltet. Prüfen und rotieren Sie diese bei Bedarf auch dann, wenn Kopien im OpenTofu-State oder in Sicherungen liegen.

## Wie soll der föderierte Zugang funktionieren?

Bei der Föderation hinterlegen Sie am Service Account in Ihrem Bootstrap-Projekt eine Vertrauensregel. Sie benennt den Configurator als Aussteller, den konkreten Workspace und das Zugangsprofil (Subject) sowie den vorgesehenen Token-Empfänger (Audience). Der Configurator speichert den Verweis auf das Konto und die Föderationsparameter. Dafür benötigt er keinen privaten RSA-Schlüssel Ihres Service Accounts.

Für einen Auftrag signiert der Configurator-Aussteller einen kurzlebigen Identitätsnachweis. STACKIT prüft die Signatur und die Vertrauensregel und stellt anschließend ein Zugriffstoken für den Service Account aus. Wer den Aussteller kontrolliert, kann im Rahmen dieser Delegation Token anfordern. Sie bestimmen den Umfang über IAM und können die Vertrauensregel in STACKIT entfernen, um die Ausgabe neuer Token über diesen Weg zu beenden.

![Vorgesehener föderierter Zugang mit Speicherorten beim Kunden und beim Configurator sowie dem Weg zum STACKIT-Zugriffstoken für den Runner](architecture/workload-federation.de.svg)

Gehostete Plan- und Apply-Läufe sowie zeitgesteuerte Aufträge benötigen weiterhin den bisherigen Schlüsselzugang. Das Anlegen einer Vertrauensregel stellt bestehende Aufträge nicht um und widerruft keinen hinterlegten Schlüssel.
