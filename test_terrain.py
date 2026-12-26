"""Offline tests for the DGM1 reader, projection and interpolation."""
from io import BytesIO
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

import terrain


def fixture():
    """Build a single-strip TIFF on a 2 by 2 metre test area with a halo."""
    tags = {256:(3, (4,)), 257:(3, (4,)), 258:(3, (32,)), 259:(3, (1,)),
            273:(4, (0,)), 277:(3, (1,)), 278:(3, (4,)), 279:(4, (64,)),
            339:(3, (3,)), 33550:(12, (1, 1, 0)),
            33922:(12, (0, 0, 0, 374459, 5682503, 0)),
            34735:(3, (1, 1, 0, 1, 3072, 0, 1, 25832)),
            42113:(2, b'-9999\x00')}
    header = bytearray(struct.pack('<2sHIH', b'II', 42, 8, len(tags)))
    header.extend(bytes(12*len(tags) + 4))
    for i, (tag, (kind, values)) in enumerate(tags.items()):
        data = values if kind == 2 else struct.pack(
            '<' + str(len(values)) + {3:'H', 4:'I', 12:'d'}[kind], *values)
        if tag == 273:
            strip_position = 18 + 12*i
        if len(data) > 4:
            header.extend(data)
            data = struct.pack('<I', len(header)-len(data))
        struct.pack_into('<HHI4s', header, 10 + 12*i, tag, kind, len(values), data)
    struct.pack_into('<I', header, strip_position, len(header))
    return bytes(header) + struct.pack('<16f', *range(16))


@patch.object(terrain, 'SIDE', 2)
@patch.object(terrain, 'SIZE', 4)
class TestTerrain(unittest.TestCase):
    def test_projection(self):
        # Independent EPSG:4326 -> EPSG:25832 reference from ArcGIS GeometryServer.
        east, north = terrain.utm32(7.2, 51.28)
        self.assertAlmostEqual(east, 374460.918612, places=2)
        self.assertAlmostEqual(north, 5682501.471922, places=2)

    def test_tiff_orientation_and_interpolation(self):
        grid = terrain._decode(fixture(), 374460, 5682500)
        self.assertEqual(terrain._sample(grid, 0.5, 1.5), 5)
        self.assertEqual(terrain._sample(grid, 0.5, 0.5), 9)
        self.assertEqual(terrain._sample(grid, 1, 1), 7.5)
        self.assertEqual(terrain._sample(grid, 0, 2), 2.5)

    def test_nodata(self):
        grid = struct.pack('<16f', 1, -9999, *([2] * 14))
        self.assertIsNone(terrain._sample(grid, 0, 2))
        self.assertEqual(terrain._sample(grid, 0.5, 1.5), 2)

    def test_wrong_location_or_incomplete_tiff(self):
        with self.assertRaises(ValueError):
            terrain._decode(fixture(), 374461, 5682500)
        with self.assertRaises(ValueError):
            terrain._decode(fixture()[:-1], 374460, 5682500)

    def test_validated_cache_and_offline_reuse(self):
        with tempfile.TemporaryDirectory() as folder:
            with patch('terrain.urlopen', return_value=BytesIO(fixture())) as fetch:
                first = terrain.Terrain(folder).height(7.2, 51.28)
                self.assertIsNotNone(first)
                self.assertIn('SUBSET=x(374459,374463)', fetch.call_args[0][0])
                second = terrain.Terrain(folder, offline=True).height(7.2, 51.28)
                self.assertEqual(first, second)
                fetch.assert_called_once()

    def test_missing_data_never_guessed(self):
        with tempfile.TemporaryDirectory() as folder:
            terrain_offline = terrain.Terrain(folder, offline=True)
            self.assertIsNone(terrain_offline.height(7.2, 51.28))
            self.assertIsNone(terrain_offline.height(0, 0))
            with patch('terrain.urlopen', return_value=BytesIO(b'<error/>')) as fetch:
                dem = terrain.Terrain(folder)
                self.assertIsNone(dem.height(7.2, 51.28))
                self.assertIsNone(dem.height(7.2, 51.28))
                self.assertIn((374460, 5682500), dem.errors)
                self.assertFalse(list(Path(folder).glob('*.tif')))
                fetch.assert_called_once()


if __name__ == '__main__':
    unittest.main()
