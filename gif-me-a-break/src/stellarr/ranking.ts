/**
 * The instance ranking. When a match ends the host keeps the best single-match
 * score of every player who scored on one shared board (`keep: "higher"`); the
 * lobby reads the top back for everybody. Writing needs the `storage.shared`
 * permission and the host seat — reading only the permission — and without
 * them the board is simply never shown. Nothing here ever logs; a failed save
 * travels back to the caller, which shows it.
 */
import type { SharedStorage } from "@stellarr/sdk";
import { standings } from "../game/rules.ts";
import type { Game } from "../net/game.ts";

const BOARD = "standings";

/** Whether this session may show the ranking at all. */
export function rankingAvailable(game: Game): boolean {
  return !!game.session.storage && game.session.capabilities.includes("storage");
}

/**
 * The host's best-match scores of the finished match; already-greater entries stay. Nobody can be
 * written once they have left the session, so a player who is gone does not cost the others theirs.
 */
export async function saveScores(game: Game): Promise<void> {
  const storage = game.session.storage;
  if (!storage) return;
  const board = storage.board(BOARD);
  const data = { mode: game.state.settings.mode, at: Date.now() };
  let failure: unknown = null;
  for (const row of standings(game.state)) {
    if (row.score <= 0) continue;
    try {
      await board.save({ score: row.score, data }, { for: row.player.id, keep: "higher" });
    } catch (error) {
      if (game.connected(row.player.id)) failure ??= error;
    }
  }
  if (failure) throw failure;
}

export interface RankingRow {
  rank: number;
  id: string;
  name: string;
  avatar: string | null;
  score: number;
  /** The mode of the match the score came from, when the entry carries one. */
  mode: string;
  at: number;
}

/** The board's best, highest first. */
export async function listRanking(storage: SharedStorage, limit = 10): Promise<RankingRow[]> {
  const page = await storage.board(BOARD).top({ limit });
  return page.items.map((entry) => {
    const data = (entry.data ?? {}) as Record<string, unknown>;
    return {
      rank: entry.rank,
      id: entry.person.id,
      name: entry.person.name,
      avatar: entry.person.avatar,
      score: entry.score,
      mode: typeof data.mode === "string" ? data.mode : "",
      at: typeof data.at === "number" ? data.at : entry.updatedAt,
    };
  });
}
