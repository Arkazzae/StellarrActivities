# Pyre

![Pyre: particle physics sandbox, seven inspection views and ring-linked voice chambers for Stellarr](../docs/pyre/hero.webp)

Pyre puts a 448 × 252 cellular physics chamber inside Stellarr. Draw with 175 reactive materials, probe temperature and air pressure in any single cell, run 15 built-in experiments, or link neighbouring chambers in a voice channel.

![Pyre live demo: slicing the volcano crater wall, pinning the live cell inspector and switching to Temperature and Pressure views](../docs/pyre/demo.webp)

## Real-time matter lab and seven views

![Volcano cross-section with a pinned Cell Inspector next to Pyre's Temperature scale view](../docs/pyre/sandbox-and-views.webp)

- **40 steps/s engine with tempo controls:** Pause, step frame by frame (`.`), or dial simulation speed across `1/4×`, `1/2×`, `1×`, `2×` and `4×`.
- **17 drawing and field tools:** Paint with `Brush` (`B`), `Line` (`L`), `Fill` (`F`), `Rectangle` (`U`), `Select` (`S`) stamps, `Heat` (`H`), `Cool` (`C`), `Wind` (`W`), `Spark` (`I`), `Pressure` (`D`), `Vacuum` (`V`), `Mix` (`M`), `Gravity` (`G`), `Caption` (`T`), `Decor` (`K`), `Picker` (`P`) and `Eraser` (`E`), plus Replace mode (`Z`) and four brush shapes.
- **Ctrl + click cell probe and data views:** Pin the live **Cell inspector** on any particle to watch its phase, temperature, pressure and speed over time, or switch the whole chamber between **Matter** (`1`), **Temperature** (`2`), **Pressure** (`3`), **Flow** (`4`), **Gravity** (`5`), **Speed** (`6`) and **Lifetime** (`7`).

## 175 reactive materials across 15 start experiments

![Start scene picker next to the Density tower experiment and 175-material palette](../docs/pyre/scenes-and-experiments.webp)

Pick **Chamber → New chamber from a scene** to jump straight into one of 15 experiments (`Volcano cross-section`, `Density tower`, `Water cycle`, `Heater and thermistor`, `Ring of light`, `Electrolysis`, `Little planet`, `Compressor`, `Antipowder`, `Fireworks show`, `Crystal grotto`, `Garden`, `Foundry`, `Freezing lake`, or an `Empty chamber`). Browse all 175 palette materials across 15 families (`178` total states including vacuum, plasma and spark), search by name (`/`), star Favourites (`*`), save chambers to your browser library, or export `.osyp` snapshots and PNG screenshots.

## Voice multiplayer, solo mode and locales

Launch Pyre solo or invite up to `8` people in a Stellarr voice channel. Share one lockstep chamber or connect neighbours in a ring of linked chambers where falling grains, flowing fluids, gases, heat and sparks cross chamber edges. Switches automatically between English and Polish in light or dark mode.

## Rendered by Zorza.js in WebGPU (or WebGL 2)

The chamber presents through [Zorza.js](https://github.com/Arkazzae/zorza.js), a zero-dependency engine that starts WebGPU and falls back to WebGL 2 when WebGPU is missing: every frame uploads as a live RGBA texture, while the airflow, velocity and gravity arrows and the line tool's rubber band draw as GPU scene lines. The stage's pointers ride `zorzajs/input` — its event queue, coalesced samples and touch gestures — so fast strokes keep their true path. The cellular simulation of the matter itself stays Pyre's own. This means Pyre needs a browser with **WebGPU or WebGL 2** (a current Chrome, Edge or Firefox); without either Pyre shows a note instead of starting.

## Install in Stellarr

Open **Cockpit → Activities**, paste `https://github.com/Arkazzae/StellarrActivities`, choose **Pyre**, and click **Install and enable**. Start a shared room from a voice channel, or open **Add a server and more → Solo activities → Pyre** to experiment on your own.

[All activities](../README.md) · [Changelog](CHANGELOG.md) · [Releases](https://github.com/Arkazzae/StellarrActivities/releases)
