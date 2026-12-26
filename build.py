"""Build a compact, offline WupperMap scene from OSM ways and NRW terrain.

The route is a street profile, not directions. Edges are undirected and only
shared node IDs connect ways. All local coordinates are metres east and north.
Polygon layers have implicit closure. The road and rail layers are open lines.
"""
import argparse
import heapq
import json
import math
from collections import defaultdict
from itertools import groupby
from pathlib import Path

from source import fetch
from terrain import Terrain, utm32

ROOT = Path(__file__).resolve().parent
START, END = 121975464, 153390802
STREET = "Westkotter Straße"
LIMITS = (1200, 1060)
MAJOR = {"motorway", "trunk", "primary", "secondary", "tertiary",
         "primary_link", "secondary_link"}
POLYGONS = ("buildings", "parks", "water")
CREDIT = "© OpenStreetMap contributors (ODbL 1.0) · Geobasis NRW DGM1 (DL-DE Zero 2.0)"


def street_path(elements, start=START, end=END):
    """Return shortest connected chain of (node ID, lon, lat) and ordered ways."""
    graph, coords, xy = defaultdict(list), {}, {}
    for way in elements:
        tags = way.get("tags", {})
        if tags.get("name") != STREET or "highway" not in tags:
            continue
        ids = way["nodes"]
        for node, p in zip(ids, way["geometry"], strict=True):
            point = p["lon"], p["lat"]
            if coords.setdefault(node, point) != point:
                raise ValueError(f"Inconsistent coordinates for OSM node {node}")
            xy[node] = utm32(*point)
        for a, b in zip(ids, ids[1:]):
            length = math.dist(xy[a], xy[b])
            graph[a].append((length, b, way["id"]))
            graph[b].append((length, a, way["id"]))

    queue, best, parent = [(0.0, start)], {start: 0.0}, {}
    while queue:
        distance, node = heapq.heappop(queue)
        if distance != best[node]:
            continue
        if node == end:
            break
        for length, neighbor, way_id in sorted(graph[node]):
            new = distance + length
            if new < best.get(neighbor, math.inf):
                best[neighbor] = new
                parent[neighbor] = node, way_id
                heapq.heappush(queue, (new, neighbor))
    if end not in parent:
        raise ValueError(f"No connected {STREET} chain from {start} to {end}")
    path, ways = [end], []
    while path[-1] != start:
        previous, way_id = parent[path[-1]]
        path.append(previous)
        ways.append(way_id)
    return ([(n, *coords[n]) for n in reversed(path)],
            [key for key, _ in groupby(reversed(ways))])


def profile(path, terrain):
    """Sample the DGM only at route points, preserving original OSM nodes."""
    points = [utm32(lon, lat) for _, lon, lat in path]
    origin = [round((min(axis) + max(axis)) / 2) for axis in zip(*points)]
    route = []

    def add(node, lon, lat, distance):
        x, y = utm32(lon, lat)
        z = terrain.height(lon, lat)
        if z is None or not math.isfinite(z):
            raise ValueError(f"Missing DGM1 at lon={lon}, lat={lat}")
        route.append([round(x-origin[0], 4), round(y-origin[1], 4),
                      round(z, 4), round(distance, 4), node])

    station = 0.0
    add(*path[0], station)
    for i, (node, lon, lat) in enumerate(path[1:]):
        _, lon0, lat0 = path[i]
        length = math.dist(points[i], points[i+1])
        # Leave a millimetre for coordinate rounding in the JSON file.
        steps = math.ceil(length/4.999)
        for j in range(1, steps):
            t = j/steps
            add(None, lon0 + t*(lon-lon0), lat0 + t*(lat-lat0), station + t*length)
        station += length
        add(node, lon, lat, station)
    return origin, route


def layer(tags):
    if tags.get("building", "no") != "no":
        return "buildings"
    if tags.get("natural") == "water":
        return "water"
    if (tags.get("natural") == "wood" or tags.get("leisure") == "park" or
            tags.get("landuse") in {"forest", "grass", "cemetery", "recreation_ground"}):
        return "parks"
    if tags.get("railway") in {"rail", "monorail"}:
        return "rail"
    if "highway" in tags:
        return "major" if tags["highway"] in MAJOR else "roads"
    return None  # River centre lines alone are not water polygons.


def clip(points, polygon):
    """Clip to the four map edges. Split open lines wherever they leave the box."""
    parts = [points]
    for axis, extent in enumerate(LIMITS):
        for sign in (-1, 1):
            output = []
            for part in parts:
                prev = part[-1] if polygon else part[0]
                inside = sign*prev[axis] <= extent
                result = []
                for cur in part:
                    keep = sign*cur[axis] <= extent
                    if keep != inside:
                        t = (sign*extent-prev[axis]) / (cur[axis]-prev[axis])
                        result.append(tuple(a+t*(b-a) for a, b in zip(prev, cur)))
                        if not polygon and not keep:
                            output.append(result)
                            result = []
                    if keep:
                        result.append(cur)
                    prev, inside = cur, keep
                if result:
                    output.append(result)
            parts = output
    return parts


def simplify(points, tolerance=0.7):
    """Douglas–Peucker simplification for building footprints, in metres."""
    if len(points) < 3:
        return points
    x, y = points[0]
    dx, dy = points[-1][0] - x, points[-1][1] - y
    squared = dx*dx + dy*dy

    def distance(point):
        a, b = point[0]-x, point[1]-y
        t = min(1.0, max(0.0, (a*dx + b*dy)/squared)) if squared else 0
        return math.hypot(a-t*dx, b-t*dy)

    gap, i = max((distance(p), i) for i, p in enumerate(points[1:-1], 1))
    if gap <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[:i+1], tolerance)[:-1] + simplify(points[i:], tolerance)


def map_layers(elements, origin):
    output = {key: [] for key in (*POLYGONS, "roads", "major", "rail")}
    for way in elements:
        key = layer(way.get("tags", {}))
        if not key:
            continue
        polygon = key in POLYGONS
        if polygon and way["nodes"][0] != way["nodes"][-1]:
            continue  # This extract has no multipolygon relations.
        points = []
        for p in way["geometry"]:
            x, y = utm32(p["lon"], p["lat"])
            points.append((x-origin[0], y-origin[1]))
        for part in clip(points[:-1] if polygon else points, polygon):
            if key == "buildings":
                part = simplify(part + [part[0]])[:-1]
            coords = [p for p, _ in groupby((round(x), round(y)) for x, y in part)]
            if polygon:
                if len(coords) > 1 and coords[0] == coords[-1]:
                    coords.pop()
                area2 = sum(x*v - y*u for (x, y), (u, v) in
                            zip(coords, coords[1:] + coords[:1]))
                if not area2:
                    continue
            if len(coords) >= 2:
                output[key].append(coords)
    return output


def build(raw, terrain):
    if raw.get("remark"):
        raise ValueError(raw["remark"])
    elements = raw["elements"]
    path, ways = street_path(elements)
    origin, route = profile(path, terrain)
    return {"timestamp": raw["osm3s"]["timestamp_osm_base"], "origin": origin,
            **map_layers(elements, origin), "route": route, "ways": ways, "source": CREDIT}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="allow only cached OSM and DGM1")
    args = parser.parse_args()
    raw = ROOT / "area.raw.json"
    if not args.offline:
        fetch(raw)
    scene = build(json.loads(raw.read_text(encoding="utf-8")),
                  Terrain(ROOT / "local/dgm", offline=args.offline))
    data = json.dumps(scene, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    output = ROOT / "data.json"
    output.write_text(data, encoding="utf-8")
    route = scene["route"]
    print(f"{output.name}: {output.stat().st_size} bytes, {len(route)} points, "
          f"{route[-1][3]:.3f} m, DGM1 {route[0][2]:.3f} to {route[-1][2]:.3f} m")


if __name__ == "__main__":
    main()
