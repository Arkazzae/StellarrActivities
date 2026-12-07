/**
 * The room's rules for lobby and match records. Every client registers them
 * and the platform host runs them, one command at a time, so two clients can
 * never both believe they lead: leadership changes only here, as a
 * compare-and-set on the record's epoch. The rules are pure functions of the
 * room state and the participant list.
 */

import type { JsonValue } from "@stellarr/sdk";

import { ALL_FACTIONS, TANK_CLASSES, TANK_PAINT_LIST, type Faction, type TankClassId } from "../game/types.ts";
import type {
  CommandRule,
  LobbyEntry,
  MatchPlayer,
  MatchRecord,
  NetMode,
  Room,
  RoomPeer,
  RoomState,
} from "./transport.ts";

export const CMD_LOBBY = "ib-lobby";
export const CMD_START = "ib-start";
export const CMD_LEAD = "ib-lead";
export const CMD_LEAVE = "ib-leave";
export const CMD_END = "ib-end";

export const MAX_MATCH_PLAYERS = 4;
export const MIN_MATCH_PLAYERS = 2;

const DIFFICULTIES = ["standard", "veteran", "elite"];
const WEATHERS = ["clear", "light_rain", "dense_fog", "storm"];

type Data = Record<string, JsonValue>;

function record(data: JsonValue): Data {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid command.");
  return data as Data;
}

function netMode(value: JsonValue | undefined): NetMode {
  if (value === "coop" || value === "ffa") return value;
  throw new Error("Unknown mode.");
}

export function isConnected(peers: RoomPeer[], id: string | null): boolean {
  return id !== null && peers.some((p) => p.id === id && p.connected);
}

/** A match someone can still play: a player who is here and has not left it. */
export function matchAlive(match: MatchRecord, peers: RoomPeer[]): boolean {
  return match.players.some((p) => !match.gone.includes(p.peerId) && isConnected(peers, p.peerId));
}

function cleanEntry(data: Data): LobbyEntry {
  const mode = netMode(data.mode);
  const faction = ALL_FACTIONS.includes(data.faction as Faction) ? (data.faction as Faction) : null;
  const paint = TANK_PAINT_LIST.includes(data.paint as never) ? (data.paint as LobbyEntry["paint"]) : "desert";
  const tankClass =
    typeof data.tankClass === "string" && data.tankClass in TANK_CLASSES ? (data.tankClass as TankClassId) : "assault";
  return { mode, faction, paint, tankClass, ready: data.ready === true };
}

/** Sets or clears the sender's lobby place; people who left the room drop out on the way. */
export const lobbyRule: CommandRule = (data, from, state, peers) => {
  const lobby: Record<string, LobbyEntry> = {};
  for (const [id, entry] of Object.entries(state.ibLobby)) {
    if (id !== from && peers.some((p) => p.id === id)) lobby[id] = entry;
  }
  if (data !== null) lobby[from] = cleanEntry(record(data));
  return { ibLobby: lobby };
};

function assignFactions(mode: NetMode, wanted: Array<Faction | null>): Faction[] {
  if (mode === "coop") return wanted.map(() => "blue");
  const out: Array<Faction | null> = wanted.map(() => null);
  const taken = new Set<Faction>();
  wanted.forEach((faction, i) => {
    if (faction && !taken.has(faction)) {
      out[i] = faction;
      taken.add(faction);
    }
  });
  return out.map((faction) => {
    if (faction) return faction;
    const free = ALL_FACTIONS.find((f) => !taken.has(f)) ?? "blue";
    taken.add(free);
    return free;
  });
}

/**
 * Starts a match from the ready, connected lobby of a mode: players in id
 * order, the sender leading. A match nobody can play any more is replaced.
 */
export const startRule: CommandRule = (data, from, state, peers, id) => {
  const d = record(data);
  const mode = netMode(d.mode);
  const running = state.ibMatch[mode];
  if (running && matchAlive(running, peers)) throw new Error("A match is already running.");
  const ready = Object.entries(state.ibLobby)
    .filter(([peerId, entry]) => entry.mode === mode && entry.ready && isConnected(peers, peerId))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, MAX_MATCH_PLAYERS);
  if (!ready.some(([peerId]) => peerId === from)) throw new Error("Only a ready player can start.");
  if (ready.length < MIN_MATCH_PLAYERS) throw new Error("At least two ready players are needed.");
  const factions = assignFactions(mode, ready.map(([, entry]) => entry.faction));
  const players: MatchPlayer[] = ready.map(([peerId, entry], i) => ({
    peerId,
    faction: factions[i],
    paint: entry.paint,
    tankClass: entry.tankClass,
  }));
  const seed = typeof d.seed === "number" && Number.isFinite(d.seed) ? Math.abs(Math.floor(d.seed)) % 0x7fffffff : 1;
  const match: MatchRecord = {
    id,
    mode,
    seed,
    difficulty: DIFFICULTIES.includes(d.difficulty as string) ? (d.difficulty as MatchRecord["difficulty"]) : "standard",
    weather: WEATHERS.includes(d.weather as string) ? (d.weather as MatchRecord["weather"]) : null,
    players,
    leader: from,
    epoch: 1,
    gone: [],
  };
  const lobby = { ...state.ibLobby };
  for (const player of players) lobby[player.peerId] = { ...lobby[player.peerId], ready: false };
  return { ibMatch: { ...state.ibMatch, [mode]: match }, ibLobby: lobby };
};

function currentMatch(state: RoomState, d: Data): MatchRecord {
  const match = state.ibMatch[netMode(d.mode)];
  if (!match || match.id !== d.id) throw new Error("That match is over.");
  return match;
}

/**
 * Leadership, as compare-and-set on the epoch. `claim: true` takes a vacant
 * lead, or one whose holder dropped off; `claim: false` hands it back.
 */
export const leadRule: CommandRule = (data, from, state, peers) => {
  const d = record(data);
  const match = currentMatch(state, d);
  if (match.epoch !== d.epoch) throw new Error("The lead already changed.");
  let leader: string | null;
  if (d.claim === true) {
    if (!match.players.some((p) => p.peerId === from) || match.gone.includes(from)) {
      throw new Error("Only a player in the match can lead it.");
    }
    if (match.leader !== null && match.leader !== from && isConnected(peers, match.leader)) {
      throw new Error("The leader is still here.");
    }
    leader = from;
  } else {
    if (match.leader !== from) throw new Error("Only the leader can hand over.");
    leader = null;
  }
  return { ibMatch: { ...state.ibMatch, [match.mode]: { ...match, leader, epoch: match.epoch + 1 } } };
};

/** A player goes back to the menu: never to lead again; the last one out closes the match. */
export const leaveRule: CommandRule = (data, from, state) => {
  const d = record(data);
  const match = state.ibMatch[netMode(d.mode)];
  if (!match || match.id !== d.id) return {};
  const gone = match.gone.includes(from) ? match.gone : [...match.gone, from];
  const stays = match.players.some((p) => !gone.includes(p.peerId));
  if (!stays) return { ibMatch: { ...state.ibMatch, [match.mode]: null } };
  const resigns = match.leader === from;
  return {
    ibMatch: {
      ...state.ibMatch,
      [match.mode]: {
        ...match,
        gone,
        leader: resigns ? null : match.leader,
        epoch: resigns ? match.epoch + 1 : match.epoch,
      },
    },
  };
};

/** The leader's world reached its end: the record goes, the lobby of that mode is free again. */
export const endRule: CommandRule = (data, from, state) => {
  const d = record(data);
  const match = state.ibMatch[netMode(d.mode)];
  if (!match || match.id !== d.id) return {};
  if (match.leader !== from) throw new Error("Only the leader ends a match.");
  return { ibMatch: { ...state.ibMatch, [match.mode]: null } };
};

/** Registers every rule on this client, as the platform expects of each one. */
export function registerRules(room: Room): () => void {
  const off = [
    room.handle(CMD_LOBBY, lobbyRule),
    room.handle(CMD_START, startRule),
    room.handle(CMD_LEAD, leadRule),
    room.handle(CMD_LEAVE, leaveRule),
    room.handle(CMD_END, endRule),
  ];
  return () => off.forEach((fn) => fn());
}
