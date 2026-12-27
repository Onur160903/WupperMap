# WupperMap

[**Drive through Wuppertal**](https://onur160903.github.io/WupperMap/freifahrt.html) · [Cockpit at dusk](https://onur160903.github.io/WupperMap/freifahrt.html?kamera=cockpit&wetter=abend) · [Brake in traffic](https://onur160903.github.io/WupperMap/freifahrt.html?demo=verkehr) · [Anleitung auf Deutsch](./FREIFAHRT.md)

[![The orange WM 26 coupé on wet asphalt in Westkotter Straße](./freifahrt.jpg)](https://onur160903.github.io/WupperMap/freifahrt.html?kamera=auto&wetter=regen)

Drive with **W A S D** or the arrow keys. Press **M**, search for a street, then choose **Hier starten** to start there or **Als Ziel** to get directions. **1–5** switch cameras. **R** brings you back to a clear stretch of road. You can also [watch a left turn](https://onur160903.github.io/WupperMap/freifahrt.html?demo=abbiegen) and take over with a driving key.

Open the [live suspension view](https://onur160903.github.io/WupperMap/freifahrt.html?fahrwerk=an). Brake and watch the load shift onto the front tyres. Each wheel has its own spring, damper, contact state and speed. Press **Esc → Fahrwerk im Standbild** to read the values at your own pace.

In the [traffic experiment](https://onur160903.github.io/WupperMap/freifahrt.html?demo=verkehr), the test car crosses into the path of an oncoming vehicle. Select **0,5 s vorher bremsen** and then **1 s vorher bremsen**. The first run still ends in contact. The second stops in 8.66 m. Both replay the recorded traffic. Vehicle contacts affect the test car only.

**Would earlier braking have helped?** Open the [wall test](https://onur160903.github.io/WupperMap/freifahrt.html?demo=haus) or [guardrail test](https://onur160903.github.io/WupperMap/freifahrt.html?demo=leitplanke). At impact choose **0,5 s vorher bremsen**. The orange car now stops short. The dashed outline marks its original pose. Change to **0,2 s vorher bremsen** and both examples still hit. These are measurements of the test model.

Try a [manual guardrail impact](https://onur160903.github.io/WupperMap/freifahrt.html?way=241095951&verkehr=aus). Hold **W + A** together until contact. Press **Esc → Kontakt in Zeitlupe** to inspect up to four seconds of driving. **Fahrt teilen** links the starting pose, destination, traffic setting and weather. Use **Messung als JSON** for the separate local recording.

The bundled city has **2,038 searchable street names**. Streets and building footprints come from OpenStreetMap. Traffic, signals and storefronts are generated. Road widths and barriers are estimates for testing. Bridges and tunnels follow the same terrain. Directions ignore traffic rules. [Data and licences](#sources-and-rights).

Run locally with `python -m http.server 8080 --bind 127.0.0.1` and open [free drive](http://127.0.0.1:8080/freifahrt.html). Run `node --test` and, with Playwright installed, `node freifahrt-browser.cjs http://127.0.0.1:8080/`. [Setup and test guide](./FREIFAHRT.md#lokal-prüfen).

### Repeat the wheel experiment

[**Open the controlled gap**](https://onur160903.github.io/WupperMap/fahrwelt.html?gap=1) · [Watch the two runs and get the v0.5.0 test kit](https://github.com/Onur160903/WupperMap/releases/tag/v0.5.0) · [Anleitung auf Deutsch](./FAHRWELT.md)

[![Orange test car on Westkotter Straße at dusk, ready for a 1,105 m run](./fahrwelt.jpg)](https://onur160903.github.io/WupperMap/fahrwelt.html?gap=1)

Press **Fahrt starten**. At **70.34 m** the front right wheel is over a gap I cut into the test surface. Switch between **Vorher** and **Nachher** at the stop. The car stays still while the road changes underneath it. Three wheels hit the original test surface. All four hit the closed surface.

| Experiment | What to look for |
| --- | --- |
| [Bachstraße](https://onur160903.github.io/WupperMap/nahtfahrt.html?fahrt=2) | Follow the ghost through a rebuilt turn, then [inspect the exported mesh](./NAHTFAHRT.md). |
| [Driving lines](https://onur160903.github.io/WupperMap/fahrwerk.html?vehicle=sport&dx=60&xray=1) | Move the sports car 10 cm to the right, from +60 to +70. Watch the last three misses disappear in a 250 ms sample. |
| [Repair search](https://onur160903.github.io/WupperMap/stadtwerk.html?way=83196141) | Review a height change on Schmitteborn. The [search](./STADTWERK.md) produced 42 proposals across 340 failing sections. |
| [Suspension](https://onur160903.github.io/WupperMap/fahrwerk.html?mode=drive&xray=1) | Track spring travel over a [continuous drive](./FAHRWERK.md) and stop on the first missed contact. |
| [Ten routes](https://onur160903.github.io/WupperMap/stadtwerk.html?modus=route) | Replay 120 selected runs. 84 still fail. [Download the report](./stadtwerk.json). |
| [Westkotter Straße](https://onur160903.github.io/WupperMap/fahrwelt.html?gap=1) | Close the deliberate gap with **Testlücke schließen**, then drive past the old stop. |

**Find a broken road, reproduce the failure and hand the geometry to a game developer.** WupperMap is an independent browser tool for Wuppertal. The demo uses its own road surfaces and vehicle model.

[**Compare two road surfaces**](https://onur160903.github.io/WupperMap/physik.html?way=35111852) · [**Scan 100 streets**](https://onur160903.github.io/WupperMap/gebiet.html?way=35111852&n=100) · [Deutsche Kurzanleitung](./PHYSIK.md)

### Test your own car on Hipkendahl

[**Open the wheel comparison**](https://onur160903.github.io/WupperMap/spieltest.html?way=35111852&v=opening&same=1&limit=30&weather=dry) · [Vehicle adapter and local recording](./SPIELAUTO.md)

Start **Kontrollfahrt** and select **Zur ersten Abweichung**. Each pair of strips puts the 120 Hz model above the independent 60 Hz replay. On the original surface, three of the 64 compared wheel samples disagree. To test a real vehicle, export each plan and surface, run the car in an isolated scene, then open the matching recording with **Messung öffnen**. The browser reads the file locally.

[![Hipkendahl wheel comparison at the first discrepancy in the independent control run](./spieltest.png)](https://onur160903.github.io/WupperMap/spieltest.html?way=35111852)

| Question | Try it | What to check |
| --- | --- | --- |
| Where do test drives fail? | [City map](https://onur160903.github.io/WupperMap/stadtcheck.html?filter=fail) | Open a grid cell, pick a section, replay the first failure. [How map revisions are compared](./STADTCHECK.md) |
| Could a third road hide a gap? | [Junction 26889](https://onur160903.github.io/WupperMap/knotencheck.html?way=92881194) | Switch between two arms and all arms. [Junction method](./KNOTENCHECK.md) |
| Does the fix work for another vehicle? | [Sports car on Hipkendahl](https://onur160903.github.io/WupperMap/fahrzeugtest.html?way=35111852&vehicle=sport&v=opening&limit=30&weather=dry) | The revised approach still misses nine front-left samples. [Proposal ranking and four test vehicles](./FAHRZEUGTEST.md) |

### Catch a wheel losing contact

[**Watch the car stop on Hipkendahl**](https://onur160903.github.io/WupperMap/radcheck.html?way=35111852) · [Run locally](#run-locally)

The car drives itself. Leave **30 km/h** and **Trocken** selected. At 8× playback the first stop takes about seven seconds after loading.

1. Look at the red **Vorne rechts** marker. At 456.96 m the right front wheel has no road beneath it. The left front wheel still has contact.
2. Select **Nachher** with **Öffnende Kurve**. The nearest drive sample is at 457.04 m. The road now sits 0.6 cm below the expected wheel height. Toggle **Vorher** and **Nachher** to inspect both surfaces in a fixed overhead view. Tap another wheel to inspect it.
3. Use **3 s Anfahrt** on either side to replay the approach at normal speed. The replay pauses at the selected sample or an earlier failure. **Weiter** resumes the drive. The timeline covers recorded time, which can end before the destination.
4. Search by street name or OSM way ID. Pick a section using its length and adjoining streets. The snapshot contains 17,442 drivable sections of at least four metres. Try another target speed or a wet surface. If a checked curve is unavailable, you can still experiment with 5, 7 or 8 m widths against the 6 m baseline.

![Radcheck paused on the first front-right miss, with the original surface and proposed curve controls](./radcheck.png)

The pilot measures at 20 Hz. Speeding up playback preserves every check. The comparison pairs samples by distance from the start, so the two clocks can differ. The app warns when the nearest sample is at least a metre away. Steering and grip warnings alone do not stop the car. Without WebGL, the overhead view works throughout. Width experiments leave the original road and exports unchanged.

### Isolate a change to the collision surface

Open **Fahrphysik in Zeitlupe** from the wheel check. The car rolls freely in [Cannon](./vendor/cannon-es/README.md) for a quarter second. The first comparison starts each vehicle on its own driving line. Hipkendahl gets 67 of 124 wheel ray hits on the original and 124 on the revision. The start points are 1.61 m apart.

Select [**Gleicher Start**](https://onur160903.github.io/WupperMap/physik.html?way=35111852&same=1) to keep the original position, speed, steering and heading. The revision now gets 99 hits and initially misses two wheels. This makes the old driving line worth testing in the game. The built-in comparison runs in a separate test scene.

Download the [measurement plans](./PHYSIK.md) and [diagnostic meshes](./RADFLAECHE.md) to reproduce the collision queries. The browser accepts the results of 124 casts against an external scene and highlights discrepancies. Keep the two surfaces and the two start modes separate.

### Pick the next street to test

The [area check](./GEBIET.md) ranks nearby road sections and links each finding back to a recorded drive. Run these from the project root using Node.js 22 or newer.

```sh
node gebiet-cli.mjs --way 35111852 --n 100 --summary
node gebiet-cli.mjs --n city --summary
node --test gebiet.test.mjs fahrphysik.test.mjs radflaeche.test.mjs
```

Append `--strict` to return exit code 1 on a failed drive. Omit `--summary` to get all the individual records. On the local server, open [the area](http://127.0.0.1:8080/gebiet.html) or [the physics comparison](http://127.0.0.1:8080/physik.html).

### Review the proposed curve

[**Compare Hipkendahl**](https://onur160903.github.io/WupperMap/reparatur.html?way=35111852) · [**Download the tested road**](https://onur160903.github.io/WupperMap/hipkendahl.zip) · [**See why the corner cut fails**](https://onur160903.github.io/WupperMap/reparatur.html?way=35111852&v=cut)

**Hipkendahl went from 0 to 12 clean model drives out of 12.** At a target of 30 km/h in dry conditions, the original loses wheel contact at 456.96 m. The proposed curve keeps all six protected points. Its centreline moves by at most 2.97 m. Three slope warnings and four building warnings remain. Check these and the adjoining roads before using the proposal in a game.

[![The original road in red, the proposed curve in mint and all twelve drive results on Hipkendahl](./repair.png)](https://onur160903.github.io/WupperMap/reparatur.html?way=35111852)

The [repair check](./INTEGRATION.md#road-repair-check) covers all **169** critical individual ways in the snapshot. **23** have a proposal ready for review. The other **146** remain open. The original city data stays unchanged. Use **169 Abschnitte** to search the results or rerun the comparison in your browser. The [validation notes](./STATUS.md) explain why two previous proposals lost eligibility.

[Uellendahl](https://onur160903.github.io/WupperMap/reparatur.html?way=139513886) shows what a 10 cm correction can do. A curve passes eleven drives and loses wheel contact at 91.23 m on the wet return run with a target of 70 km/h. Moving one point west clears all twelve. Choose **Vor der Feinkorrektur** to inspect the earlier curve.

### Can the car reach the next road?

Way 92881194 passes all twelve drives in isolation after repair. Continue onto way 220840431 and **all twelve drives lose contact** on the two separate surfaces. At 30 km/h in the dry, the left front wheel misses the road while the car's centre is still 77 cm short of the junction.

![Junction comparison showing the missed wheel between two road surfaces, three clean drives and nine grip warnings on a continuous surface](./connection.png)

[Run locally](#run-locally) and [open the junction](http://127.0.0.1:8080/reparatur.html?way=92881194&v=reduce&next=220840431). Switch between **Getrennt** and **Durchgehend** to check the same wheel position. The continuous surface restores contact, with three clean drives and nine grip warnings. The route also intersects a building footprint. The [junction check](./INTEGRATION.md#compare-an-end-connection) is a diagnostic. The ZIP still contains the individual road only.

### Connected roads

[**Open the mobile report**](https://onur160903.github.io/WupperMap/bericht.html) · [**Replay the first lost contact**](https://onur160903.github.io/WupperMap/labor.html?tool=pilot&way=477145551&s=130.3534) · [**Inspect the open seam**](https://onur160903.github.io/WupperMap/pruefen.html?way=477145551&ref=1&split=1&at=128.675) · [**Get the evidence ZIP**](https://onur160903.github.io/WupperMap/bachstrasse.zip)

<p align="center">
<img src="./pilot.png" width="24%" alt="Autonomous test driver missing a wheel contact on Bachstraße">
<img src="./seam.png" width="24%" alt="Two road meshes with an exposed right edge and interior overlap">
<img src="./junction.png" width="24%" alt="Signal timing and queues on a three-arm intersection in Barmen">
<img src="./deck.png" width="24%" alt="Bridge clearance with terrain, approaches and road crossings">
</p>

The driver loses wheel contact at station **130.35 m** on the connected Bachstraße route. Two separately started runs finish cleanly after splitting the road. The exported edge geometry shows why the job is still open. In plan view, **5.58 m of the right edge connection** is uncovered, and the two terminal cells overlap by **16.31 m²**. The next step is a connector mesh and an uninterrupted drive in both directions. [Reproduce the check](./INTEGRATION.md#traffic-lab).

### Traffic lab

| Tool | What to try |
| --- | --- |
| [Junctions and signals](https://onur160903.github.io/WupperMap/labor.html?tool=junction&node=3905) | Select one of 10,948 junctions, change a turn or green time and measure the queue. Save the plan as JSON. |
| [Bridges and tunnels](https://onur160903.github.io/WupperMap/labor.html?tool=deck&way=38992599) | Adjust a tunnel profile, inspect the headroom and slope, export the road as GLB or GeoJSON. |
| [Test driver](https://onur160903.github.io/WupperMap/labor.html?tool=pilot) | Replay 400 segment tests. The deterministic model reports 378 clear, 15 warnings and 7 failures. Reaching the end alone does not count as a pass. |
| [Device benchmark](https://onur160903.github.io/WupperMap/labor.html?tool=frames) | Compare nine WebGL flights in Standard and Eco. Export frame intervals and the slowest sites for this device. |
| [Revision comparison](https://onur160903.github.io/WupperMap/labor.html?tool=versions) | Compare two local release snapshots or inspect the split experiment for 74 ways and one connected route. Every join still needs work. |

Select **Melden** to save an offline report or prepare a GitHub issue. Review the public draft before submitting it. The lab starts muted. Enable sound for signal changes, vehicle load, braking and wheel contact warnings. [Machine-readable check summary](./pulse.json).


[**Open the road inspector**](https://onur160903.github.io/WupperMap/pruefen.html) · [**Explore 17,603 sections**](https://onur160903.github.io/WupperMap/pruefen.html?liste=1)

### Can a car stay on this road?

On Bachstraße, a 136.7° turn folds the inside of a six-metre road mesh. Select **Teilung testen** to inspect two separate strips. Both pass the geometry check, with two grade warnings still visible. The junction itself needs a separate test in the target game. Switch between the two parts, open a test drive or download the models and measurements.

<p align="center">
<img src="./review.png" width="31%" alt="Original road with a folded triangle at 132.7 metres">
<img src="./compare.png" width="31%" alt="Two test strips separated at the bend with 180 probes">
<img src="./queue.png" width="31%" alt="Interactive citywide release inspection with 169 flagged sections">
</p>

The current map snapshot covers 1,621 km and 1,164,735 model probes across 17,603 individual ways. The [release check](./INTEGRATION.md#citywide-release-check) records 9,847 clear sections, 7,587 with warnings and 169 with critical findings. **Teilung testen** filters 74 single ways with a viable split for inspection. Three connected reference routes are tested separately. The counts describe this model only.

[**Road workshop**](https://onur160903.github.io/WupperMap/werkstatt.html) · [**Explore Wuppertal**](https://onur160903.github.io/WupperMap/atlas.html) · [**Fly across town**](https://onur160903.github.io/WupperMap/?from=39065676&way=241105910) · [Surface inspector](https://onur160903.github.io/WupperMap/?way=717470328&check=1) · [Engine integration](./INTEGRATION.md) · [CI](https://github.com/Onur160903/WupperMap/actions/workflows/checks.yml)

WupperMap turns street geometry into repeatable tests for a 3D driving environment. Pick a street, connect two points on the road network or load a local GeoJSON line. The inspector compares the expected surface with vertical collision hits. The demo builds its own road mesh. You can also supply measurements from an engine.

<p align="center">
<img src="./atlas.png" width="30%" alt="Wuppertal, with the river and street network">
<img src="./route.png" width="30%" alt="A two-kilometre test route through Barmen">
<img src="./flight.png" width="30%" alt="A test flight with terrain profile">
</p>

### Try one road in your engine

[**Westkotter Straße · GLB**](https://onur160903.github.io/WupperMap/westkotter.glb) · [Edit the road](https://onur160903.github.io/WupperMap/werkstatt.html?way=241095951) · [WebGL 2 adapter](./road-webgl.mjs) · [Integration guide](./INTEGRATION.md#game-export)

The 1.56 km sample contains 702 triangles and three contact probes at each of 352 stations. Open it in a glTF viewer or use the standalone loader to test a renderer. The reference mesh includes a grade warning at 1,140 m. Ground elevations need review wherever a road passes above or below another surface.

### Drive the test track

[**Drive in Barmen**](https://onur160903.github.io/WupperMap/fahren.html) · [**Replay a missing road surface in rain**](https://onur160903.github.io/WupperMap/fahren.html?sky=rain&gap=1&review=1) · [**Try six bend designs**](https://onur160903.github.io/WupperMap/werkstatt.html?way=717470328&segment=1&at=40.89708&lab=1)

<p align="center">
<img src="./drive.png" width="30%" alt="A player-controlled orange fastback on the starting grid in Barmen">
<img src="./missing.png" width="30%" alt="The replay stops at a missing right front contact on wet pavement">
<img src="./variants.png" width="30%" alt="Bend comparison with the four-metre road selected">
</p>

Select **Testfahrt** in the viewer or atlas, or **Fahren** in the workshop. Hold the accelerator to start. The steering assist follows the route. Steer to move across the surface and brake before tight bends. The forward-only simulation measures four wheel positions against a generated road mesh at 90 fixed steps per simulated second. The same test also runs without graphics.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Accelerate / brake | W / S or ↑ / ↓ | Right pedals |
| Steer left / right | A / D or ← / → | Left buttons, simultaneously with the pedals |
| Mark a problem | M | Flag |
| Chase / overhead camera | C | Camera |
| Pause, replay and export | Esc | Pause |

**Try a failure.** The rain example removes triangles on the right. It recomputes the run locally, then opens the first contact loss in the replay. Scrub through the event and watch the front and rear wheel indicators. Choose **Zum Bericht** to see events and gate times, or **In Werkstatt öffnen** to inspect the alignment. The injected gap belongs only to the test. The workshop receives the underlying route.

The pause menu lets you change conditions and run a quick check before driving. A weather, quality or gap change restarts the section. Export a recording first. **Fahrt laden** reopens it locally on the same road, section, surface and rain setting. Manual clean sector times for built-in roads stay in local browser storage. Recordings and custom roads are never uploaded.

**Compare a change.** Choose **Höhen** or **Kurven** on the atlas to see clustered findings. Select one location and enter the bend lab. It tests width changes and local corner smoothing before touching the draft. On OSM way 717470328, narrowing the strip from 6 m to 4 m reduces the static warning count from 16 to 6. The simulated time with at least one wheel warning drops from 1.58 s to 0.94 s. This result is specific to the sample, thresholds and vehicle. It does not establish a correct real-world width. Only **Auswahl übernehmen** updates the draft, with undo available.

The simulation uses route-relative steering, simplified grip and a rigid wheelbase. Buildings, traffic, suspension and crash response are outside its scope. The dedicated drive mode differs from the original **Kamerafahrt**, which follows the centreline at a fixed playback rate. For automation, see [headless driving tests](./INTEGRATION.md#headless-driving-tests).

### Edit a road and reproduce a finding

<img align="right" width="216" src="./workshop.png" alt="Road workshop on a phone showing Hochstraße, elevation, checkpoints and two steep sections">

1. [Open the wheel-track report](https://onur160903.github.io/WupperMap/atlas.html?review=1). Choose the first entry to jump to the [tight bend at 40.9 m](https://onur160903.github.io/WupperMap/werkstatt.html?way=717470328&segment=1&at=40.89708&lane=right). Tap **3D** to see it at road level. Use the pencil to return.
2. On the six-metre strip, measured height errors there are **0.56 m left, 0.76 m centre and 0.96 m right**. Under **Bearbeiten**, set the width to 4 m. The inverted triangle and height errors disappear. Six other geometry warnings remain. This is a sensitivity test. Establish the intended width independently.
3. Pick **+ Neue Straße** or **Strecke bearbeiten** on the atlas. Draw, drag, insert or remove points. The magnet snaps to nearby road nodes. Adjust elevation relative to terrain at each control point. Use **Vorher einblenden** to see the last shape in amber. Undo and redo work within the editor session.
4. Save **GeoJSON** before closing the tab. **Spiel-Export · GLB** bundles the mesh, geographic origin and test plan. The workshop also exports **OBJ** and separate **JSON** plans and measurements. The comparison dialog accepts a modified OBJ in the same frame or two measurements from a fixed plan. **Radlücke simulieren** demonstrates a missing right-wheel hit.
5. [Run the same comparison offline](./INTEGRATION.md#compare-a-mesh-or-two-builds). This repository includes the checker and a working mesh adapter. Connecting another game's collision engine requires its own hit query.

<br clear="right">

The editor checks both wheel tracks at ±0.80 m and the centre. It also flags adjacent turns over 65°, runs of grades above 14% in magnitude, reversed or degenerate triangles and samples of the road edges or centre inside building footprints. These are geometry hints. Underpasses and elevated roads need manual review. Counts after a geometry edit describe the new shape. A strict regression test uses an unchanged plan.

### The ride

[Sunset flight](https://onur160903.github.io/WupperMap/) · [Night drive](https://onur160903.github.io/WupperMap/?car=1&sky=night) · [Rain over Barmen](https://onur160903.github.io/WupperMap/?car=1&sky=rain)

<p align="center">
<img src="./preview.png" width="30%" alt="Sunset over the Westkotter Straße route">
<img src="./chase.png" width="30%" alt="A small amber vehicle follows the road with the route inset at the top left">
<img src="./rain.png" width="30%" alt="Rain mode, street lamps and a blue road surface">
</p>

In the original viewer, use the car button to switch between the aerial camera and a close view of the 3D route marker. Press **Losfahren** to follow the route. The inset shows your progress along the active section. The vehicle follows the sampled line automatically, with no steering or physical collision response. The camera can pass through geometry on sharp bends. Street lights, markings, trees, the vehicle, weather and the distant horizon are illustrative.

The sky button cycles through dusk, night and rain. The speaker enables local Web Audio effects, with volume under **Details**. Air and low engine tones track motion and slope. Rain adds filtered noise. The inspector uses distinct success and warning sounds. No microphones, external sound files or background music are used. Playback starts muted and the browser may require another tap after loading a new section.

### A route across Wuppertal

Select **Stadtkarte**, search for a street, press **Als Start**, then choose a destination. **In 3D öffnen** loads a local neighbourhood. **Kamerafahrt** continues to the next kilometre by reloading the scene. The section arrows skip ahead or go back. The [west–east example](https://onur160903.github.io/WupperMap/atlas.html?from=39065676&way=241105910) connects Vohwinkeler Straße to Langerfelder Straße in 16 sections over 15.95 km.

The atlas draws 37,487 OSM ways and searches 2,038 distinct street names in the test graph. It includes 108,319 building footprints in the 3D data. This is a municipal extract, not a guarantee of street-level completeness. Whole ways can extend outside the city. Buildings are simplified, and many heights are estimates. District names are approximate orientation labels.

### Check the city before a release

Run `node city-tracks.mjs` to repeat **1,164,735** centre and wheel queries on **17,603** individual OSM ways. The [wheel-track report](./city/tracks.json) lists five ways with height deviations over 35 cm. Four are visible only off centre. It also indexes 169 ways with inverted or degenerate triangles. The workshop opens each flagged segment at its sampled station. Review geometry changes before updating the baseline with `node city-tracks.mjs --update`. CI runs the comparison automatically.

Run `node city-check.mjs` to replay the [published baseline](./city/report.json). CI runs the same check via `network.test.mjs`. It casts 388,245 vertical rays across 17,603 ways, totalling 1,621 km of geometry, including separate carriageways and service roads. A changed summary or first finding per way fails the comparison. Inspect changes before running `node city-check.mjs --update`. This is a regression test on generated geometry. The summary does not cover every possible change to the map.

One [tight bend](https://onur160903.github.io/WupperMap/?way=717470328&check=1) produces a 0.76 m clearance error at 40.9 m. A fixed six-metre strip can overlap itself. Review lane width and collision layers before classifying it as a defect. The 589 bridge or tunnel ways use terrain elevations here and need real deck or tunnel heights for engine validation.

### Import and performance

- Open **Stadtkarte → Eigene Straße oder Messung prüfen**. Select a single WGS84 GeoJSON LineString, Feature or single-feature FeatureCollection. The draft stays in tab storage. The app samples the ground along it, ignores supplied Z coordinates and does not weld it into the street graph. Input limits are 4 MB, 2–5,000 points and 5 m–50 km within the terrain grid. Draft links do not transfer the file to other devices.
- The same control accepts a JSON array of 2–100,000 ordered engine measurements. See [the adapter contract](./INTEGRATION.md). Local files never go to an upload endpoint.
- In the 3D view, open **Fahrbahn testen → Testfahrt** for eight seconds of animation frame intervals, p95 and frames over 50 ms. Export raw intervals and the surface report as JSON. Repeat on the same section in **Sparmodus** for a comparison. The mode caps resolution, disables WebGL antialiasing and reduces neighbourhood radius from 1,040 m to 720 m in city scenes. Browser timing measures this viewer only.

### Rebuild the city packs

Python 3 with Pillow is required for these build steps. Run `python fetch_city.py`, `python dem_city.py` and `python pack_city.py` from the repository root. Start from an empty local cache to refresh the snapshot. The [manifest](./city/manifest.json) lists the ordered chunks for each gzip JSON stream. Concatenate each group before decompressing. The atlas initially requests only the network (about 2 MB). City 3D uses all three packs (about 5.7 MB compressed).

Coordinates use EPSG:25832 relative to (360000, 5668000). Nodes use decimetres and dense indices preserving OSM node identity. Other geometry uses metres. Each way stores name, highway type, OSM way ID, flags (bridge 1, tunnel 2, access exclusion 4, explicit one-way 8) and ordered node indices. A* uses undirected edges. Vehicle access is filtered heuristically, turn restrictions and travel direction are ignored. Search picks the longest matching way and extends unambiguous same-name joins. The 20 m terrain grid is delta-coded in decimetres, south to north. It samples ground, not road decks. This tool is unsuitable for navigation.

### Reference scene · Westkotter Straße

[Open the detailed reference scene](https://onur160903.github.io/WupperMap/). This separate extract keeps the original 10 m terrain grid and 8,460 buildings for comparison.

### Reproduce a missing road surface

1. Press **Kamerafahrt** to fly along the street. Drag the profile to jump to a different position.
2. Open **Fahrbahn testen**. All 251 vertical probes hit the generated surface.
3. Choose **Boden entfernen**. This removes twelve actual triangles from the test surface, leaving the underlying street graph intact.
4. Five probes now miss between metres 565 and 584. The camera moves to the gap. **JSON** exports the current samples for the command-line checker.

The intact and broken cases use the same test. The removed section is deliberate. No third-party game assets, engine or measurements are included.

### Run the check in a terminal

Using Node.js 20 or later, from the repository root, run either case.

```sh
node demo-check.mjs
node demo-check.mjs --remove-surface
```

The first command returns 0. The second returns 1 and prints all five failures with their local coordinates. To check a JSON export saved in the project directory, run `node road-check.mjs westkotter-gap.json`. Read the [integration notes](./INTEGRATION.md) for units, tolerances and limitations.

### The measured section

| Measurement | Result |
| --- | ---: |
| Projected horizontal length | 1,105.07 m |
| Change in ground elevation | +45.91 m |
| Original OSM nodes | 63 |
| Terrain samples including endpoints | 251 |
| Buildings in the map extract | 8,460 |

<br clear="right">

### How it works

[build.py](./build.py) joins ways by shared node ID and uses Dijkstra's algorithm to select a connected path along this street. It preserves all original nodes, subdivides existing edges to at most five metres and samples the state terrain grid by bilinear interpolation. A missing path or missing elevation fails the build.

[route.mjs](./route.mjs) measures the original graph. On this street, two connected OpenStreetMap nodes are nearly 110 metres apart. Flagging every spacing over five metres would produce 57 warnings before the road has even been sampled. A long edge can be perfectly valid.

[surface.mjs](./surface.mjs) builds a six-metre-wide test strip, then casts vertical rays into its triangles. The road width is a modelling choice. [probe.mjs](./probe.mjs) accepts a host's own surface query. [road-check.mjs](./road-check.mjs) checks the results without graphics or map dependencies.

[scene.mjs](./scene.mjs) and [buildings.mjs](./buildings.mjs) render the city with WebGL. A 2D view remains usable without WebGL. All runtime code and data load from the same site. The app does not request a location or an API key.

### How accurate is the city?

Terrain comes from 51,333 samples on a 10 m grid. Three buildings have an explicit OSM height. For another 1,249 the renderer assumes 3 m per reported floor. The other 7,208 heights are estimated from footprint and type. Windows, rooftops and lighting are illustrative. The collision test uses its own road strip, independently of these display estimates.

### Run locally

From the repository root, start a local server with Python 3.10 or later.

```sh
python -m http.server 8080 --bind 127.0.0.1
```

Open [free drive](http://127.0.0.1:8080/freifahrt.html) or the [road viewer](http://127.0.0.1:8080/). The shipped snapshot works without downloading any source data.

### Verify

Run the offline checks with Python and Node.js 20 or later. The [free drive checks](./FREIFAHRT.md#lokal-prüfen) also include a browser run with Node Playwright and Chromium.

```sh
python -B -m unittest -v
node --test
node stadtcheck-cli.mjs
node stadtwerk-cli.mjs --check
node fahrzeugtest-batch.mjs --summary
node demo-check.mjs
node repair-batch.mjs --check
node pulse.mjs --check
node repair-batch.mjs --way 92881194 --connect 220840431
```

Optional browser checks use Playwright in a Python virtual environment. They exercise touch controls, profile playback, graph changes and keyboard access at five viewport sizes from 320 to 1440 pixels wide. Workshop tests at 320, 412 and 1440 pixels cover drawing, undo, import, all four exports, mesh comparison and jumping from a report to the 3D camera. The drive checks include keyboard and simultaneous touch inputs, recording import, replay, the injected gap and applying a bend variant.

```sh
python -m pip install playwright
python -m playwright install chromium
python browser_check.py
python gebiet_browser.py
python stadtcheck_browser.py
python knotencheck_browser.py
python spieltest_browser.py
```

To test just the automatic wheel check in PowerShell, run the following in the same environment. The second pass disables WebGL.

```powershell
$env:WUPPER_RADCHECK_ONLY = '1'
$env:WUPPER_ONLY = '320,412,1440'
$env:WUPPER_REQUIRE_GL = '1'
python -B -X utf8 browser_check.py
Remove-Item Env:WUPPER_REQUIRE_GL
$env:WUPPER_FLAT = '1'
python -B -X utf8 browser_check.py
Remove-Item Env:WUPPER_RADCHECK_ONLY, Env:WUPPER_ONLY, Env:WUPPER_FLAT
```

### Data contract

[**data.json**](./data.json) contains one ordered profile, the source timestamp, traversed way IDs and background geometry. Each route entry is `[x, y, z, s, id]`.

| Field | Meaning |
| --- | --- |
| x, y | East and north in metres relative to `origin`. Add the two origin coordinates to obtain ETRS89 / UTM zone 32N (EPSG:25832). |
| z | DGM1 ground elevation in metres. Bridge decks, tunnels and road surfaces can differ from the ground. |
| s | Cumulative planar distance from the first point in metres. |
| id | OSM node ID or `null` for an intermediate sample. Only original IDs establish connectivity. |

The background uses rounded local metre coordinates. Buildings, parks and water are implicitly closed polygons. Roads, major roads and railways are lines. The extract is simplified and omits complex relations. Street labels are manually placed for this section. This is a geometry experiment. It does not evaluate driving directions, access restrictions, lane choice or turn rules.

### Export the 3D profile

[westkotter.xyz](./westkotter.xyz) contains one connected line. Each row has three space-separated numbers in metres, with X east, Y north and Z up. X and Y are relative to the origin in [data.json](./data.json). The file uses the original profile even when the browser is simulating a cut.

The longest horizontal step is 4.9954 m. Once elevation is included, three segments exceed 5 m, with a maximum of 5.00172 m. [export_xyz.py](./export_xyz.py) inserts three collinear midpoints and checks the written coordinates again. The resulting 254 points retain every original sample in order. The three extra points are interpolated, not new terrain measurements.

This export is for tools that impose a maximum 3D step. It cannot determine whether a road is connected. Establish the path from the source graph first and export separate components separately. The XYZ data shares the database licence below.

### Rebuild the snapshot

`python build.py` requests a fresh, bounded Overpass extract and downloads missing DGM1 tiles. `python build.py --offline` reuses both local caches. Then run `python relief.py` and `python export_xyz.py`. Raw responses may contain additional OSM tags and stay outside Git. New data can change node IDs, ways and measurements. Review the data diff and corresponding regression checks before publishing a refresh.

### Sources and rights

- The interface bundles [Archivo](./OFL-archivo.txt) and [IBM Plex Mono](./OFL-ibm-plex-mono.txt) under the SIL Open Font License 1.1. Sound effects are synthesized locally with Web Audio and start muted.
- The [Bachstraße example](./bachstrasse.zip) includes the original line, two independent road models, contact measurements and open map data under the same terms as the other exports below.

- Street and background geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), obtained via [Overpass](https://overpass-api.de/). Reference snapshot on 26 December 2026 at 21:20:18 UTC. City snapshot at 21:49:39 UTC.
- Ground elevation from Geobasis NRW, [DGM1 Web Coverage Service](https://www.wcs.nrw.de/geobasis/wcs_nw_dgm?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCapabilities), [Data licence Germany – Zero 2.0](https://www.govdata.de/dl-de/zero-2-0).
- The derived street and building database in [city](./city), [data.json](./data.json), [relief.json](./relief.json), [westkotter.xyz](./westkotter.xyz), [westkotter.glb](./westkotter.glb) and route sample exports is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The map preview uses the same sources. These data terms apply to the data separately from the application code.
