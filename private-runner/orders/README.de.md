# Application-Namespaces auf gemeinsamem SKE

[English](README.md) · [Plattform-Runner](../README.de.md)

Aktiviere im Template **Eigenen Namespace im Plattform-Cluster bestellen**. Das Projekt behält seinen eigenen OpenTofu-Lebenszyklus. Die Bestellung erstellt keinen zusätzlichen Cluster. Die erweiterten nativen Namespace-Dienste bleiben separat und lassen sich damit nicht veröffentlichen.

Bei föderierten Plattformläufen aktiviert der Configurator die STACKIT-Identität für SKE. Plan und State enthalten keine Admin-Kubeconfig. Registriere jeden Namespace-Worker separat. Für eigenständige OpenTofu-Läufe gelten weiterhin die Anmeldeeinstellungen des Moduls.

| Application-Ziel | Erforderlicher Cluster | Ausführung |
| --- | --- | --- |
| Corporate | Privater Endpunkt, gleiche Region und SNA-ID | Privater Runner mit Zugang zur SNA |
| Public | Öffentlicher Endpunkt, gleiche Region, ohne SNA | Gehosteter Worker mit Zugang zum Endpunkt |

Wende zuerst die Plattform an. Der freigegebene Plattformvertrag muss genau einen passenden Cluster enthalten. Ältere Verträge ohne Clusterangaben funktionieren weiterhin für normale Bestellungen. Registriere den Worker vor der Veröffentlichung. Beim Veröffentlichen und Bestellen prüft die API die Zuordnung und eine Rückmeldung innerhalb der letzten fünf Minuten.

## Zugang für Besteller

Öffne unter Meine Landing Zones die Bestellübersicht. Dort findest du Name, Cluster, Region, Endpunkt und Status. Nach dem Projekt-Apply entsteht `lza-<Bestell-UUID>`. Bestätigt SKE den aktiven STACKIT-IDP, erhält die bei der Bestellung verifizierte STACKIT-E-Mail im Namespace die Rolle `view` über ein RoleBinding. Andere vorhandene Berechtigungen bleiben wirksam. Ohne diesen IDP erfolgt keine automatische Rechtevergabe. Für private Endpunkte braucht auch der Arbeitsplatz einen Netzwerkzugang zur SNA.

Nutze die angezeigten Befehle mit deiner eigenen STACKIT-ID. Zum Abruf der [SKE-IDP-Kubeconfig](https://docs.stackit.cloud/products/runtime/kubernetes-engine/getting-started/access-cluster/) brauchst du `ske.cluster.kubeconfig.idp.create` im Cluster-Projekt. Alternativ stellt das Plattformteam die IDP-Kubeconfig bereit. Nutze `--idp`. Die Admin-Varianten sind dafür ungeeignet. Der Configurator vergibt keine zusätzlichen IAM-Rechte im Cluster-Projekt und gibt keine Worker-Zugangsdaten aus.

## Einrichtung durch den Betreiber

1. Setze auf der API `LZC_NAMESPACE_BINDING_IDS` als JSON-Liste eindeutiger UUIDs. Hinterlege je UUID ein KV-v2-Dokument unter `configurator/namespaces/<id>` im Secrets Manager des Betreibers. Starte die API-Instanzen nach Änderungen neu. Behalte alte Zuordnungen bis zum Rückbau. Das Dokument enthält genau diese Felder.
   - `id`, `workspace`, `apply` (ID des erfolgreichen Plattform-Apply), `project` (Cluster-Projekt-ID), `cluster` (Name), `region`, `area` (SNA-UUID oder null), `execution` (private oder hosted), `idp` (Wahrheitswert passend zum angewendeten STACKIT-IDP-Status).
   - `endpoint` (kanonischer HTTPS-Ursprung ohne abschließenden Schrägstrich), `ca` (SHA-256 der exakten CA-PEM-Datei) und `tokenHash` (SHA-256 eines eigenen zufälligen Worker-Tokens aus 64 kleinen Hexzeichen ohne Zeilenumbruch). Verwende kleine Hexzeichen für beide Prüfsummen. Prüfe Endpunkt und CA unabhängig.
2. Begrenze Lesen, Anlegen und Löschen für den dedizierten Kubernetes-Service-Account mit RBAC und Admission Policy auf verwaltete Namespaces. Begrenze Lesen und Anlegen von RoleBindings auf `lza-requester` mit einem verifizierten Benutzer und Bindung an `view`. Die Testrechte sind nur für das isolierte Labor vorgesehen. Schütze den Aussteller und begrenze ausgehenden Zugriff auf API und Cluster.
3. Starte [reconcile.mjs](reconcile.mjs) alle zwei Minuten in einem frischen Container. Binde `worker-token`, `ca.pem` und ein kurzlebiges `kube-token` unter `/run/secrets/lzc-namespace` schreibgeschützt ein. Setze `LZC_BINDING`, `LZC_ORIGIN` (HTTPS-Ursprung des Configurators), `KUBE_ORIGIN` und `LZC_EXECUTION`. [orders.yml](orders.yml) nutzt einen eigenen STACKIT-Git-Pool mit diesen Variablen und schreibgeschützt eingebundenem Skript. Dort dürfen nur vertrauenswürdige Workflows laufen. Für Public kann ein gehosteter Scheduler dasselbe Node-Programm starten. [run.sh](run.sh) startet alternativ Docker mit einer geprüften lokalen Image-ID in `LZC_IMAGE` und einer eingeschränkten Kubeconfig in `/etc/lza-orders/<id>/issuer` neben CA und Worker-Token. Es holt ein Token für `lza-automation/namespace-worker`. Zeitplanung, Aussteller und Einbindung der Dateien richtet der Betreiber ein.
4. Der Worker prüft sein Recht zum Anlegen von Namespaces, reserviert höchstens einen Auftrag für zwei Minuten und meldet die UID. Die API verschlüsselt die Bestelleridentität. Nach Fehlern ist ein weiterer Versuch nach einer Minute möglich. Bestehende Namespaces mit unbekannter UID werden nicht übernommen. Prüfe verlorene Rückmeldungen und Clusteränderungen vor einer manuellen Wiederherstellung.
5. Ein erfolgreicher Application-Destroy oder der Abschluss des Application-Rückbauschritts beauftragt das Entfernen des Namespace samt Inhalt. Der Plattformrückbau wartet auf die bestätigte Entfernung. Halte Worker, Cluster und Netzwerk bis dahin verfügbar. Prüfe den Namespace-Status zusätzlich zum Projektstatus.

Der [lokale Test](../cycle/README.de.md) mit `NAMESPACE_TEST=1` nutzt K3s und PostgreSQL mit simulierten Projektphasen. Er prüft beide Ausführungsvarianten. Gehostetes Deployment und STACKIT-IDP-Anmeldung erfordern eine separate Prüfung.
