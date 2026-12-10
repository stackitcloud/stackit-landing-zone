<a id="fork-storage-and-browser-navigation"></a>

# Fork-Speicherung und Browser-Navigation

[English](forks-and-navigation.md) | [Deutsch](forks-and-navigation.de.md)

Stand: 2026-09-30. Auf lzc-dev bereitgestellt; Browser-Navigation live geprüft. Fork-Erstellung, App-Zugriff und persönliches Speichern durch den Benutzer bestätigt.

<a id="user-flow"></a>

## Benutzerablauf

1. Mit GitHub anmelden und links **GitHub-Forks** öffnen.
2. Bei Bedarf **Fork bei GitHub erstellen** verwenden. Die Erstellung bestätigt
   der Benutzer direkt bei GitHub.
3. **App-Zugriff auf Fork einrichten** öffnen und die App auf ausgewählten eigenen
   Repositories installieren (`Only select repositories`).
4. **Forks aktualisieren**, gegebenenfalls **Weitere Repositories prüfen**, dann
   den gewünschten Fork auswählen.
5. Einen Standalone-Entwurf vollständig ausfüllen und **Im Fork speichern** wählen.
   Beim ersten Speichern entsteht der Arbeitsbranch `lzc/configurations` aus dem
   aktuellen Default-Branch des Forks. Der Default-Branch wird nicht verändert.
6. Gespeicherte Konfigurationen lassen sich über denselben Bereich wieder öffnen,
   bearbeiten und als neue Revision speichern. **Neue Kopie vorbereiten** gibt dem
   aktuellen Entwurf eine neue Identität, sobald er gespeichert wird.

Aktuelles kanonisches Dateiformat:

```text
src/config/custom/<uuid>/landing-zone.json
src/config/custom/<uuid>/landing-zone.tfvars
```

Enthalten sind Schema-Version, Konfigurations-ID, freigegebene Template-Identität
mit Quellhash und der fachliche Editor-Entwurf. `kind` ist
`landing-zone-configurator-configuration`; dies unterscheidet die bearbeitbare
Ablage vom bisherigen Downloadformat. Unbekannte Eingabefelder werden nicht
übernommen. Keine Zugangsdaten, GitHub-Tokens, Terraform-Module oder HCL-Ausdrücke
werden als zusätzliche Nutzdaten angenommen. Der deterministische Export erzeugt zusätzlich
`landing-zone.tfvars` in nativem HCL. Download und Backend verwenden denselben Serializer.
Zeichenketten bleiben Daten, auch bei `${…}` und `%{…}`. Der Export übernimmt die
validierte Standalone-Konfiguration einschließlich unveränderter Vorlagenattribute.
Bisherige JSON-only-Konfigurationen erhalten beim nächsten Speichern die zweite Datei.
Die JSON-Datei bleibt die Quelle für den Editor; manuelle tfvars-Änderungen werden
nicht automatisch synchronisiert. Über [Konfiguration importieren](configuration-import.de.md)
lässt sich eine Variablendatei prüfen und als neue Konfiguration speichern.
Die Ausgabe ist eine Variablendatei, keine abgeschlossene Cloud-/Plan-Abnahme.
Der Configurator startet beim Speichern keinen Plan/Apply. Repository-eigene
GitHub-Workflows unterliegen weiterhin den dort konfigurierten Commit-Triggern.

<a id="access-and-conflicts"></a>

## Zugriff und Konflikte

- Jede Anfrage benötigt eine gültige Backend-Session; Schreiben zusätzlich exakte
  Origin und sitzungsgebundenen CSRF-Wert.
- Das Backend liest ausschließlich das zu Session, Benutzer und Mandant gehörende
  GitHub-App-Benutzertoken aus dem Secrets Manager. Keine GitHub-CLI-, Betreiber-
  oder Installation-Tokens für Benutzer-Repositories.
- GitHub bestätigt vor jedem Zugriff Repository-ID, Fork-Status, Schreibrecht und
  `source.id == 1168467997` (Accelerator). Archivierte oder deaktivierte Repositories
  sowie das Upstream selbst werden abgelehnt. Geänderte Rechte gelten sofort beim
  nächsten API-Zugriff; die UI-Auswahl ist kein Berechtigungsnachweis.
- Commit-Ziel ist fest `lzc/configurations`; der Dateipfad wird aus einer UUID
  abgeleitet. Symlinks, Submodule, unvollständige Git-Trees und inkompatible Dateien
  dürfen nicht überschrieben werden.
- Erwarteter Branch-Commit wird vor dem Schreiben geprüft. Neuer Tree basiert auf
  diesem Snapshot und enthält genau die beiden Konfigurationspfade. Neuer Commit hat genau
  diesen Parent. Branch-Updates verwenden `force: false`; parallele Änderungen
  führen zum Konflikt. Keine automatische Wiederholung mit neuer Basis und kein
  stilles Überschreiben. Bei konkurrierender Erstanlage schlägt die Ref-Erstellung
  fehl; es bleiben allenfalls nicht referenzierte Git-Objekte zurück.
- Vorhandene tfvars müssen als regulärer Git-Blob exakt dem Export des bisherigen
  JSON-Dokuments entsprechen (Git-Blob-Hash inklusive UTF-8-Länge). Abweichungen,
  Symlinks und verwaiste Exportdateien führen vor Schreibzugriffen zum Konflikt.
  Fehlende Exporte werden ergänzt. Bei zukünftigen Änderungen am Serializer ist
  eine explizite Exportmigration erforderlich; niemals den Vergleich umgehen.
- Bei Netzwerkabbruch bleibt das Ergebnis zunächst unklar. Die UI behält die
  Konfigurations-ID und den Entwurf; Benutzer sollen den GitHub-Stand prüfen und
  gegebenenfalls neu öffnen. Ein Wiederholungsversuch überschreibt keinen neuen Head.
- Fremde Template-Versionen werden zurückgewiesen, nicht still konvertiert.
  Backend und Frontend verwenden denselben aus HCL generierten Katalog.

GitHub verlangt für automatische Fork-Erstellung bei GitHub Apps am Zielaccount
Zugriff auf alle Repositories und Zugriff auf das Quellrepo am Quellaccount. Wir
weiten dafür keine Installationsrechte aus. Der GitHub-Fork-Dialog ist der aktuelle
Erstellungsweg; eine automatische API-Erstellung bleibt offen.

<a id="urls-and-history"></a>

## URLs und History

| Ansicht | URL |
| --- | --- |
| Template-Katalog | `/templates` (auch `/`) |
| Template-Vorschau | `/templates/<template-id>` |
| Editor | `/configurations/edit/basics`, `/projects`, `/review` unter demselben Präfix |
| Fork-Auswahl | `/repositories` |

Ansichtswechsel und Editor-Schritte verwenden `history.pushState`. `popstate`
stellt die Ansicht bei Zurück/Vorwärts wieder her; Eingaben bleiben im laufenden
Tab erhalten. Nur die kurzen OAuth-Weiterleitungen sichern Entwürfe zeitlich
begrenzt im Session-Speicher. Ein normaler Reload ersetzt keine Git-Speicherung;
ohne lokalen Entwurf bietet der Editor die Wiederherstellung aus einem Fork an.

Der API-Server liefert das UI nur für ausdrücklich bekannte Seitenpfade. Fehlende
API-/Auth-Endpunkte und Assets behalten ihre Fehlerantwort. Direkte Vorschau-Links
und Reload sind dadurch auch auf CF möglich.

<a id="acceptance-and-next-steps"></a>

## Abnahme und nächste Schritte

- [x] 35 Anwendungstests: Herkunft/ID/Rechte, Session/CSRF, Pfadschutz, Commit-Inhalt,
  veralteter Head, konkurrierendes Schreiben und Erstanlage.
- [x] Zwölf Browserfälle auf Desktop/Mobilgeräten: Editor, Login, History, Deep Links,
  Fork-Auswahl, Konflikt, neue Kopie und Wiederöffnen nach Reload.
- [x] HCL-Importer geprüft; gemeinsamer Katalog bytegleich zum bisherigen Stand.
- [x] [Validierung 36700860848](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36700860848) und [Release 36700861231](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36700861231) erfolgreich (`c77345a`).
- [x] Live-Browser: Vorschau-URL, Editor-Schritte, Zurück/Vorwärts, Entwurfserhalt,
  Fork-URL und Reload geprüft; anonyme Lese-/Schreibzugriffe 401, fehlende Assets 404.
  Test ohne Benutzer-Session und ohne echte Repository-Schreibzugriffe.
- [x] Persönlichen Fork verbinden und echten GitHub-Commit über UI abnehmen (Benutzerbestätigung).
- [x] Feldhilfen einschließlich stabiler Kennung und Ressourcenpräfix ergänzen.
- [x] HCL-Export: alle acht Vorlagen und Sonderzeichen mit echtem HCL-Parser semantisch rückvergleichen; atomare JSON-/tfvars-Ablage und Konfliktschutz testen.
- [ ] PR-Workflow für geschützte Arbeitsbranches ergänzen; derzeit klare Fehlermeldung.
- [ ] Automatische Fork-Erstellung bei passenden Installationsvoraussetzungen.
- [ ] Versionierte Compiler-Ausgabe und Deployment-Unterstützung.
- [ ] Ausbau der Pagination: derzeit 25 Repository-Einträge je Seite (max. 100 Seiten),
  höchstens 30 Konfigurationsdateien im ausgewählten Branch. Nicht unterstützte
  Dateien und abgeschnittene Konfigurationslisten werden angezeigt.

Quellen:
- https://docs.github.com/en/rest/repos/forks#create-a-fork
- https://docs.github.com/en/rest/repos/repos#list-repositories-for-the-authenticated-user
- https://docs.github.com/en/rest/git/refs
- https://docs.github.com/en/rest/git/trees

<a id="meaning-of-project-fields-and-using-the-export"></a>

## Bedeutung der Projektfelder und Verwendung des Exports

- **Eindeutige Kennung:** Schlüssel in `landing_zones`, damit stabile Zuordnung für
  OpenTofu-`for_each` und Referenzen. Beispiel `kundenportal-prod`. Änderungen nach
  Deployment benötigen eine geplante State-/Adressmigration, sonst droht Neuerstellung.
- **Projektkürzel:** Bestandteil des Ressourcenpräfixes, beispielsweise
  `acme-lz-portal-prod` aus Unternehmenskürzel `acme`, Projektkürzel `portal` und
  Umgebung `prod`. Es fließt gegebenenfalls auch in DNS-Namen ein. Änderungen können
  Ressourcen umbenennen oder ersetzen.
- **Projektname:** lesbarer Name im Konfigurator. Der aktuelle Root-Accelerator gibt
  `project_name` nicht an das Landing-Zone-Modul weiter; der STACKIT-Projektname
  entsteht daher aus dem Präfix. Sandbox-Namen gehen dagegen in Projektname und
  Ressourcenidentität ein.

Bei manueller Verwendung im passenden, initialisierten Accelerator-Checkout:

```sh
tofu -chdir=src plan -var-file=config/custom/<uuid>/landing-zone.tfvars
```

Zugangsdaten und Backend müssen dafür separat eingerichtet sein. Der Configurator
wählt den freigegebenen Accelerator-Code für zukünftige verwaltete Deployments;
der Export allein führt keinen Plan oder Apply aus. Vor einem ersten Cloud-Deployment
bleiben Provider-/Variablenvalidierung und Plan-Abnahme erforderlich.

<a id="acceptance-of-field-help-and-tfvars-export"></a>

### Abnahme Feldhilfen und tfvars-Export

Commit `c2f15e2`, nur Feature-Branch. [Validierung 36703394675](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36703394675)
und [Release 36703394711](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36703394711)
erfolgreich. 35 Anwendungstests, zwölf Browserfälle, PostgreSQL-Integration und
HCL-Roundtrip-Prüfung grün. CF-Verbindungstests zu PostgreSQL und Secrets Manager
erfolgreich. Mobile Live-Prüfung bestätigt zugängliche Feldhilfen, nativen
`landing-zone.tfvars`-Download, keine Browserfehler und keinen horizontalen Überlauf;
Screenshot visuell geprüft. Kein Benutzer-Login oder echter Fork-Schreibzugriff
für diesen Live-Test. Die neue Ausgabe beider Dateien ist zusätzlich mit der
GitHub-API-Testdouble geprüft; persönliche Abnahme des vorherigen JSON-Speicherns
ist bestätigt. Bestehende Konfiguration erneut speichern, um tfvars hinzuzufügen.

<a id="working-state-on-return"></a>

## Arbeitsstand beim Wiederkommen

Nach Anmeldung werden Forks automatisch geladen. Im selben Browser merkt sich die
App pro Benutzer-ID und Mandant den ausgewählten Fork, die Konfigurationsbindung,
den Editor-Entwurf und die letzte Seite einschließlich Editor-Schritt. Ein Aufruf
von `/` setzt dort fort; explizite Links behalten ihre Zielseite. Der Zugriff auf
einen gespeicherten Fork wird vor dem Wiederherstellen erneut serverseitig geprüft.

Die lokale Kopie erhält auch noch unvollständige oder ungespeicherte Eingaben. Sie
behält den ursprünglichen Git-Commit als Schreibbasis: ein inzwischen geänderter
Branch führt weiterhin zum Konflikt, niemals zum automatischen Überschreiben.
Bei einem Zugriffs-/Netzwerkfehler bleibt die lokale Wiederherstellungskopie
unangetastet. Ein Wechsel auf einen anderen Fork ist eine bewusste neue Auswahl.
Logout/Identitätswechsel entfernt den sichtbaren Entwurf; andere angemeldete
Konten bekommen diese lokale Auswahl nicht zugeordnet.

Ablage: `localStorage`, Schema 1, mit Template-Hash und Größen-/Formprüfung. Keine
GitHub-/STACKIT-Schlüssel, CSRF-Werte oder Sessions. Konfigurationsinhalte wie
Organisations-ID und Verantwortlichenadressen liegen dabei lokal im Browserprofil;
das ist keine verschlüsselte Ablage oder Trennung gegenüber Personen mit Zugriff
auf dieses Browserprofil. Browserverlauf/-daten löschen entfernt auch diesen
Arbeitsstand. Auf einem anderen Gerät bleibt der explizit gespeicherte Fork die
Quelle; geräteübergreifende Arbeitsstände sind noch nicht implementiert.
Bei deaktiviertem/vollen Browserspeicher wird im Fork-Bereich ein Fehler angezeigt.
**Im Fork speichern** bleibt ausdrücklich erforderlich für die Git-Ablage.


Ordneranpassungen verwenden Dokumentversion 2 mit vier stabilen Schlüsseln in
`draft.folders`. Version 1 bleibt ohne Ordnerüberschreibung kompatibel und exportiert
unverändert. Siehe [gemeinsamer Editor](common-editor.de.md).
