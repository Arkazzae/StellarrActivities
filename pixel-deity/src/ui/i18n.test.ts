import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { factorLabel, setLang, t } from './i18n.ts';

test('every relation factor the simulation emits has an English label', () => {
  const source = readFileSync(new URL('../game/diplomacy.ts', import.meta.url), 'utf8');
  const block = source.slice(source.indexOf('factors.push'), source.lastIndexOf('factors.push') + 200);
  const labels = new Set<string>();
  for (const match of block.matchAll(/'([^']+)'/g)) {
    if (/^[A-ZŁŚŻŹ]/.test(match[1])) labels.add(match[1]);
  }
  assert.ok(labels.size >= 10, `found ${labels.size} labels`);
  setLang('en');
  for (const label of labels) {
    assert.notEqual(factorLabel(label), label, `untranslated factor "${label}"`);
  }
  assert.equal(factorLabel('Rozejm do roku 12'), 'Truce until year 12');
  setLang('pl');
});

test('roles and traits shown in the inspector resolve in both languages', () => {
  for (const lang of ['pl', 'en'] as const) {
    setLang(lang);
    for (const id of ['villager', 'soldier', 'archer', 'king', 'wild', 'monster',
      'strong', 'giant', 'swift', 'wise', 'blessed', 'fireproof', 'immortal', 'mad']) {
      assert.notEqual(t(`creature.${id}`), `creature.${id}`, `${lang}: creature.${id}`);
    }
  }
});
