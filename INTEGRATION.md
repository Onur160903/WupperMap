# Testing road collision in a driving simulation

The checker can run outside the renderer. It accepts actual measurements from a physics engine or a map builder. Only the host knows which collision surface is drivable and which deck belongs to a lane.

## Start with one track

1. Choose one lane and one direction. Mark its start as station zero. Generate stations in metres along the intended **road surface** at regular intervals. Include both sides of tile seams and bridge joints.
2. For each station, obtain the intended elevation independently of the collision query. Cast down against the loaded drivable collision layer at that location. Record the elevation of the hit in the same frame. Use JSON `null` if there is no suitable hit.
3. Run the checker locally. Keep a passing fixture and one with a deliberately deleted piece of surface. The latter must fail.
4. For a first integration, report failures in a pull request. Calibrate thresholds with known good tracks and representative vehicles before making the check a release requirement.

## File interface

The input is a JSON array, ordered by station. The following short test includes a missing bridge deck at metre 4.

```json
[
  {"s":0, "roadZ":150.0, "hitZ":150.0, "structure":"bridge"},
  {"s":4, "roadZ":150.1, "hitZ":null,  "structure":"bridge"},
  {"s":8, "roadZ":150.2, "hitZ":150.2, "structure":"bridge"}
]
```

Save the array in the working directory and pass its filename to [road-check.mjs](./road-check.mjs). No network connection is required. Exit codes are 0 for pass, 1 for findings and 2 for input errors.

| Field | Contract |
| --- | --- |
| `s` | Cumulative distance in metres, nonnegative and strictly increasing. Use the same convention throughout a track. |
| `roadZ` | Expected surface elevation, metres increasing upward. Do not substitute ground elevation under a bridge. |
| `hitZ` | Measured drivable collision elevation in the same units and datum, or null. |
| `structure` | Optional context, one of `ground`, `bridge` or `tunnel`. It never suppresses failures. |

## Direct module interface

For a JavaScript host, [probeRoad](./probe.mjs) accepts stations with additional `x` and `y` coordinates in metres and a synchronous function returning a number or null. It returns samples and a report that includes coordinates for each finding. See [the working adapter for a triangle mesh](./surface.mjs) and [the integration tests](./probe.test.mjs). For an asynchronous physics system, collect the array first and call `checkRoad(samples, options)` directly.

| Code | Default trigger | What to inspect |
| --- | --- | --- |
| NO_SURFACE | No drivable hit | Missing triangles, unloaded tile, layer filters or ray length |
| CLEARANCE | Absolute height error over 0.35 m | Units, coordinate transform, collision mesh offset or wrong deck |
| HEIGHT_STEP | Change in signed height error over 0.45 m | Discontinuities between neighbouring samples, especially at joins |
| SAMPLING_GAP | Consecutive stations more than 5.01 m apart | Sampling coverage, independent of street connectivity |

Thresholds are starting values. The JS options are `maxClearance`, `maxStep` and `maxGap`. The two elevation checks use the difference between the intended and measured surface, so a steep but consistent climb passes.

## Known limits

- The demo tests a generated mesh, using the same profile to create the reference and the nominal surface. This exercises the detection path. It cannot certify the accuracy of the real road or a separate game.
- The example ray query chooses the highest hit. An engine with stacked streets needs its own lane, layer and height filters. A terrain hit alone must not count as a bridge deck.
- A defect between two probes can be missed. Probe more densely at seams and repeat the check along both wheel tracks. A centreline check cannot establish safe collision width, tire behaviour or suspension response.
- Test streaming separately by repeating the same checks after tile changes, at cold start and during fast movement. A passing static export says nothing about when a tile becomes available.
