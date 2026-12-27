# WupperMap validation · 2026-12-27

## Automatic wheel check

[Reproduce the drive locally](./README.md#catch-a-wheel-losing-contact). The search indexes 17,442 individual ways at least 4 m long. The driver records every 50 ms, including the final contact checks. Each new wheel fault or aborted run pauses playback. The comparison uses the nearest measured station from the other run and keeps the selected wheel, camera and scale fixed for paired samples.

| Hipkendahl, dry, forward, 30 km/h target | Time | Distance | Front right |
| --- | ---: | ---: | --- |
| Original | 55.35 s | 456.96 m | No surface hit |
| Opening curve, decoded GLB | 55.40 s | 457.04 m | 0.6 cm below reference |

Chrome passed the automatic stop at 16×, the three-second replay on both surfaces, the wheel selection, the switch to 50 km/h, a paged search and a width experiment on Westkotter Straße. Checks ran with WebGL and with WebGL disabled at 320, 412 and 1440 px. Edge also verified direct wheel selection, the next front-left miss, the unmatched end of the recordings and the map controls at 16 widths. These are browser viewports. No physical phone or game engine was involved.

The player follows one way in its stored direction. The twelve-run check separately tests both directions, three target speeds and two grip settings. A width experiment is a single comparison. The next check is to repeat the paired wheel measurements against an authorised host collision surface. Hipkendahl still has three slope warnings and four building warnings.

## Repair sweep

The repair sweep covers the same 169 critical ways as [the previous snapshot](https://github.com/Onur160903/WupperMap/commit/1e11292789ba1983a7f1e875e82e547a20d64e99). The model now has 23 proposals for individual roads. Of the 146 unresolved ways, 96 fail the shape or warning checks, 47 fail a drive and three have no suitable draft.

## What changed at the last triangle

On way 92881194 the original road passes all twelve drives but has a folded surface at 148.91 m. The `reduce` draft removes the fold. A dry forward run targeting 30 km/h used to lose front-right contact at 150.6899 m of 152.2561 m.

At that tick, reconstructing the vehicle from the projected road coordinates moved its centre by 32 mm. That put the wheel about 9 mm outside the last triangle. The actual driven pose places the wheel 23 mm inside, at a surface height of 248.3163 m. Both runs perform 1,508 wheel checks, including the last tick. Removing the last triangle still produces a miss. The [regression test](./repair.test.mjs) exercises all three cases on the decoded GLB. The finish condition, contact thresholds and steering remain unchanged.

## Recheck of the previous proposals

| Sweep | Previous | Current |
| --- | ---: | ---: |
| Individual ways | 169 | 169 |
| Alternatives, including diagnostics | 1,376 | 1,344 |
| 10 cm refinements | 56 | 24 |
| Alternatives driven | 306 | 276 |
| Drives including originals | 5,700 | 5,340 |
| Wheel checks | 6,691,613 | 6,417,378 |
| Proposals | 22 | 23 |

Refinement only runs when a suitable parent has exactly one failed drive and no proposal passes. Fewer parents now need or qualify for it. The 5,340 common runs retained their wheel check counts, completion flags and maximum lateral offsets.

Replaying the exact 22 previous drafts produced 259 clean runs out of 264. Nineteen remain selected unchanged. Obere Rutenbeck (500728235) still passes with the old refinement, but the simpler `anchor` draft now passes directly. Two exports are blocked again.

| Previous draft | Clean drives | First misses on forward runs |
| --- | ---: | --- |
| Laaken 154906377 · `anchor` | 9/12 | Front right at 28.6565 m dry (50 and 70 km/h) and 28.7524 m wet (30 km/h) |
| 301619426 · `refine-transition-1-s` | 10/12 | Front left at 53.0272 m dry (50 and 70 km/h). The parent now passes 7/12 and no longer triggers refinement. |

Three ways gained a proposal, 27291135 (`fine`), 92881194 (`reduce`) and 977768429 (`sweep`). Hipkendahl keeps its 0/12 → 12/12 result. Its example archive has an updated review. The mesh and measurement plan are unchanged.

The 400-way pilot counts are unchanged. The first loss on the original Hipkendahl run at a 50 km/h target moves from 456.9957 to 457.0954 m. The separate 75-case split trial now has 43 original failures, up from 42. On 541948718 the right rear reading at 66.3771 m crosses the 35 cm height threshold. There are still 53 pairs with both halves clean. A clean pair needs a separate junction check.

## Reproduce and inspect the next road

Follow the [local setup and test commands](./README.md#run-locally). The repair and pulse checks rebuild the saved results. The Node suite passed 145 tests, Python passed 22 and the demo checked 251 probes. The repair view passed Chromium checks at 320, 412 and 1440 px, including the junction switch, JSON download, reload, invalid boundaries and blocked exports.

The [connection experiment](./INTEGRATION.md#compare-an-end-connection) from 92881194 to 220840431 exposes a miss on every drive across two separate meshes. A continuous strip gives three clean drives and nine grip warnings. Adding the third arm instead can mask the same gap. The latter two models differ in height at 87 of 1,948 wheel checks on the dry 30 km/h forward drive, by up to 48.8 mm.

Next, check the wheel locations against an authorised collision surface in an isolated host scene, including the junction's third arm and nearby building. Neither a host-engine run nor physical phone testing is covered here.
