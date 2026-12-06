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

## The menu picks your tank before the war

Mode cards, then the **class picker** — Recon, Assault, Heavy, Engineer with
their roles — then game setup (difficulty, weather) and the settings rail.
The class you choose persists in localStorage and rides into every match;
the dock no longer swaps classes mid-run, it only grows the hull you picked.

## The menu

The title experience is a bespoke menu, not a port: a left stage with the
lockup, three mode cards (Solo / Co-op / PvP FFA), the difficulty toggle and
the launch button beside a right rail of **settings** — language (Polski /
English), sound on/off and the control sheet — plus, inside a Stellarr
chamber, a live match card with the roster, faction pick, ready states and
the host's start. Settings persist in `localStorage` and win over the
handshake locale on boot; the menu re-renders the moment anything moves.

## The dock is a workshop around your tank

Field modifications live in it too: chassis and barrel swap as node rows on
the left branches, the class swap on the right, and the instant repair hangs
under the hull branch beside the tank — active hardware green, affordable
next option amber, everything bought with scrap inside the same workshop.

The HQ modal no longer lists trees as cards: the tank turntable sits in the
centre and everything grows out of it. Component rows radiate left and right
(cannon, armor, engine · radar, shield, boost, ammo) with connector lines into
the chassis, and the hull evolves as a branch directly under it — MK-I links
out to the tier-2 options (STRYKER / SIEGE / AEGIS), which in turn link to
their tier-3 successors, gated by parentage. Browse, install, evolve: all of
it with scrap points, all of it visible on the tank you are looking at.

## HQ components, not virtual levels

Stats are bought as hardware at the dock, not as invisible levels: the HQ
modal carries a **component tree** — cannon, armor plates, engine, radar,
shield generator, boost (dash) and ammo, each a three-grade chain of nodes
linked like a tree. Scrap points install the next grade; installed nodes turn
green and the link fills, so the hull visibly grows part by part. The old
mid-game upgrade strip and its 1-6 hotkeys are gone: everything permanent
happens inside the HQ, and the evolution tree above it keeps the hull tiers.

## Multiplayer

Inside a Stellarr chamber the title screen carries a lobby: **Solo** plays the
original run alone, **Co-op** puts two to four humans in alliance tanks against
the AI factions of a district, and **PvP FFA** drops up to four humans into the
symmetric 48×32 arena — one faction each, no garrison, last HQ standing wins.

- **Lockstep.** The host orders numbered 30 Hz input frames; every peer applies
  the same frames to the same seed, so the four worlds stay identical. A peer
  that sees a gap asks for the missing frame; when the host's two-second ring
  runs dry or a player joins late, it ships a gzipped snapshot (run-encoded
  tiles and fog, JSON actors) and the peer rebuilds from it.
- **Human tanks.** `engine.humanInputs` overrides AI steering per unit: buffered
  fire and dash, world-space aim, archetype ballistics and a local sonar pulse.
  Scores travel per faction in the HUD; the camera and HUD focus follow your
  own tank.
- **Standalone.** Without a host there is no transport at all and the lobby
  stays hidden — the solo path is byte-for-byte the original game.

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
