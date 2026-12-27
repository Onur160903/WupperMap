# Frei durch Wuppertal fahren

[Selbst fahren](https://onur160903.github.io/WupperMap/freifahrt.html) · [Eine Kurve ansehen](https://onur160903.github.io/WupperMap/freifahrt.html?demo=abbiegen) · [Bremsversuch am Haus](https://onur160903.github.io/WupperMap/freifahrt.html?demo=haus) · [Bremsversuch an der Leitplanke](https://onur160903.github.io/WupperMap/freifahrt.html?demo=leitplanke)

## Zeig zuerst die Kurve

Öffne die [Vorführung](https://onur160903.github.io/WupperMap/freifahrt.html?demo=abbiegen). Der Wagen startet in Barmen, bremst vor der Kreuzung, biegt links in die Wuppermannstraße ein und hält nach rund 54 Metern an. Drück unterwegs eine Fahrtaste, um zu übernehmen. Die Vorführung benutzt dieselbe Lenkung und denselben Motor wie du.

## Deine Straße auswählen

1. Öffne die **Karte** mit M oder tippe auf die kleine Karte. Suche beispielsweise nach **Hipkendahl**. Du kannst auch direkt auf eine Straße tippen.
2. **Hier starten** setzt den Wagen an eine freie Stelle. **Als Ziel** berechnet den Weg von deiner aktuellen Position. Du entscheidest selbst, wo du abbiegst.
3. Über **Pause → Fahrt teilen** bekommst du einen Link mit Startpunkt, Richtung, Wetter und gegebenenfalls Ziel. Er enthält keine Messung. Die gewählten Orte sind für jeden mit dem Link sichtbar.

| Aktion | Tastatur |
| --- | --- |
| Gas geben | W oder ↑ |
| Bremsen, danach rückwärts fahren | S oder ↓ |
| Lenken | A und D oder ← und → |
| Bis zum Stillstand bremsen und halten | Leertaste |
| Auf die Straße zurücksetzen | R |
| Karte öffnen | M |
| Kamera wechseln | C |
| Pause und Einstellungen | Esc oder P |

Auf dem Handy gleichzeitig Gas und eine Richtung gedrückt halten. In der Pause kannst du Touch-Steuerung, Wetter, Ton und sichtbare Kontaktflächen einstellen. Mit **C** wechselst du zwischen Verfolgerkamera, Vogelperspektive, freier Kamera und Motorhaube. Ziehen dreht die freie Kamera, das Mausrad zoomt. Ohne WebGL öffnet sich die fahrbare Karte in zwei Zoomstufen.

## Hätte Bremsen gereicht?

Öffne den [Versuch an der Hauswand](https://onur160903.github.io/WupperMap/freifahrt.html?demo=haus). Warte bis zum Kontakt. Der rote Punkt zeigt die Stelle, die türkisfarbene Linie den Umriss des Testwagens. Wähle unten anstelle von **Originalfahrt** den Eintrag **0,5 s vorher bremsen**. Die gestrichelte Kontur zeigt, wo der Wagen ursprünglich die Wand berührt hat.

[![Die linke vordere Ecke des Testwagens erreicht die Hauswand. Der rote Punkt markiert den Kontakt.](./freifahrt-kontakt.jpg)](https://onur160903.github.io/WupperMap/freifahrt.html?demo=haus)

| Versuch im trockenen Modell | Original | 0,2 s vorher bremsen | 0,5 s vorher bremsen |
| --- | --- | --- | --- |
| [Hauswand](https://onur160903.github.io/WupperMap/freifahrt.html?demo=haus) | Kontakt mit 25 km/h | Kontakt mit 24 km/h | Stopp nach 3,30 m ohne Kontakt |
| [Leitplanke](https://onur160903.github.io/WupperMap/freifahrt.html?demo=leitplanke) | Kontakt mit 26 km/h | Kontakt mit 11 km/h | Stopp nach 1,02 m ohne Kontakt |

Die Meter sind der **zurückgelegte Bremsweg**, kein Restabstand zur Wand. Null auf der Zeitleiste ist der ursprüngliche Kontakt. Der Vergleich übernimmt den vollständigen Zustand vor dem Bremsen und die aufgezeichnete Lenkung. Er ersetzt Gas und Rückwärtsgang durch eine gehaltene Bremse. Nach dem Ende der Aufnahme bleiben Lenkeingabe und Wetter gleich, bis das Auto steht oder etwas trifft. Die Originalfahrt bleibt erhalten. Bei einer sehr kurzen Aufnahme fehlen entsprechend frühe Bremszeitpunkte.

Bei eigener Fahrt erreichst du das über **Pause → Kontakt in Zeitlupe**. Mit dem Regler gehst du Bild für Bild durch bis zu vier Sekunden vor dem letzten Kontakt. **Messung als JSON** speichert auf Wunsch das Original mit Eingaben, Fahrzeugzustand, Wetter und Kontaktstelle. Das Protokoll liegt bis dahin nur im Arbeitsspeicher. Ein neuer Start löscht es. **R** erhält die letzte Aufnahme.

## Was davon hilft beim Spiel?

- Eine Stelle lässt sich mit identischer Ausgangslage wiederholen. Die zwei Versuche trennen Änderungen am Bremszeitpunkt von Änderungen an der Straße.
- Bei streifendem Kontakt kann der Wagen an der Kante entlanggleiten. Ein Frontalaufprall stoppt ihn. Gebäude verwenden die Grundrisse aus dem Stadtpaket. Dieselben modellierten Leitplanken erscheinen in der Fahransicht, auf der Karte und in der Kontaktprüfung.
- Die Messung enthält 90 Schritte pro Sekunde, lokale Meter nach Osten und Norden und einen Winkel im Uhrzeigersinn ab Norden. Für einen Abgleich mit einem anderen Fahrzeug zuerst Radstand, Spurweite, Bremsweg und Lenkreaktion bei gleicher Eingangsgeschwindigkeit messen. Die [Schnittstelle für den Radkontakt](./INTEGRATION.md) und die [kontrollierte Testlücke](./FAHRWELT.md) bleiben eigene Versuche.

## Grenzen

Das mitgelieferte Netz umfasst rund 1.621 km Wege mit 2.038 suchbaren Straßennamen und 108.319 Gebäudegrundrissen. Einige Teilnetze sind getrennt. Für nicht verbundene Ziele kannst du direkt dort starten. Die Wegführung ignoriert Verkehrsregeln. Breiten, 7.036 Leitplankensegmente, Fassadendetails und Straßenmöbel sind Modellannahmen. Brücken und Tunnel liegen auf dem Gelände. Bäume, Laternen, Wasser und Schienen haben keine eigenen Kollisionskörper. Es gibt keinen Verkehr.

Die Fahrzeugbewegung wird in der Ebene berechnet. Beim Rangieren folgt sie der Achsgeometrie. Bei höherem Tempo wirken zusätzlich seitliche Reifenkräfte, Lastverlagerung und begrenzte Haftung. Beim Bremsen und bei Regen steht weniger Kurvengrip zur Verfügung. Die Karosserie federt beim Nicken und Wanken. Die vier sichtbaren Reifen folgen dem Gelände. Für steile Anfahrten gibt es eine Anfahrhilfe. Verformung, Sprünge und vier unabhängige Federbeine sind in diesem Modus nicht simuliert. Alle Zahlen gelten für den Testwagen. [Kartendaten und Rechte](./README.md#sources-and-rights)

## Lokal prüfen

Starte im Projektordner mit Python 3.10 oder neuer einen lokalen Server. Verwende für die Tests Node.js 20 oder neuer.

```sh
python -m http.server 8080 --bind 127.0.0.1
```

[Lokale Fahrt öffnen](http://127.0.0.1:8080/freifahrt.html). Die Kartendaten liegen im Repository. In einem zweiten Terminal im Projektordner laufen die Modelltests ohne Browser.

```sh
node --test freifahrt-*.test.mjs
```

Für den zusätzlichen Browsertest muss Node das Paket `playwright` finden. Bei bereits installiertem Chrome kannst du `CHROME_PATH` auf dessen ausführbare Datei setzen. Alternativ lokal Playwright und Chromium einrichten.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node freifahrt-browser.cjs http://127.0.0.1:8080/
```

Der Browsertest fährt mit Tastatur und simulierten Touch-Eingaben, prüft die Routenwahl, vier Kameras, Bergung, Rückwärtsgang, Pause, Export und die zwei Bremsversuche. Er kontrolliert WebGL und die Kartenansicht ohne WebGL.
