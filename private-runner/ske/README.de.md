# Privaten Kubernetes-Zugriff prüfen

[English](README.md) · [Runner](../README.de.md)

Der Kubernetes-Provider des geprüften Job-Images liest die ConfigMap
`default/kube-root-ca.crt`. Im Job gibt es nur Loopback. Ein Socket auf dem
Host leitet TLS an eine feste private IPv4-Adresse auf Port 443 weiter.
Der Provider prüft den API-Hostnamen und die CA des Clusters.

Der Test mit STACKIT Git und einer temporären Kubernetes-API auf der
Runner-VM war erfolgreich. Der Nachweis mit einem verwalteten SKE-Cluster
mit `access_scope = "SNA"` steht aus. Lehnt STACKIT PrivateCluster für das
Projekt ab, vor der Bereitstellung die Freischaltung beantragen. Der
Endpunkt bleibt privat.

## Eigener Testhost

1. Die [Voraussetzungen](../README.de.md) beachten. Ein privates Repository
   mit geschütztem Hauptbranch und ausschließlich vertrauenswürdigen Autoren
   verwenden. Den [Workflow](qualification.yml) unverändert unter
   `.forgejo/workflows/qualification.yml` ablegen und den vollständigen
   Commit-Hash festhalten.
2. Auf dem Administrationsrechner den Zielkontext prüfen und [rbac.yml](rbac.yml)
   im Testcluster anwenden. API-Adresse, TLS-Hostname und CA unabhängig
   prüfen. Nur die CA und dieses Verzeichnis auf die VM kopieren.
   Die administrative Kubeconfig bleibt auf dem Administrationsrechner.
3. Die Ausgabe von `kubectl -n default create token lza-private-probe --duration=15m`
   über eine geprüfte SSH-Verbindung an
   `sudo -n /opt/lza-install/ske/prepare.sh PRIVATE_IP TLS_HOSTNAME /pfad/ca.pem`
   übergeben. Eine einzelne PEM-CA verwenden. Das Token liegt im tmpfs des
   Hosts. Nach einem Neustart oder Ablauf bei ruhendem Runner wiederholen.
4. Bei der Runner-Installation `ske-read` als viertes Argument an
   `install.sh` anhängen. Das Profil erlaubt das Einbinden eines Verzeichnisses
   und verwendet das Label `lza-private-ske`. Jeder Job auf diesem Runner
   kann das temporäre Token lesen. Den Runner daher ausschließlich für das
   Testrepository registrieren.
5. Beim manuellen Start eine neue UUID als Auftrag angeben. Für den API-Test
   die folgende Konfiguration verwenden. Danach Jobs auslaufen lassen, die
   Registrierung entfernen, das Git-Token widerrufen, die Testrechte über
   das RBAC-Manifest löschen und den Testhost abbauen.

## Configurator-API

Standardmäßig deaktiviert. Ein auf das Testrepository beschränktes Git-Token
mit Lese- und Schreibrechten unter `/run/secrets/lzc-private-ske-git` im
API-Prozess bereitstellen. `LZC_PRIVATE_SKE_CHECK` enthält ein JSON-Objekt
mit `workspace` (Workspace-UUID), `host` (Hostname der Instanz), `repository`
(Eigentümer/Name), `repositoryId` (positive Ganzzahl) und `commit`
(vollständiger SHA). Die Testanbindung unterstützt einen Workspace je API-Installation.

Ein angemeldeter Platform Engineer dieses Workspace startet die Prüfung per
POST auf `/api/v1/plans/private-ske-check` mit Origin und CSRF-Header ohne
Body oder Queryparameter. Die API prüft das private Repository und die
Workflow-Prüfsumme, startet den Commit und gleicht Auftrags-UUID, Lauf,
Commit, Job und Runner-Label ab. Bei Zeitüberschreitung vor einer Wiederholung
das Ergebnis in Git prüfen. Die Prüfung ermöglicht keine Kunden-Pläne oder Applies.
