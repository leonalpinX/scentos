# ScentOS · 1.0.0-beta.1

Die erste Testversion verbindet persönliche Dufttests mit der täglichen Auswahl. Die PWA läuft lokal im Browser. Jede Person hat ein eigenes Profil. Der Katalog wird von allen Profilen dieses Browsers gemeinsam genutzt.

## Die erste Runde

1. Unter **Daten sichern** eine Kopie der bestehenden Daten exportieren.
2. In **Meine Sammlung** verfügbare Düfte als „vorhanden“ markieren. Wunschlisten bleiben außen vor. Bestellte Proben werden nur auf Wunsch einbezogen.
3. Unter **Dufttests** eine Szene beschreiben, passende Facetten frei eingeben oder vorgeschlagene Begriffe bestätigen. Ein Duft pro Tag erleichtert den Vergleich. Die persönliche Bewertung reicht von 0 bis 10. Auch unvollständige Tests sind möglich.
4. Bei **Empfehlungen** eine Facette wählen. Mit „Offen für alles“ zählt allein der Kontext. Die Ergebnisliste erklärt ihre Reihenfolge.
5. Die **Duftpyramide** ist bei 13 Katalogvarianten in Katalog, Test und Empfehlung aufklappbar. Sie nennt Quellen für die Phasen und die Herstellerangaben separat. Die hinterlegte nachfüllbare Variante von Sì ist als offen markiert.

## So trifft die App ihre Auswahl

Die gewählte Facette hat Vorrang. Die App berücksichtigt exakte, bestätigte Begriffe nach Vereinheitlichung von Großschreibung und Leerzeichen. Lokale Wortregeln liefern optionale Vorschläge aus dem Freitext. Ein Sprachmodell ist nicht angebunden. Weitere Vorschläge stammen aus den bisherigen Facetten des aktiven Profils.

Innerhalb jeder Gruppe entscheidet der Kontextwert. Die Gewichte für Anlass, Wetter, Tageszeit, persönliche Bewertung und Jahreszeit betragen 35, 25, 15, 15 und 10 Prozent von 95 Punkten. Bis zu 5 Punkte entfallen auf persönliche Eigenschaften. Fehlende Angaben zählen neutral. Freigaben können als Filter aktiviert werden. Im Modus „Kotaro Lives Alone“ entfällt der Filter.

Jedes Profil hat eine eigene Rangliste. Bei Gleichstand erhalten die Düfte denselben Platz. Pro Duft zählt der jüngste ausgefüllte Wert je Feld. Die Sortierung folgt Testdatum, dann Bearbeitungszeit, dann aufsteigender ID. Ohne Zehnerwertung dient der Mittelwert vorhandener Gesamtbewertungen auf der früheren Skala von 1 bis 5 weiter als Grundlage für den Kontextwert.

## Daten und Update

- IndexedDB bleibt bei Version 1. Vorhandene Datensätze werden beim Start weder überschrieben noch neu angelegt. Die neuen optionalen Felder eines Tests sind `association`, `facets`, `personalRating10` und `updatedAt`.
- Die Duftpyramiden liegen separat in `scentos_pyramids.json`. Marke, Name und Konzentration müssen übereinstimmen. Der bestehende JSON-Import ergänzt fehlende Datensätze und überspringt bekannte IDs.
- Persönliche Sicherungen enthalten alle lokalen Profile und privaten Notizen. Sie gehören nicht in das öffentliche Repository. Die Profile dienen der Trennung im Alltag und sind nicht passwortgeschützt.
- Wetter ist standardmäßig aus. Manuelle Temperaturen funktionieren offline. Bei aktivierter Automatik wird der eingegebene Ortsname über Open-Meteo aufgelöst, danach werden Wetterdaten für die Koordinaten abgerufen. Es wird kein GPS verwendet.
- Es gibt keine Cloud-Synchronisierung, verifizierte Freigabe über Geräte hinweg oder Kalenderanbindung.

## Test und Freigabe

`node --test tests/*.test.mjs` prüft Fachlogik, Oberflächenbausteine, Import und die Liste der Offline-Dateien. `python tests/ui_isolated.py` nutzt einen separaten Chromium-Kontext mit Playwright und benötigt einen verfügbaren Browser. Der Test startet für sich einen lokalen HTTP-Server.

Für einen manuellen Test im Projektordner `python -m http.server 8080 --bind 127.0.0.1` ausführen und [die lokale App](http://127.0.0.1:8080/) öffnen. Die Daten einer lokalen Testadresse sind von der installierten App getrennt.

Vor einer Veröffentlichung auf dem Live-Zweig das Update mit vorhandenen Daten, den Offline-Neustart auf einem Mobilgerät und das Wiederherstellen einer Sicherung in einem separaten Testprofil des Browsers prüfen. Am bestehenden Live-Ursprung niemals zum Aktualisieren den Website-Speicher löschen.
