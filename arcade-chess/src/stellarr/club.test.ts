import { describe, expect, it } from "vitest";
import { parseGame, toRecord } from "./club";

const GAME = {
  v: 1,
  at: 1765_0000_0000,
  tc: { initial: 180, increment: 2 },
  startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  moves: "e2e4 e7e5 g1f3",
  white: { id: "w1", name: "Ala", avatar: null },
  black: { id: "b1", name: "Bob", avatar: "https://example.invalid/b.png" },
  result: { winner: "w" as const, reason: "checkmate" },
  ratings: { w: 1200, b: 1200 },
  change: { w: 16, b: -16 },
};

describe("the games the instance keeps", () => {
  it("reads a stored record back", () => {
    const game = parseGame("games/m1", GAME);
    expect(game?.key).toBe("games/m1");
    expect(game?.white.name).toBe("Ala");
    expect(game?.black.avatar).toBe("https://example.invalid/b.png");
    expect(game?.change.b).toBe(-16);
    expect(game?.moves).toBe("e2e4 e7e5 g1f3");
  });

  it("refuses damaged records instead of showing half a game", () => {
    expect(parseGame("games/x", null)).toBeNull();
    expect(parseGame("games/x", { ...GAME, v: 2 })).toBeNull();
    expect(parseGame("games/x", { ...GAME, moves: 42 })).toBeNull();
    expect(parseGame("games/x", { ...GAME, tc: { initial: 180 } })).toBeNull();
    expect(parseGame("games/x", { ...GAME, white: { id: "w1" } })).toBeNull();
    expect(parseGame("games/x", { ...GAME, result: { winner: "draw", reason: "checkmate" } })).toBeNull();
    expect(parseGame("games/x", { ...GAME, change: { w: 16 } })).toBeNull();
  });

  it("accepts a draw without a winner", () => {
    const game = parseGame("games/m2", { ...GAME, result: { winner: null, reason: "agreement" } });
    expect(game?.result.winner).toBeNull();
  });

  it("turns a kept game into a review record from the viewer's colour", () => {
    const game = parseGame("games/m1", GAME)!;
    const white = toRecord(game, "w1");
    expect(white.color).toBe("w");
    expect(white.outcome).toBe("w");
    expect(white.opponent).toBe("Bob");
    expect(white.kind).toBe("online");
    const black = toRecord(game, "b1");
    expect(black.color).toBe("b");
    expect(black.outcome).toBe("l");
    expect(black.opponent).toBe("Ala");
    const stranger = toRecord(game, "nobody");
    expect(stranger.color).toBe("w");
    expect(stranger.id).toBe("games/m1");
  });
});
