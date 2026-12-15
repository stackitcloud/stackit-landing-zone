# Privaten STACKIT-Git-Runner testen

[English](README.md) | [Deutsch](README.de.md) | [Architektur](../docs/private-runner-concept.de.md)

[Pool installieren und separaten Namespace verwalten](namespace/README.de.md)

Die folgende Anleitung beschreibt den Standardtest mit einer ConfigMap.

## Runner-Pools in der Platform Landing Zone

Unter **Plattform → Private Runner** oder über `private_runner_pools` im Root
`src` erstellt der Accelerator je Pool ein Automation-Projekt unter dem
Plattformordner, bindet es an die SNA an und erstellt die VMs.
`tofu output -json private_runner_pools` liefert die Daten für die Registrierung.
Der separate Root `vm` weiter unten ist für bestehende Projekte gedacht.

Die SKE-Anlage erfolgt über die STACKIT-API. Erstelle zuerst Cluster und Pool,
registriere die VMs in einem eigenen STACKIT-Git-Repository und prüfe aus dem
Job DNS, Routing, TLS und Kubernetes-Rechte. Ergänze danach Namespace-Dienste.
Region und SNA müssen zusammenpassen, über Bereichsschlüssel oder explizite ID.
Die Git-Registrierung allein belegt keinen API-Zugriff. Wer OpenTofu direkt
nutzt, kann beim entsprechenden Warnhinweis einen angebundenen Ausführungsort
verwenden. Der Configurator prüft standardmäßig eine ConfigMap. [Namespace-Bestellungen](orders/README.de.md) benötigen einen registrierten Worker. Entferne beim Rückbau erst die Verbraucher, danach Cluster und
Pool. Token und private Schlüssel gehören nie in die tfvars.

```hcl
private_runner_pools = {
  ops = {
    region           = "eu01"
    network_area_key = "default"
    pool_size        = 2
    management_ip    = "10.10.1.2"
    image_id         = "<Ubuntu AMD64 UUID>"
    ssh_public_key   = "ssh-ed25519 <public key>"
  }
}
```

[Eigenständiger Git-Workflow für einen privaten Kubernetes-Test](standalone/README.de.md)

## Bestehendes Projekt

Dieser eigenständige OpenTofu-Root erstellt 1–16 dauerhafte Ubuntu-VMs
(AMD64) mit je einer privaten Netzwerkkarte. Der Pool teilt sich eine Security
Group und ein Schlüsselpaar. Verwende ein geroutetes SNA-Netz (`network_id`)
oder erstelle eines mit `network_prefix`. Vor dem Verkleinern von `pool_size`
die Runner mit den höchsten Nummern für neue Jobs sperren und laufende Jobs
beenden lassen. Zum [Integrationstest mit dem Configurator](cycle/README.de.md).
Öffentliche IPs,
Routen, Service Accounts und Git-Instanzen bleiben unverändert.
Der Runner erhält einen eigenen State, getrennt von den verwalteten Diensten.
Beim Löschen der VM wird auch ihr dediziertes Boot-Volume gelöscht.

## Voraussetzungen

- Eigenes Automatisierungsprojekt in der vorgesehenen SNA, privater
  Verwaltungszugang von einem RFC1918-Host, DNS und kontrollierter ausgehender
  Zugriff auf Ubuntu-Paketquellen und STACKIT Git. Den Zugriff der Jobs auf
  VM-Metadaten und fremde Netze auf Host- oder Netzwerkebene sperren.
  Die Jobs erhalten keine VM-Zugangsdaten.
- Vor der Git-Bereitstellung die öffentliche Ausgangsadresse des Runner-Netzes
  prüfen. Bei SNAT zählt die Adresse des Routers, auch wenn SSH über einen
  separaten Zugangshost läuft. Für Git die Ausgangsadressen von Runner und
  Administration freigeben. Änderungen der ACL können die Git-Instanz ersetzen.
  Den Plan vorab prüfen und bei bestehenden Instanzen einen Austausch vermeiden.
- **Eigenes privates Test-Repository** in STACKIT Git mit aktivierten Actions.
  Nur vertrauenswürdige Betreiber dürfen schreiben. Ausschließlich den
  geprüften manuellen Workflow zulassen. Keine fremden Branches, Pull Requests
  oder beliebigen Jobs auf diesem Runner ausführen. Labels steuern die Auswahl
  der Maschine. Der Dienst kontrolliert Docker und hat damit faktisch Root-Rechte.
- Das [Job-Image](../docs/private-runner-concept.de.md#lokaler-test-des-job-images)
  auf einem vertrauenswürdigen Linux-AMD64-Rechner bauen und prüfen.
  Paket-SHA-256 und die Image-ID aus
  `docker image inspect --format '{{.Id}}' "lzc-runner:$RUNNER_SHA256"`
  unabhängig vom Transportweg festhalten.

## Einrichtung

1. In `private-runner/vm` zuerst `tofu init`, `tofu validate` und `tofu test`
   ausführen. Die [Eingaben](vm/variables.tf) außerhalb von Git ablegen.
   Mit `tofu plan -var-file=/private/runner.tfvars -out=runner.tfplan`
   planen. Projekt, SNA, Netz, Quell-IP und Kosten prüfen. Anschließend
   `tofu apply runner.tfplan` ausführen. Das geschützte Backend hat genau
   einen verantwortlichen Schreiber.
2. Den SSH-Hostschlüssel der ausgegebenen privaten Adresse unabhängig prüfen.
   Auf der VM `cloud-init status --wait` abwarten. Das Image per `docker save`
   und `docker load` über den authentifizierten Verwaltungszugang übertragen.
   Das geprüfte Verzeichnis `forgejo/` in einen nur von Root beschreibbaren
   Pfad kopieren. Dort [Forgejo Runner 12.13.3](https://code.forgejo.org/forgejo/runner/releases/tag/v12.13.3)
   als `forgejo-runner-12.13.3-linux-amd64` ablegen.
3. [qualification.yml](forgejo/qualification.yml) im geschützten Hauptbranch
   unter `.forgejo/workflows/` ablegen. Das Registrierungs-Token des Repositorys
   aus [Settings → Actions → Runners](https://docs.stackit.cloud/products/developer-platform/git/how-tos/pipelines-custom-runner/)
   über den privaten Verwaltungszugang einmalig auf die Standardeingabe des
   folgenden Befehls auf der VM leiten. Es gehört weder in Argumente noch in
   User Data oder State.

   ```bash
   sudo -n ./install.sh https://example.git.onstackit.cloud "$RUNNER_SHA256" "$IMAGE_ID"
   ```

4. `systemctl is-active lza-runner` und die Registrierung in Git prüfen.
   Den Workflow manuell starten. Beide Jobs müssen auf diesem Runner
   erfolgreich sein. Der erste prüft die Programme und alle drei OpenTofu-Roots.
   Der zweite prüft, dass die Markierungsdatei des ersten Containers fehlt.
   Der Test deckt die Auftragsvergabe und einzelne Isolationsmerkmale ab.
   Der Zugriff auf private Dienste, Configurator-Freigaben und Kundendeployments
   sind eigene Tests.
5. Vor dem Rückbau neue Aufträge deaktivieren, den laufenden Job abwarten,
   den Dienst stoppen und die Registrierung in Git entfernen. Mit denselben
   Eingaben und demselben Backend `tofu plan -destroy` ausführen, prüfen und
   nur diesen gespeicherten Plan anwenden. Git, Netzwerk und Projekt bleiben bestehen.

## Lokaler Integrationstest

Auf einem isolierten Docker-Host mit Python ab 3.11 das geprüfte Image und die
offiziellen Linux-AMD64-Binärdateien von [Forgejo 17.0.3](https://codeberg.org/forgejo/forgejo/releases/tag/v17.0.3)
und Runner 12.13.3 verwenden. In diesem Verzeichnis ausführen

```bash
python3 forgejo/test_dispatch.py /path/to/forgejo /path/to/forgejo-runner "$RUNNER_SHA256"
```

Der Test prüft beide Binärdateien und startet eine temporäre Forgejo-Instanz
auf Loopback. Er registriert den Runner an einem privaten Repository und
prüft beide Ergebnisse. Die Job-Container sind auch auf der VM offline. Nur der Dienst kommuniziert mit Git.
Eine STACKIT-Anmeldung ist dafür nicht erforderlich. Die verwaltete
STACKIT-Git-Version kann abweichen und braucht einen eigenen Test.

## Test mit verwaltetem STACKIT Git

Am 14. Dezember 2026 liefen zwei manuell gestartete Workflows auf STACKIT Git
(Forgejo 16.0.6) mit Runner 12.13.3 erfolgreich durch. Die private Ubuntu-VM
(24.04) in der SNA nutzte Docker 29.1.3. Das Job-Image enthielt das Runner-Paket
aus v2.6.11 mit OpenTofu 1.12.6. Nur der temporäre SSH-Zugangshost hatte
eine eigene öffentliche IP.

Für den Wiederholungstest beide Jobs abwarten und prüfen, dass Docker ihre
Container entfernt hat. Dann auf der dedizierten VM den Dienst ohne laufende Jobs mit
`sudo systemctl restart lza-runner` neu starten. Den Workflow ohne erneute
Registrierung wiederholen. In beiden Läufen müssen `verify` und `clean`
erfolgreich sein. Die Jobs liefen offline. Der Zugriff auf eine private
Service-API und der Start aus dem Configurator erfordern eigene Tests.

[Privaten Kubernetes-Zugriff prüfen](ske/README.de.md)
