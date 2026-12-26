"""Ground heights in metres from Geobasis NRW's open DGM1 service.

Data license: https://www.govdata.de/dl-de/zero-2-0
The grid represents terrain, not the deck of a bridge or the floor of a tunnel.
Keep the cached TIFFs to reproduce a particular survey vintage.
"""
import math
import os
from pathlib import Path
import struct
import tempfile
from urllib.request import urlopen


SERVICE = "https://www.wcs.nrw.de/geobasis/wcs_nw_dgm"
SIDE = 500
SIZE = SIDE + 2  # one-cell halo for interpolation across tile boundaries
LIMIT = 4 * SIZE**2 + 65536


def utm32(lon, lat):
    """Approximate WGS84 as ETRS89, project to UTM 32N (EPSG:25832).

    Standard Transverse Mercator series for the Wuppertal area, GRS80 ellipsoid.
    No time-dependent datum correction. This is not a survey transformation.
    """
    a = 6378137.0
    f = 1 / 298.257222101
    e = f * (2 - f)  # eccentricity squared
    phi = math.radians(lat)
    n = a / math.sqrt(1 - e * math.sin(phi)**2)
    t = math.tan(phi)**2
    c = e / (1 - e) * math.cos(phi)**2
    d = math.radians(lon - 9) * math.cos(phi)
    m = a * (
        (1 - e/4 - 3*e**2/64 - 5*e**3/256) * phi
        - (3*e/8 + 3*e**2/32 + 45*e**3/1024) * math.sin(2*phi)
        + (15*e**2/256 + 45*e**3/1024) * math.sin(4*phi)
        - 35*e**3/3072 * math.sin(6*phi)
    )
    x = n * (d + (1 - t + c)*d**3/6
             + (5 - 18*t + t*t + 72*c - 58*e/(1-e))*d**5/120)
    y = m + n * math.tan(phi) * (
        d*d/2 + (5 - t + 9*c + 4*c*c)*d**4/24
        + (61 - 58*t + t*t + 600*c - 330*e/(1-e))*d**6/720)
    return 500000 + 0.9996*x, 0.9996*y


def tile_url(x, y):
    """Lower-left UTM coordinates of the 500 m tile, before adding its halo."""
    return (SERVICE + "?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage"
            "&COVERAGEID=nw_dgm&FORMAT=image/tiff&geotiff:compression=none"
            f"&SUBSET=x({x-1},{x+SIDE+1})&SUBSET=y({y-1},{y+SIDE+1})")


def _decode(data, x, y):
    """Read only the little-endian uncompressed float32 strip format we request."""
    if data[:4] != b'II*\x00' or len(data) > LIMIT:
        raise ValueError("Unexpected TIFF header or size")
    offset, = struct.unpack_from('<I', data, 4)
    entries, = struct.unpack_from('<H', data, offset)
    tags = {}
    for i in range(entries):
        pos = offset + 2 + i * 12
        tag, kind, count, ptr = struct.unpack_from('<HHII', data, pos)
        if kind in (2, 3, 4, 12) and 0 < count <= 4096:
            fmt = '<' + str(count) + {2:'s', 3:'H', 4:'I', 12:'d'}[kind]
            where = pos + 8 if struct.calcsize(fmt) <= 4 else ptr
            tags[tag] = struct.unpack_from(fmt, data, where)
    expected = {256:(SIZE,), 257:(SIZE,), 258:(32,), 259:(1,), 277:(1,), 339:(3,),
                33550:(1, 1, 0), 33922:(0, 0, 0, x-1, y+SIDE+1, 0),
                42113:(b'-9999\x00',)}
    keys = tags.get(34735, ())[4:]
    if (any(tags.get(k) != v for k, v in expected.items())
            or (3072, 0, 1, 25832) not in zip(*[iter(keys)]*4)):
        raise ValueError("Unexpected grid, projection or NoData value")
    starts, lengths = tags.get(273, ()), tags.get(279, ())
    if (len(starts) != len(lengths) or sum(lengths) != 4*SIZE*SIZE
            or any(i+n > len(data) for i, n in zip(starts, lengths))):
        raise ValueError("Incomplete raster")
    return b''.join(data[i:i+n] for i, n in zip(starts, lengths))


def _sample(grid, x, y):
    # x/y relative to the lower left of the inner area, pixels at half-metres.
    col, row = x + 0.5, SIDE + 0.5 - y
    i, j = int(col), int(row)
    dx, dy = col - i, row - j
    height = 0.0
    for n, wy in [(j, 1-dy), (j+1, dy)]:
        for m, wx in [(i, 1-dx), (i+1, dx)]:
            if wx * wy == 0:
                continue
            z, = struct.unpack_from('<f', grid, (n * SIZE + m)*4)
            if z == -9999 or not math.isfinite(z):
                return None
            height += z * wx * wy
    return height


class Terrain:
    """Sample Geobasis NRW DGM1. Missing or invalid elevations return None."""

    def __init__(self, cache_dir='local/dgm', *, offline=False):
        self.cache_dir = Path(cache_dir)
        self.offline = offline
        self._tiles = {}
        self.errors = {}

    def _load(self, x, y):
        path = self.cache_dir / f'nw_dgm_{x}_{y}_{SIZE}.tif'
        if path.is_file():
            with path.open('rb') as f:
                return _decode(f.read(LIMIT+1), x, y)
        if self.offline:
            raise FileNotFoundError("Tile not cached")
        with urlopen(tile_url(x, y), timeout=15) as response:
            data = response.read(LIMIT+1)
        result = _decode(data, x, y)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=self.cache_dir, delete=False) as tmp:
            tmp.write(data)
        os.replace(tmp.name, path)
        return result

    def height(self, lon, lat):
        if not (5 < lon < 10 and 50 < lat < 53):
            return None
        east, north = utm32(lon, lat)
        if not (278000 <= east < 536000 and 5560000 <= north < 5828000):
            return None
        x, y = int(east)//SIDE*SIDE, int(north)//SIDE*SIDE
        if (x, y) not in self._tiles:
            try:
                self._tiles[x, y] = self._load(x, y)
            except (OSError, ValueError, struct.error) as error:
                self.errors[x, y] = str(error)
                self._tiles[x, y] = None
        grid = self._tiles[x, y]
        return None if grid is None else _sample(grid, east-x, north-y)
