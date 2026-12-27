# WupperMap validation · 2026-12-27

## City traffic and suspension · 27 December 2026

- The [WM 26 coupé](./FREIFAHRT.md) has four independent springs and dampers, a five-speed automatic, wheel speed and load readings, a working cockpit mirror and five camera views. The graphics tests cover wheel separation, brake lights, signs, foliage, streamed tiles and camera alignment. Full detail adds local reflections and moving shadows. Touch and narrow windows use a lighter scene.
- The [traffic experiment](https://onur160903.github.io/WupperMap/freifahrt.html?demo=verkehr) hits the stopped oncoming car after 347 steps at 90 Hz. The test car reaches it at 62 km/h, or 39 km/h with 0.5 s earlier braking. Starting 1 s earlier stops the test car in 8.66 m without contact. The two traffic detail levels produced the same result. Traffic positions freeze after the last recorded frame in the comparison.
- All 2,038 named starts remained clear in a local sweep. The model found 1,771 safe rightward shifts and 2,020 starts with moving traffic. Signals and priorities are generated. Collisions transfer no impulse to other cars. Pedestrians are scenery. Coarse terrain can cause excessive lift, so the suspension limits vertical separation.
- Local checks passed all 274 Node tests, 22 Python tests, 251 demo checks and the city repair consistency check. The separate 17,406,793-probe city scan kept its 340 known failing sections with zero changes. Chrome passed the 1280 and 390 px WebGL drives and 320 px map fallback, including export and replay. The older wheel experiment passed at 1366, 360 and 320 px. The legacy drive passed at 1440, 412 and 320 px.
- Next step with the target car is to compare braking and lift-off in the same bend at equal entry speeds. Record time, position, yaw, throttle, brake, steering, wheel loads and contact. The current parameters are experimental. Physical phone performance and parity with the target game remain unverified.

## Initial free drive · 27 December 2026

- [Free drive](./FREIFAHRT.md) covers 17,603 ways and 77,336 road segments. All 2,038 named search results have a clear starting pose. The city has 108,319 mapped building footprints and 7,036 generated barrier segments. These are test barriers. Traffic rules, separate bridge decks and tunnel levels are outside this model.
- The left turn from Westkotter Straße stops in Wuppermannstraße after 693 steps at 90 Hz, 53.56 m on the road with zero impacts. The day demos hit building 28168 at 25 km/h and barrier 4702 at 26 km/h. Moving the brake onset 18 steps earlier still results in contact. At 45 steps earlier, both stop clear after 3.30 m and 1.02 m respectively. The original recording survives the comparison.
- Local verification passed 251 Node tests, including 40 free drive tests, 22 Python tests, 251 demo checks and the city repair consistency check. The separate city baseline stayed at 340 failed sections in 17,406,793 wheel probes, with zero new failures.
- Chrome exercised steering by keyboard and simulated touch, map search, directions, sharing, camera changes, impact replay, braking variants, recovery and local JSON export. WebGL at 1280 and 390 px and the 320 px 2D fallback passed. The previous wheel-gap drive also passed at 1366, 360 and 320 px. Physical phone performance and the target game vehicle are unverified.
- Next comparison: measure straight braking and one steering change at matched speeds in the target game. Compare positions, heading, steering angle and per-wheel contact against a fixed time base. Free drive uses a planar model with tyre forces and sprung body motion. The existing wheel-gap experiment remains separate.

## Fahrwelt · 27 December 2026

- [3D drive](./FAHRWELT.md) on 1,105 m of Westkotter Straße with seven mapped junction locations. At 70.34 m in the dry test the front right misses. On the closed surface the same pose produces four hits. The 90 Hz test stopped at the same tick with four different display rates. Chrome repeated the switch in WebGL at 1366 and 360 px and in the 2D view at 320 px. A fresh closed run passed 90 m in all three views.
- [Bachstraße](./NAHTFAHRT.md) passes 12 of 12 drives after the change, up from zero. All 12 additional suspension runs pass. The exported mesh was read back before writing the paired wheel data.
- [Hipkendahl](./FAHRWERK.md) samples 21 lateral positions for four profiles, 10,416 wheel probes. The full drive is a separate experiment. It does not extrapolate the first 250 ms.
- [City repair](./STADTWERK.md) tried 1,360 variants across all 340 failing sections, including 273 outside the old catalogue. 42 proposals survived, including two of the first 20 height cases. No proposed change was applied to the city. The ten selected routes recorded 18 clean runs, 18 warnings and 84 failures.
- Verification with Node 24 and Python 3.12 passed 211 Node tests, 22 Python tests, 251 demo checks and both city reports. See [local checks](./README.md) and the [browser procedure](./FAHRWELT.md). The controlled gap and assisted driving are model tests. Next, record the same start on both Hipkendahl surfaces with the [game vehicle](./SPIELAUTO.md).

## Wheel recordings, city changes and junctions

- In the [vehicle comparison](./SPIELAUTO.md), local JSON recordings stay separate for the two surfaces. The 60 Hz control differs from the 120 Hz reference on 3 of 64 wheel samples. The exported Hipkendahl package reproduced both 120 Hz series in Chrome with zero disagreements after allowing for machine rounding of the heading. The model hits 67 of 124 wheel samples before and 99 after at the same initial pose.
- The [city check](./STADTCHECK.md) found 340 failing sections in 123 of the 211 populated cells. Replaying all 17,406,793 wheel samples matched the saved reference. A changed fixture exposed two new failures, one cleared, one shifted and one removed. The workflow compares the previous Git revision and checks whether the committed snapshot is current.
- The [junction check](./KNOTENCHECK.md) covered 30 paths across five junctions on way 92881194. At node 26889 one edge of A to C has an uncovered length of 1.308 m. The model does not check turn restrictions.
- The [vehicle batch](./FAHRZEUGTEST.md) evaluated 1,344 proposals across 169 sections at a dry target speed of 30 km/h. Of the 169, 16 passed, 7 need review, 143 had only rejected proposals and 3 had none. The four chassis are tested locally for 250 ms. They also sample the recorded approach. The improved approach gives the sports car 115 contacts out of 124 on Hipkendahl.
- 189 Node tests, 22 Python tests and 251 demo checks passed. Chrome checked the street selection, both starting modes, invalid recording rejection, downloads, control run and per-wheel navigation at 320–1440 px in both colour schemes. The layout checks use browser viewports.

Next, run both plans with a vehicle in a permitted isolated game scene and compare position drift before interpreting wheel differences. No game code or measurements are included.

## Earlier area scan and independent vehicle test

The [area workflow](./GEBIET.md) passed the browser, worker and command-line comparison. The [full run](./README.md#pick-the-next-street-to-test) at a target of 30 km/h in dry conditions made 17,406,793 wheel checks over 17,442 sections. Of these, 16,055 passed, 1,047 produced warnings and 340 failed. The first 100 around Hipkendahl returned 90 / 7 / 3. These are findings in a generated model, with the original 6 m width and one direction per section.

In the [independent Cannon experiment](./PHYSIK.md) the two driving lines start 1.61 m apart. Hipkendahl had 67 of 124 ray hits on the original and 124 on the proposed surface. Holding the original pose, speed and steering fixed reduced the revised result to 99 hits and initially left two wheels without contact. The geometry change alone did not remove the fault on that line. A second world rebuilt from the [diagnostic meshes](./RADFLAECHE.md) reproduced the contact series. A shifted mesh, missing surface, mismatched start mode and inconsistent plan were detected.

Local checks passed with 161 Node tests, 22 Python tests and 251 demo checks. Chrome verified the wheel replay, both start modes, JSON downloads, external measurement import, mismatch navigation and the return to another selected street. The physics page was checked at 320, 390, 768, 1366 and 1440 pixels. These are desktop browser viewports.

Next, cast the same segments against an independently loaded game road and drive both lines in the target vehicle. No target game scene or vehicle was available. The [existing driving model](#automatic-wheel-check) remains separate from the new short Cannon test.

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
