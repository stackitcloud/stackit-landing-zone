# Workload Identity Federation · Nachweis auf Dev

Am 3. Dezember 2026 hat ein isolierter Dev-Service-Account einen signierten Nachweis des Configurator-Dev-Ausstellers gegen ein STACKIT-Zugriffstoken getauscht. Ein lesender OpenTofu-Plan konnte damit über den STACKIT-Provider sein eigenes Projekt abrufen. STACKIT lehnte Nachweise für einen anderen Workspace und ein anderes Zugangsprofil ab. Nach dem Widerruf konnte der alte RSA-Schlüssel kein neues Token mehr anfordern. Derselbe föderierte Plan lief weiterhin erfolgreich. Die temporäre Projekt-Leseberechtigung wurde anschließend entfernt. Der Test verwendete einen Signaturschlüssel außerhalb der gehosteten Anwendung.

![Zielarchitektur mit Speicherorten und Datenfluss beim föderierten Zugang](architecture/workload-federation.de.svg)

Die Grafik zeigt den vorgesehenen Ablauf im SaaS-Betrieb. Für die Produktionsmigration, gehostete Plan- und Apply-Läufe, zeitgesteuerte Aufträge und bestehende Zugangsdaten in State und Sicherungen stehen die Nachweise noch aus. Mit Föderation entfällt die Hinterlegung eines Kunden-RSA-Schlüssels. Wer den SaaS-Aussteller kontrolliert, kann weiterhin die vom Kunden delegierten Rechte nutzen.
