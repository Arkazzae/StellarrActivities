import test from 'node:test';
import assert from 'node:assert/strict';
import type { JsonValue, Participant } from '@stellarr/sdk';
import { Archipelago, type ArchipelagoHooks, type ArchipelagoSession } from './archipelago.ts';
import { encodeFarm } from './codec.ts';
import { createCampaignFarmState, harvestTile, moveDrone } from '../game/farmEngine.ts';
import type { FarmState } from '../game/types.ts';
import type { Amounts, DoneOrder, IsleCard } from './orders.ts';
import type { RoomState } from './sdk.ts';

type Listener = (data: JsonValue | Uint8Array, meta: { from: string }) => void;

/** One room: shared state with atomic functional updates, a roster, and addressed messages that
    arrive on flush(). */
class FakeHub {
  state: RoomState = { order: null, done: [] };
  revision = 1;
  time = 0;
  readonly roster: Participant[] = [];
  readonly clients = new Map<string, FakeClient>();
  private queue: (() => void)[] = [];
  /** Messages each player received, by kind. */
  readonly inbox = new Map<string, string[]>();

  join(id: string, name: string): FakeClient {
    this.roster.push({ id, name, avatar: null, connected: true });
    const client = new FakeClient(this, id);
    this.clients.set(id, client);
    this.broadcastRoster();
    return client;
  }

  setConnected(id: string, connected: boolean): void {
    const person = this.roster.find(entry => entry.id === id)!;
    person.connected = connected;
    this.broadcastRoster();
  }

  broadcastRoster(): void {
    for (const client of this.clients.values()) client.emitRoster();
  }

  commit(patch: Partial<RoomState>): number {
    this.state = { ...this.state, ...structuredClone(patch) } as RoomState;
    this.revision++;
    const snapshot = structuredClone(this.state);
    this.queue.push(() => { for (const client of this.clients.values()) client.emitState(snapshot); });
    return this.revision;
  }

  deliver(from: string, kind: string, data: JsonValue, to?: string): void {
    const copy = structuredClone(data);
    this.queue.push(() => {
      for (const [id, client] of this.clients) {
        if (id === from || (to !== undefined && id !== to)) continue;
        const seen = this.inbox.get(id) ?? [];
        seen.push(kind);
        this.inbox.set(id, seen);
        client.emitMessage(kind, copy, from);
      }
    });
  }

  flush(): void {
    for (let guard = 0; this.queue.length > 0 && guard < 1000; guard++) this.queue.shift()!();
  }
}

class FakeClient implements ArchipelagoSession {
  readonly context: { me: { id: string } };
  private readonly stateListeners = new Set<(state: RoomState, revision: number) => void>();
  private readonly rosterListeners = new Set<(value: Participant[]) => void>();
  private readonly messageListeners = new Map<string, Set<Listener>>();

  private readonly hub: FakeHub;

  constructor(hub: FakeHub, id: string) {
    this.hub = hub;
    this.context = { me: { id } };
  }

  now(): number {
    return this.hub.time;
  }

  participants = {
    get: () => structuredClone(this.hub.roster),
    subscribe: (listener: (value: Participant[]) => void) => {
      this.rosterListeners.add(listener);
      listener(structuredClone(this.hub.roster));
      return () => { this.rosterListeners.delete(listener); };
    },
  };

  state = {
    get: () => structuredClone(this.hub.state),
    subscribe: (listener: (state: RoomState, revision: number) => void) => {
      this.stateListeners.add(listener);
      listener(structuredClone(this.hub.state), this.hub.revision);
      return () => { this.stateListeners.delete(listener); };
    },
    set: ((change: Partial<RoomState> | ((current: RoomState) => Partial<RoomState> | void)) => {
      const patch = typeof change === 'function' ? change(structuredClone(this.hub.state)) : change;
      if (patch === undefined) return Promise.resolve(undefined);
      return Promise.resolve(this.hub.commit(patch));
    }) as ArchipelagoSession['state']['set'],
  };

  send(kind: string, data: JsonValue, options?: { to?: string; latest?: boolean }): boolean {
    this.hub.deliver(this.context.me.id, kind, data, options?.to);
    return true;
  }

  on(kind: string, listener: Listener): () => void {
    const set = this.messageListeners.get(kind) ?? new Set();
    set.add(listener);
    this.messageListeners.set(kind, set);
    return () => { set.delete(listener); };
  }

  emitState(state: RoomState): void {
    for (const listener of this.stateListeners) listener(structuredClone(state), this.hub.revision);
  }

  emitRoster(): void {
    for (const listener of this.rosterListeners) listener(structuredClone(this.hub.roster));
  }

  emitMessage(kind: string, data: JsonValue, from: string): void {
    for (const listener of this.messageListeners.get(kind) ?? []) listener(data, { from });
  }
}

/** A player: their tab's farm, the card it shows, and what the archipelago paid them. */
class Player {
  readonly farm: FarmState = createCampaignFarmState();
  mode: IsleCard['mode'] = 'campaign';
  step = 0;
  readonly paid: { order: string; items: Amounts }[] = [];
  readonly claimedIds = new Set<string>();
  ended: string[] = [];
  readonly arch: Archipelago;

  readonly client: FakeClient;

  constructor(client: FakeClient) {
    this.client = client;
    const hooks: ArchipelagoHooks = {
      card: () => ({ mode: this.mode, size: this.farm.worldSize, step: this.step, harvested: this.farm.totalHarvested, running: false }),
      snapshot: () => encodeFarm(this.farm),
      payout: (done: DoneOrder, items: Amounts) => {
        this.claimedIds.add(done.id);
        this.paid.push({ order: done.id, items });
      },
      claimed: (id: string) => this.claimedIds.has(id),
      changed: () => {},
      visitEnded: (name: string) => { this.ended.push(name); },
    };
    let seed = client.context.me.id.length;
    this.arch = new Archipelago(client, hooks, () => ((seed = (seed * 9301 + 49297) % 233280) / 233280));
  }
}

function room(...names: string[]): { hub: FakeHub; players: Player[] } {
  const hub = new FakeHub();
  const players = names.map(name => new Player(hub.join(name.toLowerCase(), name)));
  return { hub, players };
}

/** Advances the clock and lets every player's frame run, then settles the network. */
function frames(hub: FakeHub, players: Player[], ms: number, step = 100): void {
  for (let t = 0; t < ms; t += step) {
    hub.time += step;
    for (const player of players) player.arch.pump(hub.time);
    hub.flush();
  }
}

async function settle(hub: FakeHub): Promise<void> {
  await Promise.resolve();
  hub.flush();
}

test('every player sees every island card, their own first', () => {
  const { hub, players: [ania, bartek] } = room('Ania', 'Bartek');
  bartek.mode = 'sandbox';
  frames(hub, [ania, bartek], 300);
  const seen = bartek.arch.islands();
  assert.deepEqual(seen.map(island => [island.name, island.me, island.card?.mode]), [
    ['Bartek', true, 'sandbox'],
    ['Ania', false, 'campaign'],
  ]);
});

test('an order opens only once two campaign islands are on the channel', () => {
  const { hub, players: [ania, bartek] } = room('Ania', 'Bartek');
  bartek.mode = 'menu';
  frames(hub, [ania, bartek], 5000);
  assert.equal(hub.state.order, null, 'one campaign island is not enough');
  bartek.mode = 'campaign';
  frames(hub, [ania, bartek], 5000);
  const order = hub.state.order as RoomState['order'];
  assert.ok(order, 'two campaign islands open an order');
  assert.equal(order.n, 1);
});

test('two islands fill an order together and both get paid once, with the next order open', async () => {
  const { hub, players: [ania, bartek] } = room('Ania', 'Bartek');
  frames(hub, [ania, bartek], 5000);
  const order = hub.state.order!;
  const [hay, wood] = order.lines;
  assert.equal(await ania.arch.deliver(hay.item, hay.need), hay.need);
  assert.equal(await bartek.arch.deliver(wood.item, wood.need + 50), wood.need, 'only the missing part is taken');
  await settle(hub);
  assert.equal(hub.state.order?.n, 2);
  assert.deepEqual(ania.paid, [{ order: order.id, items: { [hay.item]: Math.ceil(hay.need * 1.5) } }]);
  assert.deepEqual(bartek.paid, [{ order: order.id, items: { [wood.item]: Math.ceil(wood.need * 1.5) } }]);
  frames(hub, [ania, bartek], 1000);
  assert.equal(ania.paid.length, 1, 'a payout is claimed once');
  assert.equal(await ania.arch.deliver(hay.item, 5), 5, 'the next delivery goes to the next order');
  assert.equal(hub.state.order?.by.ania?.[hay.item], 5);
});

test('a player who gave nothing is not paid for the order', async () => {
  const { hub, players: [ania, bartek, celina] } = room('Ania', 'Bartek', 'Celina');
  frames(hub, [ania, bartek, celina], 5000);
  for (const line of hub.state.order!.lines) await ania.arch.deliver(line.item, line.need);
  await settle(hub);
  assert.equal(ania.paid.length, 1);
  assert.equal(bartek.paid.length, 0);
  assert.equal(celina.paid.length, 0);
});

test('one remaining island can finish and claim an order but the next waits for company', async () => {
  const { hub, players: [ania, bartek] } = room('Ania', 'Bartek');
  frames(hub, [ania, bartek], 500);
  const first = hub.state.order!;
  await bartek.arch.deliver(first.lines[0].item, first.lines[0].need);
  hub.setConnected('bartek', false);
  await ania.arch.deliver(first.lines[1].item, first.lines[1].need);
  await settle(hub);
  frames(hub, [ania], 4000);
  assert.equal(ania.paid[0].order, first.id);
  assert.equal(hub.state.order, null);
  hub.setConnected('bartek', true);
  frames(hub, [ania, bartek], 4000);
  assert.equal(ania.arch.book().order?.n, first.n + 1);
});

test('an untouched order can be swapped, a started one cannot', async () => {
  const { hub, players: [ania, bartek] } = room('Ania', 'Bartek');
  frames(hub, [ania, bartek], 5000);
  const first = hub.state.order!;
  bartek.mode = 'sandbox';
  await bartek.arch.reroll();
  assert.equal(hub.state.order!.id, first.id, 'a sandbox visitor can only watch');
  bartek.mode = 'campaign';
  await bartek.arch.reroll();
  assert.notEqual(hub.state.order!.id, first.id);
  assert.notDeepEqual(hub.state.order!.lines, first.lines);
  assert.equal(hub.state.order!.n, first.n);
  const second = hub.state.order!;
  await ania.arch.deliver(second.lines[0].item, 1);
  await bartek.arch.reroll();
  assert.equal(hub.state.order!.id, second.id);
});

test('a visitor gets the island streamed to them alone and sees the owner farm', () => {
  const { hub, players: [ania, bartek, celina] } = room('Ania', 'Bartek', 'Celina');
  frames(hub, [ania, bartek, celina], 500);
  moveDrone(ania.farm, 'North');
  harvestTile(ania.farm);
  bartek.arch.visit('ania');
  frames(hub, [ania, bartek, celina], 600);
  assert.ok(ania.arch.hasVisitors);
  assert.deepEqual(ania.arch.visitorNames(), ['Bartek']);
  const frame = bartek.arch.visitFrame();
  assert.ok(frame, 'the visitor has the farm');
  assert.equal(frame.farm.drone.y, ania.farm.drone.y);
  assert.ok(!(hub.inbox.get('celina') ?? []).includes('isle'), 'nobody else receives the stream');
  assert.equal(celina.arch.visitFrame(), null);
});

test('a visit ends when the island goes back to the menu, and stale visitors drop off', () => {
  const { hub, players: [ania, bartek] } = room('Ania', 'Bartek');
  frames(hub, [ania, bartek], 500);
  bartek.arch.visit('ania');
  frames(hub, [ania, bartek], 600);
  const beforeMenu = hub.inbox.get('bartek')!.length;
  ania.mode = 'menu';
  frames(hub, [ania, bartek], 1500);
  assert.equal(hub.inbox.get('bartek')!.length, beforeMenu, 'a closed farm stops sending snapshots immediately');
  assert.equal(bartek.arch.visiting, null);
  assert.deepEqual(bartek.ended, ['Ania']);
  frames(hub, [ania, bartek], 4000);
  assert.equal(ania.arch.hasVisitors, false, 'the visitor said goodbye and the owner forgot them');
});

test('a visitor who vanishes without saying goodbye is forgotten after a few seconds', () => {
  const { hub, players: [ania, bartek] } = room('Ania', 'Bartek');
  bartek.arch.visit('ania');
  frames(hub, [ania, bartek], 600);
  assert.ok(ania.arch.hasVisitors);
  hub.setConnected('bartek', false);
  frames(hub, [ania], 4000);
  assert.equal(ania.arch.hasVisitors, false);
});

test('a visit to an island that stops streaming turns stale, and fresh frames clear it', () => {
  const { hub, players: [ania, bartek] } = room('Ania', 'Bartek');
  bartek.arch.visit('ania');
  frames(hub, [ania, bartek], 1000);
  assert.equal(bartek.arch.visitStale, false);
  // Ania's tab goes to the background: no frames run there, so no stream either.
  frames(hub, [bartek], 6000);
  assert.equal(bartek.arch.visitStale, true);
  frames(hub, [ania, bartek], 1000);
  assert.equal(bartek.arch.visitStale, false);
});

test('visiting yourself is a no-op', () => {
  const { hub, players: [ania] } = room('Ania');
  ania.arch.visit('ania');
  frames(hub, [ania], 300);
  assert.equal(ania.arch.visiting, null);
});
