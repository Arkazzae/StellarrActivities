/**
 * A network match over a Stellarr room.
 *
 * The lobby and the match record live in room state and change only through
 * the room's rules (rules.ts). The record names one leader: it steps the
 * world at 30 Hz from every player's controls and sends the numbered frames;
 * everyone else applies those frames in order to the same seed, so the
 * worlds stay one. A frame message carries the newest ticks plus the two
 * before them, a peer that still sees a gap asks for the range, and a peer
 * that is too far behind — or arrives late, or reloads — gets a snapshot.
 *
 * When the leader drops off, hides its tab or goes back to the menu, a
 * player with a whole world claims the lead, the record's epoch grows, and
 * the new leader's snapshot re-aligns everyone before its frames count.
 */

import type { JsonValue } from "@stellarr/sdk";

import type { Faction, HumanInput, MatchMode } from "../game/types.ts";
import {
  CMD_END,
  CMD_LEAD,
  CMD_LEAVE,
  CMD_LOBBY,
  CMD_START,
  MIN_MATCH_PLAYERS,
  isConnected,
  matchAlive,
  registerRules,
} from "./rules.ts";
import type {
  FrameInput,
  LobbyEntry,
  LockstepFrame,
  MatchRecord,
  NetMode,
  Room,
  RoomPeer,
  RoomState,
} from "./transport.ts";

export const TICK_HZ = 30;
export const FRAME_DT = 1 / TICK_HZ;

/** Frames the leader can resend: three seconds. */
const RING = 90;
/** Ticks per frame message, and older frames repeated in each. */
const SEND_EVERY = 2;
const REDUNDANT = 2;
/** The most frames one message carries (well under the 64 KiB cap). */
const MAX_FRAMES_PER_MESSAGE = 45;
/** A player's controls older than this count as hands off the keys. */
const INPUT_STALE_MS = 700;
const INPUT_KEEPALIVE_MS = 150;
const GAP_WAIT_MS = 120;
const REQ_RETRY_MS = 400;
const SNAP_RETRY_MS = 2000;
const SNAP_SERVE_MS = 1000;
const CLAIM_BASE_MS = 400;
const CLAIM_STEP_MS = 700;
const CLAIM_RETRY_MS = 3000;
const HANDOVER_HIDDEN_MS = 1500;
/** Longer than the platform's host re-election: a world that never comes by then never will. */
const ABANDON_MS = 20_000;
/** A command the room must hear is tried again this many times, a little later each time. */
const COMMAND_ATTEMPTS = 6;
const COMMAND_RETRY_MS = 400;
const MAX_BUFFER = 300;
const SNAPSHOT_WARN_BYTES = 60_000;

const MSG_INPUT = "ib:in";
const MSG_FRAMES = "ib:f";
const MSG_REQ = "ib:req";
const MSG_SNAP = "ib:snap";

/** What a player sees of the link: running, catching up, or waiting for someone to lead. */
export type NetStatus = "live" | "syncing" | "leaderless";

export interface MatchNetCallbacks {
  /** This client's controls for the coming tick. */
  ownFrame(): FrameInput | null;
  /** Lobby, people or match records changed. */
  onLobby(): void;
  /** Build the record's world; returns the human tank ids in player order. */
  onBuild(match: MatchRecord): number[];
  /** Apply one frame to the world. */
  onFrame(frame: LockstepFrame): void;
  /** Unpack a snapshot over the world. */
  onSnapshot(blob: string): Promise<boolean>;
  /** Pack the world as it is now; the capture must happen before the first await. */
  snapshot(): Promise<string>;
  onStatus(status: NetStatus | null): void;
  /** The world reached its end (results on screen). */
  isOver(): boolean;
  /** This client came back to a match nobody can hand a world to any more: back to the menu. */
  onAbandon(): void;
}

export interface MatchNetOptions {
  now?: () => number;
  schedule?: (fn: () => void, ms: number) => void;
}

export interface LobbyRow {
  peerId: string;
  name: string;
  faction: Faction | null;
  ready: boolean;
  self: boolean;
}

export interface LobbyView {
  roster: LobbyRow[];
  ready: boolean;
  canStart: boolean;
  /** The match already running in this mode, if any. */
  running: { names: string[]; mine: boolean } | null;
}

interface InputMessage {
  m: string;
  c: number[];
  i: HumanInput;
}

interface FramesMessage {
  m: string;
  e: number;
  fs: LockstepFrame[];
}

interface ReqMessage {
  m: string;
  e: number;
  t: number;
  snap?: boolean;
}

interface SnapMessage {
  m: string;
  e: number;
  t: number;
  b: string;
}

interface PeerControls {
  input: HumanInput;
  counts: number[];
  /** Taps already turned into edges; null until the first input after taking the lead. */
  used: number[] | null;
  at: number;
}

export function neutralInput(): HumanInput {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    fireHeld: false,
    fireJustPressed: false,
    dashJustPressed: false,
    sonarJustPressed: false,
    aimActive: false,
    aimX: 0,
    aimY: 0,
  };
}

/** A peer's controls as the leader trusts them: plain values, no edges. */
function cleanInput(raw: unknown): HumanInput {
  const i = (raw ?? {}) as Partial<HumanInput>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const out: HumanInput = {
    up: i.up === true,
    down: i.down === true,
    left: i.left === true,
    right: i.right === true,
    fireHeld: i.fireHeld === true,
    fireJustPressed: false,
    dashJustPressed: false,
    sonarJustPressed: false,
    aimActive: i.aimActive === true,
    aimX: num(i.aimX),
    aimY: num(i.aimY),
  };
  const dock = i.dock;
  if (dock && typeof dock === "object" && typeof dock.seq === "number" && dock.cmd && typeof dock.cmd === "object") {
    out.dock = { seq: dock.seq, cmd: dock.cmd };
  }
  return out;
}

function counters(raw: unknown): number[] {
  const list = Array.isArray(raw) ? raw : [];
  return [0, 1, 2].map((k) => (typeof list[k] === "number" && Number.isFinite(list[k]) ? Math.max(0, list[k]) : 0));
}

export class MatchNet {
  private readonly room: Room | null;
  private readonly cb: MatchNetCallbacks;
  private readonly now: () => number;
  private readonly schedule: (fn: () => void, ms: number) => void;
  private readonly off: Array<() => void> = [];

  private roomState: RoomState = { ibLobby: {}, ibMatch: {} };
  private people: RoomPeer[] = [];
  /** The own lobby place while its command is on the way: undefined = nothing pending. */
  private localEntry: LobbyEntry | null | undefined = undefined;
  private booted = false;
  /** Matches this client walked out of: never joined again. */
  private readonly declined = new Set<string>();

  // ---- the match this client runs ----
  private match: MatchRecord | null = null;
  /** The room still lists this match (frames keep counting after it ends). */
  private recordLive = false;
  private ids: number[] = [];
  private tick = 0;
  private epoch = 0;
  /** This world is whole: built at tick 0 of a fresh start or restored from a snapshot. */
  private synced = false;
  /** A new leader took over: wait for its snapshot before applying its frames. */
  private awaiting = false;
  private applying = false;
  private lead = false;
  private buffer = new Map<number, LockstepFrame>();
  private futureFrames: Array<{ e: number; from: string; fs: LockstepFrame[] }> = [];
  private futureSnap: (SnapMessage & { from: string }) | null = null;
  private accumulator = 0;
  private gapSince = 0;
  private lastReqAt = Number.NEGATIVE_INFINITY;
  private lastSnapReqAt = Number.NEGATIVE_INFINITY;
  private claimAt = 0;
  /** When this client began waiting for a world it does not have yet. */
  private unsyncedSince = 0;
  private visible = true;
  private hiddenToken = 0;
  private resigning = false;
  private endSent = false;
  private lastStatus: NetStatus | null = null;

  // ---- leader side ----
  private ring: LockstepFrame[] = [];
  private controls = new Map<string, PeerControls>();
  private sinceSend = 0;
  private announce = false;
  private readonly snapServedAt = new Map<string, number>();

  // ---- player side ----
  private taps = [0, 0, 0];
  private lastInputJson = "";
  private lastInputAt = Number.NEGATIVE_INFINITY;

  constructor(room: Room | null, cb: MatchNetCallbacks, options: MatchNetOptions = {}) {
    this.room = room;
    this.cb = cb;
    this.now = options.now ?? (() => performance.now());
    this.schedule = options.schedule ?? ((fn, ms) => void setTimeout(fn, ms));
    if (!room) return;
    this.off.push(registerRules(room));
    this.off.push(room.onPeers((peers) => this.onPeers(peers)));
    this.off.push(room.onState((state) => this.onRoomState(state)));
    this.off.push(room.on(MSG_INPUT, (data, from) => this.onInput(data, from)));
    this.off.push(room.on(MSG_FRAMES, (data, from) => this.onFrames(data, from)));
    this.off.push(room.on(MSG_REQ, (data, from) => this.onReq(data, from)));
    this.off.push(room.on(MSG_SNAP, (data, from) => this.onSnap(data, from)));
    this.people = room.peers();
    this.onRoomState(room.state());
  }

  get selfId(): string {
    return this.room?.me ?? "local";
  }

  /** A match world is on this client, live or finished. */
  get started(): boolean {
    return this.match !== null;
  }

  get leading(): boolean {
    return this.lead;
  }

  get currentTick(): number {
    return this.tick;
  }

  get netStatus(): NetStatus | null {
    return this.lastStatus;
  }

  /** The own lobby place as the room knows it, or as it was just asked for. */
  lobbyEntry(): LobbyEntry | null {
    if (this.localEntry !== undefined) return this.localEntry;
    return this.roomState.ibLobby[this.selfId] ?? null;
  }

  nameOf(id: string): string {
    return this.people.find((p) => p.id === id)?.name ?? id.slice(0, 8);
  }

  lobbyView(mode: MatchMode): LobbyView {
    if (!this.room || mode === "solo") return { roster: [], ready: false, canStart: false, running: null };
    const me = this.selfId;
    const entries = { ...this.roomState.ibLobby };
    const own = this.lobbyEntry();
    if (own) entries[me] = own;
    else delete entries[me];
    const record = this.roomState.ibMatch[mode];
    const running = record && matchAlive(record, this.people) ? record : null;
    const playing = (id: string) => !!running && running.players.some((p) => p.peerId === id) && !running.gone.includes(id);
    const roster = Object.entries(entries)
      .filter(([id, entry]) => entry.mode === mode && isConnected(this.people, id) && !playing(id))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([id, entry]) => ({ peerId: id, name: this.nameOf(id), faction: entry.faction, ready: entry.ready, self: id === me }));
    const mine = roster.find((row) => row.self);
    const readyCount = roster.filter((row) => row.ready).length;
    return {
      roster,
      ready: mine?.ready ?? false,
      canStart: !running && !!mine?.ready && readyCount >= MIN_MATCH_PLAYERS,
      running: running
        ? { names: running.players.filter((p) => playing(p.peerId)).map((p) => this.nameOf(p.peerId)), mine: playing(me) }
        : null,
    };
  }

  /** Takes, changes or (null) gives up the own lobby place. */
  setLobby(entry: LobbyEntry | null): void {
    if (!this.room) return;
    this.localEntry = entry;
    this.cb.onLobby();
    void this.persist(CMD_LOBBY, () => entry as unknown as JsonValue, () => this.localEntry === entry)
      .catch(() => {})
      .finally(() => {
        if (this.localEntry === entry) this.localEntry = undefined;
        this.cb.onLobby();
      });
  }

  /** Asks the room to start this mode's match from its ready lobby, this client leading. */
  start(options: { mode: NetMode; seed: number; difficulty: string; weather: string | null }): Promise<void> {
    if (!this.room) return Promise.resolve();
    return this.room.submit(CMD_START, options as unknown as JsonValue);
  }

  /** Walks out of the match: the room hears it and the world here stops. */
  leave(): void {
    const match = this.match;
    if (!match) return;
    this.declined.add(match.id);
    if (this.room && this.recordLive) {
      const me = this.selfId;
      void this.persist(
        CMD_LEAVE,
        () => ({ mode: match.mode, id: match.id }),
        () => {
          const record = this.roomState.ibMatch[match.mode];
          return !!record && record.id === match.id && !record.gone.includes(me);
        },
      ).catch(() => {});
    }
    this.drop();
  }

  /** A hidden tab runs no frames: a hidden leader hands the lead over. */
  setVisible(visible: boolean): void {
    this.visible = visible;
    const token = ++this.hiddenToken;
    if (visible) {
      this.accumulator = 0;
      return;
    }
    // While hidden, keep handing the lead back until the room has taken it.
    const check = (): void => {
      if (this.visible || token !== this.hiddenToken || !this.match) return;
      if (this.lead) this.resign();
      this.schedule(check, HANDOVER_HIDDEN_MS);
    };
    this.schedule(check, HANDOVER_HIDDEN_MS);
  }

  /** Drives the cadence from the render loop. */
  pump(rawDt: number): void {
    if (!this.room || !this.match) return;
    const now = this.now();
    if (this.lead) this.stepAsLeader(rawDt, now);
    else this.stepAsPlayer(rawDt, now);
    // The record still names this client, which has no world to lead from: hand it on.
    if (!this.lead && this.recordLive && this.match.leader === this.selfId) this.resign();
    this.considerClaim(now);
    if (this.hopeless(now)) {
      this.leave();
      this.cb.onAbandon();
    }
  }

  /**
   * Without a world of its own, a client can only get one from a player who
   * has it. When nobody else of the match is here, or none came through in
   * time, the match is lost for this client.
   */
  private hopeless(now: number): boolean {
    const match = this.match;
    if (!match || this.synced || this.applying) return false;
    const others = match.players.some(
      (p) => p.peerId !== this.selfId && !match.gone.includes(p.peerId) && isConnected(this.people, p.peerId),
    );
    return !others || now - this.unsyncedSince > ABANDON_MS;
  }

  close(): void {
    for (const fn of this.off.splice(0)) fn();
  }

  // ---------------------------------------------------------------- room

  private onPeers(peers: RoomPeer[]): void {
    this.people = peers;
    this.refreshStatus();
    this.cb.onLobby();
  }

  private onRoomState(state: RoomState): void {
    const boot = !this.booted;
    this.booted = true;
    this.roomState = state;
    this.followRecord(boot);
    this.cb.onLobby();
  }

  private followRecord(boot: boolean): void {
    const me = this.selfId;
    if (this.match) {
      const record = this.roomState.ibMatch[this.match.mode];
      if (!record || record.id !== this.match.id) {
        // Over (or closed by the last one out): the frames already sent still count here.
        this.recordLive = false;
        this.refreshStatus();
        return;
      }
      this.recordLive = true;
      this.match = record;
      if (record.epoch !== this.epoch) this.enterEpoch(record);
      this.refreshStatus();
      return;
    }
    for (const mode of ["coop", "ffa"] as const) {
      const record = this.roomState.ibMatch[mode];
      if (!record || this.declined.has(record.id)) continue;
      if (!record.players.some((p) => p.peerId === me) || record.gone.includes(me)) continue;
      // A record seen at boot means this client reloaded into a match already under way.
      this.begin(record, !boot && record.epoch === 1);
      return;
    }
  }

  private begin(record: MatchRecord, fresh: boolean): void {
    this.drop();
    this.match = record;
    this.recordLive = true;
    this.ids = this.cb.onBuild(record);
    this.epoch = record.epoch;
    this.synced = fresh;
    this.unsyncedSince = this.now();
    if (record.leader === this.selfId) {
      // A leader that reloaded has no world to lead from: it hands the lead on.
      if (fresh) this.takeLead(false);
      else this.resign();
    }
    this.refreshStatus();
  }

  private enterEpoch(record: MatchRecord): void {
    this.epoch = record.epoch;
    this.claimAt = 0;
    this.buffer.clear();
    this.gapSince = 0;
    this.resigning = false;
    if (record.leader === this.selfId) {
      if (this.synced && !this.applying) this.takeLead(true);
      else this.resign();
      return;
    }
    this.lead = false;
    this.ring = [];
    this.controls.clear();
    this.announce = false;
    this.awaiting = record.leader !== null;
    this.lastSnapReqAt = Number.NEGATIVE_INFINITY;
    if (record.leader === null) return;
    // The new leader's snapshot or frames may have come before its record.
    const early = this.futureSnap;
    this.futureSnap = null;
    for (const item of this.futureFrames) {
      if (item.e === record.epoch && item.from === record.leader) this.stash(item.fs);
    }
    this.futureFrames = this.futureFrames.filter((item) => item.e > record.epoch);
    if (early && early.e === record.epoch && early.from === record.leader) void this.adopt(early);
  }

  private takeLead(announce: boolean): void {
    this.lead = true;
    this.awaiting = false;
    this.ring = [];
    this.controls.clear();
    this.buffer.clear();
    this.sinceSend = 0;
    this.accumulator = 0;
    this.gapSince = 0;
    this.announce = announce;
    this.endSent = false;
  }

  private resign(): void {
    const match = this.match;
    if (!this.room || !match || !this.recordLive || this.resigning) return;
    this.resigning = true;
    const me = this.selfId;
    const id = match.id;
    const current = () => this.match?.id === id && this.recordLive ? this.match : null;
    void this.persist(
      CMD_LEAD,
      () => ({ mode: match.mode, id, epoch: current()?.epoch ?? match.epoch, claim: false }),
      () => current()?.leader === me,
    )
      .catch(() => {})
      .finally(() => {
        this.resigning = false;
      });
  }

  /**
   * A command the room must hear. The platform does not retry a refusal such
   * as a 409 from a frame that a reload just retired, so this does, while
   * `wanted` still holds on the room state as it is by then.
   */
  private persist(kind: string, data: () => JsonValue, wanted: () => boolean, attempt = 1): Promise<void> {
    const room = this.room;
    if (!room) return Promise.resolve();
    return room.submit(kind, data()).catch((error: unknown) => {
      if (attempt >= COMMAND_ATTEMPTS || !wanted()) throw error;
      return new Promise<void>((resolve, reject) => {
        this.schedule(() => {
          if (!wanted()) {
            resolve();
            return;
          }
          this.persist(kind, data, wanted, attempt + 1).then(resolve, reject);
        }, COMMAND_RETRY_MS * attempt);
      });
    });
  }

  private considerClaim(now: number): void {
    const match = this.match;
    const me = this.selfId;
    if (!this.room || !match || !this.recordLive || this.lead) {
      this.claimAt = 0;
      return;
    }
    const vacant = match.leader === null || (match.leader !== me && !isConnected(this.people, match.leader));
    if (!vacant || !this.synced || this.applying || !this.visible || match.gone.includes(me)) {
      this.claimAt = 0;
      return;
    }
    if (this.claimAt === 0) {
      // The lowest id tries first; the room takes whichever claim lands first anyway.
      const order = match.players
        .map((p) => p.peerId)
        .filter((id) => !match.gone.includes(id) && isConnected(this.people, id));
      this.claimAt = now + CLAIM_BASE_MS + Math.max(0, order.indexOf(me)) * CLAIM_STEP_MS;
      return;
    }
    if (now < this.claimAt) return;
    this.claimAt = now + CLAIM_RETRY_MS;
    void this.room
      .submit(CMD_LEAD, { mode: match.mode, id: match.id, epoch: match.epoch, claim: true })
      .catch(() => {});
  }

  // ---------------------------------------------------------------- leader

  private stepAsLeader(rawDt: number, now: number): void {
    const room = this.room;
    const match = this.match;
    if (!room || !match) return;
    if (this.announce) {
      this.announce = false;
      this.serveSnapshot();
    }
    this.accumulator += Math.min(rawDt, 0.1);
    while (this.accumulator >= FRAME_DT) {
      this.accumulator -= FRAME_DT;
      const frame = this.buildFrame(now);
      this.tick = frame.tick;
      this.ring.push(frame);
      if (this.ring.length > RING) this.ring.shift();
      this.cb.onFrame(frame);
      this.sinceSend += 1;
    }
    if (this.sinceSend >= SEND_EVERY) {
      const count = Math.min(MAX_FRAMES_PER_MESSAGE, this.sinceSend + REDUNDANT);
      const message: FramesMessage = { m: match.id, e: this.epoch, fs: this.ring.slice(-count) };
      // A refused send leaves the count up: the next message carries these frames too.
      if (room.send(MSG_FRAMES, message as unknown as JsonValue)) this.sinceSend = 0;
    }
    if (!this.endSent && this.recordLive && this.cb.isOver()) {
      this.endSent = true;
      const id = match.id;
      void this.persist(
        CMD_END,
        () => ({ mode: match.mode, id }),
        () => this.lead && this.recordLive && this.match?.id === id,
      ).catch(() => {
        this.endSent = false;
      });
    }
  }

  private buildFrame(now: number): LockstepFrame {
    const match = this.match!;
    const me = this.selfId;
    const own = this.cb.ownFrame();
    const inputs: FrameInput[] = match.players.map((player, i) => {
      const unitId = this.ids[i];
      if (player.peerId === me) {
        return own && own.unitId === unitId ? own : { unitId, input: neutralInput() };
      }
      const peer = this.controls.get(player.peerId);
      if (!peer || now - peer.at > INPUT_STALE_MS || match.gone.includes(player.peerId)) {
        return { unitId, input: neutralInput() };
      }
      const used = (peer.used ??= [...peer.counts]);
      const edge = (k: number): boolean => {
        if (peer.counts[k] <= used[k]) return false;
        used[k] += 1;
        return true;
      };
      return {
        unitId,
        input: { ...peer.input, fireJustPressed: edge(0), dashJustPressed: edge(1), sonarJustPressed: edge(2) },
      };
    });
    return { tick: this.tick + 1, dt: FRAME_DT, inputs };
  }

  private onInput(data: JsonValue, from: string): void {
    const match = this.match;
    if (!this.lead || !match) return;
    const message = data as unknown as InputMessage;
    if (!message || message.m !== match.id || !match.players.some((p) => p.peerId === from)) return;
    const counts = counters(message.c);
    const prev = this.controls.get(from);
    let used = prev?.used ?? null;
    // Counters below the ones spent mean the player reloaded: start again from theirs.
    if (used && counts.some((n, k) => n < used![k])) used = null;
    this.controls.set(from, { input: cleanInput(message.i), counts, used, at: this.now() });
  }

  private onReq(data: JsonValue, from: string): void {
    const room = this.room;
    const match = this.match;
    if (!room || !this.lead || !match) return;
    const req = data as unknown as ReqMessage;
    if (!req || req.m !== match.id) return;
    const oldest = this.ring[0]?.tick ?? Number.POSITIVE_INFINITY;
    if (!req.snap && req.t >= oldest) {
      const fs = this.ring.filter((f) => f.tick >= req.t).slice(0, MAX_FRAMES_PER_MESSAGE);
      if (fs.length > 0) {
        room.send(MSG_FRAMES, { m: match.id, e: this.epoch, fs } as unknown as JsonValue, { to: from });
      }
      return;
    }
    const now = this.now();
    if (now - (this.snapServedAt.get(from) ?? Number.NEGATIVE_INFINITY) < SNAP_SERVE_MS) return;
    this.snapServedAt.set(from, now);
    this.serveSnapshot(from);
  }

  /** Sends the world as it is at this tick: to one player, or to all when taking the lead. */
  private serveSnapshot(to?: string): void {
    const room = this.room;
    const match = this.match;
    if (!room || !match) return;
    const t = this.tick;
    const e = this.epoch;
    const m = match.id;
    void this.cb.snapshot().then((b) => {
      if (!this.lead || this.match?.id !== m || this.epoch !== e) return;
      if (b.length > SNAPSHOT_WARN_BYTES) console.warn(`[iron-bastion] snapshot of ${b.length} bytes is near the message cap`);
      const message: SnapMessage = { m, e, t, b };
      const sent = room.send(MSG_SNAP, message as unknown as JsonValue, to ? { to } : undefined);
      if (!sent && !to) this.announce = true;
    });
  }

  // ---------------------------------------------------------------- player

  private stepAsPlayer(rawDt: number, now: number): void {
    const room = this.room;
    const match = this.match;
    if (!room || !match) return;
    this.accumulator += Math.min(rawDt, 0.1);
    let ticked = false;
    while (this.accumulator >= FRAME_DT) {
      this.accumulator -= FRAME_DT;
      ticked = true;
    }
    const leader = match.leader;
    if (!leader || leader === this.selfId) return;
    if (ticked && this.synced && !this.awaiting) this.sendInput(leader, now);
    if (!this.synced || this.awaiting) {
      if (now - this.lastSnapReqAt >= SNAP_RETRY_MS) {
        this.lastSnapReqAt = now;
        const req: ReqMessage = { m: match.id, e: this.epoch, t: this.tick + 1, snap: true };
        room.send(MSG_REQ, req as unknown as JsonValue, { to: leader });
      }
      return;
    }
    if (this.gapSince > 0 && now - this.gapSince >= GAP_WAIT_MS && now - this.lastReqAt >= REQ_RETRY_MS) {
      this.lastReqAt = now;
      const req: ReqMessage = { m: match.id, e: this.epoch, t: this.tick + 1 };
      room.send(MSG_REQ, req as unknown as JsonValue, { to: leader });
    }
  }

  private sendInput(leader: string, now: number): void {
    const match = this.match!;
    const own = this.cb.ownFrame();
    if (!own) return;
    const i = own.input;
    if (i.fireJustPressed) this.taps[0] += 1;
    if (i.dashJustPressed) this.taps[1] += 1;
    if (i.sonarJustPressed) this.taps[2] += 1;
    const message: InputMessage = {
      m: match.id,
      c: [...this.taps],
      i: { ...i, fireJustPressed: false, dashJustPressed: false, sonarJustPressed: false },
    };
    const json = JSON.stringify(message);
    if (json === this.lastInputJson && now - this.lastInputAt < INPUT_KEEPALIVE_MS) return;
    // Only the newest controls matter: a queued older one is replaced, and the
    // tap counters inside still carry every press.
    if (this.room!.send(MSG_INPUT, message as unknown as JsonValue, { to: leader, latest: true })) {
      this.lastInputJson = json;
      this.lastInputAt = now;
    }
  }

  private onFrames(data: JsonValue, from: string): void {
    const match = this.match;
    if (!match || this.lead) return;
    const message = data as unknown as FramesMessage;
    if (!message || message.m !== match.id || !Array.isArray(message.fs)) return;
    if (message.e > this.epoch) {
      this.futureFrames.push({ e: message.e, from, fs: message.fs });
      if (this.futureFrames.length > 30) this.futureFrames.shift();
      return;
    }
    if (message.e < this.epoch || from !== match.leader) return;
    this.stash(message.fs);
    this.drain();
  }

  private stash(frames: LockstepFrame[]): void {
    for (const frame of frames) {
      if (frame.tick > this.tick && !this.buffer.has(frame.tick)) this.buffer.set(frame.tick, frame);
    }
    if (this.buffer.size > MAX_BUFFER) {
      const ticks = [...this.buffer.keys()].sort((a, b) => a - b);
      for (const t of ticks.slice(0, this.buffer.size - MAX_BUFFER)) this.buffer.delete(t);
    }
  }

  private drain(): void {
    if (!this.synced || this.awaiting || this.applying) return;
    let next = this.buffer.get(this.tick + 1);
    while (next) {
      this.buffer.delete(next.tick);
      this.tick = next.tick;
      this.cb.onFrame(next);
      next = this.buffer.get(this.tick + 1);
    }
    for (const t of [...this.buffer.keys()]) if (t <= this.tick) this.buffer.delete(t);
    this.gapSince = this.buffer.size > 0 ? this.gapSince || this.now() : 0;
  }

  private onSnap(data: JsonValue, from: string): void {
    const match = this.match;
    if (!match || this.lead) return;
    const message = data as unknown as SnapMessage;
    if (!message || message.m !== match.id || typeof message.b !== "string") return;
    if (message.e > this.epoch) {
      this.futureSnap = { ...message, from };
      return;
    }
    if (message.e < this.epoch || from !== match.leader) return;
    // A whole world needs nothing older than itself.
    if (this.synced && !this.awaiting && message.t <= this.tick) return;
    void this.adopt(message);
  }

  private async adopt(message: SnapMessage): Promise<void> {
    if (this.applying) return;
    const id = this.match?.id;
    this.applying = true;
    let ok = false;
    try {
      ok = await this.cb.onSnapshot(message.b);
    } catch {
      ok = false;
    } finally {
      this.applying = false;
    }
    if (!ok || !this.match || this.match.id !== id) return;
    this.synced = true;
    if (message.e !== this.epoch) {
      // The lead moved on while this unpacked: the world is whole, the next leader's snapshot will place it.
      this.refreshStatus();
      return;
    }
    this.tick = message.t;
    this.awaiting = false;
    this.lastSnapReqAt = Number.NEGATIVE_INFINITY;
    for (const t of [...this.buffer.keys()]) if (t <= message.t) this.buffer.delete(t);
    this.gapSince = 0;
    this.drain();
    this.refreshStatus();
  }

  // ---------------------------------------------------------------- upkeep

  private refreshStatus(): void {
    const match = this.match;
    let status: NetStatus | null = null;
    if (match) {
      if (this.lead) status = "live";
      else if (this.recordLive && (match.leader === null || !isConnected(this.people, match.leader))) status = "leaderless";
      else if (!this.synced || this.awaiting) status = "syncing";
      else status = "live";
    }
    if (status === this.lastStatus) return;
    this.lastStatus = status;
    this.cb.onStatus(status);
  }

  private drop(): void {
    this.match = null;
    this.recordLive = false;
    this.ids = [];
    this.tick = 0;
    this.epoch = 0;
    this.synced = false;
    this.awaiting = false;
    this.lead = false;
    this.buffer.clear();
    this.futureFrames = [];
    this.futureSnap = null;
    this.accumulator = 0;
    this.gapSince = 0;
    this.lastReqAt = Number.NEGATIVE_INFINITY;
    this.lastSnapReqAt = Number.NEGATIVE_INFINITY;
    this.claimAt = 0;
    this.resigning = false;
    this.endSent = false;
    this.ring = [];
    this.controls.clear();
    this.sinceSend = 0;
    this.announce = false;
    this.snapServedAt.clear();
    this.taps = [0, 0, 0];
    this.lastInputJson = "";
    this.lastInputAt = Number.NEGATIVE_INFINITY;
    this.refreshStatus();
  }
}
