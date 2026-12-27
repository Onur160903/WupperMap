# Wenn vorne rechts die Straße fehlt

[Westkotter Straße mit Testlücke öffnen](https://onur160903.github.io/WupperMap/fahrwelt.html?gap=1) · [Film, 3D-Datei und Messungen](https://github.com/Onur160903/WupperMap/releases/tag/v0.5.0)

## Die Vorführung in einer Minute

1. Lass **Abend** und **Autopilot** eingestellt. Klicke **Fahrt starten**. Solange die Hinterachse noch vor dem Anfang der Strecke steht, liegen erst zwei Räder über der Fahrbahn.
2. Nach rund 5,27 Sekunden hält das Auto von selbst. Die Wagenmitte steht bei **70,34 m**. Das rechte Vorderrad hat die absichtlich eingebaute Lücke schon erreicht. Unter drei von vier Rädern liegt eine Fläche.
3. Schalte **Radkontakt** ein. Wähle **Nachher**, dann **Vorher**. Bei gleicher Uhrzeit, Position und Lenkung findest du mit geschlossener Lücke **vier statt drei Treffer**. So isolierst du die Wirkung der fehlenden Fläche.
4. **Weiter** setzt die ursprüngliche Fahrt mit Lücke fort. Für eine vollständige Gegenprobe wähle **Testlücke schließen** und dann **Fahrt starten**. Beobachte dieselbe Stelle noch einmal.

Der Abstand bezieht sich auf die Wagenmitte. Der Zahlenwert gilt für den trockenen Standardlauf. Eine fehlende Fläche ist hier ein gezielter Test des Werkzeugs. Daraus folgt keine Aussage über den Zustand der realen Westkotter Straße.

## Selbst fahren

Schalte **Autopilot** aus. W und S geben Gas und bremsen, A und D verschieben den Wagen auf der Straße. Alternativ funktionieren Pfeiltasten oder die eingeblendeten Tasten am Handy. Die Leertaste pausiert. In **Frei bewegen** kannst du mit gedrückter Maustaste drehen, mit Umschalt und Ziehen verschieben und mit dem Rad zoomen. **Rundblick** holt den Wagen zurück.

Die 1.105 m folgen Kartendaten und Geländehöhen. Die sieben Kreuzungsstellen helfen bei der Orientierung. Die Lenkhilfe führt auf der Hauptstrecke entlang. Seitenarme, Gebäude, Ampeln und Leitplanken haben keine eigene Fahrzeugkollision. Die vier senkrechten Radproben prüfen die Modellfahrbahn bei 90 Hz. Die Ansicht ohne WebGL zeigt den Versuch von oben. Für eine Fahrt mit Federung gibt es das separate [Fahrwerklabor](./FAHRWERK.md).

## Was davon hilft beim Streckenbau?

- [Bachstraße](./NAHTFAHRT.md) zeigt einen Übergang aus den Kartendaten. Mit dem Geisterauto siehst du beide Fahrlinien. Hier dürfen sich die Positionen unterscheiden.
- [Hipkendahl](./FAHRWERK.md) macht die Abhängigkeit von der Spur sichtbar. Wiederhole die kurze Messung im Sportwagen erst mit 60 cm und dann mit 70 cm Versatz.
- [Schmitteborn und der Streckentest](./STADTWERK.md) zeigen, welche Vorschläge weitere Prüfungen bestehen und welche Straßen noch Arbeit brauchen.

Für die erste unabhängige Messung im Spiel reicht [ein Testpaket für Hipkendahl](./SPIELAUTO.md). Beide Fahrbahnen in einer separaten Testszene mit derselben Startpose fahren, pro Physikschritt die vier Radkontakte mit Zeit aufzeichnen und beide Dateien lokal im [Spieltest](https://onur160903.github.io/WupperMap/spieltest.html?way=35111852&v=opening&same=1&limit=30&weather=dry) öffnen. Dafür muss niemand das Spielprojekt hochladen.

## Selbst prüfen

Aus dem Repository mit Node.js 22 oder neuer und Python 3 starten. Beim Export muss der Zielordner neu sein.

```sh
node --test fahrwelt.test.mjs
node stadtwerk-cli.mjs --check
node nahtfahrt-export.mjs ../Bachstrasse
python -m http.server 8080 --bind 127.0.0.1
```

[Lokale Testfahrt](http://127.0.0.1:8080/fahrwelt.html?gap=1). Der optionale Browsertest benötigt Playwright mit Chromium oder einen lokalen Chrome über `CHROME_PATH`. Bei laufendem Server in einem zweiten Terminal ausführen.

```sh
node fahrwelt-browser.cjs http://127.0.0.1:8080/
node fahrwelt-clip.cjs ../Bildfolge http://127.0.0.1:8080/
```

Die Bildfolge verwendet dieselben Simulationsschritte für beide Seiten. Sie zeigt den Ausschnitt bis zum ersten Fehler. [Datenquellen und Lizenzen](./README.md#sources-and-rights).
