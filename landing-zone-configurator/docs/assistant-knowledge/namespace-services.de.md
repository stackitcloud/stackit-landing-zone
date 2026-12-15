<a id="kubernetes-namespace-services-and-secret-enforcement"></a>

# Kubernetes-Namespace-Services und Secret-Durchsetzung

[English](namespace-services.md) | [Deutsch](namespace-services.de.md)

Deutsche Lesefassung. Der Assistant liest ausschliesslich die englische Quelle.

<a id="purpose"></a>

## Zweck

Unterstuetzte Namespace-Bereiche je Landing Zone, begrenzten
Kubernetes-Zugang, optionale Secrets-Manager-Integration und explizit
gewaehlte Policy-/Demo-Services bereitstellen.

<a id="accelerator-contract"></a>

## Accelerator-Vertrag

Natives `landing_zone_namespace_services` verwendet bestehende
Landing-Zone-Schluessel.
Felder umfassen `namespace/dns_subdomain`, `kubernetes_access`,
`secretsmanager`, `secrets_enforcement` (`mode` und `break_glass`),
`labels/annotations`, `sample_load`, `demo_enabled`,
`demo_metrics_ingestion`.
Root leitet Namen/Referenzen ab und erstellt unterstuetzte
Kubernetes-/Helm-Objekte.
Kyverno-Policy-Modi und Ausnahmen folgen tatsaechlichem Quellverhalten,
keinen erfundenen universellen Isolationsgarantien.
Aktueller Namespace-Root-Code referenziert Ein-Region-Plattform-/Projekt-
Modulpfade; aus regionaler SKE-Unterstuetzung keine Multi-Region-
Namespace-Paritaet ableiten.

<a id="dependencies"></a>

## Abhaengigkeiten

Unterstuetzter Plattform-Kubernetes-/Provider-Zugang und bestehende
Projekttemplates.
DNS/Gateway, Secrets Manager, Observability und Demos haben verschiedene
Voraussetzungen.
Ein Kubernetes-Namespace ist kein eigenes Cloud-Projekt, VM-Netz oder Firewall.

Die Anlage über die STACKIT-API funktioniert ohne privaten Runner.
Prüfe vor Namespaces, Kubernetes- oder Helm-Änderungen an einer privaten
API die Region und SNA des Clusters. Vergleiche private_runner_pools nach
Region und network_area_key (Standard default) oder bei expliziter
sna_network_area_id über genau diese ID und die Region. Ein Pool in einer
anderen SNA oder Region reicht nicht. Frage bei fehlender Zuordnung nach
einem bestehenden privaten Ausführungsweg oder biete ein Automation-Projekt
mit einer dauerhaften VM an. Lass Image-UUID, private Verwaltungs-IP und
öffentlichen Ed25519-Schlüssel im Editor bestätigen. Erfinde keine Werte
und fordere keine Token an. Prüfe Git-Registrierung, Erreichbarkeit und
Kubernetes-Rechte separat. Der Endpunkt bleibt privat. Die eigene Namespace-Option im Template benötigt genau einen passenden angewendeten Cluster und einen aktuell erreichbaren Worker. Für Corporate laufen die Aufträge in derselben SNA und Region, für Public über einen gehosteten Worker am öffentlichen Endpunkt derselben Region. Bei aktiviertem STACKIT-IDP erhält der verifizierte Besteller nach dem Projekt-Apply Leserechte im Namespace. Der Benutzer braucht selbst eine Netzwerkverbindung zum Endpunkt. Die erweiterten nativen Namespace-Dienste bleiben separat.

<a id="dialogue"></a>

## Dialog

Namespace-Tenancy, Service-Account-Zugriff, externen Secret-Fluss,
Audit- versus Durchsetzungsbedarf und eng begrenzte Break-Glass-
Vorgaenge erfragen.
Beispiel-Workloads, oeffentliche Demo-Routen, Ingestion oder Monitoring
nicht nur zur Demonstration eines Produktionsfeatures aktivieren.
Labels/Policies getrennt bestaetigen.

<a id="examples"></a>

## Beispiele

Synthetische Deaktivierung: `landing_zone_namespace_services = {}`.
Ein aktivierter Eintrag muss auf einen echten Landing-Zone-Schluessel
verweisen.
Explizite Demo-/`sample_load`-Zustimmung bleibt von Namespace- und
Service-Account-Anforderungen getrennt.

<a id="limits"></a>

## Grenzen

Native Editor-Vorschlaege unterstuetzen gepruefte oeffentliche
Namespace-Einstellungen, keine kubeconfig-Werte oder Secret-Materialien.
Annahme aendert einen lokalen Entwurf.
Policy-Audit ist keine Durchsetzung; unterstuetzte Strict-/andere Modi
muessen gegen ihre tatsaechlichen Match-/Ausnahmeregeln geprueft werden.
Break-Glass-TTL-Einstellungen beweisen keinen operativen Entzug.
Kubernetes-/Helm-Erreichbarkeit, RBAC, Secret-Fluss und Demo-Verhalten
benoetigen getrennte Integrations- und Laufzeittests.

<a id="credentials"></a>

## Zugangsdaten

Kubernetes-Provider-Zugang und Secret-Service-Bindungen bleiben extern
lieferbar und geschuetzt.
Niemals kubeconfigs, Service-Account-Tokens, Secret-Werte oder
Dashboard-Passwoerter dem Modell oder in Beispielfragmenten offenlegen.

<a id="sources"></a>

## Quellen

Namespace-Root-Code, Demo-Variablen, Provider und gemeinsame
Referenzvalidierung sind Manifest-Quellen.
Policy-Modi, Provider-Auswahl und regionale Grenzen vor Generierung erneut
pruefen; Demos qualifizieren keine produktive Tenant-Isolation.
