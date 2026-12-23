import { beforeEach, describe, expect, it } from "vitest";
import { useGameStore } from "@/state/game";
import { useUiStore } from "@/state/ui";
import type { ChaosEffectId } from "@/engine/chaos";
import type { Move } from "@/engine/types";
import { startGame } from "@/game/session";
import { playRevealed } from "./useChaosBotDraft";

const game = () => useGameStore.getState();
const move = (san: string) => game().applyMove(game().chess.move(san) as unknown as Move);

/** A Chaos game after four full moves, with the given hand for whoever chooses. */
function drafting(options: ChaosEffectId[]) {
  useUiStore.getState().setMode("chaos");
  useUiStore.getState().setSide("w");
  startGame();
  for (const san of ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "d3", "Bc5"]) move(san);
  deal(options);
}
const deal = (options: ChaosEffectId[]) => useGameStore.setState({ chaos: { ...game().chaos, draft: { ...game().chaos.draft!, options } } });

beforeEach(() => {
  game().reset();
  useUiStore.getState().setChaosReveal(null);
});

describe("a bot's face-up card", () => {
  it("takes effect once it has been shown, and only once", () => {
    drafting(["phoenix_piece", "hourglass", "blink"]);
    const first = game().chaos.draft!.chooser;
    // The player's own card first, when the round starts with them.
    if (first === "w") {
      expect(game().chooseChaosEffect("phoenix_piece")).toBe(true);
      deal(["cursed_square", "hourglass", "blink"]);
    }
    const bot = game().chaos.draft!.chooser;
    expect(bot).toBe("b");
    const card = game().chaos.draft!.options[0];
    useUiStore.getState().setChaosReveal({ effectId: card, squares: [] });
    playRevealed();
    expect(useUiStore.getState().chaosReveal).toBeNull();
    expect(game().chaos.pickedEffectIds.b).toEqual([card]);
    const history = game().chaos.history.length;
    playRevealed();
    expect(game().chaos.history).toHaveLength(history);
  });

  it("is never played for the player", () => {
    drafting(["phoenix_piece", "hourglass", "blink"]);
    if (game().chaos.draft!.chooser === "b") {
      expect(game().chooseChaosEffect("phoenix_piece")).toBe(true);
      deal(["cursed_square", "hourglass", "blink"]);
    }
    useUiStore.getState().setChaosReveal({ effectId: game().chaos.draft!.options[0], squares: [] });
    playRevealed();
    expect(game().chaos.pickedEffectIds.w).toEqual([]);
  });
});

describe("the burst on the board", () => {
  it("lights the squares a card marks, and goes out with the next move", () => {
    drafting(["cursed_square", "hourglass", "blink"]);
    expect(game().chooseChaosEffect("cursed_square")).toBe(true);
    const marked = Object.values(game().chaos.activeEffects).flat().find((effect) => effect.effectId === "cursed_square")!.markedSquare!;
    expect(game().chaosFlash?.squares).toContain(marked);

    deal(["phoenix_piece", "hourglass", "blink"]);
    expect(game().chooseChaosEffect("phoenix_piece")).toBe(true);
    // A card that only waits for something to happen changes no square.
    expect(game().chaosFlash).toBeNull();
    expect(game().chaos.draft).toBeNull();
  });
});
