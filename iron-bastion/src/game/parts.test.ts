import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyDockCommand,
  defaultWorkshop,
  deriveMods,
  dismantleValue,
  FRAME_SPECS,
  isFrameUnlocked,
  PART_SPECS,
  partAvailability,
  partsMass,
  pickWreckPart,
  sanitizeWorkshop,
  STORAGE_SLOTS,
  wreckPool,
  type Loadout,
  type Workshop,
} from './parts.ts';

const pct = (loadout: Loadout): number => Math.round(deriveMods(loadout).speedFactor * 100);

test('the starting tank weighs 17 t and runs at 100% of its class speed', () => {
  const ws = defaultWorkshop();
  const mods = deriveMods(ws.loadout);
  assert.equal(mods.partsMass, 5);
  assert.equal(mods.totalMass, 17);
  assert.equal(pct(ws.loadout), 100);
  assert.equal(mods.capacity, 9);
  assert.equal(mods.sockets, 1);
});

test('speed is horsepower over mass: the canvas examples hold', () => {
  const heavyTurbo: Loadout = { frame: 'ram', gun: 'gun_90', ammo: 'ammo_ap', armor: 'armor_plates', drive: 'drive_turbodiesel', elec: ['elec_radar'] };
  assert.equal(partsMass(heavyTurbo), 11);
  assert.equal(pct(heavyTurbo), 94);
  const heavyTurbine: Loadout = { ...heavyTurbo, drive: 'drive_turbine' };
  assert.equal(pct(heavyTurbine), 99);
  const heavyDiesel: Loadout = { ...heavyTurbo, drive: 'drive_diesel', elec: [null] };
  assert.equal(pct(heavyDiesel), 72);
  const lightTurbine: Loadout = { frame: 'field', gun: 'gun_57', ammo: 'ammo_ap', armor: 'armor_factory', drive: 'drive_turbine', elec: ['elec_radar'] };
  assert.equal(pct(lightTurbine), 136);
  const shadeTurbine: Loadout = { frame: 'shade', gun: 'gun_57', ammo: 'ammo_ap', armor: 'armor_factory', drive: 'drive_turbine', elec: [null, null] };
  assert.equal(pct(shadeTurbine), 140, 'the clamp stops a light frame from flying');
  const shadeStart: Loadout = { ...shadeTurbine, drive: 'drive_diesel' };
  assert.equal(pct(shadeStart), 121);
});

test('the frame capacity is a hard limit', () => {
  let ws = defaultWorkshop();
  ws.storage.push('gun_90');
  const ctx = { scrap: 1000, blueprints: [] as const };
  let r = applyDockCommand(ws, ctx, { kind: 'mount', slot: 'gun', part: 'gun_90' });
  assert.equal(r.ok, true, '90 mm fits the field frame alone');
  ws = r.workshop;
  r = applyDockCommand(ws, ctx, { kind: 'mount', slot: 'armor', part: 'armor_plates' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'capacity');
  assert.equal(r.scrapDelta, 0, 'a refused purchase costs nothing');
  assert.deepEqual(r.workshop, ws, 'a refused command leaves the workshop as it was');
});

test('swaps from storage are free, catalogue parts cost scrap, wreck parts must be found', () => {
  const ws = defaultWorkshop();
  ws.storage.push('drive_turbine');
  const poor = { scrap: 50, blueprints: [] as const };
  const fromStorage = applyDockCommand(ws, poor, { kind: 'mount', slot: 'drive', part: 'drive_turbine' });
  assert.equal(fromStorage.ok, true);
  assert.equal(fromStorage.scrapDelta, 0);
  assert.deepEqual(fromStorage.workshop.storage, [], 'the factory diesel does not take a storage slot');

  const buy = applyDockCommand(ws, poor, { kind: 'mount', slot: 'drive', part: 'drive_turbodiesel' });
  assert.equal(buy.reason, 'scrap');
  const rich = applyDockCommand(ws, { scrap: 100, blueprints: [] }, { kind: 'mount', slot: 'drive', part: 'drive_turbodiesel' });
  assert.equal(rich.ok, true);
  assert.equal(rich.scrapDelta, -100);
  assert.equal(rich.event, 'bought');

  const wreck = applyDockCommand(ws, { scrap: 9999, blueprints: [] }, { kind: 'mount', slot: 'gun', part: 'gun_twin37' });
  assert.equal(wreck.reason, 'not_owned');

  // Back to the factory part: free, and the bought one goes to storage.
  const back = applyDockCommand(rich.workshop, poor, { kind: 'mount', slot: 'drive', part: 'drive_diesel' });
  assert.equal(back.ok, true);
  assert.equal(back.scrapDelta, 0);
  assert.deepEqual(back.workshop.storage, ['drive_turbine', 'drive_turbodiesel'], 'the turbine stayed, the bought part joined it');
});

test('storage holds six parts and dismantling pays 40% or a flat wreck value', () => {
  const ws = defaultWorkshop();
  ws.loadout.elec = ['elec_radar'];
  ws.storage = ['gun_90', 'gun_40', 'ammo_he', 'armor_mesh', 'drive_turbine', 'elec_jammer'];
  assert.equal(ws.storage.length, STORAGE_SLOTS);
  const full = applyDockCommand(ws, { scrap: 999, blueprints: [] }, { kind: 'mount', slot: 'elec', socket: 0, part: 'elec_shield' });
  assert.equal(full.reason, 'storage_full', 'the radar has nowhere to go');
  const swap = applyDockCommand(ws, { scrap: 0, blueprints: [] }, { kind: 'mount', slot: 'elec', socket: 0, part: 'elec_jammer' });
  assert.equal(swap.ok, true, 'a swap from storage frees its own slot');
  assert.equal(dismantleValue('gun_40'), 48);
  assert.equal(dismantleValue('gun_90'), 50);
  const sold = applyDockCommand(ws, { scrap: 0, blueprints: [] }, { kind: 'dismantle', part: 'gun_40' });
  assert.equal(sold.scrapDelta, 48);
  assert.equal(sold.workshop.storage.includes('gun_40'), false);
});

test('frames come from blueprints: MK II needs its faction, MK III needs both parents', () => {
  assert.equal(isFrameUnlocked('field', []), true);
  assert.equal(isFrameUnlocked('ram', []), false);
  assert.equal(isFrameUnlocked('ram', ['red']), true);
  assert.equal(isFrameUnlocked('fortress', ['red']), false);
  assert.equal(isFrameUnlocked('fortress', ['red', 'green']), true);
  assert.equal(isFrameUnlocked('charge', ['violet', 'red']), true);

  const ws = defaultWorkshop();
  assert.equal(applyDockCommand(ws, { scrap: 500, blueprints: [] }, { kind: 'frame', frame: 'ram' }).reason, 'locked');
  const built = applyDockCommand(ws, { scrap: 500, blueprints: ['red'] }, { kind: 'frame', frame: 'ram' });
  assert.equal(built.ok, true);
  assert.equal(built.event, 'built');
  assert.equal(built.scrapDelta, -FRAME_SPECS.ram.buildCost);
  const back = applyDockCommand(built.workshop, { scrap: 0, blueprints: ['red'] }, { kind: 'frame', frame: 'field' });
  assert.equal(back.ok, true);
  assert.equal(back.event, 'switched');
  const again = applyDockCommand(back.workshop, { scrap: 0, blueprints: ['red'] }, { kind: 'frame', frame: 'ram' });
  assert.equal(again.ok, true, 'a built frame switches back for free');
  assert.equal(again.scrapDelta, 0);
});

test('a frame with fewer sockets sends the extra electronics to storage', () => {
  const ws: Workshop = {
    loadout: { frame: 'node', gun: 'gun_57', ammo: 'ammo_ap', armor: 'armor_factory', drive: 'drive_diesel', elec: ['elec_radar', 'elec_shield', 'elec_injector'] },
    storage: [],
    builtFrames: ['field', 'node'],
  };
  const r = applyDockCommand(ws, { scrap: 0, blueprints: ['green'] }, { kind: 'frame', frame: 'field' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.workshop.loadout.elec, ['elec_radar']);
  assert.deepEqual(r.workshop.storage, ['elec_shield', 'elec_injector']);
});

test('the same electronics part cannot sit in two sockets', () => {
  const ws: Workshop = {
    loadout: { frame: 'node', gun: 'gun_57', ammo: 'ammo_ap', armor: 'armor_factory', drive: 'drive_diesel', elec: ['elec_radar', null, null] },
    storage: [],
    builtFrames: ['field', 'node'],
  };
  const r = applyDockCommand(ws, { scrap: 999, blueprints: [] }, { kind: 'mount', slot: 'elec', socket: 1, part: 'elec_radar' });
  assert.equal(r.reason, 'duplicate');
  const un = applyDockCommand(ws, { scrap: 0, blueprints: [] }, { kind: 'unmount', socket: 0 });
  assert.equal(un.ok, true);
  assert.deepEqual(un.workshop.storage, ['elec_radar']);
});

test('derived mods carry the part effects', () => {
  const mods = deriveMods({ frame: 'fortress', gun: 'gun_mortar120', ammo: 'ammo_thermite', armor: 'armor_era', drive: 'drive_turbine', elec: ['elec_shield', 'elec_link', null] });
  assert.equal(mods.mortar, true);
  assert.equal(mods.splash, 24);
  assert.equal(mods.reloadMult, 2);
  assert.equal(mods.thermite, true);
  assert.equal(mods.era, true);
  assert.equal(mods.loud, true);
  assert.equal(mods.autoShield, 1);
  assert.equal(mods.commandLink, true);
  assert.equal(mods.repairAura, true, 'the fortress frame carries a repair aura');
  assert.equal(mods.hpBonus, 2);
  assert.equal(mods.turret, 'mortar');
  assert.equal(mods.hull, 'reactive');
  assert.equal(deriveMods({ frame: 'wraith', gun: 'gun_57', ammo: 'ammo_ap', armor: 'armor_factory', drive: 'drive_diesel', elec: [null, null, null] }).jammer, true);
  assert.equal(deriveMods({ frame: 'charge', gun: 'gun_57', ammo: 'ammo_ap', armor: 'armor_factory', drive: 'drive_diesel', elec: [null, null] }).dashRam, true);
});

test('wrecks drop parts by archetype', () => {
  assert.deepEqual(wreckPool('bruiser').sort(), ['armor_era', 'gun_90']);
  assert.deepEqual(wreckPool('mortar').sort(), ['ammo_thermite', 'gun_mortar120']);
  assert.deepEqual(wreckPool('vanguard').sort(), ['elec_link', 'gun_twin37']);
  assert.deepEqual(wreckPool('scout').sort(), ['ammo_tracer', 'drive_turbine', 'elec_jammer']);
  assert.equal(pickWreckPart('scout', 0), wreckPool('scout')[0]);
  assert.equal(pickWreckPart('scout', 0.9999), wreckPool('scout')[2]);
  for (const id of Object.keys(PART_SPECS) as Array<keyof typeof PART_SPECS>) {
    const spec = PART_SPECS[id];
    const sources = Number(spec.factory) + Number(spec.price !== null) + Number(spec.wreck !== null);
    assert.equal(sources, 1, `${id} has exactly one source`);
  }
});

test('availability tells mounted, stored, factory, catalogue and wreck parts apart', () => {
  const ws = defaultWorkshop();
  ws.storage.push('gun_90');
  assert.equal(partAvailability(ws, 'gun_57'), 'mounted');
  assert.equal(partAvailability(ws, 'gun_90'), 'stored');
  assert.equal(partAvailability(ws, 'elec_radar'), 'catalog');
  assert.equal(partAvailability(ws, 'gun_twin37'), 'wreck');
  ws.loadout.gun = 'gun_90';
  ws.storage = [];
  assert.equal(partAvailability(ws, 'gun_57'), 'factory');
});

test('sanitize keeps a valid saved workshop and rejects garbage', () => {
  const ws: Workshop = {
    loadout: { frame: 'ram', gun: 'gun_90', ammo: 'ammo_he', armor: 'armor_plates', drive: 'drive_turbodiesel', elec: ['elec_radar'] },
    storage: ['gun_57', 'drive_turbine'],
    builtFrames: ['field', 'ram'],
  };
  assert.deepEqual(sanitizeWorkshop(JSON.parse(JSON.stringify(ws))), ws);
  assert.deepEqual(sanitizeWorkshop(null), defaultWorkshop());
  const bogus = sanitizeWorkshop({ loadout: { frame: 'nope', gun: 'ammo_he', elec: ['gun_57'] }, storage: ['x', 'gun_40'], builtFrames: 'no' });
  assert.equal(bogus.loadout.frame, 'field');
  assert.equal(bogus.loadout.gun, 'gun_57');
  assert.deepEqual(bogus.loadout.elec, [null]);
  assert.deepEqual(bogus.storage, ['gun_40']);
  const overweight = sanitizeWorkshop({ loadout: { frame: 'field', gun: 'gun_mortar120', armor: 'armor_plates' } });
  assert.deepEqual(overweight, defaultWorkshop(), 'an over-capacity save falls back to the start');
});
