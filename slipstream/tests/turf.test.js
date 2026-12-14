import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3, Quaternion } from '../src/math.js'
import { BALL, FIELD, RIDE } from '../src/field.js'
import { group, paint, random } from '../src/art.js'
import { turf } from '../src/turf.js'
import { pads } from '../src/pickups.js'

function setup(pickups = []) {
  const scene = group()
  const camera = new PerspectiveCamera(75.5, 16 / 9, 0.045, 1900)
  const car = { p: new Vector3(0, RIDE, 0), q: new Quaternion() }
  const ball = { p: new Vector3(2.5, BALL, 0.5) }
  const update = turf(scene, paint(), pickups, random(41))
  function frame(x = 0, y = 2.5) {
    camera.position.set(x, y, 4)
    camera.lookAt(x, 0, 0)
    update(camera, [car], ball)
  }
  return { frame, car, ball, scene, grass: scene.children[0] }
}

test('the turf pool stays world-anchored across a tile boundary and culls at altitude', () => {
  const { scene, grass, frame } = setup()
  assert.equal(scene.children.length, 1)
  assert.equal(grass.visible, false)
  const tiles = grass.children
  assert.ok(tiles.every((p) => !p.castShadow && p.receiveShadow))
  assert.equal(new Set(tiles.map((p) => p.geometry)).size, 1)
  const geometry = tiles[0].geometry
  assert.ok(geometry.positions.length > 0)
  assert.equal(geometry.positions.length, geometry.normals.length)
  assert.equal(geometry.positions.length * 4, geometry.colors.length * 3)
  function nearby() {
    return tiles
      .filter((p) => p.visible && Math.abs(p.position.x) < 1 && Math.abs(p.position.z) < 1)
      .map((p) => [p.position.x, p.position.z, ...p.uvTransform])
  }
  frame(-0.001)
  assert.ok(tiles.some((p) => !p.visible))
  const before = nearby()
  assert.equal(before.length, 4)
  frame(0.001)
  assert.deepEqual(nearby(), before)
  frame(0, 20)
  assert.equal(grass.visible, false)
})

test('blades around both pickup sizes have a physical cutout and sample the ground atlas at the root', () => {
  const { grass, frame } = setup([
    { x: 0, z: 0, big: true },
    { x: 4, z: 0, big: false },
  ])
  frame()
  const visible = grass.children.filter((p) => p.visible)
  for (const [x, radius, size] of [
    [0, 1.27, 4],
    [4, 0.66, 2],
  ]) {
    const patches = visible.filter(
      (p) => Math.abs(p.position.x - x) < size / 2 && Math.abs(p.position.z) < size / 2,
    )
    assert.equal(patches.length, 1)
    const [patch] = patches
    const [su, sv, ou, ov] = patch.uvTransform
    const { uvs, positions, indices } = patch.geometry
    assert.ok(indices.every((i) => i < positions.length / 3))
    for (let i = 0; i < uvs.length; i += 2) {
      const worldX = (ou + uvs[i] * su - 0.5) * 2 * FIELD.x
      const worldZ = (ov + uvs[i + 1] * sv - 0.5) * 2 * FIELD.z
      assert.ok(Math.hypot(worldX - x, worldZ) >= radius - 1e-5)
    }
  }
})

test('ground pressure follows the ball and ignores a demolished or airborne car', () => {
  const { car, ball, grass, frame } = setup()
  frame()
  const height = (x) =>
    grass.children.find((p) => p.visible && p.position.x === x && p.position.z === 0.5).scale.y
  assert.ok(height(0.5) < 0.5)
  assert.ok(height(2.5) < 0.5)
  car.demoTime = 1
  ball.p.y += 1
  frame()
  assert.equal(height(0.5), 1)
  assert.equal(height(2.5), 1)
  car.demoTime = 0
  car.p.y = 3
  frame()
  assert.equal(height(0.5), 1)
  car.p.set(2, RIDE, 0)
  frame()
  assert.ok(height(2.5) < 0.5)
})

test('the pad display follows cooldowns and resumes both large rotors after a reset', () => {
  const scene = group()
  const list = [
    { x: 0, z: 0, big: true, cool: 0 },
    { x: 4, z: 0, big: false, cool: 0 },
  ]
  const update = pads(scene, list)
  const [big, small] = scene.children.filter((p) => p.children.length)
  const rotors = scene.children.filter((p) => p.position.y > 0.8 && !p.billboard)
  assert.equal(rotors.length, 2)
  const original = rotors.map((p) => p.quaternion.clone())
  update(list, 1)
  assert.ok(rotors.every((p, i) => !p.quaternion.equals(original[i])))
  list[0].cool = 7.5
  list[1].cool = 2
  update(list, 2)
  assert.ok(rotors.every((p) => !p.visible))
  function charging(base) {
    return base.children.filter((p) => p.material.color.getHex() === 0x4bd5ff).length
  }
  assert.equal(charging(big), 3)
  assert.equal(charging(small), 6)
  update(
    list.map((p) => ({ ...p, cool: 0 })),
    3,
  )
  assert.ok(rotors.every((p) => p.visible))
  assert.equal(charging(big), 0)
})
