# Stadtwerk · Straßen korrigieren und zusammenhängend testen

Im Verzeichnis von WupperMap starten.

```sh
python -m http.server 8080 --bind 127.0.0.1
```

[Reparatur öffnen](http://127.0.0.1:8080/stadtwerk.html?way=83196141) · [Streckentest öffnen](http://127.0.0.1:8080/stadtwerk.html?modus=route)

## Schmitteborn in einer Minute zeigen

1. **Abfahren** fährt das Original bis zum ersten Fehler. Bei 30,92 m liegt die getroffene Fläche am rechten Hinterrad 35,7 cm über der Sollhöhe. **Rad** vergrößert das Fahrzeug und die geprüften Dreiecke.
2. **Vorschlag** zeigt das geänderte Höhenprofil. Am nächsten Messpunkt bei 31,03 m bleiben 21,1 cm Abweichung. Der Pilot fährt nach der Änderung etwas anders, deshalb stehen beide Positionen am Messwert.
3. **Fahrten mit Fehler** fällt von 12 auf 0. Drei Läufe bleiben ohne Meldung, neun haben Hinweise. Die Spitzensteigung sinkt von 24,6 auf 21,7 Prozent. Aufklappen zeigt auch, warum kleinere Korrekturen ausscheiden.
4. **Übernehmen** merkt sich die ausgewählte Variante auf diesem Gerät. **Straße als GLB** lädt genau die geprüfte Fläche herunter. **Verwerfen** setzt die Auswahl zurück. Der Bericht enthält den Befund, alle Varianten, die Entscheidung, die Fahrspuren und bei Erfolg die geänderten Punkte.

Die Auswahl ändert weder die Ausgangsdaten noch eine andere Strecke. Ein Verweis mit `?way=83196141&vorschlag=z24` öffnet die Ansicht auch ohne gespeicherte Entscheidung. Eine Prüfung im Spiel mit dessen Fahrzeug und Kollisionsmodell steht aus.

## Weitere Abschnitte untersuchen

Straßenname oder OSM-Nummer eingeben, Ergebnis auswählen und den Befund prüfen. **Wuppertal** zeigt die weiteren Fälle auf der Karte. **Erste 20 Höhenfälle** und **Auswahl prüfen** rechnen eine begrenzte Gruppe neu. Nach dem Durchlauf lässt sich unten die **Prüfreihe als JSON** speichern.

Der Stand vom 26.12.2026 enthält 340 Abschnitte mit Fehlern aus [Stadtcheck](./stadtcheck-baseline.json). Davon fehlen 273 im [bisherigen Reparaturkatalog](./repairs.json). Das Verfahren untersucht vier Varianten je Abschnitt. Für 42 von 340 Abschnitten gibt es einen Vorschlag, darunter zwei der ersten 20 bislang unberücksichtigten Höhenfälle. Eine gesperrte Variante erfordert weitere Untersuchung.

- Bei **STEP** bleiben Lage, Endhöhen und gemeinsam genutzte Straßenknoten fest. Eine lokale Gerade zwischen Stützpunkten glättet das Profil. Die maximale Änderung pro Punkt beträgt einen Meter. Außerhalb des gewählten Radius klingt der Eingriff bis zum doppelten Abstand aus.
- Bei **MISS** oder **OUT** werden Breiten von 5, 6,5, 7 und 8 Metern untersucht. Das sind Testgeometrien. Die tatsächliche Straßenbreite muss unabhängig bestätigt werden.
- Die Prüfung sperrt unter anderem kritische Geometrie, sich schneidende Ränder, neue Gebäudetreffer, stärkere Steigungen und neue oder verstärkte statische Hinweise. Brücken und Tunnel brauchen eigene Höhen.
- Nach der Vorprüfung wird ein GLB geschrieben und wieder eingelesen. Zwölf Fahrten prüfen beide Richtungen mit 30, 50 und 70 km/h Zieltempo bei trockener und nasser Fahrbahn. Kein Radfehler, kein Abbruch und kein zusätzlicher Meldungstyp gegenüber der jeweiligen Ausgangsfahrt sind zulässig. Hinweise auf Lenkung und Haftung können bleiben. Ein Vergleich am selben Rad innerhalb von 50 cm entlang der Strecke ist erforderlich.
- Die Übersicht zählt nur die vollständigen Zwölfergruppen, einschließlich Ausgangszustand. Die kurzen Vorprüfungen zählen nicht mit.

## Eine Strecke wiederholen

**Start und Ziel setzen** öffnet die Stadtkarte. Zoomen, verschieben und nacheinander zwei Punkte am Straßennetz auswählen. Alternativ eine der zehn Referenzstrecken wählen oder die lokalen Knotennummern eingeben. Die Adresszeile enthält die gewählten Bedingungen. Bei einer Aktualisierung des Netzes können Knotennummern wechseln.

Die Route verwendet benachbarte Knoten derselben OSM-Wege und gemeinsame Knoten für Übergänge. An einer Kreuzung kann der erste oder letzte befahrene Abschnitt vom Weg abweichen, dessen mittlerer Knoten den Endpunkt vorgegeben hat. Einbahnstraßen und Abbiegeverbote bleiben offen. Die Prüfung verwendet ein durchgehendes sechs Meter breites Band. Für echte Übergänge zwischen unabhängig exportierten Straßen ist eine separate Nahtprüfung nötig.

**12 Fahrten prüfen** variiert Zieltempo, Nässe, Radsatz und Spurlage in zwölf festen Kombinationen. Andere Radsätze verändern die Messpunkte entlang der Fahrlinie. Lenkung und Bremsverhalten des Piloten bleiben gleich. **Alle 10 Strecken** rechnet die 120 Fahrten neu. Der gespeicherte Stand hat 18 ohne Meldung, 18 mit Hinweis und 84 mit Fehler. Diese bewusst ausgewählten Strecken liefern keine stadtweite Fehlerquote.

**Bericht** speichert eine einzelne Fahrt samt Zeitreihe und Ereignissen. **Version vergleichen** liest einen älteren Einzelbericht lokal ein. Endpunkte, Modell, Oberfläche und Fahrbedingungen müssen übereinstimmen. Jedes Ereignis darf nur einmal einem Befund mit gleichem Code und Rad in höchstens zwei Metern Abstand zugeordnet werden. Die Differenzdatei enthält neue und entfallene Ereignisse.

## Reproduzieren

Node.js 22 oder neuer genügt für Messungen und Tests. Alle Befehle laufen im Projektverzeichnis.

```sh
node --test stadtwerk.test.mjs
node stadtwerk-cli.mjs --check
node stadtwerk-cli.mjs --way 83196141
node stadtwerk-cli.mjs --from 22267 --to 2669 > fahrt.json
node stadtwerk-cli.mjs --from 22267 --to 2669 --compare fahrt.json
node stadtwerk-cli.mjs --from 22267 --to 2669 --profile sport --wet --limit 50 --offset=-0.5
```

`--check` wiederholt alle Messungen und vergleicht sie mit [stadtwerk.json](./stadtwerk.json). Nur nach bewusster Überprüfung neuer Daten mit `node stadtwerk-cli.mjs --write` aktualisieren. Die Datei enthält Summen, Abschnittsergebnisse und die zehn Referenzstrecken. Beim Umleiten von JSON-Ausgaben UTF-8 verwenden.

Der zusätzliche Befehl `node stadtwerk-browser.mjs` benötigt das lokal auflösbare Paket Playwright und Chromium. Optional legt `CHROMIUM_PATH` die ausführbare Datei fest und `WUPPER_SHOTS` das Zielverzeichnis für Bildschirmfotos. Der Test startet einen temporären Server auf der lokalen Schnittstelle und schließt ihn wieder.

## Daten und Grenzen

Die Berichte verwenden lokale Meter relativ zu Ost 360000 und Nord 5668000 in EPSG:25832. Der Pilot prüft mit 20 Hz. Höhen stammen aus dem Geländemodell. Mehr als 35 cm Differenz zur Sollhöhe, ein fehlender Treffer und ein Abbruch gelten als Fehler. Fahrzeug und Straße erscheinen in der Übersicht vergrößert. Die Ansicht **Rad** zeigt ihre maßstäblichen Verhältnisse.

© [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright) unter ODbL 1.0 · Geobasis NRW unter [Datenlizenz Deutschland – Zero 2.0](https://www.govdata.de/dl-de/zero-2-0).
