# Privaten Kubernetes-Zugriff prüfen

[English](README.md) · [Runner](../README.de.md)

Der Kubernetes-Provider des geprüften Job-Images liest die ConfigMap
`default/kube-root-ca.crt`. Im Job gibt es nur Loopback. Ein Socket auf dem
Host leitet TLS an eine feste private IPv4-Adresse auf Port 443 weiter.
Der Provider prüft den API-Hostnamen und die CA des Clusters.

Verwende den Hostnamen und die CA aus dem SKE-Zugang sowie die über die SNA
erreichbare API-Adresse. Der lokale CONNECT-Proxy akzeptiert nur diesen
Hostnamen auf Port 443 und verbindet sich über einen fest zugeordneten Socket.
So erhält SKE den API-Hostnamen sowohl beim TLS-Aufbau als auch im HTTP-Header.
Eine Loopback-Adresse als Provider-Host kann trotz gültigem TLS zu HTTP 404 führen.

Neben RFC1918 akzeptiert die Installation Adressen aus `100.64.0.0/10` nur für
SKE-API-Namen der Form `api.<cluster>.<id>.s.ske.eu01.onstackit.cloud` oder
das entsprechende Format in EU02. Für die VM-Verwaltung gilt weiterhin RFC1918.
Bei fehlender PrivateCluster-Freischaltung die Freischaltung beantragen.
Der [Standalone-Test](../standalone/README.de.md) beschreibt den geprüften Ablauf.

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
