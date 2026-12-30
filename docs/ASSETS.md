# Asset rules

All models are built by Python scripts in `blender/` and exported to `public/models/*.glb`. No downloaded models, no real brands, badges or logos.

## Axes and units
- Metres. In Blender the vehicle's **front points to +Y**, its right side is +X, up is +Z, and the ground is Z = 0. The origin is on the ground, halfway between the axles.
- Exported with Y up this becomes three.js: **front -Z, right +X, up +Y**.
- Apply all transforms and modifiers. Export normals; no cameras, lights or animations. Triangulate on export.

## Running Blender
`"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python blender/<script>.py -- <args>`

`blender/review.py` renders any GLB in the standard studio:
`... --python blender/review.py -- public/models/cars/miraz.glb shots/miraz.png` (six views on one sheet). LOOK at the sheet with the Read tool after every change.

## Player cars: `public/models/cars/<id>.glb`
Budget: 40-90k triangles and at most 1.5 MB each, after `npx gltf-transform` quantise.

Nodes (exact names; separate mesh objects, so that the game can hide or swap them):

| Node | What |
|---|---|
| `body_front` | hood, front wings, front bumper, grille, headlight units: everything ahead of the windscreen base. This is all the driver sees from the cockpit camera |
| `body_rear` | doors, roof, pillars, rear wings, rear bumper, tail light units, mirrors, sills |
| `glass` | windscreen, side and rear windows |
| `cabin` | simple interior seen through the glass: seats, dashboard, wheel (steering wheel on the RIGHT) |
| `kit_street`, `kit_track`, `kit_wide` | add-on body kits: splitter, skirts, diffuser, canards; `kit_wide` adds bolt-on arches. Hidden by default in game |
| `spoiler_lip`, `spoiler_duck`, `spoiler_gt`, `spoiler_swan` | rear wings fitted to this body |
| `hood_vent` | bonnet vents or scoop, laid over the stock bonnet |
| `roof_box` | roof box with bars (wagon, SUV, hatch only) |

Empties (exact names): `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR` (hub centres), `head_L`, `head_R`, `tail_L`, `tail_R` (light centres), `exhaust_1`..`exhaust_4`, `cam_hood` (just above the bonnet), `cam_cockpit` (the driver's eye, right-hand seat), `plate_F`, `plate_R`.
Put these custom properties on the `body_rear` object (exported as extras): `wheelRadiusF`, `wheelRadiusR`, `wheelWidthF`, `wheelWidthR`, `length`, `width`, `height`, `wheelbase`.
Wheels are NOT in the car file.

Material names (exact; the game replaces them by name with its own node materials):
`paint` (main body), `paint2` (roof and mirror caps, or the second tone), `trim` (black plastic), `carbon`, `chrome`, `grille`, `glass`, `glass_light` (light covers), `light_head`, `light_drl`, `light_tail`, `light_brake`, `light_reverse`, `light_ind_L`, `light_ind_R`, `rubber`, `interior`, `interior2`, `plate`, `metal` (exhaust tips), `gap` (panel gaps, near-black).
Give each a sensible Principled BSDF, so that the review studio looks right.

## Wheels: `public/models/wheels.glb`
Unit wheels: tyre outer radius 0.5 m, width 0.36 m, axle along X, the outer face at +X. Nodes `tire`, `disc`, `caliper`, and rims `rim_<id>` for: `split5`, `mesh`, `turbine`, `deep6`, `star`, `monoblock`, `wire`, `aero`, `retro8`, `forged10`.
Materials: `rubber`, `rim`, `rim_lip`, `disc`, `caliper`, `metal`.

## Traffic: `public/models/traffic.glb`
Nodes `<type>` and `<type>_lod` for: `sedan`, `hatch`, `suv`, `kei`, `van`, `taxi`, `truck` (box lorry), `semi` (tractor and trailer), `bus`. Wheels are part of the mesh. 4-9k triangles each; LOD 300-900.
Materials: `paint`, `trim`, `glass`, `light_head`, `light_tail`, `light_brake`, `light_ind_L`, `light_ind_R`, `rubber`, `metal`, `cargo`, `plate`.
