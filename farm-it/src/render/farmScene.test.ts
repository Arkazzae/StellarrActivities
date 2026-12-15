import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createInitialFarmState, despawnExtraDrones, fillFieldWithEntity, setFarmGridSize, spawnFarmDrone } from '../game/farmEngine.ts';
import { islandDimensions } from '../scene/floatingIsland.ts';
import { FarmScene } from './farmScene.ts';
import type { FarmRenderer } from './renderer.ts';

// Keep Zorza's camera controls, substituting only the DOM and the GPU instance table.
function fixture(t: TestContext, reducedMotion = false) {
  const farm = createInitialFarmState();
  const canvas = Object.assign(new EventTarget(), { style: {}, dataset: {}, clientWidth: 960, clientHeight: 640 });
  const viewport = Object.assign(new EventTarget(), {
    innerWidth: canvas.clientWidth, innerHeight: canvas.clientHeight, matchMedia: () => ({ matches: reducedMotion }),
  });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: viewport });
  const camera = {
    projection: 'perspective', near: 0.25, aspect: 1, fovY: Math.PI * 40 / 180,
    position: new Float32Array(3), target: new Float32Array(3), up: Float32Array.of(0, 1, 0),
    view: new Float32Array(16), proj: new Float32Array(16), viewProj: new Float32Array(16),
    invViewProj: new Float32Array(16), planes: new Float32Array(24),
  };
  let update: ((dt: number) => void) | null = null;
  const instances = new Map<number, { name: string; visible: boolean }>();
  let id = 0;
  const renderer = {
    canvas, camera, worldSize: farm.worldSize,
    content: {
      meshInfo: {}, meshes: [{ submeshes: [{ material: 1 }] }],
      registry: { mesh: { tile: 0 }, material: {} }, eyeMaterial: {},
    },
    scene: {
      spawn(name: string) {
        instances.set(++id, { name, visible: true });
        return id;
      },
      setVisible(handle: number, visible: boolean) {
        const instance = instances.get(handle);
        if (instance) instance.visible = visible;
      },
      setTransform() {}, setTransformAxes() {}, setMaterial() {}, setTint() {},
    },
    engine: {
      start(_scene: unknown, _camera: unknown, tick: (dt: number) => void) { update = tick; },
      stop() { update = null; },
    },
    async rebuild(size: number) {
      await Promise.resolve();
      this.engine.stop();
      instances.clear();
      this.worldSize = size;
      return true;
    },
    resize() {}, dispose() {},
  };
  const scene = new FarmScene(canvas as unknown as HTMLElement, renderer as unknown as FarmRenderer,
    farm, () => ({ farm, events: [] }));
  scene.setScreenState('playing');
  t.after(() => {
    scene.dispose();
    Reflect.deleteProperty(globalThis, 'window');
  });
  return {
    farm, canvas, camera, scene,
    frame() { assert.ok(update, 'a scene must be running'); update(1 / 60); },
    visible(name: string) { return [...instances.values()].filter(i => i.name === name && i.visible).length; },
  };
}

test('crops and drones become visible again when their slots are reused', t => {
  const { farm, frame, visible } = fixture(t);
  farm.maxDrones = 2;
  spawnFarmDrone(farm);
  fillFieldWithEntity(farm, 'Carrot');
  frame();
  despawnExtraDrones(farm);
  fillFieldWithEntity(farm, 'Bush');
  frame();
  assert.equal(visible('crop.carrotRoots'), 0);
  assert.equal(visible('drone.body'), 1);
  spawnFarmDrone(farm);
  fillFieldWithEntity(farm, 'Carrot');
  frame();
  assert.equal(visible('crop.carrotRoots'), 9);
  assert.equal(visible('drone.body'), 2);
  assert.equal(visible('drone.rotor'), 8);
});

test('a full swarm can be replaced in a single frame', t => {
  const { farm, frame, visible } = fixture(t);
  farm.maxDrones = 16;
  for (let i = 0; i < 2; i++) {
    despawnExtraDrones(farm);
    for (let d = 1; d < 16; d++) spawnFarmDrone(farm);
    frame();
    assert.equal(visible('drone.body'), 16);
  }
});

test('rapid resizes keep the loop running and rebuild the whole fence without inactive drones', async t => {
  const { farm, frame, visible } = fixture(t);
  farm.maxDrones = 2;
  spawnFarmDrone(farm);
  frame();
  despawnExtraDrones(farm);
  frame();
  setFarmGridSize(farm, 5);
  frame();
  setFarmGridSize(farm, 10);
  await setImmediate();
  frame();
  await setImmediate();
  frame();
  assert.equal(visible('tile'), 100);
  assert.equal(visible('fence.post'), islandDimensions(10).fenceSegments * 4);
  assert.equal(visible('fence.rail'), islandDimensions(10).fenceSegments * 8);
  assert.equal(visible('drone.body'), 1);
});

test('the first wheel event after automatic framing zooms the camera', t => {
  const { canvas, camera, frame } = fixture(t);
  frame();
  const distance = () => Math.hypot(...camera.position.map((p, i) => p - camera.target[i]));
  const before = distance();
  canvas.dispatchEvent(Object.assign(new Event('wheel'), { deltaY: -120, offsetX: 480, offsetY: 320 }));
  frame();
  assert.ok(distance() < before - 0.01);
});

test('reduced motion keeps the title camera still', t => {
  const { scene, camera, frame } = fixture(t, true);
  scene.setScreenState('title');
  frame();
  const before = camera.position.slice();
  frame();
  assert.deepEqual(camera.position, before);
});
