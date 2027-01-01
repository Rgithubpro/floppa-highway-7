# Asset rules

All models are built by Python scripts in `blender/` and exported to `public/models/*.glb`. No downloaded models, no real brands, badges or logos.

## Axes and units
- Metres. In Blender the vehicle's **front points to +Y**, its right side is +X, up is +Z, and the ground is Z = 0. The origin is on the ground, halfway between the axles.
- Exported with Y up this becomes three.js: **front -Z, right +X, up +Y**.
- Apply all transforms and modifiers. Export normals; no cameras, lights or animations. Triangulate on export.

## Running the scripts
`sh blender/build_all.sh` rebuilds everything and compresses it. One car: `python blender/cars/build.py <id>` with the Python that comes with Blender (only numpy is needed), then `node tools/pack.mjs cars/<id>`. Wheels, cockpit, lorries and bus are Blender scripts: `blender -b --factory-startup --python blender/<script>.py`.

LOOK at the result after every change:
- `blender -b --factory-startup --python blender/cars/preview.py -- out.jpg --views f34,r34,nose public/models/cars/miraz.glb` gives studio pictures;
- `node tools/cars.mjs out.jpg miraz,kite front,rear '{"kit":"wide"}'` gives pictures from the garage of the game itself (needs `npm run dev`).

## How a car is made (`blender/cars/`)
Every car is drawn on its own in `specs.py`; no two cars share a body.
1. `kit.py`, `Body`: design lines (side view, top view, front and rear, belt, roof) become one smooth solid, with a separate cabin on top, wheel arches, creases and scoops.
2. `kit.py`, `Shell`: that solid becomes a mesh. Windows, lamps, grilles, panels and the black underside are cut out of it exactly along drawn outlines, so nothing lies on top of the paint.
3. `parts.py`: rounded edges, lamp units, grilles, gaps, mirrors, handles, wipers, pipes, diffuser, interior, all placed on the surface.
4. `simplify.mjs` thins the calm areas; edges and highlights stay.

## Player cars: `public/models/cars/<id>.glb`
70-120k triangles and about 1.4 MB each, after `tools/pack.mjs`.

Nodes (exact names; separate mesh objects, so that the game can hide or swap them):

| Node | What |
|---|---|
| `body_front` | hood, front wings, front bumper, grille, headlight units: everything ahead of the windscreen base. This is all the driver sees from the cockpit camera |
| `body_rear` | doors, roof, pillars, rear wings, rear bumper, tail light units, mirrors, sills |
| `glass` | windscreen, side and rear windows |
| `cabin` | simple interior seen through the glass: seats, dashboard, wheel (steering wheel on the RIGHT) |

Body kits, wings, pipes, bonnet vents and the roof box are not in the file: `src/vehicles/bodyParts.ts` measures the body and makes them to fit, so every part fits every car.

Empties (exact names): `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR` (hub centres), `head_L`, `head_R`, `tail_L`, `tail_R` (light centres), `exhaust_1`..`exhaust_4`, `cam_hood` (just above the bonnet), `cam_cockpit` (the driver's eye, right-hand seat), `plate_F`, `plate_R`.
Put these custom properties on the `body_rear` object (exported as extras): `wheelRadiusF`, `wheelRadiusR`, `wheelWidthF`, `wheelWidthR`, `length`, `width`, `height`, `wheelbase`, `front`, `rear` (how far the nose and the tail are from the middle).
Wheels are NOT in the car file.

Material names (exact; the game replaces them by name with its own node materials):
`paint` (main body), `paint2` (roof and mirror caps, or the second tone), `trim` (black plastic), `carbon`, `chrome`, `grille`, `glass`, `glass_light` (light covers), `light_head`, `light_drl`, `light_tail`, `light_brake`, `light_reverse`, `light_ind_L`, `light_ind_R`, `rubber`, `interior`, `interior2`, `plate`, `metal` (exhaust tips), `gap` (panel gaps, near-black).
Give each a sensible Principled BSDF, so that the review studio looks right.

## Wheels: `public/models/wheels.glb`
Unit wheels: tyre outer radius 0.5 m, width 0.36 m, axle along X, the outer face at +X. Nodes `tire`, `disc`, `caliper`, and rims `rim_<id>` for: `split5`, `mesh`, `turbine`, `deep6`, `star`, `monoblock`, `wire`, `aero`, `retro8`, `forged10`.
Materials: `rubber`, `rim`, `rim_lip`, `disc`, `caliper`, `metal`.

## Traffic: `public/models/traffic.glb` and `heavy.glb`
Nodes `<type>` and `<type>_lod`; wheels are part of the mesh.
- `traffic.glb`, from `blender/cars/traffic.py`: `sedan`, `sedan2`, `hatch`, `hatch2`, `suv`, `suv2`, `kei`, `van`, `taxi`. Made from the player's cars, brought to the size in `src/sim/traffic.ts`. 8-15k triangles close by, 1.5-2.5k far away. A `2` is a second look for the same kind; the game picks one per car.
- `heavy.glb`, from `blender/heavy.py`: `truck` (box lorry), `semi` (tractor and trailer), `bus`.

Materials: the names above, plus `light_sign` and `white`.
