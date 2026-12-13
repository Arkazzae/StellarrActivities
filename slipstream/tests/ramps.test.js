import assert from 'node:assert/strict'
import test from 'node:test'
import { Quaternion, Vector3 } from '../src/math.js'
import { car, drive } from '../src/drive.js'
import { boundary, FIELD, RIDE, STEP, UU } from '../src/field.js'
import { followRamp } from '../src/ramps.js'

const up = new Vector3(0, 1, 0)
const forward = new Vector3(0, 0, -1)
const gas = { throttle: 1, pitch: 0 }
const step = (c, input = gas) => drive(c, input, STEP, () => {})

function approach(speed, yaw = 0) {
  const c = car(0)
  c.p.set(45, RIDE, 0)
  c.q.setFromAxisAngle(up, yaw - Math.PI / 2)
  c.v
    .copy(forward)
    .applyQuaternion(c.q)
    .multiplyScalar(speed * UU)
  return c
}

function near(value, expected, tolerance) {
  assert.ok(Math.abs(value - expected) < tolerance, `${value} vs ${expected} ± ${tolerance}`)
}

test('flat turf carries only yaw and leaves forward and sideways speeds unchanged', () => {
  const c = approach(1400)
  c.v.z = -4
  c.spin.set(3, -1.5, 2)
  const velocity = c.v.clone()
  const attitude = c.q.clone()
  followRamp(c, RIDE, up.clone(), STEP)
  assert.ok(c.v.equals(velocity) && c.q.equals(attitude))
  assert.deepEqual(c.spin.toArray(), [0, -1.5, 0])
})

// Reference samples from a native RocketSim run with our box, suspension
// and 24 planar facets per quarter-turn of the 3.85-unit stadium profile.
// A smooth arc follows the average motion, without individual facet impacts.
test('the sill clears the lower ramp and the tyres lose speed under load', () => {
  const normal = new Vector3()
  for (const [speed, tick, x, y, pitch, velocity] of [
    [1400, 72, 56.41, 1.22, 40.36, 1070],
    [1400, 96, 57.6, 3.45, 82.7, 807],
    [2300, 47, 56.73, 1.53, 48.1, 1472],
    [2300, 61, 57.6, 3.49, 83.27, 1219],
  ]) {
    const c = approach(speed)
    for (let i = 0; i < tick; i++) {
      const previous = c.q.clone()
      step(c)
      assert.ok(c.onGround && c.wheelsWithContact.every(Boolean))
      assert.ok(c.q.angleTo(previous) < 0.085)
      assert.ok(up.clone().applyQuaternion(c.q).distanceTo(c.normal) < 1e-6)
      assert.ok(c.spin.length() <= 5.5 + 1e-6)
    }
    near(c.p.x, x, 0.22)
    near(c.p.y, y, 0.24)
    near((180 / Math.PI) * Math.atan2(-c.normal.x, c.normal.y), pitch, 3.5)
    near(c.v.length() / UU, velocity, 115)
    if (pitch < 60) assert.ok(boundary(c.p, normal) > RIDE + 0.05)
  }
})

test('the car rolls into a diagonal wall ride and stops pitching on the straight', () => {
  const c = approach(1400, Math.PI / 6)
  let roll = 0
  for (let i = 0; i < 111; i++) {
    step(c)
    roll = Math.max(roll, Math.abs(c.spin.z))
  }
  assert.ok(roll > 1)
  near(c.p.x, 57.6, 0.15)
  near(c.p.y, 3.56, 0.4)
  near(c.p.z, -8.31, 0.5)
  near(c.v.length() / UU, 797, 120)
  for (let i = 0; i < 24; i++) step(c)
  assert.ok(c.onGround && c.normal.x < -0.999)
  assert.equal(c.spin.x, 0)
  assert.equal(c.spin.z, 0)
})

test('a jump on the bend inherits the previous pitch rate exactly once', () => {
  const c = approach(1400)
  for (let i = 0; i < 76; i++) step(c)
  const before = c.q.clone()
  const rate = c.spin.x
  assert.ok(rate > 3 && rate < 5)
  step(c, { ...gas, jump: true })
  assert.ok(!c.onGround && c.v.dot(c.normal) > 3)
  near(before.angleTo(c.q) / STEP, rate, 0.15)
  near(c.spin.x, rate, 0.15)
})

test('the upper ramp carries the car around the bend before the wheels unload', () => {
  for (const [speed, airborne, clear] of [
    [700, 164, 175],
    [1400, 118, 124],
    [2300, 74, 87],
  ]) {
    const c = approach(speed)
    c.p.set(FIELD.x - RIDE, 20, 0)
    c.normal.set(-1, 0, 0)
    c.q.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2))
    c.v.set(0, speed * UU, 0)
    let release = 0,
      lastWheel = 0
    for (let i = 1; i <= clear + 15; i++) {
      step(c)
      if (!c.onGround && !release) {
        release = i
        assert.ok(c.normal.y < -0.99)
      }
      if (!c.wheelsWithContact.some(Boolean) && !lastWheel) lastWheel = i
      if (release) assert.ok(!c.onGround)
    }
    near(release, airborne, 10)
    near(lastWheel, clear, 10)
    assert.ok(c.v.y < 0)
  }
})

test('crossing the sharp goal lip does not snap the car onto the crossbar', () => {
  const c = approach(2300)
  c.p.set(16.2, RIDE, FIELD.z - 6)
  c.q.setFromAxisAngle(up, (165 * Math.PI) / 180)
  c.v
    .copy(forward)
    .applyQuaternion(c.q)
    .multiplyScalar(2300 * UU)
  const visible = new Quaternion()
  for (let i = 0; i < 85; i++) {
    const previous = visible.multiplyQuaternions(c.settle, c.q).clone()
    step(c)
    assert.ok(visible.multiplyQuaternions(c.settle, c.q).angleTo(previous) < 0.24)
  }
})
