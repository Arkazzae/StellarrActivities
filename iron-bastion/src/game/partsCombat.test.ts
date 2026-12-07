import test from 'node:test';
import assert from 'node:assert/strict';

import { createEmptyInput, GameEngine } from './engine.ts';
import { tileCenter } from './maps.ts';
import { ERA_COOLDOWN_SEC, type PartId } from './parts.ts';
import { TILE_SIZE, TileType, type UnitTank } from './types.ts';

/** A fresh solo run parked in the Blue HQ dock, with no one else on the map. */
function quietRun(seed: number): GameEngine {
  const engine = new GameEngine({ seed });
  engine.startNewGame('standard', 0, 'assault');
  engine.units = [];
  engine.turrets = [];
  engine.projectiles = [];
  engine.mortars = [];
  engine.scrap = 2000;
  return engine;
}

/** Puts parts straight into storage, as if picked up from wrecks. */
function stash(engine: GameEngine, ...parts: PartId[]): void {
  engine.workshop = { ...engine.workshop, storage: [...engine.workshop.storage, ...parts] };
}

type UnitFactory = {
  createUnit(faction: 'red', x: number, y: number, archetype: UnitTank['archetype'], isDropper: boolean): UnitTank;
};

function enemyAt(engine: GameEngine, x: number, y: number, archetype: UnitTank['archetype'] = 'scout'): UnitTank {
  const u = (engine as unknown as UnitFactory).createUnit('red', x, y, archetype, false);
  engine.units.push(u);
  u.hp = 10;
  u.maxHp = 10;
  return u;
}

test('wrecks leave parts by archetype and driving over one stores it', () => {
  const engine = quietRun(31);
  for (let i = 0; i < 40; i++) {
    const u = enemyAt(engine, engine.player.x + 200, engine.player.y, 'mortar');
    engine.damageUnit(u, 99, 1, 0, true, 'blue');
  }
  assert.ok(engine.partDrops.length > 0, 'one in four kills drops a part');
  for (const d of engine.partDrops) {
    assert.ok(d.part === 'gun_mortar120' || d.part === 'ammo_thermite', `mortar wrecks drop mortar parts, got ${d.part}`);
  }

  const drop = engine.partDrops[0];
  engine.partDrops = [{ ...drop, x: engine.player.x, y: engine.player.y }];
  engine.hitstopTimer = 0;
  engine.step(1 / 60, createEmptyInput());
  assert.equal(engine.partDrops.length, 0);
  assert.deepEqual(engine.workshop.storage, [drop.part]);

  // The same part again is a duplicate: it scraps for 50 on the spot.
  const scrap = engine.scrap;
  engine.partDrops = [{ ...drop, id: 9999, x: engine.player.x, y: engine.player.y }];
  engine.step(1 / 60, createEmptyInput());
  assert.deepEqual(engine.workshop.storage, [drop.part]);
  assert.equal(engine.scrap, scrap + 50);
});

test('reactive blocks stop one direct round per cooldown', () => {
  const engine = quietRun(32);
  stash(engine, 'armor_era');
  assert.equal(engine.dockCommand({ kind: 'mount', slot: 'armor', part: 'armor_era' }).ok, true);
  const hp = engine.player.hp;
  engine.damagePlayer(1, 0, 'direct');
  assert.equal(engine.player.hp, hp, 'the first round bounces');
  assert.equal(engine.player.eraTimer, ERA_COOLDOWN_SEC);
  engine.damagePlayer(1, 0, 'direct');
  assert.equal(engine.player.hp, hp - 1, 'the next round inside the cooldown lands');
  engine.damagePlayer(1, 0, 'splash');
  assert.equal(engine.player.hp, hp - 2, 'blocks never stop splash');
});

test('mesh stops every other fragment and halves bigger splash', () => {
  const engine = quietRun(33);
  assert.equal(engine.dockCommand({ kind: 'mount', slot: 'armor', part: 'armor_mesh' }).ok, true);
  engine.player.maxHp = 20;
  engine.player.hp = 20;
  engine.damagePlayer(1, 0, 'splash');
  engine.damagePlayer(1, 0, 'splash');
  assert.equal(engine.player.hp, 19, 'two fragments, one gets through');
  engine.damagePlayer(4, 0, 'splash');
  assert.equal(engine.player.hp, 17, 'a 4-point blast lands as 2');
  engine.damagePlayer(1, 0, 'direct');
  assert.equal(engine.player.hp, 16, 'mesh does nothing against direct rounds');
});

test('thermite sets the forest alight; it hurts, then burns down to open ground', () => {
  const engine = quietRun(34);
  stash(engine, 'ammo_thermite');
  assert.equal(engine.dockCommand({ kind: 'mount', slot: 'ammo', part: 'ammo_thermite' }).ok, true);

  // A strip of forest straight ahead of the tank.
  const col = Math.floor(engine.player.x / TILE_SIZE) + 3;
  const row = Math.floor(engine.player.y / TILE_SIZE);
  for (let c = col; c <= col + 1; c++) {
    const cell = engine.getTile(c, row)!;
    cell.type = TileType.Forest;
    cell.hp = 0;
  }
  for (let c = Math.floor(engine.player.x / TILE_SIZE); c < col; c++) {
    const cell = engine.getTile(c, row)!;
    if (cell.type !== TileType.Forest) {
      cell.type = TileType.Road;
    }
  }
  engine.player.turretAngle = 0;
  engine.player.hullAngle = 0;
  engine.step(1 / 60, { ...createEmptyInput(), fireJustPressed: true });
  assert.equal(engine.projectiles[0].thermite, true);
  for (let i = 0; i < 60; i++) engine.step(1 / 60, createEmptyInput());
  assert.ok(engine.burningTiles.length >= 1, 'the shell lights the forest it crosses');

  const burning = engine.burningTiles[0];
  const center = tileCenter(burning.col, burning.row);
  const victim = enemyAt(engine, center.x, center.y);
  victim.speed = 0;
  const hpBefore = victim.hp;
  engine.empTimer = 30;
  for (let i = 0; i < 60 * 2; i++) engine.step(1 / 60, createEmptyInput());
  assert.ok(victim.hp < hpBefore, 'standing in the fire hurts');

  for (let i = 0; i < 60 * 7; i++) engine.step(1 / 60, createEmptyInput());
  assert.equal(engine.getTile(burning.col, burning.row)!.type, TileType.Empty, 'the canopy is gone');
});

test('the Charge frame rams with its boost, once per dash', () => {
  const engine = quietRun(35);
  engine.blueprints.blue = ['red', 'violet'];
  assert.equal(engine.dockCommand({ kind: 'frame', frame: 'charge' }).ok, true);
  const p = engine.player;
  const target = enemyAt(engine, p.x + 8, p.y);
  target.speed = 0;
  engine.empTimer = 30;
  const hp = target.hp;
  p.hullAngle = 0;
  engine.step(1 / 60, { ...createEmptyInput(), right: true, dashJustPressed: true });
  for (let i = 0; i < 12; i++) engine.step(1 / 60, { ...createEmptyInput(), right: true });
  assert.equal(target.hp, hp - 2, 'the ram takes 2 armour, once');
});

test('the 120 mm mortar lands on the crosshair over walls', () => {
  const engine = quietRun(36);
  stash(engine, 'gun_mortar120');
  assert.equal(engine.dockCommand({ kind: 'mount', slot: 'gun', part: 'gun_mortar120' }).ok, true);
  engine.camX = engine.player.x - 100;
  engine.camY = engine.player.y - 60;
  const aimX = engine.camX + 160;
  const aimY = engine.camY + 60;
  const input = { ...createEmptyInput(), mouseActive: true, mouseViewX: 160, mouseViewY: 60, fireJustPressed: true };
  engine.step(1 / 60, input);
  assert.equal(engine.projectiles.length, 0, 'no flat shell');
  assert.equal(engine.mortars.length, 1);
  const m = engine.mortars[0];
  assert.equal(m.fromPlayer, true);
  assert.ok(Math.abs(m.x - aimX) < 4 && Math.abs(m.y - aimY) < 4, 'it lands where the mouse points');
});
