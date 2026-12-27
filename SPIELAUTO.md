# Den Radkontakt des Spielautos vergleichen

Die [Testfahrt](https://onur160903.github.io/WupperMap/spieltest.html?way=35111852) beantwortet eine konkrete Frage. Verliert auch das andere Auto hier den Kontakt vorne rechts? Dazu reichen eine Viertelsekunde Fahrzeit und vier Kontaktwerte pro Physikschritt. Die Aufzeichnung bleibt lokal.

**Die eingebaute Kontrollfahrt ist eine zweite Cannon-Szene.** Es liegt keine Messung aus einem fremden Spiel vor. Erst mit einer Aufnahme dort lässt sich sagen, wie sich das Spielauto wirklich verhält.

## Hipkendahl als lokales Testpaket

Im WupperMap-Projektordner mit Node.js 22 oder neuer ausführen. Der Zielordner muss neu sein, sein übergeordneter Ordner bereits existieren.

```sh
node spielpaket.mjs ../Hipkendahl-Spieltest
node ../Hipkendahl-Spieltest/kontrollieren.mjs
node ../Hipkendahl-Spieltest/kontrollieren.mjs .
node --test spielpaket.test.mjs
```

Der [Paketexport](spielpaket.mjs) erzeugt genau sieben Dateien. Zwei Fahrpläne und die zugehörigen Diagnoseflächen für Original und Öffnung, dazu Adapter, Anleitung mit Quellen und das Prüfskript. Er verwendet nur mitgelieferte Daten, trockenes Wetter, Zieltempo 30 km/h und identische Startpose. Ein vorhandener Ordner bleibt unangetastet. Im Paket sind weder Spielmessungen noch die Physikbibliothek enthalten.

Der zweite Befehl prüft die Dateien und den gemeinsamen Start ohne weitere Abhängigkeiten. Der dritte lädt zusätzlich die lokale Testszene aus dem angegebenen WupperMap-Ordner. Nur einen vertrauten Projektordner übergeben. Er vergleicht bei 120 Hz alle Kontakte mit dem Modell. Im [Spieltest mit gleichem Start](https://onur160903.github.io/WupperMap/spieltest.html?way=35111852&v=opening&same=1&limit=30&weather=dry) läuft die Kontrollfahrt bewusst mit 60 Hz. Die Schaltfläche „Messung öffnen“ erwartet die Aufnahme eines Fahrzeugs. Fahrplan und Fläche sind die Eingaben für die eigene Szene.

## Ablauf

1. Straße, Variante, Zieltempo, Wetter und Startart auswählen. Fahrplan und bei Bedarf die [diagnostische Fahrbahn](RADFLAECHE.md) derselben Variante exportieren.
2. Das eigene Auto lokal am Startpunkt einsetzen, einmal die Physik laufen lassen und den tatsächlichen Radkontakt aufzeichnen. Die Anleitung unten zeigt beide Schnittstellen.
3. Die JSON-Messung mit dem passenden Fahrplan im Spieltest öffnen. Das erste abweichende Rad ansehen und die Positionsabweichung prüfen. Fährt das Auto schon anders, können die Räder über ganz anderen Stellen stehen. Für einen reinen Vergleich der Fahrbahn dient die [Strahlenmessung](PHYSIK.md).
4. Für den Vergleich zweier Fahrbahnen mit identischem Start die Startart `fixed` verwenden. Bei `driver` kommt die Startpose jeder Variante aus ihrer eigenen Anfahrt. Am Hipkendahl liegen diese Starts etwa 1,61 m auseinander.

## Übergabe an die Spielphysik

[spielauto.mjs](spielauto.mjs) ist ein eigenständiges ES-Modul ohne Importe, Dateizugriffe oder Netzwerk. `makeCase(result, index)` erzeugt aus `comparison(net, options)` den Plan für Original (`0`) oder Variante (`1`). Diesen Plan unverändert als JSON übernehmen. Die Aufnahme enthält den Plan, die Quelle und die selbst gemessenen Zustände.

| Feld im Fahrplan | Bedeutung |
|---|---|
| `schema`, `way`, `variant` | `wuppermap/car/1`, OSM-Wegnummer und Variante |
| `wet`, `limit`, `start`, `station` | Nässe, Zieltempo in km/h, Startart und Station in Metern |
| `origin` | Ostwert und Nordwert in EPSG:25832 sowie Höhe aus dem Modell in Metern |
| `pose.x, y, z` | Schwerpunkt des Chassis relativ zum Ursprung, in Metern nach Osten, Norden und oben |
| `pose.yaw` | Richtung in Radiant, 0 nach Norden, positiv nach rechts |
| `pose.speed` | Tatsächliche Startgeschwindigkeit in m/s. Sie kann deutlich unter dem Zieltempo liegen. |
| `pose.steer` | Vorderradwinkel in Radiant, positiv nach rechts |
| `duration`, `wheels` | 0,25 Sekunden und Radfolge vorne links, vorne rechts, hinten links, hinten rechts |

Die Dreiecke aus dem Flächenexport liegen bereits lokal vor. Bei anderem Ursprung erst in dasselbe lokale System umrechnen. Das Auto startet waagerecht ohne Roll- und Nickwinkel, Drehgeschwindigkeit oder Vertikalgeschwindigkeit. Die Startgeschwindigkeit verteilt sich auf X und Y als `sin(yaw) * speed` und `cos(yaw) * speed`. Die Lenkung bleibt konstant, Antrieb und Bremsen bleiben aus. Die Referenz verwendet das [Fahrzeugprofil](fahrphysik.mjs) mit 1.200 kg, 1,60 m Spur, 2,64 m Radstand und 0,32 m Radradius. Andere Reifen, Federung oder Zeitschritte können andere Ergebnisse liefern.

### Cannon-es mit RaycastVehicle

Das Auto muss bereits in der Szene stehen. Lokale Achsen des Wagens sind +X rechts, +Y vorwärts und +Z oben. Für Cannon den Wagen um `-plan.pose.yaw` um Z drehen und beide Vorderräder auf `-plan.pose.steer` stellen. Radfolge VL, VR, HL, HR einhalten. Bei eigenen Achsen oder abweichender Radfolge die allgemeine Schnittstelle verwenden.

```js
import {listenCannon} from './spielauto.mjs'

// Nach car.addToWorld(world), direkt vor dem ersten Physikschritt.
// Hier gehören ausschließlich Straßenkörper zur Kollisionsgruppe 1.
const recording = listenCannon(plan, car, 1)

// Im laufenden Spiel nach den normalen Physikschritten aufrufen.
function readWhenReady() {
  if (!recording.done) return null
  return JSON.stringify(recording.finish())
}
```

Der Beobachter liest im `preStep` nach dem Fahrzeug die soeben berechneten Radtreffer und die zugehörige Pose vor der Integration. Er summiert die tatsächlichen Physikschritte, auch wenn mehrere in einem Renderbild liegen. Er ändert weder das Auto noch die Kollisionsfilter. Ein Treffer zählt nur, wenn der getroffene Körper zur angegebenen Straßenmaske gehört. Verdeckt eine andere Fläche die Straße, wird kein zusätzlicher Strahl durch diese Fläche geschickt. Bei Abbruch `recording.stop()` aufrufen. Fehler der Aufnahme werden beim Abrufen mit `finish()` gemeldet.

### Beliebiger Motor

```js
import {createRecorder} from './spielauto.mjs'

const recording = createRecorder(plan, 'game')

// Aus dem Physikschritt mit gemessenen Werten aufrufen.
// elapsed ist die Simulationszeit seit dem Start in Sekunden.
function observe(elapsed, state, roadContacts) {
  const {x, y, z, yaw, speed, steer} = state
  const done = recording.sample({
    time: elapsed, x, y, z, yaw, speed, steer,
    contacts: [roadContacts.VL, roadContacts.VR, roadContacts.HL, roadContacts.HR]
  })
  return done ? JSON.stringify(recording.finish()) : null
}
```

Nur den tatsächlichen Kontakt zur Fahrbahn als `true` oder `false` übergeben. Neue Pose und ältere Radwerte im selben Bild verfälschen den Vergleich. Die erste Probe liegt bei 0 s. Mit mindestens 30 Hz bis zur ersten Probe bei oder über 0,25 s aufnehmen. Danach die Funktion nicht mehr aufrufen. Die fertige JSON-Zeichenfolge lokal speichern. Ohne JavaScript kann ein anderer Motor dasselbe Dateiformat schreiben.

```js
const file = {schema: 'wuppermap/drive/1', source: 'game', plan, frames}
```

`source` ist eine Selbstauskunft. Für Versuche immer `test` angeben. Der Adapter kann die Herkunft einer Datei nicht nachweisen.

## Vergleich und Kontrollversuch

```js
import {comparison} from './fahrphysik.mjs'
import {exportSurface} from './radflaeche.mjs'
import {makeCase, compareDrive} from './spielauto.mjs'
import {demoDrive} from './spielprobe.mjs'

// net ist das geladene WupperMap-Straßennetz mit Gelände und Gebäuden.
const result = comparison(net, {way: 35111852, v: 'opening'})
const i = 0
const plan = makeCase(result, i)
const road = exportSurface(result.drives[i].track, result.plans[i])
const file = demoDrive(plan, road, 120)
const report = compareDrive(plan, result.runs[i], file)
```

Straße, Variante, Wetter, Zieltempo, Startart, Ursprung und Radfolge müssen im Plan exakt passen. Für Station und Startwerte des Plans werden ausschließlich Rechenunterschiede bis 10⁻⁹ zwischen Node.js und Browser toleriert. Für die gemessene Startpose gelten Toleranzen von 1 cm räumlich, 0,02 m/s und 0,002 rad für Richtung und Lenkung. Die Zuordnung verwendet für jeden beobachteten Zeitpunkt die nächstgelegene der 31 Referenzproben bei 120 Hz, bei Gleichstand die spätere. Kontaktwerte werden nie interpoliert. Eine Probe jenseits der 250 ms belegt die vollständige Dauer und wird im Vergleich weggelassen. Bei 30 Hz liegen so acht echte Proben im Zeitfenster.

- `frames[i].tick` bezeichnet die zugeordnete Referenzprobe.
- `changes` enthält pro abweichendem Rad den nullbasierten Index in `frames`, den Radnamen sowie Referenzwert `model` und Messwert `actual`.
- `maxDrift` ist der größte räumliche Abstand der Chassismitten in Metern. Bei verschiedenen Messraten trägt auch der Zeitversatz zur nächsten Referenzprobe dazu bei.

Mit `node --test spielauto.test.mjs` im Projektordner reproduzieren. Die separate [Testszene](spielprobe.mjs) kennt nur Plan und Prüffläche. Am Hipkendahl bei 30 km/h Zieltempo, trockener Straße und eigener Anfahrt ergibt sie mit 120 Hz 67 von 124 Kontakten am Original und 124 von 124 an der geöffneten Kurve. Beide Läufe stimmen mit der Referenz überein. Bei identischer Startpose erreicht die Öffnung 99 von 124. Ohne Fahrbahn fehlen am Original alle 67 erwarteten Kontakte. Bereits bei 60 Hz statt 120 Hz ergeben sich dort drei Abweichungen und etwa 3,25 cm Abstand. Diese Gegenprobe zeigt, weshalb eine Abweichung allein noch keinen Kartenfehler beweist.

Straßendaten © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Höhenmodell Geobasis NRW, [dl-de/zero-2-0](https://www.govdata.de/dl-de/zero-2-0).
