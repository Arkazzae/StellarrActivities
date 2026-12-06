# Changelog

## 0.2.0

- Multiplayer over the Stellarr session: lockstep 30 Hz frames with resend
  ring and gzipped snapshot resync, lobby with Solo / Co-op / PvP FFA modes,
  human-driven tanks (unit input override), faction scores, and the symmetric
  48×32 FFA arena map.

## 0.1.0

- Port of Iron Bastion onto Zorza WebGPU 2D + the Stellarr SDK: world
  renderer, vector overlay, vanilla bilingual (EN/PL) interface, district
  checkpoint persistence through `progress`.
- Original 16px texture atlas retained; procedural-free vector extras baked
  for heads, flashes, water frames, crate pips and effect sprites.
- Engine kept deterministic and DOM-free; battle texts and banners localised
  through a locale-aware text provider with invariant tests.
