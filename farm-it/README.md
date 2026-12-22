# Farm it!

A 3D programming game about automating a farm. You control drones with Python-style scripts: they gather hay from grass, wood from bushes, carrots and pumpkins (merged patches are harvested together and wither in a drought). Sunflowers give Power, and cacti grow in measured sizes. Spend resources to unlock technologies such as drone speed, new crops, tilling, a water condenser, hats and turbo. The field grows from 3×3 to 30×30 on a floating island whose model changes with the size of the farm.

[Zorza.js](https://github.com/Arkazzae/zorza.js) renders the whole scene (WebGPU, or WebGL 2 when it is unavailable): procedural crops, clouds and fog from the same procedural densities, stars made of geometry, and drones with turning, banking and stunt animations. The interface is plain JavaScript, and the game connects to the Stellarr SDK.

The game's interface is in Polish. This document gives the button names as they appear in the game.

## Modes

| Mode | Rules |
| --- | --- |
| Campaign (solo) | Start on 3×3 with an empty inventory and one drone. The highlighted goal shows the next unlock and its cost; `expand_10` waits for your first merged pumpkin. Progress is saved to your account (Stellarr) or in the browser. |
| Showcase (solo) | A 10×10 field with every species and the debugging tools: field sizes, drone limit, swarms, 100% growth, watering, tilling, filling, +1000 resources. |
| Voice channel (archipelago) | Everyone plays on their own island and in their own campaign (the same save as solo, so progress stays). Other players' islands float beside yours with labels. Click a label, or an entry in the Archipelag panel (`A`), to watch that farm live while yours keeps working. When at least two people from the channel are in the campaign, a shared order appears (several lines of crops, sized by the median progress). Deliveries come from your campaign storage, and when the order is complete everyone who contributed gets their crops back plus half as much again. Nobody runs anyone else's script: the room stores only island cards and the order, and a visit is a stream of snapshots sent only to the visitor. |
| Trial (Próba) | An editor tab compares your script with a reference on copies of the current farm over 60 seconds of game time: net resources, water used, withered plants and merged harvests. The references match your unlocks (carrot, pumpkin). |

## Saving progress

In Stellarr the campaign uses `session.progress` (SDK 0.6.3, 64 KiB limit). Outside Stellarr the game saves it locally in the browser. Autosave runs every 10 seconds of real time during play, and when you buy an upgrade, pause or hide the tab. When you return, the field, resources, editor code, simulation speed and drone tracking are restored. Start the script again with **Uruchom** (Run).

If another session has saved newer progress, the game stops saving in the older tab. Copy any code changes from it and open the game again. A damaged save can be replaced only after you confirm a new campaign.

## Controls and effects

- Drag to rotate the camera and scroll to zoom. The HUD buttons toggle drone tracking, centring, simulation speed (1×/2×/4×), sound and pause.
- Shortcuts: `Esc` pause (or close the tech tree or archipelago), `P` pause, `M` sound, `E` editor, `D` debug tools (sandbox only), `U` upgrades, `H` dock, `A` archipelago (voice channel). In the editor `Ctrl/Cmd+Enter` runs the script and `Tab`/`Shift+Tab` indents, with automatic indentation after `:`.
- Harvests send a resource icon from the crop to its counter in the HUD. Harvesting, planting, tilling, watering, turbo, flips and upgrades have procedural Web Audio sounds (no sample files), and the **Game audio** slider in Stellarr controls the volume.
- With `prefers-reduced-motion`, pickup animations and the title's automatic orbit are turned off.

## Running the game

Start the Stellarr simulator from the root of the repository (Node.js 24+):

```sh
pnpm install --frozen-lockfile
pnpm --dir farm-it install --frozen-lockfile
pnpm --dir farm-it build
node scripts/stellarr.mjs dev --dir farm-it/dist --mode personal
node scripts/stellarr.mjs dev --dir farm-it/dist --mode voice
```

To play without Stellarr, any static server on `farm-it/dist` is enough. `?autostart=1` opens the 10×10 showcase at launch.

Validation and tests:

```sh
pnpm --dir farm-it check   # tests + build + stellarr validate
pnpm --dir farm-it test:browser  # Chrome, the Stellarr simulator and the local save
MODE=voice BACKEND=webgl2 pnpm --dir farm-it test:browser  # two people in a channel
```

## Renderer, fonts and licences

- [Zorza.js 0.7.1](public/licenses/zorzajs.txt) uses WebGPU or WebGL 2. If neither is available, the game shows an error message.
- Procedural geometry (crops, island, fence) builds on our own port of a subset of three.js r187. It is bit-identical to the original and guarded by regression tests that do not import three. [Licence for the geometry port](src/geometry/LICENSE-three.txt) (three.js MIT) · [earcut](src/geometry/earcut.ts) (mapbox/earcut v3.0.2 ISC).
- Island and debris models: 12 GLB files decoded by our own small GLB reader (no dependencies).
- Fonts: Bricolage Grotesque, JetBrains Mono, Plus Jakarta Sans (variable, Latin). [OFL Bricolage](src/assets/fonts/OFL-bricolagegrotesque.txt) · [OFL JetBrains Mono](src/assets/fonts/OFL-jetbrainsmono.txt) · [OFL Plus Jakarta Sans](src/assets/fonts/OFL-plusjakartasans.txt).
