# Tidekin

![Tidekin, a reef of swimming pixel creatures](public/cover.webp)

Guide a tiny swimmer through three generations. Eat, find sunlight or hunt, then decide which traits to pass on. Join friends on a shared reef or play a solo adventure.

Tidekin 0.3.0 supports **voice channels, calls and personal sessions**. The original interface is in English. Polish is available throughout the game, including names for all three starter species. Use **EN** or **PL** on the title screen. Custom names stay as entered. Standalone play defaults to English. Inside Stellarr the game follows the host locale when you have no override.

## Swim together

Update Tidekin in **Cockpit → Activities** and start a fresh activity from the voice channel. Each person opens **Join reef** and picks a starter or a saved species. You can also build a swimmer in **Creature lab** and select **Join as**. Everyone plays on the same map, including anyone joining mid-session.

- You control your own swimmer. The cream ring marks your body. The map shows teammates in color and sunlight in gold.
- Everyone sees the same food, sunlight and predators. Each meal or bite on a wild creature gives 2 energy to players within six map units.
- Each player has their own DNA and evolution decisions. Completing the third generation adds a colony to the team score and starts a fresh cycle with the current body.
- Pausing or editing shelters your swimmer while others keep playing. If you die, you respawn with your current body and generation and lose that generation’s DNA. Leaving the reef only removes your swimmer.
- Stellarr chooses the host and takes care of reassignment. A short connection loss keeps your place during the SDK grace period. A host change can briefly interrupt movement.

The channel receives the selected swimmer’s name and body. Your other species, training history and saved brains stay private. The activity imposes no extra seat cap.

### Optional PvP

New reefs start with PvP off. The host can select the player count on the title screen or open **Pause** during play and toggle **PvP**. The setting applies to everyone immediately and survives a change of host.

Choose **Snapjaw** or add a working jaw in the lab. Face another player at close range and click, press **F** or tap **Bite**. A hit earns 3 DNA and can sever cells. It gives no shared energy. Colonies still count toward the same team score.

The shield timer shows bite protection. It lasts 12 seconds on joining, 3 seconds after evolving or respawning, and 1.5 seconds after taking a hit. Biting another player successfully ends your own protection. Paused swimmers and anyone editing an offspring stay safe.

## First swim

In solo mode, choose **Play** to begin as Nibbler. Follow the green pellets and watch for red rings around predators. Each meal earns 1 DNA. A successful bite earns 3 DNA. A working leaf earns 1 DNA per second inside a golden pool.

Reach 8 DNA with 25 or more energy to edit the first offspring. Keep the existing body or add up to one cell. Repeat at 12 DNA, then reach 16 DNA in generation three to settle the reef.

| Action | Desktop | Touch |
| --- | --- | --- |
| Swim | Mouse, WASD or arrows | Drag |
| Bite with a jaw | Left click or F | Bite |
| Dash | Right click or Shift | Dash |
| Brake | Hold Space | Release to coast |
| Divide | E or Evolve | Evolve |
| Pause | Esc or pause button | Pause button |

Severed cells lose their function until they regrow. A swimmer that loses its only motor has to wait for it to grow back. In solo mode, a surviving relative can carry on the run if the active swimmer dies.

## Creature lab

Pick a species, attach up to eight cells in total, then select and drag a non-root cell or use the angle slider to move it. Each cell has its own size and 100% split between ten traits. Increasing one share reduces the others proportionally. Most traits need a 10% share. Eyes work at any positive share. A leaf competes with the jaw in the same cell.

**Training** runs local reinforcement learning on the same physics as the game. Choose a goal, a habitat and 250, 1,000 or 2,000 episodes. Editing a body or changing its training task resets the draft's policy. Training an unchanged species continues from its current values. Cancel keeps the previous brain.

Save up to ten custom species with their brains. Stellarr stores them in private account progress. The standalone preview uses local browser storage. Runs themselves last for one session.

## How the bay works

A new bay starts with 20 non-player swimmers, shuffled by seed. There are 8 Nibblers, 5 Sunwisps and 3 Snapjaws, plus a mutant of each species and one randomized viable swimmer. That gives a mix of 80% authored, 15% related variants and 5% wild.

Each starter was trained for 2,000 episodes. The scores below count successes on the same 100 held-out encounters before and after training, with learning and exploration disabled. They measure performance on short training tasks. A full adventure lasts much longer.

| Species | Goal | Starting habitat | Before | After |
| --- | --- | --- | --- | --- |
| Nibbler | Eat a pellet and survive | Lagoon | 88% | 100% |
| Sunwisp | Spend a second in sunlight and survive | Kelp forest | 61% | 83% |
| Snapjaw | Bite moving prey and survive | Tidal current | 20% | 89% |

Each AI swimmer has an independent Q-table and keeps learning. It selects a high-level action such as fleeing or chasing. Steering and collisions run in the simulation. The player supplies manual inputs. In solo mode, when you divide, your former swimmer becomes autonomous and a child with the same role inherits a copy of the parent's current table. In co-op your offspring replaces your current swimmer.

## Development

Use Node 26 and pnpm 12. Run these commands in `tidekin/`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the title screen](http://127.0.0.1:5193/), [the lab in Polish](http://127.0.0.1:5193/?lab&lang=pl) or [a repeatable start](http://127.0.0.1:5193/?play&seed=31&lang=en).

| Command | Purpose |
| --- | --- |
| `pnpm test` | Check the simulation, genetics, learning, catalog and languages |
| `pnpm test:browser` | Build and test desktop and mobile layouts, then exercise private progress in the Stellarr simulator. Requires Chrome or a Playwright channel selected with `CHROME_CHANNEL` |
| `pnpm train` | Rebuild the three starter policies in `src/brains.json` |
| `pnpm sdk:dev` | Launch the personal activity in the SDK preview |
| `pnpm sdk:voice` | Open [the channel preview](http://127.0.0.1:5195/) in separate tabs to play together |
| `pnpm test:room` | Build and test three independent accounts, a touch client, late joining, reconnection and host migration |
| `DEDICATED=1 pnpm test:room` | Repeat the channel test on a dedicated activity origin |
| `pnpm sdk:validate` | Build and validate the distributable files |

To create a local release ZIP, run `pnpm install --frozen-lockfile` and `bash scripts/check-activity.sh tidekin` from the repository root. The archive and release manifest appear in `dist/tidekin/`.

The 30 Hz simulation runs independently of rendering. ZorzaJS 0.8.1 handles the camera and sprites, with a software canvas fallback. Stellarr SDK 0.6.3 serves its runtime through the host. In voice sessions the elected host applies each account’s inputs and broadcasts world snapshots. The room keeps a checkpoint with the roster, active bodies and ecosystem for late joiners and host migration.

Artwork is generated from the swimmer and reef renderers. Third-party license notices for ZorzaJS, Pixelify Sans and pixelarticons are in [public/licenses](public/licenses/).
