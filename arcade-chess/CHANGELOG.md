# Changelog

## 0.4.0

- **Chaos Chess is open.** Every four moves the game stops and each side drafts one of three cards from a deck of 50. Pick a rival from five, choose your colour and clock, and browse the whole deck before you play.
- The draft now lies beside the board instead of over it. Highlight a card to see the squares it can reach, then play it with a click, or with keys 1–3 and Enter. On a phone the hand slides up from the bottom and folds away.
- A bot turns its card face up and gives you time to read it before it takes effect. The squares a card changes light up, cards that fire later are named over the board, and the result screen lists every card both sides played.
- Without a clock, cards that only move time stay out of the deck, and the Chaos menu says how many.
- **One look for the whole arcade.** The interface now matches the pixel-art bots: a pixel font, framed panels and buttons, a dark plum palette, new menu and puzzle icons, a pixel-art piece set (the new default), and new art for all 50 cards and the five Chaos rivals. The Classic, Cartoon and Tournament sets are still in the settings.
- A new start screen: your next rival on the ladder challenges you, or the game you left waits to be continued. Statistics moved to their own page.
- Starting something new while a bot game is under way asks before it throws that game away. The menu marks where a game is waiting.
- After a win on the ladder you can go straight to the next rival. Short arcade jingles mark the draft, the cards and the result.
- **The bots understand the cards.** A bot tries each of its three cards, and each square a card could go to, on a copy of the board and lets Stockfish compare the results. When it moves it counts what the cards in play will do: it no longer takes a pawn with a queen that Chain Reaction would turn into a pawn, and it goes after moves its own cards reward. Hints know the cards too. Chance stays chance: a bot cannot see what Gambler's Coin, Wild Growth or Crown of Chance will bring.
- Card fixes: only cards that can do something are dealt; a second card no longer turns a piece another card has just upgraded into a weaker one; returning pieces land in their own half, near home; Queen's Gambit keeps the pawn when there is no room for the queen; checkmate and stalemate wait for the draft that could still change them.
- Clock fixes: taking a move back returns the clock to the side to move, a flag falls on every screen, time running out against a side that cannot mate is a draw (not in Chaos Chess), and the last seconds no longer show more time than is left.
- Multiplayer fixes: a host who is already playing cannot be pulled into a second game, a rematch does not start against someone who has left, joining a table asks before it replaces a bot game, and you are told when someone joins your table while you play a bot. Every room game counts in your statistics once, even if you were on another screen when it ended.
- Progress made on two devices at once is merged instead of one overwriting the other. The list of games kept on the instance shows the newest ones however many there are.
- A game that ends while you are on another screen waits on the board to be seen. Reviewing someone else's game shows their names instead of "You". The Chess960 puzzle card no longer promises castling.
- Escape closes every dialog, and the keyboard moves through a game only while the board is in front of you.
- On tablets the board uses the full width again. Low laptop screens show the bot list, the draft and the result without scrolling.

## 0.3.0

- A new cover: the bots charge Mordax across a battlefield-sized board.
- The Players tab ranks everyone on your Stellarr instance, and the ranking stays after the room closes. Finished games are kept too, newest first. Open one to review it on the board.
- The screen stays awake while a game is on the board.

## 0.2.0

- Export a game as a PGN file from the Stellarr activity frame or copy its moves. Built with SDK 0.4.

- Renamed from Stellar Chess to Arcade Chess, to match the game-character bots and the pixel-art look. The folder and the activity id are now `arcade-chess`; there was no release under the old id, so no saved progress is lost.
- A new pixel-art icon (a knight on an arcade screen, also the logo mark in the sidebar) and cover (the bots around the board in a night-time arcade).
- New bots: eight parodies of video-game types instead of eight ordinary people, with 32-bit-style pixel-art portraits (Stockfish too) and new lines in Polish and English: Glut the level-1 slime (250), Zenek the villager NPC (450), Turbo the speedrunner (700), Mimik the treasure-chest trap (1000), Bazyl the travelling merchant (1300), Bronka the tank (1600), Bogdan the fighting-game combo master (1900) and Mordax the final boss (2200). Each keeps its rung's strength, with a play style to match. Records, history and choices against the first ladder move to the character on the same rung.
- Stellarr Elo for Multiplayer: every finished game moves both players' rating (start 1200, K = 32). The Ladder page has a Players tab: the session ranked by Elo with each player's last change, games, wins–draws–losses, score and best rating, the session's results with the change each game made, and your own card with your last games. The bots' ladder moved to a Bots tab. Your Elo is saved in your Stellarr progress and shows under your name in the sidebar.
- Multiplayer opens on its own page instead of a board: open tables waiting for an opponent, games being played with their live position, hosting a game, and who is in the activity. The board opens for a game.
- Multiplayer is now tables: anyone can host a table with their own clock and colour, others join the one they want or watch any game, and several games run at once. A rematch stays at the same table; a player getting up after the game closes it.
- Board look in the settings: three piece sets (Classic, the new default drawn for Stellar Chess; Cartoon; Tournament, the cburnett set) and six square colours, with a preview. Every picture of a piece follows the chosen set.
- Chaos Chess is hidden for now (`CHAOS_ENABLED` in `src/features.ts`). While hidden it was reworked: cards in Multiversal Chess's dark style instead of bright frames and gems, a picture of the card instead of cartoon icons, its own illustration for every one of the 50 cards, and the five opponents redrawn as fantasy classes (Sorceress, Chronomancer, Warrior, Oracle, Arbiter of Chaos).
- The empty statistics page shows where to start: the next ladder rival greeting you, the whole ladder, the puzzle of the day and Puzzle Rush.

## 0.1.0 — 2026-11-27

First version, built from FlyChess 2.0 (`Arkazzae/flychess@27ae022`).

- **No fly.** Removed the fruit-fly opponent: the DROSO-1 model, the connectome, the brain views, their preloader and the fly's "solves" mode.
- **Shell like a chess site.** A sidebar with a Play menu (bot, multiplayer, Chaos Chess, bot vs bot, puzzles, the last game's review), Puzzles, Chaos Chess, Multiplayer, Ladder and Statistics; the mode is chosen only there. On a phone it becomes a top bar.
- **Statistics as the start page.** Games, win rate, longest streak and ladder progress over 7, 14 or 30 days or all time, a day-by-day chart, results by colour, recent games with their review, and the openings played most. Up to 40 games are kept in Stellarr progress.
- **The ladder.** Eight original bots, Kuba (250) to Wiktor (2200), each choosing among Stockfish's lines in its own way and talking in Polish and English, with Stockfish as the configurable top opponent.
- **Multiplayer.** Players in the same Stellarr session post and accept challenges, the host checks every move, and the rest can watch. Games have a clock with increment, draw offers, resignation, a win when the opponent leaves, and rematches, and survive a host reload or failover. Classic chess only.
- **Chaos Chess** (engine from Multiversal Chess):
  - Every four moves the game stops for a draft of three playing cards from a deck of 50 effects; some cards ask for a square on the board.
  - Active cards show as icons with tooltips beside each player, and as cards with their turns and a chronicle in the game panel. Pieces the cards forge, summon, curse or restore have their own art.
  - Its own menu has five original opponents, each with a favourite kind of card. A Chaos game is browsed move by move rather than reviewed by the engine, and does not count on the ladder.
- **Puzzles.**
  - A puzzle rating, a daily streak with the last week, and a different puzzle of the day every day.
  - Puzzle Rush: three minutes, three mistakes.
  - Theme drills on 190 generated mates in one and two, each checked to have a single solution.
  - Test positions and endgames against Stockfish's defence, with a coach and best times, and six badges.
- **Stellarr.** Settings, choices, history, puzzle progress and the language are saved in Stellarr progress, since the activity frame has no `localStorage`. The language follows Stellarr's and sounds follow the Game audio slider. PGN is shown to copy instead of downloaded, since activity frames cannot download files.
- **Art and fonts.** Codex generated the pieces (with Chaos variants), the portraits and the icons. The card illustrations, icon and cover come from Multiversal Chess. Fonts are bundled, since Stellarr's content security policy blocks Google Fonts.
- **Fix from FlyChess.** Time controls were read as milliseconds by a clock that counts seconds, which turned "1 min" into almost 17 hours.
