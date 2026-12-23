import { beforeEach, describe, expect, it } from "vitest";
import { startClock } from "@/engine/clock";
import { botMovesFor, isSpectating, isWatching, useGameStore } from "./game";

const PLAYERS = {
  w: { userId: "white", username: "White" },
  b: { userId: "black", username: "Black" },
};

describe("game defaults", () => {
  it("resets to an unlimited game", () => {
    useGameStore.getState().newGame({
      timeControl: { initial: 300, increment: 0 },
      seats: { w: null, b: null },
      players: PLAYERS,
    });

    useGameStore.getState().reset();

    expect(useGameStore.getState().timeControl).toEqual({ initial: 0, increment: 0 });
    expect(useGameStore.getState().clock).toMatchObject({ w: 0, b: 0, running: null });
  });
});

describe("premove selection", () => {
  beforeEach(() => {
    useGameStore.getState().newGame({
      timeControl: { initial: 300, increment: 0 },
      seats: { w: { id: "glut" }, b: null },
      players: PLAYERS,
    });
  });

  it("queues a premove while the opponent has the turn", () => {
    useGameStore.getState().selectSquare("b8");
    useGameStore.getState().selectSquare("c6");

    expect(useGameStore.getState().premove).toEqual({
      from: "b8",
      to: "c6",
      promotion: undefined,
    });
    expect(useGameStore.getState().selectedSquare).toBeNull();
  });

  it("switches the origin instead of targeting another own piece", () => {
    useGameStore.getState().selectSquare("b8");
    useGameStore.getState().selectSquare("g8");

    expect(useGameStore.getState().selectedSquare).toBe("g8");
    expect(useGameStore.getState().premove).toBeNull();
  });

  it("cancels the origin when the selected square is clicked again", () => {
    useGameStore.getState().selectSquare("b8");
    useGameStore.getState().selectSquare("b8");

    expect(useGameStore.getState().selectedSquare).toBeNull();
    expect(useGameStore.getState().premove).toBeNull();
  });

  it("preserves a queued premove while applying the opponent's move", () => {
    useGameStore.getState().selectSquare("b8");
    useGameStore.getState().selectSquare("c6");

    const state = useGameStore.getState();
    const whiteMove = state.chess.move({ from: "e2", to: "e4" });
    expect(whiteMove).toBeTruthy();
    state.applyMove(whiteMove!);

    expect(useGameStore.getState().premove).toEqual({
      from: "b8",
      to: "c6",
      promotion: undefined,
    });
  });
});

describe("local two-player game", () => {
  beforeEach(() => {
    useGameStore.getState().newGame({
      timeControl: { initial: 300, increment: 0 },
      seats: { w: null, b: null },
      players: PLAYERS,
    });
  });

  it("lets both sides move in turn without a bot", () => {
    expect(useGameStore.getState().tryMove("e2", "e4")).toMatchObject({ san: "e4" });
    expect(useGameStore.getState().tryMove("e7", "e5")).toMatchObject({ san: "e5" });

    const state = useGameStore.getState();
    expect(state.seats).toEqual({ w: null, b: null });
    expect(state.myColor).toBeNull();
    expect(state.moves).toEqual(["e4", "e5"]);
    expect(state.chess.turn()).toBe("w");
  });

  it("still rejects a move made by the wrong side", () => {
    expect(useGameStore.getState().tryMove("e7", "e5")).toBeNull();
    expect(useGameStore.getState().moves).toEqual([]);
  });

  it("tracks captures without traversing chess.js history", () => {
    useGameStore.getState().tryMove("e2", "e4");
    useGameStore.getState().tryMove("d7", "d5");
    useGameStore.getState().tryMove("e4", "d5");

    expect(useGameStore.getState().capturedPieces).toEqual({ w: [], b: ["p"] });
  });

  it("does not duplicate saved captures while replaying a standard game", () => {
    useGameStore.getState().loadPosition(
      "ignored-for-standard-games",
      ["e4", "d5", "exd5"],
      { w: [], b: ["p"] },
    );

    expect(useGameStore.getState().capturedPieces).toEqual({ w: [], b: ["p"] });
  });
});

const MATCH = { w: { id: "bogdan" as const }, b: { id: "stockfish" as const, engine: { skill: 5, depth: 6, moveTimeMs: 500 } } };

describe("a game between two bots", () => {
  beforeEach(() => {
    useGameStore.getState().newGame({
      timeControl: { initial: 300, increment: 0 },
      seats: MATCH,
      players: PLAYERS,
    });
  });

  it("is watched by the player while the bots move for both colours", () => {
    const state = useGameStore.getState();
    expect(isSpectating(state)).toBe(true);
    expect(state.myColor).toBeNull();
    expect(state.seats).toEqual(MATCH);
    expect(botMovesFor(state, "w")).toBe(true);
    expect(botMovesFor(state, "b")).toBe(true);
  });

  it("does not let the watching player move or select pieces", () => {
    expect(useGameStore.getState().tryMove("e2", "e4")).toBeNull();
    useGameStore.getState().selectSquare("e2");

    const state = useGameStore.getState();
    expect(state.moves).toEqual([]);
    expect(state.selectedSquare).toBeNull();
  });

  it("stops the clock while paused and resumes without it", () => {
    const state = useGameStore.getState();
    useGameStore.setState({ clock: startClock(state.clock, "w") });

    useGameStore.getState().setPaused(true);
    expect(useGameStore.getState()).toMatchObject({ paused: true, clock: { running: null } });

    // The next bot move starts the clock again.
    useGameStore.getState().setPaused(false);
    expect(useGameStore.getState()).toMatchObject({ paused: false, clock: { running: null } });
  });

  it("starts every new game unpaused", () => {
    useGameStore.getState().setPaused(true);
    useGameStore.getState().newGame({ timeControl: { initial: 0, increment: 0 }, seats: MATCH, players: PLAYERS });

    expect(useGameStore.getState().paused).toBe(false);
  });

  it("only pauses games the player watches", () => {
    useGameStore.getState().newGame({ timeControl: { initial: 0, increment: 0 }, seats: { w: null, b: { id: "bogdan" } }, players: PLAYERS });
    useGameStore.getState().setPaused(true);

    const state = useGameStore.getState();
    expect(state.paused).toBe(false);
    expect(state.myColor).toBe("w");
    expect(isSpectating(state)).toBe(false);
    expect(botMovesFor(state, "w")).toBe(false);
    expect(botMovesFor(state, "b")).toBe(true);
  });
});

const PHILIDOR = "4k3/8/r7/4PK2/8/8/8/7R b - - 0 1";

describe("a game from a set-up position", () => {
  beforeEach(() => {
    useGameStore.getState().reset();
    useGameStore.getState().newGame({
      timeControl: { initial: 0, increment: 0 },
      seats: { w: { id: "bogdan" }, b: null },
      players: PLAYERS,
      startFen: PHILIDOR,
    });
  });

  it("starts from that position with its side to move", () => {
    const state = useGameStore.getState();
    expect(state.startFen).toBe(PHILIDOR);
    expect(state.fen).toBe(PHILIDOR);
    expect(state.myColor).toBe("b");
    expect(state.tryMove("a6", "b6")).toMatchObject({ san: "Rb6" });
  });

  it("takes back to the starting position, not the usual one", () => {
    useGameStore.getState().tryMove("a6", "b6");
    useGameStore.getState().applyMove(useGameStore.getState().chess.move("Rh7") as never);

    expect(useGameStore.getState().takeback()).toBe(2);
    expect(useGameStore.getState().fen).toBe(PHILIDOR);
    expect(useGameStore.getState().takeback()).toBe(0);
  });

  it("writes the position into the PGN", () => {
    useGameStore.getState().tryMove("a6", "b6");
    const pgn = useGameStore.getState().chess.pgn();

    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${PHILIDOR}"]`);
    expect(pgn).toContain("1. ... Rb6");
  });

  it("goes back to the usual position after the game", () => {
    useGameStore.getState().reset();
    expect(useGameStore.getState().startFen).toBe("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  });
});

describe("the board before a game", () => {
  it("previews the chosen start only in the lobby", () => {
    useGameStore.getState().reset();
    useGameStore.getState().previewStart(PHILIDOR);
    expect(useGameStore.getState()).toMatchObject({ phase: "lobby", fen: PHILIDOR, startFen: PHILIDOR });

    useGameStore.getState().newGame({ timeControl: { initial: 0, increment: 0 }, seats: { w: null, b: { id: "bogdan" } }, players: PLAYERS });
    useGameStore.getState().previewStart(PHILIDOR);
    expect(useGameStore.getState().fen).toBe("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  });
});

describe("a position from the Positions tab", () => {
  const SMOTHERED = "5r1k/6pp/7N/8/2Q5/8/6PP/6K1 w - - 0 1";
  const SOLVE = { w: null, b: { id: "stockfish" as const, engine: { skill: 20, depth: 18, moveTimeMs: 1000 } } };

  it("is played by the player from the side to move and stops once judged", () => {
    useGameStore.getState().newGame({ timeControl: { initial: 0, increment: 0 }, seats: SOLVE, players: PLAYERS, startFen: SMOTHERED, solver: "w" });
    expect(useGameStore.getState()).toMatchObject({ solver: "w", verdict: null, myColor: "w", flipped: false });

    useGameStore.getState().setVerdict("failed");
    expect(useGameStore.getState()).toMatchObject({ phase: "ended", verdict: "failed", result: null });
    useGameStore.getState().setVerdict("solved");
    expect(useGameStore.getState().verdict).toBe("failed");

    useGameStore.getState().reset();
    expect(useGameStore.getState()).toMatchObject({ solver: null, verdict: null });
  });
});

describe("an online game", () => {
  beforeEach(() => useGameStore.getState().reset());
  const ONLINE_PLAYERS = {
    w: { userId: "ala", username: "Ala", avatarUrl: null },
    b: { userId: "bob", username: "Bob", avatarUrl: null },
  };
  const load = (myColor: "w" | "b" | null, moves: string[] = ["e2e4", "e7e5"]) => useGameStore.getState().loadOnline({
    matchId: "m1",
    myColor,
    players: ONLINE_PLAYERS,
    timeControl: { initial: 300, increment: 0 },
    startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    moves,
    clock: { w: 300_000, b: 299_000, running: "w", lastTick: Date.now() },
    result: null,
  });

  it("shows the room's position, captures and turn", () => {
    load("b", ["e2e4", "d7d5", "e4d5"]);
    const state = useGameStore.getState();
    expect(state).toMatchObject({ phase: "playing", myColor: "b", moves: ["e4", "d5", "exd5"], online: { matchId: "m1" }, flipped: true });
    expect(state.capturedPieces.b).toEqual(["p"]);
    expect(state.lastMove).toEqual({ from: "e4", to: "d5" });
  });

  it("lets the player move on their turn but never take back", () => {
    load("w");
    expect(useGameStore.getState().tryMove("g1", "f3")).toMatchObject({ san: "Nf3" });
    expect(useGameStore.getState().takeback()).toBe(0);
    expect(useGameStore.getState().moves).toHaveLength(3);
  });

  it("keeps watchers' hands off the pieces", () => {
    load(null);
    expect(isWatching(useGameStore.getState())).toBe(true);
    expect(useGameStore.getState().tryMove("g1", "f3")).toBeNull();
    useGameStore.getState().selectSquare("g1");
    expect(useGameStore.getState().selectedSquare).toBeNull();
  });

  it("keeps how the board is turned when the same game is reloaded", () => {
    load("w");
    useGameStore.getState().flipBoard();
    load("w", ["e2e4", "e7e5", "g1f3"]);
    expect(useGameStore.getState()).toMatchObject({ flipped: true, moves: ["e4", "e5", "Nf3"] });
  });
});

describe("a game that has ended", () => {
  beforeEach(() => {
    useGameStore.getState().newGame({ timeControl: { initial: 0, increment: 0 }, seats: { w: null, b: { id: "glut" } }, players: PLAYERS });
  });

  it("takes no more moves and leaves nothing half-done on the board", () => {
    const game = useGameStore.getState;
    game().selectSquare("e2");
    expect(game().selectedSquare).toBe("e2");
    game().setResult({ winner: "b", reason: "resignation" });
    expect(game()).toMatchObject({ phase: "ended", selectedSquare: null, legalMoves: [], premove: null, promotionPending: null });
    expect(game().tryMove("e2", "e4")).toBeNull();
    expect(game().moves).toEqual([]);
  });
});

describe("promotion", () => {
  const start = (startFen: string) => useGameStore.getState().newGame({ timeControl: { initial: 0, increment: 0 }, seats: { w: null, b: { id: "glut" } }, players: PLAYERS, startFen });

  it("asks for a piece only when the pawn can really get there", () => {
    start("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
    useGameStore.getState().tryMove("a7", "c8");
    expect(useGameStore.getState().promotionPending).toBeNull();
    useGameStore.getState().tryMove("a7", "a8");
    expect(useGameStore.getState().promotionPending).toMatchObject({ from: "a7", to: "a8" });
  });
});

describe("taking a move back", () => {
  it("hands the clock to whoever is to move, and stops it at the start of the game", () => {
    useGameStore.getState().newGame({ timeControl: { initial: 300, increment: 0 }, seats: { w: null, b: { id: "glut" } }, players: PLAYERS });
    const game = useGameStore.getState;
    game().tryMove("e2", "e4");
    for (const san of ["e5", "Nf3", "Nc6"]) game().applyMove(game().chess.move(san));
    expect(game().clock.running).toBe("w");
    expect(game().takeback()).toBe(2);
    expect(game().moves).toEqual(["e4", "e5"]);
    expect(game().clock.running).toBe("w");
    expect(game().takeback()).toBe(2);
    expect(game().moves).toEqual([]);
    expect(game().clock.running).toBeNull();
  });
});
