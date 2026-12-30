# The region: free roam (map id `region`)

One continuous world in the same coordinates as NIGHT LOOP (x east, z south, y up; the loop is centred on the origin, deck at y = 0, city ground at y = -9).
The region lies WEST of the loop: terrain x -7600..-300, z -3600..3200, sea and lake level y = -11, sea to the north (z < -2650).
Files: `src/world/region/net.ts` (pure data: roads, heights, places, queries; no three.js, tested in `tests/region.test.ts`), `terrain.ts` (ground, water, far mountains),
`roads.ts` (asphalt ribbons, rails, posts, wires), `flora.ts` (trees, grass, rocks), `town.ts` (Kitami town, houses, vending machines), `places.ts` (cars for sale, badges, photo spots), `index.ts` (puts them together as a WorldPart),
`src/sim/roam.ts` (RoamSession: free driving in world space, two-way traffic, scoring), `src/ui/mapscreen.tsx` (big map, fast travel), overlay `lot` (buy a car you found).

## Decisions
- `Route` also describes open roads with height (`def.line`, `route.height(s)`, `route.closed`). Every region road is a Route, so light field, minimap, asphalt maths and scoring work on it. Light field uses the road you are on (`Frame.route/s/d`), with `field.power` 0 where a road has no lamps and `field.base` = road height.
- The loop parts (road, structures, city) keep streaming by the loop position: `Frame.loop = { s, dist }`, visible both ways, hidden when dist > 1500.
- Loop route `region` has `exits`: stretches of the left barrier that are open. `structures` leaves out barrier, posts and noise walls there and `city` leaves out houses. Ramps start in lane 0 and leave to the left (outside).
- Car: `Car.stepFree` in world space (x, y, z, heading), same drivetrain as on the loop. Ground = `net.ground(x, z, y)`. Walls = line segments in a hash (`net.walls`), trees and poles = circles.
- Near misses, contact and combo are worked out in world space between car boxes; banking works like free drive. On the loop the normal `Traffic` runs; on region roads and in town a two-way traffic of its own.
- Region time of day: setting `regionTime` = morning | day | sunset | night. Day light: sun as the directional light with cascaded shadows, sky from code, Poly Haven HDRI from @pmndrs/assets for reflections. `uDay` 0..1 dims lamps, windows and signs.
- Things to do: 8 lots with a car FOR SALE (new car every day, 20 to 40% under list price), 4 hidden treasure cars (kept in `save.found`), 6 photo spots, 6 speed cameras, 1 hill climb. Key X / tap = interact. Key N or the round map = big map. Key R = back on the road.
- Everything invented: place names Kitami, Kuromine, Shirase; no real makers, no festival names.
