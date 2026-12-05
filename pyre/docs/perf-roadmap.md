# Pyre performance roadmap: worker now, Zorza later

Measured on the `feat/pyre-zorza-webgpu` branch with `bench.html`, an Apple M-series
desktop and Chrome (in-app). Reproduce: `npm run build && node tools/serve.mjs`,
then open `http://127.0.0.1:4179/bench.html?fill=100000&tempo=2`. The toggle moves
the step loop between the page thread and `sim-worker.js` without touching the
Zorza presentation.

## Why the frame rate falls off a cliff near 100k

The chamber is a fixed 448 x 252 grid = 112,896 cells and one particle fills one
cell, so 100k particles is an ~89% full chamber. A step walks the whole grid but
pays only for occupied cells and their occupied neighbours (`exchange` returns at
an empty neighbour, empty cells `continue`), so the per-step cost climbs toward
the saturation ceiling: water runs ~22 ms per step at 100k on this desktop. The
page loop is the shipped uncapped catch-up (`main.ts`: `while (accumulator >=
stepMs) world.step()`), so the moment one step costs more than the 25 ms budget
(40 Hz) the backlog can never be paid and the page rate collapses — a cliff, not
a slope. The Zorza presentation is constant work throughout: one sprite carrying
the chamber texture plus overlay lines.

| scenario (100k water unless noted) | fps | page busy/frame | steps/s |
| --- | --- | --- | --- |
| page loop, tempo 1x | 60 | 14.0 ms | 40 |
| page loop, tempo 2x | **6** | **152.0 ms** | 51 (target 80) |
| worker, tempo 1x | 60 | **0.1 ms** | ~40 |
| worker, tempo 2x | **60** | **0.1 ms** | 39 (target 80) |
| page loop, full chamber 1x | 60 | 15.9 ms | 40 |
| worker, full chamber 1x | 60 | 0.1 ms | 37 |

## What the bench proves

The step is the whole cost, and moving it off the page thread removes the cliff
without capping anything: the page degrades to uploading one already-painted
texture (0.1 ms of the 16.7 ms budget) and an over-driven chamber simply steps
slower than the clock instead of eating the frame rate. The worker side keeps
the same cadence and drops only the unpayable backlog (`MAX_CATCHUP`), so a
dragging world stays responsive to messages.

`src/sim-worker.ts` owns `World` + `Raster` and rotates three whole-frame
buffers with the page via transferables: one painted here, one in flight, one
being painted there. No copies on either side, newest frame always wins, no
SharedArrayBuffer — it therefore works without cross-origin isolation, which
the current server (`tools/serve.mjs`) does not send anyway. The simulation
core is already worker-clean: no DOM anywhere in `world.ts` / `raster.ts` and
the PRNG is seeded, so determinism survives the move.

## Measurement hygiene (learned the hard way)

Two runs of the same benchmark disagreed by 2.5x until the noise sources were
found: a leftover test process burning ~200% CPU and a `bench.html` tab left
open (the worker simulates forever at 60 fps). Rules that keep the numbers
honest:

- kill stray `node` test processes and close bench tabs before measuring;
- compare variants **interleaved in one process** (fresh/old chambers stepping
  alternately, medians of 7x150 steps) — machine drift between processes is
  larger than most optimisation wins;
- every pure change passes the golden gate (6 scenes, 32-bit FNV at tick 0/20/40/
  ...) before it is believed. One "equivalent" refactor rounded a double into a
  `Float32Array` cache and the golden caught it instantly; caches over double
  math must be `Float64Array`.

## Micro-optimisation ledger (full 448x252 chamber, this desktop)

| change | water | gas | determinism |
| --- | --- | --- | --- |
| material tables + `nbrTable` (6b27280) | −14% | — | golden identical |
| sealed-face bytes (fdf2ab4) | −2..4% | −2% | golden identical |
| per-block wind/pressure cache (tried, stashed) | ~0% | −3% | golden identical after Float64 fix; 93.8% hit rate |
| **power-scan gate (44de457)** | **−24%** | ~0% (gas does not conduct) | golden identical; 372/372 |

The block cache is the cautionary tale: correct, well-hit, and still not worth
the invalidation surface it adds (six mutators, three bulk paths). Verified
correct — golden identical, verify-mode (recompute every hit, compare) found
zero stale samples across all six scenes — and still reverted, because the hot
`move()` prologue was simply not the bottleneck: the CPU handled it while doing
everything else, so caching it bought nothing on the water scenario that defines
the cliff. It lives in a stash if a future change ever makes the prologue hot
again.

The power-scan gate is the counter-example: an algorithmic skip, not bookkeeping.
Water conducts, so `canLink` passes and `sendsPower` runs all the way to
`conducts()` for every water cell against every neighbour — always false in an
unpowered world. Gating the whole conductor branch on a per-step `powerLive`
verdict (`chargeMax >= tick + PULSE_CYCLE - 3`, or a battery on its firing tick)
took the saturated water chamber from 19.6 to 15.0 ms/step. Gas is untouched
because nitrogen does not conduct and never entered the branch. The gate is
exact, not a heuristic: when `powerLive` is false no cell can emit, so every
`feeds()` answer is false and the scan could only leave `from = -1`. The one
correctness edge is bulk loads that write `chargeUntil`/`kind` behind `set()`'s
back (snapshot, region paste); those resync the counters via `syncChargeState()`.

The remaining wins are structural (worker phases below) — the per-step CPU work
in a saturated chamber is now dominated by real physics (`move`, heat exchange,
column load), which only threading or sleeping regions can cut, not another few
percent of bookkeeping.

## Worker phases from here

1. **Integrate into `main.ts` for solo play. — DONE** (branch commits below).
   The worker became the only simulated `World` owner: `sim-worker-app.ts`
   steps and paints, `sim-link.ts` is the page bridge, and `main.ts` forwards
   every command (session commands, scene/load/paste), asks the host for
   packs (undo, autosave, export), samples (probe, inspector, pipette) and
   frames (transferable rotation, newest wins). The page keeps a dormant
   mirror World that receives the same commands — settings, labels and
   dimensions stay true there — while probes/undo/exports come from the host.
   Shared and linked chambers keep stepping on the page thread; a central
   `hostWanted()` check in the frame loop hands the world over via
   pack/unpack at every mode boundary. Measured in the app: 112,896 water at
   tempo 2× holds **60 fps** (the page loop collapsed to 6 fps at the same
   setting) and the host kept the full 2× cadence.
2. **SharedArrayBuffer.** With COOP/COEP headers (add in `serve.mjs`, verify
   what Stellar hosting allows) the world's typed arrays move into one shared
   block: raster upload needs no messages at all, and the page can read live
   fields for the inspector. Feature-detect `crossOriginIsolated` and fall
   back to the transferable path from this bench.
3. **Row-parallel stepping.** Two heat passes are row-local; `exchange` across
   row borders needs a slack row per worker. 2-4 workers scale the saturated
   chamber past 112k cells — the actual way to simulate "a ton more".
4. **Sleeping regions, orthogonal and cheaper than all of the above.** A full
   but settled chamber costs 22 ms per step forever; deactivating rows no tool
   or neighbour touched for N steps makes a calm chamber cost what an empty one
   costs. Do this regardless of threading.

## Zorza: what to add upstream, in order of payoff

Zorza 0.5.2 is a 2D sprite/line renderer plus input: no compute pipelines, no
storage buffers, and `createEngine2D` keeps `device`/`queue` to itself. The
vendored copy is plain ESM, so a pyre-owned diff is possible, but upstreaming
is better for everyone:

1. **Hand out `device` and `queue`** from `createEngine2D` (already requested
   with adapter-max limits, `gpu/gpu.js`). Ten lines, and apps can attach
   their own compute passes to the same device with no cross-device copies.
2. **Compute as a first-class citizen**: a `createCompute` surface on the
   existing pipeline cache, storage buffers from `gpu/resources.js` (which
   already grows buffers load-time-only), and a mapAsync readback helper —
   the pattern `gpu/timestamps.js` already uses for its MAP_READ buffers.
   Pyre's stencil passes (heat exchange, column load, siphon, row balance)
   are the proof case; they are ~half of a saturated step and embarrassingly
   parallel with red-black ordering for determinism.
3. **Texture-to-texture copies and storage-texture writes** so a compute pass
   can write straight into a display texture and the CPU raster becomes one
   optional layer instead of the mandatory per-frame bottleneck.
4. **An engine that lives on an OffscreenCanvas**: document (or support)
   creating the engine after `transferControlToOffscreen`, so the renderer can
   run inside the simulation worker. Then sim + paint + upload + present share
   one thread and the main thread composites only — zero per-frame messages.
   The pieces fit already: the engine touches the canvas only through
   `getContext('webgpu')`, and `queue.writeTexture` stays synchronous.
5. **Cheap timing by default**: `timestamps: true` and `stats.cpuMs` exist but
   pyre never enabled them; a renderer that always knows its pass time turns
   "is it the sim or the draw?" arguments into a glance at the top bar.
