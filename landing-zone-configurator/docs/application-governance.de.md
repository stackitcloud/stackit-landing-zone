# Budgets und Laufzeit für Application Landing Zones

[English](application-governance.md) | [Deutsch](application-governance.de.md)

Application-Landing-Zone-Vorlagen können optionale Monats-, Jahres- und Gesamtbudgets in Euro sowie eine maximale Laufzeit festlegen. Jede Bestellung erhält einen eigenen unveränderlichen Regelstand. Vorlagenänderungen gelten für neue Bestellungen; Erhöhungen für bestehende Projekte werden separat genehmigt. Die Funktionen gehören zum Configurator und ändern weder Eingaben noch Unabhängigkeit des nativen Accelerators.

Wähle unter **Application Landing Zones → Katalog** eine veröffentlichte Version aus. Vor der Bestellung siehst du die festgelegten Budgetgrenzen, die maximale Laufzeit und die jeweilige Aktion.

## Vorlage einstellen

Im Vorlageneditor **Budget und Laufzeit** öffnen. Ein leeres Budget deaktiviert die jeweilige Grenze. Eurobeträge mit höchstens zwei Nachkommastellen eintragen und für jeden Zeitraum **Benachrichtigen** oder **Erweiterungen sperren** auswählen. Laufzeiten werden in ganzen Stunden oder Tagen angegeben; die Mindestlaufzeit beträgt eine Stunde. Nach Ablauf kann eine Benachrichtigung oder der automatische Projektrückbau erfolgen.

Automatischer Rückbau erfordert den aktivierten Betreiberschalter, einen qualifizierten Rückbau-Runner und die aktive Ausführungsdelegation der Plattform. Veröffentlichender und delegierter Operator müssen ihre Platform-Engineer-Berechtigung behalten. Der Zugang für die Bereinigung muss außerhalb des zu löschenden Projekts liegen. Der Besteller bestätigt die vollständige Projektlöschung ausdrücklich. Sie umfasst auch Ressourcen und Daten, die später im Portal oder mit anderen Werkzeugen angelegt wurden.

## Fortschritt sehen

**Application Landing Zones → Bestellungen → Übersicht** zeigt Budgetgrenzen, beobachtete Kosten, Prozentanteil und Restbetrag beziehungsweise Überschreitung als Balken. Die Laufzeitanzeige enthält Anlagedatum, Ablaufdatum und verbleibende Zeit. Unbekannte Kosten werden nicht als null dargestellt. Bestellungen ohne Regeln erhalten keine zusätzliche Karte.

Kosten umfassen das gesamte Projekt einschließlich extern angelegter Ressourcen. Die feste STACKIT Cost API v3 liefert `totalCharge` in dezimalen Cent einschließlich Rabatten. Monats- und Jahresgrenzen verwenden UTC; die Gesamtkosten beginnen am Abrechnungstag der Projektanlage. Die Laufzeit beginnt mit der tatsächlichen ersten Projektanlage, auch bei einem teilweise fehlgeschlagenen Apply. Wiederholung und Konfigurationsänderung setzen sie nicht zurück.

STACKIT stellt die Kosten des Vortags normalerweise nach 07:30 UTC bereit. Der aktuelle Tag bleibt ausgenommen. Der Configurator fragt ungefähr stündlich ab, bewahrt Beobachtungen auf und zeigt Datenstand sowie abgedeckten Zeitraum. Nachträgliche Abrechnungskorrekturen bleiben möglich. Die Grenze ist daher kein garantierter harter Kostendeckel. Fehlende Rechte, erwartete Berichte oder eine abweichende Projektidentität ergeben niemals angebliche Nullkosten.

## Erhöhung oder Verlängerung

Application Owner beantragen höhere bestehende Budgets oder ein späteres Ablaufdatum mit Begründung. Ein offener Antrag verändert keine Grenze und pausiert den Ablauf nicht. Der Antragsteller kann ihn zurückziehen. Platform Engineer genehmigen oder lehnen mit Begründung ab oder erhöhen Grenzen direkt. Entscheidungen prüfen den aktuellen Regelstand; parallele Änderungen erfordern eine Aktualisierung.

Die Änderung betrifft nur diese Bestellung. Anlagedatum und Aktionen bleiben erhalten. Deaktivierte Grenzen lassen sich damit nicht neu einführen und Aktionen nicht entfernen. Nach der State-Übernahme durch den Rückbau kann eine Verlängerung die Löschung nicht stillschweigend zurücknehmen. Anträge, Entscheidungen, Budgetschwellen, Ablaufhinweise und Rückbauergebnisse erscheinen im Benachrichtigungszentrum und optional per E-Mail. Budget- und Laufzeitmails lassen sich persönlich getrennt einstellen.

## Erweiterungen sperren

Ein restriktives Budget sperrt zusätzliche Ressourcen bei Erreichen einer Grenze oder fehlenden erforderlichen Kostennachweisen. Die Prüfung erfolgt erneut vor Dispatch und Freigabe der Zugangsdaten. Eine ältere Freigabe umgeht eine später erreichte Grenze nicht. Vor dem ersten abrechenbaren Tag darf nur der ursprüngliche freigegebene Umfang mit denselben Variablen und derselben Quellversion erneut ausgeführt werden.

Löschen bleibt vor der State-Übernahme möglich. Das Entfernen eines optionalen Dienstes gilt als unterstützte Verkleinerung, wenn der vollständige gespeicherte native Plan ausschließlich Löschungen, Lesezugriffe, unveränderte Ressourcen und die Aktualisierung des internen `terraform_data.contract` enthält. Ein serverseitiger Nachweis bindet dies an die exakte Plan-Prüfsumme. Eine Anzeige im Browser genügt nicht. Änderungen an Provider-Ressourcen, unbekannte Größenwechsel, Ersetzungen und gemischte Erweiterungen bleiben gesperrt. Vor solchen Änderungen eine höhere Grenze beantragen.

Die Sperre betrifft Ausführungen über den Configurator. Direkte Portal- oder externe OpenTofu-Änderungen verhindert sie nicht. Laufende Ressourcen werden wegen des Budgets weder gestoppt noch gelöscht. Reine Benachrichtigungsbudgets sperren keine Änderungen.

## Automatischer Ablauf

Der Scheduler bereitet einen frischen Rückbau ausschließlich dieser Application Landing Zone vor. Er verwendet die bestehende State-Übernahme, unabhängige Verwahrung, native Plan-/Apply-Ausführung und Abschlussprüfung. Die dauerhafte Vorlagenregel ist von der befristeten Freigabe des konkreten Rückbauumfangs getrennt. Es wird keine Benutzersitzung erzeugt. Nur das bestellte Projekt und seine State-Herkunft sind zulässig; Elternordner und Geschwister bleiben erhalten.

Bei einer Bestellung mit zentraler Audit-Anbindung umfasst der Rückbau auch das für diese Bestellung erstellte Ingestion-Token. Vor der State-Übernahme gleicht der Configurator das ausgerollte Ziel und den State mit dem aktuellen Projekt-Link und der Tokenliste des ausgewählten Routers ab. Das Token muss eindeutig zur Bestellung gehören. Der Router und seine anderen Token bleiben im Management-Projekt. Bei mehrdeutiger Zuordnung hält die Vorbereitung an.

Laufende Writer müssen nachweislich beendet sein. Entzogene Rechte, geänderte Zugangsdaten, unklare native Ergebnisse oder unerwarteter Umfang erfordern Prüfung durch den Betreiber. Destruktive Schritte werden nicht blind wiederholt. Nach nativer Projektlöschung prüft ein separater Lesezugriff den Löschmarker. Liefert die API 404, müssen aktuelle Owner-Rechte auf der Organisation, der erhaltene Elternordner und eine erfolgreiche exakte Projektauflistung gemeinsam das Fehlen belegen. 403/404 allein ist kein Erfolg. Sobald der Runner nachweislich beendet ist, verwenden spätere Prüfungen den gespeicherten Nachweis auch nach seiner Entfernung aus Cloud Foundry. Eine laufende Projektlöschung wird bei gültiger Freigabe im Abstand von 15 Minuten nachgeprüft, ohne weiteren Apply. Vorbereitungsversuche sind begrenzt; die Ausführungsbefugnis endet spätestens nach 30 Tagen. Erfolg und notwendiger Eingriff erzeugen Benachrichtigungen.

Ein späterer Plattformrückbau berücksichtigt die bekannte gelöschte Projektidentität bei der Folder-Freigabe und übernimmt nicht erneut den bereits abgeschlossenen Application-State.

Nach einem Neustart greift der Scheduler überfällige Projekte mit gültiger Freigabe auf. Unter **Budget und Laufzeit → Rückbau erneut planen** können Platform Engineers die Vorbereitung wiederholen. Bei einem teilweise fehlgeschlagenen föderierten Apply steht die Aktion zur Verfügung, sobald der Runner nachweislich beendet und der gesicherte Zwischenstand geprüft ist. Behebe zuerst die im OpenTofu-Protokoll angezeigte Ursache. Der Configurator prüft die Freigabe erneut und erstellt einen neuen Plan für die verbliebenen Ressourcen desselben Projekts. Die Ansicht zeigt an, wenn auf der Instanz kein Worker für den automatischen Projektrückbau aktiv ist.

Neue Pläne für den vollständigen Projektrückbau nutzen die Projektlöschung des STACKIT Resource Managers. Sie umfasst auch manuell angelegte Server, Netze, Buckets und Daten. OpenTofu gibt die Verwaltung projektinterner Ressourcen ab und entfernt freigegebene externe Ressourcen wie das zentrale Audit-Token einzeln. Der übernommene State und der ursprüngliche Plan dienen bis zur bestätigten Projektlöschung als Nachweis. Ein aktiver Compliance Lock pausiert den automatischen Rückbau und löst eine Benachrichtigung aus. Bei gültiger Freigabe prüft der Scheduler die Sperre stündlich. Der Configurator hebt sie nicht auf. Bereits gespeicherte Pläne behalten ihren ursprünglichen Ablauf.

Die Vorbereitung prüft das State-Objekt, das zur Bestellung gehört. Ein laufender Auftrag oder eine State-Sperre verzögert die Vorbereitung. Bei geändertem Löschumfang oder fehlenden Berechtigungen ist eine Prüfung erforderlich. Die Laufzeitansicht zeigt den erfassten Grund an, sofern er vorliegt.

## Betreiberschalter

| CF-Variable | Bedeutung | Standard |
| --- | --- | --- |
| `LZC_APPLICATION_GOVERNANCE_ENABLED` | Regeln veröffentlichen sowie Projekt und Kosten beobachten | `false` |
| `LZC_APPLICATION_LIFETIME_RETIREMENT_ENABLED` | Automatischen Rückbau nach Laufzeit zulassen und ausführen | `false` |

Governance benötigt Application-Ausführung und den Deployment-Artefaktschlüssel. Automatischer Ablauf benötigt zusätzlich Governance und den bisherigen Rückbau. Staging deaktiviert beide Schalter. Deployments erhalten bestehende Betreiberentscheidungen. Neue CF-Variablen werden mit dem normalen Neustart beziehungsweise Restart-Rollout wirksam. Ausgeschaltete Überwachung entfernt keine Regeln und macht veraltete Kosten nicht gültig. Ausgeschalteter Ablauf verhindert neue Vorbereitungen und automatische Credential-Freigabe; bestehende Vorgänge müssen abgeglichen werden.

Zur Qualifikation eine neue Wegwerfbestellung in Dev verwenden. Uhrzeit oder Anlagedatum realer Projekte nicht verändern. Echten Cost-API-Lesezugriff, beide Sprachen, Antrag und Entscheidung, restriktives Budget sowie den vollständigen Ablauf mit einer manuell angelegten Wegwerfressource prüfen. Eine Produktionsaktivierung bleibt eine separate Betreiberentscheidung.

## Accelerator mit OpenTofu

Der Accelerator bleibt unverändert nutzbar. Kostenüberwachung, Hintergrundablauf und Anträge benötigen den Configurator. Bei unabhängigen Installationen Verantwortliche für Kosten und Termine festlegen und den [gestuften Rückbau](retirement.de.md) verwenden; eine automatische Durchsetzung wird nicht behauptet.

Siehe [Konzept und Abnahmekriterien](../../docs/application-budget-lifetime-concept.de.md), [Benachrichtigungen](notifications.de.md) und [Rückbau](retirement.de.md).
