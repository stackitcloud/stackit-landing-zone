# Native Security-Builds der Runner

[English](README.md) | [Deutsch](README.de.md)

Gehostete Configurator-Runner verwenden reproduzierbare Security-Builds von
OpenTofu und ihren Providern. Quellversionen und Ressourcenschemata bleiben an das
Ausführungsprofil gebunden. Die Builds verwenden eine feste Go-Toolchain und
geprüfte Bibliotheksaktualisierungen. Es handelt sich um Configurator-Builds,
nicht um signierte Upstream-Release-Binaries.

`recipes.json` erfasst Upstream-Commits, Quellarchiv-Prüfsummen, Modul-Lock-Hashes,
Patch-Prüfsummen, Lizenzen und erwartete Binary-Prüfsummen. `build.py` prüft diese
Eingaben, verwendet die öffentliche Go-Prüfsummendatenbank, baut mit
schreibgeschützten Modul-Locks und prüft reproduzierbare Binary-Hashes.
Build-/Test-Unterprozesse erhalten keine GitHub-, Cloud-Foundry- oder
Kundenzugangsdaten. Auch gecachte Binaries durchlaufen die unabhängigen Prüfungen.

Verändert eine Bibliotheksaktualisierung die API eines unterstützten Providers,
übernimmt ein Quell-Overlay den entsprechenden veröffentlichten Upstream-Fix.
Sein Rezept identifiziert ursprüngliche Modulversion, Upstream-Fix und exakten
Patch. Overlay-Regressionstests laufen zusätzlich zu den Provider-Tests.
Ein Backport gibt sich nicht als neuere Upstream-Modulversion aus.

Das Paket prüft zuerst den Upstream-Mirror gegen die ursprünglichen Quell-Locks.
Anschließend installiert es die geprüften Builds und erfasst deren Herkunft in
`tools/native-runtime.json` und `tools/native-builds.json`. Diese Dateien,
die nativen Binaries und die Quellen gehören zur vollständigen Runner-Prüfidentität.

Jeder Auftrag prüft den ursprünglichen Quell-Lock und erzeugt einen separaten
effektiven Lock in seinem privaten Arbeitsverzeichnis. Dessen `h1`-Prüfsummen
umfassen geprüfte Binaries und Lizenzdateien. Provider-Adressen, Versionen und
Versionsbedingungen bleiben unverändert. `tofu init -lockfile=readonly` und der
ausschließlich lokale Mirror bleiben verpflichtend. Nicht erfasste Versionen,
zusätzliche Dateien, veränderte Bytes oder Links führen zum Abbruch. Es gibt keine
Entwickler-Overrides, abgeschalteten Prüfsummen oder ersatzweisen Netzwerkinstallationen.

Die temporäre `lzc-native-lock.json` erfasst Quell-Lock, effektiven Lock und
Manifest-Prüfsummen ohne Zugangsdaten. Plan, Apply, Rückbau, Recovery und die
Anzeige gespeicherter Pläne verwenden dieselbe Ableitung. Der eigenständige
Accelerator behält seine Upstream-Provider-Auswahl und Locks.

Veränderte Binary-Bytes ändern die Runner-Identität. Ein freigegebener Plan erlaubt
keinen anderen Build: Der Benutzer erstellt und prüft einen neuen Plan.
Bestehender State und Ressourcenadressen bleiben erhalten.

```sh
python3 build.py --go /absoluter/pfad/zu/go \
  --cache /privater/build-cache --output /private/native-builds \
  --only time-0.14.2
```

Ohne `--only` entsteht der vollständige aktuelle und kompatible Build-Satz.
Rezeptänderungen erfordern geprüfte Quell-/Modul-Patches und Binary-Hashes,
reproduzierte Builds, betroffene native Tests, Artefakt-Scans und die
Plan-/Apply-/Rückbau-Qualifikation auf Dev vor der Produktionsübernahme.

## Bestehende Deployments

Das Release erhält für bestehende Deployments die ursprüngliche OpenTofu-Version,
Infrastrukturquellen, Image-Identität und das Verhalten des Workers. Eine Wartung
der Abhängigkeiten erzeugt eine neue Prüfidentität und ein eigenes unveränderliches
CF-Task-Template. Jedes Template besteht native Initialisierungs- und
Schema-Prüfungen, bevor es seinen Qualifikationsnachweis erhält. Das vorherige
Template wird nicht überschrieben.

Die getrennte Datenbank-Migrationsidentität registriert den qualifizierten
Vorgänger und Nachfolger. Die Anwendung kann diese Zuordnung lesen, aber nicht
ändern. Ein frischer Plan verwendet den korrigierten Nachfolger für dieselbe
Quellversion. Ein Apply verwendet exakt die ausführbare Identität seines
freigegebenen Plans. Bereits freigegebene Pläne für ausgemusterte ausführbare
Pakete benötigen einen neuen Plan und eine neue Freigabe. Der bestehende State
wird bei dieser Wartung weder umgeschrieben noch einer anderen Quellversion
zugeordnet.

Historische Ausführungs-IDs bleiben für Stopp- und Bereinigungsprüfungen verfügbar.
Sie können weder neue Aufträge starten noch gespeicherte Pläne mit ausgemusterten
Programmen prüfen. Historische Rückbau-Adapter werden gesondert erkannt; ein alter
Adapter wird nicht als aktueller ausgegeben. Der gestufte Rückbau wählt den für
die jeweilige Phase qualifizierten Adapter.

Während dieser Wartung endet die Qualifikation der Nachfolger vor der
privilegierten Registrierung durch die Migration. Anwendung und UI können
parallel vorbereitet werden. Die Aktivierung wartet auf alle erforderlichen
Qualifikations- und Migrationsprüfungen.
