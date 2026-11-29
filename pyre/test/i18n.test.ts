// The English catalog is a mirror of the Polish one: every key, no extras.
// If this test fails, a string was added on one side only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pl } from '../src/i18n/pl.ts';
import { en } from '../src/i18n/en.ts';
import { s } from '../src/i18n.ts';
import { lang } from '../src/lang.ts';

const keys = (value: unknown, path = ''): string[] => {
  if (value === null || typeof value !== 'object') return [path];
  return Object.entries(value).flatMap(([k, v]) => keys(v, path ? path + '.' + k : k));
};

test('en mirrors every pl key and nothing more', () => {
  const a = keys(pl), b = keys(en);
  assert.deepEqual(b, a, 'catalog keys diverged');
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
