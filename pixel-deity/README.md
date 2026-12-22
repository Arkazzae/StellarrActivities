# Pixel Deity

![Pixel Deity: a pixel-art island world with kingdoms, clouds and a volcano seen from strategic zoom](cover.webp)

A pixel-art god sandbox for Stellarr, rendered on [Zorza.js](https://github.com/Arkazzae/zorza.js) (WebGPU, falling back to WebGL 2). Shape islands and biomes, seed civilizations of humans, elves, dwarves and orcs, and call down rain, lightning, tornadoes or the occasional tsar bomb while the world grows on its own.

## A world that keeps growing

- **Shape the earth:** eleven terrain types across six biomes — oceans with depth shelves, beaches, meadows, savanna, jungle, tundra, corruption and hellfire — plus hills, mountains, snow peaks, lava, ores and auto-tiling roads.
- **Four civilizations:** humans, elves, dwarves and orcs send out settlers, raise houses by hand, research thirteen technologies across four epochs and trade by caravan and ship. Dynasties rule and die out, realms remember old wrongs, leagues form and break, and towns that lose their loyalty revolt or change sides.
- **Wars you can watch:** armies gather under a banner, march in columns or cross the sea, lay siege, retreat when their courage fails and settle in the towns they take. Bandits, hordes from overseas, the walking dead, demons and dragons join in without asking.
- **Signs in the sky:** a comet, a long winter, a golden harvest, a black sun, an aurora, a red moon, a great drought or a rain of stars changes the rules for everyone while it lasts.
- **A story in the making:** a storyteller watches how tense the world is and picks the next turn, so peace never drags on and disasters leave room to rebuild. The news line and the chronicle report it in full sentences, and a click shows the place.
- **Fifty-plus powers:** paint terrain, plant forests and ore, spawn creatures from sheep to demons, bless or madden units, summon storms, volcanoes, meteors and nuclear cataclysms, or erase life with a brush.
- **A living world:** weather cycles through clear, rain and storm; fires spread through dry woods until rain or a bucket chain stops them; plague travels between neighbours; herds graze, wolves hunt, forests grow back.

## Played in your language

The interface, powers, technologies and creature names ship in **English and Polish**, following the browser locale on boot and switchable from the pause menu. The chronicle is told in the chosen language too, whenever it happened.

## Controls

- On the title screen **Enter** or **Space** continues the saved world, or opens the world creator when there is none. **Quick start** plays a classic world and asks twice before it replaces a save.
- New worlds come from the world creator: a template, or your own land shape, map size, sea level, climate, forests, starting races (or none) and wildlife, with a live map preview.
- **WASD / arrows** pan the camera; **Q/E**, **+/−** or the **wheel** zoom from the strategic atlas to the closeup diorama; **0** fits the whole world.
- **1–6** switch power tabs and arm the tab's first power. Click to apply the active power once; terrain and other continuous powers keep painting while you hold and drag.
- **Space** toggles time, **G** cycles the global weather, **T** opens technology, **B** toggles kingdom borders, **M** mutes sound.
- **Esc** or **P** closes the topmost panel (diplomacy, technology, inspector) and otherwise opens the pause menu, which shows the year and population, starts a new world and can return to the title screen. **Esc** also leaves the world creator.
- The **Inspect** power clicks units, buildings and kingdoms into a detail panel, which can also follow a unit around the map. Diplomacy and technology also open from the top bar.

## Run locally

```bash
npm install
npm run dev        # builds and serves dist/ on http://127.0.0.1:5187
npm run build      # type-strip sources into dist/ with the Zorza engine vendored
npm run test       # simulation, pathfinding, chronicle texts and save round-trips
npm run typecheck  # strict TypeScript, browser and test configs
npm run validate   # stellarr validate --dir dist
```

Inside Stellarr the activity joins the host session for locale and progress: the world saves itself every 45 seconds and on tab hide, and returns on the next visit. Worlds saved by earlier versions still load. Opened outside Stellarr the same build runs standalone without persistence.

## Simulation notes

`src/sim/` runs the world in fixed steps, twenty a second, and the renderer blends between the last two. Work that need not happen at once is spread over the second, crowds follow shared flow fields instead of searching a path each, and neighbours are found through a grid. When a frame runs out of time the calendar slows down, not the picture. The same seed always tells the same story.

The simulation records what happened as facts; `src/ui/strings/events.ts` words them. A test reads every `record(...)` call and fails if a sentence is missing in either language.

Saves (`src/stellarr/save.ts`) hold only what differs from the world the seed makes, packed by a small range coder to stay under the host's 64 KiB.

## Rendering notes

The ground is rasterized on the CPU into a tile-art texture and uploaded as dirty rectangles; flora, units, buildings and effects live in a lazily baked sprite atlas drawn through Zorza's 2D sprite and line layers. Trees keep their sprites from frame to frame and only changed tiles are repainted. Depth sorting rides quantized painter layers, weather and omens are drawn in the same pass, and kingdom name plaques are DOM, because world labels are interface, not engine.

[All activities](../README.md) · [Changelog](CHANGELOG.md)