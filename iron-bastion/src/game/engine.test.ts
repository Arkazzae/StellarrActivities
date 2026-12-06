import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTacticalSteering, evaluateFactionTactic, selectTacticalObjective } from './aiTactics.ts';
import { createEmptyInput, GameEngine } from './engine.ts';
import { computeFactionSpawnIntervalSec, computePlayerRespawnSec, EVOLUTION_SPECS } from './evolution.ts';
import { computeOffScreenEnemyIndicators } from './indicators.ts';
import { DISTRICTS, tileCenter } from './maps.ts';
import { computeEffectiveWeatherModifiers, createWeatherState, stepWeatherState, WEATHER_SPECS } from './weather.ts';
import { CameraShakeController, RenderParticleSystem } from './vfx.ts';
import { ALL_FACTIONS, DEFAULT_CUSTOMIZATION, ENEMY_FACTIONS, FogState, GRID_COLS, GRID_ROWS, TANK_CLASSES, TILE_SIZE, TileType, UPGRADE_COSTS, VIEW_HEIGHT, VIEW_WIDTH, WORLD_HEIGHT, WORLD_WIDTH } from './types.ts';
import type { UnitTank } from './types.ts';

function makeMockUnit(overrides: Partial<UnitTank>): UnitTank {
  return {
    id: 1,
    faction: 'red',
    archetype: 'scout',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: 6,
    hullAngle: 0,
    turretAngle: 0,
    hp: 3,
    maxHp: 3,
    speed: 30,
    aiState: 'patrol',
    stateTimer: 0,
    moveDirX: 1,
    moveDirY: 0,
    repathTimer: 0,
    fireCooldown: 0,
    telegraphDuration: 0.4,
    telegraphTargetX: 0,
    telegraphTargetY: 0,
    hasAttackToken: false,
    recoil: 0,
    hitFlashTimer: 0,
    treadDist: 0,
    lastTreadMarkDist: 0,
    koTimer: 0,
    koSpin: 0,
    isEliteDropper: false,
    burstRemaining: 0,
    assignedPoiId: null,
    sonarRevealTimer: 0,
    flankSide: 1,
    retreating: false,
    dashCooldown: 0,
    dashMaxCooldown: 2.2,
    sonarCooldown: 0,
    sonarMaxCooldown: 6,
    fireBuffer: 0,
    dashBuffer: 0,
    dashTimer: 0,
    dashDirX: 0,
    dashDirY: 0,
    invulnTimer: 0,
    ...overrides,
  };
}

test('72x54 urban map initializes 4 warring factions, 16 HQ turrets, 12 per-faction POIs, 7 opening tanks each, and player survives 3s without input', () => {
  const engine = new GameEngine({ seed: 42 });
  engine.startNewGame('standard', 0, 'assault');

  assert.equal(GRID_COLS, 72);
  assert.equal(GRID_ROWS, 54);
  assert.equal(engine.pois.length, 12);
  assert.equal(engine.turrets.length, 16);

  for (const f of ALL_FACTIONS) {
    assert.ok(engine.bases[f], `base for ${f} exists`);
    const fTurrets = engine.turrets.filter((t) => t.faction === f);
    assert.equal(fTurrets.length, 4, `${f} HQ should have 4 defense turrets`);
    const fUnits = engine.units.filter((u) => u.faction === f);
    assert.ok(fUnits.length >= 7, `${f} should start with at least 7 tanks, got ${fUnits.length}`);
    const fPois = engine.getFactionHomePois(f);
    assert.equal(fPois.length, 3, `${f} should own 3 home defensive POIs`);
    assert.equal(
      fPois.every((p) => p.owner === f),
      true,
      `all 3 home POIs of ${f} should start owned by ${f}`,
    );
    assert.equal(engine.bases[f].shielded, true, `${f} HQ starts shielded while holding home POIs`);
  }

  const startHp = engine.player.hp;
  const input = createEmptyInput();
  for (let i = 0; i < 180; i++) {
    engine.step(1 / 60, input);
  }

  assert.equal(engine.phase, 'playing');
  assert.equal(engine.player.hp, startHp);
  assert.ok(engine.camX >= 0 && engine.camX <= WORLD_WIDTH - VIEW_WIDTH);
  assert.ok(engine.camY >= 0 && engine.camY <= WORLD_HEIGHT - VIEW_HEIGHT);
});

test('off-screen enemy directional indicators clamp to viewport edges, skip on-screen/allied/KO units, and avoid minimap', () => {
  const camX = 200;
  const camY = 200;
  const playerX = camX + VIEW_WIDTH / 2;
  const playerY = camY + VIEW_HEIGHT / 2;

  const units: UnitTank[] = [
    // On-screen enemy -> MUST be ignored
    makeMockUnit({ id: 1, faction: 'red', x: playerX + 30, y: playerY + 10 }),
    // Off-screen friendly Blue unit -> MUST be ignored
    makeMockUnit({ id: 2, faction: 'blue', x: playerX + 300, y: playerY }),
    // Off-screen KO enemy -> MUST be ignored
    makeMockUnit({ id: 3, faction: 'violet', aiState: 'ko', x: playerX - 250, y: playerY }),
    // Off-screen closest enemy to the EAST
    makeMockUnit({ id: 4, faction: 'red', x: playerX + 260, y: playerY }),
    // Off-screen enemy to the NORTH
    makeMockUnit({ id: 5, faction: 'green', x: playerX, y: playerY - 220 }),
    // Off-screen enemy toward BOTTOM-RIGHT (minimap corner!)
    makeMockUnit({ id: 6, faction: 'violet', x: playerX + 240, y: playerY + 180 }),
  ];

  const indicators = computeOffScreenEnemyIndicators({
    units,
    playerX,
    playerY,
    camX,
    camY,
    maxIndicators: 5,
  });

  assert.equal(indicators.length, 3, 'Only 3 alive off-screen hostile tanks should produce indicators');
  assert.deepEqual(
    indicators.map((i) => i.id),
    [5, 4, 6],
    'Indicators must be sorted nearest-first',
  );

  const north = indicators.find((i) => i.id === 5)!;
  assert.equal(north.y, 11, 'North off-screen enemy pins to top edge');

  const east = indicators.find((i) => i.id === 4)!;
  assert.equal(east.x, VIEW_WIDTH - 11, 'East off-screen enemy pins to right edge');

  const br = indicators.find((i) => i.id === 6)!;
  const overlapsMinimap = br.x > VIEW_WIDTH - 94 && br.y > VIEW_HEIGHT - 74;
  assert.equal(overlapsMinimap, false, 'Bottom-right indicator must avoid tactical minimap bounds');

  // Verify declustering when two hostile units share nearly identical north bearings
  const clustered = computeOffScreenEnemyIndicators({
    units: [
      makeMockUnit({ id: 10, faction: 'green', x: playerX - 3, y: playerY - 260 }),
      makeMockUnit({ id: 11, faction: 'green', x: playerX + 3, y: playerY - 265 }),
    ],
    playerX,
    playerY,
    camX,
    camY,
  });
  assert.equal(clustered.length, 2);
  const sep = Math.hypot(clustered[0].x - clustered[1].x, clustered[0].y - clustered[1].y);
  assert.ok(sep >= 20, `Clustered indicators must separate cleanly, got ${sep}px`);
});

test('tank customization kits apply real stats (Reactive +1 shield/+1 HP, Lightweight dash, Rail speed, Howitzer splash)', () => {
  const reactiveEng = new GameEngine({ seed: 12 });
  reactiveEng.startNewGame('standard', 0, 'assault', {
    ...DEFAULT_CUSTOMIZATION,
    paint: 'obsidian',
    chassis: 'reactive',
    barrel: 'rail',
    emblem: 'chevron',
  });

  assert.equal(reactiveEng.player.maxHp, TANK_CLASSES.assault.maxHp + 1);
  assert.equal(reactiveEng.player.shieldHp, 1);

  // Fire rail barrel and check shell speed boost (+22%)
  reactiveEng.step(1 / 60, { ...createEmptyInput(), fireJustPressed: true });
  assert.ok(reactiveEng.projectiles.length >= 1);
  const railSpeed = Math.hypot(reactiveEng.projectiles[0].vx, reactiveEng.projectiles[0].vy);
  assert.ok(railSpeed > TANK_CLASSES.assault.projectileSpeed * 1.15, 'Rail barrel should boost shell speed');

  // Lightweight chassis lowers dash cooldown, Howitzer adds HE splash radius
  const lightHowitzer = new GameEngine({ seed: 12 });
  lightHowitzer.startNewGame('standard', 0, 'assault', {
    ...DEFAULT_CUSTOMIZATION,
    chassis: 'lightweight',
    barrel: 'howitzer',
  });
  assert.ok(lightHowitzer.player.dashMaxCooldown < TANK_CLASSES.assault.dashCooldown);
  lightHowitzer.step(1 / 60, { ...createEmptyInput(), fireJustPressed: true });
  assert.ok(lightHowitzer.projectiles[0].explosiveRadius >= 14, 'Howitzer barrel should add HE splash');
});

test('all 7 HQ components work including Shield Generator, Boost and Ammo Lv1-Lv3', () => {
  const engine = new GameEngine({ seed: 19 });
  engine.startNewGame('standard', 0, 'assault');

  const startMaxHp = engine.player.maxHp;
  const startDashCd = engine.player.dashMaxCooldown;
  const startSonarCd = engine.player.sonarMaxCooldown;

  engine.scrap = 3000;
  assert.equal(engine.buyUpgrade('cannon'), true);
  assert.equal(engine.buyUpgrade('armor'), true);
  assert.equal(engine.buyUpgrade('engine'), true);
  assert.equal(engine.buyUpgrade('radar'), true);
  assert.equal(engine.buyUpgrade('shieldGen'), true);
  assert.equal(engine.buyUpgrade('ammo'), true);
  assert.equal(engine.buyUpgrade('ammo'), true);
  assert.equal(engine.buyUpgrade('ammo'), true);

  assert.equal(engine.player.maxHp, startMaxHp + 2);
  assert.ok(engine.player.dashMaxCooldown < startDashCd);
  assert.ok(engine.player.sonarMaxCooldown < startSonarCd);
  assert.equal(engine.buyUpgrade('dash'), true);
  assert.ok(engine.player.dashMaxCooldown < startDashCd * 0.9, 'boost component tightens the dash');
  assert.equal(engine.player.maxAutoShield, 1);
  assert.equal(engine.player.shieldHp, 1);
  assert.equal(engine.upgrades.ammo, 3);

  // Ammo Lv3 gives steel-breaking piercing HE shells
  engine.step(1 / 60, { ...createEmptyInput(), fireJustPressed: true });
  const proj = engine.projectiles[0];
  assert.equal(proj.breaksBrickFast, true);
  assert.equal(proj.breaksSteel, true);
  assert.equal(proj.piercing, true);
  assert.ok(proj.explosiveRadius >= 18);

  // Shield generator grants its shield on purchase; it never regens on a timer.
  assert.equal(engine.player.shieldHp, 1, 'Shield Generator grants its shield on purchase');
  engine.player.shieldHp = 0;
  engine.player.lastDamageAge = 5;
  for (let i = 0; i < 60 * 13; i++) {
    engine.step(1 / 60, createEmptyInput());
  }
  assert.equal(engine.player.shieldHp, 0, 'shield never regens on a timer');
  assert.ok(UPGRADE_COSTS.shieldGen[0] > 0 && UPGRADE_COSTS.ammo[0] > 0);
});

test('each faction HQ opens as soon as all 3 of ITS OWN POIs are taken by any rival faction(s)', () => {
  const engine = new GameEngine({ seed: 77 });
  engine.startNewGame('standard', 0, 'engineer');

  const redBase = engine.bases.red;
  const greenBase = engine.bases.green;
  const redPois = engine.getFactionHomePois('red');
  assert.equal(redPois.length, 3);
  assert.equal(redBase.shielded, true);
  assert.equal(greenBase.shielded, true);

  // Capture 2 of Red's 3 POIs by different rivals (Blue + Green): Red HQ still shielded!
  redPois[0].owner = 'blue';
  redPois[1].owner = 'green';
  engine.step(1 / 60, createEmptyInput());
  assert.equal(redBase.shielded, true);

  const hpBefore = redBase.hp;
  engine.damageBase(redBase, 20, true);
  assert.equal(redBase.hp, hpBefore, 'Shielded enemy HQ must take 0 damage');

  // Capture the 3rd Red POI by Violet: now ALL 3 Red POIs are held by rivals (Blue, Green, Violet)
  redPois[2].owner = 'violet';
  engine.step(1 / 60, createEmptyInput());
  assert.equal(redBase.shielded, false, 'Red HQ shield must drop regardless of which rival(s) captured its 3 POIs');
  assert.equal(greenBase.shielded, true, 'Green HQ stays shielded because it still holds its own 3 POIs');

  engine.damageBase(redBase, 15, true);
  assert.equal(redBase.hp, hpBefore - 15);
});

test('smooth Fog of War occludes behind solid walls and interpolates fogOpacity smoothly', () => {
  const engine = new GameEngine({ seed: 101 });
  engine.startNewGame('standard', 0, 'recon');

  engine.units = [];
  for (const poi of engine.pois) poi.owner = 'neutral';
  engine.bases.blue.destroyed = true;
  for (const t of engine.turrets) {
    if (t.faction === 'blue') t.destroyed = true;
  }

  const pCol = Math.floor(engine.player.x / TILE_SIZE);
  const pRow = Math.floor(engine.player.y / TILE_SIZE);

  for (let dc = -4; dc <= 4; dc++) {
    const cell = engine.getTile(pCol + dc, pRow - 2)!;
    cell.type = TileType.Brick;
    cell.hp = 2;
  }
  engine.fogGrid.fill(FogState.Unexplored);
  engine.fogOpacity.fill(0.94);
  engine.recomputeFogOfWar(0.016, true);

  assert.equal(engine.getFog(pCol, pRow), FogState.Visible);
  assert.equal(engine.getFog(pCol, pRow - 4), FogState.Unexplored);

  engine.player.x = tileCenter(44, 6).x;
  engine.player.y = tileCenter(44, 6).y;
  engine.recomputeFogOfWar(1 / 60, false);
  assert.equal(engine.getFog(pCol, pRow), FogState.Explored);
  const op = engine.getFogOpacity(pCol, pRow);
  assert.ok(op > 0 && op < 0.54);
});

test('destroying all 3 enemy HQs wins final district and losing Blue HQ triggers gameover', () => {
  const engine = new GameEngine({ seed: 99 });
  engine.startNewGame('standard', DISTRICTS.length - 1, 'assault');

  for (const poi of engine.pois) poi.owner = 'blue';
  engine.step(1 / 60, createEmptyInput());

  for (const f of ENEMY_FACTIONS) {
    engine.damageBase(engine.bases[f], engine.bases[f].maxHp, true);
  }
  for (let i = 0; i < 60; i++) {
    engine.step(1 / 60, createEmptyInput());
  }
  assert.equal(engine.phase, 'victory');
  assert.equal(engine.lastRunSnapshot?.reason, 'all_bases_destroyed');

  engine.startNewGame('standard', 0, 'assault');
  engine.bases.blue.shielded = false;
  engine.damageBase(engine.bases.blue, engine.bases.blue.maxHp, false);
  for (let i = 0; i < 60; i++) {
    engine.step(1 / 60, createEmptyInput());
  }
  assert.equal(engine.phase, 'gameover');
  assert.equal(engine.lastRunSnapshot?.reason, 'ally_hq');
});

test('dynamic weather transitions smoothly over mission time and Radar upgrades mitigate penalties', () => {
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const weather = createWeatherState('clear', rand);
  assert.equal(weather.current, 'clear');
  assert.equal(weather.visionMult, 1.0);
  assert.equal(weather.radarRangeMult, 1.0);

  // Advance until the first dynamic weather front arrives
  let changedTo: string | null = null;
  for (let i = 0; i < 900; i++) {
    const ev = stepWeatherState(weather, 0.05, rand);
    if (ev.changedTo) {
      changedTo = ev.changedTo;
      break;
    }
  }
  assert.ok(changedTo && changedTo !== 'clear', `Expected weather to shift from clear, got ${changedTo}`);
  assert.ok(weather.transition < 1, 'Weather shift must start smoothly (transition < 1)');

  // Step through full 5s transition and verify convergence to target spec
  for (let i = 0; i < 110; i++) {
    stepWeatherState(weather, 0.05, rand);
  }
  const targetSpec = WEATHER_SPECS[weather.current];
  assert.ok(Math.abs(weather.visionMult - targetSpec.visionMult) < 0.001);
  assert.ok(Math.abs(weather.radarRangeMult - targetSpec.radarRangeMult) < 0.001);

  // Radar Lv3 upgrade should mitigate weather penalties vs Lv0
  const baseMods = computeEffectiveWeatherModifiers(weather, 0);
  const upgradedMods = computeEffectiveWeatherModifiers(weather, 3);
  assert.ok(upgradedMods.visionMult > baseMods.visionMult, 'Radar upgrade improves vision in bad weather');
  assert.ok(upgradedMods.radarRangeMult > baseMods.radarRangeMult, 'Radar upgrade improves radar range in bad weather');
});

test('dense_fog and storm reduce Fog of War visible tiles and Sonar/Radar maxRadius in GameEngine', () => {
  const engine = new GameEngine({ seed: 71 });
  engine.startNewGame('standard', 0, 'assault');

  // Clear obstacles & allies around center plaza for deterministic vision count
  engine.units = [];
  engine.bases.blue.destroyed = true;
  const center = tileCenter(28, 21);
  engine.player.x = center.x;
  engine.player.y = center.y;
  for (let r = 8; r <= 34; r++) {
    for (let c = 14; c <= 42; c++) {
      const tile = engine.getTile(c, r);
      if (tile) tile.type = TileType.Road;
    }
  }

  const countVisible = () => {
    let n = 0;
    for (let i = 0; i < engine.fogGrid.length; i++) {
      if (engine.fogGrid[i] === FogState.Visible) n++;
    }
    return n;
  };

  engine.setWeather('clear', true);
  const clearVisible = countVisible();
  engine.player.sonarCooldown = 0;
  assert.equal(engine.triggerSonar(), true);
  const clearSonarRadius = engine.sonarWave.maxRadius;

  engine.setWeather('dense_fog', true);
  const fogVisible = countVisible();
  engine.player.sonarCooldown = 0;
  assert.equal(engine.triggerSonar(), true);
  const fogSonarRadius = engine.sonarWave.maxRadius;

  engine.setWeather('storm', true);
  engine.player.sonarCooldown = 0;
  assert.equal(engine.triggerSonar(), true);
  const stormSonarRadius = engine.sonarWave.maxRadius;

  assert.ok(
    fogVisible < clearVisible,
    `Dense fog should visibly shrink Fog of War area (${fogVisible} < ${clearVisible})`,
  );
  assert.ok(
    fogSonarRadius < clearSonarRadius,
    `Dense fog should shorten Radar range (${fogSonarRadius} < ${clearSonarRadius})`,
  );
  assert.ok(
    stormSonarRadius < fogSonarRadius,
    `Storm interference should reduce Radar range even further (${stormSonarRadius} < ${fogSonarRadius})`,
  );

  // Verify HUD snapshot reflects live weather percentages
  const hudStorm = engine.getHudSnapshot();
  assert.equal(hudStorm.weather.type, 'storm');
  assert.equal(hudStorm.weather.visionPct, 72);
  assert.equal(hudStorm.weather.radarPct, 65);

  // Buying Radar upgrade partially mitigates storm radar penalty
  engine.scrap = 500;
  assert.equal(engine.buyUpgrade('radar'), true);
  const hudAfterRadar = engine.getHudSnapshot();
  assert.ok(hudAfterRadar.weather.radarPct > hudStorm.weather.radarPct);
});

test('CameraShakeController attenuates by distance, caps offset, and decays cleanly to zero', () => {
  const shake = new CameraShakeController(4.8, 2.15);

  // Far-away explosion (>= 24 tiles) must not shake camera
  shake.addImpulse(0.9, 500, 500, 0, 0);
  assert.equal(shake.trauma, 0, 'Blast >= 24 tiles away should produce 0 trauma');

  // Nearby artillery / large-unit blast produces strong trauma and bounded non-zero offset
  shake.addImpulse(0.85, 160, 120, 140, 120);
  assert.ok(shake.trauma > 0.8, 'Nearby blast should register high trauma');

  let peakOffset = 0;
  for (let i = 0; i < 15; i++) {
    const off = shake.step(1 / 60, i * 0.037 + 0.12);
    const mag = Math.hypot(off.x, off.y);
    if (mag > peakOffset) peakOffset = mag;
    assert.ok(Math.abs(off.x) <= 5 && Math.abs(off.y) <= 5, 'Shake offset must remain capped');
  }
  assert.ok(peakOffset >= 1, `Expected noticeable shake offset, got ${peakOffset}`);

  // Stepping forward decays trauma and offset back to 0
  for (let i = 0; i < 60; i++) {
    shake.step(1 / 60, 1 + i * (1 / 60));
  }
  const settled = shake.getOffset();
  assert.equal(settled.trauma, 0);
  assert.equal(settled.x, 0);
  assert.equal(settled.y, 0);
});

test('RenderParticleSystem emits directional armor sparks, rising tank smoke/embers, and expires cleanly', () => {
  const ps = new RenderParticleSystem(120);

  // Directional armor hit sparks flying roughly east (angle = 0)
  ps.emitArmorSparks(100, 100, 0, 10, false);
  assert.equal(ps.getActiveCount('spark'), 10);
  const sparks = ps.pool.filter((p) => p.active && p.kind === 'spark');
  const avgVx = sparks.reduce((sum, p) => sum + p.vx, 0) / sparks.length;
  assert.ok(avgVx > 20, `Sparks emitted along normalAngle=0 should travel east (+x), got avgVx=${avgVx}`);

  // Damaged tank smoke & embers
  ps.clear();
  for (let i = 0; i < 8; i++) {
    ps.emitDamageSmoke(200, 200, 0.75, true);
  }
  assert.equal(ps.getActiveCount('smoke'), 8);
  assert.ok(ps.getActiveCount('ember') >= 1, 'Heavily damaged tank should emit embers alongside smoke');

  const sampleSmoke = ps.pool.find((p) => p.active && p.kind === 'smoke')!;
  const startY = sampleSmoke.y;
  ps.update(0.05);
  assert.ok(sampleSmoke.y < startY, 'Damage smoke must rise upward (-y)');

  // Large explosion / artillery burst spawns smoke, sparks, and debris
  ps.emitArtilleryImpact(250, 250, 30);
  assert.ok(ps.getActiveCount('debris') >= 4);
  assert.ok(ps.getActiveCount('spark') >= 10);

  // Advance 2 seconds: all particles expire cleanly back to 0
  for (let i = 0; i < 60; i++) {
    ps.update(0.04);
  }
  assert.equal(ps.getActiveCount(), 0, 'All pooled particles should expire cleanly');
});

test('GameEngine emits VFX events for armor sparks, large-unit explosions, and artillery mortar impacts', () => {
  const engine = new GameEngine({ seed: 55 });
  engine.startNewGame('standard', 0, 'assault');
  engine.drainVfxEvents();

  // 1. Place a heavy enemy Bruiser near player and hit it (armor sparks) then destroy it (large_explosion + camera_shake)
  const bruiser = makeMockUnit({
    id: 999,
    faction: 'red',
    archetype: 'bruiser',
    x: engine.player.x + 32,
    y: engine.player.y,
    hp: 4,
    maxHp: 6,
  });
  engine.units.push(bruiser);

  engine.damageUnit(bruiser, 1, 120, 0, true);
  const hitEvents = engine.drainVfxEvents();
  assert.ok(
    hitEvents.some((e) => e.kind === 'armor_sparks'),
    'Hitting enemy tank armor must emit armor_sparks VFX event',
  );
  assert.equal(engine.drainVfxEvents().length, 0, 'drainVfxEvents must empty the queue');

  // Destroy the heavy Bruiser
  engine.damageUnit(bruiser, 10, 120, 0, true);
  const killEvents = engine.drainVfxEvents();
  assert.ok(
    killEvents.some((e) => e.kind === 'large_explosion'),
    'Destroying a heavy Bruiser must emit large_explosion VFX event',
  );
  assert.ok(
    killEvents.some((e) => e.kind === 'camera_shake' && e.source === 'large_unit'),
    'Destroying a heavy Bruiser must trigger large_unit camera_shake VFX event',
  );

  // 2. Detonate an artillery mortar shell near player
  engine.mortars.push({
    id: 777,
    faction: 'red',
    x: engine.player.x + 48,
    y: engine.player.y,
    radius: 30,
    timer: 0.01,
    maxTimer: 1.5,
  });
  for (let i = 0; i < 6; i++) {
    engine.step(1 / 60, createEmptyInput());
  }
  const mortarEvents = engine.drainVfxEvents();
  assert.ok(
    mortarEvents.some((e) => e.kind === 'artillery_impact'),
    'Artillery mortar detonation must emit artillery_impact VFX event',
  );
  assert.ok(
    mortarEvents.some((e) => e.kind === 'camera_shake' && e.source === 'artillery'),
    'Artillery mortar detonation must trigger artillery camera_shake VFX event',
  );
});

test('in-base Tank Evolution (Tier 1 -> Tier 2 -> Tier 3) and live retrofit require Blue HQ dock and apply real stats', () => {
  const engine = new GameEngine({ seed: 88 });
  engine.startNewGame('standard', 0, 'assault');
  engine.scrap = 1000;

  assert.equal(engine.isPlayerInBaseZone(), true, 'Player spawns inside Blue HQ dock');
  assert.equal(engine.player.evolutionId, 'mk1_base');
  assert.equal(engine.player.evolutionTier, 1);

  // Move player far away from Blue HQ -> evolution & retrofit MUST be rejected
  engine.player.x = tileCenter(36, 27).x;
  engine.player.y = tileCenter(36, 27).y;
  assert.equal(engine.isPlayerInBaseZone(), false);
  assert.equal(engine.evolvePlayer('t2_stryker'), false);
  assert.equal(
    engine.modifyTankInBase({ ...engine.customization, chassis: 'reactive' }),
    false,
  );

  // Return to Blue HQ dock -> evolve to Tier 2 Stryker -> then Tier 3 Phantom-Rail
  engine.player.x = engine.bases.blue.x + 16;
  engine.player.y = engine.bases.blue.y;
  assert.equal(engine.isPlayerInBaseZone(), true);

  const hpBefore = engine.player.maxHp;
  assert.equal(engine.evolvePlayer('t2_stryker'), true);
  assert.equal(engine.player.evolutionId, 't2_stryker');
  assert.equal(engine.player.evolutionTier, 2);
  assert.equal(engine.player.maxHp, hpBefore + EVOLUTION_SPECS.t2_stryker.bonusMaxHp);

  // Cannot skip directly to an invalid branch (t3_colossus does not branch from t2_stryker)
  assert.equal(engine.evolvePlayer('t3_colossus'), false);

  // Valid branch t2_stryker -> t3_phantom succeeds and grants piercing twin railgun
  assert.equal(engine.evolvePlayer('t3_phantom'), true);
  assert.equal(engine.player.evolutionId, 't3_phantom');
  assert.equal(engine.player.evolutionTier, 3);

  // Live modification in base swaps barrel & paint
  assert.equal(
    engine.modifyTankInBase({
      ...engine.customization,
      paint: 'cobalt',
      barrel: 'rail',
    }),
    true,
  );
  assert.equal(engine.customization.paint, 'cobalt');
  assert.equal(engine.customization.barrel, 'rail');
});

test('escalating respawn timers grow with deaths/losses and mission time for both player and AI factions', () => {
  // Pure timer math verification
  const r1 = computePlayerRespawnSec(1, 10);
  const r2 = computePlayerRespawnSec(2, 10);
  const r2Late = computePlayerRespawnSec(2, 120);
  assert.ok(r2 > r1, `2nd death respawn (${r2}s) must exceed 1st death (${r1}s)`);
  assert.ok(r2Late > r2, `Late-mission respawn (${r2Late}s) must exceed early respawn (${r2}s)`);

  const aiEarly = computeFactionSpawnIntervalSec(6.8, 0, 0, 3);
  const aiAttrition = computeFactionSpawnIntervalSec(6.8, 12, 120, 1);
  assert.ok(aiAttrition > aiEarly, `High-attrition AI spawn delay (${aiAttrition}s) must exceed early (${aiEarly}s)`);

  // Live engine player destruction while Blue HQ lives -> respawn countdown (NOT gameover!)
  const engine = new GameEngine({ seed: 64 });
  engine.startNewGame('standard', 0, 'assault');
  engine.player.invulnTimer = 0;
  engine.player.shieldHp = 0;
  engine.damagePlayer(99);
  assert.equal(engine.phase, 'playing', 'Player destruction while Blue HQ lives must trigger respawn, not gameover');
  assert.equal(engine.player.deaths, 1);
  assert.ok(engine.player.respawnTimer >= 6.5, `Expected escalating respawn timer >= 6.5s, got ${engine.player.respawnTimer}`);
  const firstRespawnDur = engine.player.respawnDuration;

  // Step until respawn completes
  const steps = Math.ceil((firstRespawnDur + 0.5) * 60);
  for (let i = 0; i < steps; i++) {
    engine.step(1 / 60, createEmptyInput());
  }
  assert.equal(engine.player.respawnTimer, 0);
  assert.equal(engine.player.hp, engine.player.maxHp);

  // Second destruction must take noticeably longer to respawn!
  engine.player.invulnTimer = 0;
  engine.player.shieldHp = 0;
  engine.damagePlayer(99);
  assert.equal(engine.player.deaths, 2);
  assert.ok(
    engine.player.respawnDuration > firstRespawnDur,
    `2nd respawn (${engine.player.respawnDuration}s) must be longer than 1st (${firstRespawnDur}s)`,
  );
});

test('AI tactical doctrines adapt to POI danger & exposed bases, and compute flanking & retreat vectors', () => {
  const engine = new GameEngine({ seed: 33 });
  engine.startNewGame('standard', 0, 'assault');

  // If Red loses 2 of its 3 home POIs, Red AI must switch to 'fortify'
  const redPois = engine.getFactionHomePois('red');
  redPois[0].owner = 'blue';
  redPois[1].owner = 'blue';
  const defendTactic = evaluateFactionTactic({
    faction: 'red',
    bases: engine.bases,
    pois: engine.pois,
    units: engine.units,
    rand: () => 0.1,
  });
  assert.equal(defendTactic, 'fortify');

  // If Green HQ is exposed (all 3 Green POIs lost) and Red is safe, Red AI shifts to 'siege'
  redPois[0].owner = 'red';
  redPois[1].owner = 'red';
  for (const gp of engine.getFactionHomePois('green')) gp.owner = 'blue';
  engine.bases.green.shielded = false;
  const siegeTactic = evaluateFactionTactic({
    faction: 'red',
    bases: engine.bases,
    pois: engine.pois,
    units: engine.units,
    rand: () => 0.1,
  });
  assert.equal(siegeTactic, 'siege');

  // Flanking steering rotates lateral angle relative to direct vector
  const direct = computeTacticalSteering({
    unitX: 100,
    unitY: 100,
    archetype: 'scout',
    flankSide: 1,
    tactic: 'blitz',
    retreating: false,
    objX: 260,
    objY: 100,
    hostile: null,
    rand: () => 0.5,
  });
  const flank = computeTacticalSteering({
    unitX: 100,
    unitY: 100,
    archetype: 'scout',
    flankSide: 1,
    tactic: 'flank',
    retreating: false,
    objX: 260,
    objY: 100,
    hostile: null,
    rand: () => 0.5,
  });
  assert.ok(Math.abs(direct.dirY) < 0.15);
  assert.ok(Math.abs(flank.dirY) > 0.5, `Flank steering should curve laterally, got dirY=${flank.dirY}`);

  // Low-HP bruiser selects retreat objective back toward its own HQ
  const hurtHeavy = makeMockUnit({
    faction: 'red',
    archetype: 'bruiser',
    x: 300,
    y: 300,
    hp: 1,
    maxHp: 6,
  });
  const retreatObj = selectTacticalObjective(
    hurtHeavy,
    'blitz',
    engine.bases,
    engine.pois,
    WORLD_WIDTH,
    WORLD_HEIGHT,
  );
  assert.equal(retreatObj.retreating, true);
  const retreatSteer = computeTacticalSteering({
    unitX: hurtHeavy.x,
    unitY: hurtHeavy.y,
    archetype: hurtHeavy.archetype,
    flankSide: 1,
    tactic: 'blitz',
    retreating: true,
    objX: retreatObj.x,
    objY: retreatObj.y,
    hostile: null,
    rand: () => 0.5,
  });
  assert.ok(retreatSteer.dirX > 0.4, 'Retreating heavy tank should steer back toward Red HQ (+x)');

  // Player can cycle Allied (Blue) AI doctrine
  const firstTac = engine.bases.blue.tactic;
  const nextTac = engine.cycleAllyTactic();
  assert.notEqual(nextTac, firstTac);
  assert.equal(engine.bases.blue.tactic, nextTac);
});

test('enemy aim sight-lines (aim_optics) and off-screen arrows (enemy_tracker) are disabled by default and activated via power-ups', () => {
  const engine = new GameEngine({ seed: 21 });
  engine.startNewGame('standard', 0, 'assault');

  // Both tactical assists must start OFF (0s) — they are power-ups, not always-on freebies!
  assert.equal(engine.player.aimOpticsTimer, 0);
  assert.equal(engine.player.enemyTrackerTimer, 0);
  const initialHud = engine.getHudSnapshot();
  assert.equal(initialHud.aimOpticsTimer, 0);
  assert.equal(initialHud.enemyTrackerTimer, 0);

  // Two forward field crates should spawn near Blue's sector (aim_optics & enemy_tracker)
  assert.ok(engine.pickups.some((p) => p.type === 'aim_optics'));
  assert.ok(engine.pickups.some((p) => p.type === 'enemy_tracker'));

  // Picking up aim_optics & enemy_tracker enables their timers cleanly
  engine.applyPowerUp('aim_optics', engine.player.x, engine.player.y);
  engine.applyPowerUp('enemy_tracker', engine.player.x, engine.player.y);
  assert.ok(engine.player.aimOpticsTimer >= 17.5);
  assert.ok(engine.player.enemyTrackerTimer >= 19.5);

  const activeHud = engine.getHudSnapshot();
  assert.ok(activeHud.aimOpticsTimer >= 17.5);
  assert.ok(activeHud.enemyTrackerTimer >= 19.5);
});




test('locked weather stays fixed across the run', () => {
  const engine = new GameEngine({ seed: 8 });
  engine.forcedInitialWeather = 'storm';
  engine.weatherLocked = true;
  engine.startNewGame('standard', 0, 'assault');
  assert.equal(engine.weather.current, 'storm');
  for (let i = 0; i < 1500; i++) engine.step(1 / 30, createEmptyInput());
  assert.equal(engine.weather.current, 'storm');
});

test('the player starts and takes damage like every other tank', () => {
  const engine = new GameEngine({ seed: 4 });
  engine.startNewGame('standard', 0, 'assault');
  const p = engine.player;
  assert.equal(p.shieldHp, 0, "no starting shield");
  assert.equal(p.invulnTimer, 0, "no starting invulnerability");

  // Parked at the friendly HQ dock: nothing heals the hull over time.
  const safeX = p.x;
  const safeY = p.y;
  p.hp = 1;
  for (let i = 0; i < 300; i++) {
    p.x = safeX;
    p.y = safeY;
    engine.step(1 / 30, createEmptyInput());
  }
  assert.equal(p.hp, 1, "no aura or regen healing");

  // A rebuilt hull has no invulnerability window.
  p.hp = 0;
  p.respawnTimer = 0.6;
  for (let i = 0; i < 40; i++) engine.step(1 / 30, createEmptyInput());
  assert.equal(p.hp, p.maxHp, "respawned whole");
  assert.equal(p.invulnTimer, 0, "respawn grants no invulnerability");
  engine.damagePlayer(1);
  assert.equal(p.hp, p.maxHp - 1, "damage lands immediately");

  // Dashing grants no invulnerability either.
  p.hp = p.maxHp;
  engine.step(1 / 30, createEmptyInput()); // let the hitstop from the hit settle
  const input = createEmptyInput();
  input.dashJustPressed = true;
  engine.step(1 / 30, input);
  assert.ok(p.dashTimer > 0, "dash engaged");
  assert.equal(p.invulnTimer, 0, "dash grants no invulnerability");
});
