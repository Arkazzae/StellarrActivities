import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M } from '../src/materials.ts';
import { lang } from '../src/lang.ts';
import { families, familyOf, materialsCount, mosaic, paletteSize, plain, pushRecent, search, startTemperature, swatch } from '../src/palette.ts';

test('search ignores case and Polish accents', () => {
  assert.equal(plain('Żwir Łój'), 'zwir loj');
  const found = search('zwir').flatMap(f => f.items);
  assert.deepEqual(found, [M.gravel]);
  assert.ok(search('LOD').flatMap(f => f.items).includes(M.ice));
});

test('an empty query lists every family, a miss lists none', () => {
  assert.equal(search('  ').length, families.length);
  assert.equal(search('xyzzy').length, 0);
});

test('every paintable material sits in exactly one family', () => {
  const all = families.flatMap(f => f.items);
  assert.equal(all.length, paletteSize);
  assert.equal(new Set(all).size, all.length);
  assert.equal(familyOf(M.lava).name, 'Ciecze');
});

test('every family has a name in both languages', () => {
  const restore = lang.get();
  try {
    for (const code of ['pl', 'en'] as const) {
      lang.set(code);
      const names = families.map(f => f.name);
      assert.ok(names.every(n => typeof n === 'string' && n.length > 0), `${code}: ${JSON.stringify(names)}`);
      assert.equal(new Set(names).size, names.length, `${code}: family names are distinct`);
    }
  } finally {
    lang.set(restore);
  }
});

test('swatches and family mosaics are CSS conic gradients', () => {
  assert.match(swatch(M.sand), /^conic-gradient\(#[0-9a-f]{6} 0 25%/);
  assert.match(mosaic(families[0]), /^conic-gradient\(/);
});

test('the start temperature shows only when it is not 20 °C', () => {
  assert.equal(startTemperature(M.sand), null);
  assert.equal(startTemperature(M.lava), '1500 °C');
  assert.equal(startTemperature(M.ice), '−28 °C');
});

test('recent materials keep the newest first without duplicates', () => {
  assert.deepEqual(pushRecent([M.sand, M.water, M.lava], M.water), [M.water, M.sand, M.lava]);
  assert.equal(pushRecent([1, 2, 3, 4, 5, 6] as never, M.lava).length, 6);
});

test('material counts use Polish forms', () => {
  assert.equal(materialsCount(1), '1 materiał');
  assert.equal(materialsCount(3), '3 materiały');
  assert.equal(materialsCount(11), '11 materiałów');
  assert.equal(materialsCount(22), '22 materiały');
});

test('the catalog finds materials by key, formula and everyday words, without accents', async () => {
  const { search, keyOf, describe, toggleFavorite, matches } = await import('../src/palette.ts');
  const { M } = await import('../src/materials.ts');
  const names = (q: string) => search(q).flatMap(f => f.items);
  assert.ok(names('h2o').includes(M.water) && names('h2o').includes(M.ice) && names('h2o').includes(M.steam));
  assert.deepEqual(names('nacl').sort(), [M.salt, M.brine].sort());
  assert.ok(names('magma').includes(M.lava));
  assert.ok(names('zelazo').includes(M.iron), 'accents never matter');
  assert.ok(names('gravPump').includes(M.gravPump), 'the engine key is searchable');
  assert.equal(keyOf(M.pressedPaste), 'pressedPaste');
  assert.ok(matches(M.hydrogen, 'H2'));
  assert.equal(names('xyzzy').length, 0);
  const metal = describe(M.metal);
  assert.equal(metal.electric, 'przewodzi');
  assert.match(metal.melts ?? '', /°C$/);
  assert.equal(describe(M.water).melts, null, 'water has no lava-forming melt');
  assert.equal(describe(M.ntc).electric, 'powyżej 100 °C');
  assert.deepEqual(toggleFavorite(toggleFavorite([], M.sand), M.lava), [M.sand, M.lava]);
  assert.deepEqual(toggleFavorite([M.sand, M.lava], M.sand), [M.lava]);
});
