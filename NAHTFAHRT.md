# Die Kehre der Bachstraße

[Hin, trocken, 50 km/h](./nahtfahrt.html?fahrt=2) · [Zurück, nass, 30 km/h](./nahtfahrt.html?fahrt=10) · [Fahrwelt](./fahrwelt.html)

## Was die Fahrt zeigt

Bei **130,35 m** findet der Testfahrer auf dem ursprünglichen Straßenmodell unter dem rechten Vorderrad keine Fläche mehr. Auf der neuen Strecke fährt er mit denselben Einstellungen durch die Kehre und erreicht das Ziel. Der Vergleich zeigt, an welcher Stelle sich die Arbeit an der Kollisionsfläche lohnt, bevor ein Spielauto importiert wird.

1. **Kehre abspielen** beginnt 2,5 Sekunden vor dem ersten Radfehler. Bei Bedarf vorher die Zeitlupe einschalten. Das Bild hält beim ersten Fehler von A.
2. **VR** markiert vorne rechts. Tippe auf ein Rad am Wagen oder wähle es über die vier Tasten aus. Beim trockenen Hinweg mit Limit 50 fehlt vorne rechts nach 12,95 Sekunden der Treffer. Auf B trifft das Rad zu diesem Zeitpunkt bei etwa 154,73 m Höhe auf die Fahrbahn. Die beiden Wagen folgen ihren eigenen Linien und bremsen unterschiedlich. Sie befinden sich am selben Zeitpunkt an verschiedenen Orten.
3. **Geisterauto** blendet A in den Fahrbereich von B ein. **Weiterfahren** lässt B bis zum Ziel fahren. A bleibt im Fehlerbild stehen. **Dreiecke** zeigt, wie die Fahrbahn tatsächlich aufgebaut ist.
4. Über das Tempolimit in der Tabelle eine andere Fahrt wählen. Die Adresse enthält die Nummer des Tests. Beim nassen Rückweg mit Limit 30 fehlen zum Beispiel beide vorderen Treffer gleichzeitig.
5. Über **Selbst fahren** auf B mit W oder ↑ beschleunigen, mit S oder ↓ bremsen und mit A/D oder ←/→ lenken. Auf Touchscreens die Tasten gedrückt halten. Die Spurhilfe zieht das Auto in die Mitte. Das freie Fahren hat kein gewähltes Tempolimit. **Fahrt sichern** speichert den eigenen Lauf separat als JSON.

## Ergebnis am Referenzmodell

| Test | Umfang | Befund |
| --- | ---: | --- |
| Testfahrer A, 20 Hz | 12 Fahrten | 12 mit fehlendem Radkontakt |
| Testfahrer B, 20 Hz | 27.515 Radproben | 12 von 12 Fahrten fehlerfrei |
| [Federung in Cannon](./FAHRWERK.md) auf B, 120 Hz | 170.748 Radproben | 12 von 12 im Ziel, keine fehlenden Radtreffer oder gemessenen Unterbodenkontakte |
| Statische Prüfung am neu eingelesenen GLB | 93 Stationen, je 3 Strahlen | 279 von 279 bestanden |

Alle zwölf Fahrten kombinieren Hin- und Rückrichtung mit trockenem oder nassem Asphalt und 30, 50 oder 70 km/h als Limit. Vor der Kehre bremsen die Fahrer ab. Die angegebenen Limits sind keine gemessenen Kurvengeschwindigkeiten. Innerhalb jeder Fahrt gibt es keinen Neustart an der Kehre. Anfang und Ziel liegen am anderen Ende der Runde. Die hintere Achse startet etwa 40 cm nach dem Anfang, die vordere erreicht das Ziel etwa 40 cm vor dem Ende. Eine zweite Runde über die Startlinie wurde nicht gefahren.

Die Wiedergabe zeigt das vereinfachte Einspurmodell mit 2,64 m Radstand und 1,60 m Spurweite. Für die Radmessung werden vier senkrechte Strahlen verwendet. Fehlt der Längsbezug am Streckenende, zählt das Rad in diesem Schritt nicht. Der unabhängige Cannon-Lauf steuert den Referenzwagen mit Federung und tastet den Unterboden an neun Punkten ab. Die freie Fahrt nutzt eine eigene spurgebundene Lenkhilfe mit 90 Hz. Alle Ergebnisse sind Modellversuche. Eine Aussage über das Spiel setzt einen Test in der Zielengine voraus.

## Was an der Fahrbahn geändert wurde

Die alte sechs Meter breite Fahrbahn A faltet sich in der rund 136,7° engen Kehre. Beim früheren Versuch mit [zwei getrennten Straßenteilen](./INTEGRATION.md#traffic-lab) blieben an der rechten Kante 5,58 m offen. Die beiden Endflächen überschnitten sich auf 16,31 m². Diese getrennten Teile sind eine dritte Variante. Die Wiedergabe vergleicht A und B jeweils als zusammenhängende Strecke.

[Der Entwurf](./nahtfahrt-core.mjs) für OSM-Weg 477145551 hält alle 15 unterschiedlichen Kartenpunkte samt ihren ursprünglichen Geländehöhen fest. Zwei kubische Bézierbögen mit je 20 Abschnitten treffen sich mit gemeinsamer Tangente am Scheitel. Auf dem letzten Meter davor und dem ersten Meter danach läuft die Steigung weich in die Waagerechte. Die Strecke wächst von 258,13 auf 262,50 m. Die größte absolute Steigung fällt von 15,98 auf 13,51 Prozent. Die Breite bleibt sechs Meter. Das ist ein speziell für diese Kehre entworfener Verlauf, keine Vermessung der realen Fahrbahn.

Am gemeinsamen Start- und Zielpunkt liegen die beiden Randpaare geometrisch genau aufeinander. Der Export enthält wegen der Texturkoordinaten dort getrennte Vertex-Indizes. Er verwendet keine zusätzliche Endverlängerung. Nach dem erneuten Einlesen prüft die Anwendung alle 184 Dreiecke auf Orientierung, beide umlaufenden Ränder auf Kreuzungen sowie alle benachbarten Querschnitte auf Lücken. Die Fahrsimulationen auf B lesen die Dreiecke aus genau diesem GLB.

## So lässt sich der Import im Spiel prüfen

**Fahrbahn ↓ GLB** und **Messwerte ↓ JSON** herunterladen. Die Dateien werden im Browser erzeugt. Die Messwerte enthalten die zwölf Paare und in `pilotTrace` die vier Radspuren der aktuell ausgewählten automatischen Fahrt.

1. Das GLB in Metern und in seiner ursprünglichen Lage als statische Dreiecksfläche laden. Bei Achsen- oder Maßstabsänderungen dieselbe Transformation auch auf die Messpunkte anwenden.
2. Für jede Zeile in `pilotTrace.exportedSurface` am lokalen Ort `x, z` einen Strahl von oberhalb der Straße senkrecht nach unten schicken. Im GLB zeigt +X nach Osten, +Y nach oben und +Z nach Süden. Die Spalten stehen in `pilotTrace.columns`. `SKIP` bedeutet kein gültiger Längsbezug. Die Proben in `originalUntilStop` stammen hingegen von A und dienen nur der Fehleranalyse.
3. Die getroffene lokale Höhe mit `hit_y` vergleichen. `reference_y` ist die Sollhöhe der Mittellinie am zugehörigen Längsbezug. Bei der Standardfahrt liegen 1.988 Radproben für B vor. Alle treffen. Der lokale Test reproduziert die gespeicherten Werte auf den GLB-Dreiecken mit höchstens 0,051 mm Abweichung durch Rundung. Das ist die Genauigkeit des Datenaustauschs in WupperMap, keine Vorgabe für die Physikengine.
4. Erst dann das Spielauto über dieselbe Kurve fahren. So lassen sich fehlende Dreiecke oder abweichende Importachsen von der Wirkung von Spurweite, Federweg und Fahrstil unterscheiden. Für den Vergleich die Fahrtrichtung, das Tempo vor der Kehre und den Radkontakt je Zeitschritt festhalten.

## Lokal nachprüfen

Im WupperMap-Ordner ausführen. Für den Browsertest werden Playwright für Python und Chromium benötigt. Alternativ kann `WUPPER_CHROME` die vorhandene Browserdatei angeben.

```sh
node --test nahtfahrt.test.mjs
python nahtfahrt_browser.py
python -m http.server 8080 --bind 127.0.0.1
```

[Lokale Fahrt öffnen](http://127.0.0.1:8080/nahtfahrt.html?fahrt=2). Der Browsertest prüft sechs Fensterbreiten von 320 bis 1440 Pixeln, Radwahl, Fehlerstopp, Geisterauto, Tastatur, Zeigertasten und Downloads. Der Node-Test prüft zusätzlich absichtlich geöffnete und gekreuzte Straßenränder und die exportierten Strahlen aller zwölf Fahrten.

[Quellen und Rechte](./README.md#sources-and-rights) · © OpenStreetMap-Mitwirkende · Geobasis NRW
