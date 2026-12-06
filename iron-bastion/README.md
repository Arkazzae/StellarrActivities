# Iron Bastion

A four-faction tank war over a 16px city — fog of war, living weather, POI
capture and an evolution dock at your HQ. Ported from the original React +
canvas build onto the Stellarr WebGPU 2D renderer (Zorza) with a vanilla DOM
interface, bundled fonts and bilingual EN/PL text.

## The game

- **4 factions, 1 city.** Alliance HQ plus three rival fortresses, each
  locked behind a shield that only falls when its three home POI points are
  captured. Destroy all three enemy HQs to take the district; three districts
  make a run.
- **Tanks with identity.** Four classes (Recon, Assault, Heavy, Engineer),
  seven-tier evolution tree, field retrofits (chassis, barrel, camo, emblem)
  and six permanent scrap upgrades — all visible on the 16px sprite.
- **A city that fights back.** AI factions rotate between Blitz, Flank,
  Fortify and Siege doctrine; you can set the allied doctrine by hand with
  `T`. Mortars, turrets, explosive barrels, supply drops, EMP and sonar.
- **Fog of war and weather.** Clear skies, rain, dense fog and storms change
  vision and radar range mid-fight; the mist banks, rain and lightning are
  drawn over the world at screen scale.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | drive |
| mouse / Space / J | aim & fire |
| Shift / K / right click | dash |
| E / F | sonar pulse (recon heals allies) |
| 1-6 | buy upgrades |
| B | HQ evolution & retrofit dock |
| T | cycle allied AI tactic |
| M / P / Esc / R | mute / pause / restart |

## Tech notes

- **Rendering.** The world — terrain, walls, canopies, fog of war, bases,
  turrets, props, tanks, projectiles and every particle — rides a Zorza 2D
  (WebGPU) scene as textured quads and lines. A transparent 2D canvas stacked
  above it carries the vector flourishes the scene cannot rasterise: capture
  arcs, dashed dock rims, auras, telegraphs, floating battle text, weather,
  threat indicators, the compass, the minimap and the reticle. Camera shake
  and the pooled VFX particles live in the renderer, exactly where the
  original kept them.
- **Art.** The 16px texture atlas is the original baked JPG set, chroma-keyed
  at boot by the game's own loader (`src/game/textures.ts`); the small vector
  pieces the JPGs never contained (faction turret heads, hit flashes, water
  animation frames, crate pips, cone, disc, flame, decals) are baked in
  `src/render/extras.ts`. Tank hulls and turrets are sprite-baked lazily per
  palette/variant into atlas pages (`src/render/sprites.ts`).
- **Interface.** Vanilla DOM, no framework: the HUD rebuilds only when a
  snapshot signature moves, meters write transforms per frame, and every
  string — including the engine's own floating texts and banners — comes from
  the PL/EN tables (`src/ui/i18n.ts`, `src/game/battleText.ts`).
- **Stellarr.** The launch locale picks the language; `progress` stores a
  district checkpoint (district, loadout, upgrades, evolution, records) so a
  visit can continue where the last one ended.
- **Build.** `tools/build.mjs` strips TypeScript with Node itself, vendors
  Zorza through an import map and copies fonts/assets — no bundler, no
  runtime dependencies beyond the engine.

## Develop

```sh
pnpm install
pnpm test          # engine invariants + battle-text tables
pnpm typecheck     # strict, both configs
pnpm dev           # static server on :5187 with a fresh build
pnpm build         # dist/ for Stellarr
bash ../scripts/check-activity.sh iron-bastion
```
