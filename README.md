# WupperMap

[**Explore the 3D demo**](https://onur160903.github.io/WupperMap/) · [Engine integration](./INTEGRATION.md) · [Test runs](https://github.com/Onur160903/WupperMap/actions/workflows/checks.yml)

<img src="./preview.png" width="270" align="right" alt="A night flight along Westkotter Straße in Wuppertal, with an interactive terrain profile">

**A road can look complete while the surface a car drives on is missing.**

WupperMap is a small, independent test scene in Wuppertal, Germany. It follows one street from Bachstraße to Märkische Straße in Barmen. A road mesh and its collision checks can be tested without loading a game.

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

Open [localhost:8080](http://127.0.0.1:8080/). The shipped snapshot works without downloading any source data.

### Verify

Run the offline checks with Python and Node.js 20 or later.

```sh
python -B -m unittest -v
node --test
```

Optional browser checks use Playwright in a Python virtual environment. They exercise touch controls, profile playback, graph changes and keyboard access at five viewport sizes from 320 to 1440 pixels wide.

```sh
python -m pip install playwright
python -m playwright install chromium
python browser_check.py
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

- Street and background geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), obtained via [Overpass](https://overpass-api.de/). Snapshot on 26 December 2026 at 21:20:18 UTC.
- Ground elevation from Geobasis NRW, [DGM1 Web Coverage Service](https://www.wcs.nrw.de/geobasis/wcs_nw_dgm?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCapabilities), [Data licence Germany – Zero 2.0](https://www.govdata.de/dl-de/zero-2-0).
- The derived street and building database in [data.json](./data.json), [relief.json](./relief.json), [westkotter.xyz](./westkotter.xyz) and route sample exports is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The map preview uses the same sources. These data terms apply to the data separately from the application code.
