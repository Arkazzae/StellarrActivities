import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { CHAOS_EFFECT_BY_ID, createActiveChaosEffect, type ChaosEffectId } from "./chaos";
import { chaosBoardValue, chaosPlays, chooseChaosEffectForBot, chooseChaosTargetsForBot, clockSwing, lastingValue, MATE_VALUE, previewChaosMoves, timeValue, type ChaosTable } from "./chaos-bot";
import { createClock } from "./clock";
import type { PieceColor } from "./types";

const CLOCK = createClock({ initial: 300, increment: 0 });
const TIMED: ChaosTable = { clock: CLOCK, timed: true };
const UNTIMED: ChaosTable = { clock: createClock({ initial: 0, increment: 0 }), timed: false };
const active = (id: ChaosEffectId, owner: PieceColor) => createActiveChaosEffect(CHAOS_EFFECT_BY_ID[id], owner, 0, id);

describe("what a bot thinks a card is worth", () => {
  it("counts seconds for more the fewer are left, and a fallen flag as the end", () => {
    expect(timeValue(20, 15_000)).toBeGreaterThan(5 * timeValue(20, 300_000));
    expect(clockSwing({ ...CLOCK, w: 20_000, b: 10_000 }, { ...CLOCK, w: 20_000, b: 0 }, "w")).toBe(MATE_VALUE);
    expect(clockSwing({ ...CLOCK, w: 5_000 }, { ...CLOCK, w: 0 }, "w")).toBe(-MATE_VALUE);
  });

  it("takes the time in a scramble and the pieces with minutes on the clock", () => {
    const chess = new Chess("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    const options: ChaosEffectId[] = ["hourglass", "knight_forge"];
    expect(chooseChaosEffectForBot(options, chess, "w", CLOCK)).toBe("knight_forge");
    expect(chooseChaosEffectForBot(options, chess, "w", { ...CLOCK, w: 6_000, b: 6_000 })).toBe("hourglass");
  });

  it("gives nothing for a card whose pieces are gone", () => {
    const chess = new Chess("4k3/8/8/8/8/8/8/R3K3 w - - 0 1");
    for (const id of ["forked_fate", "bishops_oath", "queens_echo", "iron_pawns", "pawn_legacy", "marching_orders"] as const) {
      expect(lastingValue(id, chess, "w", UNTIMED), id).toBe(0);
    }
    expect(lastingValue("rook_foundry", chess, "w", UNTIMED)).toBeGreaterThan(0);
  });

  it("does not look under the crown: the bot cannot know what it brings", () => {
    const [play] = chaosPlays("crown_of_chance", new Chess(), "w", UNTIMED);
    expect(play).toMatchObject({ fen: null, board: 130 });
  });

  it("sees a hanging queen, and a mate on the board", () => {
    const safe = new Chess("4k3/8/8/3q4/8/8/8/R3K3 w - - 0 1");
    const hanging = new Chess("4k3/8/8/q7/8/8/8/R3K3 w Q - 0 1");
    expect(chaosBoardValue(hanging, "w")).toBeGreaterThan(chaosBoardValue(safe, "w") + 300);
    expect(chaosBoardValue(new Chess("R5k1/5ppp/8/8/8/8/8/4K3 b - - 0 1"), "w")).toBe(MATE_VALUE);
  });

  it("swaps its worst piece for the opponent's best", () => {
    const chess = new Chess("3qk3/8/8/8/8/8/8/N3K3 w - - 0 1");
    const squares = chooseChaosTargetsForBot(chess, "chaos_swap", "w");
    expect(squares).toHaveLength(2);
    expect(squares[0]).toBe("a1");
  });
});

describe("what the cards do to a move", () => {
  const preview = (fen: string, w: ChaosEffectId[], b: ChaosEffectId[] = [], table = UNTIMED) =>
    new Map(previewChaosMoves(fen, { w: w.map((id) => active(id, "w")), b: b.map((id) => active(id, "b")) }, table, 9).map((move) => [move.uci, move]));

  it("shows a queen lost to Chain Reaction for the pawn it takes", () => {
    const moves = preview("4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1", ["chain_reaction"]);
    expect(moves.get("d1d5")).toMatchObject({ changed: true, material: -800 });
    expect(moves.get("d1d4")).toMatchObject({ changed: false, material: 0 });
  });

  it("shows the opponent's thorns, and says nothing of luck", () => {
    expect(preview("4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1", [], ["thorn_mail"]).get("d1d5")!.material).toBeLessThan(0);
    expect([...preview("4k3/8/8/8/4P3/8/8/4K3 w - - 0 1", ["wild_growth"]).values()].some((move) => move.changed)).toBe(false);
  });

  it("leaves the clock out of a game without one", () => {
    const fen = "4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1";
    expect(preview(fen, ["momentum"]).get("e4e5")!.time).toBe(0);
    expect(preview(fen, ["momentum"], [], TIMED).get("e4e5")!.time).toBeGreaterThan(0);
  });
});
