# Pyre changelog

## Unreleased

- The chamber now presents through [Zorza.js](https://github.com/Arkazzae/zorza.js) and its WebGPU 2D renderer: each painted frame uploads as a live RGBA texture, the airflow, velocity and gravity arrows and the line tool's rubber band draw as scene lines, and screenshots, thumbnails and scene previews read the same bytes. Pyre needs a browser with WebGPU; without one it now says so plainly instead of starting.
- The stage's hands moved to `zorzajs/input` too: every pointer stroke, the two-finger pinch and pan, middle-button panning and the pipette hold now ride the engine's per-frame event queue, coalesced samples included, so a fast stroke paints the path the pointer actually took instead of the chords between browser events. The falling-sand simulation itself stays Pyre's own cellular automaton — Zorza's physics is rigid bodies, not chambers of matter.

- Instruments keep their settings: a firework spark, a thermite burn or a running battery no longer reprograms pumps, sensors, force emitters or gravity stabilisers, and an optical filter keeps the band it was made or tuned to.
- Temperature and pressure sensors follow their description: P-silicon selects above-threshold mode, N-silicon below, for the whole sensor, and a thermostat is never retrimmed by its own pulse.
- The gravity trap holds its gold drop in the middle of the cage: warm air no longer rises without gravity.
- Every fuel lights the same way: a flame, lava or a spark at its side sets it alight, while heat alone needs air beside it. Lithium fizzes for a while before it catches fire.
- Liquids boil, fizz and fire right through: a pot of brine boils from the bottom, soda fizzes from the bottom of the glass, a block of clay fires to its core, quartz grows under brine. A vessel full to the lid builds pressure instead.
- Heat, pumps and drains reach the room wherever they sit on the 4 × 4 air grid; frozen air stays frozen.
- Particles keep their momentum and what they are made of through a change of state; a grain no longer slips through a sieve.
- Burning magnesium lights photocells, a pulse lights a whole noble gas tube, and lava poured into air with the bucket arrives hot.
- A shared chamber stays in step after undo, file loads and joining, and refuses a host running another version of Pyre.

## 0.1.0

- Paint falling sand, water, lava, gases, fire, smoke and more — nearly a hundred materials that pile up, pour, float, sink, melt, freeze, burn, conduct and explode in a 448 × 252 chamber.
- Air carries pressure, wind and shock waves; light refracts through glass and filters; components such as pumps, sieves, pistons, photocells and gravity stabilisers react to what flows past them.
- Read the chamber through seven views: matter, temperature, pressure, flow, gravity, speed and lifetime.
- Start from one of ten experiments or an empty chamber. Pause and step, zoom and pan, undo strokes, and keep chambers and stamps in a library or in `.osyp` files.
- Play together in a voice channel: everyone drawing on one shared chamber, or linked chambers trading particles and pressure waves across a shared edge.
- The interface follows Stellarr's language — English or Polish — and its light or dark theme. Mouse, touch and keyboard all work.
