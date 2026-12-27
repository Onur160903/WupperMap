# Was bringt die Kurvenprüfung fürs Spiel?

[Radcheck starten](https://onur160903.github.io/WupperMap/radcheck.html?way=35111852) · [Fahrphysik vergleichen](https://onur160903.github.io/WupperMap/physik.html?way=35111852) · [100 Abschnitte prüfen](https://onur160903.github.io/WupperMap/gebiet.html?way=35111852&n=100)

Eine Kurve kann von oben gut aussehen, obwohl der Strahl eines Rads den Boden verfehlt. Mit diesem Versuch lässt sich die Stelle vor einer Änderung wiederfinden und anschließend mit einer Spielszene abgleichen.

1. Im Radcheck auf Hipkendahl mit 30 km/h Zieltempo und trockener Straße den ersten Stopp abwarten. Bei 456,96 m fehlt die Fläche vorne rechts.
2. **Fahrphysik in Zeitlupe** öffnen und **Zeitlupe starten** drücken. Die beiden Fahrzeuge rollen ab den zugehörigen Messpunkten jeweils 250 Millisekunden. Mit dem Regler und der Radauswahl die einzelnen Kontakte verfolgen.
3. **Mit der eigenen Spielszene vergleichen** öffnen. Erst den Plan der ursprünglichen Straße, dann den der geänderten Kurve laden. Die jeweilige Fahrfläche in einer separaten Testszene prüfen. Die beiden Pläne unterscheiden sich.
4. Über **Messung öffnen** die zugehörige Ergebnisdatei auswählen. Bei einer Abweichung springt **Erste Abweichung zeigen** zum betreffenden Rad und Zeitpunkt im Modell. Die Datei bleibt im Browser.

| Hipkendahl | Original | Öffnende Kurve |
| --- | ---: | ---: |
| Startpunkt der jeweiligen Fahrt | 456,96 m | 457,04 m |
| Tatsächliches Starttempo | 19,5 km/h | 18,3 km/h |
| Räder mit Treffer am Start | 3 | 4 |
| Messzeitpunkte mit vier Treffern | 0 von 31 | 31 von 31 |
| Treffer aller Räder zusammen | 67 von 124 | 124 von 124 |

### Was ändert sich bei identischem Start?

Die Startpunkte oben liegen in der Draufsicht **1,61 m** auseinander. Die 8 cm Differenz bei den Streckenmetern beschreiben, wie weit beide Autos entlang ihrer Straßen gefahren sind. Dies sind zwei unterschiedliche Maße.

Mit [Gleicher Start](https://onur160903.github.io/WupperMap/physik.html?way=35111852&same=1) bleiben Position, Höhe, Richtung, Geschwindigkeit und Lenkung der ursprünglichen Fahrt fest. Dann ändert sich nur die Fahrbahn. Die Variante hat am Start **zwei** Treffer, die alte Straße drei. Über die Viertelsekunde trifft die Variante **99 von 124** Strahlen, bei **16 von 31** Messungen alle vier. Die neue Form allein behebt damit die Störung am alten Startpunkt nicht. Für die Spielfahrt beide Fahrlinien und die Übergänge zur Kurve prüfen.

## Messung in der Zielszene

**Fläche vorher** und **Fläche nachher** liefern die [Diagnoseflächen mit Originalfehlern](./RADFLAECHE.md). Damit lässt sich auch die ursprüngliche Kurve mit umgedrehtem Dreieck nachstellen. Beim Laden die Reihenfolge der Eckpunkte beibehalten, Rückseiten wie in Cannon ignorieren. Das reguläre Straßenpaket enthält nur die geprüfte Variante.

Für eine eingebundene Cannon-Welt mit denselben lokalen Achsen und demselben Ursprung reicht [measureRoad](./cannon-host.mjs). Die Maske muss ausschließlich die befahrbare Kollisionsfläche auswählen. Auto, unsichtbare Hilfsebene und Landschaft können eine Lücke sonst verdecken. Die Funktion misst am vorhandenen Collider und setzt kein Fahrzeug in Bewegung.

```js
import {measureRoad} from './cannon-host.mjs'

export async function inspectScene(world, planFile, roadMask) {
  const plan = JSON.parse(await planFile.text())
  const report = await measureRoad(world, plan, roadMask)
  return new Blob([JSON.stringify(report)], {type:'application/json'})
}
```

Der Aufrufer speichert den Blob als JSON. Für andere Engines funktioniert [measureWheels](./radmessung.mjs) ohne weitere Abhängigkeiten. Der zweite Parameter ist eine Funktion mit den Argumenten `(from, to, origin, wheel, tick)`. Sie liefert synchron oder asynchron die lokale Höhe des ersten Fahrbahntreffers auf diesem endlichen Strahl oder `null`. Bei einem technischen Fehler eine Ausnahme auslösen. Eine fehlende Messung ist kein verfehlter Strahl.

- `wuppermap/wheels/1` enthält den Straßenabschnitt, die Variante, Fahrbedingungen, Station und 124 Strahlen. Pro Zeitpunkt kommen VL, VR, HL, HR in dieser Reihenfolge. Den Plan mit voller JSON-Genauigkeit zurückgeben. Nur die lokalen Strahlen in der Engine bei Bedarf auf Float32 umrechnen. Die Schritte 0 bis 30 liegen 1/120 s auseinander.
- `origin` enthält Ost- und Nordwert in EPSG:25832 und die NHN-Höhe. Alle Strahlpunkte sind relative Meter in der Reihenfolge Ost, Nord, Hoch. Anfang und Ende sind getrennt angegeben, da der Wagen kippen kann. Länge 77 cm.
- Bei einem Y-oben-System wie dem [Straßen-GLB](./INTEGRATION.md) mit gleichem Ursprung wird aus `[x,y,z]` der Punkt `[x,z,-y]`. Dann ist die lokale Y-Koordinate des Treffers die gesuchte Höhe. Bei abweichendem Ursprung beide Endpunkte und die Rückgabe umrechnen. Die Straßenvarianten getrennt laden.
- `wuppermap/contacts/1` enthält den unveränderten Plan unter `plan` und das Array `heights`. Der Import prüft auch Koordinaten und Reihenfolge. Treffer gegen Fehltreffer oder mehr als 1 cm Höhenunterschied zählen als Abweichung. Ein passender Bericht beweist die Übereinstimmung der angegebenen Messwerte. Die Herkunft der Datei kann der Browser nicht bestätigen.

## Aufbau und Grenzen

Der Radcheck sucht die erste Störung mit dem bisherigen Testfahrer. Bei einer Fahrt ohne Stopp startet der Vergleich in der zeitlichen Mitte. Für die zweite Fahrbahn wird der nächstgelegene aufgezeichnete Streckenmeter gewählt. Beide Starts übernehmen Position, Richtung, Geschwindigkeit und Lenkwinkel aus ihrer jeweiligen Fahrt. Diese Unterschiede können das Ergebnis beeinflussen.

Der unabhängige Versuch verwendet [cannon-es 0.20.0](./vendor/cannon-es/README.md), vier gefederte Radstrahlen, ein 1.200-kg-Chassis und die Dreiecke der jeweiligen Fahrbahn. Die Lenkung bleibt konstant. Es gibt keinen Antrieb und keine Bremse. Die Federung startet ohne vorheriges Einschwingen. Das neue Fahrzeug fährt nur den kurzen Ausschnitt. Die [zwölf vollständigen Fahrten](./README.md#review-the-proposed-curve) und die [Gebietsprüfung](./GEBIET.md) verwenden den bisherigen Fahrer.

Die Straße wirkt hier über die Radstrahlen. Eine Kollision der Karosserie mit dem Dreiecksnetz wird nicht geprüft. Ein Treffer sagt nichts über die Radlast aus. Gelände, Brücken, Fahrwerk und Material können im Zielspiel anders reagieren. Stimmen die Strahlen überein, bleibt die Fahrt mit dem echten Spielfahrzeug über beide Varianten als nächster Versuch. Bei einer Abweichung zuerst Koordinaten, Maßstab, Flächennormalen und Kollisionsmaske prüfen. Es wurde keine Spielszene geändert oder vermessen.

## Wiederholen

Im Projektordner mit Node.js 22 oder neuer und Python 3 starten.

```sh
node --test fahrphysik.test.mjs
python -m http.server 8080 --bind 127.0.0.1
```

[Lokale Zeitlupe öffnen](http://127.0.0.1:8080/physik.html?way=35111852). Der Test lädt die Straßen in eine zweite Welt, blendet eine fremde Fläche aus und prüft zusätzlich eine leere Szene und fehlerhafte Eingabedateien.
