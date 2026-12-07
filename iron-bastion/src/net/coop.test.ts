import test from "node:test";
import assert from "node:assert/strict";

import { GameEngine, createEmptyInput } from "../game/engine.ts";
import { TILE_SIZE, TileType, type DockOrder, type HumanInput } from "../game/types.ts";
import { MatchNet, FRAME_DT } from "./match.ts";
import { packSnapshot, unpackSnapshot } from "./snapshot.ts";
import { FakeBus, type LockstepFrame, type MatchStart } from "./transport.ts";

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

/** Everything the lockstep has to keep equal, crews and purses included. */
function worldState(engine: GameEngine): string {
  return JSON.stringify({
    t: engine.simTime.toFixed(6),
    rng: engine.rngCursor(),
    next: engine.entityCursor(),
    scrap: engine.scrap,
    rival: engine.rivalScrap,
    blueprints: engine.blueprints,
    drops: engine.partDrops.map((d) => [d.id, d.part, d.x, d.y]),
    fires: engine.burningTiles,
    shells: engine.projectiles.map((p) => [p.id, p.x, p.y, p.faction, p.byHuman ?? false]),
    units: engine.units.map((u) => [u.id, u.faction, u.x, u.y, u.hp, u.maxHp, u.speed, u.aiState, u.crew ?? null]),
    scores: engine.factionScores,
  });
}

const START: MatchStart = {
  mode: "coop",
  seed: 0x2468ac,
  difficulty: "standard",
  weather: "clear",
  players: [
    { peerId: "peer-a", faction: "blue", unitId: 0, paint: "desert", tankClass: "assault" },
    { peerId: "peer-b", faction: "blue", unitId: 0, paint: "arctic", tankClass: "assault" },
  ],
};

test("a match builds the same world on every peer, whatever each engine did before", () => {
  const ffa: MatchStart = {
    ...START,
    mode: "ffa",
    players: [
      { peerId: "peer-a", faction: "red", unitId: 0, paint: "desert", tankClass: "assault" },
      { peerId: "peer-b", faction: "green", unitId: 0, paint: "arctic", tankClass: "assault" },
    ],
  };
  for (const start of [START, ffa]) {
    const used = new GameEngine({ seed: 3 });
    used.startNewGame("veteran", 2, "heavy");
    used.scrap = 900;
    // A solo run that bought a gun must not leak its workshop into the match.
    assert.equal(used.dockCommand({ kind: "mount", slot: "gun", part: "gun_40" }).ok, true);
    for (let i = 0; i < 90; i++) used.step(FRAME_DT, createEmptyInput());
    const fresh = new GameEngine({ seed: 999 });

    const a = used.buildMatch(start);
    const b = fresh.buildMatch(start);
    assert.deepEqual(a, b, `${start.mode}: both peers hand out the same unit ids`);
    assert.equal(worldState(used), worldState(fresh));
    assert.equal(used.workshop.loadout.gun, "gun_57", "the solo workshop stays out of the match");
    assert.equal(fresh.scrapOf(start.players[0].faction), 80);

    used.focusedUnitId = a[0];
    fresh.focusedUnitId = b[1];
    for (let i = 0; i < 100; i++) {
      const frame = [
        { unitId: a[0], input: emptyHuman({ right: i < 50, down: i >= 50, fireHeld: i % 9 === 0, aimActive: true, aimX: 600, aimY: 400 }) },
        { unitId: a[1], input: emptyHuman({ left: true, dashJustPressed: i === 30, sonarJustPressed: i === 60 }) },
      ];
      used.applyFrameInputs(frame);
      used.step(FRAME_DT, createEmptyInput());
      fresh.applyFrameInputs(frame);
      fresh.step(FRAME_DT, createEmptyInput());
    }
    assert.equal(worldState(used), worldState(fresh), `${start.mode}: 100 frames later, still one world`);
  }
});

test("rival crews pay their own purse, respawn with their parts and retire with their HQ", () => {
  const engine = new GameEngine({ seed: 31 });
  const [redId, greenId] = engine.buildMatch({
    mode: "ffa",
    seed: 77,
    players: [
      { faction: "red", peerId: "a" },
      { faction: "green", peerId: "b" },
    ],
  });
  const red = engine.units.find((u) => u.id === redId)!;
  const green = engine.units.find((u) => u.id === greenId)!;
  engine.rivalScrap.green = 500;
  engine.applyFrameInputs([
    { unitId: greenId, input: emptyHuman({ dock: { seq: 1, cmd: { kind: "mount", slot: "armor", part: "armor_plates" } } }) },
  ]);
  assert.equal(green.crew?.workshop.loadout.armor, "armor_plates");
  assert.equal(engine.rivalScrap.green, 500 - 110, "green paid from its own purse");

  const redPurse = engine.rivalScrap.red;
  engine.damageUnit(green, 99, 1, 0, false, "red", true);
  assert.equal(green.aiState, "ko");
  assert.equal(engine.rivalScrap.red, redPurse + 45, "the red crew's kill pays the red purse");

  for (let i = 0; i < 30 * 3; i++) engine.step(FRAME_DT, createEmptyInput());
  assert.equal(green.aiState, "ko", "still waiting for a new hull");
  assert.ok(engine.crewRespawnIn(green) > 0);
  for (let i = 0; i < 30 * 2; i++) engine.step(FRAME_DT, createEmptyInput());
  assert.notEqual(green.aiState, "ko", "back after four seconds");
  assert.equal(green.hp, green.maxHp);
  assert.equal(green.crew?.workshop.loadout.armor, "armor_plates", "the workshop survives the knockout");
  assert.ok(engine.isUnitInOwnBase(green), "it rolls out of its own HQ");

  // A red crew's 120 mm round falls on the green HQ: it takes the blueprint, not the 150.
  const hq = engine.bases.green;
  const hpBefore = hq.hp;
  engine.mortars.push({ id: 90010, faction: "red", x: hq.x, y: hq.y, radius: 24, timer: 0.01, maxTimer: 0.01, byHuman: true, damage: 2 });
  engine.mortars.push({ id: 90011, faction: "violet", x: hq.x, y: hq.y, radius: 24, timer: 0.01, maxTimer: 0.01, damage: 2 });
  engine.hitstopTimer = 0;
  engine.step(FRAME_DT, createEmptyInput());
  assert.equal(hq.hp, hpBefore - 2, "the human round hits the HQ, the AI mortar does not");
  const purse = engine.rivalScrap.red;
  engine.damageBase(hq, 999, false, 0, "red");
  assert.equal(hq.destroyed, true);
  assert.deepEqual(engine.blueprints.red, ["green"], "the red side takes the green blueprint");
  assert.equal(engine.rivalScrap.red, purse, "a trophy instead of scrap");

  assert.ok(green.invulnTimer > 0, "a fresh hull starts under spawn protection");
  engine.damageUnit(green, 99, 1, 0, false, "red", true);
  assert.notEqual(green.aiState, "ko", "the protection holds");
  for (let i = 0; i < 30 * 2; i++) engine.step(FRAME_DT, createEmptyInput());
  engine.damageUnit(green, 99, 1, 0, false, "red", true);
  assert.equal(green.aiState, "ko");
  for (let i = 0; i < 30 * 5; i++) engine.step(FRAME_DT, createEmptyInput());
  assert.equal(engine.units.some((u) => u.id === greenId), false, "no HQ, no new hull");
  assert.ok(red.hp > 0);
});

test("a human crew's shell on an enemy turret pays its side 60", () => {
  const engine = new GameEngine({ seed: 41 });
  engine.buildMatch(START);
  const turret = engine.turrets.find((t) => t.faction !== "blue" && !t.destroyed);
  assert.ok(turret);
  const before = engine.scrap;
  engine.damageTurret(turret, 99, false, 0, true, "blue");
  assert.equal(turret.destroyed, true);
  assert.equal(engine.scrap, before + 60);
});

test("two peers on the same frames stay identical through dock orders, resends, refusals and pickups", () => {
  const bus = new FakeBus();
  const hostEngine = new GameEngine({ seed: 11 });
  hostEngine.startNewGame("standard", 0, "assault");
  for (let i = 0; i < 40; i++) hostEngine.step(FRAME_DT, createEmptyInput());
  const guestEngine = new GameEngine({ seed: 12 });

  const ids = hostEngine.buildMatch(START);
  const start: MatchStart = {
    ...START,
    players: START.players.map((p, i) => ({ ...p, unitId: ids[i] })),
  };
  const [hostUnit, guestUnit] = ids;
  let tick = 0;

  // The host parks in its dock: a purchase, the same order resent, then a free swap back.
  const hostOrder = (): DockOrder | undefined => {
    if (tick < 12) return { seq: 1, cmd: { kind: "mount", slot: "gun", part: "gun_40" } };
    if (tick < 30) return { seq: 2, cmd: { kind: "mount", slot: "gun", part: "gun_57" } };
    return undefined;
  };
  // The guest drives off, then asks for the same purchase from the field.
  const guestOrder = (): DockOrder | undefined =>
    tick >= 70 && tick < 80 ? { seq: 1, cmd: { kind: "mount", slot: "gun", part: "gun_40" } } : undefined;

  const applyTo = (engine: GameEngine) => (frame: LockstepFrame) => {
    engine.applyFrameInputs(frame.inputs);
    engine.step(frame.dt, createEmptyInput());
  };
  const hostNet = new MatchNet(bus.createPeer("peer-a"), {
    ownFrame: () => ({ unitId: hostUnit, input: emptyHuman({ dock: hostOrder() }) }),
    onLobby: () => {},
    onStart: () => {},
    onFrame: applyTo(hostEngine),
    onSnapshot: () => {},
    hostSnapshot: async () => "",
  });
  const guestNet = new MatchNet(bus.createPeer("peer-b"), {
    ownFrame: () => ({
      unitId: guestUnit,
      input: emptyHuman({
        right: tick > 4 && tick < 60,
        fireJustPressed: tick === 20,
        aimActive: true,
        aimX: 900,
        aimY: 300,
        dock: guestOrder(),
      }),
    }),
    onLobby: () => {},
    onStart: (s) => {
      assert.deepEqual(guestEngine.buildMatch(s), ids);
    },
    onFrame: applyTo(guestEngine),
    onSnapshot: () => {},
    hostSnapshot: async () => "",
  });
  guestNet.join("coop", { faction: "blue", paint: "arctic", tankClass: "assault" });
  hostEngine.focusedUnitId = hostUnit;
  guestEngine.focusedUnitId = guestUnit;
  hostEngine.scrap = 400;
  hostNet.hostStart(start);
  guestEngine.scrap = 400;

  for (tick = 0; tick < 120; tick++) {
    if (tick === 90) {
      // A wreck part lands under the host tank on both peers alike.
      for (const engine of [hostEngine, guestEngine]) {
        const u = engine.units.find((x) => x.id === hostUnit)!;
        engine.partDrops.push({ id: 90001, part: "gun_twin37", x: u.x, y: u.y, life: 30, bobPhase: 0 });
      }
    }
    guestNet.pump(FRAME_DT);
    hostNet.pump(FRAME_DT);
  }

  assert.equal(worldState(guestEngine), worldState(hostEngine), "the peers never drifted");

  const hostCrew = hostEngine.units.find((u) => u.id === hostUnit)!.crew!;
  const guestCrew = hostEngine.units.find((u) => u.id === guestUnit)!.crew!;
  assert.equal(hostCrew.dockSeq, 2);
  assert.equal(hostCrew.workshop.loadout.gun, "gun_57", "the swap back from storage landed");
  assert.deepEqual(hostCrew.workshop.storage, ["gun_40", "gun_twin37"]);
  assert.equal(hostEngine.scrap, 400 - 120, "the resent purchase was paid once, the swap back was free");
  assert.equal(guestCrew.dockSeq, 1, "a refused order is still spent");
  assert.equal(guestCrew.workshop.loadout.gun, "gun_57", "nothing changes outside the dock");
});

test("a v2 snapshot restores crews and purses, and both worlds step on as one", async () => {
  const engine = new GameEngine({ seed: 21 });
  const [a, b] = engine.buildMatch(START);
  engine.scrap = 300;
  engine.applyFrameInputs([
    { unitId: a, input: emptyHuman({ dock: { seq: 1, cmd: { kind: "mount", slot: "armor", part: "armor_plates" } } }) },
    { unitId: b, input: emptyHuman({ right: true, fireHeld: true, aimActive: true, aimX: 800, aimY: 200 }) },
  ]);
  for (let i = 0; i < 15; i++) engine.step(FRAME_DT, createEmptyInput());

  const fresh = new GameEngine({ seed: 1 });
  assert.equal(await unpackSnapshot(fresh, await packSnapshot(engine)), true);
  assert.equal(worldState(fresh), worldState(engine));
  assert.equal(fresh.units.find((u) => u.id === a)?.crew?.workshop.loadout.armor, "armor_plates");

  const frames = [
    { unitId: a, input: emptyHuman({ left: true, fireHeld: true, aimActive: true, aimX: 0, aimY: 400 }) },
    { unitId: b, input: emptyHuman({ down: true, dashJustPressed: true }) },
  ];
  for (let i = 0; i < 45; i++) {
    for (const world of [engine, fresh]) {
      world.applyFrameInputs(i === 0 ? frames : frames.map((f) => ({ ...f, input: { ...f.input, dashJustPressed: false } })));
      world.step(FRAME_DT, createEmptyInput());
    }
  }
  assert.equal(worldState(fresh), worldState(engine));
});

test("the host keeps a peer's tap that lands between its ticks, once", () => {
  const bus = new FakeBus();
  const frames: LockstepFrame[] = [];
  let guestTap = false;
  const hostNet = new MatchNet(bus.createPeer("peer-a"), {
    ownFrame: () => null,
    onLobby: () => {},
    onStart: () => {},
    onFrame: (frame) => frames.push(frame),
    onSnapshot: () => {},
    hostSnapshot: async () => "",
  });
  const guestNet = new MatchNet(bus.createPeer("peer-b"), {
    ownFrame: () => ({ unitId: 7, input: emptyHuman({ fireJustPressed: guestTap }) }),
    onLobby: () => {},
    onStart: () => {},
    onFrame: () => {},
    onSnapshot: () => {},
    hostSnapshot: async () => "",
  });
  guestNet.join("coop", { faction: "blue", paint: "desert", tankClass: "assault" });
  hostNet.hostStart({ ...START, players: [] });

  // Two guest inputs between host ticks: the tap in the first must survive the second.
  guestTap = true;
  guestNet.pump(FRAME_DT);
  guestTap = false;
  guestNet.pump(FRAME_DT);
  for (let i = 0; i < 3; i++) hostNet.pump(FRAME_DT);

  assert.equal(frames.length, 3, "the host runs every frame it sends");
  const taps = frames.map((f) => f.inputs.find((x) => x.unitId === 7)?.input.fireJustPressed ?? false);
  assert.deepEqual(taps, [true, false, false]);
});

test("a loud turbine draws turret fire from ten tiles, and the shell carries that far", () => {
  const run = (loud: boolean): number => {
    const engine = new GameEngine({ seed: 8 });
    engine.startNewGame("standard", 0, "assault");
    engine.units = [];
    engine.projectiles = [];
    engine.mortars = [];
    const turret = engine.turrets.find((t) => t.faction !== "blue" && !t.destroyed);
    assert.ok(turret);
    engine.turrets = [turret];
    for (const cell of engine.tiles) {
      cell.type = TileType.Empty;
      cell.hp = 0;
    }
    if (loud) {
      engine.scrap = 0;
      engine.workshop = { ...engine.workshop, storage: ["drive_turbine"] };
      assert.equal(engine.dockCommand({ kind: "mount", slot: "drive", part: "drive_turbine" }).ok, true);
    }
    const side = turret.x > (engine.gridCols * TILE_SIZE) / 2 ? -1 : 1;
    const hp = engine.player.hp;
    for (let i = 0; i < 6 * 60; i++) {
      // Only the turret and the player: no tank spawns join in.
      engine.units = [];
      engine.player.x = turret.x + side * 10 * TILE_SIZE;
      engine.player.y = turret.y;
      engine.step(1 / 60, createEmptyInput());
    }
    return hp - engine.player.hp;
  };
  assert.equal(run(false), 0, "a quiet tank at ten tiles stays out of reach");
  assert.ok(run(true) > 0, "the turbine is heard and the shell lands");
});
