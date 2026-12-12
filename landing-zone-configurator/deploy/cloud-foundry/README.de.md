<a id="cf-application-release"></a>

# CF-Anwendungsrelease

[English](README.md) | [Deutsch](README.de.md)

`.github/workflows/configurator-release.yml` baut und testet die Anwendung,
paketiert Produktionsabhängigkeiten und die per Prüfsumme gepinnte Node-24.23.0-Linux-Runtime
und deployt dasselbe Archiv mit expliziten `cf`-CLI-Befehlen. Das CF-Node-Buildpack
bietet derzeit eine ältere Node-Version an; deshalb verwenden Anwendung und Runner das
finale Binary-/Image-Buildpack des Repositorys, gepinnt auf den exakt freigegebenen Release-
Commit. Seine CF-Einstiegspunkte liegen im Repository-Verzeichnis `bin`; die Finalisierung
verwendet die bereits paketierte Node-Runtime, keine von der Plattform gewählte Node-Version.
Die reine Migrationsanwendung behält `binary_buildpack`.
Bei einem Node-Upgrade Version und Prüfsumme gemeinsam aktualisieren. Der CF-Stack bleibt
plattformseitig gepflegt (`cflinuxfs4`).

<a id="manual-development-release-in-github"></a>

## UI und API auf Cloud Foundry

Der öffentliche Hostname bleibt gleich. Cloud Foundry leitet `/api`, `/auth` und `/healthz` an `landing-zone-configurator`. Die Hauptroute und `/ui-healthz` gehören zu `landing-zone-configurator-ui`. Das UI-Paket enthält den Browser-Build, einen Webserver für statische Dateien und die festgelegte Node-Laufzeit. Nur die API erhält die Einstellungen für Datenbank, Anmeldung, Mail und Runner. Sitzungen, Login-Callbacks und gestreamte Antworten verwenden die bestehende Adresse.

| Variable im Release-Environment | Dev-Standard | Prod-Standard |
| --- | ---: | ---: |
| `LZC_UI_MIN_INSTANCES` | 1 | 2 |
| `LZC_UI_MAX_INSTANCES` | 4 | 6 |
| `LZC_API_MIN_INSTANCES` | 1 | 3 |
| `LZC_API_MAX_INSTANCES` | 4 | 6 |

Die vier Werte lassen sich im GitHub-Environment `lzc-dev-release` bzw. `lzc-prod-release` setzen. Ein vollständiger Release-Lauf übernimmt beide Regeln. Minimum und Maximum sind positive ganze Zahlen. Das Maximum muss mindestens dem Minimum entsprechen. Produktion erfordert mindestens zwei Instanzen pro App. Die Quota für Organisation und Space muss beide Maxima sowie eine zusätzliche Instanz beim rollierenden Update abdecken. Der Runner-Pool behält seine eigene Größe.

Jede App nutzt eine eigene Instanz des STACKIT App AutoScaler im Anwendungs-Space. Ab zwei Minuten mit mindestens 70 % CPU-Auslastung kommt eine Instanz hinzu. Nach fünf Minuten unter 25 % entfällt eine Instanz. Ein Release übernimmt eine bereits innerhalb der Grenzen liegende Instanzzahl. Der Deployment-Zugang benötigt Zugriff auf den Serviceplan `autoscaler-free-plan`. [STACKIT App AutoScaler](https://docs.stackit.cloud/products/runtime/cloud-foundry/how-tos/use-the-app-autoscaler/)

**Erste Bereitstellung.** Einen vollständigen Lauf mit `ui_only=false` starten. Die Pipeline bereitet die API vor, führt Migrationen aus und prüft den Runner. Vor dem Wechsel der Hauptroute prüft sie die UI und ordnet die Pfade für die Anmeldung und die API dem Backend zu. Bei einem Fehler geben `cf routes`, der Status beider Apps und ihre Autoscaler-Bindungen Auskunft. Ein erneuter vollständiger Lauf setzt einen teilweise abgeschlossenen Wechsel fort.

Bei weiteren vollständigen Releases bereitet Cloud Foundry geänderte UI- und API-Pakete parallel zu Migrationen und Runner vor. Schlägt eine dieser Prüfungen fehl, startet die Aktivierung nicht. Zuerst wird die API aktiviert, danach wechselt die UI rollierend auf das vorbereitete Paket. Ein identisches UI-Paket benötigt kein Staging.

Die rollierende Aktivierung wartet auf alle benötigten Replikate. Ihr Zeitbudget richtet sich nach der eingestellten Mindestanzahl (15 Minuten je API-Replikat oder 3 Minuten je UI-Replikat plus 5 Minuten, mindestens 20 und höchstens 60 Minuten). Für die drei API-Replikate der Produktionsvorgabe gelten 50 Minuten. Erfolgreiche Deployments laufen sofort weiter; Start-Healthchecks, Readiness-Prüfungen und der Austausch eines Replikats nach dem anderen bleiben unverändert.

**Weitere Releases.** Für reine Browseränderungen `ui_only=true` wählen. Die Pipeline vergleicht den Release mit der letzten erfolgreich ausgerollten API-Revision. Zulässig sind Änderungen unter `app/apps/web/src/` sowie an den Release Notes. Artefaktprüfung und Freigabe der Umgebung gelten auch für die UI. API, Migrationen und Runner werden dabei nicht neu bereitgestellt. Ein vollständiger Lauf kann ein identisches, bereits laufendes UI-Paket übernehmen. Für einen Rollback einen früheren kompatiblen Release mit getrennter UI und API über den vollständigen Workflow ausrollen. Die Rückkehr zur alten Architektur erfordert, zuerst den Monolithen wiederherzustellen und danach die Hauptroute zurückzuschalten und von der UI zu entfernen.

## Manueller Entwicklungsrelease in GitHub

Kein Push oder Merge deployt den Configurator. Auf der **Actions**-Seite
des Repositorys **Configurator Release** und dann **Run workflow** auswählen:

1. Branch **main** auswählen.
2. **build_only** nicht anhaken (`false`).
3. **release_run_id** für einen neuen Release leer lassen.
4. **runner_pool_size** auf `1` für einen vorbereiteten Einmal-Runner in Dev oder
   auf `0` zum Deaktivieren/Abbauen des Pools setzen. Standard ist `0`; zulässig
   sind `0`–`4`. Jede Reserve benötigt zusätzlich zu aktiven Aufträgen 1 GiB RAM
   und ein Disk-Budget von 4 GiB.
5. **release_mode=skip** (Standard) wählen, wenn keine neue Assistant-Qualifikation
   nötig ist; **qualified** führt zusätzlich die wiederholte Live-Suite aus.
   Beide Modi bauen/testen dieselben Pakete und veröffentlichen den geschützten
   quellgebundenen Buildpack-Tag.
6. Wenn **deploy** auf Prüfung wartet, über **Review deployments** das
   Environment **lzc-dev-release** mit einem autorisierten Prüferkonto freigeben.
7. Auf den Erfolg des gesamten Laufs warten, einschließlich Runner-Isolation, Engine-Prüfungen,
   Datenbankmigrationen, Dienstverbindungen und Prüfungen der öffentlichen Route.
   Bei warmem Pool prüft der Release außerdem die einmalige Übernahme eines
   absichtlich nicht berechtigten Auftrags, entfernt diesen Runner und wartet auf
   dessen bereiten Ersatz. Es wird kein Kunden-Plan/-Apply ausgeführt. Eine
   fehlgeschlagene Pool-Prüfung lässt das Deployment scheitern; erhalten bleiben
   begrenzte Zeitmesswerte für Zuweisung, Übernahme und Ersatz, keine Rohlogs.

Ziel ist die bestehende Entwicklungsanwendung, keine Produktionsumgebung.
Die ausgewählte `main`-Revision bis zum Abschluss der Tag-Veröffentlichung unverändert lassen:
Ein überholter Branch-HEAD wird abgelehnt, statt stillschweigend eine andere
Revision zu deployen. Bei einem gewöhnlichen neuen Release weder Repository-Token-Rechte
erweitern noch Tags manuell erstellen.

Für „jetzt bauen, später deployen“ **skip** oder **qualified** wählen und
**build_only** anhaken. Beide Modi paketieren und veröffentlichen den geschützten
Tag; nur qualified führt Live-Assistant-Prüfungen aus. Später einen neuen manuellen
Lauf auf `main` mit demselben Modus starten, **build_only** nicht anhaken und
ursprüngliche numerische Build-Run-ID unter **release_run_id** eintragen. Exaktes
Artefakt ohne Qualifikation, Neubau oder historische Tag-Veröffentlichung deployen;
das Artefakt muss noch aufbewahrt sein.

Nach einem reinen Deployment-Fehler kann eine neue Promotion den erfolgreichen
Build mit skip oder qualified ebenso wiederverwenden. Nicht **Re-run jobs** verwenden: Release-Versuche
nach dem ersten werden abgelehnt. Vor einem weiteren Lauf den tatsächlichen Fehler prüfen;
Fehler bleiben erhalten, und der Workflow führt keine automatische Deployment-
Wiederholung durch. Historische Artefakte ohne Buildpack-Tag benötigen den unten beschriebenen
ausdrücklichen Operator-Backfill, keine Umgehung des Schutzes.

<a id="image-staging-and-caching"></a>

### Image-Staging und Caching

Deployment-Jobs erlauben 180 Minuten für die erste native Laufzeitwartung über
erhaltene Quellversionen hinweg. Jede neue unveränderliche Vorlage durchläuft
vor der Aktivierung ihre native Qualifikation. Spätere Deployments verwenden
diese nur erneut, wenn App, Droplet und Vorlagenidentität weiterhin passen.
Build-Zeitlimits und einzelne Qualifikationsprüfungen bleiben unverändert. Ein
erneuter Deployment-Lauf verwendet den erfolgreichen unveränderlichen Build
über `release_run_id`; dafür ist kein weiterer Anwendungsbuild erforderlich.

Hosted-Archive lassen ausschließlich das gepinnte `firewall-image.qcow2` aus; lokale Runner-
Archive bleiben eigenständig vollständig. CI qualifiziert zunächst das vollständige imagegestützte Paket,
extrahiert dann beide schlanken Archive, stellt das Image über den tatsächlichen Buildpack-
Einstiegspunkt wieder her und prüft bytegenaue Runner-Gleichheit sowie dieselbe Paketidentität.
Jedes komprimierte CF-Archiv muss kleiner als 384 MiB sein. Das Release-Archiv
speichert die byteweise geprüfte, identische Node-Datei der API und ihrer
Runner-Prüfkopie nur einmal über einen Tar-Hardlink. Beim Entpacken entstehen
beide Pfade mit unveränderten ausführbaren Bytes. Nach der Prüfung
macht die Bereinigung nur Verzeichnisse im temporären Staging-Baum beschreibbar
und folgt keinen Symlinks. Das ursprüngliche Runner-/Provider-Verzeichnis bleibt
unverändert.
Auch die abschließende Deployment-Bereinigung bereitet ausschließlich Verzeichnisse
im privaten Arbeitsbaum einschließlich der Laufzeit-Donoren vor. Gemeinsam genutzte
ausführbare Dateien behalten Bytes und Rechte. Private Eingaben werden auch bei
einem Fehler beim Entfernen der privilegierten Migrations-App gelöscht; dieser
Fehler lässt den Job weiterhin fehlschlagen.

`prepare-release.mjs` bindet `LZC_IMAGE_BUILDPACK` an
`lzc-image-buildpack-<approved-source-sha>`, auch bei Promotion.
Der Git-Buildpack-Loader von CF verwendet `git clone -b`; eine reine Commit-SHA ist deshalb
keine unterstützte Referenz. Nach Qualifizierung/Build erstellt der isolierte
Job `publish_buildpack` des manuellen Release-Workflows den Lightweight-Tag am freigegebenen
Commit, solange dieser noch HEAD des gewählten Branches ist, auch in
`build_only=true`-Läufen. Er prüft zunächst
den aktiven Schutz und verwendet einen bestehenden Tag nur wieder, wenn dieser
exakt auf diesen Commit auflöst. Er aktualisiert oder löscht niemals einen Tag.
Das aktive Repository-Regelwerk **Protect LZC buildpack
tags** verbietet Updates und Löschung in diesem Namensraum, ohne Bypass-Akteure.
Das nur lesende Deployment-Gate prüft den exakt aufgelösten Commit und den aktiven
Namensraum-/Regelschutz vor dem Lesen von Deployment-Zugangsdaten. Nur der
Veröffentlichungsjob hat `contents: write`; er hat kein Cloud-Environment und keine Cloud-
Zugangsdaten und führt Helfer aus dem manuell ausgewählten Workflow-Quellstand aus,
nicht aus dem Quellstand des promovierten Artefakts. Der Deployment-Job behält `contents: read`
und die geschützte Freigabe für `lzc-dev-release`.
Promotion überspringt den schreibfähigen Veröffentlichungsjob und verlangt den
bestehenden exakten geschützten Tag des Builds. Dem normalen `GITHUB_TOKEN` kann kein
`workflows: write` gewährt werden, das GitHub zum Erstellen von Tags an historischen Commits verlangen kann;
umfangreichere Repository-Standardrechte lösen diese Einschränkung nicht.
Historische qualifizierte Artefakte ohne Tag benötigen einen ausdrücklich autorisierten
Operator-Backfill: zuerst ihren Quellstand mit `release-artifact.mjs source` validieren,
dann `buildpack-source.mjs publish` mit exakt der zurückgegebenen Revision und
Operator-Authentifizierung ausführen. Den Operator-Token niemals in CI hinterlegen oder den Tag-
Schutz deaktivieren. Ein Tag-Backfill führt kein Deployment durch.
Ältere Binary-Buildpack-Artefakte überspringen Tag-Veröffentlichung und -Prüfung.
Die privaten App-/Runner-Variablendateien
stellen diese URI ihren Manifesten bereit. Beim Staging liest das finale Buildpack
den kompilierten Image-Pin und die validierten Runner-Metadaten, lädt das öffentliche Image
direkt aus STACKIT Object Storage und prüft die vollständige SHA-256. Sein privater,
digestbasierter Staging-Download wird bei jeder Verwendung geprüft; fehlerhafte Bytes, Links oder
Capability-Abweichungen lassen das Staging scheitern. Ein Cache-Miss lädt in eine eindeutige temporäre
Datei, prüft diese und veröffentlicht sie atomar. Es sind keine Tenant-Zugangsdaten beteiligt.
Der geprüfte Download wird atomar in die Anwendung verschoben, nicht kopiert oder
als zweites großes Build-Artefakt aufbewahrt. Eine gewöhnliche Kopie erschöpfte das Staging-
Dateisystem bei der Droplet-Komprimierung; ein Hardlink ließ diese durchlaufen, aber das
zusätzliche CF-Build-Cache-Archiv erschöpfte es weiterhin. Das unveränderliche Droplet ist der
dauerhafte Image-Cache. Ein neues Staging lädt das Image einmal; Jobs tun dies nie.
Dateisystemübergreifende Verschiebungen scheitern ausdrücklich, statt das Image stillschweigend zu duplizieren.
CI prüft für beide Hosted-Archive dasselbe Gerät/dieselbe Inode und das Entfernen der temporären Quelle.
Lokale Paketierung behält ihren Digest-Cache und unabhängige Kopien.

Das finalisierte Droplet enthält die gewöhnliche Image-Datei an ihrem ursprünglichen nativen
Pfad. Runtime-Einstiegspunkte und Jobs laden keine Images herunter. CF speichert das Droplet
und verwaltet seine Verteilung/seinen Cache auf Ausführungszellen; eine kalte Zelle kann
dieses Droplet intern abrufen. Im Buildpack-Cache pro App wird kein redundantes großes Image
aufbewahrt, und kein veränderlicher Tenant-Workspace wird geteilt. Die Inspektionskopie der API
wird identisch finalisiert. Die Migration inspiziert den Runner nicht und führt ihn nicht aus
und stellt deshalb ihr ungenutztes Inspektionsimage nicht wieder her.

Dies vermeidet den beobachteten CF-API-Uploadfehler: HTTP 502 nach 900 Sekunden bei
601.91 von 926.12 MiB, ohne die Image-Prüfung abzuschwächen, veränderliche Job-Dateien
zu teilen oder ein konfiguriertes höheres Uploadlimit zu behaupten.
API-Paket-Uploads verwenden Cloud Foundrys Resource Matching für große,
unveränderte Runtime-Dateien. Der SHA-1-/Größenabgleich des Caches optimiert nur
den Transport: Nach dem Upload lädt CI das vollständig zusammengesetzte Paket
zurück und prüft jede Datei gegen ihr ursprüngliches SHA-256-Inventar, einschließlich
Symlinks und ausführbarer Dateirechte. Kleine Anwendungsdateien werden immer
übertragen. Das CF-Bearer-Token wird niemals an den signierten Object-Storage-Download
weitergereicht. Fehlende Cache-Dateien, veränderte Inhalte oder unvollständige Pakete
verhindern Staging und Aktivierung. Historische Runtimes bleiben vollständig erhalten,
ohne einen vollständigen Upload über die Gateway-Zeitgrenze hinaus zu wiederholen.

Der geprüfte Delta-Upload verwendet eine größenabhängige Frist von 15–30 Minuten:
64 KiB/s zuzüglich Vorbereitung innerhalb dieser Obergrenze. Fortschrittsmeldungen
enthalten ausschließlich Byte-Zähler und vergangene/verfügbare Sekunden. Socket-Zeitlimits,
Byte-Grenzen, Redirect-Beschränkungen und die vollständige SHA-256-Prüfung des
zusammengesetzten Pakets bleiben verbindlich. Ein fehlgeschlagener Upload kann
keine Anwendung stagen oder aktivieren.

Die Web-/API-App verwendet die Plattformgrenzen von 6144 MiB Festplatte und
300 Sekunden Readiness-Frist. Historische Laufzeitidentitäten bleiben vollständig erhalten.
Die Wiederherstellung teilt reguläre Dateien nur, wenn SHA-256-Inhalt sowie
Ausführungs- und Leserechte mit dem aktuellen qualifizierten Paket übereinstimmen;
schreibgeschützte Quelldateien bleiben schreibgeschützt. Öffentliche Firewall-Images
mit derselben geprüften SHA-256 teilen ebenfalls eine Datei. Unterschiedliche
Inhalte bleiben getrennt. Jedes vollständig wiederhergestellte Paket besteht
weiterhin seine ursprüngliche Fingerprint-Prüfung, bevor es Aufträge bearbeitet.
Archive weisen Links weiterhin ab; nur die interne geprüfte Wiederherstellung
erzeugt gemeinsam genutzte reguläre Dateien. Kunden-State, Zugangsdaten und
Arbeitsverzeichnisse von Aufträgen sind von dieser Teilung ausgeschlossen.
Das Runner-Template mit null Instanzen verwendet
6144 MiB: Sein 4096-MiB-Staging-Dateisystem lief bei der gzip-Droplet-Komprimierung voll.
Dies ist Staging-Kapazität; isolierte Jobs, Validierungstasks und warme Runner-Prozesse
behalten ausdrücklich ihr 4096-MiB-Laufzeitbudget. Das Template betreibt keine dauerhaften
Instanzen; das gemessene native Laufzeitbudget bleibt unverändert.
Scheitert Runner-Staging, meldet der Release zusätzlich Status und Fehler des neuesten V3-Builds
sowie aktuelle Runner-Logs, weiterhin auf den isolierten Runner-Space begrenzt.
Runner- und Web-/API-Diagnosen lesen beide das mit dem fehlgeschlagenen Build verknüpfte Droplet,
nicht das aktuelle (möglicherweise noch gesunde) Droplet der Anwendung, und melden dessen
Status, Fehler und Zeitstempel. Ein generischer Build-`StagingError` kann den spezifischeren
Droplet-Fehler `StagingTimeExpired` verdecken, selbst nachdem der Lifecycle mit null endet
und einen abgeschlossenen Droplet-Upload protokolliert. Eine vorhergehende Meldung über fehlendes Buildpack-`config.yml`
ist allein kein Fehlernachweis: Der Lifecycle meldet sie ohne
zu scheitern, und auch erfolgreiche Releases haben sie ausgegeben. Build- und
Droplet-Status vor Buildpack-Codeänderungen oder Wiederholungen prüfen. `CF_STAGING_TIMEOUT`
steuert nur die Wartezeit der CLI; es verlängert keinen plattformseitigen Timeout.
Lässt die Plattform das Staging-Ergebnis ablaufen, Build-/Droplet-Kennungen
und Zeitstempel für die Untersuchung durch Operator/Provider aufbewahren. Image-
Prüfung nicht abschwächen, geschützte Quell-Tags nicht umhängen und keine automatischen Deployment-Wiederholungen ergänzen.
So bleiben Lifecycle-/Cache-Uploadfehler von der Buildpack-Image-Prüfung unterscheidbar.
Fehlgeschlagenes Web-Staging meldet nur Staging-Logeinträge (`STG`),
niemals Router-/Callback-Logs, die OAuth-Codes enthalten könnten, sowie V3-Staging-Limits.

`manifest.yml` verwaltet Anwendung, Route, Prozessgröße, Health Check und Backend-
Umgebungsbindungen. OpenTofu verwaltet CF-Org/-Space/-Rollen und Backend-Dienste;
es verwaltet nicht zusätzlich die Anwendung. Der Plan-Runner wird separat in `lzc-dev-runners/plans` ohne Anwendungs-Service-Bindungen gestaged.

Das geschützte Environment `lzc-dev-release` enthält Workload-S3-Zugangsdaten und
Plattform-/Runtime-State-Schlüssel. Dem Release-Workflow wird kein Projekt-Service-Account-Schlüssel
übergeben. `tofu output -json` schreibt private Dateien; `prepare-release.mjs`
extrahiert nur ausdrücklich erlaubte Backend-Variablen und maskiert sie. `cf push`
verwendet eine private Variablendatei und `--redact-env`; weder Zugangsdaten noch entschlüsselte
States sind im Anwendungsartefakt enthalten. Die App erhält nur ihre eigenen
PostgreSQL-/Secrets-Zugangsdaten, den Operator-Model-Serving-Token und die GitHub-
App-OAuth-Client-Zugangsdaten. Der Benutzer hat deren Übertragung nach
`lzc-dev-release` und in CF-Backend-Variablen am 2026-09-30 ausdrücklich freigegeben. `LZC_AUTH_ENABLED=true`
aktiviert die Anmeldung; das Client-Secret gelangt niemals in den Frontend-Build.

STACKIT wird zur primären Anmeldung, wenn das geschützte Environment sowohl
`LZC_STACKIT_DEVICE_ENABLED=true` als auch `LZC_AUTH_ENABLED=true` setzt. Der ältere
Name `DEVICE_ENABLED` ist ein Provider-Schalter, kein Selektor der Authentifizierungsmethode.
Lokaler und Hosted-Start verwenden dieselbe Implementierung `configuredStackitFlow`.
Das geschützte Environment liefert die explizite PKCE-Konfiguration:

| Variable | Hosted-Konfiguration |
| --- | --- |
| `LZC_STACKIT_AUTH_FLOW` | `authorization-code` |
| `LZC_STACKIT_CLIENT_ID` | Registrierter öffentlicher Web-Client mit PKCE-Unterstützung |
| `LZC_STACKIT_REDIRECT_URI` | Öffentlicher Origin gefolgt von `/auth/stackit/callback` |

`LZC_ASSISTANT_ENABLED=true` im geschützten Environment setzen, um den
authentifizierten Assistant und die Template-Beratung in der Hosted-API zu aktivieren. Workflow,
Release-Vorbereitung und Manifest reichen dieses Opt-in an CF weiter; standardmäßig bleibt es deaktiviert,
und die Release-Vorbereitung lehnt die Aktivierung ohne Authentifizierung ab.
Der bestehende Runtime-Model-Serving-Token bleibt ausschließlich im Backend.

Sowohl den Anmelde- als auch den HTTPS-Callback `/auth/stackit/proof-callback` bei diesem
Client registrieren. Die Callbacks müssen zum konfigurierten `LZC_PUBLIC_ORIGIN` gehören; Query-
Strings, Fragmente und eingebettete Zugangsdaten werden abgelehnt. Es gibt keinen stillen
Fallback auf Device Flow. `LZC_STACKIT_CLI_CLIENT_APPROVED` erlaubt nur ausdrücklich
die lokale Wiederverwendung des CLI-Clients: Dieser Client bleibt auf Loopback-Anwendungen
und seine registrierten localhost-Ports begrenzt. Ein Hosted-Web-Client benötigt keine CLI-Freigabe.
Der lokale Entwicklungshelfer liefert Loopback-Defaults und ein Callback-Relay;
er wählt keine andere PKCE-Implementierung.

Der erfolgreiche Provider-Wechsel am 2026-10-07 verwendete Device Flow und qualifizierte
deshalb Hosted-PKCE nicht. Ein registrierter Web-Client und beide HTTPS-Callbacks sind
vor dem Deployment dieser Version erforderlich. Die Release-Vorbereitung validiert die tatsächliche
Konfiguration des kompilierten Artefakts vor dem ersten CF-Staging, und die Prüfungen öffentlicher Routen
verlangen neben dem primären Provider auch `stackitFlow: "authorization-code"`.
GitHub bleibt eine optionale Repository-Verbindung. GitHub-Zugangsdaten sind im
STACKIT-Modus optional, müssen bei aktiviertem Repository-Zugriff aber als vollständiges Paar
konfiguriert sein. Alle fehlenden versionierten Migrationen laufen vor dem Start der neuen Anwendung.
Bestehende GitHub-Benutzer vor dem Wechsel ihrer Anmeldung über eine gültige Session binden;
es gibt keine automatische Kontenzusammenführung per E-Mail.

Für diesen Entwicklungsmeilenstein ist die CF-Deployment-Identität weiterhin der bestehende
Org-Manager mit expliziter Space-Developer-Mitgliedschaft, und der Release liest Plattform-
State. Ein dedizierter, auf den Space begrenzter Deployer und enger begrenzte State-/Credential-Veröffentlichung
sind vor Produktion erforderlich. CF-Umgebungsvariablen sind für autorisierte
Space-Developer sichtbar; diese Rollen einschränken und auditieren. Nicht authentifizierte
Anfragen an geschützte API-Routen bleiben abgewiesen. Die GitHub-Anmeldung verwendet serverseitige
opake Sessions; siehe [Anmeldearchitektur und Abnahme](../../docs/github-login.de.md).

Nach dem Push führt ein CF-Task PostgreSQL-Authentifizierung, eine Abfrage mit geprüftem TLS
und Secrets-Manager-Authentifizierung sowie ein GET auf den reservierten Operator-Probe-Pfad
`configurator/connectivity-probe` durch. Anonymer Zugriff muss abgewiesen werden; authentifizierter
Zugriff darf für den fehlenden Schlüssel 404 liefern. Es werden keine Tenant-Secrets gelesen oder geschrieben.
Bei aktivierter Anmeldung schreibt und liest der Task zusätzlich einen
zufälligen Probe-Schlüssel, löscht ihn dauerhaft und prüft anschließend seine Abwesenheit. Die Runtime-Identität hat ausdrücklich
genehmigten Schreibzugriff auf die dedizierte Configurator-Secrets-Manager-Instanz. Diagnoselogs zeigen nur
Dienstnamen, Ergebnis und bereinigte Fehlerkategorien. Der Task widerruft seinen Vault-
Token. Ein Health Check allein beweist keine Dienstkonnektivität.

Alle Mutationen teilen `configurator-lzc-dev-mutation` mit Infrastruktur-Workflows.
Feature-Branch-Releases benötigen Environment-Freigabe. Eine überholte Branch-Revision
wird für einen neuen Build abgelehnt; eine explizite Promotion verwendet die exakte Quellrevision
des ausgewählten qualifizierten Builds, selbst wenn der Branch fortgeschritten ist. GitHub-Concurrency ist nicht FIFO: Neuere wartende Läufe
können ältere wartende Läufe ersetzen. Lokale Applies oder Pushes niemals parallel ausführen.

Der initiale Einzelinstanz-`cf push` kann den Dienst kurz unterbrechen. Rolling
Releases bleiben ein nachfolgender Meilenstein. Versionierte SQL-Migrationen laufen vor dem Web-
Release in `landing-zone-configurator-migrate`, einer separaten Task-only-App ohne
Route. Nur diese kurzlebige App erhält die Datenbank-Owner-Zugangsdaten; sie wird
nach der Migration und bei Fehlern gelöscht. Migrationsprüfsummen und ein Advisory Lock
sichern wiederholte Ausführung ab. Die Web-App verwendet ihre eingeschränkte Runtime-Rolle und RLS.
Das Migrationspaket wird auf dem Deployment-Runner aus dem per Prüfsumme verifizierten
unveränderlichen Release abgeleitet. Es enthält nur die gepinnte Node-Binärdatei samt
Lizenz, den Migrationseinstieg, Datenbankkonfiguration/Migrations-/Fehlerhilfen, das
vollständige SQL-Verzeichnis und die installierten `pg`-Abhängigkeiten. Es findet keine
neue Abhängigkeitsauflösung statt. Web-Assets, weitere API-Abhängigkeiten, Provider und
Inspektions-Images sind ausgeschlossen. Der Task behält seine Limits von 128 MB
Speicher und 4096 MB Festplatte; Letzteres ist eine Obergrenze und kein Grund, das
vollständige Web-/Inspektionspaket hochzuladen.

Browser-Abnahme und native Vertragsprüfungen/Runner-Paketierung laufen nach dem
normalen Anwendungs-Build parallel. Beide müssen erfolgreich sein, bevor das
Release-Archiv zusammengestellt wird. Bei der Bereitstellung laufen Runner-Staging
und -Validierung, der kleine Migrationstask und Web/API-Staging parallel; Runner- und
Migrationsidentität verwenden getrennte CF-Homes. Der Anwendungszweig verwendet eine
private Kopie mit deaktivierter Ausführung und ohne Runner-Bindung. `cf push --no-start`
lädt hoch und wendet das Manifest an; `cf stage-package` erstellt aus dem exakt
bestimmten bereiten Paket ein Droplet, ohne es zuzuweisen oder einen neuen
Anwendungsprozess zu starten. Bestehende Prozesse behalten ihre bisherige Umgebung.
Erst nach Erfolg aller drei Zweige wendet die Aktivierung die vollständige Runner-Bindung
an, prüft die protokollierte Paket-/Build-/Droplet-Zuordnung, stoppt die alte App,
weist das neue Droplet zu und startet es. Es bleibt eine Bereitstellung mit einer
Instanz und kurzer Aktivierungsunterbrechung, kein Rolling Release. Ein fehlgeschlagener
Zweig beendet die übrigen und verhindert die Aktivierung; die privilegierte Migrations-App
wird bei Erfolg und Fehler gelöscht, ergänzt durch Workflow-Bereinigung bei Abbruch.
Die Laufzeiten der Zweige werden protokolliert.

Ältere qualifizierte Artefakte, deren exakte Quelle die neuen Skripte noch nicht enthält,
behalten bei einer Promotion den bisherigen sequenziellen Ablauf. Das Artefakt wird
weder neu gebaut noch stillschweigend mit einem anderen Quellbaum ausgeführt.

Alle Komponenten gehören weiterhin zu einem quellgebundenen Release. Ein älterer
Runner wird nicht wiederverwendet; Promotion, Qualifikation, Prüfsummen und Freigaben
bleiben erhalten. Getrennte Komponenten-Releases verfolgt
[Issue #167](https://github.com/stackitcloud/stackit-landing-zone/issues/167).
Die nachfolgenden Tasks für Netzwerk, Dienstverbindung und Runner-Isolation
entpacken dieses Droplet ebenfalls und verwenden dieselbe Festplattenquota von 4096 MB.
Diagnosen des Migrationstasks melden nur Release-Run-ID, Verbindungs-/Migrations-
phase, Migrationsdateiname und eine erlaubte Fehlerkategorie oder SQLSTATE.
Der Release filtert Task-Logs vor der Bereinigung; rohes SQL, Zeilenwerte, Zugangsdaten
und nicht zugehörige CF-/Router-Logzeilen werden niemals nach CI exportiert.
Das Web-Manifest verwendet den registrierten suffixfreien Dev-Origin. Nach erfolgreichen kanonischen
Routenprüfungen entfernt der Release die historische Route mit Suffix von dieser App,
falls sie noch gebunden ist. Er löscht weder die gemeinsame Domain noch Routen anderer Apps.
Kunden-Pläne und ausdrücklich bestätigte Saved-Plan-Applies/Destroy verwenden kurzlebige
Runner-Tasks. Application-Drift ist schreibgeschützt. Hosted-Ausführung benötigt zusätzlich
`LZC_EXECUTION_ENABLED=true`, `LZC_APPLICATION_EXECUTION_ENABLED=true` und das
geschützte Environment-Secret `LZC_DEPLOYMENT_ARTIFACT_KEY` (kanonisches Base64 von
32 Zufallsbytes). Diesen Schlüssel über Releases hinweg beibehalten; niemals zur Reparatur eines Jobs ersetzen.
Der Release bindet die Ausführung an das exakt gestagte Droplet und paketiert dieselben
OpenTofu-/Provider-/Quellbytes in der API zur backendfreien Saved-Plan-Inspektion.
Nur der isolierte Runner erhält Job-Zugangsdaten. Der API-Inspektionsunterprozess
hat eine minimale Umgebung ohne Datenbank-, Vault- oder Cloud-Zugangsdaten. Die API
verwendet für diese Inspektion 1024 MiB Speicher und 4096 MiB Festplatte; der Release validiert
beide nativen Roots und prüft beide Broker-Namensräume mit ungültigen Tickets.
Alte Pläne werden nach einem Droplet-Wechsel nicht neu gebunden. Siehe [Plan-Ausführung](../../docs/plan-execution.de.md).

Beim erneuten Paketieren verzeichnet jedes Archiv unveränderte öffentliche Dateien
in einem prüfsummengeschützten Manifest, statt ihren Inhalt mehrfach mitzuführen.
Die API prüft Größe, Berechtigungen und SHA-256 im aktuellen Inspektionspaket,
bevor sie eine Datei gemeinsam verwendet; abweichende historische Bytes bleiben
im Archiv. Jeder Release rekonstruiert und prüft das vollständige Originalpaket
und richtet dessen Transport danach am neuen aktuellen Paket aus. Fehlende oder
abweichende Quelldateien verhindern die Betriebsbereitschaft. Pfade, Dateitypen
und die entpackte Gesamtgröße werden vor der Extraktion geprüft. Kunden-States,
Zugangsdaten und Job-Verzeichnisse sind von dieser gemeinsamen Nutzung ausgeschlossen.
Dies reduziert das Wachstum komprimierter CF-Droplets über mehrere Releases,
ohne historische Laufzeiten zu entfernen.

Der Download des bisherigen CF-App-Pakets für die Runtime-Übernahme hat ein
Gesamtzeitlimit von 30 Minuten und ein Stillstandslimit von 60 Sekunden. Bis zu
drei Versuche sind ausschließlich bei Netzwerkfehlern möglich; jeder fordert
eine neue, geprüfte Download-URL an. SHA-256, erlaubte HTTPS-Ziele und das
8-GiB-Downloadlimit bleiben verbindlich. Das CI-Protokoll zeigt Phasen und
Byte-Fortschritt, niemals signierte URLs oder Zugangsdaten.

Dev und Prod erstellen diese Archive, bevor die Providerprogramme für den kompakten Transport
aus dem aktuellen API-Inspektionspaket entfernt werden. Die vollständigen Dateien
müssen noch als geprüfte Quelle vorhanden sein. Erst danach wird der API-Transport
kompaktiert; das Staging stellt die exakt qualifizierten Providerbytes wieder her.
Der unabhängige Runner-Transport behält seine vorherige vollständige Prüfsumme
und seinen bisherigen Kompaktierungsschritt.

Der kompakte Providertransport beider Umgebungen enthält Gzip-Dateien der
bereits qualifizierten Programme. Durch dateibasierte CF-Uploads ausgelassene
Zielverzeichnisse werden einzeln angelegt; vorhandene Symlinks werden abgelehnt.
Das Staging stellt daraus lokal exakt dieselben
Bytes wieder her, auch bei selbst gebauten Providern und Dateinamen ohne Version.
Provider-Binärdateien werden nicht erneut aus einer Registry geladen. Der Deskriptor
bindet Pfad, Dateimodus, Größe, Programm-SHA-256 und SHA-256 der komprimierten Datei.
Veränderte Nutzdaten, unsichere Pfade, Symlinks, zu große Ausgaben und vorhandene
Zieldateien werden abgelehnt. Große Nutzdateien können bei ansonsten unveränderten
Deployments den Ressourcenabgleich von Cloud Foundry nutzen. Prod kompaktiert
den Runner- und API-Transport erst nach erfolgreicher Sicherheitszulassung der
historischen Laufzeiten. Veröffentlichte Archive, ihre Prüfsummen und die
Runner-Template-Identität bleiben unverändert; das fest gebundene Buildpack stellt
die qualifizierten Programme wieder her. Der Ausweichweg über
das vollständige geprüfte Paket bleibt erhalten; Integritätsprüfungen entfallen nicht.

Prod normalisiert die Nutzdateien mit der im geprüften Paket enthaltenen Python-/zlib-
Laufzeit. Betreiber-Vorbereitung und CI verwenden damit dieselbe Komprimierung.
Der Deskriptor behält Programmprüfsumme, Größe und Dateimodus bei und bindet die
normalisierten komprimierten Bytes. Unterschiedlich codierte gültige Gzip-Dateien
werden zu demselben Transport normalisiert; das ursprüngliche Buildpack prüft die
wiederhergestellten Programme weiterhin.


Historische Inspektionspakete lassen ihr Firewall-Image nach Prüfung der ursprünglichen
Prüfsumme beim CF-Upload aus und werden für Upload und Staging als komprimierte,
prüfsummengeschützte Archive gespeichert. Bevor die API Aufträge annimmt, entpackt
sie jedes Archiv sicher mit der qualifizierten aktuellen Python-Laufzeit, stellt jedes
historische Image anhand der erfassten öffentlichen STACKIT-Object-Storage-URL und
Prüfsumme wieder her und prüft danach die vollständige ursprüngliche
Inspektionsidentität. Historische Images fehlen im gestagten Droplet, damit das Staging
innerhalb des Festplattenlimits bleibt. Die qualifizierten Ausführungs-Templates
enthalten weiterhin ihr vollständiges Image. Ein fehlgeschlagener Download oder eine
falsche Prüfsumme verhindert die Betriebsbereitschaft der neuen API. Bestehende
Deployments behalten ihre Laufzeit. Folgereleases entpacken die Archive und stellen
ausgelassene Images zur Prüfung wieder her. Anschließend werden die geprüften Pakete
wieder komprimiert und die Images beim Upload erneut ausgelassen. Die Aufbewahrung ist durch die
dokumentierte Paketanzahl und den verfügbaren Festplattenplatz begrenzt; Betreiber
prüfen aktive Deployments, bevor sie eine Laufzeit entfernen.

<a id="dev-activation-prerequisite-updated-2026-10-14"></a>

### Voraussetzung für Dev-Aktivierung (aktualisiert 2026-10-14)

Der einzige Ziel-Origin ist
`https://lzc-dev-configurator.apps.01.cf.eu01.stackit.cloud`, ohne Suffix.
Das Client-Team bestätigte, dass der öffentliche Web-Client jetzt in STACKIT
Production registriert ist; die erste Registrierung erfolgte irrtümlich in QA. Der Client verwendet
JWT-Access-Tokens, Response-Typ `code`, Authorization-Code- und Refresh-Token-
Grants, verpflichtendes PKCE und die Scopes `openid`, `email`, `offline_access`. Bestätigte
Audiences sind `api://StackitApp` und `api.stackit.cloud`. Die Anwendung verwendet bereits
den Production-Issuer `https://accounts.stackit.cloud`, PKCE/S256 und einen
Tokenaustausch ohne Secret. Das automatisch erzeugte Client-Secret ist nicht
erforderlich und darf nicht zur STACKIT-Anmeldekonfiguration hinzugefügt werden.

Die öffentliche `LZC_STACKIT_CLIENT_ID` wurde mit Benutzerfreigabe am
2026-10-14 zu `lzc-dev-release` hinzugefügt und durch Rücklesen der Variable geprüft. Es wurde kein STACKIT-Client-Secret
übertragen und kein Deployment ausgelöst. Die Registrierungsbestätigung
qualifiziert keine Hosted-Anmeldung:
Beide exakten Callbacks und die Organisationszugriffsprüfung benötigen noch einen Ende-zu-Ende-
Test. Keine zweite Client-Anfrage ist erforderlich.
Die bestehende Route mit Suffix wurde nur als schreibgeschützte Baseline geprüft,
nicht als Deployment-Ziel ausgewählt. Release-Route, Public Origin und Callbacks
verwenden alle den suffixfreien Origin.

Vor Promotion in `lzc-dev-release` `LZC_STACKIT_AUTH_FLOW=authorization-code`, die provisionierte
öffentliche `LZC_STACKIT_CLIENT_ID`,
`LZC_STACKIT_REDIRECT_URI=https://lzc-dev-configurator.apps.01.cf.eu01.stackit.cloud/auth/stackit/callback`
und `LZC_STACKIT_CLI_CLIENT_APPROVED=false` setzen. Der angeforderte
PKCE-/S256-Client benötigt beide HTTPS-Callbacks, `/auth/stackit/callback` und
`/auth/stackit/proof-callback`. Der CLI-Client kann nicht für einen öffentlichen
Callback wiederverwendet werden. Es findet kein Device-Flow- oder GitHub-Fallback statt.
Der Benutzer hat Commit/Push/Dev-Deployment freigegeben, aber keine zusätzlichen Datenbank-
Backups gewünscht und verlässt sich auf geplante STACKIT-Backups. Kunden-Plan/Apply/Destroy bleiben
separate ausdrückliche Operationen, kein Bestandteil der Anwendungsrelease-Validierung.

Rohe CF-Logs werden nicht nach CI exportiert, da Router-URLs OAuth-Codes enthalten können.
Task-Status, bereinigte Diagnosen und öffentliche Health Checks liefern Release-Nachweise.

<a id="immutable-release-and-promotion"></a>

Der Dev-Deployment-Job hat insgesamt 45 Minuten für Runner-Staging,
Datenbankmigrationen, App-Staging und die Prüfung kalter und vorgehaltener Runner.
Die Fristen einzelner Schritte gelten weiterhin. Die native Eingabeabdeckung
läuft bei PR-Prüfungen und Release-Builds mit `go test -count=1 ./...`, damit sie
den aktuellen Accelerator-Quellstand prüft und kein zwischengespeichertes
Testergebnis übernimmt.

Schlägt die Browserprüfung eines Release-Builds fehl, werden ihre synthetischen
Screenshots, Traces und Fehlerkontexte sieben Tage lang als
`configurator-release-ui-failure-<run-id>` aufbewahrt. Das eng begrenzte Artefakt
enthält nicht den übrigen `.local`-Inhalt; ein fehlgeschlagener Build kann weiterhin
weder veröffentlichen noch deployen. Navigationstests warten auf das gerenderte
Ziel; Datenbank-Wiederherstellungstests schließen vor einem exakt erwarteten
Neuabruf den separaten lokalen Login-Checkpoint ausdrücklich aus.


### Dev-Release ohne Live-Qualifikation des Assistant

**Configurator Release** auf **main** verwenden. **release_mode=skip** (Standard)
wählen, wenn keine neue Live-Qualifikation des Assistant nötig ist; **qualified**
führt die vollständige wiederholte Live-Suite aus. Änderungen an Assistant-Fakten/
-Fähigkeiten benötigen weiterhin quellgebundene Qualifikation gemäß Beitragsanleitung.
Überspringen behauptet keine Qualifikation und entfernt keine fehlgeschlagenen
Nachweise.

Für Dev mit anschließendem Prod **build_only=false** und **release_run_id** leer
lassen, Dev-**runner_pool_size** wählen (beispielsweise `2`). Build, Datenbank-/
Browser-/native Prüfungen und geschützte Buildpack-Veröffentlichung laufen einmal,
danach das manuell freigegebene **lzc-dev-release**-Deployment. Die Assistant-
Laufzeiteinstellung bleibt in beiden Modi erhalten. Kein Kunden-Infrastruktur-
Apply wird dadurch autorisiert.

Nach Erfolg des **gesamten Laufs** dessen numerische Run-ID in **Configurator
Production Release** auf derselben `main`-Revision verwenden: **publish=true**,
kuratierter Versionstag (aktuell **v2.1.0**) und **derselbe release_mode**.
Veröffentlichung und **lzc-prod-release**-Freigabe verwenden unveränderte Pakete;
Configurator Release nicht nur für einen zusätzlichen Prod-Build erneut starten.
Ist Dev nicht gewünscht, im ersten Lauf **build_only=true** wählen. Produktion
baut nicht neu.

Ein neues `skip`-Manifest vermerkt umgebungsunabhängigen Umfang,
`assistantQualified=false` und `assistantQualification=skipped`; der Job heißt
**build-skip**. `qualified` verlangt weiter erfolgreiche Live-Qualifikation.
Bestehende Builds lassen sich über **release_run_id** später ohne Neubau nach Dev
übernehmen, unter Quell-/Tag- und Artefaktprüfung. Historische Artefakte mit
**dev-skip-assistant-qualification** bleiben auf Dev beschränkt und nicht
promotierbar. Veröffentlichte **accepted-assistant-limitations**-Releases bleiben
für kompatible erneute Deployments lesbar. Beide alten Modi sind keine neue
Laufauswahl. Eine fehlgeschlagene Qualifikation lässt sich nicht als `skip`
umetikettieren.


## Unveränderlicher Release und Promotion

Einmal bauen; dieselben Bytes deployen. Der Workflow veröffentlicht ein unveränderliches GitHub-
Artefakt `configurator-release-<build-run-id>` mit einem zentralen
`configurator-release.tar.gz` und dessen SHA-256-Prüfsumme. Darin liegen die kompilierte
API, Web-Assets, Migrationen und gepinnte Node-Runtime in `release.tar.gz` sowie das
isolierte `runner.tar.gz` und `release-manifest.json`. Das Manifest bindet beide
Pakete über ihre SHA-256-Prüfsummen an Build-Run-ID und Quellcommit.
Keine Stage-Konfiguration und keine Zugangsdaten gelangen in diesen Release.

Bauen und qualifizieren, ohne CF zu verändern:

```sh
gh workflow run configurator-release.yml \
	--ref main -f release_mode=qualified -f build_only=true
```

Diesen erfolgreichen Build ohne Neubau in das geschützte Dev-Environment promovieren:

```sh
gh workflow run configurator-release.yml \
	--ref main -f release_mode=qualified -f release_run_id=<build-run-id>
```

Promotion prüft Repository, erlaubten Quellbranch und Event, Workflow,
erfolgreichen Build-Job, ursprünglichen Run-Versuch, nicht abgelaufene unveränderliche Artefakt-ID und
passende Quell-SHA. Sie checkt diese Quellrevision aus, prüft das zentrale
Archiv und Manifest vor dem Extrahieren der Anwendung und injiziert dann die aktuellen
Runtime-Variablen und Secrets des geschützten Environments. Environment-Freigabe,
Zielbeschränkungen, Migrationsschutz und Dienstprüfungen gelten weiterhin.
Artefakte werden 30 Tage aufbewahrt; abgelaufene Artefakte werden nicht stillschweigend neu gebaut.

Prod verwendet denselben vollständig erfolgreichen Build über **Configurator
Production Release**, nach Veröffentlichung und geschützter Freigabe. Ein Dev-
Deployment erfordert keinen zusätzlichen Prod-Build. Gleichen Modus und dieselbe
Quellrevision verwenden; siehe [Produktionshandbuch](../../docs/production.de.md).

Für einen historischen Build legt der Betreiber den Release-Tag zuerst am exakten
Build-Commit an. Die Veröffentlichung prüft den bestehenden Tag und übermittelt
kein `target_commitish`; das Workflow-Token benötigt keine zusätzlichen
Workflow-Schreibrechte. Fehlende oder abweichende Tags stoppen die Veröffentlichung.
Bestehende Tags werden nicht verschoben.

Eine kontrollierte Promotion (`security_review=true`) übernimmt den getesteten
Build auch nach reinen Release-Pipeline-Korrekturen auf `main`. Sie prüft die
Commit-Abstammung und lehnt Änderungen an Anwendung, Runner, Deployment-Manifest
oder Infrastruktur ab. Veröffentlichte Metadaten und Attestierungen binden den
ursprünglichen Build und den veröffentlichenden Workflow getrennt. Das Deployment
prüft die authentifizierte Metadaten-Prüfsumme vor Verwendung der Security-Freigabe
historischer Laufzeiten. Die Anwendungspakete werden nicht neu gebaut.
Nach Artefakt- und Buildpack-Prüfung kontrolliert das Deployment den fest gebundenen
Publisher-Vergleich erneut mit der unveränderten Wartungs-Allowlist des
Artefakt-Checkouts. Erst danach übernimmt es ausschließlich flache `infra/ci`-
Hilfsdateien aus genau diesem Publisher-Commit und prüft Git-Blob-Identitäten sowie
reguläre Dateimodi. Dies geschieht vor der Vorbereitung privilegierter Bindungen.
Anwendungscode, Manifeste, Buildpack-Quelle und heruntergeladene Anwendungspakete
bleiben an ihre qualifizierte Artefaktquelle gebunden. Bei gleicher Quell- und
Publisher-Revision wird nichts übernommen; ältere Transporthelfer bleiben als
Kompatibilitätsweg erhalten.

GitHub-Attestierungen werden nach einem Fehler mit 20 Sekunden Abstand höchstens
dreimal versucht. Sowohl die Release-Dateien als auch, falls aktiviert, der
kontrollierte Freigabenachweis benötigen vor der Veröffentlichung einen tatsächlich
erfolgreichen Action-Ausgang. Schlagen alle Versuche fehl, bleiben Veröffentlichung
und Deployment gesperrt. Die Wiederholungen verwenden dieselben unveränderlichen
Dateien; sie bauen die Anwendung nicht neu und lockern keine Prüfung.
Änderungen außerhalb der geprüften Wartungs-Allowlist, einschließlich generierter
Dateien, erfordern einen neuen quellgebundenen Build und dessen Dev-Abnahme.

<a id="network-verification"></a>

## Netzwerkprüfung

Der Release enthält einen diagnostischen CF-Task für DNS/TCP und eine HTTPS-Anfrage an die
eigene Configurator-Route. Der passende CF-Router-Eintrag identifiziert das beobachtete
Quellnetz ohne Kontakt zu einem externen IP-Diagnosedienst. Dies ist eine
Momentaufnahme, keine Zusage stabiler CF-Egress-Adressen.

Der erste Verbindungstest zeigte ein fehlendes STACKIT-Netz in den Dienst-ACLs.
Der offizielle eu01-Katalog und unsere eigenen Router-Logs stützen die Ergänzung von
`45.135.244.0/22` über Plattform-IaC. Netzwerkpolicy-Änderungen erfordern einen geprüften
Plattform-Plan und danach einen frischen CF-Konnektivitätstest. Die öffentlichen UI-/API-Prüfungen laufen
auch bei fehlgeschlagener Dienstverbindung, damit Route- und Dienstzustand
getrennt sichtbar bleiben. Siehe [Plattformabnahme](../../docs/platform-readiness.de.md).

Der API-Dispatcher erhält zusätzlich die Manager-Zugangsdaten für die dedizierte
Runner-Organisation, nicht die Configurator-Organisation. Dies isoliert die CF-Steuerung
von den Datenbank-/Secret-/Model-Bindungen der Web-App. Diese Zugangsdaten gelangen niemals
in das Runner-Paket oder die Job-App. Der Release prüft Runner-Organisations- und
Space-IDs, staged den Provider-Mirror, testet die Engine und prüft eine kurzlebige
Runner-App mit einem nicht registrierten Ticket.
