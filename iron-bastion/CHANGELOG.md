# Changelog

## 0.8.0

- A new icon, also used in the title lockup, a new cover and a new menu
  background with all four factions. Stellarr now shows the cover on the
  activity tile.
- Multiplayer on the Stellarr room: voice launch enabled; lobby and match
  record in room state, changed only through host-decided commands; the
  lobby shows participants' names and any ready player can start.
- Lockstep leader named in the match record, frames sent with redundancy and
  range resends, tap counters instead of per-frame edges, snapshots stamped
  with their own tick; a player who reloads rejoins from a snapshot, or
  returns to the lobby when nobody is left to hand the match over.
- Leader handover by compare-and-set on the record's epoch: a dropped, hidden,
  reloaded or departing leader is replaced and everyone re-aligns on the new
  leader's snapshot; a note over the world says when the link is catching up
  or waiting for a new leader.

## 0.7.0

- Class chosen in the menu before the game (persisted); the dock's class-swap
  row removed; the allied tactic section removed from the dock.

## 0.6.0

- Field modifications merged into the workshop: chassis/barrel/class rows as
  branches beside the tank and the instant repair under the hull branch.

## 0.5.0

- HQ dock rebuilt around the tank: centre turntable, component rows radiating
  with connector lines, hull evolution as a branching node chain under the
  tank; the card-style evolution tree removed.

## 0.4.0

- Component pivot: dash/armor/shield/etc. are HQ-installable component grades
  (three-node tree with links), purchased with scrap inside the dock; the
  mid-game upgrade strip and 1-6 hotkeys removed; new boost component in the
  engine stat chain.

## 0.3.0

- Menu redesigned from zero: mode cards, difficulty, launch button and a
  settings rail (language, sound, controls) with localStorage persistence;
  the multiplayer lobby folded into the menu as a live match card.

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
