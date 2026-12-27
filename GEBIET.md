# Ein Viertel auf Radkontakt prüfen

[100 Abschnitte rund um Hipkendahl öffnen](https://onur160903.github.io/WupperMap/gebiet.html?way=35111852&n=100)

Welche Straße sollte das Leveldesign zuerst überprüfen? Ein virtueller Fahrer testet jeden ausgewählten Abschnitt einzeln. Die Liste zeigt oben die Fahrten mit Fehlern. Für einen konkreten Fund bekommt ihr die Straßennummer, den Streckenmeter und bei einem Radfehler das betroffene Rad. Damit lässt sich die Stelle für eine gemeinsame Testfahrt im Spiel eingrenzen.

## In einer Minute vorführen

1. Öffne den Link. Bei 30 km/h auf trockener Fahrbahn bleiben von 100 Abschnitten 90 ohne Befund. Es gibt sieben Hinweise und drei Fehler.
2. Klicke auf **Fehler**. Wähle **Hipkendahl**, OSM 35111852. Der rot markierte Punkt zeigt, wo im Modell vorne rechts bei **456,96 m** der Radkontakt fehlt. Mit **+** vergrößerst du die Stelle.
3. Öffne **Fahrt ansehen**. Das Auto fährt im Radcheck bis zum Fehler. Mit **Zum Fehler** springst du direkt dorthin. Vergleiche **Vorher** mit **Nachher** am selben Rad. Die Variante gilt nur für diese Modellfahrt. Die Gebietsprüfung nutzt weiterhin die Originalabschnitte.
4. Zurück in der Gebietsprüfung kannst du oben deinen Straßennamen oder die OSM-Nummer eingeben. Bei mehreren Treffern helfen Länge und angrenzende Straßen. Eine neue Auswahl, ein anderes Zieltempo oder **Nass** startet die Prüfung erneut.
5. Kopiere die Browseradresse, um die ausgewählte Zeile samt Filter zu teilen. Beispiel für den [Fehler in der Straße In der Gelpe](https://onur160903.github.io/WupperMap/gebiet.html?way=35111852&n=100&limit=30&weather=dry&filter=fail&pick=29601844). **Bericht** speichert alle Ergebnisse als JSON, auch bei aktivem Filter.

## Was die Farben aussagen

| Ergebnis | Bedeutung im Modell | Nächster Schritt |
| --- | --- | --- |
| Rot, Fehler | Ein Rad verliert Kontakt, die gemessene Höhe weicht um mehr als 35 cm ab oder der Fahrer erreicht das Ziel nicht. | Streckenmeter ansehen und die Fahrfläche im Spiel prüfen. |
| Orange, Hinweis | Lenkung oder Haftung gerät an die Grenze. Die Fahrt endet ohne Radfehler. | Dieselbe Fahrt mit geringerem Zieltempo vergleichen. |
| Grün, frei | Der Fahrer erreicht das Ziel ohne erkannten Fehler oder Hinweis. | Bei kritischen Stellen weitere Bedingungen testen. |

Der Suchmittelpunkt liegt auf halber Länge des ausgewählten Abschnitts. Die Prüfung umfasst die 25, 100 oder 250 nächstgelegenen Abschnitte einschließlich der Auswahl oder alle Abschnitte mit Mittelpunkt in höchstens 1 km Luftlinie. Sie berücksichtigt jeden Abschnitt ab 4 m aus dem Radcheck und fährt ihn in der gespeicherten Richtung. Ein Abschnitt kann über den Radius hinausragen. Gleich weit entfernte Abschnitte werden nach OSM-Nummer sortiert. Der gewählte Abschnitt kommt bei Gleichstand zuerst.

Die Simulation im Web Worker verwendet dieselbe 6 m breite Fahrfläche und dieselben Radmessungen wie der Radcheck. Sie prüft 20-mal pro Sekunde jedes Rad mit gültiger Höhenreferenz. Die Karte zeigt die Position des zuerst betroffenen Rades, bei einem reinen Hinweis oder verfehlten Ziel die Fahrzeugmitte. Der Streckenmeter bezieht sich auf die Fahrzeugmitte. Die Kilometerzahl summiert die Abschnittslängen, auch bei vorzeitigem Abbruch.

**Grenzen für das Spiel**

Die Ergebnisse betreffen eine aus Kartendaten und Geländehöhen erzeugte Fahrbahn. Anschlüsse zwischen Abschnitten, Brücken, Tunnel, tatsächliche Straßenbreiten, Verkehr und die Kollisionsflächen der Spiel-Engine brauchen eigene Tests. Die Prüfung ändert weder die Karte noch das Spiel.

## Messwerte aus dem mitgelieferten Stadtmodell

| Auswahl | Zieltempo und Fahrbahn | Ohne Befund | Hinweise | Fehler | Radprüfungen |
| --- | --- | ---: | ---: | ---: | ---: |
| Hipkendahl, 100 Abschnitte | 30 km/h trocken | 90 | 7 | 3 | 86.709 |
| [Westkotter Straße, 1 km Radius](https://onur160903.github.io/WupperMap/gebiet.html?way=241095951&n=1km&limit=70&weather=wet) | 70 km/h nass | 750 | 63 | 25 | 493.516 |
| Alle 17.442 Abschnitte per Kommandozeile | 30 km/h trocken | 16.055 | 1.047 | 340 | 17.406.793 |

## Lokal starten und prüfen

Im Projektverzeichnis einen lokalen Server starten und [die Gebietsprüfung](http://127.0.0.1:8000/gebiet.html?way=35111852&n=100) öffnen.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

In einem zweiten Terminal mit Node.js dieselben Abschnitte prüfen. Die stadtweite Prüfung mit `--n city` gibt es wegen der Datenmenge nur in der Kommandozeile.

```sh
node --test gebiet.test.mjs
node gebiet-cli.mjs --way 35111852 --n 100 --limit 30 --weather dry --summary
node gebiet-cli.mjs --way 241095951 --n 1km --limit 70 --weather wet --summary
node gebiet-cli.mjs --n city --summary
```

Ohne `--summary` enthält die JSON-Ausgabe alle Zeilen in Entfernungsreihenfolge. Mit `--strict` beendet sich der Prüfer bei mindestens einem Fahrfehler mit Code 1. Ungültige Eingaben oder Datenfehler ergeben Code 2.

Der Browsercheck startet einen eigenen lokalen Server. Er prüft sechs Fensterbreiten von 320 bis 1440 Pixeln, Kartenauswahl, Filter, Teilen, Suchwechsel und Radcheck. Er vergleicht den vollständigen Browserbericht mit der Konsolenausgabe. Optional legt `WUPPER_SHOTS` das Zielverzeichnis für Screenshots fest. `WUPPER_CHROME` kann auf eine vorhandene Chromium-Installation zeigen.

```sh
python -m pip install playwright
python -m playwright install chromium
python gebiet_browser.py
```

## Bericht und Datenquellen

`wuppermap/area/1` enthält die Prüfeinstellungen, Datenstand, Quellen, Gesamtwerte und pro Abschnitt einen relativen Radcheck-Link. `first` bezeichnet den ersten Fehler oder bei fehlerfreien Fahrten den ersten Hinweis. Es bleibt bei einer Fahrt ohne Befund leer. `s` und `distance` sind Streckenmeter und Luftlinie zwischen den Mittelpunkten. `time` ist die Zeit seit Fahrtbeginn in Sekunden. Zu `x` und `y` in Metern den Wert `origin` addieren, um Ost- und Nordwert in EPSG:25832 zu erhalten.

Straßen und Hintergrund © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), ODbL 1.0, [Stadtdaten vom 26. Dezember 2026](./city/manifest.json). Geländehöhen von Geobasis NRW, [Datenlizenz Deutschland – Zero 2.0](https://www.govdata.de/dl-de/zero-2-0).
