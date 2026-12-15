# Privater Kubernetes-Test mit Plan, Apply und Rückbau

[English](README.md) · [VM-Pool](../README.de.md)

[Pool installieren und separaten Namespace verwalten](../namespace/README.de.md)

Die folgende Anleitung beschreibt den Standardtest mit einer ConfigMap.

Dieser optionale API-Test verwaltet standardmäßig die ConfigMap
`lza-runner-test/lza-check` mit einem eigenen State pro Ziel. Plattform- und
Application-Bestellungen behalten ihren bisherigen Ausführungsweg. Der lokale
Test verwendet K3s. Der [Standalone-Test](../standalone/README.de.md) deckt privates SKE ab.
Die Prüfung der gehosteten Callback-Route steht noch aus.

## Lokal wiederholen

Verwende einen dedizierten Linux-AMD64-Docker-Host mit geprüftem Runner-Image,
Python ab 3.11, OpenSSL, Node und installierten Configurator-Abhängigkeiten
(`npm ci` in `landing-zone-configurator/app`). Lege `k3s` v1.37.3,
`forgejo-17.0.3-linux-amd64` und `forgejo-runner-12.13.3-linux-amd64` in
ein Verzeichnis. Die Skripte prüfen alle drei Binärdateien. Docker benötigt
`postgres:17-alpine` und `ubuntu:22.04`. Starte in diesem Verzeichnis

```bash
python3 -B -m unittest test_register.py test_placement.py test_boot.py
node --test ../ske/bridge.test.mjs namespace-identity.test.mjs
bash test.sh /pfad/zu/binaerdateien "$RUNNER_SHA256"
```

Der Test erstellt PostgreSQL, eine simulierte Configurator-Sitzung, ein privates
Forgejo-Repository, den Runner und K3s ohne Agent. Sieben Jobs prüfen Anlage,
unveränderten Stand, Driftkorrektur und Löschung. Fehlender Pool, falsche Rolle,
Parallelstart, falsche Prüfsumme und wiederholte Freigabe müssen scheitern.
Das Skript räumt das eigene Testlabor am Ende auf.

## Eigenen Pool für den Test mit STACKIT vorbereiten

1. Beachte die [VM-Voraussetzungen](../README.de.md). Verwende pro Ziel ein
   privates Repository und einen eigenen Pool. Nur vertrauenswürdige Betreiber
   dürfen Branches oder Tags schreiben und Jobs ausführen. Jeder Job auf
   diesem Host kann die eingebundenen Zugangsdaten nutzen. Verwende das Label
   ausschließlich für diesen Pool. Lege [cycle.yml](cycle.yml) unter
   `.forgejo/workflows/cycle.yml` ab und notiere den vollständigen Commit-Hash.
2. Wende [rbac.yml](rbac.yml) auf einem Wegwerfcluster mit neuem Namespace an.
   Das Konto darf darin ConfigMaps anlegen. Lesen, Ändern und Löschen ist auf
   `lza-check` begrenzt. Die administrative kubeconfig bleibt außerhalb der VM.
3. Setze `LZC_PRIVATE_CYCLE_TARGETS` auf der Test-API als Array von Zuordnungen.
   Speichere ein einzelnes Objekt für die Registrierung als `binding.json`.
   Verwende UUIDs für `workspace`, `organization`, `area` (SNA) und ein eindeutiges
   stabiles `target`. Übernimm für `pool` das Objekt aus `tofu output -json pool`.
   Trage in `host` den Git-Hostnamen ein, in `repository` den Pfad `owner/name`,
   in `repositoryId` die numerische ID, in `commit` den Commit-Hash, in `package`
   die SHA-256-Prüfsumme des Runner-Pakets und in `ca` die SHA-256-Prüfsumme der
   mit `openssl x509` normalisierten Cluster-CA im PEM-Format. Binde das API-Token
   des Repositorys unter `/run/secrets/lzc-cycle-<target>-git` und 32 zufällige
   Bytes als kleingeschriebene Hex-Zeichenfolge unter
   `/run/secrets/lzc-cycle-<target>-claim` ein. Halte die Zuordnung bis zum
   Rückbau stabil. Gib die TLS-Route `/api/internal/private-cycle/` zur API nur
   für die Testinfrastruktur frei.
4. Lade das geprüfte Image. Kopiere `forgejo/` mit geprüfter Runner-Binärdatei,
   `cycle/` und `ske/` nach `/opt/lza/` unter Kontrolle von root auf jede VM.
   Starte als root
   `/opt/lza/cycle/prepare.sh KUBE_IP KUBE_HOST KUBE_CA API_IP API_HOST API_CA TARGET PACKAGE`.
   Beide IPs verwenden Port 443. Verwende absolute Pfade für die CA-Dateien.
   Übergib über geprüftes SSH zwei Zeilen auf stdin, zuerst das Claim-Secret,
   dann die Ausgabe von
   `kubectl -n lza-runner-test create token cycle --duration=15m`.
   Wiederhole dies nach Neustart oder Tokenablauf im Leerlauf. Jobs verwenden
   Loopback und zwei Sockets mit TLS-Durchleitung. Die Zugangsdaten liegen
   im tmpfs des Hosts.
5. Prüfe SSH-Hostschlüssel unabhängig und konfiguriere den Verwaltungsbenutzer
   für jede private IP. Übergib auf dem Verwaltungshost das Git-API-Token zur
   Registrierung über stdin an `python3 register.py binding.json "$IMAGE_ID"`.
   Prüfe Namen und Status in Git. Sperre den Runner vor dem VM-Abbau für neue
   Jobs, lasse laufende Jobs abschließen und entferne die Registrierung.

## API-Ablauf

Platform Engineers im verifizierten Workspace lesen den Status mit GET und
verwenden POST mit Sitzung und CSRF-Schutz unter
`/api/v1/plans/private-cycle/<target>`. Sowohl `{"action":"plan"}` als auch
`{"action":"destroy"}` erstellen zunächst einen Plan. Prüfe `change` und
bestätige innerhalb von 15 Minuten mit
`{"action":"apply","request":"<Plan-UUID>","digest":"<SHA-256>"}`.
Git erhält als Eingabe ausschließlich eine Auftrags-ID. Die API prüft Workflow,
aktiven Job, Inventar und Sitzung vor der Übergabe. Der Runner hat fünf Minuten
zur Übernahme. Pläne und State liegen mit dem Artefaktschlüssel verschlüsselt in
PostgreSQL. Das Ziel bleibt während der Ausführung gesperrt.

Mit `{"action":"cancel","request":"<UUID>"}` verwirfst du einen wartenden Auftrag,
einen Plan oder dessen offene Freigabe. Prüfe bei unklarer Übermittlung zuerst
den Status. Ein übernommenes Apply ohne Ergebnis bleibt bis zur manuellen
Klärung gesperrt. Vermeide blinde Wiederholungen und die Umleitung auf
öffentliche Runner.

## Den Reiter Apply verwenden

Ergänze für die Anzeige im Configurator vor der ersten Nutzung das Objekt
`platform` in der Zielzuordnung. Trage unter `apply` die UUID des erfolgreichen
Plattform-Apply und unter `cluster` den Clusternamen ein. Prüfe vor der
Aktivierung, ob Cluster, CA, SNA und Projekt zusammengehören. Der Anzeigename
kommt vom Betreiber. Die API prüft Workspace, bestätigte Organisation,
Rolle, aktuelle State-Version und Rückbaustatus vor dem Start und bei der
Übernahme durch den Runner. Eine Zuordnung ohne `platform` dient dem
isolierten API-Test und erscheint nicht in der Oberfläche.

Öffne **Apply → Privaten Cluster prüfen** und wähle **Prüfung planen**.
Kontrolliere Clustername und geplante Aktion. Gib den gespeicherten Plan mit
**Testdaten anlegen** oder **Testdaten korrigieren** frei. Bei unveränderten
Daten entfällt die Freigabe. Wähle zum Aufräumen **Entfernen der Testdaten
planen** und danach **Testdaten löschen**. Dabei wird nur die Test-ConfigMap
entfernt. Räume vor einer Plattformänderung oder dem Rückbau auf. Über eine
veraltete Zuordnung lassen sich keine Jobs starten. Eine Neuzuordnung bei
vorhandenem State erfordert einen Abgleich durch den Betreiber.

Installiere für den lokalen Oberflächentest Chromium über Playwright und starte
`CYCLE_BROWSER=1 bash test.sh /pfad/zu/binaerdateien "$RUNNER_SHA256"`.
Der Test simuliert Plattform-Apply, Sitzung und Planliste. Die React-Ansicht
läuft in Chromium mit der Test-API und PostgreSQL.

`node editor.mjs` prüft den Editor mit synthetischen Daten in Chromium auf
Deutsch und Englisch. Die Vorschau zeigt geplante VMs beim Automation-Projekt.
Die Prüfung unter Apply zeigt im Leerlauf die Git-Verfügbarkeit des
zugeordneten Pools. Erst ein Job kann den privaten Clusterzugriff bestätigen.

## Gehostete API

Setze auf der API `LZC_PRIVATE_RUNNER_TARGET_IDS` als JSON-Liste eindeutiger Ziel-UUIDs anstelle der lokalen Dateikonfiguration. Im Betreiber-Secrets-Manager enthält `configurator/private-runners/<UUID>` die Felder `binding` (mit `platform.apply` und `platform.cluster`), `git` und `claim`. Verwende je Ziel ein eigenes Claim-Secret. [Bestellbare Namespaces](../orders/README.de.md) verwenden eine eigene Zuordnung.
