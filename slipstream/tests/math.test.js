import test from 'node:test'
import assert from 'node:assert/strict'
import { updateCamera } from 'zorzajs'
import { mat4 } from 'zorzajs/core'
import { PerspectiveCamera, Quaternion, Vector3 } from '../src/math.js'

// The camera contract needs only its math buffers for CPU projection tests.
function renderCamera() {
  return {
    projection: 'perspective',
    position: new Float32Array(3),
    target: new Float32Array(3),
    up: new Float32Array(3),
    view: mat4.create(),
    proj: mat4.create(),
    viewProj: mat4.create(),
    invViewProj: mat4.create(),
    planes: new Float32Array(24),
  }
}

test('HUD and Zorza line up with a menu offset, render scaling and normal play', () => {
  const view = new PerspectiveCamera(66, 16 / 9, 0.045, 1900)
  const camera = renderCamera()
  const focus = new Vector3(3.88, 4.1, -8.7)
  view.position.set(-11, 6, 8)
  view.lookAt(focus)
  view.setViewOffset(1280, 720, -228, 70, 1280, 720)
  for (const width of [960, 1920, 1280]) {
    const height = (width * 9) / 16
    if (width === 1280) {
      view.clearViewOffset()
      view.rotation.set(-0.2, -0.75, 0.3, 'YXZ')
      view.updateMatrixWorld()
    }
    updateCamera(view.syncTo(camera, width, height), width, height)
    const hud = focus.clone().project(view)
    const scene = focus.clone().applyMatrix4(camera.viewProj)
    assert.ok(Math.abs(hud.x - scene.x) < 1e-6 && Math.abs(hud.y - scene.y) < 1e-6)
    if (view.view) {
      assert.ok(Math.abs(hud.x - 228 / 640) < 1e-6 && Math.abs(hud.y - 70 / 360) < 1e-6)
    } else assert.equal(camera.safeArea, undefined)
  }
  const behind = view.getWorldDirection(new Vector3()).negate().add(view.position)
  assert.ok(behind.project(view).z > 1)
})

test('simulation vectors stay double precision through indexed writes and in-place rotations', () => {
  const start = new Vector3(1 + 2 ** -44, -2, 3)
  const buffer = start.toArray(new Float64Array(6), 2)
  assert.ok(start.equals(new Vector3().fromArray(buffer, 2)))
  const axis = new Vector3(0, 1, 0)
  const q = new Quaternion().setFromUnitVectors(axis, axis.clone().negate())
  assert.ok(axis.clone().applyQuaternion(q).equals(axis.clone().negate()))
  const turn = new Quaternion().setFromAxisAngle(axis, 0.73)
  const v = start.clone().applyQuaternion(turn).applyQuaternion(q)
  assert.ok(v.distanceTo(start.clone().applyQuaternion(turn.premultiply(q))) < 1e-13)
})
