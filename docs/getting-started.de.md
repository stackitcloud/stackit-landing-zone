<a id="getting-started"></a>
# Erste Schritte

[English](getting-started.md) | [Deutsch](getting-started.de.md)

Diese Anleitung führt Sie durch die Bereitstellung der STACKIT Landing Zone von Grund auf.

> [!NOTE]
> Die Module in diesem Terraform-Repository sind nicht zur direkten Nutzung vorgesehen. Klonen Sie das Repository und passen Sie die Module an Ihre konkreten Anforderungen an. Es gibt keine Garantien für Migrationspfade oder dafür, dass die Module unverändert bleiben.

<a id="prerequisites"></a>
## Upgrade von Bucket-Namen und Observability-Einstellungen

Bucket-Namen gelten STACKIT-weit. Der Standard `bucket_naming = "project-id"`
enthält jetzt die vollständige ID des jeweiligen Management- oder Anwendungsprojekts.
Nur der lesbare Präfix wird auf insgesamt höchstens 63 Zeichen gekürzt.
Die State-Adressen bleiben stabil, Bucket-Namen sind jedoch unveränderlich:
**Vor dem Upgrade einer Installation mit vorhandenen bisherigen Bucket-Namen
`bucket_naming = "legacy"` setzen**, sofern keine separate Ersetzung bzw.
Daten-/Backend-Migration geprüft wurde. Es gibt keine automatische Datenmigration
oder State-Neuanlage. Ein teilweise ausgeführtes Deployment ohne Buckets kann
Projekt und Checkpoint mit dem neuen Standard beibehalten. Vor Apply einen neuen
vollständigen Plan prüfen.
Siehe [Issue #127](https://github.com/stackitcloud/stackit-landing-zone/issues/127).

Zentrale Observability-Aufbewahrungswerte sind optional/null und verwenden sonst
die Servicestandards. Monitoring unterstützt keine Logs-/Trace-Aufbewahrung;
Frontend und MetricsEndpoint keine Aufbewahrungsüberschreibungen. Explizite Werte
müssen innerhalb der Servicegrenzen liegen (ganze Tage: Logs/Traces 1–30,
Metriken/Downsampling 1–780). Das native Root weist diese unzulässigen Kombinationen
vor der Ressourcenbereitstellung zurück.

## Voraussetzungen

- Eine **STACKIT-Organisation**, in der Ihr Benutzerkonto registriert ist
- **Owner-Berechtigungen** auf der STACKIT-Organisation
- Installierte **STACKIT CLI** ([Installationsanleitung](https://github.com/stackitcloud/stackit-cli/blob/main/INSTALLATION.md))
- Installiertes **OpenTofu** (>= 1.10) oder **Terraform** (>= 1.10)
- **`bash`, `curl` und `jq`** auf dem Rechner, auf dem OpenTofu läuft, nur für die Variante Hub-Spoke + Firewall. API-Schlüssel-Bootstrap und HA-Konfiguration sind Shell-Provisioner; die HA-Skripte verwenden `jq`

> [!NOTE]
> Diese Anleitung verwendet durchgehend `tofu`-Befehle. Wenn Sie Terraform verwenden, ersetzen Sie `tofu` durch `terraform` – alle Befehle funktionieren identisch.

<a id="deployment-flavours"></a>
## Bereitstellungsvarianten

Unter `src/config/` stehen acht vollständige, einsatzbereite Konfigurationen bereit:

| Variante | Konfigurationsdatei | Beschreibung |
| --- | --- | --- |
| **Standalone** | `standalone.tfvars` | Nur Governance, Management, DevOps und öffentliche Landing Zones. Keine Network Area oder Firewall. |
| **Hub-Spoke** | `hub-and-spoke.tfvars` | Ergänzt einen Connectivity-Hub mit Network Area und DNS-Zonen. Corporate Landing Zones verbinden sich über die Network Area. |
| **Hub-Spoke + Firewall** | `hub-and-spoke-firewall.tfvars` | Vollständige Hub-Spoke-Topologie mit einer OPNsense-Firewall-Appliance an der WAN-/LAN-Grenze. |
| **Regulated and Shared** | `hub-and-spoke-multi-area.tfvars` | Trennt regulierte Workloads von gemeinsam genutzten Workloads mit unterschiedlichen Sicherheitsanforderungen. |
| **Finance and Research** | `hub-and-spoke-finance-research.tfvars` | Isoliert Geschäftsbereiche mit unterschiedlichen Eigentümern, Adressplänen und Konnektivitätsanforderungen. |
| **Prod/Nonprod + Firewalls** | `hub-and-spoke-prod-nonprod-firewall.tfvars` | Dedizierte SNAs und OPNsense-Appliances für Produktion und Nichtproduktion. |
| **Tenant Isolation** | `hub-and-spoke-tenant-isolation.tfvars` | Trennt drei Mandanten, die eine gemeinsame unternehmensweite STACKIT-Organisation nutzen. |
| **Multi-Region** | `hub-and-spoke-multi-region.tfvars` | Stellt unabhängige Connectivity-Hubs, Landing Zones und Platform-Kubernetes-Cluster in `eu01` und `eu02` bereit. |

Wählen Sie die Variante, die Ihren Anforderungen entspricht, und passen Sie die entsprechende `.tfvars`-Datei vor der Bereitstellung an (Schritt 7). Aktualisieren Sie mindestens `owner_email`, `organization_id`, `company_name` und `company_code`.

Die Multi-SNA-Szenariodateien sind vollständige Konfigurationen. Ersetzen Sie vor dem Anwenden die Platzhalterwerte für `owner_email`, `company_name`, `company_code` und `organization_id`. Die Area-Schlüssel sind nur Beispiele; wählen Sie stabile Schlüssel passend zu Ihrer Grenze. Entscheidungshilfen und Einschränkungen stehen unter [Mehrere Network Areas](architecture.de.md#multiple-network-areas).

Das Szenario Prod/Nonprod + Firewalls erstellt eine Appliance pro SNA. Seine OPNsense-Richtlinien müssen derzeit nach dem Bootstrap für jede Appliance konfiguriert werden; der einzelne `firewall_config`-Block wird nicht automatisch verteilt.

Die Firewall-Variante benötigt einen zusätzlichen Schritt: Die Appliance startet unkonfiguriert, ihre Richtlinie wird in einem zweiten Apply aus dem anfangs auskommentierten `firewall_config`-Block derselben `.tfvars`-Datei übertragen. Bis dahin filtert sie nichts, und ihre Web-GUI ist aus dem Internet erreichbar – siehe [OPNsense-Firewall konfigurieren](#configure-opnsense-firewall). Standardmäßig wird eine einzelne Appliance bereitgestellt, die als Standardroute jeder Corporate Landing Zone ein Single Point of Failure ist. Der auskommentierte Block `connectivity.firewall.ha` macht daraus ein aktives/passives CARP-Paar – siehe [Firewall hochverfügbar machen](#make-the-firewall-highly-available).

Beide Hub-Spoke-Varianten können zusätzlich ein Site-to-Site-IPsec-VPN im Hub terminieren. Es ist standardmäßig deaktiviert – siehe den auskommentierten Block `connectivity.vpn` in der `.tfvars`-Datei und [Site-to-Site-VPN](architecture.de.md#site-to-site-vpn-optional). Lesen Sie bei Verwendung der Firewall-Variante zuerst, [welchen Verkehr die Firewall tatsächlich sieht](architecture.de.md#what-goes-through-the-firewall), bevor Sie sich bei der VPN-Inspektion auf sie verlassen.

> [!NOTE]
> Dieser Ansatz mit einem einzelnen Root-Modul eignet sich gut für kleinere Umgebungen. Bei größerem Umfang – typischerweise über 10 Landing Zones – können STACKIT-API-Ratenlimits bei Applies sowie langsamere Plan-/Refresh-Zyklen durch eine wachsende State-Datei auftreten. Werkzeuge wie [Terragrunt](https://terragrunt.gruntwork.io/), [Terramate](https://terramate.io/) oder [Spacelift](https://spacelift.io/) können helfen, indem sie Landing Zones in isolierte State-Dateien aufteilen und Root-Modulaufrufe mit geeigneter Parallelitätssteuerung orchestrieren. Wenden Sie sich bei einer größeren Unternehmensbereitstellung an [STACKIT](https://stackit.de) oder einen Partner mit verifizierter Landing-Zone-Lösung im [STACKIT Marketplace](https://marketplace.stackit.cloud/de/catalog?marketplaceFilters=industries:Service%20%26%20IT%20Provider,deliveryMethod:PROFESSIONAL_SERVICE,categories:DevOps).

## Einen Configurator-Export verwenden

Du kannst den Configurator ausschließlich zum Auswählen und Anpassen einer
Ausgangskonfiguration einschließlich ihrer Application-Landing-Zone-Templates
nutzen. Unter **Konfigurationen → Prüfen** wählst du **Accelerator-Beispiel
herunterladen**. Die Datei `landing-zone.tfvars` ist eine gewöhnliche native
Eingabedatei für den gemeinsamen Root `src/`. Danach sind weder Configurator,
Runner, Datenbank, Veröffentlichung noch Bestellung erforderlich. Im Header steht
die Accelerator-Quelle des Exports; verwende einen kompatiblen Repository-Stand,
wie bei den mitgelieferten Beispielen.

Der Download enthält die Plattform und **je ein konkretes Beispiel pro
Application-Template**: Public/Corporate unter `landing_zones`, Sandboxes unter
`sandboxes` und konfigurierte Namespace-Dienste unter
`landing_zone_namespace_services`. Granulare Rechteprofile werden als native
`custom_roles`, `role_assignments` und `automation_role` ausgegeben. Bei granularen
Profilen ist `owner_email` der zentrale initiale Projekt-Owner; der beispielhafte
Application-Benutzer steht in `role_assignments`. Zur Ausführung müssen keine
Template-Policies oder Kontextbindungen mehr interpretiert werden.

Prüfe oder entferne vor der Bereitstellung die Beispielprojekte und ersetze
`@example.com`-Adressen (gegebenenfalls auch den zentralen Owner-Platzhalter),
Projektnamen und -kürzel, Organisationsreferenzen und weitere umgebungsspezifische
Angaben. Bestelleingaben verwenden ihre konfigurierte Vorauswahl. Eine
Pflichteingabe ohne Vorauswahl verwendet den ersten erlaubten Auswahlwert oder
die entsprechende Beispieleinstellung. Prüfe insbesondere Stage und
Service-Leistungsklassen. Auswahlmöglichkeiten und Self-Service-Freigaberichtlinien
werden nicht zu Terraform-Zugriffskontrollen. Template-Regionen müssen zur nativen
Plattform passen: Public/Corporate in einer anderen Region benötigen eine passende
`connectivity_regions`-Konfiguration; Sandboxes verwenden die Plattformregion.
Der Download meldet unpassende Regionen, statt sie stillschweigend zu ignorieren. Eine symbolische Observability-
Netzbindung muss vor dem Export durch explizite Zugriffsquellen ersetzt werden;
sie wird niemals stillschweigend als unbeschränkte ACL exportiert. Externe
Zugangsdaten stellst du wie unten beschrieben bereit; gespeicherte Deployment-
Geheimnisse des Configurators sind nicht im Download enthalten.

Führe Bootstrap und Backend-Einrichtung wie unten beschrieben durch und verwende
anschließend den Download anstelle einer Datei aus `config/`. Nach der
Initialisierung im Verzeichnis `src/`:

```sh
tofu plan -var-file=/pfad/zu/landing-zone.tfvars -out=landing-zone.tfplan
tofu apply landing-zone.tfplan
```

Für eine weitere Application Landing Zone kopierst du einen Eintrag mit einem
**neuen stabilen Map-Schlüssel**, Projektnamen und Projektkürzel. Prüfe Owner,
Rollenzuweisungen, Netzwerk und Dienste und führe erneut Plan/Apply mit demselben
State aus. Behalte bereits bereitgestellte Einträge und ihre Schlüssel bei:
Entfernen oder Umbenennen kann Löschungen oder Ersetzungen planen. Ein neuer
Configurator-Download ist ein neues Beispiel und kein automatisch mit deiner
lokalen Bereitstellung zusammengeführtes Update. Verwende dieses Beispiel für den
gemeinsamen Root nicht mit bestehenden separaten Configurator-Application-States.

Speichern und gehostete Plattform-Plans im Configurator behandeln Application-
Templates weiterhin separat. Nur dieser ausdrückliche Download macht daraus
native Beispielprojekte.


---

<a id="step-by-step-deployment"></a>
## Schrittweise Bereitstellung

<a id="1-clone-the-repository"></a>
### 1. Repository klonen

```bash
git clone https://github.com/stackitcloud/stackit-landing-zone.git
cd stackit-landing-zone/src
```

<a id="2-download-the-opnsense-firewall-image-hub-spoke--firewall-only"></a>
### 2. OPNsense-Firewall-Image herunterladen (nur Hub-Spoke + Firewall)

Das [OPNsense-Repository](https://github.com/stackitcloud/stackit-landing-zone-opnsense)
dokumentiert die Image-Prüfung und veröffentlicht [signierte Release-Metadaten](https://github.com/stackitcloud/stackit-landing-zone-opnsense/releases).
Die QCOW2-Datei selbst liegt im STACKIT Object Storage. Der Accelerator enthält
den [signierten Katalogstand](../bin/opnsense/snapshot.json) und den öffentlichen
Ed25519-Schlüssel. Du brauchst weder den Configurator noch einen zweiten Checkout.

Für eine neue Firewall benötigst du Node.js ab Version 22. Wechsle ins Verzeichnis
`src/`. Führe `select` einmal je Deployment aus und wähle dafür jeweils eine
eigene Lockdatei. Sie enthält die Release-ID und die Prüfsummen. Eine vorhandene
Lockdatei wird nicht überschrieben.
`prepare` lädt bei Bedarf das ausgewählte Image nach `src/firewall-image.qcow2`.
Dafür benötigt dein Rechner oder CI-Runner HTTPS-Zugriff auf
`opnsense.object.storage.eu01.onstackit.cloud` (Port 443).

```bash
node ../bin/opnsense-image.mjs select ./opnsense.lock.json
node ../bin/opnsense-image.mjs prepare ./opnsense.lock.json
```

Bewahre die Lockdatei und den genauen Accelerator-Stand zusammen mit dem Plan
auf. Führe `prepare` mit derselben Lockdatei vor jedem Plan und Apply aus,
auch auf einem neuen Rechner. Der Befehl prüft Katalog, Moduldateien,
Provider-Versionen und Image-Prüfsumme. Eine passende Datei wird erneut
verwendet. Bei abweichendem Inhalt bricht der Befehl ab. Mit `verify` anstelle
von `prepare` prüfst du eine vorhandene Datei ohne Download. Bei einer älteren
Installation ohne Lockdatei behältst du den ursprünglichen Checkout und das
Image bei, bis Version und SHA-256 eindeutig zugeordnet sind. Die aktuelle
Stable-Version gibt keinen Aufschluss über ein früher installiertes Image.

Das Modul lädt die Datei beim Anlegen der STACKIT-Image-Ressource hoch. Beide HA-Knoten verwenden deren Image-ID für ihre Boot-Volumes. Eine neue Datei am selben Pfad aktualisiert weder das registrierte Image noch laufende Firewalls. Auch ein später ergänzter HA-Knoten verwendet die vorhandene Image-ID. Plane Firmware-Upgrades bestehender Appliances separat: Sichere die Konfiguration beider Knoten, aktualisiere den Backup-Knoten, prüfe die Verkehrsübernahme und aktualisiere dann den Primary. Eine erzwungene Ersetzung des gemeinsamen Images kann beide Boot-Volumes und Server ersetzen. [OPNsense-Anleitung für HA-Upgrades](https://docs.opnsense.org/manual/how-tos/carp.html)

Für eine neue Firewall die gewünschte Administrator-Anmeldung **vor dem ersten
Apply** festlegen. Wähle ein individuelles Passwort. Mit den ausgelieferten Standardwerten entspricht das Zielpasswort bereits dem gemeinsamen Image-Passwort. Die Initialisierung kann dann erfolgreich enden, ohne es zu ändern. Halte das Passwort außerhalb versionierter tfvars:

```bash
export TF_VAR_firewall_admin_username=root
read -rsp 'Neues Firewall-Administratorpasswort: ' TF_VAR_firewall_admin_password
export TF_VAR_firewall_admin_password
printf '\n'
```

Der VM-Erstellungsschritt meldet sich mit dem vorhandenen Image-Zugang an,
initialisiert und verifiziert den gewünschten Administrator und endet vor
API-Schlüssel-Erzeugung und HA-Konfiguration. Bei eigenem Benutzernamen legt er
einen vollberechtigten Administrator an und setzt auch das beibehaltene
`root`-/Image-Konto auf das konfigurierte Passwort. Das bekannte Image-Passwort
funktioniert danach nicht mehr. Bestehende VMs werden weder durch ein normales
Apply noch durch Änderungen dieser Variablen zurückgesetzt. Ihre Passwörter
explizit auf der Appliance rotieren. Bei Ersatz einer VM läuft die
Initialisierung erneut.

`firewall_bootstrap_username` und `firewall_bootstrap_password` wählen die
vorhandene Image-Anmeldung, wenn sie vom ausgelieferten Image abweicht. Sie sind
von den gewünschten `firewall_admin_*`-Werten getrennt. Mit
`firewall_admin_password = null` entfällt die Initialisierung für ein bereits
konfiguriertes Image mit separat bereitgestellten API-Zugängen. Eigene Passwörter
dürfen höchstens 72 UTF-8-Bytes umfassen, da OPNsense standardmäßig bcrypt nutzt.
Die Initialisierung benötigt Python 3 und Zugriff auf den öffentlichen
HTTPS-Endpunkt der neuen Appliance. Sie verwendet wie der API-Schlüssel-Bootstrap
das selbstsignierte Zertifikat des Images.

<a id="3-authenticate-with-stackit"></a>
### 3. Bei STACKIT authentifizieren

Melden Sie sich interaktiv über den Browser an:

```bash
stackit auth login
```

<a id="4-create-a-temporary-bootstrap-project"></a>
### 4. Vorübergehendes Bootstrap-Projekt erstellen

Ein kurzlebiges Projekt wird benötigt, um das erste Dienstkonto für die Terraform-/OpenTofu-Authentifizierung zu erstellen:

```bash
# get the organization id
stackit organization list

# create the project
stackit project create --name tmp-bootstrap --parent-id <ORGANIZATION_ID>
```

Notieren Sie die `project_id` aus der Ausgabe.

<a id="5-create-a-bootstrap-service-account"></a>
### 5. Bootstrap-Dienstkonto erstellen

```bash
stackit service-account create --name bootstrap-sa --project-id <PROJECT_ID>

# Grant the service account owner permissions at the organization level so it can provision all resources:
stackit organization member add <SERVICE_ACCOUNT_EMAIL> --role organization.owner --organization-id <ORGANIZATION_ID>
```

<a id="6-configure-service-account-credentials"></a>
### 6. Dienstkonto-Zugangsdaten konfigurieren

Erstellen Sie einen Dienstkontoschlüssel und konfigurieren Sie ihn für den STACKIT-Terraform-Provider:

```bash
mkdir -p ~/.stackit
stackit service-account key create --email <SERVICE_ACCOUNT_EMAIL> --project-id <PROJECT_ID> -y --verbosity error > ~/.stackit/credentials.json

export STACKIT_SERVICE_ACCOUNT_KEY_PATH=/home/<USER>/.stackit/credentials.json
```

> [!IMPORTANT]
> `STACKIT_SERVICE_ACCOUNT_KEY_PATH` muss über Terminalsitzungen hinweg erhalten bleiben.

> [!NOTE]
> `~` funktioniert nicht als Referenz auf das Home-Verzeichnis. Bei Verwendung von mise können Sie den Export von `STACKIT_SERVICE_ACCOUNT_KEY_PATH` weglassen.

Alle unterstützten Authentifizierungsmethoden finden Sie in der [Dokumentation des STACKIT-Terraform-Providers](https://registry.terraform.io/providers/stackitcloud/stackit/latest/docs).

<a id="7-configure-variables"></a>
### 7. Variablen konfigurieren

Kopieren und bearbeiten Sie die `.tfvars`-Datei passend zu Ihrem Bereitstellungsszenario:

```bash
cp config/standalone.tfvars terraform.auto.tfvars
```

Passen Sie die Werte an Ihre Organisation an. Erforderliche Variablen:

| Variable | Beschreibung |
| --- | --- |
| `owner_email` | In STACKIT registrierte E-Mail-Adresse des technischen Eigentümers |
| `company_name` | Unternehmensname für die Ordnerbenennung |
| `company_code` | Kurzes Präfix für Ressourcennamen (z. B. `exc`) |
| `organization_id` | ID des Root-Organisationscontainers |

<a id="8-initialize-opentofuterraform"></a>
### 8. OpenTofu/Terraform initialisieren

```bash
tofu init
```

<a id="9-deploy-the-landing-zone"></a>
### 9. Landing Zone bereitstellen

Wenn Sie den Block `connectivity.vpn` aktiviert haben, exportieren Sie zuerst die Pre-Shared Keys als Umgebungsvariable. Sie werden bewusst nicht in den `tfvars` gespeichert:

```bash
export TF_VAR_vpn_pre_shared_keys='{"onprem"={"tunnel1"="<20+ chars>","tunnel2"="<20+ chars>"}}'
```

> [!NOTE]
> Wenn Sie die mitgelieferte OPNsense-Firewall bereitstellen, folgen Sie anschließend unbedingt [OPNsense-Firewall konfigurieren](#configure-opnsense-firewall). Bis dahin filtert die Appliance nichts und ihre Web-GUI antwortet auf der öffentlichen IP.

Führen Sie in jedem Fall OpenTofu aus, um die Infrastruktur bereitzustellen:

```bash
tofu apply
```

Prüfen Sie den Plan und bestätigen Sie mit `yes`.

> [!NOTE]
> Falls Sie Ihre tfvars-Datei nicht mit dem Suffix `.auto.tfvars` kopiert haben, geben Sie sie ausdrücklich an: `tofu apply -var-file ./config/<flavor>.tfvars`

---

<a id="migrating-state-to-the-created-backend"></a>
## State in das erstellte Backend migrieren

Nach dem ersten erfolgreichen Apply hat das Management-Modul einen S3-Bucket für Remote-State und ein Dienstkonto für die laufende Automatisierung erstellt. Migrieren Sie zu diesem Backend, um Zusammenarbeit im Team zu ermöglichen.

<a id="10-enable-the-s3-backend"></a>
### 10. S3-Backend aktivieren

Entfernen Sie die Auskommentierung des Blocks `backend "s3"` in `backend.tf` und passen Sie den Namen `bucket` an die Terraform-Ausgabe `management_bucket_name_tfstate` an:

```hcl
terraform {
  backend "s3" {
    bucket = "<MANAGEMENT_BUCKET_NAME_TFSTATE>"
    endpoints = {
      s3 = "https://object.storage.eu01.onstackit.cloud"
    }
    key                         = "terraform.tfstate"
    region                      = "eu01"
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
  }
}
```

Navigieren Sie im STACKIT Portal zum Management-Projekt → Secrets Manager → Secrets. Öffnen Sie das Secret mit dem Präfix `object_storage_credentials_` und kopieren Sie die Werte `ACCESS_KEY` und `SECRET_ACCESS_KEY`.

Setzen Sie die S3-Backend-Zugangsdaten:

```bash
export AWS_ACCESS_KEY_ID=<ACCESS_KEY>
export AWS_SECRET_ACCESS_KEY=<SECRET_ACCESS_KEY>
```

> [!IMPORTANT]
> Diese Werte müssen über Terminalsitzungen hinweg erhalten bleiben.

<a id="11-migrate-state"></a>
### 11. State migrieren

```bash
tofu init -migrate-state
```

Bestätigen Sie die Migration, wenn Sie dazu aufgefordert werden.

<a id="12-switch-to-the-management-service-account"></a>
### 12. Zum Management-Dienstkonto wechseln

Ersetzen Sie die Bootstrap-Zugangsdaten durch das vom Management-Modul erstellte Dienstkonto.

Navigieren Sie im STACKIT Portal zum Management-Projekt → Secrets Manager → Secrets. Öffnen Sie das Secret mit dem Präfix `service_account_key_`, kopieren Sie seinen Wert und speichern Sie ihn unter `/home/<USER>/.stackit/credentials.json`, wobei die Bootstrap-Zugangsdaten überschrieben werden.

> [!NOTE]
> Verwenden Sie den absoluten Pfad – `~` funktioniert hier nicht.

<a id="13-verify-the-migration"></a>
### 13. Migration prüfen

Führen Sie einen Plan aus, um zu bestätigen, dass keine Änderungen erkannt werden:

```bash
tofu plan
```

Die Ausgabe sollte `No changes. Your infrastructure matches the configuration.` zeigen.

> [!NOTE]
> Falls Sie Ihre tfvars-Datei nicht mit dem Suffix `.auto.tfvars` kopiert haben, geben Sie sie ausdrücklich an: `tofu plan -var-file ./config/<flavor>.tfvars`

---

<a id="cleanup"></a>
## Aufräumen

<a id="14-delete-the-bootstrap-project"></a>
### 14. Bootstrap-Projekt löschen

Das vorübergehende Bootstrap-Projekt mit dem Dienstkonto wird nicht mehr benötigt:

```bash
stackit project delete --project-id <BOOTSTRAP_PROJECT_ID>
```

> [!NOTE]
> Resource-Manager-Ordner bleiben gesperrt, bis ihre Projekte tatsächlich entfernt sind; STACKIT dokumentiert derzeit eine Wartezeit von bis zu sieben Tagen. Ein Destroy kann deshalb bei der Ordnerbereinigung stoppen, nachdem andere Ressourcen bereits entfernt wurden. Teil-State und unabhängigen Bereinigungszugriff erhalten. Das [Konzept zum gestuften Destroy](destroy-lifecycle-concept.de.md) beschreibt die vorgeschlagene Neuanlagensperre, den betrieblichen Workaround und den späteren Abschluss; eine automatische Phasensteuerung ist noch nicht ausgeliefert.

---

<a id="post-deployment-optional"></a>
## Nach der Bereitstellung (optional)

<a id="configure-opnsense-firewall"></a>
### OPNsense-Firewall konfigurieren

Schritt 9 startet die Appliance, lässt sie aber unkonfiguriert: Sie filtert nichts, und ihre Web-GUI antwortet auf der öffentlichen IP. Das Übertragen einer Richtlinie ist ein **zweites Apply**, da der API-Schlüssel aus der Appliance-Anmeldung abgeleitet wird und eine Provider-Konfiguration aufgelöst sein muss, bevor eine Ressource geplant wird. Ein während eines Apply erstellter Schlüssel kann den Provider daher nicht im selben Lauf konfigurieren.

Was die Richtlinie bewirkt und welche Verkehrsrichtungen sie tatsächlich sehen kann, steht unter [Welcher Verkehr durch die Firewall fließt](architecture.de.md#what-goes-through-the-firewall).

> [!NOTE]
> Die Richtlinie wird mit dem Provider [`browningluke/opnsense`](https://registry.terraform.io/providers/browningluke/opnsense/latest/docs) übertragen. Er bildet das erweiterte Leseformat von OPNsense auf das Geschriebene zurück ab, sodass In-place-Updates und Drift-Erkennung funktionieren – der generische Provider `Mastercard/restapi` kann das nicht und macht Objekte faktisch nur einmal beschreibbar. Der Provider wird von der Community gepflegt und sein Autor rät vom Produktionseinsatz ab; berücksichtigen Sie dies, bevor Sie sich darauf verlassen.

**1. Richtlinie aktivieren**

Entfernen Sie die Auskommentierung des Blocks `firewall_config` in `config/hub-and-spoke-firewall.tfvars`. Er enthält Standardregeln: Internet-Egress mit NAT, Spoke-zu-Spoke auf HTTPS und ICMP beschränkt sowie die zwei Floating-Regeln, die die Web-GUI aus dem Internet nehmen.

Zwei Einträge benötigen Ihre Werte:

```hcl
# Public: OpenTofu runs outside the Network Area* — a workstation, or a CI runner on the public internet. This is the normal case for a first deployment, because nothing is inside the area yet. Traffic goes over the appliance's public address:

endpoint      = "https://<connectivity_firewall_public_ip>" # get it from running "tofu output connectivity_firewall_public_ip"
fw_management = {
  content = ["10.0.0.0/16", "<your public address>/32"] # get it eg by running "curl -s https://ifconfig.me" or better use a fixed ip range
}


# Private: OpenTofu runs inside the Network Area* — a CI runner in a landing zone, a jumphost, or an established site-to-site VPN. Nothing to look up: the LAN address is the default, and your source address is already covered by `10.0.0.0/16`:

# omit endpoint
fw_management = {
  content = ["10.0.0.0/16"]
}
```

> [!WARNING]
> Das System, das OpenTofu ausführt, muss vor diesem Apply vom Alias `fw_management` abgedeckt sein. Andernfalls trennt derselbe Lauf, der die GUI schließt, seinen eigenen API-Zugriff; die Wiederherstellung erfolgt über die serielle Konsole (`stackit server console <server-id> --project-id <connectivity-project-id>`).
>
> Eine dynamische Privat- oder Büroadresse ändert sich irgendwann und sperrt einen späteren Lauf aus.

**2. API-Schlüssel bootstrappen, dann Richtlinie übertragen**

```bash
tofu apply -var firewall_bootstrap=true && tofu apply -var firewall_bootstrap=true
```

Das erste `tofu apply` leitet den API-Schlüssel ab (und wartet dabei auf den Abschluss des mehrminütigen Appliance-Starts) und speichert ihn in `src/.firewall-api-credentials.json`, das von Git ignoriert wird. Das zweite `tofu apply` speichert ihn im Management-Secrets-Manager und überträgt Aliase, statische Routen, Regeln und NAT.

Zwei Läufe sind unvermeidbar: Der Provider benötigt den Schlüssel zur Plan-Zeit, und ein während eines Apply erstellter Wert kann keinen Provider im selben Lauf konfigurieren.

Der API-Schlüssel-Bootstrap verwendet die bei der VM-Erstellung initialisierte Administrator-Anmeldung. `firewall_admin_username` und `firewall_admin_password` müssen zur Appliance passen. Bei bestehenden Appliances ändert eine Anpassung der Variablen das Passwort nicht: zuerst explizit auf der Appliance rotieren, danach die geschützte Bindung aktualisieren. Die HA-Konfiguration verwendet diese Administrator-Anmeldung weiterhin.

**3. Bootstrap-Variable weglassen und Cache-Datei löschen**

Ab jetzt ist jedes Apply ein einfaches `tofu apply` ohne Variablen:

```bash
rm src/.firewall-api-credentials.json
tofu apply
```

**Schlüssel rotieren**

Ein erneuter Bootstrap widerruft jeden vorhandenen API-Schlüssel auf der Appliance und erstellt einen neuen. Dadurch wird die Kopie im Secrets Manager sofort ungültig. Der Folgeschritt ist deshalb nicht optional: Erhöhen Sie `firewall_api_secret_version` um eins, damit der neue Schlüssel geschrieben wird. Ohne diese Erhöhung schlägt der Lauf mit 401 fehl, statt unbemerkt einen unbrauchbaren Schlüssel zu behalten.

```bash
rm -f src/.firewall-api-credentials.json
tofu apply -var firewall_bootstrap=true   # mints the new key
# bump firewall_api_secret_version in your tfvars, then
tofu apply -var firewall_bootstrap=true   # writes it to the Secrets Manager
rm src/.firewall-api-credentials.json
```

<a id="make-the-firewall-highly-available"></a>
### Firewall hochverfügbar machen

Eine einzelne Appliance ist die Standardroute jeder Corporate Landing Zone; ihr Ausfall nimmt daher die Plattform offline. Entfernen Sie die Auskommentierung des Blocks `ha` in `connectivity.firewall`, um eine zweite Appliance in einer anderen Availability Zone als aktives/passives CARP-Paar bereitzustellen:

```hcl
ha = {
  backup_zone = "eu01-1" # must differ from firewall.zone
}
```

`tofu apply` erledigt anschließend den Rest. Es stellt das Backup bereit, meldet sich auf beiden Appliances an und schreibt deren knotenspezifische CARP-Einstellungen (Backup zuerst, Primary zuletzt, damit der Primary die Wahl gewinnt). Außerdem ergänzt es den Alias `fw_cluster` und die Regeln `allow-fw-carp` und `allow-fw-pfsync` in der Richtlinie – sie werden automatisch eingefügt, in den `.tfvars` ist nichts zu ergänzen.

Zwei Folgen sollten Sie vor der Aktivierung kennen:

- **Die Landing-Zone-Routen ändern sich.** `firewall_next_hop_ip` wird zur virtuellen CARP-IP (`.6` von `lan_network_range`) statt zur LAN-Adresse des Primary. Jede Corporate Landing Zone erhält deshalb im selben Apply eine umgeschriebene Standardroute. Rechnen Sie während der Routenaktualisierung mit einer kurzen Unterbrechung.
- **Die öffentliche IP führt kein Failover durch.** STACKIT bindet eine öffentliche IP 1:1 an eine NIC. Egress vom Backup wird auf dessen eigene Adresse übersetzt. Eingehende Portweiterleitungen bleiben auf dem Primary, bis Sie DNS auf `tofu output connectivity_firewall_backup_public_ip` umstellen. Langlebige ausgehende Verbindungen brechen für die Dauer eines Ausfalls ab; neue erholen sich innerhalb von Sekunden.

Was genau umschaltet und was gemessen wurde, steht unter [Hochverfügbarkeit](architecture.de.md#high-availability-optional).

> [!IMPORTANT]
> Die Backup-Appliance erhält bei der Erstellung dieselben konfigurierten Administrator-Zugangsdaten; ihre Web-GUI antwortet auf ihrer eigenen öffentlichen IP, bis die Richtlinie übertragen ist. Die obige Aussperrwarnung gilt für beide Knoten.

<a id="kubernetes-dns-automation-for-gateway-api-resources"></a>
### Kubernetes: DNS-Automatisierung für Gateway-API-Ressourcen

Native Unterstützung für `extensions.dns.gateway_api` ist seit v0.109.0 im STACKIT-Terraform-Provider verfügbar und standardmäßig aktiviert, sobald die SKE-DNS-Erweiterung mindestens eine Zone hat. Deaktivieren Sie sie ausdrücklich, wenn der Cluster keine Gateway-API-Ressourcen verwendet:

```hcl
platform_kubernetes = {
  my-cluster = {
    dns = {
      enabled     = true
      gateway_api = false
    }
    # ...
  }
}
```

Mit dem Standard `gateway_api = true` konfiguriert die SKE-DNS-Erweiterung ExternalDNS automatisch für Gateway-API-Ressourcen (`Gateway`, `HTTPRoute`). Sie müssen DNS-Einträge oder LoadBalancer-Endpunkte nicht mehr manuell verwalten beziehungsweise ermitteln.

> [!NOTE]
> Die SKE-DNS-Erweiterung installiert keine Gateway-API-CRDs. Die optionale Envoy-Gateway-Demo installiert sie automatisch. Installieren Sie für andere Gateway-API-Implementierungen kompatible CRDs separat. Sobald die CRDs verfügbar sind, wird ExternalDNS beim nächsten Cluster-Reconcile konfiguriert; ein zusätzliches OpenTofu-Apply ist nicht erforderlich.

[State-Koordination](state-locking.de.md).
