"""Write the selected, connected profile as local XYZ metres for 3D tools.

Run after building data.json. Only pass known connected edges. The export
inserts collinear points, without adding measurements or changing the path.
Source: © OpenStreetMap contributors (ODbL 1.0), Geobasis NRW (DL-DE Zero 2.0).
"""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MAX_SPAN = 5.0


def resample(points):
    """Preserve endpoints and split only overlong 3D chords."""
    if len(points) < 2:
        raise ValueError("A connected profile needs at least two points")
    out = []
    for p in points:
        if len(p) != 3 or not all(math.isfinite(v) for v in p):
            raise ValueError("Expected three finite XYZ values")
        if out:
            prev = out[-1]
            span = math.dist(prev, p)
            # Guard against an accidental jump in local metre coordinates.
            if not 0 < span <= 100:
                raise ValueError("Check input scale, duplicate point or discontinuity")
            if span > MAX_SPAN:
                # Reserve headroom for rounding interpolated positions to 6 places.
                count = math.ceil(span / (MAX_SPAN - 0.00001))
                for i in range(1, count):
                    out.append(tuple(a + (b-a)*i/count for a, b in zip(prev, p)))
        out.append(tuple(p))
    return out


def render(route):
    points = resample([row[:3] for row in route])
    text = ''.join(f"{x:.6f} {y:.6f} {z:.6f}\n" for x, y, z in points)
    written = [tuple(map(float, line.split())) for line in text.splitlines()]
    if any(not 0 < math.dist(a, b) <= MAX_SPAN for a, b in zip(written, written[1:])):
        raise ValueError("Serialized coordinates failed spacing check")
    return text


if __name__ == "__main__":
    scene = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
    text = render(scene["route"])
    (ROOT / "westkotter.xyz").write_bytes(text.encode("ascii"))
    print(f"westkotter.xyz: {text.count(chr(10))} points, origin {scene['origin']}, EPSG:25832")
