/**
 * The match orchestrator over the lockstep transport: lobby gathering and
 * host election, the host's 30 Hz frame cadence with a resend ring, peer
 * application with gap detection, and snapshot resync when the ring runs dry
 * or a peer joins late. Standalone play runs with no transport at all and
 * this class stays inert.
 */

import type {
  FrameInput,
  LobbyPlayer,
  LockstepFrame,
  MatchStart,
  NetEvent,
  Transport,
} from "./transport.ts";

export const TICK_HZ = 30;
export const FRAME_DT = 1 / TICK_HZ;
/** Frames the host can resend: two seconds of catch-up at 30 Hz. */
const RING = 60;

export interface MatchNetCallbacks {
  /** This client's control frame for the current tick. */
  ownFrame(): FrameInput | null;
  /** Every peer learns the lobby roster. */
  onLobby(players: LobbyPlayer[], mode: string): void;
  /** Every peer begins the match with the host's assignments. */
  onStart(start: MatchStart): void;
  /** A peer applies one host frame to its engine. */
  onFrame(frame: LockstepFrame): void;
  /** A peer unpacks a resync snapshot and re-aligns its tick. */
  onSnapshot(blob: string, tick: number): void;
  /** The host builds a fresh resync snapshot blob. */
  hostSnapshot(): Promise<string>;
}

export class MatchNet {
  private readonly players = new Map<string, LobbyPlayer>();
  private readonly peerFrames = new Map<string, FrameInput>();
  private readonly ring: LockstepFrame[] = [];
  private unsubscribe: (() => void) | null = null;
  private isHost = false;
  private mode: string = "solo";
  private tick = 0;
  private expectedTick = 0;
  private accumulator = 0;
  public started = false;

  private readonly transport: Transport | null;
  private readonly callbacks: MatchNetCallbacks;

  constructor(transport: Transport | null, callbacks: MatchNetCallbacks) {
    this.transport = transport;
    this.callbacks = callbacks;
    if (transport) {
      const selfId = transport.peerId;
      this.players.set(selfId, {
        peerId: selfId,
        mode: "solo",
        faction: null,
        paint: "desert",
        tankClass: "assault",
        ready: false,
      });
      this.unsubscribe = transport.on((event) => this.handle(event));
      transport.send({ kind: "hello", peerId: selfId });
    }
  }

  get host(): boolean {
    return this.isHost;
  }

  get selfId(): string {
    return this.transport?.peerId ?? "local";
  }

  get roster(): LobbyPlayer[] {
    return [...this.players.values()];
  }

  /** Register this client in the lobby with its preferences. */
  join(mode: string, prefs: { faction: string | null; paint: string; tankClass: string }): void {
    this.mode = mode;
    const entry: LobbyPlayer = {
      peerId: this.transport?.peerId ?? "local",
      mode: mode as LobbyPlayer["mode"],
      faction: prefs.faction as LobbyPlayer["faction"],
      paint: prefs.paint as LobbyPlayer["paint"],
      tankClass: prefs.tankClass as LobbyPlayer["tankClass"],
      ready: false,
    };
    this.players.set(entry.peerId, entry);
    this.broadcastLobby();
  }

  setReady(ready: boolean): void {
    const self = this.players.get(this.transport?.peerId ?? "local");
    if (self) self.ready = ready;
    this.broadcastLobby();
  }

  setPrefs(prefs: { faction: string | null; paint: string; tankClass: string }): void {
    const self = this.players.get(this.transport?.peerId ?? "local");
    if (!self) return;
    self.faction = prefs.faction as LobbyPlayer["faction"];
    self.paint = prefs.paint as LobbyPlayer["paint"];
    self.tankClass = prefs.tankClass as LobbyPlayer["tankClass"];
    this.broadcastLobby();
  }

  private broadcastLobby(): void {
    this.callbacks.onLobby(this.roster, this.mode);
    if (!this.transport || !this.isHost) return;
    this.transport.send({
      kind: "lobby",
      players: this.roster,
      mode: this.mode as LobbyPlayer["mode"],
    });
  }

  /** The host launches the match with the assignments it prepared. */
  hostStart(start: MatchStart): void {
    this.started = true;
    this.expectedTick = 0;
    this.tick = 0;
    if (this.transport) this.transport.send({ kind: "start", start });
    this.callbacks.onStart(start);
  }

  /** Drive the cadence from the main loop: host frames, peer input sends. */
  pump(rawDt: number): void {
    if (!this.transport || !this.started) return;
    this.accumulator += Math.min(rawDt, 0.1);
    while (this.accumulator >= FRAME_DT) {
      this.accumulator -= FRAME_DT;
      this.tick += 1;
      if (this.isHost) {
        const inputs: FrameInput[] = [];
        const own = this.callbacks.ownFrame();
        if (own) inputs.push(own);
        for (const frame of this.peerFrames.values()) inputs.push(frame);
        const lockstep: LockstepFrame = { tick: this.tick, dt: FRAME_DT, inputs };
        this.ring.push(lockstep);
        if (this.ring.length > RING) this.ring.shift();
        this.transport.send({ kind: "frame", frame: lockstep });
      } else {
        const own = this.callbacks.ownFrame();
        if (own) {
          this.transport.send({
            kind: "input",
            peerId: this.transport.peerId,
            tick: this.tick,
            frame: own,
          });
          this.peerFrames.set(
            this.transport.peerId,
            own,
          );
        }
      }
    }
  }

  private handle(event: NetEvent): void {
    switch (event.kind) {
      case "hello": {
        if (!this.players.has(event.peerId)) {
          this.players.set(event.peerId, {
            peerId: event.peerId,
            mode: this.mode as LobbyPlayer["mode"],
            faction: null,
            paint: "desert",
            tankClass: "assault",
            ready: false,
          });
        }
        this.reelectHost();
        this.broadcastLobby();
        break;
      }
      case "lobby": {
        this.players.clear();
        for (const player of event.players) this.players.set(player.peerId, player);
        this.reelectHost();
        this.callbacks.onLobby(this.roster, event.mode);
        break;
      }
      case "start": {
        this.started = true;
        this.expectedTick = 0;
        this.tick = 0;
        this.callbacks.onStart(event.start);
        break;
      }
      case "input": {
        if (!this.isHost) break;
        this.peerFrames.set(event.peerId, event.frame);
        break;
      }
      case "frame": {
        if (this.isHost) break;
        if (event.frame.tick <= this.expectedTick) break;
        if (event.frame.tick > this.expectedTick + 1) {
          this.transport?.send({ kind: "req", tick: this.expectedTick + 1 });
          break;
        }
        this.expectedTick = event.frame.tick;
        this.callbacks.onFrame(event.frame);
        break;
      }
      case "req": {
        if (!this.isHost) break;
        const found = this.ring.find((frame) => frame.tick === event.tick);
        if (found) {
          this.transport?.send({ kind: "frame", frame: found });
        } else {
          void this.callbacks.hostSnapshot().then((blob) => {
            this.transport?.send({ kind: "snapshot", blob, tick: this.tick });
          });
        }
        break;
      }
      case "snapshot": {
        if (this.isHost) break;
        this.expectedTick = event.tick;
        this.callbacks.onSnapshot(event.blob, event.tick);
        break;
      }
    }
  }

  /** Host = the lowest peer id among everyone known: stable and order-free. */
  private reelectHost(): void {
    if (!this.transport) {
      this.isHost = true;
      return;
    }
    let lowest = this.transport.peerId;
    for (const peerId of this.players.keys()) {
      if (peerId < lowest) lowest = peerId;
    }
    this.isHost = lowest === this.transport.peerId;
  }

  close(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }
}
