# Stellarr Activities

![Stellarr Activities: Breakwater, SyncTube, Arcade Chess, Slipstream, Whiteboard, Pyre, Pixel Deity, Iron Bastion, Tidekin, Doodle Drift, Gif Me a Break, Farm it!, Terminal Breach and Kings Reigns](docs/hero.webp)

Multiplayer apps and party games built to run inside a Stellarr voice channel, with solo modes for private boards, chess training, particle sandboxes and flipbooks. Paste this repository URL into Cockpit once, install the published activities you want, and jump in right away.

---

## [SyncTube](synctube/): Watch YouTube together in sync

[![SyncTube live watch room demo](docs/synctube/demo.webp)](synctube/)

Drop any YouTube link into the side panel to start a watch party. The first video opens the room, and every link pasted after it lines up in the shared queue.

- **Accepts every YouTube link format:** standard watch URLs, `youtu.be`, Shorts, Music, mobile and live links, plus start timestamps (`?t=1m15s`).
- **Frame-tight room playback:** play, pause, scrub and change speed (`0.5×` to `2×`) for everyone at once. Late joiners land on the current timestamp automatically.
- **Democratic skip votes:** anyone can vote to skip, and the room moves on as soon as more than half of the viewers agree. The host, room founder and instance owner can skip right away.
- **Saved spots per account:** SyncTube remembers where you stopped in unfinished videos. Open an empty room later to resume from that exact second.
- **Personal device controls:** set your own volume on top of Stellarr's Game audio slider and press `T` to hide the side panel.

**[See the full SyncTube tour and screenshots →](synctube/)**

---

## [Whiteboard](whiteboard/): Sketch together on an endless board

[![Whiteboard live collaborative drawing demo](docs/whiteboard/demo.webp)](whiteboard/)

Everyone in the voice channel draws on the same infinite canvas at the same time. The rough-ink renderer, hatching fills, arrow routing and interface are built from scratch with zero dependencies.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/whiteboard/board-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/whiteboard/board-light.webp">
  <img alt="Whiteboard collaborative diagram with live cursors, laser pointer and style inspector" src="docs/whiteboard/board-light.webp">
</picture>

- **Hand-drawn shapes that match on every screen:** rectangles, diamonds, ellipses, polygons, lines, arrows and pressure-sensitive ink with hachure, cross-hatch or solid fills.
- **Arrows stick to boxes:** drop an arrow onto a shape and it stays attached when someone moves, resizes or rotates that shape. Double-click any shape to type a centered label inside it.
- **Live cursors, selections and laser pointer:** watch teammates drag and sketch in real time. Hold `K` to circle parts of a diagram with a glowing laser trail.
- **Undo that respects teammates:** `Ctrl+Z` / `Cmd+Z` only reverts your own strokes and never overwrites something another person edited since.
- **Light and dark paper, PNG and SVG export:** matches Stellarr's theme and English or Polish locale. Exports `1×`/`2×`/`3×` PNGs or SVGs and backs up your last board to your account.

**[See the full Whiteboard tour and screenshots →](whiteboard/)**

---

## [Arcade Chess](arcade-chess/): Pixel-art bots, channel tables and puzzles

[![Arcade Chess live demo](docs/arcade-chess/demo.webp)](arcade-chess/)

Host timed chess tables in your voice channel while friends watch. You can also play solo against eight pixel-art video-game rivals and Stockfish, or draft rule-bending cards in Chaos Chess.

- **Eight game-inspired bots:** battle from `Glut` (`250`) and `Turbo` (`700`) up to `Mordax` (`2200`), or set Stockfish between levels `0` and `20`.
- **Chaos Chess:** every four moves the game stops and each side drafts one of three cards from a deck of 50. Forge pawns, curse squares and raise fallen pieces against five rivals.
- **Multi-table voice room:** run several matches at once in one channel, with live spectating, rematches and **Stellarr Elo** saved to your account.
- **190 puzzles and Puzzle Rush:** solve the daily tactic, race the three-minute Puzzle Rush clock, practice checkmate themes, or drill endgames against Stockfish.
- **Post-game Stockfish review:** step through finished games, track win rates by color and ECO opening, copy PGN, and pick from four piece sets and six board palettes.

**[See the full Arcade Chess tour and screenshots →](arcade-chess/)**

---

## [Doodle Drift](doodle-drift/): Telephone drawing across 22 modes

[![Doodle Drift live demo](docs/doodle-drift/demo.webp)](doodle-drift/)

Everyone starts an album and passes sentences, drawings and captions around the channel (up to 14 players, plus solo modes). At the end, the host walks the room through every page.

- **22 party modes:** play **Classic chain**, roll round twists in **Mixed bag**, connect stars in **Constellation**, mirror strokes in **Kaleidoscope**, or paint one shared **Mosaic**.
- **Animations and patchwork monsters:** draw onion-skin frame animations in **Flipbook** and **Relay animation**. Or split head, body and legs across three players in **Patchwork monster**.
- **Live stamps and GIF export:** react with floating stamps as each album unfolds, then save your favourite chain or animation as a shareable GIF.

**[See the full Doodle Drift tour and screenshots →](doodle-drift/)**

---

## [Gif Me a Break](gif-me-a-break/): Answer prompts with the sharpest GIF

[![Gif Me a Break live demo](docs/gif-me-a-break/demo.webp)](gif-me-a-break/)

A reaction-GIF party game for 3 to 8 players in a voice channel. English and Polish players read the game in their own language in the same room (requires GIPHY on the Stellarr instance).

- **Four game modes:** **Classic** search, **Banned words** (blocks prompt words), rotating **Director** (`3 pts` judge's pick), and **Captions** (write a line for a shared GIF).
- **Anonymous spotlight show:** submissions play one by one while everyone throws five die-cut reaction stickers (`haha`, `10/10`, `nieee`, `pff`, `brawo`) across the screen.
- **Podium and match awards:** crowns the top three players with awards like **On a roll**, **Full house** and **Fastest finger**, plus a winning-meme reel.

**[See the full Gif Me a Break tour and screenshots →](gif-me-a-break/)**

---

## [Pyre](pyre/): Particle physics lab and linked chambers

[![Pyre live particle chamber demo](docs/pyre/demo.webp)](pyre/)

A real-time `448 × 252` matter laboratory running at `40` steps per second (`1/4×` to `4×` tempo), with English and Polish interfaces in light or dark mode.

- **175 palette materials in 15 families:** Pour powders, liquids, gases, plasma, metals and electronics across `15` start experiments including `Volcano cross-section`, `Foundry` and `Fireworks show`.
- **17 tools and 7 live inspection views:** Paint with brushes, stamps, heat, wind, sparks and pressure (`1`–`7` switch between **Matter**, **Temperature**, **Pressure**, **Flow**, **Gravity**, **Speed** and **Lifetime**), or `Ctrl + click` to pin the live **Cell inspector**.
- **Solo or ring-linked voice chambers:** Up to `8` players can share one lockstep chamber or link neighbouring chambers in a ring where falling grains, fluids, heat and sparks cross edges.

**[See the full Pyre tour and screenshots →](pyre/)**

---

## [Kings Reigns](kings-reigns/): Court intrigue and traitor trial (Polish, in repository)

[![Kings Reigns live council demo](docs/kings-reigns/demo.webp)](kings-reigns/)

A Polish-language royal council game for `1` to `5` players (bots fill open chairs) across `3` years of `12` decrees (`184` base cases and `50` annual omen cases). Currently in the repository (`kings-reigns/`) and not yet published in `catalog.json`.

- **Fox or Crow consequences:** Advisors peek at exact point deltas for their own office before whispering across the chat panel; the King seals each decree.
- **Keep five kingdom pillars standing:** Balance **Wiara**, **Lud**, **Armia**, **Skarbiec** and **Stabilność** between `0` and `100` while watching for the secret **Zdrajca** (Traitor).
- **Annual Trial (`Sąd roku`):** Compare voting alignment with the King after twelve decrees and cast three out of five votes to execute the suspected Traitor.

**[See the full Kings Reigns tour and screenshots →](kings-reigns/)**

---

## [Terminal Breach](terminal-breach/): Monochrome CRT typing arcade

[![Terminal Breach live CRT typing demo](docs/terminal-breach/demo.webp)](terminal-breach/)

A phosphor-green CRT typing game built with bitmap `IBM VGA` and `IBM BIOS` fonts. Play it from **Solo activities**; Stellarr keeps your best scores.

- **Five solo and hot-seat modes:** Play **Endless**, **Sprint** (`60s`) and **Sudden death** solo, or share one keyboard in **Duel** (`2 × 30s`) and **Relay** (`12` commands, swap every `3`).
- **Bombs, Ghost interference and assists:** Defuse timed `Bomb` commands to clear nearby pressure, spend points on `Tab` autocomplete and `Esc` slow trace, and inspect detailed post-run speed metrics.

**[See the full Terminal Breach tour and screenshots →](terminal-breach/)**

---

## [Slipstream](slipstream/) · Orbital car football

[![Slipstream: the match ball hits the goal net while the blue rally car hangs in the air above the pitch](slipstream/public/cover.webp)](slipstream/)

Play **1v1, 2v2, 3v3 or 4v4** in a voice channel or against bots. The host chooses the team size, match length and boost rules. Bots fill open positions. Watch a goal replay together or skip to the next kickoff.

- **Three cars** with custom paint, boost trails and goal effects on a 3D orbital pitch powered by Zorza.js.
- **Solo play** with three bot difficulties, timed challenges, free play and aerial drills.
- **English and Polish**, Xbox and PS4 button prompts, keyboard and touch controls. Your garage and audio settings follow your Stellarr account.

**[Controls and local multiplayer setup →](slipstream/)**

---

## [Breakwater](breakwater/) · First-person demolition on two maps

[![Breakwater: a crane splits a cargo ship in half at the North Shipyard while the crew watches](breakwater/public/cover.webp)](breakwater/)

[Play the single-player demo](https://breakwater-zorza-solo.vercel.app/). Choose **Free demolition** to start in Hotel Square. Use the yellow panel to retract the supports under the hotel's winter garden. Head west along the winding dirt road through the hills, or drive east past the Fish Market and through the PORT gate to reach the North Shipyard. The park, city and shipyard share one continuous map. The menu also offers **Copper Mole**, a small island with a viaduct, a car park, a chimney and a tower crane packed into 72 × 72 m.

- Undermine a foundation or cut through a loaded floor. As the load shifts, cracks spread through the structure. Falling sections break up on impact, crush the floors below and leave a pile of chunks and rubble.
- Open doors and gates with **E**. Damage stays visible as the panels move, even in a shared session.
- Dig through the pavement with the jackhammer or enter the sewers at the bus stop. Follow the galleries to the mine, the crystal grotto or the waterfront. Press **Tab** for the underground map and **R** to resurface.
- Play the organ in the old town, drop a container from the dockside crane or sound the horn in the Dock Office.
- Switch between ten tools with the number keys. Bore a tunnel, lift debris with the gravity grip or trace a cut with the laser. Use **0** to place up to three pulse charges and **G** to trigger them in sequence.
- Burn down a timber yard. Fire climbs boards and beams, chars them and makes floors give way. Steel, sheet metal and masonry do not burn.
- Drive **13 vehicles**, including two forklifts, four hatchbacks, four pickups and three vans. Damage to tyres, chassis and engine affects handling.
- Explore and demolish at your own pace, solo or with up to four players in a Stellarr voice channel. The host can rebuild the district for everyone.
- Follow the tram tracks to the depot or look across the bay at the lighthouse. A 20 m strip of fixed scenery continues the streets, woodland and shipyard beyond the playable boundary.
- The desktop game has an English interface and uses [Zorza.js](https://github.com/Arkazzae/zorza.js) on WebGPU or WebGL 2.

**[Controls, local setup, rendering and physics notes →](breakwater/)**

---

## [Iron Bastion](iron-bastion/): Four-faction 16px tank war

[![Iron Bastion: an olive tank opens fire on a shielded fortress in a ruined city](iron-bastion/cover.webp)](iron-bastion/)

A tactics arcade war over a pixel city, rendered on [Zorza.js](https://github.com/Arkazzae/zorza.js) WebGPU: drive a customizable tank through fog of war and living weather, capture POI points to drop rival HQ shields and evolve your hull in the base dock between districts.

- **Four factions, one city:** the Alliance plus three rival fortresses, each shielded until its three home POI points fall; AI factions rotate Blitz, Flank, Fortify and Siege doctrine against you.
- **A tank with identity:** four classes, a seven-step evolution tree, field retrofits and six scrap upgrades — every choice visible on the 16px sprite.
- **English and Polish:** interface and battle texts follow the locale, and a district checkpoint persists between visits through the Stellarr session.

**[See the full Iron Bastion tour and screenshots →](iron-bastion/)**

---

## [Pixel Deity](pixel-deity/): Pixel-art god sandbox on WebGPU

[![Pixel Deity: divine hands bring rain to a castle town and a meteor to an orc fortress](pixel-deity/cover.webp)](pixel-deity/)

A pixel-art god sandbox rendered on [Zorza.js](https://github.com/Arkazzae/zorza.js) WebGPU: shape islands and biomes, seed civilizations of humans, elves, dwarves and orcs, and call down storms, volcanoes and cataclysms while the world grows on its own.

- **A living world:** eleven terrain types across six biomes, four civilizations that found cities, research thirteen technologies across four epochs, trade, ally and wage wars.
- **Fifty-plus powers:** paint terrain, plant forests and ore, spawn creatures from sheep to demons, bless or madden units, summon rain, lightning, tornadoes, meteors and nuclear blasts.
- **English and Polish:** the interface, powers, technologies and creature names follow the locale, and the world persists between visits through the Stellarr session.

**[See the full Pixel Deity tour and screenshots →](pixel-deity/)**

---

## [Farm it!](farm-it/): Program drones to run a floating farm

[![Farm it! drone tracing a glowing path over a floating island farm](farm-it/public/cover.webp)](farm-it/)

A 3D programming game about automating a farm with code-driven drones. Write Python-style scripts that move, harvest, till, plant and water across a floating island that grows from 3×3 to 30×30, unlock technologies with your harvest, and compare your code against a reference script in a timed trial.

- **The whole scene renders on Zorza.js over WebGPU:** procedural crops, clouds and mist, geometry-built stars and sky, drone tilt, flips and spinning rotors, and eight island models that change with the field size.
- **Campaign and showcase:** one drone and a starter script on a 3×3 field, or a stocked 10×10 megafarm with debug tools; the campaign saves to your Stellarr account and continues in either launch mode.
- **An archipelago in a voice channel:** everyone farms their own island on their own campaign, the other players' islands float nearby and can be visited live, and shared orders pay every contributor back with half more once the channel fills them together.

**[See the full Farm it! tour →](farm-it/)**

---

## [Tidekin](tidekin/)

[![Tidekin's three starter species on the reef](tidekin/public/cover.webp)](tidekin/)

Bring your own swimmer to a shared reef or a huge ocean in a voice channel, or settle one on your own while thousands of swimmers live around you. Watch evolution together, from single cells to whole families of species. Spend DNA on new parts, share energy with friends and establish colonies together. Each player can join mid-session with a starter or a species from their own creature lab.

In the lab, train your swimmer to gather food, find sunlight or hunt. Save your species and its learned behavior to your Stellarr account.

Play in English or Polish with mouse, keyboard or touch controls. [Try the development build locally](tidekin/README.md#development).

---

## Add an activity to Stellarr

1. Open **Cockpit → Activities** on your Stellarr instance and paste `https://github.com/Arkazzae/StellarrActivities`.
2. Pick a published activity (`SyncTube`, `Whiteboard`, `Arcade Chess`, `Doodle Drift`, `Gif Me a Break`, `Slipstream`, `Pyre`, `Breakwater`, `Tidekin`, `Iron Bastion`, `Pixel Deity`, `Farm it!` or `Terminal Breach`), review its version, download size and permissions, and select **Install and enable**.
3. Start a shared session from a voice channel. For solo play, open **Add a server and more → Solo activities** in the left rail for **Whiteboard**, **Arcade Chess**, **Doodle Drift**, **Slipstream**, **Pyre**, **Breakwater**, **Tidekin**, **Iron Bastion**, **Pixel Deity**, **Farm it!** or **Terminal Breach**.

**Kings Reigns** (`kings-reigns/`) is not in the catalog yet and runs directly from this repository for local preview with `@stellarr/sdk`.

Each published activity updates and uninstalls independently in your library.

[Published releases](https://github.com/Arkazzae/StellarrActivities/releases) · [Contribution guide](CONTRIBUTING.md) · [MIT License](LICENSE)
