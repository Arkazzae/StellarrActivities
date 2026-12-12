import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene, ShaderMaterial, Vector3, Quaternion } from 'three'
import { BALL, RIDE } from '../src/field.js'
import { turf } from '../src/turf.js'

function setup() {
  const scene = new Scene()
  const camera = new PerspectiveCamera(75.5, 16 / 9, 0.045, 1900)
  const car = { p: new Vector3(0, RIDE, 0), q: new Quaternion() }
  const ball = { p: new Vector3(0, BALL, 0) }
  let seed = 41
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const update = turf(scene, new ShaderMaterial(), [{ x: 0, z: 0, big: true }], rand)
  function frame(x = 0, y = 2.5) {
    camera.position.set(x, y, 4)
    camera.lookAt(x, 0, 0)
    camera.updateMatrixWorld()
    update(camera, [car], ball)
  }
  return { frame, car, ball, scene, grass: scene.children[0] }
}

test('one turf batch stays anchored across a camera tile boundary and culls at altitude', () => {
  const { scene, grass, frame } = setup()
  const geo = grass.geometry
  assert.equal(scene.children.length, 1)
  assert.equal(grass.visible, false)
  assert.ok(geo.isInstancedBufferGeometry)
  assert.ok(!grass.castShadow && grass.receiveShadow)
  const { tile, pad } = geo.attributes
  function nearby() {
    const visible = []
    for (let i = 0; i < geo.instanceCount; i++) {
      if (Math.abs(tile.getX(i)) > 1 || Math.abs(tile.getY(i)) > 1) continue
      assert.equal(pad.getX(i), 0)
      assert.equal(pad.getY(i), 0)
      assert.ok(pad.getZ(i) > 1.23)
      visible.push([tile.getX(i), tile.getY(i), tile.getZ(i), tile.getW(i), pad.getW(i)])
    }
    return visible
  }
  frame(-0.001)
  assert.ok(geo.instanceCount < tile.count)
  const before = nearby()
  assert.ok(before.length >= 4)
  frame(0.001)
  assert.deepEqual(nearby(), before)
  frame(0, 20)
  assert.equal(grass.visible, false)
  assert.equal(geo.instanceCount, 0)
})

test('ground pressure follows the ball and ignores a demolished or airborne car', () => {
  const { car, ball, grass, frame } = setup()
  const { rimA, rimB, orb } = grass.material.uniforms
  frame()
  assert.equal(rimA.value.x, car.p.x)
  assert.ok(rimB.value.x > 100)
  assert.equal(orb.value.y, 0)
  car.demoTime = 1
  ball.p.y += 1
  frame()
  assert.ok(rimA.value.x > 100)
  assert.ok(orb.value.y > 1)
  car.demoTime = 0
  car.p.y = 3
  frame()
  assert.ok(rimA.value.x > 100)
  car.p.set(2, RIDE, 3)
  frame()
  assert.deepEqual(rimA.value.toArray().slice(0, 2), [2, 3])
})
