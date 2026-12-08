# Iron Bastion

A four-faction tank war over a 16px city — fog of war, living weather, POI
capture and a parts dock at your HQ. Ported from the original React +
canvas build onto the Stellarr 2D renderer (Zorza — WebGPU, falling back to WebGL 2) with a vanilla DOM
interface, bundled fonts and bilingual EN/PL text.

## The game

- **4 factions, 1 city.** Alliance HQ plus three rival fortresses, each
  locked behind a shield that only falls when its three home POI points are
  captured. Destroy all three enemy HQs to take the district; three districts
  make a run.
- **Tanks built from parts.** Four classes (Recon, Assault, Heavy,
  Engineer), then real hardware: guns, ammo, armour, drives and electronics
  with mass, on frames taken from enemy HQs. Every part shows on the 16px
  sprite.
- **A city that fights back.** AI factions rotate between Blitz, Flank,
  Fortify and Siege doctrine; you can set the allied doctrine by hand with
  `T`. Mortars, turrets, explosive barrels, supply drops, EMP and sonar.
- **Fog of war and weather.** Clear skies, rain, dense fog and storms change
  vision and radar range mid-fight; the mist banks, rain and lightning are
  drawn over the world at screen scale.

## The menu picks your tank before the war

Mode cards, then the **class picker** — Recon, Assault, Heavy, Engineer with
their roles — then game setup (difficulty, weather) and the settings rail.
The class you choose persists in localStorage and rides into every solo run;
the dock fits parts to that hull.

## The menu

The title experience is a bespoke menu, not a port: a left stage with the
lockup, three mode cards (Solo / Co-op / PvP FFA), the difficulty toggle and
the launch button beside a right rail of **settings** — language (Polski /
English), sound on/off and the control sheet — plus, in a Stellarr voice
call, a live match card with the players' names, faction pick, ready states
and the start. Settings persist in `localStorage` and win over the
handshake locale on boot; the menu re-renders the moment anything moves.

## The parts dock

`B` inside the HQ ring opens the dock. A tank is a **frame** with five slots
(gun, ammo, armour, drive, electronics) and a hard **mass limit**: a part that
would overload the frame cannot go on.

- **Where parts come from.** The catalog sells some for scrap; others drop
  from wrecks by enemy type (a mortar wreck can leave its 120 mm); storage
  keeps six. Swapping between parts you own is free, factory parts are always
  free, and a part you no longer want scraps for 40% (wreck parts for 50).
- **Speed is horsepower per tonne.** 400 KM on 17 t is 100%, clamped to
  60–140%, so heavy armour slows you unless the drive keeps up.
- **Frames from trophies.** The first enemy HQ you destroy in a district hands
  over its faction's frame blueprint (Ram, Node, Shade); MK II costs 100 to
  build, MK III fuses two blueprints for 200 (Fortress, Spectre, Charge).
  Built frames stay; switching between them is free.
- **Parts with new mechanics.** Reactive blocks stop one direct round per
  cooldown, mesh skirts halve splash, thermite sets forests alight, the
  turbine is loud enough for turrets to hear from further off, the jammer
  slows turret locks and enemy scans, the command link speeds allied reloads,
  and the Charge frame's dash rams.

Solo pauses the world while the dock is open. Paint and emblem live in the
same modal and cost nothing.

## Multiplayer

In a Stellarr voice call the title screen carries a lobby: **Solo** plays the
original run alone, **Co-op** puts two to four humans in alliance tanks against
the AI factions of a district, and **PvP FFA** drops up to four humans into the
symmetric 48×32 arena — one faction each, no garrison, last HQ standing wins.
A personal launch is a room of one: the network modes stay locked there.

- **Room state and commands.** The lobby and the running match live in the
  session's room state. They change only through commands (`ib-lobby`,
  `ib-start`, `ib-lead`, `ib-leave`, `ib-end` in `src/net/rules.ts`) that every
  client registers and the platform host decides one at a time, so a reload
  or a late arrival reads the same lobby and the same match record. Any ready
  player can press start; the first start the room takes wins.
- **Lockstep.** The match record names a leader, the player who started it.
  It steps the world at 30 Hz from everyone's controls and sends the numbered
  frames, two ticks per message plus the two before them; every player applies
  them in order to the same seed, so the worlds stay identical. A player who
  still sees a gap asks for the range. One who is too far behind or reloads
  gets a gzipped snapshot (run-encoded tiles and fog, JSON actors) taken on the
  tick it is sent with. A match is played by the players named at its start:
  nobody joins it halfway and nobody watches it yet. A player who comes back
  to a match that nobody else can hand over lands in the lobby again.
- **Controls on the wire.** Players send their newest controls straight to
  the leader (`latest`, so a backed-up outbox keeps only the newest), with
  fire, dash and sonar as running tap counters: no press is lost or doubled.
  Controls older than 0.7 s count as hands off the keys.
- **A new leader.** The lead changes only as a compare-and-set on the record's
  epoch. When the leader drops out, a player with a whole world claims it
  (lowest id first); a leader that reloads or hides its tab for 1.5 s hands it
  back; one that returns to the menu leaves the match. The new leader's
  snapshot re-aligns everyone before its frames count. If the leader was also
  the platform host, the claim waits for the platform to pick a new host
  (about ten seconds), and the players see a note over the world meanwhile.
- **Human tanks.** Every human drives the assault hull with its own parts
  workshop; the parts decide how it fights. Each side shares one scrap purse.
  A knocked-out tank rolls out of its HQ again after four seconds while that
  HQ stands. Scores travel per faction in the HUD; the camera and HUD focus
  follow your own tank.
- **The dock in a match.** The world never pauses: your tank holds still in
  the HQ ring while you fit it. Each dock action rides in your controls with
  a sequence number until a frame applies it, so a purchase lands on the same
  tick for every player and is never paid twice. Paint comes from the lobby,
  and pause, the ally doctrine and checkpoints stay solo-only.
- **Standalone.** Without a session there is no room at all and the lobby
  stays hidden — the solo path is byte-for-byte the original game.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | drive |
| mouse / Space / J | aim & fire |
| Shift / K / right click | dash |
| E / F | sonar pulse (recon and the repair module heal allies) |
| B | HQ parts dock |
| T | cycle allied AI tactic |
| M / P / Esc / R | mute / pause / restart |

## Tech notes

- **Rendering.** The world — terrain, walls, canopies, fog of war, bases,
  turrets, props, tanks, projectiles and every particle — rides a Zorza 2D
  scene (WebGPU, falling back to WebGL 2) as textured quads and lines. A transparent 2D canvas stacked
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
  district checkpoint (district, workshop, blueprints, scrap, records) so a
  visit can continue where the last one ended; older checkpoints refund their
  upgrades as scrap.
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
