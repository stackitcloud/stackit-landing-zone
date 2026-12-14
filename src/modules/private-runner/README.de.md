# Privater Runner-Pool

[English](README.md)

Erstellt 1–16 Ubuntu-VMs (AMD64), private Netzwerkkarten, eine Security Group
für den Verwaltungszugang und das SSH-Schlüsselpaar aus dem öffentlichen
Schlüssel. Wähle ein geroutetes Netz, ein Subnetzpräfix oder eine Präfixlänge.
Das Projekt benötigt das passende Label `networkArea`. Beim Vergrößern behält
die erste VM ihren Namen. Vor dem Verkleinern die höchsten VM-Nummern für neue
Aufträge sperren und laufende Aufträge abschließen lassen.

Der Plattform-Root erstellt das Projekt über `private_runner_pools`. Für ein
bestehendes Projekt gibt es den [separaten Root mit Anleitung zur Registrierung](../../../private-runner/README.de.md).
Registrierungstoken bleiben außerhalb von OpenTofu. Der Output enthält Hosts,
Projekt, Region und SNA. Git-Verfügbarkeit und Kubernetes-Zugriff separat prüfen.
