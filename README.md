# Floppa Highway 7

A night-highway driving game for the browser: thread through traffic, build combos, bank credits, build cars. All names, cars and signs are made up.

## Play

Play it in the browser: https://rgithubpro.github.io/floppa-highway-7/ (Chrome or Edge on a computer looks best). There, multiplayer goes straight from browser to browser: the player who opens the room is the host, and friends join with the four-letter code. The players' browsers find each other through the public PeerJS service, and players in a room can technically see each other's IP address.

Or run it yourself:

```
npm install
npm run dev
```

Open http://localhost:5173. For multiplayer on your own network, use the built game with its server instead:

```
npm run build
npm start
```

Open http://localhost:8787 and give friends on the same network your computer's address with `:8787`. Without a server, multiplayer runs against computer drivers.

## Keys

W/↑ gas · S/↓ brake · A D steer · Shift nitro · Space handbrake · C camera · B look back · H horn · F photo · R restart · Esc pause. Gamepads and touch work too. All keys can be changed in Settings.

## Checks

| Command | What it does |
|---|---|
| `npm test` | the rules: driving, scoring, economy |
| `node tools/play.mjs` | plays the game with real keys and clicks |
| `node tools/net.mjs` | two browsers in one room (needs `npm start` running) |
| `node tools/features.mjs` | test car, map filters and travel, car for sale, picture presets, logo |
| `node tools/sounds.mjs` | revs every engine and exhaust and measures them |
| `node tools/stalls.mjs [--webgl] [--phone]` | loading, freezes, frame rate and draw calls |
| `node tools/buttons.mjs` | every button for a part you try on can be seen and pressed |
| `node tools/shot.mjs name="go=drive&view=cockpit&auto&s=6400"` | screenshots |

`blender/build_all.sh` rebuilds all 3D models from Python scripts. More in `docs/ARCHITECTURE.md`.

## Kitami region (free roam)
Pick **Kitami region** as the road. Leave the ring expressway over a slip road (keep left, the game tells you in time) and drive through town, over the Kuromine pass and along the coast.
`X` use what is next to you (car for sale, photo spot, hill climb, garage) · `N` big map with travel · `R` back on the road. Time of day and weather: Menu > Settings > Picture.
How it is built: [docs/REGION.md](docs/REGION.md). Pictures of several places on one sheet: `sh tools/look.sh out.jpg [options] -- name="query"`. Exhaust measurements: `node tools/sound.mjs`.
