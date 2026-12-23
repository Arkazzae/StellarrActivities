# Arcade Chess

![Arcade Chess: pixel-art bots, voice-channel tables and puzzles for Stellarr](../docs/arcade-chess/hero.webp)

Arcade Chess brings timed multiplayer tables, a pixel-art rival ladder, a card-drafting Chaos mode, tactical puzzles and Stockfish analysis into Stellarr. Play head-to-head in a voice channel while friends spectate, or open a solo session to climb the bot ladder, draft cards and drill tactics.

![Arcade Chess live demo: choosing a Chaos rival, drafting Knight Forge, reading the bot's Cursed Square card, then opening the ladder and Puzzles](../docs/arcade-chess/demo.webp)

## Climb an eight-bot video-game ladder

Every opponent parodies a classic video-game archetype with a 32-bit pixel-art portrait, custom search depth and bilingual chat. Configurable **Stockfish** (levels `0` to `20`, depth and move time) waits at the top.

![Arcade Chess bot ladder showing Glut, Zenek, Turbo, Mimik, Bazyl, Bronka, Bogdan and Mordax](../docs/arcade-chess/bot-ladder.webp)

| Rival | Target Elo | Playstyle |
| --- | --- | --- |
| **Glut** | `250` | Level-1 slime. Plays half its moves at random and gobbles up loose pieces. |
| **Zenek** | `450` | Village NPC by the well. Pushes pawns slowly and repeats familiar lines. |
| **Turbo** | `700` | Any% speedrunner. Moves at once, brings the queen out early and hunts quick mates. |
| **Mimik** | `1000` | Dungeon chest trap. Waits quietly, then springs sudden checks. |
| **Bazyl** | `1300` | Travelling merchant. Trades pieces at every opportunity. |
| **Bronka** | `1600` | Shield tank in plate armour. Builds a stubborn wall of pawns. |
| **Bogdan** | `1900` | Arena combo fighter. Chains forcing checks and captures. |
| **Mordax** | `2200` | Final boss. Searches 10 plies deep with a second-phase attitude in chat. |
| **Stockfish** | `0–20` | Full engine strength dialled to the skill level, depth or clock you pick. |

## Draft fifty cards in Chaos Chess

![Chaos Chess: the rival screen with Iskra, Bruno, Bolko, Mira and Nox, and a draft with Knight Forge highlighting the pawns it can forge](../docs/arcade-chess/chaos.webp)

Chaos Chess starts as an ordinary game. Every four moves it stops, and each side picks one of three cards:

- **Fifty cards in four suits:** Arcane cards move, summon and reshape pieces, Battle cards reward and punish captures, Time cards add or steal seconds, and Fate cards restore losses or gamble. Some act at once, others last a few turns or the whole game.
- **See it before you play it:** highlight a card and the board marks every square it can reach. The clocks stand still while you decide.
- **Five rivals:** Iskra (`600`) reaches for Arcane cards, Bruno (`950`) for Time, Bolko (`1300`) for Battle and Mira (`1650`) for Fate. Nox (`2000`) takes whatever is strongest.

Chaos games count in your statistics, but not towards the ladder.

## Host tables in your voice channel

![Arcade Chess bot match with character banter alongside the multi-table voice multiplayer room](../docs/arcade-chess/match-and-tables.webp)

Open **Multiplayer** to run a mini chess club inside your voice channel:

- **Multiple boards at once:** host a table with your clock and color, join an open table, or click **Watch** to spectate any live game.
- **Stellarr Elo ladder:** rated channel games start at `1200` (`K = 32`), rank the session, and save your rating to your Stellarr account.
- **Built for live calls:** offer draws, play rematches with swapped colors, and reload mid-game safely. Referee duties pass automatically if the host leaves.

## 190 puzzles, Puzzle Rush and Stockfish review

![Arcade Chess Puzzles hub with Puzzle of the day and Puzzle Rush next to the account Statistics dashboard](../docs/arcade-chess/puzzles-and-stats.webp)

- **Daily puzzle and streaks:** solve a fresh single-solution tactic every day. Or race the three-minute **Puzzle Rush** clock, where three mistakes end the run.
- **Themed drills and endgames:** practice back-rank, smothered and piece-specific mates, promotions and double checks, or play endgames against Stockfish's defense.
- **Stats, themes and PGN:** track up to 40 games by color and ECO opening, review moves with Stockfish, copy PGN, or start from **Chess960** and custom FENs. Pick from four piece sets and six board palettes in **Settings**.

## Install in Stellarr

Open **Cockpit → Activities**, paste `https://github.com/Arkazzae/StellarrActivities`, choose **Arcade Chess**, and click **Install and enable**. Launch it in a voice channel for multiplayer tables, or open **Add a server and more → Solo activities → Arcade Chess** for bots and puzzles.

[All activities](../README.md) · [Changelog](CHANGELOG.md) · [Releases](https://github.com/Arkazzae/StellarrActivities/releases) · [Artwork and licences](ARTWORK.md)
