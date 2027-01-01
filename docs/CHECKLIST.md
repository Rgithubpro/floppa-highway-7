# Checklist: feedback of 1 January 2027

Every point of the feedback, with double points merged. `[x]` = built and looked at or tested, `[~]` = partly (says what is missing), `[ ]` = open.
Report at the end: FPS, 1% lows, frame time, draw calls before and after; list of changed files; commands run; bugs found while testing; what is left for the player to check.

## A. Bugs
- [x] A1 Nitro must make the car faster: one `nitroActive` state, fuel drains, not blocked in test drive or by pause; real force in the fixed step, soft cap +15-25% above top speed, works in top gear, not eaten by drag or clamp; flames, FOV, sound and gauge follow the real state; speed before/during/after logged in dev telemetry.
- [x] A2 Hitboxes: oriented boxes from the real body, 92-95% of length and of the width without mirrors; no mirrors, no wings; underside above the ground; separate wider near-miss zone; wireframe toggle in dev mode; weave at 120-200 mph without phantom hits.
- [x] A3 Crashes: fixed step 1/120 s, frame dt clamp 0.05; above 45 m/s substeps = min(8, max(1, ceil(speed*dt/0.45))); swept box test, advance to toi - 0.002. At 220+ mph substeps >= 3 and no tunnelling.
- [x] A4 Deflection by glanceFactor = 1 - |dot(forward, -normal)|: side-swipe > 0.55 keeps 82-96% speed, small yaw, sparks and scrape; 0.20-0.55 pushes the other car forward, keeps 55-80%; head-on < 0.20 restitution 0.08-0.15, speed never below 0, other car pushed aside; separation only in XZ.
- [x] A5 Motion blur: 0 below 80-90 mph, smoothstep to 220+, at most 30-40% of today's strength, only near the outer edges, HUD never blurred; setting Off / Low / Medium / High, default Low.
- [x] A6 Prices above cars on the map come from the one car list, right car id, thousands separators, OWNED when owned, special cars show their badge like in the shop.
- [x] A7 Money in multiplayer saved at once at the end, on exit, disconnect and checkpoints, with a transaction id; toast PREVIOUS -> +EARNED -> NEW, SAVED.
- [x] A8 Shop panel follows every click on every tab (was stuck on MOCHI 660).

## B. Driving
- [x] B1 Steering quick at 120-200+ mph, no hard lock clamp, less input lag and dead zone (keys, pad, touch), smooth self-centring.
- [x] B2 Settings > Controls: steering assist / counter-steer (on by default), sensitivity, turn-in smoothing, ABS, TCS, reset to easy.
- [x] B3 Weight transfer: dive, squat, roll; suspension over expansion joints; wet grip lower, slides gently instead of spinning.
- [x] B4 Camera: order physics -> interpolate -> camera; quaternions, horizon roll max 6 degrees; heading held between -1.5 and +1.5 m/s; looks back only after 0.35 s below -2.2 m/s; 20-35% towards the slide in hairpins; spring arm with radius 0.35 from 1.35 m above the car, in at 0.65, out at 0.08; never below ground + 0.55 m.
- [x] B5 Surface per wheel with 80-140 ms blending: dry asphalt 1.00/0.012/0.05, wet 0.80/0.015/0.05, gutter 0.92/0.018/0.18, gravel 0.68/0.042/0.45, dirt 0.60/0.055/0.55, grass 0.48/0.085/0.70 (grip/drag/bump); dust, stones, grass specks; sound by number of wheels.

## C. Screen while driving, phone, logo
- [x] C1 Bottom left round map (arrow, N, roads, traffic, places, dealers, FOR SALE); bottom right speed (MPH/KMH), amber gear, rev and nitro arc; top left SCORE + BEST; top right TIME + PAUSE.
- [x] C2 Callouts in one compact strip at the top centre, never on the road, `pointer-events: none`, also on phones upright and sideways (<= 900 px or touch).
- [~] C3 iPhone: viewport without zoom, `viewport-fit=cover`; touch-action, user-select, touch-callout, tap-highlight off; touchstart/move/end and gesture events prevented while driving; pointer events with capture, several fingers at once, no stuck buttons. **Open: built and tested with phone sizes and touch events in Chrome, not yet on a real iPhone**
- [x] C4 No emoji on the controls: own white line icons in dark glass buttons, amber/cyan glow when pressed; pedals bottom right, steering bottom left, nitro above gas; safe-area insets.
- [x] C5 New logo everywhere (top bar, favicon, loading screen, garage sign, plates): speed lines / two curved lanes / rev arc with FH7, readable at 16 px, nothing that looks like a pistol.
- [x] C6 "Look at this car" becomes a small pill at the bottom above the HUD or above the car, icon + key ("[E] Inspect"), never over the tail lights; no raw names like "lot2" (Haruna Car Meet, Sakura Ridge Overlook).

## D. Shop, garage, customise, pass
- [x] D1 Shop in the top bar opens the showroom with Limited Cars active at once. Tabs: Limited Cars, Cars, Builds & Packs, Parts, Custom Order.
- [x] D2 No Shop / Limited / Buy More button inside the garage screen; only owned cars, upgrades, customise.
- [x] D3 One `selectedItem` drives title, class, story line, power, 0-100, top speed, torque, weight, drivetrain, green/red difference bars, price, rarity, countdown, stock, and the button (Buy -> Owned, equip in garage).
- [x] D4 Showroom looks different from the garage: dark charcoal/warm brown studio, soft strip boxes, satin floor (roughness 0.28-0.38) with a soft reflection, dark contact shadow under 4 tyres, slow turntable, no blown-out bonnet.
- [x] D5 Showroom order from 500 CR up to the hypercars; line "<mph> mph | Turns better than your <car>"; DRIVE FOR IT; TEST DRIVE; strip with previous, active (amber line), next.
- [x] D6 Customise tabs Looks, Paint (Colour, Finish gloss/metallic/satin/matte/chrome, Livery, colour wheel), Wheels (rims, rim colour, width/stance, callipers), Body (Wing none/ducktail/GT/swan-neck, kit, hood, pipes, height slider, plate text), Lights (underglow, headlights, window tint, nitro flame, exhaust flame), Inside (camera moves into the cabin; leather black/tan/cream/red/blue/green, stitching, wheel, dials, ambient light), Sound (engine factory/boxer 4/rotary/turbo I6/V8/V10/V12/EV, exhaust stock/sport/race/pops, turbo; plays at once), Speed (engine, turbo, tyres, nitro with pips, "155 -> 158 mph", Try it, UPGRADE).
- [x] D7 Bottom bar: title, status line ("On your car" or difference + Try it), wide amber button or outlined DONE, strip of thumbnails.
- [x] D8 Pass: Season 1, First Light (Season 2 was taken out again on 1 January 2027: it had come in by accident); all tiers 1-30 clickable: car on the turntable, cosmetics tried on live; LOCKED / UNLOCKED / EQUIPPED and distance to go.

## E. Cars
- [x] E1 Roster with price and top speed: TORQUE V8 500/155, CINDER S 1,500/155, RIFT R 8,000/174, RHEIN GT 14,000/180, NOCTIS GT 22,000/180, CALYX S 32,000/190, TAIGA GT 45,000/190, KESTREL R 65,000/191, NOVA RS 90,000/184, STRADA V10 130,000/205, APEX GT 200,000/212, WEISS RS 290,000/184, AURELIA GT 400,000/217, SPECTRE X 600,000/261, VESPER R 750,000/265, CREW 900,000/270 (or ranked top 15), VOLTRIS B8 1,200,000/275 (or Discord boost).
  Looks: TORQUE gold muscle coupe, hood vent, three-bar lamps, black wheels. CINDER deep red, long hood, double-bubble roof. RIFT orange, dark roof, wide hex grille, red callipers. RHEIN green four-door, two tall kidney-like grilles, wide fenders, tan inside. NOCTIS cobalt two-door, tall twin grille. CALYX red four-door fastback, wide hex grille, two-tone wheels. TAIGA teal SUV, black vented hood, sharp bumper. KESTREL grey rear-engine coupe, oval lamps, wide haunches, silver wheels, red callipers. NOVA green mid-engine, triangular side intakes. STRADA lime, black side blades, low hex grille. APEX wine red, dark roof, deep eye sockets, door channels, bronze callipers. WEISS chalk white, swan-neck wing, vented hood and fenders, red wheels, yellow callipers. AURELIA copper wedge, Y lamps, rear wing. SPECTRE two-tone silver/navy, C-line at the side, horseshoe grille, four-square lamps, tan inside, blue callipers. VESPER red, dark roof, side ducts, thin lamps, silver five-spoke star wheels. CREW teal with lime stripe, teardrop cabin, open floor tunnels, black centre-lock wheels. VOLTRIS orange, very large wing, carbon splitter, wrap-around windscreen. Plus a compact four-door for the customise preview.
- [x] E2 Every car: crisp creases and bevels, dark panel gaps, flush wheels (2-5 mm), dark wheel wells, recessed honeycomb grilles, splitter with end plates, hood vents, mirror stalks, wipers, hollow pipes, diffuser, plate lamp. On 1 January 2027 all 40 cars and the passenger cars in the traffic were made again from scratch, with a new builder (`docs/ASSETS.md`).
- [x] E3 Lamps: inner projector elements and thin day lights behind a clear cover; smoked tail lamps with 3D light bars and amber strips.
- [x] E4 Wheels: multi/Y/five-spoke with nuts or centre lock, rounded tyre shoulder (roughness 0.72-0.85), drilled or slotted discs, callipers that do not turn with the wheel.
- [x] E5 Glass shows seats, wheel and dashboard. Paint with flakes and clear coat (1.0 / 0.04-0.08). Carbon weave, satin trim.
- [x] E6 Archetypes also kept: widebody wagon (roof box, four oval pipes), 911-like, GT-R/Skyline-like with four round tail lamps, long-hood GT, wedges, M-like sedan, JDM, kei, hot hatch.
- [x] E7 DEV-00 / FH7 PROTOTYPE: only with `?dev=1` or Shift+F9; not in shop, limited, pass, boards or multiplayer pay; 1,800-2,400 hp, 320+ mph, stable, strong brakes, STOCK TEST / UNLIMITED, endless nitro switch; carbon black with grid lines, cyan/amber light bars, centre locks, DEV 00 plate, V10/V12 scream, blue/purple flames; keys for weather/time, teleport (highway, dealer, touge, skyline, coast), traffic 0/70/100%, free camera, FPS/draw calls/position; stable above 300 mph on highway and mountain.

## F. Highway and weather
- [x] F1 Weather while driving: dry, drizzle, heavy rain, clearing, crossfading. Slanted rain by speed, denser at the edges; mist at the horizon; spray behind the player and every car by speed and wetness.
- [x] F2 Cockpit: drops and streaks on the glass, working wipers (interval/continuous) with a clear wiped trail.
- [x] F3 Road: dark aggregate, lighter wheel ruts, tar cracks, expansion joints, worn paint, cat's eyes; puddles 0.05-0.14, damp shoulders 0.25-0.45, dry crown 0.65-0.85; reflections stretch at low angles, not one mirror.
- [x] F4 Jersey barriers, guard rails with posts and reflectors, truss gantries with readable signs, tunnel tiles and strip lights, far skyline and bridge, dark contact spots under all cars.
- [x] F5 Light beams from headlights and tunnel mouths with a switch; haze between blocks and over bridges; bloom only on lights.

## G. Mountain
- [x] G1 Much larger; main road 9.5-11.5 m wide; hundreds of metres of height: long climbs, stacked hairpins, S-curves, banked downhill, tunnels through rock, viaducts over valleys.
- [x] G2 Four connected routes with junctions, markings and signs, on both maps: Haruna/Akina touge pass (numbered hairpins, kerbs, drains, retaining walls, chevrons), Bandai-Azuma high-ridge skyline (long sight, guard rails, pull-outs), forest shrine and ginkgo road (narrow, torii, lanterns, falling leaves, gravel passing bays), coastal cliff and lakeside loop (sea walls, water, small bridges, down to the harbour).
- [x] G3 Three or more lookouts, mountain village and shrine clearing with timber houses, poles with sagging wires, vending machines, bus shelters, gravel loops.
- [x] G4 25-35% less traffic than the city road; kei cars, sedans, SUVs, vans; brake lights before hairpins; clear straights.
- [x] G5 Ground with 6 layers (forest soil, meadow, mossy rock, cliff with triplanar mapping, gravel, frost/snow), blended by height, slope and curve.
- [x] G6 Ground cover in 32-64 m cells: 0-25 m curved grass, ferns, stones, petals; 25-90 m tufts with dithered fade; 90 m+ matching ground colour. Wind from a moving gust field, darker and glossier in rain. Logs, boulders, flowers.
- [x] G7 Cedar, pine, broadleaf, cherry and ginkgo in clusters with different size, tilt and tint.
- [x] G8 Road edge in five steps: asphalt, worn line, gutter with grates, gravel, moss and grass. No hard seam.
- [x] G9 Far mountain rings with relief and snow, sea of clouds in the valleys, haze by distance, sun and moon shafts.
- [x] G10 Water: ripples in several directions, sky reflection, clear shallows to dark deep, foam at the shore, wet rock.

## H. City and places
- [x] H1 Dealer forecourt >= 45x30 m: glass front, lit bays with cars, paved, parking lines, sign, wet apron, way in.
- [x] H2 Car meet deck >= 60x45 m under a junction, flood lights, parked cars, soft music.
- [x] H3 Petrol station and corner shop: lit canopy, pumps, lanes, vending machines, bumpers.
- [x] H4 Harbour >= 80x60 m: cranes, sea wall, puddles, room to turn.
- [x] H5 No invisible walls beside shoulders and squares.
- [x] H6 Windows with depth and different rooms (amber, TV blue, curtains, dark), roof beacons with a slow pulse, crossings, traffic lights in step, steam from vents, wires, awnings.
- [x] H7 Roadside lots become car meets: 4-6 cars in bays (turned wheels, wings, colours, underglow), hero car FOR SALE with its price above the roof, middle lane free; weathered asphalt, lines, wheel stops, tyre marks, gravel edge; rail, kerb or stone wall at the cliff; light poles, tent, chairs, tyre stacks, cones, wooden map board, string lights.
- [x] H8 Vending machines rebuilt: lit recessed glass, rows of cans, coin slot, keys, glowing header, flap, feet, on a raised pad with awning and bin.
- [x] H9 Treasure cars and FOR SALE cars with "[E] Inspect". Large map with zoom, pan, filters, fast travel.
- [x] H10 City street lamps 5000-6000 K on main roads, 2200-2700 K in side streets; tunnel bands over bonnet and dashboard; lamps at hairpins; lights fade on at dusk.

## I. Picture
- [x] I1 Menu > Settings > Picture presets: Night Wet, Golden Hour, Blue Hour, Misty Morning, Clear Daylight.
- [x] I2 ACES with calibrated or automatic exposure: no white blobs on road or bonnet, detail in the dark.
- [x] I3 Bloom with a high threshold, only on lights. Soft shadows without flicker, dark spots under tyres, posts, trees, machines.
- [x] I4 Brake light glow on the wet road behind, indicators on barriers, dust in the beams, drifting mist.

## J. Sound
- [x] J1 Engines by layout (I3, I4, I6, flat-6, V8, V10, V12, rotary, EV, twin turbo) from revs, load and gear; shift pops, spool and flutter.
- [x] J2 Garage presets with a REV button: STOCK, SPORT, RACE, TURBO/ANTI-LAG, POPS & BANGS (in step with the flames).
- [x] J3 Near-miss whoosh by gap and speed, wet tyre hiss, tunnel reverb, scrape and dull hits.
- [x] J4 Surroundings by place: wind on ridges, insects at lake and shrine at night, waves at the coast, city hum.

## K. Checks
- [x] K1 Typecheck, build, unit tests. Browser at 1280x720, 390x844, 844x390: no page error, shader error or missing file.
- [x] K2 Shop, garage, customise, pass, dev mode, as in D and E7.
- [x] K3 220+ mph into traffic (side, rear, head-on); hairpins; reversing at walls; asphalt -> gravel -> grass; money after a reload.
- [~] K4 60+ FPS on High, smooth on phones, all presets. **Open: far above 60 on this PC, not measured on a real phone**

## Building notes for G and H (design, so that it stays one plan)
- Roads (`src/world/region/net.ts`, `lay(...)`): pass, skyline and coast get lane width 4.6 / 4.6 / 4.4 (about 10 m of asphalt), the shrine road 3.6. New roads, all joined to existing ones: `skyline` (from the pass near x -6660 z 200 over the western ridge x -7000..-7250 down to the coast road near x -6300 z -1800), `shrine` (from the pass near x -5480 z 1600 through the woods to the trail/coast side), `lake` (around the lake, from the pass near x -3820 z 2040 to x -3300 z 1250). Peaks about 1.35 times higher. Keep x >= -7300 and z <= 3000 (the edge of the world is at -7450 / 3120).
- Tunnels: where the land is much higher than the road, cut a narrow trench (no banks), cover it with a roof strip at the natural height, put a portal in front; section of kind 'tunnel' in the Route, so sound, light and rain follow by themselves. Walls along both sides in `plan.ts`.
- Viaducts: where the road is more than 9 m above the land, do not fill the land; draw a deck with pillars and rails.
- Hairpins: chevron boards on the outside, number plates, kerbs, drains with grates, retaining walls on the cut side.
- Places: real names for the lots, a dealer forecourt 45 x 30 m, a meet deck 60 x 45 m, a petrol station, a harbour yard 80 x 60 m, three lookouts, a village and a shrine clearing.
- Traffic in the region: `roam.ts` keeps 26 local cars; 18 on mountain roads.
