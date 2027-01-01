# The ten visual upgrades

Where each one lives and what it costs. Measured on 30 December 2026 with `node tools/upgrades.mjs` (Ryzen 7 7800X3D, RTX 5070, 1920x1080, High, no frame limit). One thing is switched off at a time in the finished game, so this is the cost of each part, not a record of the day it was added. Short runs of 1.5 seconds: differences below about 10% are noise.

| Upgrade | Where |
|---|---|
| 1 Blender models | `blender/`: 40 cars, each drawn on its own (new from scratch on 1 January 2027), wheels, cockpit, traffic, all built by scripts (`blender/build_all.sh`) |
| 2 PBR materials | `src/vehicles/modelKit.ts` (paint with a clear layer, glass, metal, rubber), `src/world/kit.ts` |
| 3 Instancing | `src/traffic/trafficView.ts`, `src/world/region/flora.ts`, `src/world/structures/` |
| 4 Normal maps | made in code: `src/world/road/index.ts` (asphalt), `src/world/region/roads.ts`, `terrain.ts` |
| 5 HDRI sky | Poly Haven photos (CC0): `src/world/photo.ts`, `src/world/sky/`, `src/world/region/sky.ts` |
| 6 Soft shadows | `src/world/sky/index.ts`, `src/world/region/sky.ts`; dark spots under the cars in `trafficView.ts` and `carModel.ts` |
| 7 Bloom | `src/engine/engine.ts`, only above a high threshold |
| 8 Reflections | mirrored picture of the wet road in `src/world/road/index.ts`, garage floor in `src/world/garage.ts` |
| 9 Volumetric light | light cones of lamps and headlights: `src/world/structures/index.ts`, `src/vehicles/carModel.ts` |
| 10 Motion blur | `src/engine/engine.ts` (`motion`), can be turned off in the settings |

```
Night Loop, neon: 23 instanced kinds with 1586 copies, 419 single meshes, 38 materials, 1 with their own surface relief
  everything on (High)                500 fps   1% low  208   2.00 ms   154 draw calls
  5 sky light and reflections off     473 fps   1% low   57   2.11 ms   163 draw calls
  6 shadows not redrawn               532 fps   1% low  212   1.88 ms   147 draw calls
  7 bloom off                         649 fps   1% low  377   1.54 ms   153 draw calls
  10 motion blur off                  470 fps   1% low  127   2.13 ms   173 draw calls
  quality Medium                      474 fps   1% low  243   2.11 ms   166 draw calls
  quality Low                         459 fps   1% low  162   2.18 ms   165 draw calls
  quality Ultra                       294 fps   1% low  122   3.40 ms   189 draw calls

Kitami, town: 28 instanced kinds with 26262 copies, 1667 single meshes, 54 materials, 13 with their own surface relief
  everything on (High)                297 fps   1% low  242   3.36 ms   272 draw calls
  5 sky light and reflections off     326 fps   1% low  118   3.07 ms   269 draw calls
  6 shadows not redrawn               332 fps   1% low  203   3.01 ms   261 draw calls
  7 bloom off                         336 fps   1% low  276   2.98 ms   246 draw calls
  10 motion blur off                  320 fps   1% low  201   3.13 ms   258 draw calls
  quality Medium                      323 fps   1% low  230   3.10 ms   258 draw calls
  quality Low                         322 fps   1% low  185   3.11 ms   246 draw calls
  quality Ultra                       295 fps   1% low  155   3.39 ms   245 draw calls
```

# Feedback round, 1 January 2027

Every point of the feedback stands in `docs/CHECKLIST.md`, with what is still open. Backup from before this round: git tag `before-feedback-2027-01-01`.

## Speed, before and after

Same PC (Ryzen 7 7800X3D, RTX 5070), 1920x1080, High, no frame limit. `1% low` = the slowest one percent of the frames.

| Place | 30 Dec | 1 Jan, old cars | 1 Jan, new cars and traffic |
|---|---|---|---|
| Night Loop, rain | 500 fps, 1% low 208, 154 draw calls | 456 fps, 1% low 250, 176 draw calls, 1.40 M triangles | 417 fps, 1% low 233, worst 11 ms, 211 draw calls, 1.64 M triangles |
| Kitami town, night | 297 fps, 1% low 242, 272 draw calls | 251 fps, 1% low 208, 373 draw calls, 5.47 M triangles | 281 fps, 1% low 227, worst 4.9 ms, 328 draw calls, 4.45 M triangles |
| Kuromine Pass, day | not measured | 251 fps, 1% low 204, 346 draw calls, 3.35 M triangles | 302 fps, 1% low 256, worst 11 ms, 290 draw calls, 2.96 M triangles |
| Bayside Line, dusk | not measured | 459 fps, 1% low 233, 166 draw calls, 1.43 M triangles | 428 fps, 1% low 238, worst 8.3 ms, 199 draw calls, 1.66 M triangles |

The very first drive after a new build had one stop of 0.37 s on the Night Loop; it did not come back in later runs. Choosing another car in the garage costs 20 to 42 ms in one frame (17 to 59 ms before it was put together in slices).

A car that appears at a meet used to cost 40 to 47 ms in one frame. Cars of the same model now share their parts and are put together over several frames: 24 to 30 ms.

## Bugs found and fixed on the way

- Our own car and all traffic were never smoothed while moving, so seams and lights looked dotted and jagged at speed. three.js compared them with a world that stands still; `src/engine/engine.ts` now also compares with where they were.
- Indicators of other cars blinked but lit nothing; they now throw amber light on the road and the barrier.
- Two cars could drift through each other at very high speed; contact is now solved per pair, up to 325 mph (`tests/hard.test.ts`).
- Local cars only braked in the middle of a hairpin; they now look ahead and brake before it, with their lights on.
- The moon in the sky photo had a broken blue corner; the moon is now drawn.
- Headlights turned a white truck into a glowing blob; the sun did the same on a rear window.
- A flat green plate stood above every mountain tunnel; it now has the rock, grass and snow of the mountain.
- The wet highway showed a waffle pattern; the rain now makes real rings.
- The harbour ground stuck out of the road; a pole and houses stood in car parks.
- Messages covered the map filters and the name of a car for sale; the FOR SALE board read mirrored from behind.

## Known and still open

- The older renderer (WebGL: older browsers, and every address that is not https or localhost) can stop for 0.2 to 0.7 seconds when a view is shown for the first time in the mountains. After that it runs at a steady 60. WebGPU does not have this.
- Not tried on a real iPhone or Android phone, only at phone sizes with touch in Chrome.

## Checks

| Command | What it proves |
|---|---|
| `npm test` | 67 tests: driving, traffic, contact, region roads, money and saves, the hard cases |
| `node tools/buttons.mjs` | every part in the garage on four screen sizes: 200 views, nothing hidden or off the screen |
| `node tools/features.mjs` | test car (310 mph), map filters and travel, car for sale, five picture presets, logo |
| `node tools/sounds.mjs` | all 8 engines and 6 exhausts through the REV button, with their loudness |
| `node tools/modes.mjs` | ranked, daily, duel, Bayside Line, and what they pay |
| `node tools/net.mjs` | two players, same traffic, pay saved after leaving and after closing the page |
| `node tools/stalls.mjs` | hiccups, also with `--webgl` and `--phone` |
| `node tools/upgrades.mjs` | cost of each visual upgrade |
