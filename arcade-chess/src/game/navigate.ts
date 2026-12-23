/**
 * Moving between screens. There is one board, so opening another game would throw away the one being
 * played: these helpers ask first, end a puzzle drill, and let a room's game carry on in the room.
 */

import type { OpponentId } from "@/ai/bots";
import { presetGoal } from "@/engine/positions";
import { hasRoomGame, leaveRoomGame, openRoom } from "@/online/sync";
import { useDrillStore } from "@/state/drill";
import { isSpectating, useGameStore, type GameState } from "@/state/game";
import { useUiStore, type PlayMode, type View } from "@/state/ui";
import { resumeAudio } from "@/sounds";

/** A puzzle from the Puzzles page can be opened again any time; a Chess960 start or a pasted position is a game like any other. */
export function isPuzzle({ solver, drill, startFen }: Pick<GameState, "solver" | "drill" | "startFen">): boolean {
  return drill || (solver !== null && presetGoal(startFen) !== null);
}

/** A game against a bot the player would be sorry to lose: under way, with a move from each side. */
export function gameAtStake(): boolean {
  const game = useGameStore.getState();
  return game.phase === "playing" && !game.online && !isPuzzle(game) && !isSpectating(game) && game.moves.length >= 2;
}

/** Run `action`, which replaces the game on the board, after asking when a game is at stake. */
export function guardGame(action: () => void): void {
  if (gameAtStake()) useUiStore.getState().setLeaving(action);
  else action();
}

function stopDrill(): void {
  if (!useDrillStore.getState().kind) return;
  useDrillStore.getState().stop();
  // A room game may have taken the board since.
  if (useGameStore.getState().drill) useGameStore.getState().reset();
}

/** The bot screen in a mode, with an opponent when one was picked elsewhere (the ladder, the title screen). */
export function openLobby(mode: PlayMode, opponent?: OpponentId): void {
  resumeAudio();
  guardGame(() => {
    stopDrill();
    leaveRoomGame();
    useGameStore.getState().reset();
    const ui = useUiStore.getState();
    ui.setMode(mode);
    if (opponent) ui.choose(opponent);
    ui.setView("play");
  });
}

/** Back to the game on the board, whichever screen the player wandered off to. */
export function resumeGame(): void {
  useGameStore.setState({ unseen: false });
  useUiStore.getState().setView("play");
}

/** Open a screen from the menu. */
export function goTo(view: View): void {
  resumeAudio();
  stopDrill();
  const ui = useUiStore.getState();
  const game = useGameStore.getState();
  // A room game waiting for the player takes the board.
  if (view === "online") return hasRoomGame() ? guardGame(openRoom) : openRoom();
  const playing = (game.phase === "playing" || game.unseen) && !game.online;
  // Play, Chaos Chess and Puzzles lead back to their own game while it runs, or when it ended unseen.
  if (view === "chaos" && playing && game.chaos.enabled) return resumeGame();
  if (view === "puzzles" && playing && game.solver && ui.view !== "play") return resumeGame();
  if (view === "play") {
    if (playing && !game.chaos.enabled && !game.solver) return resumeGame();
    return openLobby(ui.mode === "match" ? "match" : "vsBot");
  }
  leaveRoomGame();
  ui.setView(view);
}
