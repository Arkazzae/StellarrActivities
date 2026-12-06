# Pyre ↔ Powder Toy parity audit

Working notes for the physics-parity pass: where Pyre already matches The Powder
Toy (master branch, read from source), where it deviates on purpose, and what
remains. Temperatures quoted in °C (TPT source is Kelvin: subtract 273.15).

The reference is TPT master: where it defines a behaviour, Pyre matches it or
records why it does not. But parity is not a ceiling — where Pyre's own
mechanics are better for its players, they stay and the deviation is
deliberate: PV = nRT (heat really presses on a sealed room), columnLoad
(liquid heads really push), the paste's hysteresis band, and the ±12 air
scale with proportionally mapped thresholds.

## Verified parity (same numbers, same shape of rule)

| behaviour | TPT | Pyre |
| --- | --- | --- |
| water boils / freezes | 99.85 / 0 °C | `boilingAt`, 0 °C |
| water+rock erosion | 1/1000 a step while moving ≥0.5 | same, same speed gate |
| brine↔fresh wandering | 1/2000 | same |
| salt→brine on ice/snow | 1/200 (ICEI), 1/333 (SNOW) | brine point, salt counted |
| ice crushed by pressure | pv > 0.8 → snow | same |
| oil boils off | 59.85 °C | 60 °C |
| fire ionises | 2499.85 °C | `FIRE_IONIZATION` |
| fire dies to smoke | below 625 K | below 145 °C via cooling |
| water douses fire | by cooling (master); legacy self-kill 1/30 | cooling only (master parity) |
| sand melts | 1699.85 °C | same |
| stone/gravel melts | 709.85 °C | same (gravel) |
| wax melts | 45.85 °C | 46 °C |
| lava default temp | 1500 °C | same |
| coal burn suppressed by pressure | pv > 4.3 | fixed in `d757ad6` |
| sponge drink gate | \|pv\| ≤ 3 | fixed in `d757ad6` |
| wood ignites | 599.85 °C direct, else Flammable roll | 245 °C (see gaps) |
| plant photosynthesis | CO₂/smoke in, O₂ out, 1/50 water copy | same shape |
| deuterium concentration | 10000/(temp+1) ceiling | same formula |
| TNT flood chain | flood_prop | same shape |

## Deliberate deviations (Pyre's own design, do not "fix")

- **Pressure-scaled boiling** (`boilingAt = 100 + 1.5·p`, oil likewise): TPT's
  water and oil boil at fixed points; Pyre lets a sealed pot build pressure.
- **Snow and ice melt points**: TPT turns snow to steam above −21.1 °C and ice
  to water above −21.1 °C (table quirks); Pyre melts snow at 0 °C and ice at 0
  or the brine point — real-world behaviour, used by the frost scenes.
- **Wood carbonises in air** above 380 °C; TPT carbonises only under vacuum
  (pv ≤ −10) above 500 °C. Pyre's path is easier but covers the outcome.
- **Fire lifetime**: Pyre 18–48 steps, TPT 120–169. Pyre's fires are short by
  design (fast sandbox loops); changing it would re-balance every fire scene.
- **Conduct scale**: Pyre's `conduct` is its own 0–1 scale, not TPT's
  HeatConduct/250; ordering is preserved where it matters, not the numbers.
- **Dousing**: no instant fire-kill by water in either (master parity); the
  1/30 self-kill is TPT legacy mode only.

## Remaining gaps, in priority order

1. ~~Ignition system shape~~ — **closed**: `kindles` now rolls TPT's
   `Flammable + pv·10` out of 1000 from the per-step `nearFlame` mask
   (radius 2), gunpowder/dust/vapour add the explosive quarter-pressure on
   catch, and matter TPT never lists as flammable keeps its one-cell touch.
   What stays Pyre's: the direct `HighTemp` thresholds per rule (wood 245 vs
   TPT's 600) are Pyre's balance, not the source's.
2. ~~Lava pressure transmutation bands~~ — **closed**: the >10 roll now grows
   TPT's whole ore table (gold, quartz, uranium, tungsten, iron) out of rock
   melt under the heaviest pressure. TPT's titanium and broken-metal paths
   have no Pyre counterpart and stay out; its −200 platinum path sits far
   below Pyre's −12 pressure floor and is unreachable by construction. The
   source's finer sub-bands (≤50 / ≤75 / ≤100) collapse into the one roll on
   Pyre's ad hoc pressure scale, noted in the rule's comment.
3. ~~Ignition radius 2~~ — closed with (1).
4. ~~GEL stickiness~~ — **closed**: gel now pulls its velocity toward the gel
   beside it, scaled by how dry it is (TPT's 1 − tmp/100 over a saturation of
   100, damped a tenth), read against Pyre's pore count for the same shape.
5. **ICEI ctype FRZW self-cooling** is already parity: Pyre's frost marker
   (`content = FROST`) cools the ice −1 K a frame down to −200 and creeps the
   frost into touching water at 1/14, the source's shape. **SPNG denom vs
   poreLimit** remains a deliberate design choice — outcome-close, mechanics
   differ.
6. **RNG call order**: TPT's `rng.chance` sequences differ from Pyre's
   `w.random()` usage, so probability-driven parity is statistical, never
   bit-exact, without a full order rewrite. Not pursued.

## Fixed during this pass

- The Newtonian field crushes matter — TPT's gravtot path: the source checks,
  per element with a HighPressureTransition, whether the field's magnitude
  (gravtot = |forceX| + |forceY|) beats a quarter of the pressure threshold
  and crushes the cell if it does — an alternative trigger to the pv path,
  not a separate one. Pyre's stabiliser wells produce that field, and the
  Compression section left this open "until radial gravity lands"; radial
  gravity has landed and the field has been in since the enable stage, so
  the path is now ported. Pyre's `fieldCrush` reads |gx| + |gy| at the cell's
  block over the mapped pressure threshold divided by four, and brick, freeze
  powder and oil vapour carry it alongside their pv trigger — TPT BRCK, FRZZ
  and GAS all have the gravtot path. Brick is the clean reference
  (ambient-stable, so only the field can turn it): three tests cover the
  crush, the enable gate (off, the field rests and brick survives) and the
  quarter-threshold (a weak field far from the well leaves brick alone).
  Freeze powder and oil vapour carry the same formula but their ambient
  warmth-depletion and condensation confound a clean isolation, so brick
  verifies the mechanism. Rock's sustained crush, paste's hysteresis, diesel's
  compound temperature trigger, the shields (structure, top tiers blast-proof)
  and the charges (ignition) stay deferred — their crush semantics do not
  translate to an instant field trigger without ad hoc invention. Golden
  identical: no scenario carries a pump, so gravtot is zero and nothing
  crushes by field alone.
- The Newtonian gravity enable: TPT governs its whole gravity subsystem
  with one switch — EnableNewtonianGravity creates and destroys the solver
  itself, and its prefs default it off. Pyre now carries the same enable
  as a chamber setting: on, the gravPump and gravityBomb sources feed the
  Poisson solver and the field pulls the loose particles — antipowder
  answering backwards, as TPT's ANAR NewtonianGravity −1 says; off, the
  flip quenches the field at zero at once (TPT's gravOut = {}), no step
  wakes it again, and the pump bookkeeping waits for the enable's return.
  The cage mask never waits for the switch — TPT's gravWall shielding
  lives in the air system, not behind this one. Pyre keeps the enable on
  by default, unlike TPT's off-by-default prefs: Pyre's stabiliser and
  bomb are palette citizens, not niche elements, and a loaded chamber must
  keep its field — the golden hashes stayed identical through the stage.
  The settings panel gained the section (On / Off, marked like every other
  setting and counted in the changed total), both catalogs gained the four
  keys, and the setting travels in snapshots and resumes identically.
  Three new tests: the flip rests the field and the grains hang frozen
  where it left them until the enable returns and hauls them in; antipowder
  answers the field backwards; and a snapshot resumed with the enable off
  keeps the field asleep.
- `d757ad6` — coal pressure suppression (pv > 4.3) and the sponge drink gate
  (|pv| ≤ 3), with parity tests.
- `9f10ed8` — the ignition roll from a radius-2 flame family.
- `9c2c04a` — the whole ore table under lava's heaviest pressure.
- `84170ce` — gel stickiness.
- Steam condensation gained its dew point: saturated steam (within eight
  degrees of sub-boiling air) now rains out on its own, the way TPT's
  temperature table rains WTRV without asking for a cold neighbour. Before,
  Pyre's steam at 60 °C in 55 °C air sat in the room forever; TPT's condenses
  on temperature alone below 97.85 °C.
- Gases now diffuse: every gas carries TPT's per-element `Diffusion`
  coefficient (WTRV .75, FOG .99, HYGN 3, OXYG 3, CO2 1, PLSM .3, GAS .75;
  SMKE and FIRE are 0 and hold their shape on wind and buoyancy alone), and
  each step takes a uniform sideways kick of ±d — the source kicks vx and vy
  alike, but buoyancy owns Pyre's vertical, so the kick lands on the drift.
  The golden hashes moved on the three gas scenes (boil, gas-heat, fire) and
  nowhere else; the baseline was rebased. This exposed a real engine race: a
  fuel whose ignition was queued could be density-swapped out from under its
  own flame before the queue applied (the lithium test lost its ignition
  twice to bubbling water), so a queued cell is now held against swaps for
  the rest of the step — "a fuel that just caught stays put" finally holds.
- The two-stage steam (invisible vapour then visible steam) that was briefly
  prototyped does not exist in TPT master and was reverted before shipping:
  WTRV *is* the steam ("Steam. Produced from hot water."), the `ST` in its
  `LowTemperatureTransition` is TransitionConstants.h's sentinel for
  "handles its own transition", and the source's special code rains WTRV
  straight to DSTW, or RIME below 0 °C. Pyre's single Para is the WTRV.
  Where TPT's rain is always distilled, Pyre's keeps the source liquid's
  identity through the cycle and purifies through the salt rule instead —
  the same separation, different bookkeeping.
- Ordnance: NITR (nitroglycerin) and PLEX (C-4) ported with TPT's
  Explosive&2 — the engine's generic pressure trigger, mapped 2.5 → 1.25 at
  Pyre's ±12 ceiling — plus their 673 K self-burn, their certain flame roll
  at Flammable 1000, and the CLST + NITR recipe that turns clay and nitro
  into two bangs on contact, no roll and no heat asked for. Neutrons pass
  through C-4 for free, as PROP_NEUTPENETRATE says. The port also fixed a
  silent wrap: FLAMMABLE lived in a Uint8, so gunpowder's and oil vapour's
  600 had been running as 88 all along; the table is Uint16 now and keeps
  the source's whole numbers, with a test pinning them.
- Exotics: MERC and DMND are in. Mercury is the heavy conducting liquid
  whose volume moves with temperature — cold mercury soaks its neighbours
  into one fat bead, warm mercury splits the excess into fresh drops beside
  it (the source keeps a condensed volume in tmp under a 10000/(T+1) − 1 cap
  over kelvin; Pyre keeps the shape, drops the source's random dither on the
  cap and starts fresh drops at zero volume instead of ten, which only
  matters for mercury born above 720 °C). Neutrons pass through it — TPT's
  PROP_NEUTABSORB has no counterpart in Pyre's neutron rule, which ignores
  everything it does not react with, mercury included. Diamond is
  indestructible by absence: no melting, pressure or burning table in Pyre
  touches it, it conducts heat better than anything else in the palette, and
  the optics bench bends light through it at its true 2.42.
- The acid cluster: ACID and CAUS are in. The source's Hardness is how
  eagerly a material dissolves, and Pyre's new acid table carries the
  number for every material it has — rust 50, iron and filings 49, the
  ices and waters 20, wood 16, nitro 3, the machines and the noble metals,
  glass, quartz and diamond 0 — rolled out of 1000 against every contact
  within radius 2. The acid pays (60 − Hardness)·7 degrees per bite and
  spends one of its 75 lives; spent acid dies on the first thing it cannot
  dissolve, and acid within two cells trades life with acid, so a pool keeps
  its young. A charge it touches — nitro, C-4, gunpowder — sets both cells
  alight; steam turns it caustic one step in 250; lithium gives up its
  hydrogen instead of dying. Caustic is the same eater as a gas, minus the
  charge trigger and the lithium quirk, born of acid meeting steam. Two
  source details Pyre does not carry: the RBDM/LRBD triggers (no Pyre
  counterpart) and the parts_avg glass guard, redundant once glass rolls a
  hard zero — the source protects CLNE and PCLN with a whitelist where
  Pyre's table carries their zeros. (CAUS's GAS→RFRG conversion waited for
  the refrigerant and is in with it.) Acid's and caustic's life is a
  dissolution budget, not a countdown, so age() leaves them be like
  deuterium's concentration.
- The soap: SOAP is in, the last big material of the master diff — a
  liquid that foams under pressure and floats. Plain soap stirred past
  |pv| 0.25, the source's 0.5 halved like every small trigger, becomes a
  bubble with the source's born counter of ten, spent by the age clock like
  any other life field. A bubble rises while it is warmer than the source's
  freezing point, 248.15 K — −25 °C — trading places with the empty or
  gaseous cell above through the existing swapParticles, a cell a step:
  the source's steady buoyant vy of −0.1 cannot be Pyre's rate, because a
  liquid that falls one cell a step cannot float at a tenth of one, and the
  full hop is the only rate that floats. The source's mate chains,
  relinking and spring forces live in float positions the Pyre grid does
  not have; the grid's reading of them is the foam's cohesion — a bubble
  with no bubble beside it, once its counter has run out, is alone, and
  alone it is no bubble: it settles back into plain soap, exactly as the
  source's one-sided chains burst, and pressure re-foams it at once in the
  oscillation the source has too. Bubbles that reach the ceiling and stand
  alone collapse there, as the debug run showed they must. With oil within
  radius two the soap shares its momentum, drift and fall averaged both
  ways — the source's foam averaged against the gravity field. The deco
  colour wash and the virus cure have no Pyre counterparts: the soap washes
  nothing but the air. Six tests: the quiet liquid, the foam and its
  counter, the climb, the frozen foam that stays, the alone grain melting
  back while the locked pair stands (lids and side walls, because a liquid
  spreads sideways before a bubble can rise), and the oil's shared
  momentum.
- The crystal and the accelerator: LCRY and ACEL are in. LCRY is the
  charge-state machine — state in meltProduct (dark, discharging, charging,
  full), charge in life, climbed and drained by hand at two a step with the
  age clock standing down for it, as for the fuse powder. A live krzem P
  beside it wakes a dark crystal into charging and a live krzem N pulls a
  full one into discharging; the source reads these from its travelling
  PSCN and NSCN sparks at |offset| < 2, and Pyre reads the silicon itself
  at the same reach, without the spark in between. The machine runs with
  the source's C fallthrough — charging and full both turn dark neighbours
  into charging, discharging and dark both pull full neighbours into
  discharging — so a charged row lights cell by cell and calms the same
  way. The source's tmp2, the render copy of the charge, is Pyre's shade:
  dark at zero, bright at ten, so the crystal shows its charge through the
  existing 256-step gradient with no renderer change at all, and set()
  paints it dark on placement so the first frame is not a random grey.
  ACEL is the solid that multiplies momentum: the four orthogonal
  neighbours, unstuck only, by 1.1 each step — the source's constant,
  because its life-scaled path up to elevenfold has nothing feeding it
  life, as in the source. Measured before shipping, the lesson of the wind
  applied: a sand grain alone stands at row 15 after eight steps, flanked
  by accelerators at row 18 — the multiplication compounds against the
  0.9 damping and the gain is real, so it ships. Pyre's momentum lives in
  drift and fall and the movement pass clamps both, so the rule only
  multiplies; the source's MAX_VELOCITY rescue is Pyre's own clampSpeed.
  LOVE stays out on purpose: it is MenuVisible 0 — an easter egg outside
  the 195 menu elements — driven by a bespoke global pass in Simulation.cpp
  over its own 9×9 rule table, with a partner (LOLZ) Pyre does not know;
  porting it would be porting a private physics, not a menu material.
- The completeness sweep — the campaign's closing: every one of the 195
  element names in the master tarball is now dispositioned. The 175
  menu-visible ones are all ported into Pyre, covered by a documented
  equivalent or mapping, or recorded as a design skip — and DMG is
  verified among the covered: Pyre's demolition material carries its
  radius-25 blast. The 20 hidden ones split the same way: BRAY, RFGL,
  SHD2, SHD3, SHD4, VRSG, VRSS, EMBR, DYST and PSTS are covered by
  equivalents (rayPoint, refrigLiquid, the shield tiers, the virus pair,
  the spark, dead yeast, pressed paste); LOVE and LOLZ (the hidden
  easter-egg pair), BIZG and BIZS (deco variants), SPWN and SPWN2 (the
  stickmen spawners), EQVE — "a failed shared velocity test", master's
  own test debris — MORT (the steam train) and FRZW (the freeze-water
  hybrid, Pyre's freeze powder having its own melt) are recorded skips;
  and LIFE is deferred with its machinery named: a dedicated engine pass
  at Simulation.cpp 3445 and the builtinGol framework — N built-in
  rulesets, multi-state cells, custom rules encoded in paint values —
  while Pyre's WWLD already covers the automaton-on-cells niche with its
  single rule. What remains open in this audit is therefore decisions,
  not work: the documented skips, INVS's traced exclusion, VENT's
  renaming, and the solver ornaments each measured and settled.
- The fan wall: Pyre's own wall type is in — TPT has no fans, and this was
  the last paused item on the wall side. A solid wall segment mirroring the
  chamber wall — density 100, conduct 0, fireproof, acid-proof, sealing air
  like any wall — that knows one way to blow: exactly one open cardinal
  face, in bounds and not a sealed solid; the map runs on beyond the edge,
  so an edge face never counts. Built into the chamber wall it faces the
  room and pushes air into it persistently — the force emitter's corridor
  mechanism, up to fourteen cells, stopping at walls, at a constant gentle
  rate: a steady wind of one and a half (a 0.12 addition a step against
  the faces' 8% damping, landing exactly on the limit) and a shove of three
  hundredths a step on every loose powder, liquid or gas it passes. In the
  open field there is nothing to push against and it stays silent; two or
  more open faces are ambiguous and stay silent too. The blow lives in
  world.ts beside the force emitter, where the speed clamp is available.
  Three tests: the silence in the open field, the steady wind down into a
  room with fireproof lava downstream, and the shove on a sand grain
  shelved along the corridor.
- The base: BASE is in with the corrosive liquor's whole chemistry, and
  the last of the deferred clusters. Its life is the concentration, one
  to a hundred, born at the source's own seventy-six, and the age clock
  stands down for it as for the acids. Water dilutes it on one step in
  twenty — the water cell becomes base at half the concentration and
  pays the enthalpy of mixing in degrees; the acid and the caustic both
  trade their lives for brine, the acid at fifty, the caustic dying
  outright; past seventy the concentrated base saponifies oil into soap;
  past ten it rusts the solid conductors — the source's breakable metal
  becoming Pyre's rust, the one honest translation of the breakage half —
  and slowly dissolves whatever the acid table says is softer than fifty,
  the roll running (50 − hardness) over a thousand. Molten rock under
  five of pressure yields mercury on one step in a thousand. The boiling
  runs above 120 degrees under five: the dilute end escapes as boyle on
  one step in twenty times one in concentration-plus-one, and what stays
  concentrates, paying the latent heat twenty over the new one. The
  freezing point sinks with concentration — below minus a quarter it is
  ice, and Pyre's ice thaws to water rather than back to base, the one
  honest loss of the port. The concentration diffuses between neighbouring
  base cells, two trades a step, half the gap or the whole of a single
  part. Seven tests: the born concentration, the dilution, the brine, the
  soap and the rust, the dissolve, the freeze and the diffusion.
- The boyle gas: BOYL is in ahead of its mother liquor — the base's
  boiling runs into it, so it lands first. The gas of Boyle's law: its
  temperature is its pressure budget, the limit the temperature over a
  hundred, and every block it touches — its own and the eight around —
  is pushed up towards that limit at a thousandth of the gap a step,
  never pulled down: the gas grows as it warms and lets the room rise
  with it. Water beside it dissolves into fog on one step in thirty;
  oxygen joins on one in nine — the oxygen spent, the boyle turned to
  water and its block kicked up by two, the source's four on its wider
  scale. It arrives with the diffusion 0.18 of its own and the born
  temperature of 22 °C. Three tests: the oxygen's water with its kick,
  the water's fog, and the hot gas raising a sealed room's pressure.
- The proton cluster: PROT is in, the last of the deferred energy work.
  TYPE_ENERGY and Weight −1 in the source — the lightest charge against
  everything — becomes Pyre's lightest gas: it rises, pulls its block by
  the source's 0.003 of pressure a step, and heats every neighbour a
  quarter of the way to its own temperature. It quenches the sparks that
  touch it, destroys the solidified resist by mutual ruin, flashes a
  charged crystal — life over five — into plasma at one step in ten, and
  lights the hot flammables around it as fire with the source's
  Flammable-times-five boost; the TNT family is left to its own rules,
  because the proton's heat walks them past their own detonation
  temperatures and Pyre's TNT detonates where the source's deflagrates.
  Deuterium beside it collapses on the source's roll — the pressure and
  the stored concentration over two hundred — into the neutron storm
  Pyre's deuterium already knows. The accelerator ladder is ported whole:
  two protons meeting head-on with more than ten of combined speed share
  the collision, the absorber keeps the energy in latent and the striker
  dies, and the absorber climbs — CO2 past fifty, oxygen past a hundred,
  plasma past two hundred and fifty, polonium past three hundred and ten,
  uranium past four hundred and twenty, plutonium past seven hundred, and
  past half a million the singularity itself, or anti-matter when tungsten
  stands beside it. Freshly created protons carry the create's two units
  of speed, below the threshold exactly as in the source: the accelerator
  wants real work, and ACEL's multiplied momentum is the honest way to
  feed it. Alone in the void — walls are structure, not matter — the fuel
  of 680 burns down and the proton dies; beside it lives. The source's
  EXOT marking, the seed gene-swapping and the spark-cycle life guard have
  no Pyre readings. Nine tests: the fuel and the death, the survival
  beside matter, the quench, the heat and the fire, the TNT walk, the
  mutual ruin, the crystal's flash, the deuterium collapse and the ladder
  climbed by two head-on protons.
- The last two portable gaps: EMP and TRON are in. EMP turned out to be
  alive after all — the audit had called its destruction machinery dead,
  but the master's Element_EMP_Trigger is a real global pass fired from
  Simulation.cpp whenever sparked electronics bump it: a spark arms the
  EMP (the source's life 220, engine-spent, decor), and the armed EMP
  shocks every cell holding a pulse, every active switch and every spark
  on the map with the source's ±3000-degree temperature spikes, and the
  circuits melt or freeze on the spot. The breakage half — metal into
  BMTL/BRMT, sparked semiconductors into BREC/NTCT — has no Pyre
  counterparts and stays behind, so the shock is the whole truth of EMP
  here. TRON is the smart particle, ported whole: painted it is a head
  with a random heading, the source's tail length of four and its birth
  counter; a step at a time it looks ahead as far as its tail is long —
  empty cells and dying tails are open road — picks straight before a
  random side before the back, with the source's two-in-340 wander, and
  births a new head one cell ahead carrying heading, tail length and a
  counter two higher, marks it spent so the sweep does not walk it twice,
  and becomes the tail, which dies of its own count through LIFE_KILL.
  The head's counter grows two a step against the clock's one, and at one
  hundred the tail length rises — the snake grows with time, exactly as
  the description promises. INVS stays out, with the trace finished and
  the reason written: its can_move entry is a clean 3 — particles pass
  when |pv| beats the resistance, default 4 — but passing means particle
  and wall sharing one cell, and TPT's grid allows that overlap while
  Pyre's does not; displacement semantics would migrate the wall instead
  of opening it, and a flash without the passage would be a lie.
- The portal-and-wireless trio: PRTI, PRTO and WIFI are in, on the
  source's temperature channels — a 100-degree band counted from the
  cell's own temperature, (temp−73.15)/100+1 over kelvin written in the
  degrees Pyre keeps, clamped to the source's 101. The source PRTI buffers
  its guests in portalp — 80 slots a direction a channel — and PRTO drains
  the buffer when a neighbour stands open, sparks bursting into all eight
  cells; Pyre delivers them direct: the IN portal hands each guest to the
  nearest OUT portal of the same channel and drops it into an empty cell
  beside it, one guest a step, and the queue forms by itself because every
  guest waits at the rim until the trip finds room. The PRTO is therefore
  passive — in Pyre's project it is the IN portal that does the carrying —
  and the buffer's quirks (the spark burst, the STOR hand-off, the
  stickman powers, the orbital rendering) stay behind with the buffer. The
  domes are perfect heat insulators, so their channels never drift. WIFI
  relays sparks through the air on the same channels: a live krzem P
  beside a dome transmits; every other dome on the channel receives and
  turns its own neighbours — krzem P, krzem N, wire — into sparks, as the
  source's receiver does; the sender's own gate is never sparked, because
  in Pyre the sender IS the gate and sparking it would eat the hand that
  feeds it. The source's global wireless[][] frame state is read stateless:
  each dome asks the map whether a sender stands on its channel, and the
  whole-map scan is the honest reading of "wireless". Four tests: the
  guest crossing the map on its channel with only the one guest existing,
  the wrong channel keeping it home, the wifi sparking its neighbour
  through the air, and the silent channel sparing the krzem.
- The fourth gap batch: WWLD, ETRD and the whole virus ecosystem — VIRS,
  VRSS and VRSG — are in. WWLD is Conway's automaton on wires: the state
  lives in content (wire, head, tail), a live krzem P lights a head, the
  head fades to a tail and the tail to wire, and a wire with one or two
  head neighbours lights by itself, so the spark runs along the wire; the
  source reads its counts from the previous generation held in tmp, and
  Pyre's per-cell sweep means a neighbour may already have moved, so the
  count reads the head in content or in the generation before — the spark
  propagates in every sweep direction, and the source's NSCN discharge had
  no Pyre reading. The head burns bright and the tail dims. ETRD is the
  electrode: a pulse on a cooled electrode burns a plasma bridge to the
  nearest flammable thing anywhere on the map — the source's own
  full-diagonal search — sparks the target and counts twenty steps of
  cooldown; the source's line is plain plasma and Pyre's plasma is born
  hotter, so the bridge is capped at twelve cells lit at the source's own
  arc temperature, 3227 °C — "use sparingly" became arithmetic. The virus
  ecosystem is the source's whole triangle: the liquid born at 72 °C, the
  solid below 31.85 and the gas above 399.85, the boundaries the source's
  own 305 K and 673 K transitions, one shared rule for all three forms.
  Infection is the source's one roll a step — when it passes, every
  eligible neighbour turns at once, in the form its own temperature calls,
  remembering its original type in content and inheriting the death
  counter in meltProduct, diamond exempt as always. The cure: soap adds
  ten counted steps and may die doing it, a cured neighbour carries the
  cure along, and the countdown returns each cell to what it was — painted
  virus with nothing to return to dies cured, as the source's NONE
  transition says. Plasma burns the plague on (10 + pv) percent. And the
  death: the born counter of 250 — hooked into set() after the scratch
  resets, a bug the test caught on the spot — spent one step in eight,
  killing the plague by itself after some two thousand steps. The
  source's surround_space gate and the stickman lethality have no Pyre
  reading.
- The third gap batch, eight materials: HSWC, INST, DLAY, ISZS, PVOD,
  RPEL, RSSS and RSST are in. HSWC is the heat switch: the state lives in
  content — a live krzem P within two turns the switch and its whole
  cluster on, krzem N off — and the insulation itself is wired into
  conductivityAt, where TPT's IsHeatInsulator lists a life that is not 10
  among the insulators; off is a perfect insulator, on conducts like the
  source's 251. INST is the honest port of a conductor Pyre's pulse system
  already makes instant: the material plus the conductor table, its
  charge-and-take semantics living in the krzem gates. DLAY is the
  temperature-delayed relay: a live krzem P arms the counter with the
  probe's own degrees, floored at one exactly as the source floors its
  temperature, the age clock spends it down, and a live krzem N beside it
  takes the pulse in the one moment the source's oldl == 1 allows; it joins
  the sensors as a one-way source, and the source's chain synchronisation
  between delays was pulse wiring Pyre's wires do themselves. ISZS is the
  frozen isotope that decays into light under suction — one step in two
  hundred times (−4·pv)/1000, the family's consolidated roll — and Pyre has
  no photon particle, so exactly as its liquid cousin already does, the
  flash is plasma; warmed past 26.85 °C it melts back into isotopZ through
  its own rule, the melting table sending it to lava instead. PVOD is the
  powered void: krzem P turns it and its cluster on, and the active void
  eats every unstuck neighbour within radius one — the source eats the
  particles that fly into it, the grid eats whatever it touches. The bug
  the test caught is recorded in the rule: the silicon verdict has to be
  collected, not returned on, or the eat never runs in the step that turns
  the void on. RPEL is the temperature field: eleven random cells within
  radius ten a step, every unstuck particle gaining (temp)/10 on each axis,
  pushed when warm and pulled when cold, the source's sparse sampling kept
  as-is and the ctype filter left to the brush that does not carry values.
  The resist pair closes the loop: RSSS blocks pressure like any sealed
  solid, insulates electricity (no conductor-table entry) and a neutron
  liquefies it into RSST and is spent doing it, in the neutron's own rule;
  RSST conducts, carries PROP_PHOTPASS into the optics table, and a spark
  destroys it as the source says — while the photon-solidification road
  waits for photons Pyre does not have. And GLOW's finished chemistry
  arrives with the pair: gel turned the glow into resist at last, so the
  glow's rule now runs both halves.
- The second gap batch, five materials: GAS, GLOW, GRAV, CONV and STOR
  are in. GAS is the quick-spreading flammable at the oil vapour's own 600:
  pressure past 3 — the source's 6.0 halved — liquefies it into oil, and
  its 573 K, 299.85 °C transition lights it the way the source's does; the
  kindle roll and the transition are one call, and the lesson of the batch
  is that a flammable table entry only works when the material's own rule
  calls kindles — the table is consulted, not walked. GLOW is the liquid
  that gives water its nucleus: one step in four hundred a water neighbour
  turns to deuterium of the concentration ten and the glow is spent doing
  it; the gel-to-resist half waits for a resist that is not in Pyre, and
  the glow itself — the source's ctype of pressure times sixteen feeding
  its graphics — has no ambient-emission hook in Pyre's ray-based light, so
  the liquid is ported for its chemistry and left dark. GRAV is the very
  light powder whose colour answers to velocity: the source animates RGB
  channels against vx with a tick oscillation, Pyre paints the shade from
  the speed's magnitude — dark at rest, brighter the faster it moves — with
  the 48-step life flag on the source's one-in-512 roll, and the Flammable
  10 riding the kindle call; Pyre's powders settle where the source's
  weightless dust drifts, per-material gravity having nothing to ride.
  CONV is the conversion field: it learns the last valid neighbour type in
  scan order — the source's loop overwrites without breaking, so a test
  must give it a sole teacher — and then turns every neighbour within
  radius one into that type, in place, keeping the temperature, with
  diamond exempt exactly as PT_DMND is. STOR is the one-particle storage:
  it catches the first unstuck guest within radius two — type into
  content, heat into latent — and a live krzem P within two releases it
  into an empty cell of the 3×3 behind a ten-step cooldown; the source's
  full-state copy (life, ctype) has no room in the storage cell, and the
  pipe never drinks a solid. Two audit notes: VENT turned out to be the
  renamed white hole in master — WHOL.cpp's constructor registers
  Name = "VENT" while its behaviour is the Newtonian ANAR-eater of
  Simulation.cpp — so it joins the gravity trio's skip; and BASE waits for
  its own stage, tangled in the BOYL and breakable-metal ecosystem its
  concentration, boiling and rusting branches all lean on.
- The first gap batch, eight materials: DCEL, IGNT, RBDM, LRBD, POLO,
  ANAR, STNE and TTAN are in. DCEL is the accelerator's mirror — the four
  orthogonal unstuck neighbours by one over one and a tenth a step, the
  source's constant, its life-scaled stop dead for want of a feeder; the
  test measures the mirror of the accelerator's measurement, sand held two
  rows back by step eight. IGNT is the ignition cord: fire, plasma, spark
  or thunderbolt within radius one lights the source's counter of three,
  spent by hand inside the burning branch with the age clock stood down,
  two steps in three spitting a spark 400 degrees hotter than the cord and
  the third spitting fire, at life one lighting the next cord of the line —
  the chain that runs a fuse the length of the map — and at zero gone
  without a trace. The rubidium pair keeps its own hysteresis out of the
  melting table: solid melts to liquid at 38.85 °C, liquid freezes back at
  37.85, liquid burns at 687.85, both are Flammable 1000 and Explosive 1
  as the source says, and the water flash — water above 12 °C turning to a
  four-step fire on one step in a hundred — runs from the metal's side, the
  effect of WATR's update read the other way round. Polonium warms itself
  by the source's 0.2 K a step and decays into a neutron on one step in ten
  thousand — the source's cooldown of fifteen, its limit of five, its
  (t+600)/2 heat mix — with one honest deviation: the source's later decays
  want photons and its road to plutonium wants protons, neither of which a
  Pyre world has, so the spontaneous decay runs to the limit by itself; and
  Pyre's air steals heat far more aggressively than the source's, so the
  0.2 K a step balances against conduction a few degrees above ambient here
  instead of carrying the grain to its 115 °C birth — the decay, the melt
  into lava at 253.8 °C and the radioactivity are untouched. Anti-air is
  Pyre's lightest gas at the source's zero diffusion, floating where a
  powder with negative gravity would, and burning cold: a calm flame within
  radius one turns it, on one step in four, into a calm flame at absolute
  zero with the chamber losing 0.25 of pressure. Stone and titanium ride
  the melting table — 709.85 and 1667.85 — the titanium also the conductor
  list, the acid table at the source's hardness 48 and the hot-glow list.
  Two lessons are recorded the hard way: the melting table's degrees must
  be written as degrees — wrapping an already-Celsius point in celsius()
  gave polonium a melting point below freezing and it turned to lava on
  sight — and Pyre's air cools metal tens of degrees a step between brush
  and rule, so a high-temperature transition needs white-hot placement or
  a hotter bath than Pyre's lava (1500 °C) provides: titanium cannot melt
  in lava here, only in plasma, where the source's does. PROT stays out
  for now: an energy particle whose update reaches into sparks, deuterium
  implosions, powered crystals and exotic matter, a cluster of its own.
- The sensor family: VSNS, LSNS, DTEC, LDTC and TESC are in, joining the
  temperature and pressure probes as one-way pulse sources — they feed the
  insulated line and never take working current back, and the doped
  silicon trims them like the rest of the cluster. VSNS samples the
  unstuck neighbourhood at radius two, the source's own tmp2 default, and
  fires when any of them moves faster than the probe's own temperature —
  four degrees by default, the source's setting — with the above/below trim
  on content exactly like its elders. LSNS reads the same radius for life
  counters against the same four-degree bar and leaves metal alone, as
  TYP(r) != PT_METL says. The two detectors are Pyre's answer to the
  brush carrying no values: like the clone, they eavesdrop the first
  neighbouring type and stand watch — DTEC at radius two, LDTC down eight
  rays to the edge of the map with its teacher screened from the sight,
  because the source's rays run away from the trigger that woke them. The
  source's serialization modes (velocity and life written into FILT chains
  by ctype-encoded wiring) and the detector's photon watch have no Pyre
  counterparts and are left out. TESC is the coil that strikes: a
  conductor, so a pulse flows into it like any wire load, and while the
  pulse holds it rains THDR two cells beyond an open neighbour — the
  source's LIGH placement — at a fixed one in twenty-five, since the
  source scales its rate and its bolts' life by a painted voltage (tmp,
  capped at 300) that Pyre's brush cannot carry. PSCN and NSCN were covered
  all along by krzem P and N — the nSilicon-never-pulses-pSilicon rule is
  the source's own — and NTCT/PTCT by the ntc and ptc thermistors at their
  shared 100 °C, so the charger pair and the thermistors join crushedCoal
  on the covered-long-ago list.
- The strikers and the traders: THDR, WARP, BCLN and FSEP are in. THDR is
  a powder that falls at 9000 °C and dies on first contact: a conductor
  within radius two becomes a spark, with the source's own exemptions —
  waters never spark (WATR and SLTW mapped onto Pyre's waterLike family,
  which does conduct here, so the exemption is load-bearing), and clones,
  the strike itself, sparks, diamond and fire are not touched at all.
  Everything else takes the block's pressure to the ceiling (the source's
  +100, clamped at Pyre's ±12) and kills the bolt; one step in two hundred
  it leaves fire behind instead — the source's legacy-mode mercy, kept on
  for flavour though the 9000 °C fire ionises away at once. WARP is a gas
  at diffusion 3, the source's own value, that trades places: five random
  tries a step, one swap at most, never with itself, diamond or the clones,
  and every trade feeds four steps to its born clock of 70 to 164; the
  trade runs through a new public swapParticles(), the full particle
  exchange with the air's solid bookkeeping kept in step, so a solid can
  be traded into open air and still seals its block. The source's
  overloaded-warp branch (tmp2 past 2000) has no counter feeding it in
  master and is left out. BCLN is the solid that learns and clones: with
  nothing learned it takes the last valid neighbour's type in scan order —
  no clones among them — then spits one copy a step into a random cell of
  the 3×3, and pressure past 2 (TPT's 4) starts its 80-to-119 break, with
  the wind carrying the breaking clone along the goo's hop. FSEP is the
  loose fuse beside its cousin in the palette: born with a counter of
  fifty that the age clock never spends — its exclusion is written into
  age() beside acid's — lit by a spark within radius two or its own
  400 °C on one step in fifteen per neighbour, burning thirty-nine steps
  while sprinkling plasma one chance in ten, and turning to plasma itself
  at the end. The sprinkled plasma carries the powder's own heat rather
  than Pyre's default of 9999 °C, which would be a different kind of
  weapon. The LIGH one-in-thirty and LIFE tally quirks of BCLN have no
  Pyre counterparts and are left out.
- The pressure oddities: GOO, VIBR and SING are in as three materials
  defined by their relation to pressure. GOO lies still until its cell's
  pressure passes 0.5 (the source's 1.0, halved like every small trigger),
  then starts its own born span of 300 to 379 steps while the wind of the
  block carries it one cell a step, and PROP_LIFE_KILL_DEC takes it with no
  residue; the source's accumulating advection has no Pyre counterpart —
  its air carries no per-particle velocity — so the hop is the whole carry.
  VIBR is the solid battery at zero degrees: it drinks its own temperature
  towards 1.5 °C one charge a step and the block's pressure past 1.25
  (the source's 2.5) seven a step, giving half a bar back, sheds two below
  −1.25; above 1000 charge the 750-step countdown begins, the stored heat
  pours into one neighbour within radius three as tmp×3, sparks fly off one
  conductor a step, and the last count bursts it into 6727 °C plasma —
  Pyre has no ELEC, PHOT, BREC or EXOT, and its plasma is the hottest thing
  it can make. SING is a powder with an appetite: it pulls the nine blocks
  around it towards −12 at a tenth of the gap (the source pulls towards
  −life, floored at Pyre's −12), swallows its neighbours one chance in
  three with diamond exempt exactly as PT_DMND is, each bite adding three
  to its life (capped at 255, the belly tally riding in meltProduct) and
  merging temperature, and absorbs a smaller singularity whole; when the
  hunger wins the countdown it pops — the belly comes back as a pressure
  wave over the nine blocks and plasma at half maximum temperature stands
  in for the source's burst of PHOT, NEUT and ELEC. Its overflow spawn (one
  in a thousand when the belly is full) has no meaning here and is left
  out. The born lives are the source's own: SING 60 to 109, GOO's countdown
  300 to 379, and VIBR's explosion 750.
- The shield family: SHLD1 through SHLD4 are in as four tiers of
  insulating solid — conduct 0, so heatInert covers them and a frozen
  shield still never triggers C-5 — in shades from light grey to nearly
  black, with the source's spark ecosystem ported as-is: a mature shield
  (life 0) beside a spark may lift a tier — 11/40, 1/8, 3/500, and never
  for the top — and always seeds tier-one shields into the empty cells
  around the spark; the young (life seven after every lift, counting down
  through the existing age machinery) sprout seeds into empty neighbours,
  and tiers three and four raise the weak shields beside them outright
  while mature, falling a tier themselves only very rarely (1/2500,
  1/5500) while seeding. The source's kindness flips direction at the
  middle: tiers one and two lift themselves on a two-fifths roll from the
  tier above being adjacent, while the top tiers raise the weak outright.
  Each tier bursts past half the source's 7/15/25/40 — 3.5/7.5/12.5/20 —
  and is erased outright, as PT_NONE does; Pyre's ±12 ceiling makes tiers
  three and four blast-proof, which is the faithful tiering. One Pyre
  asymmetry to know: its sparks die on touching anything solid (the
  settled rule, tested behaviour), so one spark buys the shield its one
  step of contact — the seeding lands at once, the lifts take a supply of
  sparks, where the source's spark lingers.
- Diesel and the cold line: DESL is in as the compression-ignition fuel —
  a flame barely touches it (Flammable 2, the source's own near-nothing),
  but 335 K — 61.85 °C — lights it on its table row and the source's pv 5,
  mapped to 2.5 here, flashes it to fire with no charge behind it (its
  Explosive is 0). C-5 and CFLM are the cold pair: anything colder than
  100 K — −173 °C — within radius two, or any calm flame at all, gives C-5
  one step in six to turn; both cells fall to absolute zero, the charge
  becomes a sub-zero flame carrying the source's born span of 50 to 199
  steps, and the block takes 1.5 of pressure — Pyre's 0.75 at the mapped
  ratio. The cold then travels by conduction, which is the whole trick: a
  drop of water flash-freezes within a couple of steps of contact, and the
  flame dies of its own life leaving no residue, as PROP_LIFE_KILL says.
  The calm flame's density is 0.12 so Pyre's own buoyancy formula — which
  clamps the coldest temperatures — still makes it rise like the source's
  fixed Gravity −0.1; C-5's light-passing (PROP_PHOTPASS) and its
  neutron-passing come free, and its photonic emission has no Pyre
  counterpart. The shields (SHLD1-4) stay deferred: their spark-grown
  upgrade ecosystem is a stage of its own.
- The pipe logistics: PIPE is in as Pyre's single pipe with the pump-style
  gate — TPT splits it into PIPE and a PPIP whose PSCN/NSCN triggers pause,
  reverse and light a surrounding brick; Pyre's convention is one machine
  and a live silicon: a live nSilicon pauses the pipe, a live pSilicon or a
  hand spark runs it again. A chain of touching pipes becomes a network;
  every empty pipe drinks the powder, liquid or gas touching it as cargo —
  sparks are triggers, not cargo — the temperatures mixing by capacity like
  between the source's conducting pipes. The cargo walks its heading one
  cell a step: straight on through a junction, turning into a branch only
  when the line ahead is closed, out as a particle at an open end with a
  little of its heading so it never walks home into an intake, and a pipe
  that just stepped cargo out refuses to drink again for three steps. TPT
  pushes with random walks at two cells a frame and learns colours to keep
  it honest; Pyre's heading rides in meltProduct — the field the drain
  already uses as its filter, content being a byte — and is deterministic.
  The source's reverse trigger, heat-pipe flood, brick status glow, STOR
  and PRTI integrations have no Pyre counterpart yet, and the pipe bursts
  past pv 5 (TPT's 10 into BRMT) and pops and vents. PBCN/PCLN's powered
  cloning is already Pyre's silicon-gated cloner.
- The refrigerant pair: RFRG (the gas, menu-visible in the source) and
  RFGL (the liquid, hidden there — paintable here, Pyre's convention that
  every state is offered). They share the source's one update: every step
  the particle's kelvin temperature rides the pressure, (p+257)/(p_old+257)
  over the source's ±256 with the floor at 0 bar — compression heats,
  expansion cools, a heat pump with a phase change — and the pair sits at
  equilibrium a touch above ambient: the source's pv 2, mapped to 1 at
  Pyre's ±12 like the other small triggers, so liquid boils away below it
  and gas condenses above. The gas carries the source's diffusion of 1.3;
  both phases sit at hardness 21, so acid eats them at 2.1% like the ices.
  The caustic conversion is in: caustic
  gas meeting oil vapour over the source's pv 3 (Pyre's 1.5) collapses
  both cells into refrigerant gas, and under pressure the vapour is left
  alone exactly as the source's else-if leaves it — no dissolve roll. Two
  deviations, both small and in code comments: the source's gravity gate
  on the boiling (a strong field holds the liquid) has no Pyre
  counterpart — stabiliser fields move particles, not phases — and
  Pyre's phase change resets the pressure memory with the particle, one
  step without scaling after each swap of state where the source's tmp
  rides through.

## Mechanics: where the models differ, not the behaviours

Pyre and TPT solve motion with different mathematics that agree on outcomes:

- **Motion**: TPT carries sub-cell velocity (vx/vy, advection, air drag,
  loss, diffusion, collision per element); Pyre moves whole cells by
  probability (mobility per material, canMove vetoes, drift/fall as
  velocity) and now kicks its gases sideways by TPT's Diffusion coefficient
  every step, so a puff wanders into still air in both. A grain piles into
  the same slope in both; the path inside a pile differs.
- **Buoyancy**: TPT gives every element a constant Gravity (fire −0.1, light
  gases negative); Pyre derives rise and fall from density against the air.
  Fire rises in both; a hydrogen bubble levels out at the same height.
- **Convection**: TPT's Boussinesq weight (hv − ambient)/10000, capped at
  0.01, feeds the velocity field; Pyre's lift is a separate face field
  carrying heat and particles but not pressure, so a plume leaving a room
  does not drain its pressure (Pyre's comment says exactly this). Same
  picture, different bookkeeping.

## Pressure: parity of scheme, differences of tuning and design

TPT's `update_air` and Pyre's `Air.step` are the same staggered scheme:
face flux from the pressure difference, cell pressure from the flux
divergence, edge relaxation towards the boundary value, airtight faces
against walls, pressure caps. Where they part:

- **Coefficients**: TPT's AIR_TSTEPP/AIR_TSTEPV/AIR_PLOSS/AIR_VLOSS and its
  3×3 Gaussian kernel plus semi-Lagrangian advection and vorticity
  confinement (0.1) smooth the field; Pyre's face coupling (0.30/0.42, 0.92
  damping) is crisper and carries no self-advection of the wind itself.
  Blasts read like blasts in both; eddies persist longer in TPT.
- **Pressure from heat**: Pyre books PV = nRT — warm gas presses on its lid
  and lets go as it cools; TPT's pv never sees temperature (hv is separate).
  A sealed hot room holds pressure in Pyre and not in TPT. Deliberate.
- **Sources**: explosions, pumps, fans (a wall type Pyre does not have) and
  the lava transmutation bands read or write pv in both, on their own scales
  (TPT's reaches hundreds, Pyre's stops at ±12; the lava bands were mapped
  in `9c2c04a`, the −200 platinum path is unreachable by construction).

## Compression: every pressure-driven material, mapped

TPT's whole pressure table, read off master (engine transitions in
`Simulation.cpp`, thresholds in the element files), against Pyre's:

| TPT element | trigger | Pyre | status |
|---|---|---|---|
| ICEI → SNOW | pv > 0.8 | p > 0.8 (+ shock jump > 1.15) | parity, same number |
| ROCK → STNE | pv > 120 | p > 10 held 80 ticks → gravel | mapped (sustained form is Pyre's) |
| BRCK → STNE | pv > 8.8 | p > 4.5 → gravel | mapped |
| GAS → OIL | pv > 6.0 | p > 3 → oil | mapped |
| PSTE ↔ PSTS | pv > 0.5 / < 0.5 | p > 0.65 / < 0.32 | Pyre hysteresis — its columnLoad presses past 0.5 too easily; deliberate |
| CRMC → CLST | pv < −30 | p < −3.2 → clay | mapped, reachable (pumps) |
| LAVA(ROCK) bands | ≤ −9 → STNE; ≥ 25 → ores; ≥ 30 → ROCK | −9 / > 10 / > 8 | mapped (`9c2c04a`) |
| kindles ignition roll | Flammable + pv·10 / 1000 | same | parity (`9f10ed8` era) |
| sponge drink gate | \|pv\| ≤ 3 | same | parity |
| AMTR annihilation | pv −= 2 | vent −2 | parity |
| BMTL → BRMT | pv > 1.0 (flagged) / 2.5, or gravity field | — | N/A: Pyre's Metal is TPT's METL, which never breaks |
| PIPE bursts → BRMT | pv > 10 | pops and vents at pv 5 | in — Pyre has no broken metal to leave |
| WIFI → BRMT | pv > 15 | — | N/A: no wifi in Pyre |
| SHLD1-4 → NONE | pv > 7/15/25/40 | 3.5/7.5/12.5/20 | in — the top two tiers sit above the ceiling, blast-proof |
| FRZZ → SNOW | pv > 1.8 | pv > 1.8, the exact number | in — freezePowder already carried it |
| DESL → FIRE | pv > 5, 335 K | pv > 2.5, 61.85 °C | in — the fuel flashes both ways |
| RFGL ↔ RFRG | ∓2 | equilibrium at pv 1 | in — the pair is ported, equilibrium mapped |
| Explosive&2 (NITR, PLEX) → FIRE | pv > 2.5, +0.25 | nitro & C-4 at 1.25 | in — the charges are ported, the trigger mapped |
| LAVA(GOLD) → PTNM | pv < −200 | — | unreachable at ±12, by construction |
| CO2 easter egg | pv > 200 && 9773 K | — | unreachable |

The scale itself: TPT clamps pv at ±256, Pyre's air at ±12 (air.ts). The
mappings above keep the *ratio* of everyday pressure to threshold, not the
number: TPT's hydrogen bang adds +30 against rock's 120, Pyre's deflagration
adds 2.6 against rock's 10 — both need a serious blast. Where the two truly
part is the sources: TPT couples heat to pressure only weakly (HotAir walks
pv towards ~3.5 over hundreds of steps), Pyre books PV = nRT directly, and
adds columnLoad, which TPT does not have at all — so Pyre's pressure-driven
materials (sponge, uranium, paste, lava bands) fire *more* often in daily
play, not less. Two notes from the same reading: TPT's fire-melting roll
(`Meltable·max(pv,1)/1000`) lives behind `legacy_enable` and is not default
behaviour, so it is no gap; and TPT's strong gravity fields crush ice, paste
and rock on their own (the `gravtot > HighPressure/4` path) — Pyre's
`fieldCrush` now carries it for brick, freeze powder and oil vapour, the
clean matter crushes, with radial gravity landed and the field in since the
enable stage; rock's sustained form, paste's hysteresis and the structure
tiers stay deferred as ad hoc.

## Gravity: what Pyre has, what it deferred

- **Present and parity**: weightless chambers, sealed gravWall cages with
  zeroG interiors, switched stabilisers as field sources with hot-pulls /
  cold-shoves signs, Gauss-Seidel potential solve with shield zones.
- **Radial — in**: TPT's GRAV_RADIAL aims its field at the world's centre
  (`GetGravityField`, XCNTR/YCNTR), per-element Gravity carrying the
  strength and the Newtonian wall field on top. Pyre accepts 'radial':
  weight, ember fall and gas buoyancy project onto the unit vector towards
  the centre — powders stream in, antipowder streams out, light gas flees —
  and the vertical-only machinery stands down (columnLoad zeroes, the liquid
  levels idle). The contact phase then settles, slides and spreads along the
  field's dominant axis instead of the vertical: a sand heap and a water
  mass thrown at it from opposite corners meet at the centre, stratify by
  density — the density rule reads each move as sinking or rising along the
  settling axis, so heavy sand owns the core and the water lies in a mantle
  around it — and the world grows a round planet. In the default mode every
  projection is the identity and every term is bit-for-bit what it was; the
  golden hashes never moved. Deviations that remain, all in code comments:
  the sweep still runs bottom-up, the air solver's convection and lift stay
  vertical, no radial hydrostatic head is modelled, and only the contact
  phase swaps densities — the flight pass keeps its vertical rule.
- **Custom — in**: TPT's GRAV_CUSTOM is a raw (customGravityX, customGravityY)
  pair its Lua alone can set, multiplied into every particle's gravity. Pyre
  takes the same vector through `SimSettings.customGravity`, normalises it
  onto the settling axis radial already drives — the contact phase, the
  density rule and the spread all follow it — and gives it what TPT never
  did: a compass dial in the settings panel, eight directions with
  weightlessness at the centre. The zero vector holds everything weightless
  while the air still carries it, the vertical machinery stands down for it
  exactly as for radial, and the default mode remains bit-for-bit itself:
  the golden hashes never moved.
- **Now present**: fan walls (persistent forced air) — Pyre's own wall
  type, built into a wall it blows from the one open face; the entry sits
  in "Fixed during this pass".

## Still open, in the order worth doing

1. **Solver ornaments** — wind self-advection, vorticity confinement, fan
   walls: character, not behaviour; each would drift the golden hashes.
   Advection was prototyped and reverted: TPT's semi-Lagrangian path checks a
   binary block-air map, while Pyre's openness is a per-particle fraction, so
   the prototype sipped pressure across partially open faces (the airtight
   one-cell wall stopped being airtight) and changed sealed-vessel ringing.
   It was then built again with the prerequisite finally in hand — a binary
   wall map (the chamber wall, gravWall and gravPump; loose solids stay air,
   as in the source's bmap_blockair), wired through set(), shiftInto() and
   the seal rebuild, airtight at every offset — and measured before keeping:
   a wide gust's centroid, and a blast's wind front down a sealed corridor
   (identical to two decimals: 4.40 at block 7 of 30, with and without),
   said no-op. Pyre's air is a pressure-wave carrier — faces damp the wind 8%
   a step and pressure regenerates it — so velocity self-advection has
   nothing to carry that the divergence coupling does not, while it still
   drifted the golden hashes and cost a full block pass a step. Reverted
   with the measurements; the wiring is written up here so a future
   wind-as-substance model could resurrect it cheaply. That model keeps
   refusing itself: the 8% damping is what stops a sealed vessel ringing for
   ever, and a test pins it. Vorticity at TPT's 0.1 is an order of magnitude
   weaker than the same damping — dead code ported as-is, for the same
   reason. Fan walls are in as a wall type of their own: persistent forced
   air, silent unless built into a wall with exactly one open face.
2. **Per-element Gravity table** — replacing density buoyancy would be a
   model swap for similar outcomes; not worth it.
3. The material gap list under the active goal: with SOAP in, every major
   mechanics cluster of the master diff is ported — but the honest tally
   still leaves about thirty-three menu elements Pyre does not have, and
   they are counted here rather than waved away. Design skips, Pyre's own
   choices, each documented where it was made: the breakable family (BMTL,
   BRMT, BREL, BVBR — Pyre's metals and vibranium do not break; the pipe
   bursts to empty), the energy particles (ELEC, PHOT, PLSM, EXOT, LIGH,
   DMG — Pyre maps them onto plasma, spark and THDR), the deco and virus
   ecosystem (BIZR, VIRS, and the soap's wash-and-cure half), the
   Newtonian-gravity trio (BHOL, GRVT, WHOL — the subsystem now hangs off
   Pyre's own Newtonian enable, and their niche is covered by the pump's
   hot and cold sources and the gravity bomb; the trio stays a recorded
   skip) and the stickmen NPCs (STKM,
   STK2, FIGH — "don't kill him" easter eggs outside the sandbox). The
   portable gap list is now empty: EMP and TRON are in, the portal trio is
   in, and INVS stays out with its trace finished — its can_move entry is
   a clean 3 (particles pass when |pv| beats the resistance, default 4),
   but passing means particle and wall sharing one cell, TPT's grid
   allows that overlap and Pyre's does not; displacement would migrate
   the wall instead of opening it, and a flash without the passage would
    be a lie. PROT is in with the proton cluster — the ladder, the
    collapse and the heat all ported; the EXOT and seed quirks left
    behind. BASE and BOYL are in as the last cluster — the corrosion
    half translated onto Pyre's rust, the breakable-metal half (BMTL,
    BRMT) joining the design skips Pyre has no counterpart for; VENT is
    the renamed white hole and joins
   the gravity trio's skip. Covered by equivalents and mappings:
   BCOL by crushedCoal, PSCN/NSCN by krzem P/N, NTCT/PTCT by the
   thermistors, BGLA by shards, VOID by the drain, NICE by solid
   nitrogen, PQRT by quartz dust, BUBW by carbonated water, CLST by clay
   dust, ARAY/CRAY/DRAY/FRAY by the ray family, PSTN/PUMP/DEST/FILT by
   the piston, pump, demolition material and optical filter; and LOVE
   stays out on purpose as a hidden easter egg with a bespoke global
   pass.