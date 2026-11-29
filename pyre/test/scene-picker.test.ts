import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { scenes } from '../src/scenes.ts';
import { packWorld, unpackWorld, decodeWorld } from '../src/snapshot.ts';
import { SCENE_INFO, describeLoadError, sceneName } from '../src/scene-picker.ts';

const failure = (run: () => unknown) => {
  try { run(); } catch (error) { return error; }
  assert.fail('expected the load to fail');
};

test('every scene has a name and a description in the picker', () => {
  for (const [id, name] of scenes) {
    assert.equal(sceneName(id), name);
    assert.ok(SCENE_INFO[id].length > 20, `${id} needs a description`);
  }
  assert.equal(Object.keys(SCENE_INFO).length, scenes.length);
});

test('load errors read as plain advice and always say what went wrong', async () => {
  const good = packWorld(new World(8, 6));
  assert.equal(describeLoadError(failure(() => unpackWorld(new TextEncoder().encode('not a save at all, clearly not').subarray(0, 64)))), 'To nie jest zapis Pyre.');
  assert.equal(describeLoadError(failure(() => unpackWorld(good.subarray(0, 10)))), 'To nie jest zapis Pyre.');
  assert.equal(describeLoadError(failure(() => unpackWorld(good.subarray(0, good.length - 8)))), 'Plik jest uszkodzony.');
  const newer = good.slice();
  newer[4] = 99;
  assert.match(describeLoadError(failure(() => unpackWorld(newer))), /innej wersji Pyre/);
  const alienWorld = new World(8, 6);
  alienWorld.kind[0] = 250; // an id this build has no material for
  assert.match(describeLoadError(failure(() => unpackWorld(packWorld(alienWorld)))), /materiały, których ta wersja/);
  // A file that is not deflate data at all fails in the decoder.
  const garbage = await decodeWorld(new TextEncoder().encode('zepsuty')).then(() => null, error => error);
  assert.equal(describeLoadError(garbage), 'Plik jest uszkodzony.');
});
