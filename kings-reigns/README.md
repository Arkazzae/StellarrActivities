# Kings Reigns

![Kings Reigns: Polish court intrigue and social-deduction party game for Stellarr](../docs/kings-reigns/hero.webp)

*Polish edition (`src/ui/` is in Polish).* Five players gather around a royal council table across three years of twelve decrees: keep all five kingdom pillars standing while unmasking the Traitor sitting among the advisors.

![Kings Reigns live demo: dragging the decree card to peek consequences, sealing a royal order and accusing suspects in the Year-end Trial](../docs/kings-reigns/demo.webp)

## Five pillars and one Traitor at the council table

![Council voting with Fox consequences pinned beside the Year-end Trial](../docs/kings-reigns/council-and-trial.webp)

- **King and four advisors (`1` to `5` players):** Take the throne as **Król**, or sit as **Skarbnik** (treasury), **Generał** (army), **Biskup** (faith) or **Trybun** (people). AI bots fill every empty chair and whisper honest or deceptive counsel across the chat panel.
- **Peek Left for the Fox, Right for the Crow:** Drag any decree card partly left (`A`) or right (`B`) to inspect consequences before committing. Each advisor sees exact point deltas only for the kingdom pillars tied to their office.
- **Keep all five pillars alive:** Track **Wiara**, **Lud**, **Armia**, **Skarbiec** and **Stabilność** across the top bar. If any pillar hits `0` or `100`, the realm collapses and the Traitor wins.

## Annual omens and the Year-end Trial

Every year opens under one of five omens (`Susza`, `Wojna na granicy`, `Zaraza`, `Kometa` or `Urodzaj`) drawing from `184` base cases and `50` omen cases across `3` years of `12` decrees. After each twelfth decree, everyone meets in **Sąd roku**: review each advisor's voting agreement with the King and cast accusations (`3` votes out of `5` seal an execution).

## Run locally

Kings Reigns lives in this repository (not yet published in `catalog.json`). From `kings-reigns/`:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm sdk:dev
```

Run `pnpm check` to execute tests, build checks and `stellarr validate`.

[All activities](../README.md) · [Changelog](CHANGELOG.md)
