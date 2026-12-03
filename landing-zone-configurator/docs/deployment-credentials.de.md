<a id="personal-deployment-credentials"></a>

# Persönliche Deployment-Zugänge

[English](deployment-credentials.md) | [Deutsch](deployment-credentials.de.md)

Stand: 2026-09-30. Nächster Baustein nach Fork-Speicherung und tfvars-Export.

<a id="scope-and-user-flow"></a>

## Umfang und Benutzerablauf

1. Mit GitHub anmelden und **Deployment-Zugänge** öffnen (`/credentials`).
2. Einen Profilnamen vergeben und eine STACKIT-Service-Account-Schlüsseldatei als
   JSON mit enthaltenem privatem RSA-Schlüssel auswählen.
3. **Zugang sicher speichern**. Die Liste zeigt Name, Service-Account und Status;
   der Schlüssel wird nicht wieder angezeigt oder zum Download angeboten.
4. **Zugang löschen** entfernt alle Secret-Versionen aus dem Configurator. Das
   widerruft den Schlüssel bei STACKIT nicht. Ein Widerruf erfolgt separat in der
   STACKIT-Service-Account-Verwaltung.

<a id="optional-firewall-ha-administration"></a>

## Optionaler Administrationszugang für Firewall-HA

Verwende den aktuellen Appliance-Login, kein gewünschtes künftiges Passwort. Ein
frisch gestartetes gepinntes Image behält seinen Image-Zugang, bis ein Betreiber
ihn ändert; das Speichern des Profils legt weder Benutzer an noch konfiguriert es
eine VM. Prüfe beide WAN-Login-Seiten im Connectivity-Projekt. Hat ein Apply die
VMs bereits erstellt, das Profil korrigieren und eine neue Vorbereitung/einen
neuen Plan mit dem erhaltenen Checkpoint verwenden; weder VMs neu erstellen noch
den verbrauchten gespeicherten Plan erneut ausführen.


Aktiviere beim Anlegen des Profils **OPNsense-Administrationszugang für Firewall-HA
hinterlegen** und trage den bestehenden GUI-Administrator samt Passwort für beide
Appliances ein. Einzelne Firewall-Instanzen benötigen diesen zusätzlichen Zugang
nicht. Das Speichern setzt oder rotiert **kein** Appliance-Passwort; die Angaben
müssen zum gepinnten Image beziehungsweise zu den separat administrierten
Appliances passen.

Der Administrationszugang wird zusammen mit dem Service-Account-Schlüssel im
gleichen eigentümer-/mandantengebundenen Secret gespeichert, niemals in
Konfiguration, tfvars, Assistant-Vorschlägen, Browser-Storage oder Profilantworten.
PostgreSQL enthält nur das durch Migration `059_firewall_administration.sql`
ergänzte Merkmal `firewall_administration_configured`. Benutzername und Passwort
werden nicht wieder an die UI ausgeliefert. Das Passwortfeld wird nach jedem
Speicherversuch geleert.

Erstelle mit diesem Profil eine **neue Vorbereitung und einen neuen Plan**.
Die unveränderliche Vorbereitung bindet Profil, Secret-Version, Schlüsselidentität
und Administrationsmerkmal; der Runner erhält die Werte nur für einen autorisierten
HA-Auftrag. Alte HA-Vorbereitungen und Pläne erhalten diese Bindung nicht nachträglich.
`firewall_administration_required` verlangt daher ein neues Profil, eine neue
Vorbereitung und einen neuen Plan, nicht bloß einen weiteren Apply-Versuch.
Bestehende Konfigurationen und Plan-Nachweise bleiben erhalten.

Dies ermöglicht native Firewall-/HA-Infrastruktur, nicht Firewall-Policy,
API-Key-Bootstrap oder VPN-PSKs. Apply benötigt weiterhin eine ausdrückliche
Freigabe des gespeicherten Plans und alle Quell-, State-, Organisations- und
Berechtigungsprüfungen. Lokale Vertragstests qualifizieren weder echte
Appliance-Erreichbarkeit noch HA-Failover; dafür ist ein separat genehmigter
Umgebungstest erforderlich. Siehe [Plan-Ausführung](plan-execution.de.md).

Unterstützt wird zunächst der Key Flow mit eingebettetem RSA-Schlüssel ab 2048 Bit.
Dateien mit deaktiviertem oder bereits abgelaufenem Schlüssel, widersprüchlichen IDs,
fehlendem privaten Schlüssel oder unbekannter Audience werden abgewiesen. Diese
Prüfung bestätigt nur das Dateiformat und lokale Schlüssellesbarkeit. Ein gültiges
Format beweist weder aktuelle STACKIT-Rechte noch Übereinstimmung mit dem bei STACKIT
registrierten öffentlichen Schlüssel. Status daher ausdrücklich **Berechtigungen
noch nicht geprüft**. Separate PEM-Dateien, WIF, Rotation im vorhandenen Profil,
Delegation und automatische Cloud-Rechteprüfung folgen später.

[Offizielles STACKIT-Schlüsseldateiformat](https://docs.stackit.cloud/platform/access-and-identity/service-accounts/how-tos/manage-service-account-keys/).

<a id="data-and-access"></a>

## Daten und Zugriff

- `lzc.credential_profiles` enthält ausschließlich Metadaten: UUID, Mandant,
  Eigentümer, Profilname, Service-Account-Mail, Key-ID, Speicherstatus und Zeitstempel.
- Migration `002_credential_profiles.sql` läuft über den vorhandenen separaten
  CF-Migrations-Task als `configurator_migration`. Die Laufzeitrolle bleibt ohne
  Tabellenbesitz und ohne BYPASSRLS. Keine neue Cloud-Ressource oder manuelle
  Rechteerweiterung erforderlich; bestehende IaC-provisionierte Dienste werden genutzt.
- Forced RLS verlangt aktuellen Mandanten, Mitgliedschaft und Eigentümer. Auch
  andere Administratoren desselben Mandanten sehen oder löschen persönliche Profile
  nicht. Anlegen verlangt `admin` oder `deployer`. Rollen/Identität stammen aus der
  Backend-Session, niemals aus dem Request-Body.
- Secret-Pfad in der dedizierten Configurator-Instanz:
  `configurator/tenants/<tenant>/users/<user>/credentials/<profile>`.
  UUIDs werden serverseitig erzeugt/validiert. Secret-Daten binden Mandant, Benutzer,
  Profil und Typ; keine GitHub-Sessionbindung, damit Profile nach erneutem Login bleiben.
- Die UI sendet die Datei nur mit explizitem Speichern über HTTPS. Kein Git-Commit,
  kein Browser-Storage, kein Query-Parameter, kein Secret-Download-Endpunkt. Der
  Datei-Input wird nach dem Versuch geleert; Navigation/Abmeldung entfernt die
  Komponente. JavaScript garantiert keine physische Speicherlöschung.
- GET listet Metadaten. POST und DELETE benötigen Session, exakte Origin und CSRF.
  `Cache-Control: no-store`; keine Body-/Secret-/Parserfehler in Anwendungslogs.
- Maximal 20 Profile pro Benutzer und Mandant; konkurrierendes Anlegen wird durch
  einen PostgreSQL-Advisory-Lock beim Reservieren serialisiert. UI-Dateilimit 24 KiB,
  API-Bodylimit 32 KiB. Keine automatische Wiederholung von POST.

Der App-Benutzer hat die bereits genehmigten instanzweiten Secrets-Manager-Rechte.
Die Trennung persönlicher Secrets wird durch Backend-Pfade, Session und Datenbank-RLS
implementiert; es bestehen noch keine separaten Vault-Policies pro Mandant. Ein
kompromittiertes Backend liegt damit weiterhin innerhalb der Vertrauensgrenze.

<a id="errors-and-deletion"></a>

## Fehler und Löschung

Vor dem Secret-Schreiben wird ein `pending`-Metadatensatz dauerhaft reserviert.
Danach sperrt eine Transaktion genau diese Zeile, schreibt mit Vault-CAS `0` und
setzt bei Erfolg `stored`. Create/Delete können dasselbe Profil dadurch nicht
während des Schreibens gegenseitig entfernen. Nach Crash oder unklarer Antwort
bleibt mindestens der Metadatensatz zur Bereinigung erhalten. `pending` bedeutet
nicht verwendbar; UI bietet Löschen und Neuanlegen, keine blinde Wiederholung.

Löschen sperrt die autorisierte Zeile, entfernt zuerst Vault-Metadaten einschließlich
aller Secret-Versionen und danach den DB-Datensatz. 404 beim Secret-Löschen gilt als
bereits entfernt. Bei Abbruch kann ein Metadatensatz verbleiben, dessen Secret schon
fehlt; Löschen ist wiederholbar. Der Runner darf sich deshalb niemals allein
auf `stored` verlassen, sondern muss Existenz, Secret-Identität und Berechtigung vor
jeder Verwendung erneut prüfen. Der authentifizierte Job-Broker prüft dies vor der
Übergabe an einen autorisierten Auftrag; einen allgemeinen Secret-Leseendpunkt gibt
es nicht.
Vault-Login-Tokens werden nach jeder Operation widerrufen, auch bei Fehlern.

<a id="acceptance-and-further-work"></a>

## Abnahme und weitere Arbeit

- [x] Schlüsseldatei formal und kryptografisch lokal prüfen.
- [x] Persönliche Profile anlegen, auflisten und löschen; kein Schlüssel-Leseendpunkt.
- [x] Session-/CSRF-/Identitätsinjektions- und Secret-Pfad-Negativtests.
- [x] Echtes PostgreSQL: fremde Mandanten, fremde Eigentümer im selben Mandanten,
  fehlende Rolle, kein Secret in Metadaten und wiederholbare Fehlerbereinigung.
- [x] Feature-Branch-Release inklusive Migration auf lzc-dev abnehmen.
- [x] Persönliches Profil über die live bereitgestellte UI abnehmen (Benutzerbestätigung).
- [x] STACKIT-Authentifizierung und lesende Organisationsprüfung ergänzen; [Ablauf und Abnahme](deployment-preparation.de.md).
- [x] Feste Accelerator-Referenz und unveränderliche Konfiguration in einer Vorbereitung binden; Cloud-/Plan-Qualifizierung bleibt offen.
- [ ] Kundenbezogenen Remote State, Runner, Queue, Plan und expliziten Apply ergänzen.
- [ ] Rotation, automatische Bereinigung, Audit-Ereignisse und Delegationen ausbauen.

Die Betreiber-Schlüsseldatei aus dem Repository-Root wird nicht als Benutzerprofil
importiert. Lokale Tests nutzen nur generierte oder künstliche Testschlüssel.

<a id="technical-release-acceptance"></a>

## Technische Release-Abnahme

Code-Commit `629fab6` auf `feature/landing-zone-configurator`.
[Validierung 36706267168](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36706267168)
und [Release 36706267163](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36706267163)
erfolgreich. 38 Anwendungstests, neun echte PostgreSQL-Tests und 14 Browserfälle
bestanden. Migration und CF-Verbindungstests zu PostgreSQL und Secrets Manager grün.
Mobile Profilverwaltung visuell anhand des Test-Screenshots geprüft.
Live bestätigt: `/credentials`, Reload, mobile Breite, keine Browserfehler und
401 für anonymes GET/POST/DELETE. Kein echter Schlüssel für die Live-Abnahme hochgeladen;
der persönliche Upload durch den Benutzer bleibt ein separater Abnahmepunkt.

<a id="correction-current-stackit-accounts-key-format"></a>

## Korrektur: aktuelles STACKIT-Accounts-Schlüsselformat

Die ursprüngliche Audience-Allowlist berücksichtigte nur die älteren Service-Account-
Hosts und wies gültige Dateien mit `credentials.aud = https://accounts.stackit.cloud`
zurück. Die Validierung akzeptiert nun auch diese Audience und bewahrt das optionale
`credentials.tokenEndpoint`, insbesondere `https://accounts.stackit.cloud/oauth/v2/token`.
Nur ausdrücklich bekannte HTTPS-Endpunkte sind zulässig; keine beliebigen Upload-URLs.
Regressionstest: aktuelles Format wird akzeptiert und vollständig an den Secret-Store
übergeben; manipulierte Token-Endpunkte werden abgewiesen. Bestehende ältere Dateien
ohne `tokenEndpoint` bleiben unterstützt. Ein abgewiesener Upload hat keinen Profil-
oder Secret-Schreibvorgang ausgelöst.

Quellen: [STACKIT Token-Abruf](https://docs.stackit.cloud/platform/access-and-identity/service-accounts/how-tos/get-access-token/),
[SDK-Unterstützung für tokenEndpoint](https://github.com/stackitcloud/stackit-sdk-go/releases/).

Fix-Abnahme: Commit `6c95098`, [Validierung 36711832436](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36711832436)
und [Release 36711832452](https://github.com/stackitcloud/stackit-landing-zone/actions/runs/36711832452)
erfolgreich. 39 Anwendungstests grün. Die vorhandene lokale STACKIT-Schlüsseldatei
besteht die Formatprüfung einschließlich Erhalt des Token-Endpunkts; dabei kein
Upload und keine Ausgabe von Schlüsselinhalten. Live-Seite und anonymer Zugriffsschutz
nach Release geprüft; persönliche erneute Upload-Abnahme bleibt beim Benutzer.

Aktueller Folgestand: [Zugangstest und Deployment-Vorbereitung](deployment-preparation.de.md). Die oben beschriebene ursprüngliche Ablage wird jetzt um interne Secret-Lesezugriffe ausschließlich für autorisierte Prüfungen erweitert; Rohschlüssel bleiben für den Browser unzugänglich.

## Workload Identity Federation · Nachweis auf Dev

Am 3. Dezember 2026 hat ein isolierter Dev-Service-Account einen signierten Nachweis des Configurator-Dev-Ausstellers gegen ein STACKIT-Zugriffstoken getauscht. Ein lesender OpenTofu-Plan konnte damit über den STACKIT-Provider sein eigenes Projekt abrufen. STACKIT lehnte Nachweise für einen anderen Workspace und ein anderes Zugangsprofil ab. Nach dem Widerruf konnte der alte RSA-Schlüssel kein neues Token mehr anfordern. Derselbe föderierte Plan lief weiterhin erfolgreich. Die temporäre Projekt-Leseberechtigung wurde anschließend entfernt. Der Test verwendete einen Signaturschlüssel außerhalb der gehosteten Anwendung.

![Zielarchitektur mit Speicherorten und Datenfluss beim föderierten Zugang](architecture/workload-federation.de.svg)

Die Grafik zeigt den vorgesehenen Ablauf im SaaS-Betrieb. Für die Produktionsmigration, gehostete Plan- und Apply-Läufe, zeitgesteuerte Aufträge und bestehende Zugangsdaten in State und Sicherungen stehen die Nachweise noch aus. Mit Föderation entfällt die Hinterlegung eines Kunden-RSA-Schlüssels. Wer den SaaS-Aussteller kontrolliert, kann weiterhin die vom Kunden delegierten Rechte nutzen.
