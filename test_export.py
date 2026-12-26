"""Regression tests for the height-aware XYZ export."""
import json
import math
import unittest

from export_xyz import ROOT, render, resample


class ExportTests(unittest.TestCase):
    def test_exact_limit_unchanged(self):
        points = [(0, 0, 0), (3, 0, 4)]
        self.assertEqual(resample(points), points)

    def test_short_in_plan_but_long_in_space(self):
        points = [(0, 0, 0), (4.99, 0, .5)]
        self.assertLess(math.dist(points[0][:2], points[1][:2]), 5)
        self.assertGreater(math.dist(*points), 5)
        self.assertEqual(resample(points), [points[0], (2.495, 0, .25), points[1]])

    def test_reject_bad_inputs(self):
        for end in [(0, 0, 0), (1, math.nan, 3), (0, 1), (500, 0, 0)]:
            with self.assertRaises(ValueError):
                resample([(0, 0, 0), end])
        with self.assertRaises(ValueError):
            resample([])

    def test_published_export(self):
        route = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))["route"]
        original = [tuple(p[:3]) for p in route]
        over = sum(math.dist(a, b) > 5 for a, b in zip(original, original[1:]))
        self.assertEqual(over, 3)
        text = (ROOT / "westkotter.xyz").read_text(encoding="ascii")
        self.assertEqual(text, render(route))
        points = [tuple(map(float, row.split())) for row in text.splitlines()]
        self.assertEqual(len(points), len(route) + over)
        self.assertTrue(all(math.dist(a, b) <= 5 for a, b in zip(points, points[1:])))
        ordered = iter(points)
        self.assertTrue(all(p in ordered for p in original))
        self.assertAlmostEqual(sum(math.dist(a, b) for a, b in zip(points, points[1:])),
                               sum(math.dist(a, b) for a, b in zip(original, original[1:])), places=6)
