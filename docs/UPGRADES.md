# The ten visual upgrades

Where each one lives and what it costs. Measured on 30 December 2026 with `node tools/upgrades.mjs` (Ryzen 7 7800X3D, RTX 5070, 1920x1080, High, no frame limit). One thing is switched off at a time in the finished game, so this is the cost of each part, not a record of the day it was added. Short runs of 1.5 seconds: differences below about 10% are noise.

| Upgrade | Where |
|---|---|
| 1 Blender models | `blender/`: 35 cars, wheels, cockpit, traffic, all built by scripts (`blender/build_all.sh`) |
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
