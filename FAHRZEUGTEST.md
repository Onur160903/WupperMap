# Welche Kurve lohnt einen Test im Spiel?

[Hipkendahl mit Sportwagen öffnen](https://onur160903.github.io/WupperMap/fahrzeugtest.html?way=35111852&vehicle=sport&v=opening&limit=30&weather=dry) · [Uellendahl zum Vergleich](https://onur160903.github.io/WupperMap/fahrzeugtest.html?way=139513886) · [Spieltest](https://onur160903.github.io/WupperMap/spieltest.html?way=35111852)

## In einer Minute vorführen

1. **Hipkendahl, trocken, 30 km/h** öffnen. Das erste Problem sitzt bei 456,96 m vorn rechts. Die Werkstatt erzeugt 13 Varianten. Die öffnende Kurve schafft als einzige alle zwölf Referenzfahrten. Vorher scheitern alle zwölf.
2. **Sportwagen** wählen und die drei Spalten lesen. Jede Zahl gibt an, wie oft ein Radstrahl die Straße trifft. Beim gleichen Start wechselt nur die Fahrbahn. Mit neuer Anfahrt kommt der Fahrer 1,61 m versetzt zur Kurve.
3. **Vorn links (VL)** unter „Neue Anfahrt“ prüfen. Neun von 31 Messungen verfehlen die Straße. Die anderen drei Räder treffen jedes Mal. Der Referenzwagen hätte diesen Unterschied verdeckt.
4. **Schließende Kurve** wählen. Nur neun Fahrten bestehen. Die Variante bleibt verworfen. **Ecke abrunden** verschiebt einen geschützten Netzknoten. Dafür gibt es gar keine Nachher-Fahrt.
5. Zur **öffnenden Kurve** zurückkehren. Die Adresszeile enthält Straße, Vorschlag, Fahrzeug, Wetter und Zieltempo. „Messdaten als JSON“ speichert auch die abgelehnten Varianten samt Gründen. Im Spiel beide Anfahrten und den niedrigen Sportwagen an derselben Stelle prüfen.

| Testprofil | Radstand | Spurweite | Vorher | Gleicher Start | Neue Anfahrt |
|---|---:|---:|---:|---:|---:|
| Referenz | 2,64 m | 1,60 m | 67 | 99 | 124 |
| Kleinwagen | 2,32 m | 1,44 m | 84 | 84 | 124 |
| Sportwagen | 2,74 m | 1,74 m | 62 | 72 | 115 |
| Transporter | 3,30 m | 1,80 m | 65 | 102 | 124 |

Jeder Wert zählt Treffer aus 124 Proben. Der Pilot bremst vor der Kurve auf 19,5 km/h ab. Das gewählte Tempo ist eine Obergrenze für die Zielgeschwindigkeit. Die Messwerte stammen aus der lokalen Modellrechnung. Die Prüfung in der eigentlichen Spielszene steht aus.

## Eine andere Straße prüfen

Oben nach Straße oder OSM-Nummer suchen. Bei mehreren Treffern helfen Länge und Anschlussstraßen. Jeder Test gilt für **einen einzelnen Abschnitt** mit einer modellierten Breite von sechs Metern. Der Pilot braucht vier Meter Länge, die Reparaturwerkstatt fünf. Ohne kritischen Geometriebefund gibt es nur die Originalmessung.

- **Im Modell fahrbar** bedeutet, dass ein kritischer Fehler behoben wurde und alle nachfolgenden Prüfungen bestehen. Wenn mehrere Entwürfe bestehen, zählen weniger verbleibende Hinweise, geringerer maximaler Versatz und dann die geringere Längenänderung. Bei Uellendahl besteht der erste Vorschlag alle Fahrtests. Ein Gebäudehinweis bleibt. Die Kollision mit dem echten Gebäude separat prüfen.
- **Im Spiel nachprüfen** heißt, dass die zwölf Referenzfahrten bestehen, aber die Fahrzeugprüfung, ein Bauwerk oder die Stationsabweichung gegen eine Empfehlung spricht. Die Auswahl im Menü ist keine Freigabe.
- **Verworfen** heißt, dass die Variante bereits bei Anschlüssen, Form, Export oder einer der zwölf Fahrten ausfällt. Erst nach bestandener Exportprüfung ist eine Gegenprobe auf den aus dem GLB gelesenen Dreiecken möglich.

## Was wird gerechnet?

Die [Werkstatt](./repair-core.mjs) erzeugt und prüft die Varianten. Der Referenzpilot fährt beide Richtungen mit 30, 50 und 70 km/h Zieltempo bei trockener und nasser Fahrbahn. Nur vollständig beendete Fahrten ohne Warnung zählen. Diese zwölf Fahrten bleiben bei einem Wechsel der Einstellung gleich.

Für das gewählte Wetter und Zieltempo folgen zwei zusätzliche Messungen auf der Hinfahrt.

- **Fahrlinie** — Alle 50 ms werden die vier Radpositionen jedes Profils auf der aufgezeichneten Fahrt geprüft. Die Räder folgen dem Referenzpiloten. Ein fehlender Treffer oder eine Höhenabweichung über 35 cm zählt als Fehler. Proben jenseits der Streckenenden sind separat ausgewiesen. Nach einem Abbruch gibt es keine Aussage über den Rest der Straße.
- **Federung und Radstrahlen** — Am ersten Radfehler oder Abbruch, sonst in der zeitlichen Mitte der Fahrt, übernimmt [Cannon](./fahrphysik.mjs) für 250 ms mit festem Lenkwinkel. 31 Zeitpunkte bei 120 Hz ergeben je vier Strahlen. Die neue Anfahrt beginnt an der nächstgelegenen Streckenstation. Über einen Meter Abweichung, fehlende Treffer bei einer der beiden Startarten, ein Fehler auf der neuen Fahrlinie oder ein als Brücke oder Tunnel markierter Abschnitt verhindern die Empfehlung.

Die [vier Profile](./fahrzeugtest-core.mjs) sind frei gewählte Testkörper. Masse, Radstand, Spurweite, Räder, Federung und Kollisionsbox variieren. Die Höhe der Box ist keine Dachhöhe. Eine Strahlüberschneidung belegt weder Radlast noch Haftung. Die Geländehöhen ersetzen keine vermessene Brücke. Das Modell prüft weder vier eigenständige Fahrer noch den Verkehr, das Fahrverhalten im Zielspiel oder alle Nachbarstraßen. Für den nächsten Schritt siehe [Physikabgleich](./PHYSIK.md).

## Lokal wiederholen

Im Projektordner mit Python 3 und Node.js starten.

```sh
python -m http.server 8080 --bind 127.0.0.1
```

[Lokale Vorführung](http://127.0.0.1:8080/fahrzeugtest.html?way=35111852&vehicle=sport) im Browser öffnen. Die Tests laufen in einem zweiten Terminal.

```sh
node --test fahrzeugtest.test.mjs fahrphysik.test.mjs radflaeche.test.mjs repair.test.mjs
node fahrzeugtest-batch.mjs --summary
```

Der zweite Befehl nimmt die 169 Abschnittsnummern aus [repairs.json](./repairs.json) und berechnet alle Varianten neu, trocken bei 30 km/h. Im aktuellen Datenstand entstehen 1.344 Vorschläge. Für **16 Abschnitte** besteht mindestens eine Variante alle Modellprüfungen. Sieben weitere brauchen eine Nachprüfung, 143 haben ausschließlich verworfene Vorschläge und bei drei entsteht keine Variante. Für 445 Fahrten einschließlich der Originale vergleicht der Lauf die Zahl der Radproben, das Erreichen des Ziels und das Auftreten von Radfehlern mit dem Referenzpiloten. Ohne `--summary` enthält die Ausgabe auch die Entscheidungen je Abschnitt.

Daten von [© OpenStreetMap-Mitwirkenden](https://www.openstreetmap.org/copyright) unter ODbL 1.0 und [Geobasis NRW](https://www.bezreg-koeln.nrw.de/geobasis-nrw) unter dl-de/zero-2-0.
