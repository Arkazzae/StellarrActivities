// The shared voice-channel farm. The host runs the simulation: one PythonRunner per seat, bound to
// that seat's drone, stepping against the shared action rate. Clients render from compact
// snapshots broadcast at ~10 Hz and submit their actions as host-validated commands; the same
// command handlers run on every client, so a host change takes over seamlessly from the snapshot
// mirror the outgoing host kept in the room state.

import type { JsonValue } from '@stellarr/sdk';
import type { RoomState, Session } from './sdk.ts';
import { decodeEvent, decodeFarm, encodeFarm, type FarmSnapshot, type SeatStatus } from './codec.ts';
import {
  canAffordUpgrade,
  changeDroneHat,
  createCampaignFarmState,
  despawnDroneById,
  drainEvents,
  getDroneActionRate,
  harvestTile,
  moveDrone,
  plantEntity,
  purchaseUpgrade,
  setMaxDrones,
  spawnFarmDrone,
  tickFarm,
  tillTile,
  triggerDroneFlip,
  useItem,
} from '../game/farmEngine.ts';
import { PythonRunner } from '../game/pythonRuntime.ts';
import { CAMPAIGN_STARTER } from '../game/presets.ts';
import type { Direction, DroneActionEvent, EntityType, FarmState, HatType, UpgradeId } from '../game/types.ts';

const SIMULATION_STEP = 1 / 30;
const PUBLISH_INTERVAL_MS = 100;
const STATE_SYNC_INTERVAL_MS = 2000;
const LOG_TAIL = 15;
const PUBLISH_EVENT_CAP = 240;

/** A manual action one seat submits for its own drone. */
export interface ActionCommand {
  type: 'move' | 'harvest' | 'till' | 'plant' | 'water' | 'flip' | 'hat';
  dir?: Direction;
  entity?: EntityType;
  hat?: HatType;
}

export interface RoomCallbacks {
  /** The room moved between lobby and running, or the farm resized. */
  phase: (phase: 'lobby' | 'running', worldSize: number) => void;
}

/** The slice of a runner or step result `collect` reads: status, line, error and drained logs. */
interface RunnerView {
  activeLine: number | null | undefined;
  status: 'idle' | 'running' | 'done' | 'error';
  error?: string | null;
  logs?: string[];
}

interface Decision {
  patch?: Partial<RoomState>;
  result?: JsonValue;
}

/** Commands arrive as JSON; read their fields defensively. */
function asRecord(data: JsonValue): Record<string, JsonValue> {
  return (typeof data === 'object' && data !== null ? data : {}) as Record<string, JsonValue>;
}

function str(value: JsonValue | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export class SharedFarm {
  private farm: FarmState | null = null;
  private clientFarm: FarmState | null = null;
  private pendingEvents: DroneActionEvent[] = [];
  private publishEvents: DroneActionEvent[] = [];
  private readonly runners = new Map<string, PythonRunner>();
  private readonly seatDroneIds = new Map<string, number>();
  private readonly budgets = new Map<string, number>();
  private readonly seatStatus = new Map<string, SeatStatus>();
  private pendingSeconds = 0;
  private lastPublish = 0;
  private lastStateSync = 0;
  private disposed = false;
  private readonly unsubs: (() => void)[] = [];

  constructor(
    private readonly sess: Session,
    private readonly cb: RoomCallbacks,
  ) {
    for (const kind of ['start', 'run', 'stop', 'action', 'buy'] as const) {
      sess.commands.handle(kind, (data, meta, state) => this.dispatch(kind, data, meta, state));
    }
    this.unsubs.push(sess.on('farm', (snap) => this.onStream(snap)));
    this.unsubs.push(sess.state.subscribe((state) => this.onState(state)));
    this.unsubs.push(sess.host.subscribe((hostId) => this.onHost(hostId)));
    this.unsubs.push(sess.participants.subscribe(() => this.onParticipants()));
    // Claiming or releasing a seat changes the roster of drones without a participant change.
    this.unsubs.push(sess.seats.subscribe(() => this.onParticipants()));
    // Joining a voice room takes a seat, and a seat is a drone with its own script.
    void sess.seats.claim().catch(() => {});
  }

  // ======================== IDENTITY ========================

  private commandSeq = 0;

  /** Submit one command to the host with a stable id for safe network retries. */
  command(kind: 'start' | 'run' | 'stop' | 'action' | 'buy', data: JsonValue): Promise<JsonValue | undefined> {
    return this.sess.commands.submit(kind, data, { id: `farm-it-${kind}-${this.commandSeq++}` });
  }

  /** A seat's current script from the room state. */
  scriptFor(seatId: string): string | null {
    return this.sess.state.get().scripts[seatId] ?? null;
  }

  isHost(): boolean {
    return this.sess.host.get() === this.sess.context.me.id;
  }

  mySeat(): string | null {
    return this.sess.seats.get().includes(this.sess.context.me.id) ? this.sess.context.me.id : null;
  }

  /** This player's drone in the shared farm, or null while the room is in the lobby. */
  myDroneId(): number | null {
    const seat = this.mySeat();
    if (seat === null) return null;
    const owned = this.seatDroneIds.get(seat);
    if (owned !== undefined) return owned;
    for (const [droneId, owner] of Object.entries(this.sess.state.get().droneOwners)) {
      if (owner === seat) return Number(droneId);
    }
    return null;
  }

  /** Per-seat runner status; each client reads its own seat for the editor. */
  statuses(): SeatStatus[] {
    return [...this.seatStatus.values()];
  }

  myStatus(): SeatStatus | null {
    const seat = this.mySeat();
    return seat === null ? null : this.seatStatus.get(seat) ?? null;
  }

  // ======================== FRAME ========================

  /** One frame of the room: the host advances the simulation and publishes; a client hands over
      the newest decoded snapshot and its events exactly once. */
  step(dt: number): { farm: FarmState | null; events: DroneActionEvent[] } {
    if (this.disposed) return { farm: null, events: [] };
    if (this.isHost() && this.farm) {
      this.pendingSeconds += dt;
      while (this.pendingSeconds + 1e-9 >= SIMULATION_STEP) {
        this.pendingSeconds = Math.max(0, this.pendingSeconds - SIMULATION_STEP);
        tickFarm(this.farm, SIMULATION_STEP);
        for (const [seatId, runner] of this.runners) {
          if (runner.status !== 'running') continue;
          let budget = (this.budgets.get(seatId) ?? 0) + SIMULATION_STEP * getDroneActionRate(this.farm);
          while (budget >= 1 && runner.status === 'running') {
            budget -= 1;
            this.collect(seatId, runner.stepUntilAction());
          }
          this.budgets.set(seatId, budget);
        }
      }
      const frameEvents = drainEvents(this.farm);
      this.publishEvents.push(...frameEvents);
      if (this.publishEvents.length > PUBLISH_EVENT_CAP) {
        this.publishEvents.splice(0, this.publishEvents.length - PUBLISH_EVENT_CAP);
      }
      const now = performance.now();
      if (now - this.lastPublish >= PUBLISH_INTERVAL_MS) {
        this.lastPublish = now;
        const snapshot = encodeFarm(this.farm, this.statuses());
        snapshot.ev = this.publishEvents.splice(0, this.publishEvents.length);
        this.sess.send('farm', snapshot, { latest: true });
      }
      if (now - this.lastStateSync >= STATE_SYNC_INTERVAL_MS) {
        this.lastStateSync = now;
        void this.sess.state.set({
          snapshot: encodeFarm(this.farm, []),
          purchased: this.purchasedList(),
          worldSize: this.farm.worldSize,
          elapsedSeconds: this.farm.elapsedSeconds,
        });
      }
      return { farm: this.farm, events: frameEvents };
    }
    if (this.clientFarm) {
      const events = this.pendingEvents;
      this.pendingEvents = [];
      return { farm: this.clientFarm, events };
    }
    return { farm: null, events: [] };
  }

  // ======================== OBSERVABLES ========================

  private onStream(snap: JsonValue | Uint8Array): void {
    if (this.isHost() || this.disposed) return;
    if (typeof snap !== 'object' || snap === null || snap instanceof Uint8Array) return;
    const snapshot = snap as unknown as FarmSnapshot;
    this.clientFarm = decodeFarm(snapshot);
    this.pendingEvents = snapshot.ev.map(decodeEvent);
    this.seatStatus.clear();
    for (const status of snapshot.st) this.seatStatus.set(status.seatId, status);
  }

  private onState(state: RoomState): void {
    if (this.disposed) return;
    this.cb.phase(state.phase, state.worldSize);
    // A late joiner with no stream yet bootstraps from the host's mirror.
    if (!this.isHost() && !this.clientFarm && state.snapshot) {
      this.clientFarm = decodeFarm(state.snapshot);
      this.pendingEvents = [];
    }
  }

  private onHost(hostId: string | null): void {
    if (this.disposed) return;
    if (hostId === this.sess.context.me.id) {
      const state = this.sess.state.get();
      if (state.phase === 'running' && state.snapshot) {
        // Take over: resume the farm from the mirror and recompile every seat's script.
        this.farm = decodeFarm(state.snapshot);
        this.clientFarm = null;
        this.publishEvents = [];
        this.pendingSeconds = 0;
        this.runners.clear();
        this.budgets.clear();
        this.seatDroneIds.clear();
        for (const [droneId, seatId] of Object.entries(state.droneOwners)) {
          this.seatDroneIds.set(seatId, Number(droneId));
        }
        const seats = [...new Set(Object.values(state.droneOwners))];
        setMaxDrones(this.farm, Math.max(this.farm.maxDrones, seats.length));
        for (const seatId of seats) {
          this.startRunner(seatId, state.scripts[seatId] ?? CAMPAIGN_STARTER.code, this.seatDroneIds.get(seatId)!, seats);
        }
        this.cb.phase('running', this.farm.worldSize);
      } else {
        this.farm = null;
      }
    } else {
      // Stepped down: the snapshot stream drives the render now.
      this.farm = null;
      this.runners.clear();
      this.budgets.clear();
      this.seatDroneIds.clear();
    }
  }

  private onParticipants(): void {
    if (this.disposed || !this.isHost() || !this.farm) return;
    const seated = this.sess.seats.get();
    // A joining seat needs a drone, so the cap follows the roster.
    setMaxDrones(this.farm, Math.max(this.farm.maxDrones, seated.length));
    for (const seatId of seated) {
      if (this.seatDroneIds.has(seatId)) continue;
      // A new seat joins the running farm with its own drone and script, starting on a
      // disjoint tile so no two drones stack.
      const index = seated.indexOf(seatId);
      const spawned = spawnFarmDrone(this.farm, index % this.farm.worldSize, Math.floor(index / this.farm.worldSize));
      if (!spawned) continue;
      this.seatDroneIds.set(seatId, spawned.id);
      this.startRunner(seatId, this.sess.state.get().scripts[seatId] ?? CAMPAIGN_STARTER.code, spawned.id, seated);
    }
    for (const [seatId, droneId] of [...this.seatDroneIds]) {
      if (seated.includes(seatId)) continue;
      // A seat that left hands its drone and script back to the farm.
      this.runners.get(seatId)?.stop(this.seatKeep(seated));
      this.runners.delete(seatId);
      this.budgets.delete(seatId);
      this.seatStatus.delete(seatId);
      despawnDroneById(this.farm, droneId);
      this.seatDroneIds.delete(seatId);
    }
    void this.sess.state.set({ droneOwners: this.ownersMirror() });
  }

  // ======================== COMMANDS ========================

  private dispatch(kind: 'start' | 'run' | 'stop' | 'action' | 'buy', data: JsonValue, meta: { id: string; from: string }, state: RoomState): Decision {
    switch (kind) {
      case 'start': return this.handleStart(state);
      case 'run': return this.handleRun(asRecord(data), meta, state);
      case 'stop': return this.handleStop(meta);
      case 'action': return this.handleAction(asRecord(data), meta);
      case 'buy': return this.handleBuy(asRecord(data), meta);
    }
  }

  private handleStart(state: RoomState): Decision {
    if (this.farm && state.phase === 'running') {
      return { result: { started: false, reason: 'running' } };
    }
    const seated = this.sess.seats.get();
    if (seated.length === 0) return { result: { started: false, reason: 'seats' } };
    this.seatDroneIds.clear();
    this.runners.clear();
    this.budgets.clear();
    this.seatStatus.clear();
    this.publishEvents = [];
    this.pendingSeconds = 0;
    this.farm = createCampaignFarmState();
    // Every seat gets a drone, so the farm allows at least as many as the room seats.
    setMaxDrones(this.farm, Math.max(this.farm.maxDrones, seated.length));
    seated.forEach((seatId, i) => {
      let droneId: number;
      if (i === 0) {
        // The campaign farm's first drone belongs to the first seat.
        droneId = this.farm!.drone.id;
      } else {
        // Seats start on disjoint tiles so no two drones stack at (0, 0).
        const spawned = spawnFarmDrone(this.farm!, i % this.farm!.worldSize, Math.floor(i / this.farm!.worldSize));
        if (!spawned) return;
        droneId = spawned.id;
      }
      this.seatDroneIds.set(seatId, droneId);
      this.startRunner(seatId, state.scripts[seatId] ?? CAMPAIGN_STARTER.code, droneId, seated);
    });
    this.cb.phase('running', this.farm.worldSize);
    return {
      patch: {
        phase: 'running',
        worldSize: this.farm.worldSize,
        purchased: [],
        droneOwners: this.ownersMirror(),
        snapshot: encodeFarm(this.farm, this.statuses()),
        elapsedSeconds: 0,
      },
      result: { started: true },
    };
  }

  private handleRun(data: Record<string, JsonValue>, meta: { id: string; from: string }, state: RoomState): Decision {
    const seatId = meta.from;
    if (!this.sess.seats.get().includes(seatId)) {
      return { result: { ok: false, error: 'Nie masz krzesła przy tej farmie.' } };
    }
    const code = str(data.code) ?? '';
    if (!this.farm) {
      // Running from the lobby starts the shared farm first.
      if (state.phase === 'running') {
        return { result: { ok: false, error: 'Farma już rośnie — poczekaj na synchronizację.' } };
      }
      const started = this.handleStart(state);
      if (!(started.result as { started?: boolean } | undefined)?.started) return started;
    }
    const farm = this.farm!;
    let droneId = this.seatDroneIds.get(seatId);
    if (droneId === undefined) {
      const spawned = spawnFarmDrone(farm);
      if (!spawned) return { result: { ok: false, error: 'Wszystkie drony już pracują.' } };
      droneId = spawned.id;
      this.seatDroneIds.set(seatId, droneId);
      void this.sess.state.set({ droneOwners: this.ownersMirror() });
    }
    const seated = this.sess.seats.get();
    const runner = this.runners.get(seatId) ?? new PythonRunner(farm);
    const compiled = runner.compileAndStart(code, droneId, this.seatKeep(seated));
    this.runners.set(seatId, runner);
    this.budgets.set(seatId, 0);
    this.collect(seatId, {
      activeLine: runner.activeLine,
      status: compiled.ok ? 'running' : 'error',
      error: compiled.error ?? null,
      logs: [],
    });
    return {
      patch: { scripts: { ...state.scripts, [seatId]: code } },
      result: compiled,
    };
  }

  private handleStop(meta: { id: string; from: string }): Decision {
    const seatId = meta.from;
    const runner = this.runners.get(seatId);
    if (!runner || !this.farm) return { result: { stopped: false } };
    runner.stop(this.seatKeep(this.sess.seats.get()));
    this.collect(seatId, {
      activeLine: runner.activeLine,
      status: runner.status,
      error: runner.lastError,
      logs: [],
    });
    return { result: { stopped: true } };
  }

  private handleAction(data: Record<string, JsonValue>, meta: { id: string; from: string }): Decision {
    const farm = this.farm;
    const seatId = meta.from;
    const droneId = this.seatDroneIds.get(seatId);
    const type = str(data.type) as ActionCommand['type'] | undefined;
    if (!farm || droneId === undefined || !this.sess.seats.get().includes(seatId) || type === undefined) {
      return { result: { ok: false } };
    }
    const dir = str(data.dir) as Direction | undefined;
    const entity = str(data.entity) as EntityType | undefined;
    const hat = str(data.hat) as HatType | undefined;
    let ok = false;
    switch (type) {
      case 'move': ok = dir !== undefined && moveDrone(farm, dir, droneId); break;
      case 'harvest': ok = harvestTile(farm, droneId); break;
      case 'till': ok = tillTile(farm, droneId); break;
      case 'plant': ok = entity !== undefined && plantEntity(farm, entity, droneId); break;
      case 'water': ok = useItem(farm, 'Water', droneId); break;
      case 'flip': ok = triggerDroneFlip(farm, droneId); break;
      case 'hat': ok = hat !== undefined && changeDroneHat(farm, hat, droneId); break;
    }
    return { result: { ok } };
  }

  private handleBuy(data: Record<string, JsonValue>, meta: { id: string; from: string }): Decision {
    const farm = this.farm;
    const seatId = meta.from;
    const id = str(data.id) as UpgradeId | undefined;
    if (!farm || id === undefined || !this.sess.seats.get().includes(seatId)) {
      return { result: { ok: false } };
    }
    const ok = canAffordUpgrade(farm, id) && purchaseUpgrade(farm, id);
    return {
      patch: ok ? { purchased: this.purchasedList(), worldSize: farm.worldSize } : undefined,
      result: { ok },
    };
  }

  // ======================== INTERNALS ========================

  private startRunner(seatId: string, code: string, droneId: number, seated: readonly string[]): void {
    const runner = new PythonRunner(this.farm!);
    const compiled = runner.compileAndStart(code, droneId, this.seatKeep(seated));
    this.runners.set(seatId, runner);
    this.budgets.set(seatId, 0);
    this.collect(seatId, {
      activeLine: runner.activeLine,
      status: compiled.ok ? 'running' : 'error',
      error: compiled.error ?? null,
      logs: [],
    });
  }

  /** Every seat's primary drone stays alive when one runner recompiles or stops. */
  private seatKeep(seated: readonly string[]): number[] {
    return seated.map(id => this.seatDroneIds.get(id)).filter((id): id is number => id !== undefined);
  }

  private ownersMirror(): Record<string, string> {
    const owners: Record<string, string> = {};
    for (const [seatId, droneId] of this.seatDroneIds) owners[String(droneId)] = seatId;
    return owners;
  }

  private purchasedList(): string[] {
    const list: string[] = [];
    if (!this.farm) return list;
    for (const [id, owned] of Object.entries(this.farm.purchasedUpgrades)) if (owned) list.push(id);
    return list;
  }

  private collect(seatId: string, view: RunnerView): void {
    this.seatStatus.set(seatId, {
      seatId,
      droneId: this.seatDroneIds.get(seatId) ?? 0,
      activeLine: view.activeLine ?? null,
      status: view.status,
      error: view.error ?? null,
      logs: (view.logs ?? []).slice(-LOG_TAIL),
    });
  }

  dispose(): void {
    this.disposed = true;
    for (const unsub of this.unsubs) unsub();
    this.unsubs.length = 0;
  }
}