import test from "node:test";
import assert from "node:assert/strict";

import { GameEngine, createEmptyInput } from "../game/engine.ts";
import type { HumanInput } from "../game/types.ts";
import type { LockstepFrame } from "./transport.ts";
import { MatchNet, FRAME_DT } from "./match.ts";
import { packSnapshot, unpackSnapshot } from "./snapshot.ts";
import { FakeBus } from "./transport.ts";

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

test("the lobby roster converges over a fake bus and the lowest id hosts", () => {
  const bus = new FakeBus();
  const a = bus.createPeer("peer-a");
  const b = bus.createPeer("peer-b");
  const rosters = new Map<string, string>();

  for (const transport of [a, b]) {
    const net = new MatchNet(transport, {
      ownFrame: () => null,
      onLobby: (players) => {
        rosters.set(transport.peerId, players.map((p) => p.peerId).sort().join(","));
      },
      onStart: () => {},
      onFrame: () => {},
      onSnapshot: () => {},
      hostSnapshot: async () => "",
    });
    net.join("ffa", { faction: transport.peerId === "peer-a" ? "blue" : "red", paint: "desert", tankClass: "assault" });
  }

  assert.equal(rosters.get("peer-a"), "peer-a,peer-b");
  assert.equal(rosters.get("peer-b"), "peer-a,peer-b");
});

test("lockstep frames converge on both peers even with dropped sends", () => {
  const bus = new FakeBus();
  bus.lossEvery = 5; // drop every fifth send: the phase rotates across kinds
  const host = bus.createPeer("peer-a");
  const guest = bus.createPeer("peer-b");

  const hostEngine = new GameEngine({ seed: 4242 });
  hostEngine.loadArena();
  const hostUnit = hostEngine.addCoopTank("blue");

  const guestEngine = new GameEngine({ seed: 4242 });
  guestEngine.loadArena();
  const guestUnit = guestEngine.addCoopTank("red");

  const applied: LockstepFrame[] = [];
  const hostNet = new MatchNet(host, {
    ownFrame: () => ({
      unitId: hostUnit,
      input: emptyHuman({ right: true, aimActive: true, aimX: 400, aimY: 300 }),
    }),
    onLobby: () => {},
    onStart: () => {},
    onFrame: () => {},
    onSnapshot: () => {},
    hostSnapshot: async () => "",
  });
  const guestNet = new MatchNet(guest, {
    ownFrame: () => ({
      unitId: guestUnit,
      input: emptyHuman({ left: true, aimActive: true, aimX: 100, aimY: 200 }),
    }),
    onLobby: () => {},
    onStart: () => {},
    onFrame: (frame) => {
      applied.push(frame);
      for (const item of frame.inputs) {
        if (item.unitId === guestUnit) guestEngine.humanInputs.set(guestUnit, item.input);
      }
      guestEngine.step(frame.dt, createEmptyInput());
    },
    onSnapshot: () => {},
    hostSnapshot: async () => "",
  });

  guestNet.join("ffa", { faction: "red", paint: "arctic", tankClass: "assault" });
  hostEngine.focusedUnitId = hostUnit;
  guestEngine.focusedUnitId = guestUnit;
  const hostSpawnX = hostEngine.units.find((u) => u.id === hostUnit)!.x;
  const guestSpawnX = guestEngine.units.find((u) => u.id === guestUnit)!.x;

  const start = {
    mode: "ffa" as const,
    seed: 4242,
    players: [
      { peerId: "peer-a", faction: "blue" as const, unitId: hostUnit, paint: "desert" as const, tankClass: "assault" as const },
      { peerId: "peer-b", faction: "red" as const, unitId: guestUnit, paint: "arctic" as const, tankClass: "assault" as const },
    ],
  };
  hostNet.hostStart(start);

  for (let i = 0; i < 30; i++) {
    hostNet.pump(FRAME_DT);
    hostEngine.humanInputs.set(
      hostUnit,
      emptyHuman({ right: true, aimActive: true, aimX: 400, aimY: 300 }),
    );
    hostEngine.step(FRAME_DT, createEmptyInput());
    guestNet.pump(FRAME_DT);
  }

  assert.ok(applied.length >= 15, `guest applied ${applied.length} frames despite drops`);
  assert.equal(bus.droppedCount > 0, true, "the bus actually dropped sends");
  const hostUnitState = hostEngine.units.find((u) => u.id === hostUnit);
  const guestUnitState = guestEngine.units.find((u) => u.id === guestUnit);
  assert.ok(hostUnitState && guestUnitState);
  assert.ok(hostUnitState.x > hostSpawnX + 8, "host tank drove under its own frame");
  assert.ok(guestUnitState.x < guestSpawnX - 8, "guest tank drove under the host frame");
});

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
