# Changelog

## Unreleased

- New world creator, reached from the title screen, the "New world" button and the pause menu. It offers six templates (Classic, Island kingdoms, Untouched land, Blank canvas, Frozen north, Dry steppes) and manual settings: land shape (now with an open sea), four map sizes from 160×104 to 400×260, sea level, climate, forest density, starting races or an empty world, and whether wildlife appears on its own. A live map preview shows the exact world the button creates.
- The title screen continues a restored world, opens the creator or starts the classic world in one click; the language switch sits on the title.
- Saves record the map size, terrain options and wildlife setting (format v2); v1 saves still load at the classic size. The world shown behind the title is no longer autosaved over the stored one.
- Simulation ticks no longer rehash the whole map on every landmass lookup: about 30× faster at the classic size, and large maps stay playable.

## 0.1.0

- Ported the WorldBox-style god sandbox into the Stellarr activities repository as `pixel-deity`, rebuilt clean of every AI-studio dependency: no Google fonts, no generated key art, no framework runtime.
- Rendering runs on Zorza.js 2D over WebGPU: CPU tile-art textures with dirty-rect uploads, a lazily baked sprite atlas, quantized depth layers and DOM name plaques.
- Simulation ported as pure TypeScript with 67 node tests: world generation, pathfinding, economy, technology, diplomacy, weather, ecosystems, genetics and save round-trips.
- Interface rebuilt as vanilla DOM in English and Polish with a wooden pixel UI kit, powers toolbar, HUD, inspector, technology, diplomacy, world-generation and pause dialogs.
- Stellarr session integration: launch locale picks the language and the world persists through `progress` between visits.