import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import type { EventArgs, WorldEventLog } from '../game/types.ts';
import { OMENS } from '../sim/sky.ts';
import { TECH_TREE } from '../sim/tech.ts';
import { epochString, eventText, factorLabel, setLang, t, techString } from './i18n.ts';
import { EVENTS_EN, EVENTS_PL } from './strings/events.ts';

const LANGS = ['pl', 'en'] as const;
const folder = new URL('../sim/', import.meta.url);
const source = readdirSync(folder).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
  .map((name) => readFileSync(new URL(name, folder), 'utf8')).join('\n');
const types = readFileSync(new URL('../game/types.ts', import.meta.url), 'utf8');

/** The members of a string union in types.ts. */
function union(name: string): string[] {
  const block = new RegExp(`export type ${name} =([^;]+);`).exec(types)?.[1] ?? '';
  return [...block.matchAll(/'([^']+)'/g)].map((match) => match[1]);
}

const KINDS: Readonly<Record<string, readonly string[]>> = {
  omen_: OMENS.map((omen) => omen.id),
  // A realm that breaks away is news of its own, so its war needs no declaration.
  war_: union('WarKind').filter((kind) => kind !== 'independence' && kind !== 'civil_war'),
  siege_: ['horde', 'undead', 'demons', 'bandits'],
};
const SAMPLES: Readonly<Record<string, string | number>> = { building: 'citadel', race: 'orcs', tech: 'masonry', era: 2 };
const NUMBERS = new Set(['size', 'count', 'years', 'gold', 'dead', 'reign']);

/** Every event the simulation can record, with the arguments that call gives it. */
function recorded(): Map<string, EventArgs> {
  const found = new Map<string, EventArgs>();
  for (const [call, first, rest] of source.matchAll(/\brecord\(\s*sim,((?:[^,`]|`[^`]*`)+),([\s\S]*?)\);/g)) {
    const args: EventArgs = {};
    const given = /\{([\s\S]*)\}/.exec(rest)?.[1] ?? '';
    for (const [, name] of given.matchAll(/(?:^|[,{])\s*(\w+)(?=\s*[:,}]|\s*$)/g)) args[name] = SAMPLES[name] ?? (NUMBERS.has(name) ? 12 : 'Oakbury');
    const keys = [...first.matchAll(/(=== )?'([a-z_]+)'/g)].filter((match) => !match[1]).map((match) => match[2]);
    for (const [, prefix] of first.matchAll(/`([a-z_]+)\$\{/g)) keys.push(...(KINDS[prefix] ?? []).map((kind) => prefix + kind));
    // `applyPower` records a bomb under the name of the power.
    if (first.trim() === 'power') keys.push('nuke', 'tsar');
    // `secede` tells of a revolt by its kind.
    if (first.trim() === 'kind') keys.push('independence', 'civil_war');
    assert.ok(keys.length > 0, `no key understood in ${call}`);
    for (const key of keys) found.set(key, args);
  }
  return found;
}

const event = (key: string, args: EventArgs): WorldEventLog => ({ id: 1, year: 2, kind: 'kingdom', key, args, x: 0, y: 0, weight: 1 });

test('everything the simulation records has a sentence in both languages', () => {
  const keys = recorded();
  assert.ok(keys.size >= 60, `found ${keys.size} keys`);
  for (const key of keys.keys()) {
    assert.ok(EVENTS_PL[key], `no Polish sentence for ${key}`);
    assert.ok(EVENTS_EN[key], `no English sentence for ${key}`);
  }
  assert.deepEqual(Object.keys(EVENTS_PL).filter((key) => !keys.has(key)), [], 'sentences nobody tells');
  assert.deepEqual(Object.keys(EVENTS_PL).sort(), Object.keys(EVENTS_EN).sort());
});

test('sentences read whole: no gaps, no raw vocabulary', () => {
  for (const lang of LANGS) {
    setLang(lang);
    for (const [key, args] of recorded()) {
      const text = eventText(event(key, args));
      assert.doesNotMatch(text, /undefined|NaN|\bcitadel\b|\borcs\b|\bmasonry\b|[{}]/, `${lang} ${key}: ${text}`);
      assert.ok(text.length > 8, `${lang} ${key}: ${text}`);
    }
  }
  assert.equal(eventText({ ...event('gone', {}), text: 'Dawny wpis' }), 'Dawny wpis', 'lines of older saves show as stored');
});

test('relation factors, tasks, war kinds and omens have names in both languages', () => {
  const factors = new Set([...source.matchAll(/\badd\('([a-z_]+)'/g), ...source.matchAll(/label: '([a-z_]+)'/g)].map((match) => match[1]));
  assert.ok(factors.size >= 9, `found ${factors.size} factors`);
  for (const lang of LANGS) {
    setLang(lang);
    for (const factor of factors) assert.notEqual(factorLabel(factor), factor, `${lang} factor ${factor}`);
    const keys = [
      ...union('UnitTask').map((id) => `task.${id}`), ...union('WarKind').map((id) => `diplo.warKind.${id}`),
      ...union('UnitRole').map((id) => `creature.${id}`), ...union('TraitId').map((id) => `creature.${id}`),
      ...union('CreatureKind').map((id) => `creature.${id}`), ...union('BuildingKind').map((id) => `building.${id}`),
      ...OMENS.flatMap((omen) => [`omen.${omen.id}`, `omen.${omen.id}.desc`]),
    ];
    for (const key of keys) assert.notEqual(t(key), key, `${lang}: ${key}`);
    for (const tech of TECH_TREE) assert.notEqual(techString(tech.id).name, tech.id, `${lang}: ${tech.id}`);
    for (const era of [1, 2, 3, 4]) assert.ok(epochString(era).name);
  }
});
