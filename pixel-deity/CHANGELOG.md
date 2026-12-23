# Changelog

## 0.2.1

- A new icon and cover. Stellarr now shows the cover on the activity tile.

## 0.2.0

- The world simulation is new from the ground up. Towns grow by settlers and builders you can follow, armies march in columns and cross the sea, sieges are won or broken, dynasties end, towns revolt or change sides, and bandits, hordes, the undead, demons and dragons turn up on their own. A storyteller keeps the turns coming without piling them up.
- Eight signs in the sky (comet, long winter, golden harvest, black sun, aurora, red moon, great drought, rain of stars) change harvests, tempers and dangers while they last.
- The news line and the chronicle tell events in full sentences in the current language. Click one to see where it happened. The inspector shows what a unit is doing, its house, illness and fame, how far a building has come, and who rules a kingdom.
- Much smoother play: a second of the world costs about 22 ms of processor time with 950 creatures, where the old simulation took 200 ms with 50. Drawing repaints only what changed.
- Runs on Zorza.js 0.8.2. The build ships only the parts of the engine the game uses, 2.3 MB in all.
- Saves use the more compact format v3, so crowded and huge worlds fit too. Worlds saved by earlier versions still load; their ships and caravans start afresh.
- New world creator, reached from the title screen, the "New world" button and the pause menu. It offers six templates (Classic, Island kingdoms, Untouched land, Blank canvas, Frozen north, Dry steppes) and manual settings: land shape (now with an open sea), four map sizes from 160×104 to 400×260, sea level, climate, forest density, starting races or an empty world, and whether wildlife appears on its own. A live map preview shows the exact world the button creates.
- The title screen continues a restored world, opens the creator or starts the classic world in one click (two when that would replace a save); the language switch sits on the title.
- Saves record the map size, terrain options and wildlife setting. The world shown behind the title is no longer autosaved over the stored one.

## 0.1.0

- Brought the pixel-art god sandbox into the Stellarr activities repository as `pixel-deity`, rebuilt clean of every AI-studio dependency: no Google fonts, no generated key art, no framework runtime.
- Rendering runs on Zorza.js 2D over WebGPU: CPU tile-art textures with dirty-rect uploads, a lazily baked sprite atlas, quantized depth layers and DOM name plaques.
- Simulation ported as pure TypeScript with 67 node tests: world generation, pathfinding, economy, technology, diplomacy, weather, ecosystems, genetics and save round-trips.
- Interface rebuilt as vanilla DOM in English and Polish: warm-earth panels with light pixel frames, a fixed-width powers bar, a docked inspector, technology, diplomacy and pause dialogs, and pixel icons drawn in code. Headings use Pixelify Sans; reading text and every figure use Atkinson Hyperlegible, since Pixelify's digits misread.
- Stellarr session integration: launch locale picks the language and the world persists through `progress` between visits.