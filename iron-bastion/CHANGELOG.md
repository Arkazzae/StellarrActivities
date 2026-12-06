# Changelog

## 0.1.0

- Port of Iron Bastion onto Zorza WebGPU 2D + the Stellarr SDK: world
  renderer, vector overlay, vanilla bilingual (EN/PL) interface, district
  checkpoint persistence through `progress`.
- Original 16px texture atlas retained; procedural-free vector extras baked
  for heads, flashes, water frames, crate pips and effect sprites.
- Engine kept deterministic and DOM-free; battle texts and banners localised
  through a locale-aware text provider with invariant tests.
