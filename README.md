# WupperMap

[**Open the interactive map**](https://onur160903.github.io/WupperMap/) · [Download the dataset](./data.json) · [Connectivity tests](./route.test.mjs)

<img src="./preview.png" width="270" align="right" alt="Mobile view of the highlighted Westkotter Straße and its elevation profile in Wuppertal">

**How far apart can two points be before a road is broken?**

On Westkotter Straße in Wuppertal, two connected OpenStreetMap nodes are nearly **110 metres** apart. Flagging every gap over five metres would raise 57 warnings on a single connected street.

WupperMap checks which nodes are actually joined. Then it samples the terrain between them. The map covers one street from Bachstraße to Märkische Straße in Barmen.

### Try it

1. Switch on **OSM-Knoten** to show the original nodes.
2. Drag the elevation profile or tap the highlighted road to inspect the terrain at that point.
3. Choose **Lücke simulieren** to remove one connection. The line splits, the profile shows the missing interval and playback stops.
4. Choose **Original wiederherstellen** to undo the experiment. No edits are made to OpenStreetMap.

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

[route.mjs](./route.mjs) checks the selected line in the browser. The experiment removes its longest original edge, from node 9034702712 to 4705475515, and checks reachability again. It does not look for detours in the wider road network. The map and profile draw the same surviving parts.

[map.mjs](./map.mjs) renders the static background separately from the interactive line. Moving the cursor does not require redrawing thousands of buildings. The browser uses local files only, with no location permission, API key, map SDK or runtime package installation.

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
node --test route.test.mjs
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

### Rebuild the snapshot

`python build.py` requests a fresh, bounded Overpass extract and downloads missing DGM1 tiles. `python build.py --offline` reuses both local caches. Raw responses may contain additional OSM tags and stay outside Git. New data can change node IDs, ways and measurements. Review the data diff and corresponding regression checks before publishing a refresh.

### Sources and rights

- Street and background geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), obtained via [Overpass](https://overpass-api.de/). Snapshot on 26 December 2026 at 21:20:18 UTC.
- Ground elevation from Geobasis NRW, [DGM1 Web Coverage Service](https://www.wcs.nrw.de/geobasis/wcs_nw_dgm?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCapabilities), [Data licence Germany – Zero 2.0](https://www.govdata.de/dl-de/zero-2-0).
- The complete derived database in [data.json](./data.json) is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The map preview uses the same sources. These data terms apply to the data separately from the application code.
