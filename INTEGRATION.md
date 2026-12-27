# Testing road collision in a driving simulation

The checker can run outside the renderer. It accepts actual measurements from a physics engine or a map builder. Only the host knows which collision surface is drivable and which deck belongs to a lane.

## Road repair check

Open [Hipkendahl](https://onur160903.github.io/WupperMap/reparatur.html?way=35111852) and switch between the original, overlay and proposed road. Click a drive to compare its first wheel event. Choose **Ecke abrunden** to see a rejected alternative that loses a protected junction. The maximum centreline deviation for this rejected shape is 8.11 m. The **In Werkstatt öffnen** button copies the selected winner to a new session slot. It leaves the map and any imported draft intact.

Run these commands from the repository root with Node.js. The ZIP command requires a new output path.

```sh
node repair-batch.mjs --check
node repair-batch.mjs --way 35111852
node repair-batch.mjs --way 35111852 --zip hipkendahl-review.zip
```

For a deliberate baseline update, run `node repair-batch.mjs --write`, inspect the changed rows in [repairs.json](./repairs.json), then run `node pulse.mjs`. Review the example package and expected way IDs before accepting a new baseline. Run `node --test repair.test.mjs` to verify both. A CI check rebuilds the result from the source packs. The browser checks the selected row locally and disables geometry handoff when it differs. A worker can repeat the entire sweep without blocking the map.

### Eligibility and accounting

1. Start from the individual failed ways in `city/release.json.gz`. Keep the original width of 6 m, terrain heights, endpoints, repeated nodes and shared junctions. Reject new centreline crossings. Limit bidirectional centreline distance to 3 m, length change to 5% and heading change at each end to 5°.
2. Round-trip the candidate through GeoJSON. Require zero critical geometry findings and a simple strip boundary. Match remaining warnings by type, strength and position within 5 m. Reject more building sample hits, a higher peak grade above 14% or a longer distance above that threshold. Buildings are sampled at the road centre and edges. A full intersection or building collision check still requires the host.
3. Emit GLB, read back its binary vertices and indices, check triangle orientation and cast the measurement plan against the decoded mesh. Use the same triangles for both directions. Require a completed, warning-free model drive for each combination of dry or wet, forward or reverse, and target speeds of 30, 50 and 70 km/h. The driver can slow down. Both directions are a geometry stress test independent of traffic rules.
4. Prefer fewer remaining warnings, then smaller displacement and finally a smaller absolute length change. Only the highest ranked passing candidate is available as a geometry package. Rejected candidates retain their reasons.

When no proposal passes and one candidate has a single failed drive with a lost wheel contact, search within 7 m of that event. Reverse runs use the complementary station. Move one free point by 10 cm along either axis, evaluating at most 32 variants for one qualifying parent per way. Every change goes through the full pipeline. The parent stays available through `refinedFrom` in the review and the comparison button in the browser.

The snapshot contains 1,344 alternatives including 24 fine adjustments and the diagnostic cuts. The driver tested 276 candidate surfaces and 169 originals in 5,340 drives with 6,417,378 wheel checks. Of the 23 eligible proposals, two needed a 10 cm refinement. See the [recheck of the previous proposals](./STATUS.md) for the changes.

The pilot casts wheel rays from its recorded vehicle centre and yaw, before evaluating the finish condition. Station and lateral offset are useful for progress and the reference height. Reconstructing the vehicle centre from them can shift a wheel across the mesh boundary because the smoothed tangent can differ from the projected segment. The existing 1 cm reference domain allowance remains in effect. A missing reference height outside that domain is no evidence of a drivable continuation.

### Compare an end connection

Select an eligible proposal in **Straßenreparatur** and choose **Anschluss testen**. The selector lists roads that start or end at the original way's final network node. The driver reverses the neighbour when needed. A shared node is required even if two roads look adjacent. The comparison uses the proposal width for both roads and leaves the saved geometry untouched.

```sh
node repair-batch.mjs --way 92881194 --connect 220840431
node --test connection.test.mjs
```

The browser and CLI produce the same `wuppermap/connection/1` report. The route and driver are identical for both sets of twelve drives. Only the decoded GLB triangles change. The first set uses two independently exported strips. The second uses one strip spanning the junction. The car crosses without a reset in both directions. Each run's first `miss`, when present, records the wheel, distance from the start in that direction and local wheel coordinates. The plan includes triangles near the junction. Add `origin` to local east and north for EPSG:25832 coordinates in metres.

For 92881194 → 220840431 the forward junction is at 152.2561 m along the 194.1626 m route. At a dry target of 30 km/h the first miss is at 151.4853 m. The left front wheel is at (12300.31268, 15567.89881) in local metres. The continuous strip supplies a height of 248.3167 m there. Test this coordinate against the actual collision surface. Another arm could cover the hole or change the height. The diagnostic excludes other arms, records route findings separately and never grants export eligibility. Missing terrain or invalid strip boundaries leave the comparison unresolved.

### Test a candidate in a host engine

The [example package](./hipkendahl.zip) contains `original.geojson`, `candidate.geojson`, `candidate.glb`, `probes.json`, `review.json` and `Bericht.md`. Load the candidate in a separate test scene, align it using the embedded measurement plan and run the [host adapter](#use-the-adapter) against the actual collision surface. Compare the returned heights and misses with the candidate probes. Check the building footprints and grades in the review. Drive across both ends and each junction from adjoining streets without resetting the car. WupperMap cannot infer those results from an isolated model.

## Traffic lab

Use [the connected Bachstraße replay](https://onur160903.github.io/WupperMap/labor.html?tool=pilot&way=477145551&s=130.3534) to establish a reproducible failure before editing anything. The ID in this example identifies a connected route seeded by one way. Add `&segment=1` for the individual way. All station values use metres along the tested route. The model's accumulated path length can differ.

```sh
node pilots.mjs --way 477145551
node pilots.mjs --way 477145551 --strict
node pilots.mjs --count 400 --wet --limit 30
node pulse.mjs --check
```

The second command intentionally exits 1 on this fixture. Invalid options exit 2. Run `node pilots.mjs --count 400` for the standard single-segment batch, with one long eligible way per street name, longest first. The deterministic bicycle model follows a target point at 20 Hz and checks four wheel locations. A dry 50 km/h target still allows braking. A warning can coexist with a completed route. A failure can also occur before a car recovers and reaches the finish. There is no trained driving model. Source and limits are in [pilot.mjs](./pilot.mjs).

**Handoff for the person building the road**

1. Open [the split at 128.675 m](https://onur160903.github.io/WupperMap/pruefen.html?way=477145551&ref=1&split=1&at=128.675). Review the two terminal cells in plan view. Select Original, Teil A or Teil B for a replay of that run.
2. Download [bachstrasse.zip](https://onur160903.github.io/WupperMap/bachstrasse.zip). Inspect `review.json`, the shared coordinate frame, two GLBs, two independent sets of probes and `pilot-before.json`, `pilot-a.json`, `pilot-b.json`. The two part recordings each start from rest at station 0.
3. In `seam.json`, `a` and `b` are the edges in the same XYZ frame. `cells` holds the corresponding adjacent triangle pairs. Gap fields are Euclidean distances. Open fields measure the uncovered fraction of each straight edge connection in XZ, expressed in metres. They do not measure a drivable hole. Overlap is the summed triangle intersection area of the two neighboring cells in that projection. It excludes other cells and cannot establish vertical contact.
4. Model the outer connector, remove the interior overlap, and drive across it in both directions without resetting. Capture hits using the actual game's collision layer and repeat the surface check below. Only the game developer can confirm vehicle clearance, lane topology and gameplay. A clean split experiment is insufficient for release.

### Model assumptions and results

- The [junction editor](https://onur160903.github.io/WupperMap/labor.html?tool=junction&node=3905) selects actual shared network nodes with three to six arms. Local one-based junction numbers belong to this dataset. They are not OSM node IDs. Turn permissions, 3.2 m lanes, signal phases and inflow are editable simulation assumptions. The central conflict zone releases one vehicle at a time. Export a plan to reproduce a test on another device.
- The [structure editor](https://onur160903.github.io/WupperMap/labor.html?tool=deck&way=7919918) covers 389 bridge ways and 200 tunnel ways. These are way counts, not counts of distinct physical structures. Height offsets, slabs and ramps are design inputs. Grade and clearance results depend on that model. A terrain sample does not locate a surveyed deck. Ambiguous crossings require review. The mesh exporter rejects folded surfaces, and workshop limits can exclude very short or deep features.
- The [performance map](https://onur160903.github.io/WupperMap/labor.html?tool=frames) measures browser animation intervals on the current viewport after a warmup. Compare the same device, display, window and power settings. The numbers include browser load and display limits. They are neither isolated GPU time nor frame rates from the target game. Resize, hide or stop to discard the current unfinished run.
- The [version viewer](https://onur160903.github.io/WupperMap/labor.html?tool=versions) accepts two compact snapshots from `release.mjs --write`, plain JSON or gzip, up to 16 MB each and 32 MB expanded. It compares blocking findings, warnings and way membership. It does not diff arbitrary geometry. Links target the bundled network. The built-in scenario evaluates split parts separately and never grants approval. Of 75 candidate cases, both independently started parts finish in all 75 and stay clear in 53. All 75 require joins.
- Run `node pulse.mjs` to refresh [pulse.json](./pulse.json) after intentionally updating the baseline and pilot batch. The test suite verifies that file and reruns the driving batch. Read the report at the exact merge commit for notifications. Compare workflow and deployment status separately. The file contains no device measurements, personal details or credentials.

## Citywide release check

The [inspection queue](https://onur160903.github.io/WupperMap/pruefen.html?liste=1) reads the same compressed baseline used by the automated test. It counts individual OSM ways once and keeps three connected reference routes separate. Run from the repository root with Node.js 20 or later.

```sh
node release.mjs
node release.mjs --check city/release.json.gz
node release.mjs --write candidate.json.gz
node release.mjs --compare city/release.json.gz candidate.json.gz
```

The first command scans the map. The second compares that scan with the accepted snapshot. The final two commands store a candidate elsewhere and compare two saved scans. Use `--json` on its own for expanded per-way results. The [test suite](./handoff.test.mjs) runs the full check in CI. To review a baseline change itself, compare with the baseline from the base branch before accepting the new one. Keep the candidate separate until review is complete.

Exit 0 means no new blocking changes. Exit 1 flags newly critical or worsened measurements, previously measured roads that lost coverage, or removed IDs. An OSM split can change IDs even when the real road remains. Exit 2 indicates bad input or execution failure. Results include additions, repairs and warning changes. Known failures remain visible even on a passing comparison.

The scanner samples a six-metre strip, checking the center and two wheel tracks. Folded triangles, missing surface, excessive clearance, height steps, sampling gaps, invalid mesh output and broken reference connections are critical. Grade, turn, footprint and structure warnings need review. A ground raster alone cannot supply bridge decks, tunnel floors or lane connectivity. The [rules](./release-core.mjs) and [model checks](./road-check.mjs) define the thresholds.

### Reproduce a folded surface

Open [Bachstraße](https://onur160903.github.io/WupperMap/pruefen.html?way=477145551&ref=1). Click a finding or scrub the height profile, then select **Teilung testen**. The inspector splits at the nearby bend only when each result has a valid independent surface. This keeps every original centerline vertex. The end station is measured in each part, so the 177 original probes become 180 separate checks. Offsets and orientation for placement are in the [example ZIP](https://onur160903.github.io/WupperMap/bachstrasse.zip).

**Prüfpaket laden** exports the original GeoJSON, per-part GeoJSON and runs, a Markdown summary, a reproducible link and a machine-readable review. Cases with blocking findings omit GLBs. For a split, each GLB has its own origin and open-end padding. Select **Teil A** or **Teil B** for separate testing. The joined intersection, traffic direction and transitions remain host integration work. Neither preview nor export edits the source map or promotes the candidate to a baseline.

## Game export

Start with [Westkotter Straße](https://onur160903.github.io/WupperMap/westkotter.glb) or open the [workshop](https://onur160903.github.io/WupperMap/werkstatt.html?way=241095951) and choose **Export → Spiel-Export · GLB**. A folded surface disables that option and identifies the turn to fix. Use OBJ to inspect such a turn.

The self-contained [glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html) file holds one triangle mesh, normals, UVs and an asphalt material. Read `nodes[0].extras.wuppermap` for the plan, geometry warnings, credits and end padding. For the sample, check for 704 vertices, 702 triangles and 352 stations. If your asset pipeline strips extras, keep a separate **Prüfplan · JSON** export.

### Use a WebGL 2 renderer

Copy [road-webgl.mjs](./road-webgl.mjs) and the sample into the same directory as your application module. This reader accepts original WupperMap GLBs. For edited GLBs use a general glTF loader. The host provides the active WebGL 2 context, shader program, camera and material.

```js
import {readRoadGLB,uploadRoad} from './road-webgl.mjs'

export async function loadWestkotter(gl) {
  const response = await fetch(new URL('./westkotter.glb', import.meta.url))
  if (!response.ok) throw Error('Road download failed ' + response.status)
  const road = readRoadGLB(await response.arrayBuffer())
  const gpu = uploadRoad(gl,road,{position:0,normal:1,uv:2})
  return {road,draw:gpu.draw,dispose:gpu.dispose}
}
```

Call `draw()` with the host program and matrices bound. Call `dispose()` on unload. The locations above correspond to vec3 position, vec3 normal and vec2 UV. The loader also exposes CPU-side `road.positions` (Float32), `road.indices` (Uint32) and `road.meta.plan` for your collision builder. Loading a visual mesh alone does not provide driving physics.

### Align and check

1. Use metres, X east, Y up, Z south. The plan origin is [easting, northing, height] in EPSG:25832 with NHN height. For another origin in that same frame, translate by [east − sceneEast, height − sceneHeight, sceneNorth − north]. Apply the same transform to the mesh and probes. Subtract large projected coordinates before conversion to float32. For other frames, confirm units, axis orientation and height datum with the host first.
2. Verify two shared intersections and check the residual at a third point. Review slopes, bridge decks, tunnel levels, junction geometry and lane directions independently. The 6 m sample width is a modelling choice. A height warning at station 1,139.56 m needs review even when the mesh passes its contact tests.
3. Use your own drivable surface query with `runPlan` from [tracks.mjs](./tracks.mjs). Return local Y or null. Three probes per station cover the center and both wheel tracks. For the sample, `node --test road-glb.test.mjs` checks all 1,056 contacts within 1 mm of the model. This tolerance measures file fidelity. It says nothing about survey accuracy.

Open ends extend along the tangent slightly to keep exact boundary probes on the float32 surface. The two distances in `endPadding` are in metres. The sample extensions are both below 0.21 mm. For shared tile boundaries generate a common cross-section and use `roadGLB(analysis, name, {padEnds:false})` from [road-glb.mjs](./road-glb.mjs). Stitch the matching vertices and check the assembled collider. The host still determines tile IDs, seam ownership, lane topology and collision flags.

## Headless driving tests

Run the browser's fixed-step simulation locally with Node.js 20 or later from the repository root. No browser, GPU or network is required. Standard output is a single UTF-8 recording. On Windows PowerShell 5.1, pipe to `Set-Content -Encoding utf8 run.json` to avoid its default UTF-16 redirection.

```sh
node drive-check.mjs
node drive-check.mjs --wet --gap
node drive-check.mjs --way 717470328 --segment
node drive-check.mjs --from 39065676 --way 241105910 --part 1
node drive-check.mjs --draft wuppermap-strasse.geojson
```

- Exit 0 means the selected course finished without wheel warnings. Exit 1 means a warning or a simulated time limit of 600 seconds. Exit 2 indicates invalid input, an unavailable section or an unsupported course.
- With no way or draft, the course is the Westkotter reference. **--segment** selects an isolated OSM way instead of following unambiguous same-name joins. **--part** uses a zero-based section index. The UI displays section numbers starting at one. **--wet** lowers the grip and automatic speed target. **--gap** removes the right half of selected faces near the beginning of the course.
- The reference dry run completes 11 gates without contact warnings. In the injected dry case the front right wheel loses contact at about 70.34 m. The same event also includes the rear right wheel. The vehicle centre is still before the cut because the axle is 1.32 m ahead.
- For a reproducible browser check, add `review=1` to a drive URL. This runs the automatic test before opening the first event or the summary. Use `auto=1` instead to watch the test as it runs. The section must be at least 2.65 m long. Each course is evaluated independently.

### Recording and model limits

The `wuppermap/drive/1` format is for the driving replay. The static three-track comparison uses the separate `wuppermap/run/1` format. Load driving JSON with **Pause → Fahrt laden** before starting a new drive on the same course. It never writes a personal best. Imported events are supplied annotations. A fresh quick check independently computes wheel contact.

| Field | Meaning |
| --- | --- |
| `origin`, `route` | EPSG:25832 easting and northing origin, then route rows of local east, local north, absolute NHN height and section distance in metres. This frame differs from the Y-up OBJ. |
| `start`, `section`, `width` | Section offset along the whole route, one-based section number, model width in metres. |
| `samples` | A 10 Hz trace plus the final sample. Columns are time in seconds, section distance, forward speed in m/s, lateral offset to the right in metres, relative yaw in radians, steering input, brake state and grip loss. |
| `events` | First detection time, station, speed, offset, first wheel measurements, affected wheels and final affected station/time of each continuous warning. VL/VR refer to front left/right, HL/HR to rear left/right. MARK is a user annotation. |
| `faultSeconds`, `splits` | Time during which any wheel has a warning, with overlapping warnings counted once, and elapsed time at each gate. |

The car uses a 2.64 m wheelbase, 1.60 m track width and simplified steering assistance. Each 1/90 s tick tests rigid wheel positions vertically against the highest hit on the generated strip. A wheel without a hit is classified as outside the road (OUT) or missing contact (MISS). A height deviation above 0.35 m is flagged as STEP against the profile at the approximate longitudinal wheel station. Wheels beyond the start or end have no reference and are ignored. Rendering adds an approach apron and a small visual lift. These do not change the collision mesh.

The bend lab measures the whole draft for static geometry. Its dynamic pass uses the entire road up to 500 m and a local window of up to 200 m in each direction on longer drafts. It uses a fresh dry automatic start for each shape. Width edits affect the full draft. Local rounding leaves the route endpoints unchanged. Different alignments have different reference points, so compare summary counts and inspect the resulting geometry. Reserve strict same-plan comparisons for builds that share an unchanged reference.

## Compare a mesh or two builds

Open the [workshop](https://onur160903.github.io/WupperMap/werkstatt.html). Under **Export**, save the OBJ, plan, model report and editable GeoJSON in the same directory. The report includes the plan, measured wheel heights and geometric hints. Run from the repository root with Node.js 20 or later.

```sh
node compare.mjs wuppermap-modell.json wuppermap-fahrbahn.obj
node compare.mjs wuppermap-modell.json wuppermap-obj-messung.json
```

The first command measures the mesh against its original plan. Try removing several faces across both sides of the strip, keeping all vertex numbers intact, then run it again. The second command compares two saved measurements, such as a reference and the file downloaded with **OBJ-Messung speichern**. The same CLI works with two engine recordings.

| Exit | Meaning |
| --- | --- |
| 0 | No new findings and no larger deviations. Existing issues can remain. |
| 1 | At least one new or worsened finding. |
| 2 | Invalid input, mismatched plans or an unsupported mesh. |

Each matched issue uses lane, code and station index. The result has `added`, `resolved`, `persistent` and `worsened` lists. The last is a subset of persistent issues with absolute deviation increased by more than 0.000001 m. The checker recomputes findings from hits, ignoring any stored issue labels. Use the same reference plan for two builds. Changing width, geometry or expected heights requires a new baseline. Older single-track arrays carry no XY identity, so verify their track identity yourself before comparing equal stations and intended heights.

### Frames and formats

- **GeoJSON** uses longitude and latitude. The `properties.wuppermap` object records name, width in metres and one vertical offset from ground per control point. Offsets in the range −40 to +40 m interpolate linearly. This is the editable file. The draft stays local to the tab and is separate from the OSM road graph.
- **OBJ** uses one unit per metre and local **X east, Y up, Z south**. Vertices alternate left and right with one UV tile every five metres. There is no render-only overlay lift in the export. Keep the origin, scale and orientation fixed when editing. Export only the road as triangles. The local reader ignores materials, never loads referenced files and tests double-sided faces for the highest hit. It allows up to 16 MB, 150,000 vertices and 100,000 triangles, with a work limit on overlapping faces. A 0.02 mm tolerance covers text rounding at triangle boundaries.
- **Plan** (`wuppermap/plan/1`) uses the same local axes. `origin` is the first centre point in EPSG:25832 easting, northing and NHN height. To convert a local point, add X to easting, subtract Z from northing and add Y to height. `spawn` sits on the surface. Add vehicle clearance before spawning. Checkpoints include the start, the first station at or beyond each 100 m interval and the end. Bearing is clockwise in degrees from grid north. `s` is cumulative horizontal distance. The plan covers the entire route across preview sections.
- **Run** (`wuppermap/run/1`) includes the plan and an ordered `hits` array. Every row must have `left`, `center` and `right` as measured local Y in metres or JSON `null`. Record a missing hit explicitly. Zero is a valid height.

### Use the adapter

The following example performs real downward queries against the exported triangles. Run with `node --input-type=module` or save as an ES module in the project directory.

```js
import {readFileSync} from 'node:fs'
import {probeObj} from './mesh.mjs'
import {analyseRun} from './tracks.mjs'

const plan = JSON.parse(readFileSync('wuppermap-plan.json', 'utf8'))
const mesh = readFileSync('wuppermap-fahrbahn.obj', 'utf8')
const result = analyseRun(probeObj(plan, mesh))
console.log(result.checked, result.issues)
```

For engine integration, pass a synchronous collision function to `runPlan(plan, hitAt)` in [tracks.mjs](./tracks.mjs). Each call receives `{x, roadY, z, s, lane, index}`. Transform the point into the game's coordinate system, cast down through the intended deck and return the hit transformed back to local Y, or null. Use the physics collision layer. A render mesh comparison cannot confirm which colliders the game loads. A native or asynchronous host can create the same run JSON directly.

## Start with one track

1. Choose one lane and one direction. Mark its start as station zero. Generate stations in metres along the intended **road surface** at regular intervals. Include both sides of tile seams and bridge joints.
2. For each station, obtain the intended elevation independently of the collision query. Cast down against the loaded drivable collision layer at that location. Record the elevation of the hit in the same frame. Use JSON `null` if there is no suitable hit.
3. Run the checker locally. Keep a passing fixture and one with a deliberately deleted piece of surface. The latter must fail.
4. For a first integration, report failures in a pull request. Calibrate thresholds with known good tracks and representative vehicles before making the check a release requirement.

## File interface

The input is a JSON array, ordered by station. The following short test includes a missing bridge deck at metre 4.

```json
[
  {"s":0, "roadZ":150.0, "hitZ":150.0, "structure":"bridge"},
  {"s":4, "roadZ":150.1, "hitZ":null,  "structure":"bridge"},
  {"s":8, "roadZ":150.2, "hitZ":150.2, "structure":"bridge"}
]
```

Save the array in the working directory and pass its filename to [road-check.mjs](./road-check.mjs). No network connection is required. Exit codes are 0 for pass, 1 for findings and 2 for input errors.

| Field | Contract |
| --- | --- |
| `s` | Cumulative distance in metres, nonnegative and strictly increasing. Use the same convention throughout a track. |
| `roadZ` | Expected surface elevation, metres increasing upward. Do not substitute ground elevation under a bridge. |
| `hitZ` | Measured drivable collision elevation in the same units and datum, or null. |
| `structure` | Optional context, one of `ground`, `bridge` or `tunnel`. It never suppresses failures. |

## Direct module interface

For a JavaScript host, [probeRoad](./probe.mjs) accepts stations with additional `x` and `y` coordinates in metres and a synchronous function returning a number or null. It returns samples and a report that includes coordinates for each finding. See [the working adapter for a triangle mesh](./surface.mjs) and [the integration tests](./probe.test.mjs). For an asynchronous physics system, collect the array first and call `checkRoad(samples, options)` directly.

| Code | Default trigger | What to inspect |
| --- | --- | --- |
| NO_SURFACE | No drivable hit | Missing triangles, unloaded tile, layer filters or ray length |
| CLEARANCE | Absolute height error over 0.35 m | Units, coordinate transform, collision mesh offset or wrong deck |
| HEIGHT_STEP | Change in signed height error over 0.45 m | Discontinuities between neighbouring samples, especially at joins |
| SAMPLING_GAP | Consecutive stations more than 5.01 m apart | Sampling coverage, independent of street connectivity |

Thresholds are starting values. The JS options are `maxClearance`, `maxStep` and `maxGap`. The two elevation checks use the difference between the intended and measured surface, so a steep but consistent climb passes.

## Known limits

- The demo tests a generated mesh, using the same profile to create the reference and the nominal surface. This exercises the detection path. It cannot certify the accuracy of the real road or a separate game.
- The example ray query chooses the highest hit. An engine with stacked streets needs its own lane, layer and height filters. A terrain hit alone must not count as a bridge deck.
- A defect between two probes can be missed. Probe more densely at seams and repeat the check along both wheel tracks. A centreline check cannot establish safe collision width, tire behaviour or suspension response.
- Test streaming separately by repeating the same checks after tile changes, at cold start and during fast movement. A passing static export says nothing about when a tile becomes available.
