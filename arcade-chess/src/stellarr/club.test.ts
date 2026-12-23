import { describe, expect, it, vi } from "vitest";
import { listGames, parseGame, toRecord } from "./club";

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
    expect(stranger.player).toBe("Ala");
    expect(white.player).toBeUndefined();
  });

  it("lists the newest games however many the instance keeps", async () => {
    const day = 24 * 60 * 60 * 1000;
    const now = GAME.at + 100 * day;
    // Oldest first, a hundred to a page, as the storage gives them.
    const records = Array.from({ length: 260 }, (_, i) => {
      const at = now - (260 - i) * (day / 4);
      return { key: `games/${at.toString(36)}-${i}`, value: { ...GAME, at } };
    });
    const list = vi.fn(({ after, limit }: { after?: string | null; limit: number }) => {
      const from = after ? records.findIndex((record) => record.key > after) : 0;
      const items = from < 0 ? [] : records.slice(from, from + limit);
      return Promise.resolve({ items, next: items.length === limit ? items.at(-1)!.key : null });
    });
    const games = await listGames({ records: { list } } as never, 30, now);
    expect(games).toHaveLength(30);
    expect(games[0].at).toBe(records.at(-1)!.value.at);
    expect(list).toHaveBeenCalledTimes(1);
    // A quiet instance: nothing in the last two weeks, so the older games are read.
    const old = await listGames({ records: { list } } as never, 30, now + 60 * day);
    expect(old[0].at).toBe(records.at(-1)!.value.at);
  });
});
