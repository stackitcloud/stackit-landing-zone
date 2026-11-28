# Produktionsbetrieb

[English](production.md) | [Deutsch](production.de.md)

Produktion verwendet ein eigenes STACKIT-Projekt, eigene Verschlüsselungsschlüssel,
Datenbanken, Secrets Manager, Modell-Token, Storage-Buckets, CF-Organisationen und
GitHub-Environments. Die öffentliche Origin lautet
`https://app.landing-zone.runs.onstackit.cloud`. Der native Accelerator in `src/`
bleibt unabhängig nutzbar.

## Feature-Toggles zur Laufzeit

Betreiber können bereitgestellte optionale Funktionen über CF-Umgebungsvariablen
der App schalten. Dafür sind weder ein neuer App-Build noch ein GitHub Release
oder eine Deployment-Pipeline nötig. Zulässige Werte sind die Zeichenfolgen
`true` und `false`.

| Variable | Funktion |
| --- | --- |
| `LZC_RETIREMENTS_ENABLED` | Gestufter Rückbau von Platform Landing Zones und seine authentifizierte API |
| `LZC_ASSISTANT_ENABLED` | Konfigurations-Assistant und Template-Beratung |
| `LZC_MAILOUT_ENABLED` | Ausgehende transaktionale E-Mails; Einstellungen und Posteingang bleiben verfügbar |

Beispiel für eine ruhende, vollständig ausgerollte Produktions-App:

```sh
cf target -o lzc-prod -s configurator
cf set-env landing-zone-configurator LZC_RETIREMENTS_ENABLED true
cf restart landing-zone-configurator --strategy rolling --max-in-flight 1
```

Mit `false` wird die Funktion deaktiviert. Geänderte CF-Variablen wirken erst beim
Neustart der Prozesse; sie werden nicht im laufenden Prozess neu geladen. Ein
Rolling Restart erhält die Verfügbarkeit. Vorher sicherstellen, dass keine
Release-Pipeline oder CF-Bereitstellung läuft und kein neueres, noch ungestagtes
Package ansteht: Die CF-CLI kann sonst dieses Package stagen, statt den bisherigen
Droplet neu zu starten. Im Zweifel den aktuellen Droplet ausdrücklich über eine
rollierende CF-V3-Bereitstellung angeben, wie im Release-Aktivator. Diese Aktion
aktiviert die Funktion; sie startet keinen Rückbau einer Landing Zone.

Rückbauvorhaben vor dem Abschalten beenden oder pausieren und alle laufenden Jobs
sowie State-Rückmeldungen vollständig abwickeln lassen. Pausieren allein belegt
keinen gestoppten Runner; der Schalter beendet keine gestarteten Cloud-Jobs.

Jedes Deployment übernimmt die drei bestehenden CF-Schalter nach dem gezielten
CF-Login und vor dem Staging. Ein ausdrückliches `false` bleibt ebenso erhalten
wie `true`. GitHub-Einstellungen liefern nur Initialwerte, wenn die betreffende
CF-Variable fehlt. Authentifizierung, Ausführungsberechtigungen, Origins und
Zugangsdaten stammen weiterhin aus dem geprüften Release. Aktivierte Funktionen
benötigen ihre bereitgestellten Abhängigkeiten; fehlende Voraussetzungen oder
ungültige Werte stoppen das Deployment vor dem Staging. Toggles nicht während
einer laufenden Release-Pipeline ändern.

Retirement benötigt außerdem `LZC_RETIREMENT_CONTROL_PROJECT_IDS`. Das Deployment
fügt das Operator-Projekt des Configurators immer dieser Schutzliste hinzu, auch
bei deaktiviertem Retirement, und erhält weitere geschützte Projekte. Beim
normalen Schalten einer Funktion dürfen diese Schutzwerte nicht entfernt werden.
Benutzerrollen, Organisationsnachweis und Plan-/Apply-Freigabe bleiben erforderlich.

Während des Stagings werden alle drei optionalen Funktionen und Cloud-Ausführungen
in der Staging-Konfiguration vorübergehend deaktiviert. Erst die freigegebene
Aktivierung stellt die übernommenen Betreiberwerte wieder her. Bestehende Prozesse
behalten bis dahin ihre laufenden Einstellungen. Die aktuelle Workflow-Version
enthält die Richtlinie direkt; dadurch bleiben CF-Entscheidungen auch beim
erneuten Deployment eines älteren kompatiblen App-Releases erhalten.

Maintainer ändern `infra/ci/runtime-features.mjs` und führen danach
`node infra/ci/embed-runtime-features.mjs` sowie
`node --test infra/ci/runtime-features.test.mjs` aus. Die Tests prüfen beide
Workflow-Kopien, Initialwerte, deaktivierte Funktionen, Geheimnis-Isolation und
das Abschalten während des Stagings.

## Bereitstellung und Verfügbarkeit

Die geprüfte Stage `lzc-prod` definiert drei Web/API-Instanzen, vier gemeinsam
verwaltete warme Einmal-Runner und PostgreSQL 17 mit dem Replica-Set-Tarif
`2.4-replica`. Die Datenbank erhält 20 GB Speicher, tägliche Backups um 02:00 UTC
und 32 Tage Aufbewahrung. Anwendungs- und Runner-Organisation verwenden jeweils
die öffentliche CF-Plattform in EU01 mit einer separat ausgewählten Quote;
`small` bietet 10 GB Arbeitsspeicher ohne Begrenzung auf drei Instanzen. Kapazität
für Staging, Migration, Prüfungen und den zusätzlichen Web-Prozess beim Rolling
Deployment berücksichtigen. PostgreSQL-Sperren begrenzen die warmen Reserven
gemeinsam; jede API-Replik erzeugt keinen eigenen zusätzlichen Pool.
Infrastrukturjobs und Release-Aktivierung verwenden
`configurator-lzc-prod-mutation` als gemeinsamen einzelnen Schreiber.
Das erneute Deployment eines älteren veröffentlichten Releases verwendet dessen
geprüfte warme Kapazität (aktuelles Release: vier; frühere Releases: zwei). Runtime-
Vorbereitung und Smoke-Test lesen dieselbe quellgebundene Stage. Der neueste
Workflow erzwingt somit keine neue Kapazität für ältere Assets.

Laufende STACKIT-Anmeldungen und Organisationsnachweise verwenden denselben
PostgreSQL-Dienst wie Sitzungen und werden mit dem dauerhaften
Anwendungs-Artefaktschlüssel verschlüsselt. Der Geheimtext ist an öffentlichen
Origin, Flow-Zweck und gehashte Browser-/Sitzungskennung gebunden. Jeder Vorgang
belegt eine kurze Datenbank-Lease und gibt die Verbindung vor Aufrufen des
Identitätsdienstes zurück. Anschließend wird der Flow gespeichert oder gelöscht.
Keine zweite Instanz kann denselben Autorisierungscode gleichzeitig einlösen.
Abgeschlossene Anmeldungen und abgebrochene Flows werden gelöscht; abgelaufene
Datensätze sind sofort unzugänglich und werden beim nächsten Flow-Start entfernt.
Geht ein Prozess während des Austauschs verloren, bleibt der Flow bis zum Ablauf
(höchstens 15 Minuten) gesperrt. Dann mit einem neuen Browser-Flow anmelden,
statt einen möglicherweise bereits ausgeführten Token-Austausch zu wiederholen.
Das Schließen einer API-Instanz bricht gemeinsam gespeicherte Flows nicht ab.
Lokale Aufbauten ohne Artefaktschlüssel behalten den Speicher-Fallback für einen
Prozess.

Gehostete Runner-Pakete akzeptieren ausschließlich die exakten Broker-Origins
von Dev und Produktion. Der zur Laufzeit gewählte Origin gilt sowohl für
Job-Rückmeldungen als auch für Abrufe aus dem Warm-Pool. Fremde Hosts,
nichtkanonische URLs und Weiterleitungen bleiben gesperrt. Loopback ist dem
separat aktivierten lokalen Runner-Modus vorbehalten.

Login-Zustand, Sitzungen und Job-Datensätze liegen in PostgreSQL. Sitzungsbindung
an eine bestimmte Web-Instanz ist nicht erforderlich. Laufzeitbenutzer besitzen
keine Datenbank-Administrationsrechte. Anwendungs- und Runner-Zugänge entstehen
als getrennte Dienste `space-scoped-service-account` mit Tarif `space-deployer`.
Release-Jobs erhalten weder Organisationsmanager noch State-Schlüssel oder
S3-Zugriff. Die Provisionierung verwendet einen eigenen Service Account mit auf
das Betreiberprojekt begrenzten Owner-Rechten und einem 90-Tage-Schlüssel.

Beim Rolling Deployment laufen bestehende Web-Prozesse weiter, bis ihre Nachfolger
bereit sind. Die Erstbereitstellung startet drei Prozesse. Die Aktivierung prüft
alle drei und schlägt bei abgebrochenen oder unvollständigen Deployments fehl.
Diese Konfiguration allein belegt weder die Verteilung über Verfügbarkeitszonen
noch Datenbank-Failover oder eine getestete Wiederherstellungszeit. Solche Übungen
vor Zusage eines Verfügbarkeitsziels protokollieren.

Die Bereitschaftsprüfung wartet nach Start oder rollender Aktivierung bis zu fünf
Minuten: CF kann `start` beenden, während eine Instanz noch startet. Alle drei Instanzen
müssen laufen. Eine geänderte Instanzanzahl, ungültige Statusdaten oder das abgelaufene
Zeitlimit lassen den Release fehlschlagen.

## Bestehendes Projekt initialisieren

OpenTofu 1.12.6 und die im Anwendungs-README gepinnten Node/npm-Versionen verwenden.
Alle folgenden Befehle laufen in `landing-zone-configurator/`. Eine private Datei
`.local/lzc-prod/operator.json` mit Modus `0600` nach diesem Schema erstellen und
Platzhalter ersetzen:

```json
{
  "projectId": "00000000-0000-4000-8000-000000000001",
  "existingProjectContainerId": "operator-project-readable-id",
  "parentContainerId": "parent-folder-readable-id",
  "ownerEmail": "owner@example.com",
  "centralServiceAccountEmail": "bootstrap@sa.stackit.cloud",
  "centralKeyPath": "/private/bootstrap-service-account.json",
  "credentialExpiration": "2027-02-08T00:00:00Z",
  "cfPlatformId": "00000000-0000-4000-8000-000000000002",
  "cfQuotaId": "00000000-0000-4000-8000-000000000003",
  "reviewer": "github-operator",
  "stackitClientId": "registered-production-public-client"
}
```

Der Projektimport verwendet die **Container-ID**, nicht die Projekt-UUID. Er
bewahrt vorhandene Billing-/Scope-Labels und den initialen Owner. Der Lifecycle
verhindert die Projektlöschung. Die lokalen Roots `operator-project`, `seed` und
`seed-protection` sind die Bootstrap-Ausnahme; die vier Remote-Roots niemals lokal
anwenden. Für jeden Bootstrap-Root die getrennte Umgebung vorbereiten, den
gespeicherten Plan prüfen und anschließend genau diesen Plan anwenden:

```sh
node infra/ci/prepare-production-bootstrap.mjs operator-project .local/lzc-prod/operator.json
. .local/lzc-prod/operator-project/environment.sh
tofu -chdir=infra/operator-project init -lockfile=readonly -backend-config=../../.local/lzc-prod/operator-project/backend.hcl
tofu -chdir=infra/operator-project plan -out=../../.local/lzc-prod/operator-project/review.tfplan
# Plan vor dieser separaten Änderung prüfen:
tofu -chdir=infra/operator-project apply ../../.local/lzc-prod/operator-project/review.tfplan
umask 077
tofu -chdir=infra/operator-project output -json > .local/lzc-prod/operator-project/outputs.json
```

Dieselbe Sequenz zuerst für `seed`, danach für `seed-protection` wiederholen und
den Root in allen Pfaden ersetzen. Die Seed-Vorbereitung liest die Projektausgabe
und schreibt den neuen projektbegrenzten Provisionierungsschlüssel privat.
Seed-protection aktiviert Bucket-Versionierung. Die Ausgaben jedes Roots privat
speichern. Verschlüsselte Bootstrap-States separat als Betreiber-Backup und ihre
Passphrasen getrennt in einem Secret Store sichern; `.local` ist kein Backup.
Ausgaben und Passphrasen niemals committen oder protokollieren.

Produktionszugänge für die Infrastruktur mit der GitHub-Admin-Sitzung des
Betreibers veröffentlichen. Werte werden über stdin übertragen:

```sh
node infra/ci/configure-production.mjs infrastructure .local/lzc-prod/operator.json
```

Dies erstellt getrennte Plan-/Apply-Environments, beschränkt auf `main`. Apply
benötigt den benannten Reviewer; Administratoren dürfen die Freigabe nicht
umgehen. **Configurator Bootstrap** mit `environment=lzc-prod` zuerst für Root
`bootstrap`, danach `backend` starten. Anschließend **Configurator Platform** und
**Configurator Runtime** ausführen. Jeder Workflow erstellt einen an Quelle und
Workflow-Lauf gebundenen verschlüsselten Plan. Bei `apply=true` wartet der
Apply-Job auf dessen Freigabe. Nur den gespeicherten Plan desselben Laufs anwenden;
Wiederholungen, abgelaufene Pläne und Wiederverwendung über Stages hinweg scheitern.

## Domain, Anmeldung und Release-Bindings

Runtime-IaC erstellt die Zone `landing-zone.runs.onstackit.cloud`, ihren `app`-CNAME
auf `console.apps.01.cf.eu01.stackit.cloud.` sowie die private CF-Anwendungsdomain.
Nach dem Route-Mapping stellt STACKIT das TLS-Zertifikat asynchron aus. Die
öffentliche Bereitschaftsprüfung wartet mit regulärer Zertifikatsprüfung; TLS wird
nie umgangen. Bei der Erstbereitstellung öffentliche DNS-Delegation und
Zertifikatsausstellung prüfen.

Einen eigenen **öffentlichen** STACKIT-IDP-Client mit PKCE S256 und diesen exakten
Redirects registrieren. Ein STACKIT-Client-Secret wird nicht benötigt:

- `https://app.landing-zone.runs.onstackit.cloud/auth/stackit/callback`
- `https://app.landing-zone.runs.onstackit.cloud/auth/stackit/proof-callback`

Jeder über den STACKIT IDP authentifizierbare Benutzer kann sich anmelden.
Workspace-Isolation und verifizierte Organisations-/Landing-Zone-Rechte regeln
weiterhin Zugriff und Ausführung. Das Produktionsrelease aktiviert keinen
Entwicklungslogin.

Plattform-/Runtime-Ausgaben mit ihren jeweiligen Produktions-State-Schlüsseln
privat nach `.local/lzc-prod/platform/outputs.json` und
`.local/lzc-prod/runtime/outputs.json` lesen. Dazu die Remote-State-Vorbereitung
im [CI-Workflow](../infra/ci/README.de.md) verwenden, ohne lokalen Apply.
Einmalig einen dauerhaften, unabhängigen Base64-Artefaktschlüssel mit 32 Bytes
in `.local/lzc-prod/artifact.key` erstellen (Modus `0600`) und getrennt sichern.
`stackitClientId` in der privaten Konfiguration ergänzen, dann das ausdrücklich
auf erlaubte Felder begrenzte Binding veröffentlichen:

```sh
node infra/ci/configure-production.mjs release .local/lzc-prod/operator.json
```

Die Veröffentlichung schließt Organisationsmanager und Assistant-Testzugänge aus.
Nach Zugangsrotation wiederholen; den Artefaktschlüssel nicht neu erzeugen. Eine
Rotation ohne Wiederherstellung/Neuverschlüsselung macht bestehende Artefakte
unlesbar.

## Version veröffentlichen und aktivieren

Vor der Veröffentlichung kurze, versionsbezogene Änderungen in
`infra/ci/release-notes.mjs` ergänzen. Versionen ohne kuratierte Hinweise werden
nicht veröffentlicht. Patch-Releases beschreiben ihre eigenen Änderungen, statt
die Ankündigung des ersten Produktionsrelease zu wiederholen.

1. Geprüfte Quelle nach `main` zusammenführen.
2. **Configurator Release** auf `main` mit `release_mode=skip` (Standard) oder
   `qualified` starten. Für gleichzeitigen Dev-Rollout `build_only=false` und
   gewünschte Dev-Runner-Reserve wählen; nur für einen Build `build_only=true`.
   Alle Prüfungen außerhalb der Live-Inferenz bleiben verpflichtend. Der Build
   veröffentlicht unveränderliche Artefakte und geschützten Buildpack-Tag.
3. Nach Erfolg des gesamten Laufs **Configurator Production Release** auf
   derselben `main`-Revision starten: `version=v2.1.0`, dessen Build-Run-ID und
   exakt derselbe Modus. Kein zweiter Configurator-Build ist nötig, auch wenn der
   erste Lauf bereits Dev deployt hat.
4. Der Workflow prüft das Artefakt und veröffentlicht ein stabiles GitHub Release
   mit kurzen Hinweisen, Prüfsummen, Herkunftsnachweis und dauerhaft verfügbaren
   Anwendungs-/Runner-Paketen. Anschließend wartet `lzc-prod-release` auf
   **manuelle Freigabe**.
5. Veröffentlichte Quelle, Hinweise und bekannte Einschränkungen prüfen, dann in
   GitHub freigeben. Der Job lädt dieselben veröffentlichten Bytes, validiert
   Runner und Datenbankmigration und aktiviert erst nach Erfolg aller
   Staging-Zweige. Das App-Staging wendet das Manifest mit maskierten
   Umgebungswerten an, lädt ein Paket hoch und baut dessen Droplet, ohne die
   laufende App zu stoppen. `cf push --no-start` vermeiden: Die festgelegte CLI
   stoppt damit bereits gestartete Apps. Lifecycle-Tests prüfen Staging ohne
   Aktivierung und lehnen abweichende Paket-/Build-Nachweise ab. Danach prüft er HTTPS, STACKIT PKCE, die Zugriffssperren ohne
   Anmeldung und den getrennten Runner.

Ein durch einen Menschen veröffentlichtes GitHub Release mit denselben Assets
startet diesen Workflow ebenfalls. Die Veröffentlichung im Workflow setzt direkt
mit dem geschützten Job fort, da durch `GITHUB_TOKEN` erzeugte Ereignisse keinen
weiteren Workflow starten. Beliebige Actions-Artefakte, Pre-Releases und Artefakte
aus der Dev-Ausnahme können nicht nach Produktion deployt werden.

`skip` und `qualified` sind die aktuellen Auswahlwerte. `skip` überspringt nur
Live-Assistant-Qualifikation, lässt die Laufzeiteinstellung unverändert und
vermerkt `assistantQualified=false` sowie `assistantQualification=skipped` im
umgebungsunabhängigen Manifest. Bekannte Einschränkungen bleiben in den Notes
sichtbar, derzeit [#225](https://github.com/stackitcloud/stackit-landing-zone/issues/225).
`qualified` verlangt die wiederholte erfolgreiche Live-Suite und ist für betroffene
Assistant-Fakten-/Fähigkeitsänderungen gemäß Beitragsanleitung zu verwenden.
Die alten Modi sind nur für historische Nachweise erhalten: veröffentlichte
`accepted-assistant-limitations`-Releases bleiben kompatibel lesbar;
`dev-skip-assistant-qualification` bleibt Dev-only und nicht promotierbar.

Bei der Installation eines bestehenden Releases mit `publish=false` entfällt nur
die Veröffentlichung. Quellprüfung und geschützter Deploy-Job laufen weiterhin.
Prüfe, dass `deploy` einschließlich Laufzeitprüfungen tatsächlich erfolgreich
abgeschlossen wurde. Ein insgesamt grüner Workflow mit übersprungenem `deploy`
belegt keine Installation.

## Wiederherstellung und Rotation

Vorherige veröffentlichte Release-Assets und ihre geschützten Buildpack-Tags
aufbewahren. Die Wiederholung eines fehlgeschlagenen Jobs wird bewusst abgelehnt:
Einen neuen Workflow starten und einen neuen Plan-/Release-Lauf prüfen. Für ein
Anwendungs-Rollback **Configurator Production Release** mit `publish=false` und
einem bereits veröffentlichten kompatiblen Versionstag starten. Datenbank,
Artefaktschlüssel und Kunden-State erhalten. Schema-Migrationen sind
Vorwärtsänderungen. Zuerst Rückwärtskompatibilität prüfen und bei Bedarf einen
getesteten Datenbank-Restore verwenden. Keine alte Anwendung blind auf ein
inkompatibles Schema setzen oder Kundeninfrastruktur automatisch zurückändern.

Vor Produktionsabnahme Datenbank-Restore in ein getrenntes Ziel sowie die
Wiederherstellung von Bootstrap-State, Secrets und Artefaktschlüssel erproben.
Tatsächliche Wiederherstellungszeiten protokollieren. Backup-Aufbewahrung und
Bucket-Versionierung allein sind kein Restore-Nachweis. Den 90-Tage-Schlüssel der
Provisionierung, ablaufende State-Storage-Zugänge und begrenzte Modell-Token vor
Ablauf rotieren; nur betroffene geschützte Zugänge erneut veröffentlichen.
Drei Web-Repliken, Datenbankzustand, fehlgeschlagene Jobs, Runner-Kapazität,
HTTP-Fehler und Backup-Alter überwachen. HA-Topologie ersetzt weder Alarme noch
einen Bereitschaftsprozess.
