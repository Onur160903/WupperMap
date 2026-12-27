# Knotencheck

## Ein konkreter Übergang fürs Spiel

1. Öffne [92881194 → 220840431](knotencheck.html?way=92881194&node=26889&from=A&to=C). Die beiden Mittellinien treffen sich am selben Netzknoten. Links bleibt zwischen den äußeren Rändern der getrennten Fahrbahnen trotzdem eine Strecke von **1,308 m** offen. Die violette Linie zeigt die gemessene Verbindung.
2. Klicke **Anschlussfahrt prüfen**. Auf dem geprüften Vorschlag `reduce` verliert bei der ersten trockenen Hinfahrt mit Zieltempo 30 km/h das linke Vorderrad bei 151,485 m den Bodenkontakt. Dort liegt auch die Modellfläche von Ast B, der Gustav-Heinemann-Straße, auf 248,268 m NHN. Ein gemeinsamer Test aller Flächen könnte den Fehler übersehen.
3. Vergleiche die zwei Bauweisen. Die getrennten exportierten Flächen haben in 12 von 12 Läufen mindestens einen fehlenden Radkontakt. Bei durchgehender Fahrbahn sind es 0 von 12. Drei dieser Fahrten sind unauffällig, neun haben weitere Warnungen. Den Unterschied im Spiel mit identischen Startbedingungen und einer eigenen Kollisionsmessung prüfen.
4. Wechsle zu **A → B** und schalte zwischen **Zwei Äste** und **Alle Äste** um. Vorne rechts erscheint an derselben Stelle eine Fläche von Ast C. Ziehe den Regler durch die Spur. **Zum Fund** springt zurück zur ausgewählten Probe.
5. Lade **Bericht ↓ JSON** herunter. Darin stehen alle Knoten des Abschnitts, die 33 Positionen des gewählten Fahrwegs und die in dieser Sitzung ausgeführten Zusatztests. Die Browseradresse öffnet denselben Knoten und Fahrweg. **Spieltest** übergibt die gewählte OSM-Wegnummer.

## Weitere Fälle

Die Suche findet einzelne OSM-Wege nach Straßennamen oder Nummer. Der Beispielweg 92881194 enthält fünf gemeinsame Knoten und 30 gerichtete Fahrwege, darunter drei Innenknoten. An der [Oststraße](knotencheck.html?way=154867857&node=73311&from=A&to=B) treffen vier Äste aufeinander. Alle zwölf Richtungen werden geprüft. Bei A → B verdecken weitere Äste vier fehlende Treffer. Bei B → A bleiben acht offen. Am [Übergang der Bachstraße](knotencheck.html?way=24404254&node=3909) gibt es nur zwei Richtungen.

## Was gemessen wird

- Die Kartendaten stammen aus dem mitgelieferten Wuppertaler Netz. Gemeinsame Punktindizes verbinden Straßen. Räumliche Nähe oder eine Kreuzung in der Draufsicht genügt nicht. Netzknoten sind lokale, ab eins gezählte Indizes. OSM-Nummern bezeichnen die Wege. Gleiche Nachbarpunkte ergeben nur einen Ast. Der ausgewählte Weg hat bei Doppelbelegungen Vorrang.
- Für jeden Knoten werden alle geordneten Paare verschiedener Äste geprüft. Ein durchgehender Weg wird dafür am Knoten geteilt. Das sind geometrisch mögliche Verbindungen im Modell. Einbahnstraßen, Abbiegeverbote, Vorfahrt, Fahrzeuglenkwinkel und Verkehr werden nicht ausgewertet.
- Jeder Arm folgt der Mittellinie bis mindestens 20 m oder zum Ende des Wegs. Das Modell nutzt 6 m breite, auf dem Geländeraster liegende Dreiecksflächen. Der Kantenvergleich aus `seam.mjs` misst die ungedeckte Länge auf der geraden Verbindung der Randpunkte der beiden angrenzenden Exportzellen. Der Wert beschreibt keine Lochfläche. Die zusätzliche Straße geht in diese Kantenmessung nicht ein.
- `turnPath` liefert eine schematische Kurve aus den ersten beiden Ausfahrtrichtungen mit 7 m Ansatz und 1,6 m Spurversatz. Bei 33 Positionen werden je vier senkrechte Radstrahlen mit 2,64 m Radstand und 1,60 m Spurweite ausgewertet. Das sind 132 Stichproben je Richtung. Jede prüft dieselbe Radposition zuerst gegen das befahrene Paar und dann gegen alle Äste. Der höchste Treffer zählt. Orange bedeutet zusätzliche Abdeckung, Rot bedeutet weiterhin fehlende Fläche. Die Zahl der Treffer zählt Radproben, keine einzelnen Schlaglöcher.
- Der Kreis umfasst 3 m um den Knoten. Die Anzeige bevorzugt fehlende Treffer darin, dann verdeckte und anschließend den räumlich nächsten Fund außerhalb. Enge Kurven und kurze Wegstücke können die vereinfachte Spur neben die Fahrbahn führen. Brücken und Tunnel haben hier keine eigene Bauhöhe. Ein fehlender Treffer ist ein Prüfhinweis. Ein Treffer belegt keine glatte oder physikalisch befahrbare Verbindung.
- Die zusätzliche Anschlussfahrt verwendet den vorhandenen Fahrversuch aus `connection.mjs` auf einer eigenen, durchgehenden Spur. Sie benötigt einen geeigneten Reparaturvorschlag am Wegende und einen anschließenden Endpunkt. Je Bauweise prüft sie beide Richtungen mit 30, 50 und 70 km/h Zieltempo bei trockener und nasser Fahrbahn. Weitere Äste werden nur am ersten fehlenden Kontakt je Lauf separat abgefragt. Die Fahrversuche haben eine andere Spur als die 33 Positionen im Plan. Es liegen keine Messwerte aus dem Zielspiel vor.

## Lokal prüfen

Im WupperMap-Verzeichnis starten und [die lokale Seite](http://127.0.0.1:8000/knotencheck.html?way=92881194) öffnen.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

In einem zweiten Terminal die Daten- und Browsertests ausführen. Für den Browsertest werden Python mit Playwright und Chromium benötigt. Alternativ kann `WUPPER_CHROME` auf die lokale Chrome-Anwendung zeigen.

```sh
node --test knotencheck.test.mjs
python knotencheck_browser.py
```

© [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright) (ODbL 1.0) · Geobasis NRW (dl-de/zero-2-0).
