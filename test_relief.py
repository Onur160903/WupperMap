"""Offline tests for the distributed mesh, elevation units and building join."""
import json
import math
import unittest

from relief import ROOT, building_height, building_heights, build_relief


class ReliefTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scene = json.loads((ROOT / "data.json").read_bytes())
        cls.relief = json.loads((ROOT / "relief.json").read_bytes())

    def test_explicit_metres_take_priority_over_levels(self):
        self.assertEqual(building_height({"height": "1.6", "building:levels": "1"}, 80),
                         (1.6, "height"))
        self.assertEqual(building_height({"height": "12.5 m"}, 80), (12.5, "height"))
        self.assertEqual(building_height({"height": "25 ft", "building:levels": "4"}, 80),
                         (12.0, "levels"))

    def test_estimates_are_deterministic_and_use_type_and_area(self):
        for area, height in [(80, 9.0), (150, 12.0), (240, 15.0)]:
            tags = {"building": "residential", "building:levels": "unknown"}
            self.assertEqual(building_height(tags, area), (height, "estimated"))
        self.assertEqual(building_height({"building": "garage"}, 120), (3.0, "estimated"))
        self.assertEqual(building_height({"building": "commercial"}, 120), (6.0, "estimated"))

    def test_mismatched_sources_are_rejected_before_sampling(self):
        with self.assertRaisesRegex(ValueError, "snapshots differ"):
            build_relief({"osm3s": {"timestamp_osm_base": ""}}, self.scene, None)
        with self.assertRaisesRegex(ValueError, "Incomplete building"):
            building_heights([], self.scene)

    def test_all_footprints_have_heights(self):
        r = self.relief
        self.assertEqual(len(r["heights"]), len(self.scene["buildings"]))
        self.assertTrue(all(h > 0 and math.isfinite(h) for h in r["heights"]))
        self.assertEqual(set(r["counts"]), {"height", "levels", "estimated"})
        self.assertEqual(sum(r["counts"].values()), len(r["heights"]))

    def test_mesh_orientation_and_units_against_real_route(self):
        r = self.relief
        self.assertEqual(r["origin"], self.scene["origin"])
        self.assertEqual((r["cols"], r["rows"], r["step"]), (241, 213, 10))
        heights = r["terrain"]
        self.assertEqual(len(heights), 241 * 213)
        self.assertTrue(all(type(h) is int for h in heights))
        differences = []
        for x, y, z, _, _ in self.scene["route"]:
            col, row = (x + 1200) / 10, (y + 1060) / 10
            i = int(row) * 241 + int(col)
            dx, dy = col % 1, row % 1
            south = (1-dx)*heights[i] + dx*heights[i+1]
            north = (1-dx)*heights[i+241] + dx*heights[i+242]
            differences.append(abs(((1-dy)*south + dy*north) / 10 - z))
        self.assertLess(sum(differences) / len(differences), 0.5)


if __name__ == "__main__":
    unittest.main()
