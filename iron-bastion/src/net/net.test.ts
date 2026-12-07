import test from "node:test";
import assert from "node:assert/strict";

import { GameEngine, createEmptyInput } from "../game/engine.ts";
import type { HumanInput } from "../game/types.ts";
import { MatchNet, type NetStatus } from "./match.ts";
import { endRule, leadRule, leaveRule, lobbyRule, startRule } from "./rules.ts";
import { packSnapshot, unpackSnapshot } from "./snapshot.ts";
import {
  FakeHub,
  type FakePeer,
  type LobbyEntry,
  type LockstepFrame,
  type MatchRecord,
  type RoomPeer,
  type RoomState,
} from "./transport.ts";

const DT = 1 / 30;

function emptyHuman(overrides: Partial<HumanInput> = {}): HumanInput {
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
    ...overrides,
  };
}

function fingerprint(engine: GameEngine): string {
  const units = engine.units
    .map((u) => `${u.id}:${u.x.toFixed(3)}:${u.y.toFixed(3)}:${u.hp}`)
    .join("|");
  return `${engine.simTime.toFixed(4)}|${units}|${JSON.stringify(engine.factionScores)}|${engine.rngCursor()}`;
}

// ---------------------------------------------------------------- rules

const entry = (mode: "coop" | "ffa", ready: boolean, faction: LobbyEntry["faction"] = null): LobbyEntry => ({
  mode,
  faction,
  paint: "desert",
  tankClass: "assault",
  ready,
});
const here = (...ids: string[]): RoomPeer[] => ids.map((id) => ({ id, name: id, connected: true }));
const empty = (): RoomState => ({ ibLobby: {}, ibMatch: {} });

test("the start takes the ready, connected lobby in id order and the sender leads", () => {
  let state = empty();
  const peers = here("b", "a", "c");
  for (const [id, e] of [
    ["b", entry("ffa", true, "red")],
    ["a", entry("ffa", true, "red")],
    ["c", entry("ffa", false)],
  ] as const) {
    state = { ...state, ...lobbyRule(e as never, id, state, peers, "x") };
  }
  assert.throws(() => startRule({ mode: "ffa", seed: 5 }, "c", state, peers, "m1"), /ready player/);
  state = { ...state, ...startRule({ mode: "ffa", seed: 5, difficulty: "veteran" }, "b", state, peers, "m1") };
  const match = state.ibMatch.ffa!;
  assert.deepEqual(
    match.players.map((p) => [p.peerId, p.faction]),
    [["a", "red"], ["b", "blue"]],
    "id order; a taken faction goes to the first who asked, the next one gets a free one",
  );
  assert.equal(match.leader, "b");
  assert.equal(match.epoch, 1);
  assert.equal(match.difficulty, "veteran");
  assert.equal(state.ibLobby.a.ready, false, "players start the next lobby unready");
  assert.equal(state.ibLobby.c.ready, false);

  assert.throws(() => startRule({ mode: "ffa", seed: 6 }, "c", state, peers, "m2"), /already running/);
  // Nobody of that match is still here: a new start replaces it.
  const later = here("c", "d");
  const lobby = { ...state, ibLobby: { c: entry("ffa", true), d: entry("ffa", true) } };
  const replaced = startRule({ mode: "ffa", seed: 7 }, "d", lobby, later, "m3");
  assert.equal(replaced.ibMatch!.ffa!.id, "m3");
});

test("the lead changes only by compare-and-set on the epoch", () => {
  const match: MatchRecord = {
    id: "m",
    mode: "coop",
    seed: 1,
    players: [
      { peerId: "a", faction: "blue", paint: "desert", tankClass: "assault" },
      { peerId: "b", faction: "blue", paint: "desert", tankClass: "assault" },
      { peerId: "c", faction: "blue", paint: "desert", tankClass: "assault" },
    ],
    leader: "a",
    epoch: 1,
    gone: [],
  };
  const state: RoomState = { ibLobby: {}, ibMatch: { coop: match } };
  const claim = { mode: "coop", id: "m", epoch: 1, claim: true };
  assert.throws(() => leadRule(claim, "b", state, here("a", "b", "c"), "x"), /still here/);
  const peers: RoomPeer[] = [{ id: "a", name: "a", connected: false }, ...here("b", "c")];
  const won = leadRule(claim, "b", state, peers, "x").ibMatch!.coop!;
  assert.deepEqual([won.leader, won.epoch], ["b", 2]);
  const after: RoomState = { ibLobby: {}, ibMatch: { coop: won } };
  assert.throws(() => leadRule(claim, "c", after, peers, "x"), /already changed/, "the second claim of epoch 1 loses");
  assert.throws(() => leadRule({ ...claim, epoch: 2, claim: false }, "c", after, peers, "x"), /Only the leader/);
  const resigned = leadRule({ ...claim, epoch: 2, claim: false }, "b", after, peers, "x").ibMatch!.coop!;
  assert.deepEqual([resigned.leader, resigned.epoch], [null, 3]);

  const left = leaveRule({ mode: "coop", id: "m" }, "b", after, peers, "x").ibMatch!.coop!;
  assert.deepEqual([left.leader, left.epoch, left.gone], [null, 3, ["b"]], "a leader who leaves resigns");
  assert.throws(() => leadRule({ ...claim, epoch: 3 }, "b", { ibLobby: {}, ibMatch: { coop: left } }, peers, "x"), /Only a player/);
  assert.throws(() => endRule({ mode: "coop", id: "m" }, "c", after, peers, "x"), /Only the leader/);
  assert.equal(endRule({ mode: "coop", id: "m" }, "b", after, peers, "x").ibMatch!.coop, null);
});

// ---------------------------------------------------------------- MatchNet over FakeHub

/** A world small enough to check: every applied frame folds into a hash, history kept per tick. */
class CounterWorld {
  tick = 0;
  hash = 0;
  shots: Record<number, number> = {};
  own: number | null = null;
  over = false;
  builds = 0;
  readonly history = new Map<number, number>();

  build(match: MatchRecord, me: string): number[] {
    this.builds += 1;
    this.tick = 0;
    this.hash = match.seed;
    this.shots = {};
    this.history.clear();
    const ids = match.players.map((_, i) => 10 + i);
    const index = match.players.findIndex((p) => p.peerId === me);
    this.own = index >= 0 ? ids[index] : null;
    return ids;
  }

  apply(frame: LockstepFrame): void {
    assert.equal(frame.tick, this.tick + 1, "frames apply one after another");
    this.tick = frame.tick;
    for (const { unitId, input } of frame.inputs) {
      this.hash = (Math.imul(this.hash, 31) + unitId * 3 + (input.right ? 1 : 0) + (input.fireJustPressed ? 101 : 0)) >>> 0;
      if (input.fireJustPressed) this.shots[unitId] = (this.shots[unitId] ?? 0) + 1;
    }
    this.history.set(this.tick, this.hash);
  }

  save(): string {
    return JSON.stringify({ tick: this.tick, hash: this.hash, shots: this.shots });
  }

  restore(blob: string): boolean {
    const s = JSON.parse(blob) as { tick: number; hash: number; shots: Record<number, number> };
    this.tick = s.tick;
    this.hash = s.hash;
    this.shots = s.shots;
    this.history.set(this.tick, this.hash);
    return true;
  }
}

interface Client {
  id: string;
  peer: FakePeer;
  net: MatchNet;
  world: CounterWorld;
  hold: HumanInput;
  taps: number;
  status: NetStatus | null;
  timers: Array<{ at: number; fn: () => void }>;
  awake: boolean;
  abandoned: boolean;
}

const clock = { t: 0 };

function client(hub: FakeHub, id: string, name = id): Client {
  const peer = hub.join(id, name);
  const world = new CounterWorld();
  const c = { id, peer, world, hold: emptyHuman(), taps: 0, status: null, timers: [], awake: true, abandoned: false } as unknown as Client;
  c.net = new MatchNet(
    peer,
    {
      ownFrame: () => {
        if (world.own === null) return null;
        const fire = c.taps > 0;
        if (fire) c.taps -= 1;
        return { unitId: world.own, input: { ...c.hold, fireJustPressed: fire } };
      },
      onLobby: () => {},
      onBuild: (match) => world.build(match, id),
      onFrame: (frame) => world.apply(frame),
      onSnapshot: async (blob) => world.restore(blob),
      snapshot: () => Promise.resolve(world.save()),
      onStatus: (status) => {
        c.status = status;
      },
      isOver: () => world.over,
      onAbandon: () => {
        c.abandoned = true;
      },
    },
    { now: () => clock.t, schedule: (fn, ms) => c.timers.push({ at: clock.t + ms, fn }) },
  );
  return c;
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

async function run(hub: FakeHub, clients: Client[], rounds: number, each?: (round: number) => void): Promise<void> {
  for (let round = 0; round < rounds; round++) {
    each?.(round);
    clock.t += 1000 / 30;
    // Timers fire in hidden tabs too.
    for (const c of clients) {
      const due = c.timers.filter((timer) => timer.at <= clock.t);
      c.timers = c.timers.filter((timer) => timer.at > clock.t);
      for (const timer of due) timer.fn();
    }
    for (const c of clients) if (c.awake && c.peer.connected) c.net.pump(DT);
    hub.flush();
    await settle();
    hub.flush();
  }
}

async function startMatch(hub: FakeHub, clients: Client[], starter: Client, mode: "coop" | "ffa" = "coop"): Promise<void> {
  for (const c of clients) c.net.setLobby(entry(mode, true));
  hub.flush();
  await settle();
  const started = starter.net.start({ mode, seed: 4242, difficulty: "standard", weather: null });
  hub.flush();
  await started;
  await settle();
  hub.flush();
}

/** The worlds agree at every tick they both reached. */
function assertSameHistory(a: Client, b: Client): number {
  const shared = [...a.world.history.keys()].filter((t) => b.world.history.has(t));
  assert.ok(shared.length > 0, `${a.id} and ${b.id} share some ticks`);
  for (const t of shared) assert.equal(a.world.history.get(t), b.world.history.get(t), `tick ${t}: ${a.id} vs ${b.id}`);
  return Math.max(...shared);
}

test("the lobby shows names, and one start builds the same world everywhere", async () => {
  const hub = new FakeHub();
  const a = client(hub, "peer-a", "Ala");
  const b = client(hub, "peer-b", "Bartek");
  hub.flush();
  a.net.setLobby(entry("coop", false));
  b.net.setLobby(entry("coop", true));
  hub.flush();
  await settle();
  assert.deepEqual(a.net.lobbyView("coop").roster.map((r) => [r.name, r.ready, r.self]), [
    ["Ala", false, true],
    ["Bartek", true, false],
  ]);
  assert.equal(b.net.lobbyView("coop").canStart, false, "one ready player is not a match");
  const refused = b.net.start({ mode: "coop", seed: 1, difficulty: "standard", weather: null });
  hub.flush();
  await assert.rejects(refused, /two ready/);

  await startMatch(hub, [a, b], b);
  assert.equal(hub.state.ibMatch.coop?.leader, "peer-b");
  assert.ok(a.net.started && b.net.started);
  assert.equal(b.net.leading, true);
  assert.equal(a.world.builds, 1);
  assert.deepEqual(a.net.lobbyView("coop").roster, [], "players of a running match leave the lobby");

  b.hold = emptyHuman({ right: true });
  await run(hub, [a, b], 30);
  assert.ok(a.world.tick >= 25, `the guest followed (${a.world.tick})`);
  assertSameHistory(a, b);
});

test("frames converge under loss, and every tap lands exactly once", async () => {
  const hub = new FakeHub();
  const [a, b, c] = ["peer-a", "peer-b", "peer-c"].map((id) => client(hub, id));
  hub.flush();
  await startMatch(hub, [a, b, c], a);
  hub.lossEvery = 4;
  c.hold = emptyHuman({ right: true });
  await run(hub, [a, b, c], 150, (round) => {
    // Two taps between two leader ticks, then one more later.
    if (round === 10 || round === 40) b.taps += round === 10 ? 2 : 1;
    if (round === 70) a.taps += 1;
  });
  assert.ok(hub.droppedCount > 10, `the room lost messages (${hub.droppedCount})`);
  hub.lossEvery = 0;
  await run(hub, [a, b, c], 30);

  assertSameHistory(a, b);
  const last = assertSameHistory(a, c);
  assert.ok(last > 150, `everyone kept up (${last})`);
  assert.deepEqual(a.world.shots, { 10: 1, 11: 3 }, "three guest taps and one leader tap, none doubled");
  assert.deepEqual(c.world.shots, a.world.shots);
});

test("a dropped leader is replaced once the room has a host, and every world follows the new one", async () => {
  const hub = new FakeHub();
  const [a, b, c] = ["peer-a", "peer-b", "peer-c"].map((id) => client(hub, id));
  hub.flush();
  await startMatch(hub, [a, b, c], a);
  // The dropped leader was driving: its frames and the next leader's differ from the first tick.
  a.hold = emptyHuman({ right: true });
  b.hold = emptyHuman({ right: true });
  await run(hub, [a, b, c], 30);
  // peer-b hears nothing for a while, so peer-c is ahead of it when the lead moves.
  hub.deaf.add("peer-b");
  await run(hub, [a, b, c], 8);
  hub.deaf.clear();
  assert.ok(c.world.tick > b.world.tick + 4, "peer-c is ahead");

  // peer-a was the platform host as well: until its grace runs out no command settles.
  hub.disconnect("peer-a");
  await run(hub, [b, c], 60);
  assert.equal(hub.state.ibMatch.coop?.leader, "peer-a");
  assert.equal(b.status, "leaderless");

  hub.remove("peer-a");
  await run(hub, [b, c], 60);
  const match = hub.state.ibMatch.coop!;
  assert.equal(match.leader, "peer-b", "the lowest id with a world claims first");
  assert.equal(match.epoch, 2);
  assert.equal(b.net.leading, true);
  assert.equal(c.status, "live");
  const before = b.world.tick;
  await run(hub, [b, c], 30);
  assert.ok(b.world.tick > before + 20, "the new leader steps on");
  assert.ok(assertSameHistory(b, c) > before, "the follower adopted the new leader's world");
});

test("a player who reloads gets the world back from a snapshot", async () => {
  const hub = new FakeHub();
  const a = client(hub, "peer-a");
  const b = client(hub, "peer-b");
  hub.flush();
  await startMatch(hub, [a, b], a);
  a.hold = emptyHuman({ right: true });
  await run(hub, [a, b], 40);

  hub.disconnect("peer-b");
  await run(hub, [a], 5);
  const back = client(hub, "peer-b");
  assert.equal(back.net.started, true, "the record brings the reloaded player straight back");
  await run(hub, [a, back], 40);
  assert.equal(back.status, "live");
  assert.equal(back.world.builds, 1);
  assert.ok(assertSameHistory(a, back) > 60);
});

test("a leader that reloads hands the lead to a player with a world", async () => {
  const hub = new FakeHub();
  const a = client(hub, "peer-a");
  const b = client(hub, "peer-b");
  hub.flush();
  await startMatch(hub, [a, b], a);
  await run(hub, [a, b], 30);

  hub.disconnect("peer-a");
  const back = client(hub, "peer-a");
  await run(hub, [back, b], 60);
  const match = hub.state.ibMatch.coop!;
  assert.equal(match.leader, "peer-b");
  assert.ok(match.epoch >= 3, "a resign, then a claim");
  assert.equal(back.net.leading, false);
  assert.equal(back.status, "live");
  assertSameHistory(back, b);
});

test("a reloaded leader whose hand-over bounces tries again until the room takes it", async () => {
  const hub = new FakeHub();
  const a = client(hub, "peer-a");
  const b = client(hub, "peer-b");
  hub.flush();
  await startMatch(hub, [a, b], b);
  await run(hub, [a, b], 20);

  hub.disconnect("peer-b");
  hub.bounce.set("peer-b", 2);
  const back = client(hub, "peer-b");
  await run(hub, [a, back], 90);
  assert.equal(hub.bounce.get("peer-b"), 0, "both bounces were spent");
  assert.equal(hub.state.ibMatch.coop?.leader, "peer-a");
  assert.equal(back.status, "live");
  assertSameHistory(a, back);
});

test("coming back to a match nobody can hand over returns to the lobby, and the room starts afresh", async () => {
  const hub = new FakeHub();
  const a = client(hub, "peer-a");
  const b = client(hub, "peer-b");
  hub.flush();
  await startMatch(hub, [a, b], a);
  await run(hub, [a, b], 20);

  hub.disconnect("peer-b");
  hub.disconnect("peer-a");
  const back = client(hub, "peer-a");
  assert.equal(back.net.started, true, "the record brings it back first");
  await run(hub, [back], 3);
  assert.equal(back.abandoned, true);
  assert.equal(back.net.started, false);
  assert.equal(back.net.lobbyView("coop").running, null, "a match nobody can play blocks nothing");

  const c = client(hub, "peer-c");
  hub.flush();
  await startMatch(hub, [back, c], back);
  assert.deepEqual(hub.state.ibMatch.coop?.players.map((p) => p.peerId), ["peer-a", "peer-c"]);
  await run(hub, [back, c], 20);
  assertSameHistory(back, c);
});

test("a hidden leader hands over and comes back as a player", async () => {
  const hub = new FakeHub();
  const a = client(hub, "peer-a");
  const b = client(hub, "peer-b");
  hub.flush();
  await startMatch(hub, [a, b], a);
  await run(hub, [a, b], 20);

  a.net.setVisible(false);
  a.awake = false;
  // 1.5 s hidden before the hand-over, then peer-b's turn to claim (second in id order).
  await run(hub, [a, b], 120);
  assert.equal(hub.state.ibMatch.coop?.leader, "peer-b");
  assert.equal(b.net.leading, true);

  a.net.setVisible(true);
  a.awake = true;
  await run(hub, [a, b], 40);
  assert.equal(a.net.leading, false);
  assert.equal(a.status, "live");
  assert.ok(assertSameHistory(a, b) > 40);
});

test("the leader closes a finished match; the results stay on screen and the lobby opens", async () => {
  const hub = new FakeHub();
  const a = client(hub, "peer-a");
  const b = client(hub, "peer-b");
  hub.flush();
  await startMatch(hub, [a, b], b);
  await run(hub, [a, b], 10);
  a.world.over = true;
  b.world.over = true;
  await run(hub, [a, b], 5);
  assert.equal(hub.state.ibMatch.coop, null);
  assert.ok(a.net.started && b.net.started, "each player leaves the results when they choose");
  assert.equal(a.net.lobbyView("coop").running, null);
  a.net.leave();
  assert.equal(a.net.started, false);
});

// ---------------------------------------------------------------- snapshot

test("a snapshot roundtrip rebuilds the identical engine state", async () => {
  const engine = new GameEngine({ seed: 77 });
  engine.loadArena();
  const id = engine.addCoopTank("red");
  engine.focusedUnitId = id;
  engine.humanInputs.set(id, emptyHuman({ right: true, aimActive: true, aimX: 500, aimY: 250 }));
  for (let i = 0; i < 20; i++) engine.step(DT, createEmptyInput());

  const packed = await packSnapshot(engine);
  const fresh = new GameEngine({ seed: 1 });
  const ok = await unpackSnapshot(fresh, packed);
  assert.equal(ok, true);
  assert.equal(fingerprint(fresh), fingerprint(engine));
});
