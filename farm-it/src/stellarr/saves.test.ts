import assert from 'node:assert/strict';
import test from 'node:test';
import { createCampaignFarmState, harvestTile } from '../game/farmEngine.ts';
import { encodeFarm } from './codec.ts';
import { DEFAULT_SETTINGS, Saves, type PersonalSave, type SaveIssue } from './saves.ts';

function campaign(code: string): PersonalSave {
  return {
    version: 1,
    farm: encodeFarm(createCampaignFarmState()),
    code,
    settings: { ...DEFAULT_SETTINGS },
    coop: { claimed: [], pending: {} },
  };
}

test('overlapping autosaves and a reset use successive revisions and keep the latest campaign', async () => {
  let release!: () => void;
  const finish = new Promise<void>(resolve => { release = resolve; });
  const writes: [number, unknown][] = [];
  const saves = new Saves({ progress: {
    load: async () => ({ revision: 3, data: campaign('original') }),
    async save(data, revision) {
      writes.push([revision, data.code]);
      await finish;
      return revision + 1;
    },
  } });
  await saves.load();
  const first = saves.save(campaign('running'));
  await Promise.resolve();
  const second = saves.save(campaign('paused'));
  const reset = campaign('reset');
  const third = saves.save(reset);
  assert.deepEqual(writes, [[3, 'running']]);
  release();
  await Promise.all([first, second, third]);
  await saves.save(structuredClone(reset));
  assert.deepEqual(writes, [[3, 'running'], [4, 'reset']]);
});

test('a stale device never retries with a revision belonging to another campaign', async () => {
  let calls = 0;
  let loads = 0;
  const issues: (SaveIssue | null)[] = [];
  const saves = new Saves({ progress: {
    load: async () => ({ revision: ++loads, data: campaign('other device') }),
    async save() {
      calls++;
      throw Object.assign(new Error('Progress changed.'), { status: 409 });
    },
  } }, issue => issues.push(issue));
  await saves.load();
  await saves.save(campaign('older'));
  await saves.save(campaign('later autosave'));
  assert.equal(calls, 1);
  assert.equal(loads, 1);
  assert.equal(issues.at(-1), 'conflict');
});

test('a failed load or unknown version cannot be overwritten, even after starting over', async t => {
  t.mock.method(console, 'warn', () => {});
  for (const data of [null, { version: 2 }]) {
    const issues: (SaveIssue | null)[] = [];
    let writes = 0;
    const saves = new Saves({ progress: {
      async load() {
        if (!data) throw new Error('Offline');
        return { revision: 9, data };
      },
      async save() { return ++writes; },
    } }, issue => issues.push(issue));
    assert.equal(await saves.load(), null);
    saves.confirmNewCampaign();
    await saves.save(campaign('empty'));
    assert.equal(writes, 0);
    assert.deepEqual(issues, ['read']);
  }
});

test('only an explicit new campaign can replace a damaged farm, at its own revision', async () => {
  const revisions: number[] = [];
  const saves = new Saves({ progress: {
    load: async () => ({ revision: 9, data: { ...campaign('broken'), farm: { w: 5 } } }),
    async save(_data, revision) {
      revisions.push(revision);
      return revision + 1;
    },
  } });
  assert.equal(await saves.load(), null);
  assert.equal(saves.damaged, true);
  await saves.save(campaign('sandbox autosave'));
  assert.deepEqual(revisions, []);
  saves.confirmNewCampaign();
  await saves.save(campaign('fresh campaign'));
  assert.equal(saves.damaged, false);
  assert.deepEqual(revisions, [9]);
});

test('a failed write is reported and the next smaller save can recover', async t => {
  t.mock.method(console, 'warn', () => {});
  const issues: (SaveIssue | null)[] = [];
  const revisions: number[] = [];
  const saves = new Saves({ progress: {
    load: async () => ({ revision: 0, data: null }),
    async save(data, revision) {
      revisions.push(revision);
      if (data.code === 'long') throw Object.assign(new Error('Too large'), { status: 413 });
      return revision + 1;
    },
  } }, issue => issues.push(issue));
  await saves.load();
  await saves.save(campaign('long'));
  assert.equal(issues.at(-1), 'size');
  await saves.save(campaign('short'));
  assert.deepEqual(revisions, [0, 0]);
  assert.equal(issues.at(-1), null);
});

test('loading keeps campaign progress and known payouts, without replaying transient effects', async () => {
  const farm = createCampaignFarmState();
  harvestTile(farm);
  const old = campaign('harvest()');
  old.settings.timeScale = 25;
  old.coop.pending = { Hay: 4, missing: 3, Wood: -1 };
  old.farm = encodeFarm(farm);
  const saves = new Saves({ progress: {
    load: async () => ({ revision: 1, data: old }),
    save: async () => 2,
  } });
  const loaded = await saves.load();
  assert.equal(loaded?.settings.timeScale, 1);
  assert.deepEqual(loaded?.coop.pending, { Hay: 4 });
  assert.equal(loaded?.code, 'harvest()');
  const restored = saves.farmFrom(loaded);
  assert.deepEqual(restored?.inventory, farm.inventory);
  assert.deepEqual(restored?.events, []);
  assert.deepEqual(saves.farmSave(farm).ev, []);
  assert.equal(farm.events.length, 1);
});

test('another tab changing browser storage stops this tab from replacing its save', async t => {
  let raw: string | null = null;
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => raw,
    setItem: (_key: string, value: string) => { raw = value; },
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  const first = new Saves(null);
  const issues: (SaveIssue | null)[] = [];
  const second = new Saves(null, issue => issues.push(issue));
  await first.load();
  await second.load();
  const current = campaign('current');
  await first.save(current);
  await second.save(campaign('stale'));
  assert.equal(issues.at(-1), 'conflict');
  assert.deepEqual(await new Saves(null).load(), current);
});
