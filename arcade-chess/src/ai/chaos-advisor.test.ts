import { beforeEach, describe, expect, it, vi } from "vitest";
import { Chess } from "chess.js";
import { CHAOS_EFFECT_BY_ID, createActiveChaosEffect, materialScore, type ChaosEffectId } from "@/engine/chaos";
import { createClock } from "@/engine/clock";
import type { PieceColor } from "@/engine/types";

/** An engine that counts material, for the side to move. */
const search = vi.fn();
vi.mock("./stockfish-player", () => ({ stockfishPlayer: { search } }));

const { planChaosCard, withCards, withTaste } = await import("./chaos-advisor");

const clock = createClock({ initial: 0, increment: 0 });
const table = { clock, timed: false };
const active = (id: ChaosEffectId, owner: PieceColor) => createActiveChaosEffect(CHAOS_EFFECT_BY_ID[id], owner, 0, id);
const view = (w: ChaosEffectId[], b: ChaosEffectId[] = []) => ({ ...table, moveCount: 8, activeEffects: { w: w.map((id) => active(id, "w")), b: b.map((id) => active(id, "b")) } });
const LIMITS = { depth: 8, moveTimeMs: 100 };

beforeEach(() => {
  search.mockReset();
  search.mockImplementation(({ startFen }: { startFen: string }) => {
    const chess = new Chess(startFen);
    const side = chess.turn() as PieceColor;
    return Promise.resolve({ lines: [{ cp: 100 * (materialScore(chess, side) - materialScore(chess, side === "w" ? "b" : "w")), mate: null }] });
  });
});

describe("a bot's moves with cards in play", () => {
  it("leaves the engine's list alone without cards", async () => {
    const list = [{ uci: "e2e4", score: 30 }];
    expect(await withCards(new Chess().fen(), list, view([]), LIMITS)).toEqual(list);
    expect(search).not.toHaveBeenCalled();
  });

  it("drops a capture that a card turns into a loss", async () => {
    const fen = "4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1";
    const moves = await withCards(fen, [{ uci: "d1d5", score: 900 }, { uci: "d1d4", score: 800 }], view(["chain_reaction"]), LIMITS);
    expect(moves[0]).toEqual({ uci: "d1d4", score: 800 });
    expect(moves.find((move) => move.uci === "d1d5")!.score).toBeLessThan(200);
  });

  it("adds a move the engine passed over when a card rewards it", async () => {
    // Soul Harvest is one capture short: taking the pawn brings the queen back.
    const cards = view(["soul_harvest"]);
    cards.activeEffects.w[0].progress = 1;
    const moves = await withCards("4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1", [{ uci: "e1f2", score: 20 }], cards, LIMITS);
    expect(moves[0].uci).toBe("e4d5");
    expect(moves[0].score).toBeGreaterThan(800);
  });
});

describe("a bot's card", () => {
  const fen = "3qk3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1";

  it("is the one whose board the engine likes best, with its squares", async () => {
    const plan = await planChaosCard(["pawn_bloom", "queens_gambit", "iron_pawns"], fen, "w", table, "nox", { random: () => 0 });
    expect(plan.effectId).toBe("queens_gambit");
    expect(plan.squares).toHaveLength(1);
  });

  it("is still chosen when the engine does not answer", async () => {
    search.mockRejectedValue(new Error("gone"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const plan = await planChaosCard(["pawn_bloom", "queens_gambit", "iron_pawns"], fen, "w", table, "nox", { random: () => 0 });
    expect(plan.effectId).toBe("queens_gambit");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("is not planned further once the player has left", async () => {
    const leaving = new AbortController();
    leaving.abort();
    await expect(planChaosCard(["queens_gambit"], fen, "w", table, "nox", { signal: leaving.signal })).rejects.toThrow();
  });

  it("follows a character's taste, but not into a useless card", () => {
    const cards = (favourite: number) => [{ effectId: "queens_gambit" as const, worth: 400 }, { effectId: "hourglass" as const, worth: favourite }];
    const fan = "bruno";
    expect(withTaste(undefined, cards(390), 0).effectId).toBe("queens_gambit");
    expect(withTaste(fan, cards(390), 0).effectId).toBe("hourglass");
    expect(withTaste(fan, cards(10), 0).effectId).toBe("queens_gambit");
    expect(withTaste(fan, cards(390), 0.999).effectId).toBe("queens_gambit");
  });
});
