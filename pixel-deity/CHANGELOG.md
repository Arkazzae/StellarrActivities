# Changelog

## 0.1.0

- Ported the WorldBox-style god sandbox into the Stellarr activities repository as `pixel-deity`, rebuilt clean of every AI-studio dependency: no Google fonts, no generated key art, no framework runtime.
- Rendering runs on Zorza.js 2D over WebGPU: CPU tile-art textures with dirty-rect uploads, a lazily baked sprite atlas, quantized depth layers and DOM name plaques.
- Simulation ported as pure TypeScript with 67 node tests: world generation, pathfinding, economy, technology, diplomacy, weather, ecosystems, genetics and save round-trips.
- Interface rebuilt as vanilla DOM in English and Polish with a wooden pixel UI kit, powers toolbar, HUD, inspector, technology, diplomacy, world-generation and pause dialogs.
- Stellarr session integration: launch locale picks the language and the world persists through `progress` between visits.