# Fahrwerklabor

[Hipkendahl öffnen](./fahrwerk.html) · [Sportwagen, 60 cm rechts](./fahrwerk.html?vehicle=sport&dx=60&xray=1) · [Durchfahrt mit Federung](./fahrwerk.html?mode=drive&xray=1)

## Was bringt das für die Spielstrecke?

Die neue Kurve schafft mit dem Referenzwagen 124 von 124 Radtreffern auf der mittleren Fahrlinie. Fährt der Sportwagen aus derselben Pose los, fehlen neun. Mit 60 cm Versatz nach rechts fehlen noch drei, mit 70 cm sind alle da. So lässt sich schon ohne das Spielfahrzeug prüfen, welche Kurve empfindlich auf Fahrzeugmaße und Startposition reagiert.

1. **Fahrlinien** öffnen. Sportwagen wählen und den Wagen mit der Maus, per Berührung oder mit dem Regler nach rechts versetzen. Die farbigen Felder der Tabelle lassen sich direkt auswählen.
2. **Zum ersten Fehler** springt zur ersten betroffenen Aufnahme. **Röntgen** legt die vier Räder und die Federn frei. Die Werte unter der Ansicht zeigen die Einfederung relativ zur unbelasteten Länge. Beim Sportwagen mit 60 cm Versatz endet der Messstrahl vorn links beim Start 1,4 mm über der Straße. Die Zahl direkt am Rad zeigt den senkrechten Abstand vom Strahlende zur Oberfläche darunter. Ohne Fläche an dieser Stelle bleibt der Wert aus. Daraus lässt sich weder der reale Reifenabstand noch eine nötige Änderung am Federweg ableiten.
3. **Durchfahrt** auswählen. Der Wagen fährt mit eigener Lenkung und durchgehender Federung. Die Wiedergabe hält beim nächsten Fehler. Für die Referenz liegt der erste fehlende Radkontakt vorn links bei rund 452,00 m. Mit **Hier Fahrlinien prüfen** einen neuen Kurzversuch in der Nähe starten. Der standardisierte Anfahrtswinkel des Kurzversuchs unterscheidet sich von der freien Durchfahrt.
4. Über **Fahrzeug einstellen** beispielsweise Spurweite und Radstand anpassen. Ein Stern kennzeichnet die geänderten Profile. Der Link in der Adresszeile enthält die Versuchsbedingungen und alle geänderten Profile. Mit **Messdaten** den Vergleich und die ausgewählte Aufzeichnung lokal als JSON speichern.

## Reproduzierbarer Ausgangsversuch

Hipkendahl (OSM 35111852), öffnende Kurve, trocken, Zieltempo 30 km/h. Im Kurzversuch liegt der Messpunkt bei 457,04 m und die Anfahrt bei 18,33 km/h. Bei gleichem Startwinkel und gleicher Bezugshöhe verschieben wir den Wagen von −1 bis +1 m quer zur Fahrtrichtung. Je 10 cm wird die Aufhängung neu initialisiert. 31 Zeitpunkte vom Start bis einschließlich 250 ms ergeben 124 Radproben pro Linie. Das sind 10.416 Radproben für alle vier Fahrzeuge. Grün bedeutet Vollkontakt mit zwei ebenfalls vollständigen Nachbarlinien. Gelb bezeichnet den Rand des vollständigen Bereichs, rot mindestens eine fehlende Probe. Die übrige Straße ist grau und bleibt im Kurzversuch ungeprüft.

| Fahrzeug | Vollständige Linien | Radproben über die Durchfahrt | Davon fehlen VL / VR / HL / HR | Zeitschritte mit Verlust |
| --- | ---: | ---: | ---: | ---: |
| Referenz | 17 / 21 | 49.664 | 9 / 0 / 0 / 4 | 13 |
| Kleinwagen | 14 / 21 | 49.516 | 0 / 0 / 0 / 3 | 3 |
| Sportwagen | 4 / 21 | 49.804 | 33 / 9 / 0 / 51 | 78 |
| Transporter | 14 / 21 | 50.240 | 16 / 0 / 0 / 28 | 44 |

Alle vier erreichen das Ziel. Bei allen fehlen zeitweise Radtreffer. Bei der Durchfahrt zählt ein Zeitschritt mit zwei fehlenden Radtreffern einmal für die Zeit ohne Vollkontakt. Beim Sportwagen fehlen dadurch 93 einzelne Treffer in 78 Zeitschritten.

## Modell und Grenzen

* Der Kurzversuch nutzt [roll](./fahrphysik.mjs) und die bereits vorhandenen vier [Fahrzeugprofile](./fahrzeugtest-core.mjs). Jede Fahrbahn hat eine eigene Anfahrt. Das Original liefert mit der Referenz in der Mitte 67 Treffer. Für eine unveränderte Startpose zwischen Straßenvarianten gibt es den [Spieltest](./spieltest.html?way=35111852).
* Die Durchfahrt startet aus dem Stand mit der Hinterachse 40 cm nach dem Straßenanfang. Die Vorderachse erreicht das Ziel 40 cm vor dem Straßenende, damit die Radstrahlen auf der Geometrie bleiben. Die Stationsanzeige bezieht sich auf die Fahrzeugmitte. Der Regler lenkt zum vorausliegenden Streckenpunkt, begrenzt das Tempo vor Kurven und steuert den Antrieb an den vier Rädern. Die seitliche Verschiebung des Kurzversuchs gilt nur dort. Der Schwerpunktversatz wirkt bei der Durchfahrt.
* Cannon berechnet die Radstrahlen und die Federung bei 120 Hz. Als Grenze gelten 360 s, vier Sekunden ohne ausreichenden Fortschritt oder das Verlassen der Strecke. Gespeichert werden die Messsummen aller Schritte sowie 30 Bilder pro Sekunde, alle Statuswechsel und der letzte Schritt. Der JSON-Bericht enthält die Radwerte pro gespeichertem Bild für den ausgewählten Versuch. Die Wiedergabe läuft im Kurzversuch mit einem Zehntel der Geschwindigkeit.
* Die Schrägansicht projiziert die Fahrbahndreiecke und Radpositionen aus den Messdaten. Reifenprofil, Felgenrotation und Karosserie sind Illustrationen. Die Unterbodenprüfung misst die vertikale Distanz an neun Punkten der Kollisionsbox. Sie liefert keine flächendeckende Kollisionsprüfung oder Aufsetzreaktion. Treffer allein belegen keine tragende Radkraft. Alle Ergebnisse stammen aus dem Modell. Für Aussagen über das Spiel brauchen wir dieselbe Strecke mit dem echten Fahrzeug und den Kollisionsflächen im Spiel.

## Lokal nachprüfen

Im WupperMap-Ordner mit Node.js und Python ausführen. Für den Browsertest muss Playwright für Python mit Chromium installiert sein. Optional zeigt die Umgebungsvariable `WUPPER_CHROME` auf eine vorhandene Chrome-Datei.

```sh
node --test fahrwerk.test.mjs
python fahrwerk_browser.py
python -m http.server 8080 --bind 127.0.0.1
```

[Lokale Ansicht](http://127.0.0.1:8080/fahrwerk.html). Der Browsertest prüft fünf Breiten zwischen 320 und 1440 Pixeln, simulierte Berührung, Maus, Aufzeichnung, Profilauswahl, Messpunktwechsel, Download und Straßensuche. Ein physisches Handy und die Zielengine sind noch offen.
