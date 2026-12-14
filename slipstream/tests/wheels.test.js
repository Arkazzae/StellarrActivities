import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Quaternion } from '../src/math.js'
import { STEP } from '../src/field.js'
import { UU } from '../src/rocketPhysics.js'
import { airborneWheels, driveWheels } from '../src/wheels.js'

const forward = new Vector3(0, 0, -1),
  right = new Vector3(1, 0, 0),
  up = new Vector3(0, 1, 0)
function car(speed = 0, side = 0) {
  return {
    q: new Quaternion(),
    v: new Vector3(side, 0, -speed),
    spin: new Vector3(),
    steer: 0,
    steeringAngle: 0,
    wheelState: null,
    handbrake: 0,
    leanPitch: 0,
    wheelsWithContact: [true, true, true, true],
  }
}
function near(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected}`)
}
function advance(c, steps, throttle, drift, steer) {
  c.steer = steer
  for (let i = 0; i < steps; i++) {
    const f = forward.clone().applyQuaternion(c.q),
      r = right.clone().applyQuaternion(c.q)
    driveWheels(c, throttle, drift, STEP, f, r)
    c.q.multiply(new Quaternion().setFromAxisAngle(up, STEP * c.spin.y))
  }
}

test('drive torque falls off at engine speed and first acts on the following tick', () => {
  for (const [speed, factor] of [
    [0, 1],
    [700, 0.55],
    [1400, 0.1],
    [1405, 0.05],
    [1410, 0],
    [2000, 0],
  ]) {
    const c = car(speed * UU)
    advance(c, 1, 1, false, 0)
    near(-c.v.z, speed * UU)
    advance(c, 1, 0, false, 0)
    near(-c.v.z, (speed + 1600 * factor * STEP) * UU)
    near(c.spin.y, 0)
  }
  for (const sign of [-1, 1]) {
    const c = car(sign * 0.1)
    advance(c, 16, 0, false, 0)
    near(c.v.z, 0)
  }
})

test('normal braking, coasting and handbrake have different longitudinal forces', () => {
  for (const [gas, drift, decel] of [
    [-1, false, 3500],
    [0, false, 525],
    [0, true, 0],
  ]) {
    const c = car(12)
    advance(c, 2, gas, drift, 0)
    near(-c.v.z, 12 - decel * UU * STEP)
  }
  const c = car()
  c.handbrake = 1
  advance(c, 2, 1, true, 0)
  near(-c.v.z, 800 * UU * STEP)
})

test('a tyre responds to the current skid with the previous contact settings', () => {
  const c = car()
  advance(c, 1, 0, true, 0)
  c.v.x = 12
  advance(c, 1, 0, true, 0)
  const firstDrop = 12 - c.v.x
  assert.ok(firstDrop > 1.8 && firstDrop < 2)
  const speed = c.v.x
  advance(c, 1, 0, true, 0)
  // The full lateral skid measured on tick 2 lowers grip on tick 3.
  assert.ok(speed - c.v.x < firstDrop * 0.2)
})

test('airborne throttle updates the motor at reduced torque and leaves tyre grip intact', () => {
  const c = car()
  advance(c, 1, 0, false, 0)
  c.wheelsWithContact.fill(false)
  c.steer = 1
  airborneWheels(c, 1, false, 0)
  near(c.steeringAngle, 0.53356)
  c.steer = 0
  airborneWheels(c, 1, false, 0)
  near(c.v.length(), 0)
  c.wheelsWithContact.fill(true)
  advance(c, 1, 1, false, 0)
  near(-c.v.z, 400 * UU * STEP)
  advance(c, 1, 1, false, 0)
  near(-c.v.z, (400 + 1600) * UU * STEP)
})

test('front steering interpolates between the road and powerslide curves', () => {
  for (const [speed, angle] of [
    [0, 0.53356],
    [500, 0.3193],
    [1000, 0.18203],
    [1500, 0.1057],
    [1750, 0.08507],
  ]) {
    for (const h of [0, 0.5, 1]) {
      const c = car(-speed * UU)
      c.steer = -0.75
      c.handbrake = h
      driveWheels(c, 0, h > 0, STEP, forward, right)
      const slide = 0.39235 + ((0.1261 - 0.39235) * speed) / 2500
      near(c.steeringAngle, -0.75 * ((1 - h) * angle + h * slide))
      if (!speed) near(c.spin.y, 0)
    }
  }
})

test('the split load from one driven wheel steers the chassis and paired wheels cancel it', () => {
  for (const mask of [0, 1, 2, 3, 7, 15]) {
    const c = car()
    c.wheelsWithContact = [1, 2, 4, 8].map((bit) => !!(mask & bit))
    const count = c.wheelsWithContact.filter(Boolean).length
    advance(c, 2, 1, false, 0)
    near(-c.v.z, count * (count < 3 ? 100 : 400) * UU * STEP)
    if (mask === 1) assert.ok(c.spin.y < 0)
    if (mask === 2) assert.ok(c.spin.y > 0)
    if (mask === 0 || mask === 3 || mask === 15) near(c.spin.y, 0)
  }
})

test('on a bank, traction preserves normal velocity, orientation and independent pitch and roll', () => {
  const c = car(14, 3)
  c.q.setFromAxisAngle(forward, 0.97)
  c.steer = 0.62
  c.wheelsWithContact = [true, false, false, true]
  c.spin.set(2, 0.5, -1)
  c.v.y = -5
  c.v.applyQuaternion(c.q)
  const q = c.q.clone(),
    f = forward.clone().applyQuaternion(q),
    r = right.clone().applyQuaternion(q)
  const n = up.clone().applyQuaternion(q)
  driveWheels(c, 1, false, STEP, f, r)
  driveWheels(c, 1, false, STEP, f, r)
  near(c.v.dot(n), -5)
  near(c.spin.x, 2)
  near(c.spin.z, -1)
  assert.ok(c.spin.y !== 0.5)
  assert.deepEqual(c.q, q)
  assert.deepEqual(f, forward.clone().applyQuaternion(q))
  assert.deepEqual(r, right.clone().applyQuaternion(q))
})

test('mirrored steering produces mirrored yaw and tyre forces build up over several ticks', () => {
  const left = car(20),
    rightTurn = car(20)
  for (const c of [left, rightTurn]) {
    const steer = c === left ? -1 : 1
    advance(c, 2, 1, false, steer)
    const first = c.spin.y
    advance(c, 34, 1, false, steer)
    assert.ok(-c.spin.y * steer > 1.9)
    assert.ok(Math.abs(c.spin.y) > 5 * Math.abs(first))
  }
  near(left.spin.y, -rightTurn.spin.y)
  near(left.v.x, -rightTurn.v.x)
  near(left.v.z, rightTurn.v.z)
})

test('a broadside skid retains lateral momentum while the throttle pulls the car forward', () => {
  for (const sign of [-1, 1]) {
    const c = car(0, 18 * sign)
    c.handbrake = 1
    advance(c, 120, 1, true, 0)
    const heading = forward.clone().applyQuaternion(c.q)
    assert.ok(c.v.dot(heading) > 11)
    assert.ok(c.v.x * sign > 5)
    c.handbrake = 0
    advance(c, 60, 1, false, 0)
    assert.ok(c.v.angleTo(forward.clone().applyQuaternion(c.q)) < 0.01)
  }
})

test('leaving reverse restores forward steering while the handbrake stays held', () => {
  const c = car(-15)
  c.handbrake = 1
  advance(c, 360, 1, true, 0)
  assert.ok(-c.v.z > 7)
  advance(c, 30, 1, true, 1)
  assert.ok(c.spin.y < 0 && forward.clone().applyQuaternion(c.q).x > 0.1)
})

// Measured with RocketSim at 120 Hz on a flat plane using the Slipstream
// chassis, wheel mounts and ride height. Speeds are in UU/s, yaw in rad/s.
test('entry, sustained powerslide and steering release follow the reference trajectory', () => {
  const c = car(1500 * UU)
  const checkpoints = [
    // Tick, initial-forward velocity, initial-right velocity, yaw to the right
    [2, 1498.65088, 12.71555, 0.272531],
    [21, 1450.12293, 282.10376, 1.914789],
    [44, 1256.88269, 636.06781, 2.791305],
    [90, 893.54334, 833.50183, 2.754888],
    [91, 883.85638, 836.34961, 2.743243],
    [120, 269.26428, 715.91602, 1.859127],
    [150, -372.59985, 295.4054, 0.447067],
    [240, -953.24432, 455.45816, 0.000001],
  ]
  let step = 0
  for (const [tick, vf, vr, yaw] of checkpoints) {
    while (step < tick) {
      const drift = step >= 20 && step < 90
      c.handbrake = Math.max(0, Math.min(1, c.handbrake + STEP * (drift ? 5 : -2)))
      advance(c, 1, 1, drift, step < 90 ? 1 : 0)
      step++
    }
    near(-c.v.z / UU, vf, 0.02)
    near(c.v.x / UU, vr, 0.02)
    near(-c.spin.y, yaw, 0.0001)
  }
})

test('coasting switches to the stopping brake before rolling to rest', () => {
  const c = car(500 * UU)
  advance(c, 111, 0, false, 0)
  near(-c.v.z / UU, 18.74949, 0.01)
  advance(c, 1, 0, false, 0)
  near(-c.v.z / UU, -4.94563, 0.01)
  advance(c, 12, 0, false, 0)
  near(c.v.z, 0, 1e-7)
})
