/**
 * The lockstep transport: every network fact of a match travels as one small
 * JSON event over the Stellarr session channel (`ib-net`). The host orders
 * numbered input frames; peers apply the same frames to the same seed and
 * the worlds stay identical. Best effort by nature — a peer that sees a gap
 * asks for the missing frame, and the host resends from its ring.
 */

import type { ActivityState, DevSession, JsonValue } from "@stellarr/sdk";

import type { Difficulty, HumanInput, MatchMode, TankClassId, TankPaintId, Faction, WeatherType } from "../game/types.ts";

const CHANNEL = "ib-net";

export interface FrameInput {
  unitId: number;
  input: HumanInput;
}

export interface LockstepFrame {
  tick: number;
  dt: number;
  inputs: FrameInput[];
}

export interface LobbyPlayer {
  peerId: string;
  mode: MatchMode;
  faction: Faction | null;
  paint: TankPaintId;
  tankClass: TankClassId;
  ready: boolean;
}

export interface MatchPlayerAssignment {
  peerId: string;
  faction: Faction;
  unitId: number;
  paint: TankPaintId;
  tankClass: TankClassId;
}

export interface MatchStart {
  mode: MatchMode;
  seed: number;
  /** The host's difficulty and opening weather: every peer builds the same world from them. */
  difficulty?: Difficulty;
  weather?: WeatherType | null;
  players: MatchPlayerAssignment[];
}

export type NetEvent =
  | { kind: "hello"; peerId: string }
  | { kind: "lobby"; players: LobbyPlayer[]; mode: MatchMode }
  | { kind: "start"; start: MatchStart }
  | { kind: "input"; peerId: string; tick: number; frame: FrameInput }
  | { kind: "frame"; frame: LockstepFrame }
  | { kind: "req"; tick: number }
  | { kind: "snapshot"; blob: string; tick: number };

export interface Transport {
  readonly peerId: string;
  send(event: NetEvent): void;
  on(listener: (event: NetEvent) => void): () => void;
  close(): void;
}

/** The live session channel; standalone play has no transport at all. */
export function sessionTransport(session: DevSession<ActivityState>): Transport {
  const listeners = new Set<(event: NetEvent) => void>();
  const peerId = session.context.me?.id ?? session.context.sessionId;
  const unsubscribe = session.on(CHANNEL, (data) => {
    const event = data as NetEvent;
    for (const fn of listeners) fn(event);
  });
  return {
    peerId,
    send(event) {
      session.send(CHANNEL, event as unknown as JsonValue);
    },
    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      unsubscribe();
      listeners.clear();
    },
  };
}

/**
 * An in-memory bus wiring several transports together for tests: events fan
 * out to every other peer, and an optional loss rate drops sends so the gap
 * logic can be exercised honestly.
 */
export class FakeBus {
  readonly transports: FakeTransport[] = [];
  /** Deterministic loss: drop every n-th send (0 = never). */
  lossEvery = 0;
  sentCount = 0;
  droppedCount = 0;

  createPeer(peerId: string): FakeTransport {
    const transport = new FakeTransport(peerId, this);
    this.transports.push(transport);
    return transport;
  }

  deliver(from: FakeTransport, event: NetEvent): void {
    this.sentCount += 1;
    if (this.lossEvery > 0 && this.sentCount % this.lossEvery === 0) {
      this.droppedCount += 1;
      return;
    }
    for (const other of this.transports) {
      if (other === from) continue;
      other.emit(event);
    }
  }
}

export class FakeTransport implements Transport {
  readonly peerId: string;
  private readonly bus: FakeBus;
  private readonly listeners = new Set<(event: NetEvent) => void>();

  constructor(peerId: string, bus: FakeBus) {
    this.peerId = peerId;
    this.bus = bus;
  }

  send(event: NetEvent): void {
    this.bus.deliver(this, event);
  }

  on(listener: (event: NetEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: NetEvent): void {
    for (const fn of this.listeners) fn(event);
  }

  close(): void {
    this.listeners.clear();
  }
}
