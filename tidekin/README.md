# Tidekin

![Tidekin, a reef of swimming pixel creatures](public/cover.webp)

Guide a tiny swimmer and its descendants. Eat, find sunlight or hunt, then spend the DNA on the next body. Settle a huge ocean on your own, join friends in shared water or watch life evolve from single cells.

Tidekin 0.5.0 supports **voice channels, calls and personal sessions**. The original interface is in English. Polish is available throughout the game, including names for all three starter species. Use **EN** or **PL** on the title screen. Custom names stay as entered. Standalone play defaults to English. Inside Stellarr the game follows the host locale when you have no override.

## Swim together

Update Tidekin in **Cockpit → Activities** and start a fresh activity from the voice channel. Each person opens **Play together** and picks a starter or a saved species. You can also build a swimmer in **Creature lab** and select **Join as**. Everyone plays on the same map, including anyone joining mid-session.

- You control your own swimmer. The cream ring marks your body. The map shows teammates in color and sunlight in gold.
- Everyone sees the same food, sunlight and predators. Each meal or bite on a wild creature gives 2 energy to players within six map units.
- Each player has their own DNA and evolution decisions. Completing the third generation adds a colony to the team score and starts a fresh cycle with the current body.
- Pausing or editing shelters your swimmer while others keep playing. If you die, you respawn with your current body and generation and lose that generation’s DNA. Leaving the reef only removes your swimmer.
- **Play solo** starts an ocean of your own from the same channel. The shared water carries on without you.
- Stellarr chooses the host and takes care of reassignment. A short connection loss keeps your place during the SDK grace period. A host change can briefly interrupt movement.

The channel receives the selected swimmer’s name and body. Your other species, training history and saved brains stay private. The activity imposes no extra seat cap.

### Larger maps

A channel starts on the reef. The host can select the player count on the title screen and then **Change the map**:

| Map | Units across | Creatures |
| --- | --- | --- |
| Reef | 62 | About 20 |
| Bay | 320 | About 350 |
| Sea | 640 | About 1,500 |
| Ocean | 1,280 | About 6,000 |

The three larger maps have the five waters of the [solo ocean](#solo-ocean). Press **M** for the map, which always shows the other players. The host also decides about the life on them:

- **Evolves around you** starts with single cells. The water beyond the players' view evolves four times faster than they swim.
- **Already evolved** places creatures like those of a solo ocean, more advanced the further they live from the middle.
- **Mutations** and **Food** set how often offspring differ and how much grows. The same **Seed** gives the same terrain.

Players who are in the water move to the new map with their current body. DNA, generations, colonies and PvP work the same on every map.

### Optional PvP

New reefs start with PvP off. The host can select the player count on the title screen or open **Pause** during play and toggle **PvP**. The setting applies to everyone immediately and survives a change of host.

Choose **Snapjaw** or add a working jaw in the lab. Touch another player with your jaw to bite. A hit earns 3 DNA and can sever cells. Spikes hurt other players and push them away, but earn no DNA. It gives no shared energy. Colonies still count toward the same team score.

The shield timer shows bite protection. It lasts 12 seconds on joining, 3 seconds after evolving or respawning, and 1.5 seconds after taking a hit. Biting another player successfully ends your own protection. Paused swimmers and anyone editing an offspring stay safe.

## Solo ocean

Choose **Play** to begin as Nibbler in the middle of an ocean 1,280 units across. Follow the green pellets and watch for red rings around predators. Each meal earns 1 DNA, or 2 for the orange pellets of the vents and the deep. A successful bite earns 3 DNA. A working leaf earns 1 DNA per second inside a golden pool, which shrinks while leaves use it. Your swimmer grows with its DNA, by up to 30% per generation. A larger body bites harder and costs more energy.

The bar under your DNA shows the way to the next generation. The first generation needs 8 DNA and each later one 8 more, up to 56. When it is full, [lay an egg](#eggs).

Every seed creates a different ocean with the same five waters:

| Water | What to expect |
| --- | --- |
| Lagoon | Calm home water with plenty of sunlight |
| Kelp forest | The most food and the most swimmers |
| Tidal current | A steady flow that carries everyone along |
| Vent field | Rich food between thick rock walls |
| The deep | Rich food in the dark. Your sense range decides how far you see |

Hatching an egg in a water for the first time founds a colony there. Settle all five to win, then keep exploring if you like. Coloured squares on the rim of the minimap point to the closest unsettled waters. Select the minimap or press **M** for the full map. You pause while it is open and the rest of the ocean carries on.

Your relatives live and breed without you. If you die, you take over one of them, wherever it is, and lose the DNA of the current generation. The run ends when nobody is left. Runs last for one session.

## Watch evolution

Open **Watch evolution** on the title screen, choose a map and start. Every creature begins as a single cell. Offspring sometimes mutate and whatever finds enough food, light or prey breeds again. When a line has drifted far enough from its ancestors, it founds a family with a name of its own.

- Drag to move, and scroll or pinch to zoom from the whole map down to one creature. Close up, creatures run on the full physics of the game.
- Click a creature to follow it. The card shows its parts, age, generation and ancestors. When it dies, the card moves on to its youngest child or closest relative. **Family** points out all of its relatives.
- Run time at ¼× to 256×. Above 4× all creatures use the light background simulation.
- The counter at the top opens the population, with its history, the largest families and events such as a new family or the first body of four cells.

In a voice channel, choose **With the channel** to watch the same water together. It needs one of the [larger maps](#larger-maps), which the host can start right there. Everyone moves their own camera, and labels show where the others are looking. The host sets the speed. **Jump in** takes you into the water while the rest keep watching. Time runs at normal speed for as long as anybody swims.

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | Drag, WASD or arrows | Drag |
| Zoom | Mouse wheel, + and - | Pinch |
| Whole map | F | Map button |
| Pause, one step | Space, . | Buttons |
| Speed | 1 to 6 | Buttons |
| Population | P | Counter at the top |
| Hide the controls | H | Eye button |

An ocean you watch on your own lasts until you leave it.

## Contact

Everything happens on touch, for wild swimmers and players alike.

- A jaw bites whatever it reaches on its side of the body. Wild hunters brace for a moment first, so you can dodge.
- Spikes hurt whoever touches them and throw them back. Venom in the same cell poisons them too.
- Relatives never hurt each other, and wild swimmers are safe from the spikes of their own species.

A severed cell only grows back when more than half of the body is leaf. For any other creature it is gone until the next generation. It dies on losing its first cell, its last motor or its last way to feed.

## Eggs

Fill the DNA bar, keep at least 25 energy and press **E** to lay an egg. Laying takes 12 energy and some room to swim.

1. Swim three laps around the egg, inside the ring. The lights on the ring show the progress. Turning back unwinds it.
2. Keep hunters away. They smell the egg from half a unit per DNA you carry, up to 20 units. The ring turns red when one is close.
3. Press **E** again once the egg is warm to design the offspring that hatches from it.

An egg survives two bites. If it gets a third one, or you swim more than 30 units away, you lose half of this generation's DNA. In co-op the egg is safe while you pause.

## Evolution

Select a cell and use the plus buttons to grow its parts. The number on the button is the price in DNA. A cell holds ten pips and grows with each one. The numbers on the right show what changes before you hatch.

- Select a plus on the body to choose a place for a new cell, then pick its first part. Bodies have up to eight cells and each one costs more than the last.
- Drag a part from the shelf onto a cell or an open socket. Drag an attached cell to move it for free.
- The minus button sells a pip for its full price. **Undo** or Ctrl/Cmd+Z reverts the last change.
- Solo offspring keep unspent DNA. In co-op it is lost when you hatch.

| Action | Desktop | Touch |
| --- | --- | --- |
| Swim | Mouse, WASD or arrows | Drag |
| Dash | Click or Shift | Dash |
| Brake | Hold Space | Release to coast |
| Lay an egg, evolve | E or the gold button | Gold button |
| Look from further away | Mouse wheel, + and - | Pinch |
| Map (solo and larger maps) | M or the minimap | Minimap |
| Pause | Esc or pause button | Pause button |

## Creature lab

Pick a species, attach up to eight cells in total, then select and drag a non-root cell or use the angle slider to move it. Each cell has its own size and 100% split between ten traits. Increasing one share reduces the others proportionally. Most traits need a 10% share. Eyes work at any positive share. A leaf competes with the jaw in the same cell.

**Training** runs local reinforcement learning on the same physics as the game. Choose a goal, a habitat and 250, 1,000 or 2,000 episodes. Editing a body or changing its training task resets the draft's policy. Training an unchanged species continues from its current values. Cancel keeps the previous brain.

Save up to ten custom species with their brains. Stellarr stores them in private account progress. The standalone preview uses local browser storage. Runs themselves last for one session.

## How the ocean lives

A solo ocean starts with almost 6,000 swimmers. Each one is an individual with a body, a position and an energy level. The further from home, the longer its lineage has evolved.

- Within about 34 units of the player, swimmers run on the full 30 Hz physics with their own learning.
- Everywhere else a swimmer is a light record, updated about every 1.5 seconds. It feeds from the local supply, basks, hunts its neighbours, breeds and dies. Some wild offspring mutate, using the same prices as the player.
- Records become full swimmers when the player comes close and records again when the player leaves. They keep their identity, energy and what they learned.
- Abundant species breed more slowly and families keep to their own stretch of water. If a role falls below 45% of its starting number, newcomers arrive.

Terrain, food limits and pools follow from the seed. The same seed and inputs replay the same ocean.

Where life evolves from single cells, prey that is larger or faster than its hunter gets away more often, and small prey makes a small meal. This keeps all three ways of life going. A family is everyone whose body is within nine pips of its founder's and who feeds the same way.

## How the reef works

A new co-op reef starts with 20 non-player swimmers, shuffled by seed. There are 8 Nibblers, 5 Sunwisps and 3 Snapjaws, plus a mutant of each species and one randomized viable swimmer. That gives a mix of 80% authored, 15% related variants and 5% wild.

Each starter was trained for 2,000 episodes. The scores below count successes on the same 100 held-out encounters before and after training, with learning and exploration disabled. They measure performance on short training tasks. A full adventure lasts much longer.

| Species | Goal | Starting habitat | Before | After |
| --- | --- | --- | --- | --- |
| Nibbler | Eat a pellet and survive | Lagoon | 87% | 91% |
| Sunwisp | Spend a second in sunlight and survive | Kelp forest | 65% | 85% |
| Snapjaw | Bite moving prey and survive | Tidal current | 35% | 100% |

Each AI swimmer has an independent Q-table and keeps learning. It selects a high-level action such as fleeing or chasing. Steering and collisions run in the simulation. The player supplies manual inputs. In solo mode, when you evolve, your former swimmer becomes autonomous and a child with the same role inherits a copy of the parent's current table. In co-op your offspring replaces your current swimmer.

## Development

Use Node 26 and pnpm 12. Run these commands in `tidekin/`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the title screen](http://127.0.0.1:5193/), [the lab in Polish](http://127.0.0.1:5193/?lab&lang=pl), [an ocean to watch](http://127.0.0.1:5193/?watch&size=320&seed=7) or [a repeatable start](http://127.0.0.1:5193/?play&seed=31&lang=en).

| Command | Purpose |
| --- | --- |
| `pnpm test` | Check the simulation, ocean, evolution, prices, genetics, learning, catalog, languages and the channel protocol |
| `pnpm test:browser` | Build and test desktop and mobile layouts, evolution and the map, then exercise private progress in the Stellarr simulator. Requires Chrome or a Playwright channel selected with `CHROME_CHANNEL` |
| `pnpm train` | Rebuild the three starter policies in `src/brains.json` |
| `pnpm sdk:dev` | Launch the personal activity in the SDK preview |
| `pnpm sdk:voice` | Open [the channel preview](http://127.0.0.1:5195/) in separate tabs to play together |
| `pnpm test:room` | Build and test three independent accounts, a touch client, late joining, reconnection and host migration. Then watch, swim and change the host on a larger map |
| `DEDICATED=1 pnpm test:room` | Repeat the channel test on a dedicated activity origin |
| `pnpm sdk:validate` | Build and validate the distributable files |

To create a local release ZIP, run `pnpm install --frozen-lockfile` and `bash scripts/check-activity.sh tidekin` from the repository root. The archive and release manifest appear in `dist/tidekin/`.

The 30 Hz simulation runs independently of rendering. ZorzaJS 0.8.1 handles the camera and sprites, with a software canvas fallback. Stellarr SDK 0.6.3 serves its runtime through the host. In voice sessions the elected host applies each account’s inputs and broadcasts world snapshots. The room keeps a checkpoint with the roster, active bodies and ecosystem for late joiners and host migration.

A larger map is too big to broadcast. The host sends each member only what is in front of their camera: full detail up close, bodies or dots from further away. Bodies are sent once and then referred to by number. Every 12 seconds the host compresses the whole ocean into the room state, at most 170,000 characters, for whoever becomes the next host.

Artwork is generated from the swimmer and reef renderers. Third-party license notices for ZorzaJS, Pixelify Sans, Atkinson Hyperlegible and pixelarticons are in [public/licenses](public/licenses/).
