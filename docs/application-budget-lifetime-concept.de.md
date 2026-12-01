# Budget und Lebensdauer von Application Landing Zones

[English](application-budget-lifetime-concept.md) | [Deutsch](application-budget-lifetime-concept.de.md)

## 1. Stand und Ziel

**Konzept und Abnahmekriterien.** Implementierung und Betreiberschalter stehen in der [Bedienungsanleitung](../landing-zone-configurator/docs/application-governance.de.md). Der gültige Metadatenvertrag verwendet `governancePolicy`, ganzzahlige `limitCents`, `durationHours` und `retire-project`; dies sind keine OpenTofu-Eingaben.

Ein Application-Template kann finanzielle und zeitliche Grenzen für jede daraus
erzeugte Application Landing Zone vorgeben. Neben Trainingsumgebungen sind
temporäre Tests und länger laufende Entwicklungsprojekte vorgesehen. Die Aktion
„Nur benachrichtigen“ ermöglicht den Einstieg ohne aktive Einschränkungen.

Das Konzept baut auf [Application-Templates](../landing-zone-configurator/docs/project-template-drafts.de.md),
[Ausführung](../landing-zone-configurator/docs/application-execution-lifecycle.de.md),
[Benachrichtigungen](../landing-zone-configurator/docs/notifications.de.md) und
[Rückbau](../landing-zone-configurator/docs/retirement.de.md) auf. Der native
Accelerator bleibt vom Configurator unabhängig; siehe Abschnitt 10.

## 2. Fachlicher Vertrag

| Einstellung im Template | Bedeutung | Aktionen |
| --- | --- | --- |
| Monatliches Maximum in EUR | Kosten im laufenden Kalendermonat | Nur benachrichtigen; Erweiterungen sperren |
| Jährliches Maximum in EUR | Kosten im laufenden Kalenderjahr | Nur benachrichtigen; Erweiterungen sperren |
| Gesamtmaximum in EUR | Kosten seit der ersten Projektanlage dieser Instanz | Nur benachrichtigen; Erweiterungen sperren |
| Maximale Lebensdauer in Stunden oder Tagen | Verstrichene Zeit seit Projektanlage | Nur benachrichtigen; Projekt automatisch zurückbauen |

Jede Grenze ist optional und hat eine eigene Aktion. Mehrere Budgets gelten
gleichzeitig: Sobald eine einschränkende Regel ihre Grenze erreicht, gilt die
Sperre für diese Instanz. Die Beträge werden nicht addiert. Die Grenze ist bei
`gemeldete_kosten >= limit` erreicht, also auch bei exakter Gleichheit.

Budgets gelten je konkreter Instanz beziehungsweise Projekt, nicht gemeinsam für
alle Benutzer eines Templates oder Workspaces. Die Überschreitung eines
Schulungsteilnehmers darf andere Teilnehmerprojekte nicht sperren. Neue Projekte
aus demselben Template erhalten eigene Zähler. Ein gemeinsames Schulungs- oder
Workspace-Budget wäre ein gesondertes Feature. Ersatzprojekte derselben Instanz
behalten Kostenhistorie und Laufzeitbeginn. Die Neuzuordnung oder Kopie eines
bestehenden Projekts/States muss denselben maßgeblichen Regeldatensatz verwenden
statt neuer Zähler oder einer zweiten schwächeren Regel.

Die Budgetsperre erlaubt Löschung und nachgewiesene Verkleinerung über den
Configurator. Bestehende Ressourcen laufen weiter. Eine Budgetüberschreitung
löscht kein Projekt automatisch. „Nur benachrichtigen“ beim Lebensdauerablauf
sperrt und löscht ebenfalls nichts; automatischer Rückbau sperrt neue Änderungen
beim Erreichen der Frist.

**Ein Budget auf gemeldeten Kosten ist keine garantierte Kostenobergrenze.**
Bestehende Ressourcen können weitere Kosten erzeugen; direkte Cloud-Änderungen
liegen außerhalb der Ausführungsprüfung des Configurators. Die automatische
Laufzeitaktion startet den Rückbau und verspricht weder sofortige physische
Löschung noch einen sofortigen Kostenstopp.

## 3. Template-Regel und Versionierung

Der Platform Owner legt die Regeln beim Veröffentlichen des Templates fest.
Besteller sehen die wirksamen Grenzen vor der Bestellung. Sie können weder ein
Maximum direkt erhöhen noch die Lebensdauer direkt verlängern oder eine Aktion
abschwächen. Im Configurator können sie eine Erhöhung oder Verlängerung zur
Freigabe durch einen Platform Owner beantragen.
Spätere Verlängerungen und Ausnahmen brauchen einen berechtigten Platform Owner,
eine Begründung und eine nachvollziehbare Regelrevision. Später kann ein Template
niedrigere, vom Besteller gewählte Grenzen innerhalb eines freigegebenen Rahmens
anbieten.

Illustrative Metadaten, **kein heute existierendes Eingabeformat**:

```yaml
governance:
  schema_version: 1
  budgets:
    currency: EUR
    monthly:
      amount_cents: 5000
      on_exceeded: restrict_growth
    yearly:
      amount_cents: 30000
      on_exceeded: notify
    total:
      amount_cents: 10000
      on_exceeded: restrict_growth
  lifetime:
    value: 24
    unit: hours
    on_expired: retire_project
```

Eine fehlende/null-Grenze ist deaktiviert; aktive Beträge sind positive ganze
Centwerte. Das UI akzeptiert Euro mit höchstens zwei Nachkommastellen.
Laufzeitwerte sind positive ganze Zahlen; ein Tag entspricht genau 24 verstrichenen
Stunden. Ein typisches Trainings-Template benötigt nur Gesamtbudget und Laufzeit;
das Beispiel zeigt alle unabhängigen Einstellungen.

Bestellungen speichern Template-Regeln und Prüfsumme unveränderlich. Eine neue
Template-Version verändert bestehende Fristen, Budgets und Löschzustimmungen
nicht stillschweigend. Regeländerungen bestehender Instanzen brauchen einen
explizit geprüften Übergang und eine neue Generation. Verschärfungen können sofort
wirksam werden und benötigen eine Auswirkungsvorschau. Fehlende Metadaten bedeuten
„deaktiviert“, damit alte Bestellungen unverändert bleiben. Beim Nachrüsten einer
Regel sind Projektanlagezeit und Kostenhistorie zu verifizieren; fehlende Historie
darf nicht stillschweigend als Startsaldo null gelten.

## 4. Kostenermittlung und Auswertung

Kosten kommen aus der STACKIT Cost API mit einem vom Kunden autorisierten,
lesenden Service Account, normalerweise mit `Cost Management Cost Reader`.
Organisation und tatsächliche Projekt-UUID werden serverseitig gebunden.
Der SaaS-Betreiberzugang liest keine Kundenkosten; PIM-Listenpreise sind keine
Ist-Ausgaben. Siehe [Kosten abrufen](https://docs.stackit.cloud/platform/cost-and-billing/retrieve-cost-data/).

Laut [Cost-Dashboard-Dokumentation](https://docs.stackit.cloud/platform/cost-and-billing/cost-dashboard/)
fehlen laufende Tageskosten; Vortagesdaten sind nach 07:30 UTC verfügbar.
Zeiträume verwenden UTC, gemeldete Werte können korrigiert werden und Antworten
enthalten `Last-Modified`. Ein achtstündiges Training kann deshalb schon beendet
sein, bevor seine Kosten vorliegen. Die Laufzeitkontrolle arbeitet unabhängig.

Empfohlene Abrechnungsregeln:

- Kalendermonate und Kalenderjahre nach UTC-Abrechnungsgrenzen, keine rollierenden
  30-/365-Tage-Fenster. Der erste angebrochene Monat beziehungsweise das erste
  Jahr wird nicht anteilig gekürzt. Das Gesamtbudget startet durch Apply,
  Template-Wechsel, Workspace-Verschiebung oder Application-Upgrade nicht neu.
- Alle Projektkosten über Produkte und Regionen zählen mit, auch außerhalb von
  OpenTofu angelegte Ressourcen. Gemeinsame Plattformkosten zählen nur, wenn der
  Anbieter sie diesem Projekt tatsächlich zuordnet. Eine Mehrprojektinstanz
  benötigt eine verifizierte Projektmenge und summierte Kosten; die Aufteilung
  gemeinsam genutzter Projekte gehört nicht zum Umfang.
- Ein ausdrücklich benanntes EUR-Kostenmaß aus der API wird einheitlich verwendet.
  Vor der Umsetzung müssen Rabatt-, Gutschrift- und Steuerbehandlung qualifiziert
  und die Kostenbasis angezeigt werden. Keine erfundene Netto-/Brutto-Umrechnung
  und keine unbelegte Rechnungsgleichheit. Andere Währungen benötigen einen
  eigenen Umrechnungsvertrag.
- Quellpräzision mit Dezimalarithmetik erhalten; vor der Anzeigerundung mit der
  Centgrenze vergleichen. Monats-, Jahres- und Gesamtansicht sind überlappende
  Fenster desselben Kostenbuchs, keine drei addierbaren Kostenpositionen.
- Abdeckung, Quellenstand, Abrufzeit und Revisionen speichern. Bei Korrekturen
  normalisierte Intervallstände ersetzen; einen neuen Monatssummenstand niemals
  auf den alten addieren. Laufenden Monat und regelmäßig ältere Intervalle neu
  abgleichen. Dauerhafte Historie ermöglicht Gesamtkosten auch jenseits der
  API-Aufbewahrungsdauer.

Vorgeschlagen ist eine stündliche Abfrage mit zeitlicher Streuung und begrenzten
Wiederholungen, auch nach dem dokumentierten täglichen Bereitstellungszeitpunkt.
Aktualität wird gegen erwartbar verfügbare Zeiträume geprüft, nicht gegen fehlende
laufende Tagesdaten. Eine authentifizierte, vollständige Antwort ohne Kosten kann
null bedeuten; Timeout, 403, fehlende Seiten oder unvollständige Historie nicht.
Ein neues Projekt vor dem ersten abrechenbaren Tagesstand zeigt **Kostendaten noch
nicht verfügbar**; zunächst ist nur der bereits freigegebene initiale
Bereitstellungsumfang zulässig. Zusätzliche Erweiterungen benötigen nutzbare
Abdeckung oder eine ausdrückliche Ausnahme.

Fehlt erwartete Abdeckung oder der Zugriff, erscheint **Kostenabruf gestört**.
Bei `notify` folgt eine Betriebsbenachrichtigung. Bei `restrict_growth` werden
zusätzliche Erweiterungen bis zu gültigen Daten oder einer genehmigten Ausnahme
gesperrt; Löschung und nachweislich sichere Reduktion bleiben möglich. Ein
fehlender Kostenabruf löst keine Projektlöschung aus. Laufzeitablauf wird weiterhin
unabhängig ausgewertet.

Am Monats-/Jahreswechsel wird dieses Fenster neu ausgewertet. Seine Budgetsperre
wird nur aufgehoben, wenn keine andere Budget-, Ablauf-, Rückbau- oder
Wiederherstellungssperre besteht. Historische Korrekturen aktualisieren Summen,
erzeugen aber keine alte Monatssperre im neuen Monat. Verifizierte Korrekturen
unter eine aktuelle Grenze können diese Regel entsperren. Eine Gesamtsperre
braucht ansonsten eine Budgeterhöhung oder ausdrückliche Ausnahme statt eines
Kalenderwechsels.

## 5. Erweiterungen sperren und Bereinigung ermöglichen

Durchsetzung erfolgt in API-/Datenbankannahme und Ausführungsprüfung, nicht nur
über ausgegraute Buttons. Regeln werden aus der gespeicherten Instanz-, Projekt-
und State-Bindung ermittelt.

| Vorgang bei Budgetsperre | Entscheidung |
| --- | --- |
| Status lesen, exportieren, Kostenansicht, lesende Drift-Prüfung | Mit vorhandenen Berechtigungen zulässig |
| Ressourcen ergänzen, Produkte aktivieren, Kapazität oder Regionen erweitern | Ablehnen |
| Weitere Ressourcenbestellungen für diese Instanz | Ablehnen; andere ALZ-Projekte bleiben unbeeinflusst |
| Verwaltete Ressourcen löschen oder Projektrückbau beantragen | Über den normalen, begrenzten Bereinigungsablauf zulässig |
| Verkleinerung ohne Ersetzung mit nachgewiesen nicht steigenden Ressourcen-/Kostenmerkmalen | Nach Prüfung eines frischen Plans zulässig |
| Unbekannte Preise/Auswirkungen, Ersetzung, Create-before-destroy oder gemischte Erweiterung/Reduktion | Im ersten Umfang sperren; geprüfte Ausnahme oder engeren Plan verlangen |
| Retry, Wiederherstellung, Quell-/Template-Upgrade oder Konfigurationsimport | Tatsächliche Plan-Auswirkungen bewerten; der Vorgangsname ist keine Ausnahme |

Verkleinerung wird aus nativem Plan und unterstützten Produktfakten abgeleitet,
nicht aus einer Assistant-Beschreibung oder einem kleiner wirkenden Flavor-Namen.
Zunächst nur eine kleine qualifizierte Reduktionsliste zulassen und nicht
unterstützte Änderungen verständlich erklären. Auch Löschung/Verkleinerung kann
Transfer-, Aufbewahrungs- oder nachlaufende Abrechnungskosten verursachen.

Geprüft wird bei Bestellung, Plan-/Apply-Freigabe, Warteschlangenausführung,
Zugangsdatenfreigabe und tatsächlicher Ausführung. Eine neue Sperre entwertet
unverbrauchte Erweiterungsfreigaben. Ein älterer Plan umgeht die Sperre nicht.
Die Entscheidung bindet Regelgeneration, Instanz, State und Artefakt. Einen
laufenden Apply abstimmen/sicher auslaufen lassen, nicht OpenTofu blind beenden;
bereits gesendete Cloud-Aufrufe können fertig werden. Bestehende State- und
Wiederherstellungssperren bleiben erhalten.

Diese Prüfungen hindern einen unmittelbar in der Cloud berechtigten Owner nicht
an Portal-, Fremdpipeline- oder API-Änderungen. Organisationsweite Durchsetzung
benötigt zusätzlich kontrollierte Schreibrechte und geeignete unterstützte
Cloud-Kontrollen. Das Feature verändert IAM nicht stillschweigend und verspricht
keinen anbieterweiten finanziellen Stopp.

## 6. Lebensdauer und automatischer Projektrückbau

`project_created_at` aus verifizierten Cloud-Nachweisen, `expires_at` in UTC und
eine monotone Regelgeneration speichern. Beginn ist die erste tatsächliche
Projektanlage dieser Instanz, auch bei teilweise fehlgeschlagenem initialen Apply. Dadurch
kann abgebrochene Bereitstellung den Ablauf nicht umgehen. Vor der UUID ist die
Dauer sichtbar, danach der konkrete Termin in der Zeitzone des Benutzers.
Erneuter Apply, Skalierung, Eigentümerwechsel, Archivierung, Neustart und Ausfall
setzen die Uhr weder zurück noch halten sie diese an; auch Projekt-Ersatz tut dies
nicht. Fehlt bei der initialen Bereitstellung ein verlässlicher Projekt-UUID-/State-
Nachweis, den verwaisten Ausgang abgleichen und den Owner informieren; Löschziele
niemals anhand eines Präfixes suchen.

Bei `notify` wird benachrichtigt und die Instanz bleibt bestehen. Bei
`retire_project`:

1. Instanz atomar als **Abgelaufen — Rückbau ausstehend** markieren und neue
   Bestellungen/Änderungen sperren. Einen dauerhaften Auftrag für genau das
   Projekt und die aktuelle Generation übernehmen.
2. Überlebenden Bereinigungszugang, aktuellen Bestand, unterstützte Quelle/Paket,
   State-Verwahrung und angehaltene/abgeglichene Schreibvorgänge prüfen.
   Unklarer State verhindert Ausführung.
3. Frische, begrenzte OpenTofu-Löschpläne und gespeicherte Artefakte verwenden;
   private Provider-Workloads vor ihren Control Planes und Projekten bereinigen.
4. Projektlöschung verifizieren und physische Bereinigung separat verfolgen.
   Weder ein erfolgreicher API-Aufruf noch das Fehlen in einer Liste beweist
   endgültige Löschung. Kostenabgleich für Nachlaufkosten fortsetzen.
5. Besteller und verantwortliche Platform Owner über Erfolg oder nötigen
   Eingriff informieren.

Den [Rückbau-Ausführungsvertrag](../landing-zone-configurator/docs/retirement.de.md)
und das [Lebenszykluskonzept](destroy-lifecycle-concept.de.md) wiederverwenden.
Nicht die übergeordnete Platform Landing Zone, gemeinsame Folder, zentrale
Dienste oder fremde Projekte zurückbauen. Eine ALZ benötigt normalerweise keine
Löschung des übergeordneten Folders. Technische Purge-Wartezeiten gelten weiter,
wo relevant; **nach Ablauf entsteht keine zusätzliche siebentägige
Ankündigungsfrist**. Die Frist war seit Bestellung bekannt. Vorwarnungen zum
Beispiel 24 h, 1 h und 15 min vorher; Vorlaufzeiten, die nicht kürzer als die
Lebensdauer sind, entfallen.

**Automatische Löschung benötigt eine neue, ausdrückliche Regeldelegation.** Die
heutige automatische Rückbaufreigabe bindet einen bereits vorbereiteten,
erfassten Bestand. Sie darf nicht als pauschale Freigabe für ein erst später
angelegtes oder verändertes Projekt wiederverwendet werden. Vorgeschlagen ist:

- Platform Owner genehmigt automatische Ablauf-Löschung in der Template-Regel.
  Die Bestellung zeigt und bestätigt das gesamte gebundene Projekt einschließlich
  Daten und manuell ergänzter Ressourcen als beabsichtigten Löschumfang.
- Berechtigung an Tenant, Organisation, Template-/Bestellrevision und Regelhash
  binden, anschließend an verifizierte Projekt-UUID und State-Herkunft. Zielauswahl
  niemals allein über Namen, Labels oder eine vom Aufrufer übergebene UUID.
- Eine getrennte technische Bereinigungsidentität unter Kontrolle des Workspaces
  überlebt das Ziel. Keine offene Benutzersitzung nötig. Jede Phase benötigt weiter
  aktuellen Bestand, Planprüfung, wirksame Berechtigung, unterstützte Quelle und
  begrenzte Ausführungsfreigaben. Widerruf/Rotation des Zugangs,
  Berechtigungsverlust oder ungeprüfte Umfangsänderungen stoppen automatische
  Ausführung und informieren Owner; alte Freigaben werden nicht wiederbelebt.
- Delegation durch ein festgelegtes Bereinigungsfenster nach Ablauf begrenzen
  (Vorschlag: 30 Tage), mit endlichen Wiederholungen und bearbeitbarer Eskalation.
  Keine unbefristete Löschvollmacht. Die normale bestandsgebundene Rückbaufreigabe
  bleibt davon getrennt.

Automatische Löschung darf nicht veröffentlicht werden, wenn unabhängige
Zugangsdaten, überlebender State, geeigneter Runner oder qualifizierte
Quell-/Produktbereinigung fehlen. Ablauf entfernt weder Legal Holds noch Object
Lock. Nicht erreichbare private Control Planes, nicht unterstützte Ressourcen,
nicht geleerte geschützte Speicher oder API-Konflikte führen zu **Eingriff
erforderlich**, bei erhaltener Sperre und konkreten Nachweisen.

Schulungsteilnehmer legen häufig Ressourcen außerhalb des Accelerators an.
**Allein das Fehlen im OpenTofu-State darf sie nicht vom beabsichtigten
Projektrückbau ausschließen.** Sowohl verwaltete State-Ressourcen als auch den
aktuellen Cloud-Bestand erfassen. Zuerst qualifizieren, ob die offizielle
Projektlöschung verbleibende Produkte mit abdeckt. Wo dies nicht gilt,
unterstützte projektgebundene Bereinigungsadapter mit exakten Ressourcen-IDs und
dauerhaften Ergebnissen verwenden. Weder beliebige Ressourcen stillschweigend in
State importieren noch unverfolgte Bereinigungsskripte ausführen. Die neue
Gesamtprojektdelegation muss diese Aktionen abdecken.

Eine ausdrückliche Unterstützungsmatrix für das erste Trainingsprofil definieren,
einschließlich manuell angelegter VMs, Volumes, öffentlicher IPs, Netze und
Bucket-Inhalte/-Versionen. Dies sind erforderliche Prüfziele, keine Behauptungen
heutiger Unterstützung. Unbekannte Produkte oder Eigentumsverhältnisse bleiben
Blocker; die pauschale Löschung jedes denkbaren Dienstes ist nicht belegt.
Ein reiner State-Destroy ist keine Abnahme vollständiger Trainingsprojektbereinigung.

Eine genehmigte Verlängerung vor Ausführungsbeginn verändert Frist und Generation
und entwertet alte Aufträge. Sobald ein löschender Apply gestartet ist, sind
Verlängerung/Abbruch kein Rückgängigmachen. Stattdessen kontrolliertes Anhalten,
Abgleich und manuelle Wiederherstellung anbieten.

## 7. Benutzerführung und Benachrichtigungen

Template-Editor: **Budget und Lebensdauer**, mit unabhängigen Schaltern für Monat,
Jahr, Gesamt und Laufzeit; EUR/Stunden/Tagen und klaren Aktionsauswahlen.
Bestehende Templates bleiben deaktiviert. Neue Regeln starten mit **Nur
benachrichtigen**. Automatische Löschung braucht eine separate verständliche
Bestätigung ihrer zerstörerischen Wirkung.

Vor Bestellung Beträge, Aktionen, Abrechnungsverzögerung und Laufzeitbeginn
zusammenfassen. Instanzdetails zeigen Kosten/Grenze je Zeitraum, Abdeckung bis
Datum, letzte Aktualisierung, Restlaufzeit, nächste Prüfung und eine primäre
Aktion. Beispiele: **Budget erreicht — Löschen und Verkleinern möglich**,
**Läuft heute um … ab**, **Rückbau läuft**, **Eingriff erforderlich:
Bereinigungszugang abgelaufen**. Frühere Versuche gehören in die Historie statt
in mehrere unzusammenhängende aktive Karten.

### Budget- und Laufzeitbalken

Die Instanzübersicht enthält eine Karte **Budget und Lebensdauer**, ebenfalls aus
den Details der Application Landing Zone erreichbar. Für jedes aktive Monats-,
Jahres- und Gesamtbudget einen beschrifteten Balken mit gemeldeten Ist-Kosten in
EUR, genehmigter Grenze, Prozentwert und Restbetrag beziehungsweise Überschreitung
zeigen. Beispiel: **40 € / 50 € · 80 % · 10 € verbleibend**. Abrechnungszeitraum,
Kostenabdeckung und letzte Aktualisierung ergänzen. Unbekannte Daten ausdrücklich
als unbekannt anzeigen, nicht als leeren Balken mit scheinbar null Verbrauch.
Die Balkenfüllung bei 100 % begrenzen, eine Überschreitung wie 130 % aber weiterhin
als Text zeigen. Beschriftung/Symbole zusätzlich zu Farbe, barrierefreie Wertangaben
und mobile Darstellung vorsehen.

Der Laufzeitbalken zeigt verstrichene gegenüber genehmigter Gesamtlaufzeit, den
konkreten genehmigten Ablaufzeitpunkt und Restzeit beziehungsweise Überfälligkeit.
Eine genehmigte Verlängerung verschiebt das Ende der Zeitleiste; sie setzt weder
verstrichene Zeit noch ursprüngliche Projektanlage zurück. Deaktivierte Grenzen
als **Keine Grenze eingestellt** von fehlenden Daten unterscheiden. Genehmigte
instanzbezogene Erhöhungen gegenüber der ursprünglichen Template-Regel kennzeichnen.

### Anträge und Entscheidung durch Platform Owner — nur im Configurator

Application Owner wählen am betreffenden Budget **Budgeterhöhung beantragen** oder
am Zeitbalken **Laufzeitverlängerung beantragen**. Der Dialog zeigt aktuelle
Grenze/Frist, gewünschte neue Eurogrenze beziehungsweise zusätzliche Stunden/Tage
oder den neuen Ablaufzeitpunkt und eine verpflichtende Begründung. Der Server
ermittelt die betroffene Instanz und prüft aktuellen Zugriff. Ein Antrag kann
mehrere Grenzen gemeinsam betreffen; das Absenden verändert noch keine Regel.
Offene Anträge bleiben mit den beantragten Werten sichtbar.

Platform Owner können **Grenze anpassen / Laufzeit verlängern** direkt ausführen
oder einen Antrag in der Freigabeübersicht beziehungsweise Instanzkarte entscheiden.
Alte, beantragte und genehmigte Werte sowie die Auswirkung zeigen, einschließlich
anderer weiterhin sperrender Budgets. Möglich sind Freigabe, ausdrücklich mit
Begründung angepasste Freigabe oder Ablehnung mit Begründung. Besteller können
unentschiedene Anträge zurückziehen. Eine Entscheidung verändert nur diese Instanz,
nicht das Template oder andere Teilnehmerinstanzen. Monats-/Jahreserhöhungen sind
wiederkehrende Änderungen der Instanzregel; der Dialog muss das deutlich benennen.
Eine zeitweilige Ausnahme nur für einen Zeitraum ist eine eigene, ausdrücklich
begrenzte spätere Option.

Offen/genehmigt/abgelehnt/zurückgezogen/überholt, Antragsteller/Entscheider,
Begründung, zugrunde liegende Regelrevision und wirksame Entscheidung speichern.
Berechtigung und Revision bei Entscheidung transaktional erneut prüfen. Veraltete
oder doppelte Freigaben überschreiben keine neuere Grenze oder Frist. Ein
Application-Benutzer darf den eigenen Antrag nur entscheiden, wenn er zusätzlich
aktuell Platform-Owner-Rechte besitzt. Der Assistant gibt nichts frei und
übernimmt keinen Antrag stillschweigend.

Ein offener Antrag hält weder Budgetsperre noch Lebensdauer an. Bei nahendem Ablauf
auch dann warnen, wenn die Verlängerung noch auf Entscheidung wartet. Eine
Erhöhung erhält die gesamte Kostenhistorie; alle Sperrgründe neu auswerten.
Eine Laufzeitfreigabe verschiebt die genehmigte Frist vom bestehenden
Laufzeitursprung aus und entwertet alte Auftragsgenerationen. Freigabe und
Rückbauannahme müssen dieselbe Sperre verwenden. Nach unumkehrbarer Übergabe oder
Beginn zerstörerischer Schritte kann eine normale Freigabe die Instanz nicht
wieder öffnen oder gelöschte Ressourcen wiederherstellen. Stattdessen aktuellen
Rückbaustand zeigen und ausdrücklich zur Wiederherstellungsprüfung führen.

Budget-/Zeitansichten und dieser Antrags-/Entscheidungsablauf gehören zum
Configurator. Purer Accelerator-/OpenTofu-Betrieb stellt dafür kein UI,
Benachrichtigungszentrum oder Freigabedienst bereit. Externe organisatorische oder
manuelle Abläufe bleiben nach Abschnitt 10 möglich, ohne dieselbe Produkterfahrung
zu versprechen.

Vorhandenes Workspace-Benachrichtigungszentrum und transaktionale Versandwarteschlange
nutzen. Neue vorgeschlagene E-Mail-Themen: **Budgets** und **Lebensdauer**, mit
persönlicher Sprache und Auswahl. E-Mail ist optional, Sichtbarkeit in der App
und Durchsetzung nicht. Empfänger sind Besteller und aktuell verantwortliche
Platform Owner, keine beliebig eingegebenen E-Mail-Adressen. Antragstellung, Freigabe, Anpassung, Ablehnung und Rücknahme
sind im jeweiligen Verlauf und Benachrichtigungszentrum sichtbar. Verantwortliche
Platform Owner über neue Anträge und Application Owner über Entscheidungen
informieren, mit der passenden Budget-/Lebensdauer-E-Mail-Präferenz. Warnungen bei
80 % und 100 %, Ablaufhinweise und Bereinigungserfolg/-fehler sind begrenzt und werden
je Instanz, Regel/Zeitraum, Schwelle und Generation dedupliziert. Versandfehler
wiederholen keine Löschung und verschieben keine Regel. Ein Beobachtungs-/Testmodus
zeigt Auswirkungen, ohne echte Kosten zu überschreiben oder Ausführung zu erlauben.

## 8. Laufzeitarchitektur und gespeicherter Zustand

```mermaid
flowchart TD
  T[Veröffentlichte Template-Regel] --> O[Versionierte Bestellung und Projektbindung]
  O --> C[Kostenabgleich]
  O --> D[Fristkontrolle]
  C --> G[Dauerhafte Ausführungsentscheidung]
  D --> G
  C --> N[App-Benachrichtigung und optionale E-Mail]
  D --> N
  G --> P[Frischer Plan und erneute Ausführungsprüfung]
  D --> A[Verifizierte Ablaufdelegation und Vorbereitung]
  A --> R[Begrenzte Rückbaupläne und Applies]
  R --> V[Löschung und physische Bereinigung prüfen]
  V --> N
```

Regelstände/-revisionen, Projektidentitäten, verifizierte Anlagezeit/Frist,
normalisierte Kostenintervalle und Abdeckung, Entscheidungen/Sperrgründe,
Delegation, Änderungsanträge/Entscheidungen mit Regelrevision, dauerhafte Aufträge
und unveränderliche Aktionsnachweise in der
vorhandenen Datenbank außerhalb des Zielprojekts speichern. Zustände wie `ACTIVE`,
`BUDGET_RESTRICTED`, `EXPIRED`, `RETIRING`, `ACTION_REQUIRED` und `RETIRED` entstehen
aus unabhängigen Gründen: Die Aufhebung einer Budgetsperre hebt keine Rückbau-
oder Wiederherstellungssperre auf.

Replikasichere Auftragsübernahme, Leases, Generationsprüfungen und idempotente
Ereignisschlüssel verhindern doppelte Aktionen. Ein neu gestarteter Controller
holt verpasste Fristen nach. Vorgeschlagener Prüfzyklus: eine Minute, als
Betriebsziel statt Lösch-SLA. Ein verlorener Callback bedeutet einen abzugleichenden
unklaren Ausgang, keine Erlaubnis zur Wiederholung zerstörerischer Ausführung.
Exakte Quell-, Artefakt- und State-Bindungen durchgehend beibehalten.

Feature-Schalter sind vorgeschlagen, noch nicht implementiert: Überwachung und
zerstörerische Ablaufaktionen getrennt aktivieren, zuerst beobachtend auf Dev.
Ein Abschaltschalter verhindert weitere automatische Ausführung, hebt bestehende
Sperren aber niemals stillschweigend auf. Einschränkende Templates dürfen auf einer
Instanz ohne passende Durchsetzungsfähigkeit nicht veröffentlicht werden.
Deaktivierte E-Mail schaltet die Governance nicht aus.

## 9. Zusammenspiel und Berechtigungen

Regeländerungen benötigen Template-/Regelverwaltung; eine Projektbestellung
erteilt diese Rechte nicht. Der Assistant kann erklären und Werte vorschlagen,
aber keine Ausnahme freigeben, Frist verlängern oder Löschung autorisieren.
Aktuelle Mitgliedschaft, Cloud-Berechtigung und unveränderliche
Ausführungsherkunft bleiben maßgeblich.

Bei Fristablauf hat Rückbau Vorrang vor der Budgetsperre für Erweiterungen;
Bereinigung bleibt möglich. Wiederherstellung hat Vorrang vor Ausführung.
Übergeordneter Plattformrückbau und ALZ-Ablauf teilen dieselbe Zielsperre und
erzeugen genau eine Bereinigung statt konkurrierender States/Aufträge. Benutzer,
Konfiguration oder Workspace zu entfernen löscht keine Regelpflichten,
State-Verwahrung, geplante Arbeit oder unabhängige Nachweise. Vorhandene
Löschsperren bei lebenden Instanzen gelten weiter. Ein nicht unterstütztes oder
zurückgezogenes Bereinigungspaket benötigt geprüfte Wiederherstellung statt
beliebiger Ausführung des aktuellen Repository-HEAD.

## 10. Abgrenzung: nativer Accelerator ohne Configurator

Grafische Budget-/Laufzeitansicht und der Ablauf Application-Owner-Antrag /
Platform-Owner-Freigabe gehören ausschließlich zum Configurator-Feature. Im puren
Accelerator wird dafür weder ein entsprechendes UI noch eine Freigabe-API versprochen.

Für optionale organisatorische Integration Governance-Regeln als eigene versionierte Begleitdatei neben nativen `.tfvars`
halten: Projekt-UUID, Anlagezeit/Frist, State-/Backend-Referenz und öffentliche
Regeln. Gegebenenfalls mit exportieren; keine heute nicht unterstützten Metadaten
heimlich an native Eingaben übergeben und keine Zugangsdaten darin speichern.

Ein einmaliges `tofu apply` überwacht keine späteren Kosten und führt nichts zu
einem zukünftigen Termin aus. Ohne Configurator gibt es entweder eine dokumentierte
manuelle Kosten-/Fristprüfung oder einen extern geplanten Controller, etwa per
Timer auf einem Betreiberhost oder Kunden-CI/private Runner. Weder Kunden-Git noch
Configurator-Datenbank sind verpflichtend. Der Controller benötigt dauerhafte
Sperren/Nachweise, Cost-API-Zugriff, Benachrichtigungen und unabhängige
Bereinigungszugänge. Er verwendet frische `tofu plan`-Läufe/geprüfte gespeicherte
Pläne und den [nativen Rückbauablauf](../src/retirement/README.de.md).

Bei organisatorisch geregeltem einzelnem Schreiber ist eine manuelle Checkliste
ein gültiger erster nativer Weg. Automatische Löschung benötigt zusätzlich eine
ausdrückliche projektgebundene dauerhafte Autorisierung. Ohne laufenden Controller
oder disziplinierten manuellen Prozess sind die Metadaten Dokumentation statt
durchgesetztem Schutz. Auch die native Anleitung unterscheidet State-verwaltete
Ressourcen von manuell angelegten Projektinhalten. Vollständige Bereinigung braucht
verifizierte Projektlöschsemantik oder ausdrücklich unterstützte
Ressourcenbereinigung statt lediglich eines leeren States. Native OpenTofu-Ausführung und Provider-Module bleiben
ohne gehosteten Dienst nutzbar.

## 11. Umsetzung und Abnahme

1. **Technische Vorprüfung:** EUR-Kostenmaß, Rechte, Pagination, Korrekturen,
   Historienumfang und Zugriff auf gelöschte Projekte mit synthetischen/
   Wegwerfdaten qualifizieren. Bestehende ALZ-Bereinigungsabdeckung und fehlende
   Delegationsverträge erfassen.
2. **Beobachtung:** versionierte Template-Metadaten, Bestellstände, Kosten-/Frist-UI,
   barrierefreie Budget-/Zeitbalken, Antrags-/Freigabeablauf, App-/E-Mail-
   Benachrichtigungen und Simulation ohne automatische Cloud-Änderungen.
3. **Einschränkung:** maßgebliche Ausführungsprüfungen, Datenaktualität,
   Entwertung alter Aufträge und qualifizierte Reduktionserkennung.
4. **Automatischer Ablauf:** ausdrückliche dauerhafte Delegation, überlebender
   State/Zugang, frische Pläne, begrenzter Rückbau, Abgleich und Benachrichtigung.
5. **Native Abgrenzung:** manuelle/organisatorische Optionen und optionalen
   Metadatenexport dokumentieren. Ein eigener Scheduler oder eine Freigabeanwendung
   liegt außerhalb dieses Features und wird keine Voraussetzung nativer Nutzung.

Abnahmefälle: sichtbare Grenzen und barrierefreie Balkenwerte, Überschreitung/
fehlende Daten, Antragsteller-/Entscheiderrechte, direkte Owner-Anpassung,
veraltete/doppelte Entscheidungen, Rücknahme, keine automatische Freigabe und
Antrag gegen Fristablauf, kombinierte Grenzen, EUR-Präzision, UTC-Monats-/Jahreswechsel und
Schaltjahr, Korrekturen, anfänglich fehlende Daten gegenüber 403/Ausfall, mehrere
Projekte und Workspaces, manuelle Cloud-Kosten, gesperrte alte Freigaben und gemischte
Pläne, sichere Verkleinerung, teilweise initiale Bereitstellung, Uhr/DST,
Verlängerung gegen Ausführungsbeginn, doppelte Worker, Neustarts, widerrufener
Zugang, unklarer State, private Endpunkte, Bucket-Inhalte/Versionen/Aufbewahrung,
manuell ergänzte Trainings-VMs/Volumes/IPs und nicht unterstützte Ressourcen,
API-Fehler und Nachlaufkosten. Neue Wegwerf-Instanzen
auf Dev für Benachrichtigung, Sperre und echte Ablauf-Löschung qualifizieren.
Bestehende Kunden-/Demo-Projekte sind keine Testziele. Prod-Aktivierung benötigt
gesonderte Freigabe nach Dev-Nachweisen; dieses Konzept erlaubt keine Löschung.

## 12. Empfohlene Startentscheidungen

Budgets je Instanz mit unabhängigen Aktionen, UTC-Abrechnungsfenster,
projektanlagebasierte Lebensdauer und standardmäßig reine Benachrichtigung
verwenden. Die verzögerte Budgetwirkung ausdrücklich zeigen. Nur über maßgebliche
Ausführungsprüfungen sperren, Verkleinerungen konservativ qualifizieren und
Ablauflöschung als begrenzte Erweiterung des vorhandenen Rückbaus statt eines
unverfolgten API-Deletes umsetzen. Cost-API-/Abrechnungsvorprüfung und Vertrag
für dauerhafte Delegation vor einschränkenden/zerstörerischen Modi abschließen.
