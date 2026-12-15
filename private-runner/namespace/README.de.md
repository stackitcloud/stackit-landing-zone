# Privaten Pool installieren und einen Namespace testen

[English](README.md) · [Plattform-Infrastruktur](../README.de.md)

Verwende einen neuen Testcluster. Jede Bindung verwaltet einen neuen Namespace
mit eigenem OpenTofu-State. Ohne `namespace` läuft der ConfigMap-Test.
Bestehende Plattformressourcen, Helm-Releases und Application-Bestellungen
behalten ihren bisherigen Ausführungsweg. Importiere keinen vorhandenen
Namespace in diesen Test.

## Pool aus dem Plattform-State auswählen

Erstelle die unten beschriebene Bindung zunächst ohne `area` und `pool`.
Lies ausschließlich die benannte Ausgabe der zugehörigen Plattform. Der
Schlüssel bezeichnet den Eintrag in `platform_kubernetes`. Die Projekt-ID
gehört zum SKE-Projekt. Das Skript wählt genau einen Pool in derselben
Region und SNA. Bei mehreren Treffern gib zusätzlich `--pool POOL_KEY` an.
Prüfe die Bindung vor der Installation. Die Ausgabe enthält private IPs.

```bash
umask 077
tofu -chdir=src output -json private_runner_routes |
  python3 -B private-runner/cycle/placement.py template.json "$CLUSTER_KEY" "$SKE_PROJECT_ID" > binding.json
```

## Ziel vorbereiten

1. Erstelle den [Pool](../README.de.md) und ein eigenes privates Repository.
   Schütze alle Referenzen und beschränke die Workflow-Ausführung auf
   vertrauenswürdige Betreiber. Jeder Job im Pool erreicht den Token-Socket.
   Docker-Zugriff entspricht administrativem Hostzugriff. Hinterlege den
   geprüften Workflow auf main.
2. Ergänze die [Bindung](../cycle/README.de.md) vor dem ersten Einsatz um
   `"namespace": "lza-private-demo"`. Mit Configurator brauchst du zusätzlich
   `platform.apply`, `platform.cluster`, die API-Secrets und den Workflow
   `.forgejo/workflows/cycle.yml`. [Ohne Configurator](../standalone/README.de.md)
   verwendest du `.forgejo/workflows/standalone.yml`, eine VM und ein leeres
   verschlüsseltes Laufwerk unter `/var/lib/lza-private-state`. Ziel, SNA,
   Pool, Git, CA und Paket bleiben in der Installationsdatei.
3. Erstelle im Namespace `lza-runner-test` den Service Account `cycle`.
   Erlaube das Anlegen von Namespaces mit einer Admission Policy, die den
   Namen begrenzt. Erlaube get, patch, update und delete für genau diesen
   Namen. [lab.yml](lab.yml) gilt nur für kurzlebige K3s-Testcluster. RBAC
   allein erlaubt die Anlage unter weiteren Namen. Die [Issuer-Rolle](../cycle/issuer-rbac.yml)
   erlaubt dem Benutzer `lza-issuer`, Token für diesen Service Account
   anzufordern. Installiere seine eingeschränkte kubeconfig als Root unter
   `/etc/lza-issuer/config` (0600) und kubectl unter `/usr/local/bin/kubectl`.
   Prüfe Cluster und CA unabhängig. Der Admin-Zugang bleibt außerhalb der VM.
4. Prüfe SSH-Hostschlüssel, private Erreichbarkeit, cloud-init, Docker und
   passwortloses sudo für den Verwaltungszugang. Starte im Repository auf dem
   Verwaltungshost mit geprüftem Docker-Archiv, Image-ID und Runner-Binärdatei.
   Übergib das Git-API-Token in der ersten Zeile einer geschützten Eingabe.
   Nur mit Configurator enthält die zweite Zeile das passende Claim-Secret
   aus 64 kleinen Hexadezimalzeichen.

```bash
python3 -B private-runner/cycle/bootstrap.py binding.json runner.tar "$IMAGE_ID" \
  /trusted/forgejo-runner-12.13.3-linux-amd64 \
  --cluster "$PRIVATE_IP" "$CLUSTER_HOST" cluster.pem \
  --api "$API_IP" "$API_HOST" api.pem < /run/secrets/pool-input
```

Ohne Configurator entfällt die gesamte Option `--api`. Beide Endpunkte
verwenden Port 443. Die Installation erfolgt separat nach dem Infrastruktur-Apply
und überspringt vorhandene Registrierungen. Prüfe jede VM in Git. Auf dem Host
liegen die Git-Registrierung, das Ausstellerprofil und mit Configurator ein
an den Host gebundenes verschlüsseltes Claim-Secret. Beim Start stellt systemd
Sockets und Laufzeitdateien wieder her. Jeder Job fordert ein neues Kubernetes-Token
für 15 Minuten an. Host-Administratoren müssen vertrauenswürdig sein.

## Betrieb und Rückbau

Erstelle im Plattform-Reiter Apply oder im eigenständigen Workflow einen Plan.
Prüfe ihn und gib ihn innerhalb von 15 Minuten frei. Ein erneuter Plan erkennt
Abweichungen. Der Configurator zeigt die Git-Verfügbarkeit und das erwartete
Paket. Prüfe die Erreichbarkeit mit einem Plan. Ohne Configurator ist der lokale
State an Hostname, CA und Namespace gebunden. Prüfe ältere ungebundene Datenträger
vorab. Bei geänderter UID, fehlendem Namespace oder laufender Löschung ist ein
manueller Abgleich nötig. Vermeide parallele Clusteränderungen.

**Die Namespace-Löschung entfernt alle enthaltenen Ressourcen.** Prüfe sie
vorher. Bestätige im Configurator den Namen oder im eigenständigen Workflow
die Prüfsumme des Löschplans. Schließe diesen Schritt vor einem Plattformwechsel,
dem Start des Rückbaus oder dem Entfernen des Pools ab.

Im Configurator zeigt **Rückbau → Neuen Rückbau ankündigen** nach der
Plattformauswahl ausstehende private Aufgaben an. Prüfe den Löschplan,
bestätige die Löschung und aktualisiere die Plattformliste. Erst jetzt
kannst du den Rückbau ankündigen. Bei fehlender Bindung prüft der Betreiber
den ursprünglichen Apply und die Runner-Zuordnung. Die Datenbank verknüpft
den verschlüsselten Auftrag mit der Apply-ID und vermerkt offene Arbeit.

Pausiere die Auftragsvergabe und warte laufende Jobs ab. Führe als Root auf der
dedizierten VM `bash /opt/lza/forgejo/maintenance.sh drain` aus. Prüfe vor der
Wartung das letzte Ergebnis. Verwende danach `resume` oder entferne vor dem
Abbau die Registrierung in Git. Kläre vor einer Wiederholung eines abgebrochenen
Apply den tatsächlichen Zustand.

## Lokale Prüfung

Setze vor den [Testbefehl](../cycle/README.de.md) im Verzeichnis cycle
`NAMESPACE_TEST=1` und optional `CYCLE_BROWSER=1`, `STANDALONE=1` oder
`HANDOVER_TEST=1`. Der Übergabetest wechselt zwischen Plan und Apply die
Registrierung auf demselben Rechner. Die Tests verwenden K3s und einen
Testaussteller. VM-Neustart, unabhängige Ausfallbereiche, die gehostete
Callback-Route und privates SKE erfordern separate Tests.
