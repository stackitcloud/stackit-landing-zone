# Privater Kubernetes-Test ohne Configurator

[English](README.md) · [Voraussetzungen für VM und Repository](../README.de.md)

[Pool installieren und separaten Namespace verwalten](../namespace/README.de.md)

Die folgende Anleitung beschreibt den Standardtest mit einer ConfigMap.

Verwende eine dedizierte VM und ein eigenes privates STACKIT-Git-Repository.
Der Workflow verwaltet standardmäßig die Test-ConfigMap `lza-runner-test/lza-check`.
Nur vertrauenswürdige Betreiber dürfen Workflows oder das Repository ändern.
Sie können auf den eingebundenen State und Testzugang zugreifen.
Nutze ein verschlüsseltes persistentes Laufwerk für den lokalen State einer
einzelnen VM. Dort liegen auch Prüfplan und Sicherungen. Bereinige diese
nach dem bestätigten Rückbau.

## Test mit privatem SKE

Am 15. Dezember 2026 liefen in EU01 zwei vollständige Durchläufe mit STACKIT Git,
einer privaten Runner-VM und SKE mit `access_scope = "SNA"`. Nach Plan und
Apply bestätigte eine separate Kubernetes-Abfrage die ConfigMap. Nach Löschplan
und Apply bestätigte sie deren Entfernung. Vor dem zweiten Durchlauf wurde die VM
im Wartungsmodus neu gestartet und anschließend wieder freigegeben.
Der Test umfasste weder die gehostete Configurator-Anbindung noch Namespace-Bestellungen.

## Ablauf

1. Richte den Pool nach der Anleitung ein, prüfe VM und Job-Image und lade
   das Image. Kopiere das geprüfte Verzeichnis private-runner auf die VM.
   Installiere die [Testrechte](../cycle/rbac.yml) im isolierten Testcluster.
2. Übergib ein kurzlebiges Token dieser Testidentität per Standardeingabe an
   `sudo -n ./prepare.sh PRIVATE_API_IPV4 TLS_HOSTNAME CA_FILE PACKAGE_SHA256`
   in diesem Verzeichnis. Der private Endpunkt verwendet Port 443.
   Wiederhole dies nach Neustart oder Tokenablauf ohne laufende Jobs.
   Das Token liegt unter /run.
3. Lege [standalone.yml](standalone.yml) auf dem geschützten Branch main unter
   `.forgejo/workflows/` ab. Übergib im Verzeichnis forgejo das Registrierungstoken
   per Standardeingabe an
   `sudo -n ./install.sh https://example.git.onstackit.cloud PACKAGE_SHA256 IMAGE_ID standalone`.
4. Starte `plan` auf main. Prüfe Ziel, Aktion und SHA-256 in der Jobausgabe.
   Starte innerhalb von 15 Minuten `apply` mit dieser Prüfsumme. Für den
   Rückbau starte `destroy` und bestätige den neuen Plan über `apply`.
   Jeder Plan ersetzt den vorherigen. Nach Abbruch zuerst Jobende, lokalen
   State und Cluster abgleichen. Erst dann eine verwaiste busy-Sperre entfernen
   und neu planen. Entferne zuletzt die Testrechte.

Der [lokale Test](../cycle/README.de.md) läuft mit `STANDALONE=1` über
Forgejo, einen privaten K3s-Endpunkt und Job-Container ohne Configurator oder PostgreSQL.
