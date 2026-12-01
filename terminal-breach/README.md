# Terminal Breach

![Terminal Breach: monochrome CRT typing arcade built for Stellarr](../docs/terminal-breach/hero.webp)

Terminal Breach locks you inside a flickering phosphor-green CRT deck (`IBM VGA` and `IBM BIOS` bitmap fonts). Outtype incoming payloads before the trace bar catches you, or pass the keyboard back and forth on one machine.

![Terminal Breach live demo: navigating the CRT menu, typing live commands, completing with Tab and slowing the trace with Esc](../docs/terminal-breach/demo.webp)

## Five solo and local keyboard modes

![Terminal Breach CRT menu alongside a live Endless run with echoed commands and trace counter](../docs/terminal-breach/modes-and-crt.webp)

| Mode | Group | Rules |
| --- | --- | --- |
| **Endless** | Single player | Outlast the rising trace while speeds climb tier by tier. |
| **Sprint** | Single player | Score as many commands as possible in `60` seconds. |
| **Sudden death** | Single player | One wrong command cuts the link immediately. |
| **Duel** | Local multiplayer | Same command sequence across two `30`-second turns; high score wins. |
| **Relay** | Local multiplayer | Clear `12` commands together, swapping the keyboard every `3`. |

- **Bomb payloads and Ghost interference:** Clear timed `Bomb` commands before detonation to sweep nearby pressure, and read through distorted `Ghost` prompts under load.
- **Point-funded assists:** Press `Tab` to autocomplete the active line or `Esc` to slow the trace when `TRACE` climbs too close to `100%`.
- **Session log on exit:** Each defeated or cleared run triggers a red Blackwall ASCII skull breach and prints `Score`, `Best`, `Commands`, `Accuracy`, `Avg speed` and `Avg CPS` with one-click clipboard copy.

## Run locally

Terminal Breach is a zero-build static activity in `terminal-breach/activity/` (not yet published in `catalog.json`):

```bash
npx @stellarr/sdk dev --dir terminal-breach/activity --mode personal
```

Or serve `terminal-breach/activity/` over any local static HTTP server to play straight in the browser.

[All activities](../README.md)
