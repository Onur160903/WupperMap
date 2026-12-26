"""Network-free checks for the street profile and compact scene format."""
import json
import math
import tempfile
import unittest

from build import END, LIMITS, ROOT, START, STREET, build, clip, layer, profile, street_path
from terrain import Terrain


# Real OSM ways at Bachstraße, © OpenStreetMap contributors, ODbL 1.0.
FIRST = {"id": 66426126, "tags": {"name": STREET, "highway": "secondary"},
         "nodes": [6292211, START],
         "geometry": [{"lat": 51.274452, "lon": 7.2035222},
                      {"lat": 51.2743794, "lon": 7.2035868}]}
SECOND = {"id": 241095260, "tags": {"name": STREET, "highway": "secondary"},
          "nodes": [2487875523, 3124527072, 6292211],
          "geometry": [{"lat": 51.274671, "lon": 7.2033922},
                       {"lat": 51.2745332, "lon": 7.2034778},
                       {"lat": 51.274452, "lon": 7.2035222}]}
LAST = SECOND["nodes"][0]


class StreetTests(unittest.TestCase):
    def test_reverse_ways_and_retain_shared_node_once(self):
        path, ways = street_path([SECOND, FIRST], START, LAST)
        self.assertEqual([n for n, _, _ in path], [START, 6292211, 3124527072, LAST])
        self.assertEqual(ways, [66426126, 241095260])

    def test_select_shortest_connected_chain(self):
        # A two-edge detour is longer despite requiring fewer hops.
        detour = dict(FIRST, id=1, nodes=[START, 2, LAST],
                      geometry=[FIRST["geometry"][1], {"lon": 7.20, "lat": 51.28},
                                SECOND["geometry"][0]])
        _, ways = street_path([detour, FIRST, SECOND], START, LAST)
        self.assertEqual(ways, [66426126, 241095260])

    def test_different_ids_and_names_break_connectivity(self):
        for variant in [dict(FIRST, nodes=[1, START]),
                        dict(FIRST, tags={"name": "Bachstraße", "highway": "secondary"})]:
            with self.assertRaisesRegex(ValueError, "No connected"):
                street_path([variant, SECOND], START, LAST)

    def test_missing_dgm_does_not_create_zero_heights(self):
        path, _ = street_path([FIRST, SECOND], START, LAST)
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(ValueError, "Missing DGM1"):
                profile(path, Terrain(folder, offline=True))

    def test_split_reentering_lines_and_clip_polygons(self):
        x, y = LIMITS
        self.assertEqual(clip([(0, 0), (2*x, 0), (0, 10)], False),
                         [[(0, 0), (x, 0)], [(x, 5), (0, 10)]])
        square = [(-2*x, -2*y), (2*x, -2*y), (2*x, 2*y), (-2*x, 2*y)]
        ring, = clip(square, True)
        self.assertEqual(set(ring), {(-x, -y), (x, -y), (x, y), (-x, y)})

    def test_classification(self):
        self.assertEqual(layer(FIRST["tags"]), "major")
        self.assertEqual(layer({"highway": "residential"}), "roads")
        self.assertEqual(layer({"railway": "monorail"}), "rail")
        self.assertEqual(layer({"natural": "water"}), "water")
        self.assertIsNone(layer({"waterway": "river"}))

    def test_scene_and_optional_local_rebuild(self):
        data = (ROOT / "data.json").read_bytes()
        self.assertLessEqual(len(data), 650_000)
        scene = json.loads(data)
        route = scene["route"]
        self.assertEqual((route[0][4], route[-1][4]), (START, END))
        self.assertEqual(route[0][3], 0)
        self.assertAlmostEqual(route[-1][3], 1105, delta=5)
        self.assertAlmostEqual(route[0][2], 157, delta=2)
        self.assertAlmostEqual(route[-1][2], 203, delta=2)
        self.assertEqual(scene["ways"][:2], [66426126, 241095260])
        self.assertTrue(all(math.isfinite(p[2]) for p in route))
        for a, b in zip(route, route[1:]):
            self.assertLessEqual(math.dist(a[:2], b[:2]), 5)
            self.assertGreater(b[3], a[3])
            self.assertAlmostEqual(math.dist(a[:2], b[:2]), b[3]-a[3], delta=0.001)
        for name in ("buildings", "parks", "water", "major", "roads", "rail"):
            self.assertTrue(scene[name])
            for shape in scene[name]:
                self.assertGreaterEqual(len(shape), 2 if name in ("roads", "major", "rail") else 3)
                for x, y in shape:
                    self.assertIsInstance(x, int)
                    self.assertIsInstance(y, int)
                    self.assertLessEqual(abs(x), LIMITS[0])
                    self.assertLessEqual(abs(y), LIMITS[1])
        # CI can validate the distribution above without downloading the raw extract.
        if (ROOT / "area.raw.json").is_file() and (ROOT / "local/dgm").is_dir():
            raw = json.loads((ROOT / "area.raw.json").read_text(encoding="utf-8"))
            rebuilt = build(raw, Terrain(ROOT / "local/dgm", offline=True))
            encoded = json.dumps(rebuilt, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
            self.assertTrue(encoded.encode("utf-8") == data, "Run build.py to refresh data.json")
            path, ways = street_path(raw["elements"])
            self.assertEqual([p[4] for p in route if p[4] is not None], [p[0] for p in path])
            self.assertEqual(scene["ways"], ways)


if __name__ == "__main__":
    unittest.main()
