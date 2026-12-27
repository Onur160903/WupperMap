# Wo lohnt sich die nächste Testfahrt?

Die [Stadtkarte](https://onur160903.github.io/WupperMap/stadtcheck.html) zeigt die Ergebnisse für alle prüfbaren Abschnitte im WupperMap-Modell. Sie lädt die vorab berechnete Referenz und das Straßennetz aus dem Projekt. Keine fremden Kartenkacheln und kein Standortzugriff.

## In einer Minute ausprobieren

1. [Nur Fehler anzeigen](https://onur160903.github.io/WupperMap/stadtcheck.html?filter=fail). Rot markiert Abschnitte mit Fehlern. Die Liste zeigt zuerst Felder mit vielen Treffern.
2. Feld **L12** öffnen. Hier liegen 11 Fehler bei insgesamt 386 Abschnitten im Referenzstand. **Kluser Höhe** (OSM 1387856612) auswählen. Nach 9,25 m meldet das Modell eine Stufe am rechten Hinterrad.
3. Über **Radcheck** die Stelle nachfahren oder mit **Spieltest** denselben Abschnitt weiter untersuchen. Für eine andere Straße Namen oder OSM-Nummer suchen. [Hipkendahl](https://onur160903.github.io/WupperMap/stadtcheck.html?way=35111852) zeigt bei 456,96 m einen fehlenden Kontakt vorne rechts.
4. Eine Korrektur lokal umsetzen und den Stadtvergleich laufen lassen. So sieht man auch, wenn in einer anderen Straße ein neuer Fehler auftritt.

## Wie die Karte zählt

Das [Gebietsmodell](GEBIET.md) fährt in gespeicherter Richtung auf trockener, 6 m breiter Modellfahrbahn mit Zieltempo 30 km/h. Es prüft geeignete OSM-Abschnitte ab 4 m. Ein Abschnitt zählt einmal, auch wenn mehrere Räder betroffen sind.

| Ergebnis | Abschnitte | Belegte Rasterfelder | Erster Befund im Referenzstand |
|---|---:|---:|---|
| Fehler | 340 | 123 | 238 Stufen, 77 fehlende Kontakte, 25 Räder außerhalb |
| Hinweis | 1.047 | 155 | 772 Lenkung, 275 Haftung |
| Ohne Befund | 16.055 | 209 | Kein Treffer im Prüflauf |

Insgesamt sind das 17.442 Abschnitte und 17.406.793 einzelne Radprüfungen. Diese Zahlen beschreiben das Modell. Ob ein Spiel dieselbe Stelle genauso berechnet, erfordert eine Messung im Spiel. Aussagen zur Verkehrssicherheit in der echten Stadt sind daraus nicht möglich.

Die 211 belegten Felder messen je 1 × 1 km. Ab dem Ursprung (360000, 5668000) in EPSG:25832 zählen die Buchstaben nach Osten und die Zahlen nach Norden. Maßgeblich ist der Ort des ersten Fehlers, sonst der erste Hinweis, sonst die Abschnittsmitte. Lange Straßen können über den Rand laufen. Die Felder sind unabhängig von Stadtteilgrenzen. Sortiert wird nach absoluten Trefferzahlen, zuerst Fehler, dann Hinweise und schließlich Abschnitte ohne Befund. Ein Filter berücksichtigt nur die gewählte Kategorie. Bei Gleichstand entscheidet die Rasterposition. Dichte Gebiete können deshalb weit oben stehen.

## Reproduzieren

Im Projektordner mit aktuellem Node.js und Python ausführen. Für den Browsertest zusätzlich Playwright für Python und Chromium installieren oder den Browserpfad über `WUPPER_CHROME` angeben.

```sh
node stadtcheck-cli.mjs
node stadtcheck-cli.mjs --json
node --test stadtcheck.test.mjs
python -B stadtcheck_browser.py
python -m http.server 8080 --bind 127.0.0.1
```

[Lokale Karte öffnen](http://127.0.0.1:8080/stadtcheck.html). Der Browser liest `stadtcheck-baseline.json`. Erst ein bewusstes Aktualisieren ersetzt diese Datei. Die CLI berechnet dagegen bei jedem Aufruf die ganze Stadt aus den aktuellen Kartendaten neu.

### Eine Kartenänderung prüfen

1. Bisherige Referenz außerhalb des Projekts als `../alt.json` sichern. Mit `node stadtcheck-cli.mjs` die neuen Daten gegen den eingecheckten Stand prüfen. Neue Fehler untersuchen.
2. Nach Prüfung mit `node stadtcheck-cli.mjs --update` die Referenz erzeugen und mit `git diff -- stadtcheck-baseline.json` die Änderungen kontrollieren.
3. Mit `node stadtcheck-cli.mjs --base ../alt.json --json` gegen die gesicherte Fassung vergleichen. Anschließend die Tests erneut ausführen.

Der [Workflow](.github/workflows/stadtcheck.yml) startet bei Push, Pull Request und manuell. Er vergleicht mit der Referenz am vorherigen Branchstand bzw. am Basis-Commit des Pull Requests. Bei Erstveröffentlichung, neuem Branch oder manuellem Start ohne Vorgänger nutzt er die mitgelieferte Datei. Die Zusammenfassung zeigt bis zu 20 Fälle pro Gruppe mit Meterangaben und Links zur veröffentlichten Version. Der JSON-Bericht im Laufprotokoll enthält alle Änderungen. Änderungen im Branch lokal nachfahren.

- **Exit 1** meldet bisher fehlerfreie oder neue Abschnitte mit Fehlern sowie einen neuen Radfehler anstelle von STOP. Eine aktualisierte Referenz im selben Pull Request hebt den Vergleich mit seinem Basisstand nicht auf.
- **Exit 2** meldet ungültige Daten oder eine veraltete Karte, auch nach einer Verbesserung.
- **Exit 0** bedeutet, dass die eingecheckte Karte dem aktuellen Lauf entspricht und kein neuer Fehler festgestellt wurde.

Die Zuordnung erfolgt nach OSM-Wegnummer. Ein Fehler, der zum Hinweis wird, zählt als behoben. Bei gleicher Schwere gelten geänderter Code, Rad, Station oder Position als verschobener oder geänderter Befund. Position und Station sind auf Zentimeter gerundet. Entfernte Abschnitte erscheinen separat, ebenso neue und erledigte Hinweise sowie neue Abschnitte ohne Befund. Bei geteilten OSM-Wegen können Entfall und Neuzugang zusammengehören. Weitere Fehler hinter dem ersten Befund desselben Abschnitts sind im Vergleich nicht erkennbar.

Straßendaten © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Höhenmodell Geobasis NRW, [dl-de/zero-2-0](https://www.govdata.de/dl-de/zero-2-0).
