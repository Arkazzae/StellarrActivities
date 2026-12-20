# Tidekin

![Tidekin, a reef of swimming pixel creatures](public/cover.png)

Guide a tiny swimmer through three generations. Eat, find sunlight or hunt, then decide which traits to pass on. Your parents stay in the water and can take over if you die.

Tidekin 0.1.0 is a **solo Stellarr activity**. The original interface is in English. Polish is available throughout the game, including names for all three starter species. Use **EN** or **PL** on the title screen. Custom names stay as entered. Standalone play defaults to English. Inside Stellarr the game follows the host locale when you have no override.

## First swim

Choose **Play** to begin as Nibbler. Follow the green pellets and watch for red rings around predators. Each meal earns 1 DNA. A successful bite earns 3 DNA. A working leaf earns 1 DNA per second inside a golden pool.

Reach 8 DNA with 25 or more energy to edit the first offspring. Keep the existing body or add up to one cell. Repeat at 12 DNA, then reach 16 DNA in generation three to settle the reef.

| Action | Desktop | Touch |
| --- | --- | --- |
| Swim | Mouse, WASD or arrows | Drag |
| Bite with a jaw | Left click or F | Bite |
| Dash | Right click or Shift | Dash |
| Brake | Hold Space | Release to coast |
| Divide | E or Evolve | Evolve |
| Pause | Esc or pause button | Pause button |

Severed cells lose their function until they regrow. A swimmer that loses its only motor has to wait for it to grow back. A surviving relative can carry on the run if the active swimmer dies.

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

Each AI swimmer has an independent Q-table and keeps learning. It selects a high-level action such as fleeing or chasing. Steering and collisions run in the simulation. The player supplies manual inputs. When you divide, your former swimmer becomes autonomous and a child with the same role inherits a copy of the parent's current table.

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
| `pnpm sdk:validate` | Build and validate the distributable files |

To create a local release ZIP, run `pnpm install --frozen-lockfile` and `bash scripts/check-activity.sh tidekin` from the repository root. The archive and release manifest appear in `dist/tidekin/`.

The 30 Hz simulation in `src/sea.js` and `src/bay.js` runs independently of rendering. ZorzaJS 0.8.1 handles the camera and sprites, with a software canvas fallback. Stellarr SDK 0.6.3 serves its runtime through the host. Co-op is planned for a later version.

Artwork is generated from the swimmer and reef renderers. Third-party license notices for ZorzaJS, Pixelify Sans and pixelarticons are in [public/licenses](public/licenses/).
