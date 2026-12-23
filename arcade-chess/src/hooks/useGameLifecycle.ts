/**
 * Game-wide effects: detecting the end of the game and keyboard navigation
 * through the move list.
 */

import { useEffect, useRef } from "react";
import { useGameStore } from "@/state/game";
import { isFlagged, isUnlimited } from "@/engine/clock";
import { finishGame, markUnseen } from "@/game/session";
import { canMate } from "@/online/protocol";
import { isDialogOpen } from "@/lib/dialog";
import { useUiStore } from "@/state/ui";
import { presetGoal, puzzleVerdict } from "@/engine/positions";

/** End the game when a flag has fallen. Against a king that nothing can mate it is a draw, except in Chaos, where a card may still bring the piece. */
function checkFlags(): void {
  const { chess, clock, phase, timeControl, online, drill, chaos } = useGameStore.getState();
  if (phase !== "playing" || isUnlimited(timeControl) || online || drill) return;
  for (const [side, rival] of [["w", "b"], ["b", "w"]] as const) {
    if (!isFlagged(clock, side)) continue;
    finishGame({ winner: chaos.enabled || canMate(chess, rival) ? rival : null, reason: "timeout" });
    return;
  }
}

export function useGameLifecycle(): void {
  const fen = useGameStore((s) => s.fen);
  const phase = useGameStore((s) => s.phase);
  const drafting = useGameStore((s) => s.chaos.draft !== null);
  const clock = useGameStore((s) => s.clock);
  const result = useGameStore((s) => s.result);
  const warned = useRef(false);

  useEffect(() => {
    const state = useGameStore.getState();
    const { chess } = state;
    // An online game ends when the room's host says so (see online/sync); a puzzle drill judges its own moves.
    if (phase !== "playing" || state.online || state.drill) return;
    // A Chaos card can still get a king out of mate or bring a piece back: with cards on the table only the drawn-out games end.
    if (drafting && !chess.isThreefoldRepetition() && !chess.isDrawByFiftyMoves()) return;
    if (chess.isCheckmate()) finishGame({ winner: chess.turn() === "w" ? "b" : "w", reason: "checkmate" });
    else if (chess.isStalemate()) finishGame({ winner: null, reason: "stalemate" });
    else if (chess.isInsufficientMaterial()) finishGame({ winner: null, reason: "insufficient" });
    else if (chess.isThreefoldRepetition()) finishGame({ winner: null, reason: "threefold" });
    else if (chess.isDrawByFiftyMoves()) finishGame({ winner: null, reason: "fifty_moves" });
  }, [fen, phase, drafting]);

  // A test from the Positions tab is judged after every move, and stops once decided.
  useEffect(() => {
    const { solver, verdict, startFen, chess, setVerdict } = useGameStore.getState();
    const goal = presetGoal(startFen);
    if (phase === "lobby" || !solver || verdict || !goal) return;
    const decided = puzzleVerdict(goal, startFen, chess, result);
    if (!decided) return;
    setVerdict(decided);
    // Stopped by the verdict alone (a mate in 2 missed): there was no result to mark.
    if (!result) markUnseen();
  }, [fen, phase, result]);

  useEffect(checkFlags, [clock, phase]);
  // The clocks on the board tick only while it is on the screen; the time runs out elsewhere too.
  useEffect(() => {
    if (phase !== "playing" || !clock.running) return;
    const timer = window.setInterval(checkFlags, 500);
    return () => window.clearInterval(timer);
  }, [phase, clock.running]);

  useEffect(() => {
    if (phase === "lobby") warned.current = false;
  }, [phase]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable || target.getAttribute("role") === "slider")) return;
      // The keys belong to the board, while it is what the player is looking at.
      const { view } = useUiStore.getState();
      const { chaos, phase, moves, viewPly, setViewPly } = useGameStore.getState();
      if ((view !== "play" && view !== "online") || phase === "lobby" || isDialogOpen()) return;
      // A Chaos draft or a card waiting for its square has them (the draft browses its cards with the arrows), unless an earlier move is shown.
      if ((chaos.draft || chaos.pendingChoice) && viewPly === null) return;
      const current = viewPly ?? moves.length;
      if (event.key === "ArrowLeft") setViewPly(current - 1);
      else if (event.key === "ArrowRight") setViewPly(current + 1);
      else if (event.key === "Home") setViewPly(0);
      else if (event.key === "End") setViewPly(null);
      else if (event.key === "f" && !event.ctrlKey && !event.metaKey) useGameStore.getState().flipBoard();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
