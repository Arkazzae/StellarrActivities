# Pyre ↔ Powder Toy parity audit

Working notes for the physics-parity pass: where Pyre already matches The Powder
Toy (master branch, read from source), where it deviates on purpose, and what
remains. Temperatures quoted in °C (TPT source is Kelvin: subtract 273.15).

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

1. **Ignition system shape**: TPT rolls `chance(Flammable + pv·10, 1000)` from
   any flammable within radius 2 (wood Flammable 20 → 2 %/tick, oil 20,
   gunpowder 600); Pyre uses per-material `kindles(threshold)` temperatures
   (wood 245 vs TPT's 600 direct). Outcome similar, rates and radii differ.
   Porting the roll system means touching every rule and re-basing golden.
2. **Lava pressure transmutation bands**: TPT's LAVA ctype reads pv across
   −200…≥100 for gold/quartz/titanium/uranium paths; Pyre has the quartz/gold
   story but not the full band table.
3. **Fire ignition radius 2**: TPT's flammable roll reaches two cells; Pyre's
   contact checks are radius 1.
4. **GEL stickiness**: TPT couples gel velocity to neighbours (viscous motion
   scaling with saturation); Pyre models gel by mobility only.
5. **ICEI ctype FRZW self-cooling** (−1 K/frame for frozen-origin ice) and
   **SPNG denom vs poreLimit**: outcome-close, mechanics differ.
6. **RNG call order**: TPT's `rng.chance` sequences differ from Pyre's
   `w.random()` usage, so probability-driven parity is statistical, never
   bit-exact, without a full order rewrite. Not pursued.

## Fixed during this pass

- `d757ad6` — coal pressure suppression (pv > 4.3) and the sponge drink gate
  (|pv| ≤ 3), with parity tests.