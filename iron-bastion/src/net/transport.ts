/**
 * The room under a network match, as the Stellarr session offers it in a
 * voice launch: who is here, the shared lobby and match records in room
 * state, the commands that change those records (decided by whichever client
 * the platform made host) and the lockstep messages between players.
 *
 * Tests run the same code over FakeHub, which keeps the platform's delivery
 * rules: commands settle later and only on a connected host that has the
 * rule, state and messages travel apart, a broadcast never comes back to its
 * sender and a `latest` send replaces the one still queued.
 */

import type { ActivityState, DevSession, JsonValue } from "@stellarr/sdk";

import type {
  Difficulty,
  Faction,
  HumanInput,
  MatchMode,
  TankClassId,
  TankPaintId,
  WeatherType,
} from "../game/types.ts";

export interface FrameInput {
  unitId: number;
  input: HumanInput;
}

export interface LockstepFrame {
  tick: number;
  dt: number;
  inputs: FrameInput[];
}

/** The modes that need a room. */
export type NetMode = Exclude<MatchMode, "solo">;

/** One person's place in a lobby, kept in room state under their id. */
export interface LobbyEntry {
  mode: NetMode;
  faction: Faction | null;
  paint: TankPaintId;
  tankClass: TankClassId;
  ready: boolean;
}

export interface MatchPlayer {
  peerId: string;
  faction: Faction;
  paint: TankPaintId;
  tankClass: TankClassId;
}

/** Everything a peer needs to build the same world: seed, settings and players in id order. */
export interface MatchStart {
  mode: MatchMode;
  seed: number;
  difficulty?: Difficulty;
  weather?: WeatherType | null;
  players: MatchPlayer[];
}

/**
 * A running match as the room records it. The leader steps the world and
 * sends the frames; `epoch` grows with every change of leader, and frames or
 * snapshots of another epoch are never applied.
 */
export interface MatchRecord extends MatchStart {
  mode: NetMode;
  id: string;
  leader: string | null;
  epoch: number;
  /** Players who went back to the menu: they never lead again. */
  gone: string[];
}

export interface RoomState {
  ibLobby: Record<string, LobbyEntry>;
  ibMatch: Partial<Record<NetMode, MatchRecord | null>>;
}

export interface RoomPeer {
  id: string;
  name: string;
  connected: boolean;
}

/**
 * A command rule: the change it makes to room state, or a thrown error to
 * refuse. It must be pure — it runs on whoever is platform host, who may be
 * in another game or none.
 */
export type CommandRule = (
  data: JsonValue,
  from: string,
  state: RoomState,
  peers: RoomPeer[],
  id: string,
) => Partial<RoomState>;

export interface SendOptions {
  to?: string;
  latest?: boolean;
}

export interface Room {
  readonly me: string;
  /** A voice launch: other people can be here. A personal launch is a room of one. */
  readonly voice: boolean;
  peers(): RoomPeer[];
  onPeers(listener: (peers: RoomPeer[]) => void): () => void;
  state(): RoomState;
  onState(listener: (state: RoomState) => void): () => void;
  /** Every client registers the same rules; the platform host runs them. */
  handle(kind: string, rule: CommandRule): () => void;
  submit(kind: string, data: JsonValue): Promise<void>;
  /** False when the outbox is full or the connection is down: the message is lost. */
  send(kind: string, data: JsonValue, options?: SendOptions): boolean;
  on(kind: string, listener: (data: JsonValue, from: string) => void): () => void;
}

export function readRoomState(raw: unknown): RoomState {
  const value = (raw ?? {}) as Partial<RoomState>;
  return {
    ibLobby: value.ibLobby && typeof value.ibLobby === "object" ? value.ibLobby : {},
    ibMatch: value.ibMatch && typeof value.ibMatch === "object" ? value.ibMatch : {},
  };
}

/** The live session as a room. */
export function sessionRoom(session: DevSession<ActivityState>): Room {
  const peers = (): RoomPeer[] =>
    session.participants.get().map((p) => ({ id: p.id, name: p.name, connected: p.connected }));
  return {
    me: session.context.me.id,
    voice: session.context.launchMode === "voice",
    peers,
    onPeers: (listener) => session.participants.subscribe(() => listener(peers())),
    state: () => readRoomState(session.state.get()),
    onState: (listener) => session.state.subscribe((state) => listener(readRoomState(state))),
    handle: (kind, rule) =>
      session.commands.handle(kind, (data, meta, current) => ({
        patch: rule(data, meta.from, readRoomState(current), peers(), meta.id) as unknown as Partial<ActivityState>,
      })),
    submit: async (kind, data) => {
      await session.commands.submit(kind, data);
    },
    send: (kind, data, options) => session.send(kind, data, options),
    on: (kind, listener) => session.on(kind, (data, meta) => listener(data as JsonValue, meta.from)),
  };
}

interface Queued {
  from: string;
  kind: string;
  data: JsonValue;
  latest: boolean;
}

interface PendingCommand {
  from: string;
  kind: string;
  data: JsonValue;
  id: string;
  settle: (error: Error | null) => void;
}

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * An in-memory room for tests. Nothing arrives synchronously: `flush()`
 * settles commands, then delivers messages, then state, round after round
 * until everything is quiet, so a snapshot can outrun the record that
 * explains it, just as it can on the wire.
 */
export class FakeHub {
  readonly peers: FakePeer[] = [];
  state: RoomState = { ibLobby: {}, ibMatch: {} };
  /** Drop every n-th message (0 = never); commands and state are never lost. */
  lossEvery = 0;
  /** People whose messages in are lost for now: a link gone bad one way. */
  readonly deaf = new Set<string>();
  /** Commands to refuse at the door, per person, as the platform does for a frame a reload retired. */
  readonly bounce = new Map<string, number>();
  sentCount = 0;
  droppedCount = 0;
  private hostId: string | null = null;
  private commands: PendingCommand[] = [];
  private commandSeq = 0;

  /** A person opens the activity, or opens it again after a reload. */
  join(id: string, name = id): FakePeer {
    const existing = this.peers.find((p) => p.me === id);
    if (existing) {
      existing.connected = true;
      existing.reset();
      this.peersChanged();
      return existing;
    }
    const peer = new FakePeer(id, name, this);
    this.peers.push(peer);
    if (this.hostId === null) this.hostId = id;
    this.peersChanged();
    return peer;
  }

  /** The tab closed: the person stays listed (and host) until removed after the grace. */
  disconnect(id: string): void {
    const peer = this.peers.find((p) => p.me === id);
    if (!peer) return;
    peer.connected = false;
    peer.inbox = [];
    peer.stateDirty = false;
    this.peersChanged();
  }

  /** The grace ran out: the person leaves the room and the host is elected again. */
  remove(id: string): void {
    const index = this.peers.findIndex((p) => p.me === id);
    if (index < 0) return;
    this.peers.splice(index, 1);
    if (this.hostId === id) this.hostId = this.peers.find((p) => p.connected)?.me ?? null;
    this.commands = this.commands.filter((c) => {
      if (c.from !== id) return true;
      c.settle(new Error("This player left their seat."));
      return false;
    });
    this.peersChanged();
  }

  get host(): string | null {
    return this.hostId;
  }

  roomPeers(): RoomPeer[] {
    return this.peers.map((p) => ({ id: p.me, name: p.name, connected: p.connected }));
  }

  enqueueCommand(from: string, kind: string, data: JsonValue): Promise<void> {
    const bounces = this.bounce.get(from) ?? 0;
    if (bounces > 0) {
      this.bounce.set(from, bounces - 1);
      return Promise.reject(new Error("The frame is disconnected."));
    }
    return new Promise((resolve, reject) => {
      this.commandSeq += 1;
      this.commands.push({
        from,
        kind,
        data: copy(data),
        id: `cmd-${this.commandSeq}`,
        settle: (error) => (error ? reject(error) : resolve()),
      });
    });
  }

  enqueueMessage(from: FakePeer, kind: string, data: JsonValue, options: SendOptions = {}): boolean {
    if (!from.connected) return false;
    this.sentCount += 1;
    if (this.lossEvery > 0 && this.sentCount % this.lossEvery === 0) {
      this.droppedCount += 1;
      return true;
    }
    const message: Queued = { from: from.me, kind, data: copy(data), latest: options.latest === true };
    for (const peer of this.peers) {
      if (peer === from || !peer.connected) continue;
      if (options.to !== undefined && peer.me !== options.to) continue;
      if (this.deaf.has(peer.me)) continue;
      if (message.latest) {
        peer.inbox = peer.inbox.filter((old) => !(old.latest && old.from === message.from && old.kind === kind));
      }
      peer.inbox.push(message);
    }
    return true;
  }

  /** Settles and delivers until the room is quiet (or a round cap is hit). */
  flush(rounds = 50): void {
    for (let round = 0; round < rounds; round++) {
      let busy = this.settleCommands();
      for (const peer of this.peers) busy = peer.deliverMessages() || busy;
      for (const peer of this.peers) busy = peer.deliverState() || busy;
      if (!busy) return;
    }
  }

  private settleCommands(): boolean {
    const host = this.peers.find((p) => p.me === this.hostId);
    if (!host || !host.connected) return false;
    let busy = false;
    const waiting: PendingCommand[] = [];
    for (const command of this.commands) {
      const rule = host.rules.get(command.kind);
      if (!rule) {
        waiting.push(command);
        continue;
      }
      busy = true;
      try {
        const patch = rule(command.data, command.from, copy(this.state), this.roomPeers(), command.id);
        this.state = { ...this.state, ...copy(patch) };
        for (const peer of this.peers) if (peer.connected) peer.stateDirty = true;
        command.settle(null);
      } catch (error) {
        command.settle(error instanceof Error ? error : new Error(String(error)));
      }
    }
    this.commands = waiting;
    return busy;
  }

  private peersChanged(): void {
    for (const peer of this.peers) if (peer.connected) peer.peersDirty = true;
  }
}

export class FakePeer implements Room {
  readonly me: string;
  readonly voice = true;
  readonly name: string;
  connected = true;
  inbox: Queued[] = [];
  stateDirty = true;
  peersDirty = true;
  readonly rules = new Map<string, CommandRule>();
  private readonly hub: FakeHub;
  private seenState: RoomState;
  private readonly stateListeners = new Set<(state: RoomState) => void>();
  private readonly peerListeners = new Set<(peers: RoomPeer[]) => void>();
  private readonly messageListeners = new Map<string, Set<(data: JsonValue, from: string) => void>>();

  constructor(id: string, name: string, hub: FakeHub) {
    this.me = id;
    this.name = name;
    this.hub = hub;
    this.seenState = copy(hub.state);
  }

  /** A reload: the same person in a new frame, with nothing registered yet. */
  reset(): void {
    this.rules.clear();
    this.stateListeners.clear();
    this.peerListeners.clear();
    this.messageListeners.clear();
    this.inbox = [];
    this.seenState = copy(this.hub.state);
    this.stateDirty = true;
    this.peersDirty = true;
  }

  peers(): RoomPeer[] {
    return this.hub.roomPeers();
  }

  onPeers(listener: (peers: RoomPeer[]) => void): () => void {
    this.peerListeners.add(listener);
    return () => this.peerListeners.delete(listener);
  }

  /** What this client has heard so far, not the hub's truth. */
  state(): RoomState {
    return copy(this.seenState);
  }

  onState(listener: (state: RoomState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  handle(kind: string, rule: CommandRule): () => void {
    this.rules.set(kind, rule);
    return () => this.rules.delete(kind);
  }

  submit(kind: string, data: JsonValue): Promise<void> {
    return this.hub.enqueueCommand(this.me, kind, data);
  }

  send(kind: string, data: JsonValue, options?: SendOptions): boolean {
    return this.hub.enqueueMessage(this, kind, data, options);
  }

  on(kind: string, listener: (data: JsonValue, from: string) => void): () => void {
    const set = this.messageListeners.get(kind) ?? new Set();
    set.add(listener);
    this.messageListeners.set(kind, set);
    return () => set.delete(listener);
  }

  deliverMessages(): boolean {
    if (!this.connected || this.inbox.length === 0) return false;
    const batch = this.inbox;
    this.inbox = [];
    for (const message of batch) {
      for (const fn of this.messageListeners.get(message.kind) ?? []) fn(copy(message.data), message.from);
    }
    return true;
  }

  deliverState(): boolean {
    if (!this.connected) return false;
    let busy = false;
    if (this.peersDirty) {
      this.peersDirty = false;
      busy = true;
      const list = this.hub.roomPeers();
      for (const fn of this.peerListeners) fn(list);
    }
    if (this.stateDirty) {
      this.stateDirty = false;
      busy = true;
      this.seenState = copy(this.hub.state);
      for (const fn of this.stateListeners) fn(this.state());
    }
    return busy;
  }
}
