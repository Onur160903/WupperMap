"""Build a south-to-north DGM1 mesh and metre heights for data.json footprints.

The terrain array stores decimetres above NHN. OSM building:levels are converted
at 3 m per level. All other untagged building heights are display estimates.
"""
import argparse
import json
import re

from build import CREDIT, LIMITS, ROOT, map_layers
from terrain import SIDE, Terrain, _sample, utm32

STEP = 10
COLS, ROWS = (2 * limit // STEP + 1 for limit in LIMITS)
LOW = {"garage", "garages", "allotment_house", "shed", "greenhouse", "cabin",
       "hut", "kiosk", "service", "shelter", "roof", "toilets", "electricity"}
BUSINESS = {"industrial", "warehouse", "commercial", "retail", "office",
            "sports_hall", "transportation", "parking"}


def mesh(origin, dem):
    """Sample each point directly in EPSG:25832 using the existing tile reader."""
    tiles, values = {}, []
    for row in range(ROWS):
        y = origin[1] - LIMITS[1] + STEP * row
        south = y // SIDE * SIDE
        for col in range(COLS):
            x = origin[0] - LIMITS[0] + STEP * col
            west = x // SIDE * SIDE
            key = west, south
            if key not in tiles:
                tiles[key] = dem._load(*key)
            value = _sample(tiles[key], x - west, y - south)
            if value is None:
                raise ValueError(f"No DGM1 height at EPSG:25832 ({x}, {y})")
            values.append(round(value * 10))
    return values


def footprint_area(geometry):
    # Use the full OSM ring even when the displayed building crosses a map edge.
    points = [utm32(p["lon"], p["lat"]) for p in geometry]
    return abs(sum(x*v - y*u for (x, y), (u, v) in zip(points, points[1:]))) / 2


def building_height(tags, area):
    """Return metres and the strongest available evidence for this building."""
    for tag, key, scale, unit in (("height", "height", 1, r"\s*m?"),
                                  ("building:levels", "levels", 3, "")):
        match = re.fullmatch(r"(\d+(?:\.\d+)?)" + unit, tags.get(tag, "").strip())
        if match and float(match[1]) > 0:
            return float(match[1]) * scale, key
    kind = tags.get("building")
    if kind in LOW or (kind == "yes" and area < 40):
        return 3.0, "estimated"
    if kind in BUSINESS:
        return (6.0 if area < 400 else 7.5), "estimated"
    if kind == "yes" and area < 75:
        return 6.0, "estimated"
    floors = 3 + (area >= 115) + (area >= 200)
    return 3.0 * floors, "estimated"


def building_heights(elements, scene):
    """Replay build.py clipping and check every footprint before joining by index."""
    heights = []
    counts = {"height": 0, "levels": 0, "estimated": 0}
    expected = scene["buildings"]
    for way in elements:
        tags = way.get("tags", {})
        if "building" not in tags:
            continue
        for ring in map_layers([way], scene["origin"])["buildings"]:
            index = len(heights)
            if index >= len(expected) or list(map(list, ring)) != expected[index]:
                raise ValueError(f"Building {index} differs from data.json. Run build.py first.")
            height, key = building_height(tags, footprint_area(way["geometry"]))
            heights.append(height)
            counts[key] += 1
    if len(heights) != len(expected):
        raise ValueError("Incomplete building data. Run build.py first.")
    return heights, counts


def build_relief(raw, scene, dem):
    if raw["osm3s"]["timestamp_osm_base"] != scene["timestamp"]:
        raise ValueError("OSM snapshots differ. Run build.py first.")
    heights, counts = building_heights(raw["elements"], scene)
    return {"origin": scene["origin"], "cols": COLS, "rows": ROWS, "step": STEP,
            "terrain": mesh(scene["origin"], dem), "heights": heights, "counts": counts,
            "source": CREDIT + " · Building heights: OSM height, levels × 3 m or type/area estimate"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="use only cached DGM1 tiles")
    args = parser.parse_args()
    raw = json.loads((ROOT / "area.raw.json").read_text(encoding="utf-8"))
    scene = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
    result = build_relief(raw, scene, Terrain(ROOT / "local/dgm", offline=args.offline))
    output = ROOT / "relief.json"
    output.write_text(json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(",", ":")),
                      encoding="utf-8")
    values = result["terrain"]
    print(f"{output.name}: {output.stat().st_size} bytes, {len(values)} points, "
          f"{min(values)/10} to {max(values)/10} m, buildings {result['counts']}")


if __name__ == "__main__":
    main()
