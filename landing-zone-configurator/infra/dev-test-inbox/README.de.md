# Postfach für Dev-Tests

[English](README.md)

Dieses OpenTofu-Root betreibt ein Empfangspostfach für eine eigene Configurator-Testidentität. Eine kleine Ubuntu-VM läuft im Dev-Betreiberprojekt. Zwei Einträge in der bestehenden DNS-Zone sorgen für die Zustellung. Das Postfach bleibt beim Rückbau einer Test-Landing-Zone erreichbar.

Öffentliches SMTP nimmt Nachrichten für `lzc-e2e@auth-test.dev.landing-zone.runs.onstackit.cloud` an. Der Testhost kann mit seinem eigenen SSH-Leseschlüssel Nachrichten der letzten Stunde abrufen. Der Betreiber hat einen separaten Administrationsschlüssel. Ein stündlicher Job entfernt ältere Nachrichten.

## Betrieb

OpenTofu 1.12.6 und die eingecheckte Provider-Lockdatei verwenden. Das Dev-Zugangsprofil über `STACKIT_SERVICE_ACCOUNT_KEY_PATH` und das DNS-Profil über `dns_key_path` angeben. Ein offizielles x86-Image für Ubuntu 24.04 festlegen, zwei unterschiedliche öffentliche SSH-Schlüssel und die öffentliche IPv4-Adresse des Testhosts als /32 angeben. Im bestehenden S3-Backend des Dev-Betreibers den eigenen Schlüssel `lzc-dev/eu01/dev-test-inbox/terraform.tfstate` mit eigener OpenTofu-Passphrase verwenden. Passphrase, private Schlüssel und Backend-Zugangsdaten in der Geheimnisablage des Betreibers halten. Änderungen auf einem Betreiberhost serialisieren.

Nach `tofu init -lockfile=readonly -backend-config=PRIVATE_BACKEND_DATEI` den Plan mit `tofu plan -var-file=PRIVATE_EINGABEN -out=PRIVATER_PLAN` erzeugen, prüfen und anwenden. Vor Anmeldung der Testidentität DNS, Zustellung einer synthetischen Testmail, Ablehnung fremder Empfänger und Relay-Versuche sowie den Lesezugang prüfen.

## Zugriff im Test

Den SSH-Hostschlüssel fest hinterlegen. Mit strenger Hostschlüsselprüfung und Leseschlüssel eine nichtinteraktive SSH-Verbindung zu `inbox-reader@mx.auth-test.dev.landing-zone.runs.onstackit.cloud` öffnen. Pro Verbindung eine Zeile über die Standardeingabe senden. `LIST` liefert Nachrichten-IDs und Eingangszeiten als JSON. `GET <id>` liefert eine Nachricht im RFC-5322-Format. Nachrichten, Anmeldecodes und Sitzungen ausschließlich im geschützten Testprozess verarbeiten. Die Testidentität erhält Rechte im vorgesehenen Dev-Testbereich.

Die separate Instanz `lzc-dev-e2e-secrets` speichert die Dev-Testidentität. Die IP-Freigabe gilt ausschließlich für den Betreiberhost. Die sensible OpenTofu-Ausgabe `test_identity_store` nur im Provisionierungsprozess verarbeiten.
