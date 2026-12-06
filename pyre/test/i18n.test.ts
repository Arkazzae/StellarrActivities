// The English catalog is a mirror of the Polish one: every key, no extras.
// If this test fails, a string was added on one side only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pl } from '../src/i18n/pl.ts';
import { en } from '../src/i18n/en.ts';
import { s } from '../src/i18n.ts';
import { lang } from '../src/lang.ts';
import { M, materials } from '../src/materials.ts';
import { EN } from '../src/materials-en.ts';

const keys = (value: unknown, path = ''): string[] => {
  if (value === null || typeof value !== 'object') return [path];
  return Object.entries(value).flatMap(([k, v]) => keys(v, path ? path + '.' + k : k));
};

test('en mirrors every pl key and nothing more', () => {
  const a = keys(pl), b = keys(en);
  assert.deepEqual(b, a, 'catalog keys diverged');
});

// The material table is a mirror too: materials.ts falls back to the Polish
// name and an empty description when an English entry is missing, so drift
// would hide behind that fallback instead of failing loudly. This test keeps
// the English table in material-id step with the Polish one.
test('every material carries an English name and description in step with the Polish one', () => {
  const ids = Object.values(M);
  assert.equal(EN.length, ids.length, 'the English table drifted out of material-id order');
  assert.equal(materials.length, ids.length, 'the Polish table drifted out of material-id order');
  for (const id of ids) {
    const en = EN[id];
    assert.ok(en, `material ${id} has no English entry`);
    assert.ok(en[0].length > 0, `material ${id} has no English name`);
    // The test enforces presence-parity: a material describes itself in both
    // tongues or in neither, never one alone. Air is the known neither — the
    // void carries no description in either language.
    const plHas = (materials[id].info || '').length > 0;
    const enHas = en[1].length > 0;
    assert.equal(enHas, plHas,
      `material ${id} (${materials[id].name}) describes itself in one language only`);
  }
});

test('s reads the live language and flips when the session locale changes', () => {
  const restore = lang.get();
  try {
    lang.set('pl');
    assert.equal(s.tools.draw, 'Pędzel');
    assert.equal(s.panel.countInFamilies(98, 12), '98 w 12 rodzinach');
    lang.set('en');
    assert.equal(s.tools.draw, 'Brush');
    assert.equal(s.panel.countInFamilies(98, 12), '98 in 12 families');
    const later = s.library.fileFailed;
    lang.set('pl');
    assert.match(later('x.osyp', 'Bo pliku uszkodzony.'), /^Nie da się otworzyć/, 'a captured function follows the new language');
    // Arrays must stay real arrays: .map and destructuring are used by callers.
    assert.ok(Array.isArray(s.shortcuts.rows), 'rows stay an array');
    assert.equal(s.shortcuts.rows.map(r => r[1]).join(' ').includes('Pędzel'), true);
  } finally {
    lang.set(restore);
  }
});
