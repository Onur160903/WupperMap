# Die Fahrbahn in einer leeren Szene nachmessen

Wenn ein Rad plötzlich keinen Boden findet, hilft eine Gegenprobe. Lade nur die betroffene Straße in eine leere Cannon-Szene und schicke dieselben 124 Strahlen noch einmal los. So kannst du zuerst den Export prüfen und anschließend mit der [Messung in eurer Spielszene](./PHYSIK.md) vergleichen.

## Ein Versuch am Hipkendahl

1. Öffne die [Zeitlupe am Hipkendahl](https://onur160903.github.io/WupperMap/physik.html?way=35111852&v=opening&limit=30&weather=dry) und klappe **Mit der eigenen Spielszene vergleichen** auf.
2. Klicke **Plan nachher** und **Fläche nachher**. Lege beide JSON-Dateien mit ihren ursprünglichen Namen im Projektordner neben `radflaeche.mjs` ab.
3. Führe dort mit Node.js 22 oder neuer diese Zeile aus. Der Befehl erzeugt eine neue Datei und überschreibt keine bestehende Messung.

```sh
node --input-type=module -e "import {readFileSync,writeFileSync} from 'node:fs'; import {measureSurface} from './radflaeche.mjs'; const id='35111852-opening-driver', read=k=>JSON.parse(readFileSync(k+'-'+id+'.json','utf8')); const report=await measureSurface(read('flaeche'),read('messplan')); writeFileSync('messung-'+id+'.json',JSON.stringify(report),{flag:'wx'})"
```

4. Wähle auf derselben Seite unter **Messung öffnen** die Datei `messung-35111852-opening-driver.json`. Alle 124 Werte sollten übereinstimmen. Auch wenn ein Strahl in beiden Szenen den Boden verfehlt, stimmen die Messungen überein.

Für **Plan vorher** und **Fläche vorher** ersetze im Befehl `opening` durch `original`. Beim [Versuch mit identischer Startposition](https://onur160903.github.io/WupperMap/physik.html?way=35111852&v=opening&limit=30&weather=dry&same=1) lade beide Dateien aus diesem Versuch und ersetze `driver` durch `fixed`. Verwende immer die Dateien aus demselben Lauf. Die Namen enthalten weder Wetter noch Zieltempo.

| Start bei trockenem Wetter und 30 km/h Zieltempo | Treffer vorher | Treffer nachher |
|---|---:|---:|
| Aus der jeweiligen Fahrt | 67 von 124 | 124 von 124 |
| Beide auf der alten Fahrlinie | 67 von 124 | 99 von 124 |

Die neue Kurve hilft in diesem kurzen Versuch auch beim gleichen Start. Auf der alten Fahrlinie bleiben aber 25 Strahlen ohne Treffer. Für das Spiel lohnt es sich, die Fahrspur am Kurveneingang zusammen mit der Fahrbahn zu testen. Die Gegenprobe hier prüft nur die exportierte Geometrie in Cannon.

## Format und Grenzen

`exportSurface(track, plan)` liefert ein Objekt mit dem Schema `wuppermap/wheel-surface/1`. Jedes Element in `triangles` enthält drei Punkte in der ursprünglichen Reihenfolge. Jeder Punkt enthält drei lokale Float32-Werte in Metern nach Osten, Norden und oben. `origin` entspricht dem Messplan mit Rechts- und Hochwert in EPSG:25832 sowie der Ausgangshöhe. Den Ursprung beim lokalen Import kein zweites Mal abziehen.

**Die Datei ist ausschließlich zur Diagnose bestimmt.** Sie enthält auch fehlerhafte Dreiecke und ist kein freigegebenes Spiel-Asset. Am Hipkendahl zeigt eines der 356 ursprünglichen Dreiecke nach unten. Die neue Kurve hat 384 Dreiecke. Wer die Reihenfolge der Ecken korrigiert oder Rückseiten mitprüft, verändert den Versuch.

`await measureSurface(data, plan)` lädt eine Variante allein in eine neue `collisionWorld` und ruft `measureRoad` mit Kollisionsmaske 1 auf. Der Bericht enthält den Plan und pro Strahl die lokale Trefferhöhe oder `null`. Der Browser meldet fehlende oder zusätzliche Treffer und Höhenabweichungen über 1 cm. Die Tests vergleichen alle Werte exakt und verschieben als Gegenprobe die Straße um fünf Meter nach unten.

```sh
node --test radflaeche.test.mjs
```

Kartendaten © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright) unter [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Höhen von [Geobasis NRW](./city/) unter dl-de/zero-2-0.
