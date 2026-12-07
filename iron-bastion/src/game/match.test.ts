import test from "node:test";
import assert from "node:assert/strict";

import { BATTLE_TEXTS } from "./battleText.ts";
import { createEmptyInput, GameEngine } from "./engine.ts";
import { buildArena } from "./maps.ts";
import { ALL_FACTIONS, TILE_SIZE, TileType, type HumanInput } from "./types.ts";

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

/** A tiny state fingerprint: positions, angles, scores and the rng cursor. */
function fingerprint(engine: GameEngine): string {
  const units = engine.units
    .map((u) => `${u.id}:${u.x.toFixed(3)}:${u.y.toFixed(3)}:${u.turretAngle.toFixed(3)}`)
    .join("|");
  return `${engine.simTime.toFixed(4)}|${units}|${JSON.stringify(engine.factionScores)}`;
}

test("the arena builds a symmetric 48x32 field with four HQs and no POI or garrison", () => {
  const parsed = buildArena();
  assert.equal(parsed.cols, 48);
  assert.equal(parsed.rows, 32);
  assert.equal(parsed.tiles.length, 48 * 32);
  assert.equal(parsed.pois.length, 0);
  assert.equal(parsed.initialUnits.length, 0);
  for (const f of ALL_FACTIONS) {
    assert.ok(parsed.bases[f]);
    assert.equal(parsed.bases[f].turretSpots.length, 4);
  }
  // 180° symmetry: every brick/steel/forest tile has its rotated twin.
  const solid: string[] = [];
  for (let r = 0; r < 32; r++) {
    for (let c = 0; c < 48; c++) {
      const t = parsed.tiles[r * 48 + c].type;
      if (t === TileType.Brick || t === TileType.Steel || t === TileType.Forest) {
        solid.push(`${c},${r}`);
        const mirror = parsed.tiles[(31 - r) * 48 + (47 - c)].type;
        assert.equal(mirror, t, `mirror of ${c},${r}`);
      }
    }
  }
  assert.ok(solid.length > 20);
});

test("loadArena opens the ffa match: unshielded HQs, empty player, arena grid", () => {
  const engine = new GameEngine({ seed: 7 });
  engine.loadArena();
  assert.equal(engine.mode, "ffa");
  assert.equal(engine.gridCols, 48);
  assert.equal(engine.gridRows, 32);
  assert.equal(engine.phase, "playing");
  for (const f of ALL_FACTIONS) assert.equal(engine.bases[f].shielded, false);
  assert.equal(engine.player.hp, 0);
  assert.equal(engine.units.length, 0);
  assert.equal(engine.bannerText, BATTLE_TEXTS.pl.ffaBanner);
});

test("human input drives a tank: movement, aim, buffered fire and dash all land", () => {
  const engine = new GameEngine({ seed: 11 });
  engine.loadArena();
  const id = engine.addCoopTank("red");
  const unit = engine.units.find((u) => u.id === id);
  assert.ok(unit);
  engine.focusedUnitId = id;
  engine.humanInputs.set(id, emptyHuman({ left: true, aimActive: true, aimX: unit.x - 400, aimY: unit.y }));

  const startX = unit.x;
  for (let i = 0; i < 30; i++) engine.step(DT, createEmptyInput());
  assert.ok(unit.x < startX - 8, "tank drove into the arena interior");
  assert.ok(Math.abs(unit.turretAngle - Math.PI) < 0.6, "turret followed the aim");

  unit.fireCooldown = 0;
  const frame = engine.humanInputs.get(id);
  assert.ok(frame);
  frame.fireJustPressed = true;
  frame.aimActive = true;
  engine.step(DT, createEmptyInput());
  assert.ok(engine.projectiles.length > 0, "buffered fire spawns a projectile");

  frame.dashJustPressed = true;
  engine.step(DT, createEmptyInput());
  assert.ok(unit.dashTimer > 0 && unit.dashCooldown > 0, "dash engaged with cooldown");

  frame.sonarJustPressed = true;
  engine.step(DT, createEmptyInput());
  assert.ok(unit.sonarCooldown > 0, "sonar pulse armed its cooldown");
});

test("lockstep determinism: identical frames produce identical state", () => {
  const run = () => {
    const engine = new GameEngine({ seed: 99 });
    engine.loadArena();
    const a = engine.addCoopTank("blue");
    const b = engine.addCoopTank("red");
    const frames: HumanInput[] = [];
    for (let i = 0; i < 60; i++) {
      frames.push(
        emptyHuman({
          right: i % 7 < 3,
          down: i % 5 < 2,
          fireHeld: i % 4 === 0,
          aimActive: true,
          aimX: 384 + i,
          aimY: 256,
        }),
      );
    }
    for (let i = 0; i < 60; i++) {
      engine.humanInputs.set(a, frames[i]);
      engine.humanInputs.set(b, emptyHuman({ left: i % 3 === 0, aimActive: true, aimX: 100, aimY: 400 }));
      engine.step(DT, createEmptyInput());
    }
    return fingerprint(engine);
  };
  assert.equal(run(), run());
});

test("kills credit the killing faction in the multiplayer scores", () => {
  const engine = new GameEngine({ seed: 5 });
  engine.loadArena();
  const hunter = engine.addCoopTank("red");
  const prey = engine.addCoopTank("blue");
  const hunterUnit = engine.units.find((u) => u.id === hunter);
  const preyUnit = engine.units.find((u) => u.id === prey);
  assert.ok(hunterUnit && preyUnit);
  preyUnit.x = hunterUnit.x + 24;
  preyUnit.y = hunterUnit.y;
  preyUnit.hp = 1;
  preyUnit.fireCooldown = 999; // keep the pinned prey from shooting back
  engine.humanInputs.set(hunter, emptyHuman({ aimActive: true, aimX: preyUnit.x, aimY: preyUnit.y }));
  hunterUnit.fireCooldown = 0;
  const frame = engine.humanInputs.get(hunter);
  assert.ok(frame);
  // Pin the prey and let the turret converge before pulling the trigger.
  const pin = (): void => {
    preyUnit.x = hunterUnit.x + 24;
    preyUnit.y = hunterUnit.y;
    frame.aimX = preyUnit.x;
    frame.aimY = preyUnit.y;
  };
  for (let i = 0; i < 8; i++) {
    pin();
    engine.step(DT, createEmptyInput());
  }
  frame.fireJustPressed = true;
  for (let i = 0; i < 14 && preyUnit.aiState !== "ko"; i++) {
    pin();
    engine.step(DT, createEmptyInput());
  }
  assert.equal(preyUnit.aiState, "ko");
  assert.ok(engine.factionScores.red > 0, "red scored the kill");
  assert.equal(engine.factionScores.blue, 0);
});

test("ffa ends in victory once three HQs fall", () => {
  const engine = new GameEngine({ seed: 3 });
  engine.loadArena();
  for (const f of ["red", "green", "violet"] as const) engine.bases[f].destroyed = true;
  for (let i = 0; i < 90; i++) engine.step(DT, createEmptyInput());
  assert.equal(engine.phase, "victory");
});

test("shells die at their range instead of flying the whole map", () => {
  const engine = new GameEngine({ seed: 21 });
  engine.loadArena();
  const id = engine.addCoopTank("blue");
  const unit = engine.units.find((u) => u.id === id);
  assert.ok(unit);
  // Down the empty road lane so nothing intercepts the round early.
  unit.x = 10 * TILE_SIZE;
  unit.y = 15.5 * TILE_SIZE;
  unit.turretAngle = 0;
  unit.fireCooldown = 0;
  const frame = emptyHuman({ aimActive: true, aimX: unit.x + 400, aimY: unit.y, fireJustPressed: true });
  engine.humanInputs.set(id, frame);
  engine.step(DT, createEmptyInput());
  assert.ok(engine.projectiles.length > 0, "the shot left the barrel");
  const proj = engine.projectiles[0];
  const startX = proj.x;
  const totalLife = proj.life;
  assert.ok(totalLife > 0.3 && totalLife < 2.0, `life bounded: ${totalLife}`);

  for (let i = 0; i < Math.ceil((totalLife / 2) / DT); i++) {
    frame.fireJustPressed = false;
    engine.step(DT, createEmptyInput());
  }
  assert.equal(engine.projectiles.length, 1, "still in flight at half life");
  assert.ok(proj.x - startX < totalLife * 300, "travel bounded by life × speed");

  for (let i = 0; i < Math.ceil((totalLife / 2) / DT) + 3; i++) engine.step(DT, createEmptyInput());
  assert.equal(engine.projectiles.length, 0, "the shell expired at its range");
});
