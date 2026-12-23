/**
 * What the room keeps together on shared storage: the instance Elo board and a
 * record of every finished multiplayer game. The host writes both the moment a
 * game ends (the room's own referee decided it); everybody reads. Without the
 * `storage.shared` grant none of this exists and nothing is ever shown — the
 * player's private card in their Stellarr progress stays as it was. Nothing
 * here ever logs; a failed write travels back to the caller.
 */
import type { JsonValue, SharedStorage } from "@stellarr/sdk";
import type { GameResult, TimeControl } from "@/engine/types";
import { START_ELO, type Match, type Profile } from "@/online/protocol";
import { session } from "@/stellarr/sdk";
import type { GameRecord } from "@/state/history";

const BOARD = "elo";
const PREFIX = "games/";

/** Whether this session may use the instance board and the shared game history. */
export function clubAvailable(): boolean {
  const s = session();
  return !!s.storage && s.capabilities.includes("storage");
}

export interface ClubSide {
  id: string;
  name: string;
  avatar: string | null;
}

/** One account on the instance board. */
export interface ClubEntry {
  rank: number;
  id: string;
  name: string;
  avatar: string | null;
  elo: number;
  peak: number;
  games: number;
  w: number;
  d: number;
  l: number;
  at: number;
}

/** One finished game the instance keeps, replayable from its UCI moves. */
export interface ClubGame {
  key: string;
  at: number;
  tc: TimeControl;
  startFen: string;
  /** UCI moves from `startFen`, space-separated. */
  moves: string;
  white: ClubSide;
  black: ClubSide;
  result: GameResult;
  /** Both ratings before the game and what the game moved them. */
  ratings: { w: number; b: number };
  change: { w: number; b: number };
}

/** Write one finished game: its record for the history, then both players on the board. */
export async function publishGame(storage: SharedStorage, match: Match, profiles: Record<string, Profile>, at: number): Promise<void> {
  if (!match.result) return;
  const side = (color: "w" | "b"): ClubSide => ({ id: match.players[color], name: match.names[color], avatar: match.avatars[color] });
  const value = {
    v: 1,
    at,
    tc: match.tc,
    startFen: match.startFen,
    moves: match.moves.join(" "),
    white: side("w"),
    black: side("b"),
    result: { winner: match.result.winner, reason: match.result.reason },
    ratings: match.ratings ?? { w: START_ELO, b: START_ELO },
    change: match.ratingChange ?? { w: 0, b: 0 },
  };
  await storage.records.set(`${PREFIX}${match.id}`, value as unknown as JsonValue);
  const board = storage.board(BOARD);
  for (const color of ["w", "b"] as const) {
    const card = profiles[match.players[color]];
    if (!card) continue;
    await board.save({ score: card.elo, data: { peak: card.peak, games: card.games, w: card.w, d: card.d, l: card.l, at } }, { for: match.players[color] });
  }
}

/** The instance board, strongest first. */
export async function listElo(storage: SharedStorage, limit = 10): Promise<ClubEntry[]> {
  const page = await storage.board(BOARD).top({ limit });
  return page.items.map((entry) => {
    const data = (entry.data ?? {}) as Record<string, unknown>;
    const num = (key: string, fallback: number) => (typeof data[key] === "number" ? (data[key] as number) : fallback);
    return {
      rank: entry.rank,
      id: entry.person.id,
      name: entry.person.name,
      avatar: entry.person.avatar,
      elo: entry.score,
      peak: num("peak", entry.score),
      games: num("games", 0),
      w: num("w", 0),
      d: num("d", 0),
      l: num("l", 0),
      at: num("at", entry.updatedAt),
    };
  });
}

/** Read a stored game record; anything damaged comes back null and is skipped. */
export function parseGame(key: string, value: unknown): ClubGame | null {
  if (typeof value !== "object" || value === null) return null;
  const g = value as Record<string, unknown>;
  if (g.v !== 1 || typeof g.at !== "number" || typeof g.moves !== "string" || typeof g.startFen !== "string") return null;
  if (typeof g.tc !== "object" || g.tc === null) return null;
  const tc = g.tc as Record<string, unknown>;
  if (typeof tc.initial !== "number" || typeof tc.increment !== "number") return null;
  const side = (raw: unknown): ClubSide | null => {
    if (typeof raw !== "object" || raw === null) return null;
    const s = raw as Record<string, unknown>;
    if (typeof s.id !== "string" || typeof s.name !== "string") return null;
    return { id: s.id, name: s.name, avatar: typeof s.avatar === "string" ? s.avatar : null };
  };
  const white = side(g.white);
  const black = side(g.black);
  if (!white || !black) return null;
  if (typeof g.result !== "object" || g.result === null) return null;
  const result = g.result as Record<string, unknown>;
  if (result.winner !== null && result.winner !== "w" && result.winner !== "b") return null;
  if (typeof result.reason !== "string") return null;
  const pair = (raw: unknown): { w: number; b: number } | null => {
    if (typeof raw !== "object" || raw === null) return null;
    const p = raw as Record<string, unknown>;
    return typeof p.w === "number" && typeof p.b === "number" ? { w: p.w, b: p.b } : null;
  };
  const ratings = pair(g.ratings);
  const change = pair(g.change);
  if (!ratings || !change) return null;
  return {
    key,
    at: g.at,
    tc: { initial: tc.initial, increment: tc.increment },
    startFen: g.startFen,
    moves: g.moves,
    white,
    black,
    result: { winner: result.winner as GameResult["winner"], reason: result.reason as GameResult["reason"] },
    ratings,
    change,
  };
}

/** Every record from a key on; the pages come oldest first. */
async function recordsFrom(storage: SharedStorage, after: string | null) {
  const items: { key: string; value: unknown }[] = [];
  do {
    const page = await storage.records.list({ prefix: PREFIX, after, limit: 100 });
    items.push(...page.items);
    after = page.next;
  } while (after);
  return items;
}

const RECENT_MS = 14 * 24 * 60 * 60 * 1000;

/** The games the instance keeps, newest first. */
export async function listGames(storage: SharedStorage, limit = 30, now = session().now()): Promise<ClubGame[]> {
  // A game's key starts with its time, so the last two weeks are read first; a quiet instance needs the older ones too.
  let items = await recordsFrom(storage, `${PREFIX}${Math.floor(now - RECENT_MS).toString(36)}`);
  if (items.length < limit) items = await recordsFrom(storage, null);
  return items
    .flatMap((record) => {
      const game = parseGame(record.key, record.value);
      return game ? [game] : [];
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

/** A kept game as a local review record, seen from the colour the viewer played (white for a stranger). */
export function toRecord(game: ClubGame, me: string): GameRecord {
  const color = game.black.id === me ? "b" : "w";
  return {
    ...(game.white.id === me || game.black.id === me ? {} : { player: game.white.name }),
    id: game.key,
    at: game.at,
    kind: "online",
    opponent: color === "w" ? game.black.name : game.white.name,
    opponentId: null,
    color,
    outcome: game.result.winner === null ? "d" : game.result.winner === color ? "w" : "l",
    reason: game.result.reason,
    startFen: game.startFen,
    moves: game.moves,
  };
}
