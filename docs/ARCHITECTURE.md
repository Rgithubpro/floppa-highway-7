# Floppa Highway 7: how it is built, and the rules for working on it

A browser game: thread through night traffic on a wet Tokyo-style ring expressway, build near-miss combos, tune 24 cars.
three.js 0.188 (`WebGPURenderer` + TSL node materials, automatic WebGL 2 fallback), Vite, TypeScript, Preact + signals.
The full wish list is `CLAUDE.md` (sections 2 to 5). This file says how we do it here. Where they differ, this file wins.

## What it must look and feel like
**One sentence: two in the morning, the rain stopped ten minutes ago, and the whole city is lying upside down on the asphalt.**
The bar is a modern console racing game, not a web demo. Photo-real materials and light, calm and natural colour (no
oversaturated purple soup), deep but never crushed blacks, the road readable at all times. Light comes from things you can
see: lamps, windows, signs, headlights. Wet asphalt is the star: long, blurred, vertical reflections, stronger at low angles.

| Road "NIGHT LOOP" (5 lanes) | mood |
|---|---|
| HARBOUR EXPRESSWAY, viaduct | orange sodium lamps, container cranes with red beacons, tank farms, dark water, ships |
| LANTERN HEIGHTS, viaduct | warm lamps, low houses and flats at roof level, lit windows, rows of paper lanterns, a train line alongside |
| KUROGANE TUNNEL | tiled walls, two rows of warm ceiling lights, jet fans, green exit signs, emergency phones |
| NEON DISTRICT, viaduct | white LED lamps, stacked vertical neon signs, giant video billboards, roofs with water tanks |
| OLD TOWN CUT, trench | stone retaining walls, overpasses, trees and ivy hanging over, wires, warm lamps |
| SKYLINE BEND, viaduct | glass towers, office floors, red aviation lights blinking slowly, a big lit tower as landmark |

| Road "BAYSIDE LINE" (3 lanes) | mood |
|---|---|
| BATTERY QUAY / FERRIS MILE, at ground level | waterfront, palms and railings, moored boats, a big slowly changing ferris wheel, hotels |
| SUSPENSION BRIDGE | lit cables and towers, open black water, skyline on the horizon |
| CONTAINER ISLAND, viaduct | stacks of containers, floodlights |
| SEABED TUNNEL | white panels, blue accent lights |

Everything is invented: no real brands, makers, logos, game names or real advertising anywhere, also not as a joke spelling.
Signs may use real Japanese words (exit 出口, tunnel トンネル, keep distance 車間注意) but invented place names. All text on
signs is baked into textures on this machine, never drawn live with a font the player may not have.

## World rules
- Metres; y up. Heading 0 looks along -Z and grows clockwise: forward = (sin h, 0, -cos h), right = (cos h, 0, sin h), `rotation.y = -h`.
- Road space: `s` metres along the centre line (keeps growing; the loop has `route.length`), `d` metres to the right. `src/world/route.ts` converts. The road is a closed loop, **flat at y = 0** and never moves: fixed world coordinates, no floating origin.
- Traffic keeps LEFT. Our carriageway: |d| < `route.wall`. Barrier face at ±`wall`. Median from `wall` to `wall + median`. The oncoming carriageway is centred on `route.oncoming` and comes towards us. Lane 0 is the leftmost, slowest lane. The driver sits on the right.
- Same place, same look: use `hash01(...)` with whole-number positions, never `Math.random()`, for anything placed in the world.
- Things stream by position on the loop: keep what lies from about 80 m behind to `engine.preset.drawDistance` ahead (more for big, far things). Reuse instances and buffers; no allocation per frame, no shader compile while driving. The loop closes: use `route.length` and test at the seam (s = 0).
- `src/engine/lightField.ts` lights every lit material with all lamps, through one light in the scene. The visible posts and fixtures must stand exactly where its header says. Do not add extra lights to the scene without need: each one costs every pixel. Emissive surfaces plus bloom do the rest. HDR values: lit window 0.5 to 2, sign 2 to 6, lamp head about 25, headlight 30+, brake light 6. Bloom starts at 1.
- Shared shader values: `src/engine/uniforms.ts`. The per-frame facts: `Frame` in `src/engine/frame.ts`.
- `DETAIL_LAYER`: small things that the road mirror and the car mirrors may skip.

## Budgets on HIGH at 1920x1080, whole drive scene including the road mirror pass
Under 400 draw calls and 3.5 million triangles. On this machine (RTX 5070) at least 140 FPS, so that ordinary gaming laptops hold 60.
Rough shares in draw calls, main + mirror: road 15, structures 60, city 100, traffic 60, own car 50, cockpit 45, effects 20.
Instancing or merged geometry for everything repeated. Textures: power of two, mipmaps, anisotropy at the maximum on ground and walls; GPU memory under 900 MB in all; downloads under 45 MB in all. The four presets (`PRESETS` in engine.ts) must make a real difference; LOW must be playable on an integrated GPU.
Works on both backends. Test WebGL too (`--webgl`): no compute shaders, no storage buffers, at most 16 textures per material.

## Who owns what
Only change files you own. If you need something from another module, use its public interface; if that is not enough, make the smallest
possible, backwards-compatible addition to it (re-read the file right before editing, use the Edit tool, never overwrite it) and mention it in your report.
| Module | Files |
|---|---|
| picture | `src/engine/engine.ts`, `src/engine/post/` |
| light, sky, weather, road surface | `src/engine/lightField.ts`, `src/engine/uniforms.ts`, `src/world/sky/`, `src/world/road/` |
| structures | `src/world/structures/` |
| city | `src/world/city/` |
| player car | `src/vehicles/` except the cockpit |
| cockpit | `src/vehicles/cockpit*` |
| traffic | `src/traffic/` |
| garage hall | `src/world/garage*` |
| sound | `src/audio/` |
| screens | `src/ui/` (split by file, see your task) |
| online | `src/net/`, `server/` |
| feel and game loop | `src/game/`, `src/sim/` |
Shared, change with care: `src/core/`, `src/data/`, `src/meta/`, `src/world/route.ts`, `src/world/part.ts`, `src/main.ts`, `docs/`.
Models come from Blender (`docs/ASSETS.md`, `docs/ROSTER.md`, `docs/CARLIB.md`, `docs/COCKPIT.md`); that crew owns `blender/` and `public/models/{cars,cockpit.glb,wheels.glb,traffic.glb}` and is still at work: files may appear or improve while you build, so code against the contract and fall back quietly when a file or a node is missing.
You may write your own Blender scripts as `blender/<your module>_*.py` with output to `public/models/<your module>*.glb`. Blender: `"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python script.py -- args`.
Textures you bake: a script in `tools/`, output in `public/textures/<module>/` as .webp or .png.

## Working in one shared folder
- Everybody works in the same folder at the same time. **Never** run git commands that change anything, never delete or reset files you did not make, never stop processes you did not start. The lead commits.
- Save files only in a state that compiles. For big rewrites: write the new files next to the old ones, then switch over in one edit.
- If the game fails because of somebody else's file, wait a minute and try again; do not repair it.
- The dev server runs at http://localhost:5173 without hot reload. Don't start another one.
- Type-check: `npx tsc --noEmit`, and look only at errors in your files. Unit tests: `npx vitest run`.
- **Look at your work.** `node tools/shot.mjs name="go=drive&view=chase&auto&s=2400&speed=60"` makes `shots/name.png` in a few seconds; read its header for all options (free camera, series, --perf, --webgl, --eval, --mobile). Pass several shots in one command; they run side by side. `python.exe tools/sheet.py out.jpg a.png b.png` puts pictures on one sheet. Prefix your shot names with your module name. Then open the picture with the Read tool and judge it like a strict art director who has the reference next to them.
- `--perf` waits until no other test runs and blocks everybody meanwhile, so use it sparingly. Others also use the graphics card (Blender), so compare against a run without your part from the same minute.
- Assets: generate them (code, Blender, baked canvas). Nothing may be downloaded, except that npm packages already in `package.json` may be used (`@pmndrs/assets` holds small CC0 HDRIs from Poly Haven).

## Code
TypeScript, strict, compact and readable. Comments only for what the code can't say, in plain words. No TODOs, stubs, placeholder texts or dead code in what you hand over.
User-facing text: short, plain English, sentence case except for labels that are capitals by design; no jargon.
Everything that moves or flashes respects `settings.reducedMotion`; no fast flashing anywhere.
