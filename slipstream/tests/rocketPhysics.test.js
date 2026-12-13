import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '../src/math.js'
import { car, drive } from '../src/drive.js'
import { STEP, RIDE, GRAVITY, MAX_SPEED, FIELD, BALL } from '../src/field.js'
import {
  UU,
  updateBoost,
  updateSupersonic,
  dodgeImpulse,
  flipTorque,
  airTorque,
} from '../src/rocketPhysics.js'
import { updatePads } from '../src/pads.js'
import { wheelContact, ballSupportsCar } from '../src/suspension.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} vs ${b}`)
const tick = (c, input = {}) => drive(c, input, STEP, () => {})

test('a one-tick boost tap burns for 100 ms, using the current surface on each step', () => {
  const c = car(0)
  for (let i = 0; i < 12; i++) {
    c.onGround = i < 6
    near(updateBoost(c, i === 0, STEP) / UU, (i < 6 ? 2975 : 3175) / 3)
    assert.equal(c.boosting, true)
  }
  near(c.boost, 30)
  near(updateBoost(c, false, STEP), 0)
  assert.equal(c.boosting, false)
  c.boost = 100
  for (let i = 0; i < 360; i++) updateBoost(c, true, STEP)
  assert.equal(c.boost, 0)
  assert.equal(updateBoost(c, true, STEP), 0)
})

test('supersonic has a lower retain threshold for the first second only', () => {
  const c = car(0)
  function check(speed, expected) {
    c.v.z = speed * UU
    updateSupersonic(c, STEP)
    assert.equal(c.supersonic, expected)
  }
  check(2199, false)
  check(2200, true)
  for (let i = 1; i < 120; i++) check(2100, true)
  check(2199, false)
  check(2200, true)
  check(2099, false)
})

test('initial springs support takeoff, then extended tyres add downforce for four more ticks', () => {
  const c = car(0)
  let velocity = (875 / 3) * UU
  for (let i = 0; i < 24; i++) {
    tick(c, { jump: i === 0, held: true })
    const weight = i === 0 ? 0 : i < 5 ? 1.5 : 1
    velocity += STEP * ((4375 / 3) * UU * (i < 3 ? 0.62 : 1) - GRAVITY * weight)
    assert.equal(c.wheelsWithContact.filter(Boolean).length, i < 5 ? 4 : 0)
    near(c.v.y, velocity)
  }
  tick(c, { held: true })
  near(c.v.y, velocity - STEP * GRAVITY)
})

test('dodge strength depends on signed forward velocity, including reversing and sideways movement', () => {
  const out = new Vector3()
  for (const [speed, forward, lateral, x, z] of [
    [0, 1, 0, 0, -500],
    [0, -1, 0, 0, (500 * 16) / 15],
    [2300, 0, 1, 950, 0],
    [1150, 0, -1, -725, 0],
    [2300, -1, 0, 0, (1250 * 16) / 15],
    [-2300, -1, 0, 0, 500],
    [-2300, 1, 0, 0, (-1250 * 16) / 15],
  ]) {
    dodgeImpulse(out, speed * UU, forward, lateral)
    near(out.x / UU, x)
    near(out.z / UU, z)
    near(out.y, 0)
  }
})

test('half counter-pitch cuts pitch torque in half, with diagonal roll still driven', () => {
  const c = car(0)
  c.flipAxis.set(-0.6, 0, -0.8)
  flipTorque(c, 0.5, 0, 0, STEP)
  const scale = (STEP * 2 * Math.PI * 1000) / 65536
  near(c.spin.x, -0.6 * 224 * STEP * 0.5 * (1 - 30 * scale))
  near(c.spin.z, -0.8 * 260 * STEP * (1 - 50 * scale))
  assert.equal(c.cancelled, false)
  const prior = c.spin.x
  flipTorque(c, 1, 0, 0, STEP)
  near(c.spin.x, prior * (1 - 30 * scale))
  assert.equal(c.cancelled, true)
  flipTorque(c, 0, 0, 0, STEP)
  assert.equal(c.cancelled, false)
})

test('free pitch and yaw remove damping under full input, roll always retains it', () => {
  const w = new Vector3(1, -2, 3)
  const k = (STEP * 2 * Math.PI * 1000) / 65536
  airTorque(w, 1, -1, 1, STEP)
  near(w.x, 1 + 130 * k)
  near(w.y, -2 - 95 * k)
  near(w.z, 3 + (400 - 150) * k)
})

test('dodge deadzone uses the sum of axes, and opposite yaw and roll perform a stall', () => {
  for (const [input, dodge, stall] of [
    [{ pitch: -0.24, steer: 0.25 }, false, false],
    [{ pitch: -0.25, steer: 0.25 }, true, false],
    [{ roll: -1 }, true, false],
    [{ roll: 1, steer: -1 }, true, true],
  ]) {
    const c = car(0)
    c.onGround = false
    c.air = 0.4
    c.p.y = 8
    c.dodgeTime = 0.9
    c.jumps = 1
    tick(c, { ...input, jump: true })
    assert.equal(c.jumps, 2)
    assert.equal(c.flip > 0, dodge)
    assert.equal(c.v.y > 3, !dodge)
    if (dodge) assert.equal(c.flipAxis.lengthSq() === 0, stall)
    if (stall) {
      near(c.v.x, 0)
      near(c.v.z, 0)
      for (let i = 0; i < 35; i++) tick(c)
      assert.ok(Math.abs(c.v.y) < 0.23)
    }
  }
})

test('handbrake builds in 0.2 s, releases in 0.5 s, and carries through flight', () => {
  const c = car(0)
  for (let i = 0; i < 24; i++) {
    tick(c, { jump: i === 12, drift: true })
    near(c.handbrake, (i + 1) / 24)
  }
  assert.equal(c.onGround, false)
  for (let i = 0; i < 60; i++) {
    tick(c)
    near(c.handbrake, 1 - (i + 1) / 60)
  }
})

test('each suspension spring carries its share of the static car without pitch or roll', () => {
  const c = car(0)
  c.wheelsWithContact.fill(false)
  const axes = [new Vector3(0, 1, 0), new Vector3(0, 0, -1), new Vector3(1, 0, 0)]
  assert.equal(wheelContact(c, 0, false, STEP, ...axes), 4)
  near(c.v.y, GRAVITY * STEP)
  near(c.spin.length(), 0)
  c.p.y = RIDE + 0.2
  c.wheelsWithContact.fill(false)
  assert.equal(wheelContact(c, 0, false, STEP, ...axes), 0)
})

test('three loaded tyres earn a reset on the ball while two on one side do not', () => {
  for (const [x, z, count] of [
    [0, 0, 4],
    [0.08, 0.08, 3],
    [0.2, 0, 2],
  ]) {
    const c = car(0)
    c.wheelsWithContact.fill(false)
    assert.equal(ballSupportsCar(c, new Vector3(x, -BALL - 0.275, z)), count >= 3)
    assert.equal(c.wheelsWithContact.filter(Boolean).length, count)
  }
})

test('a fast ceiling run releases under gravity and retains an untimed dodge', () => {
  const c = car(0)
  c.p.set(0, FIELD.height - RIDE, 0)
  c.normal.y = -1
  c.q.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI)
  c.v.z = -MAX_SPEED
  for (let i = 0; i < 55; i++) tick(c, { throttle: 1, pitch: 0 })
  assert.equal(c.onGround, false)
  assert.ok(c.v.y < 0)
  assert.equal(c.dodgeTime, Infinity)
  tick(c, { jump: true, pitch: -1 })
  assert.ok(c.flip > 0)
})

test('large pads check cylinder height, give a full charge and take ten seconds to return', () => {
  const c = car(0)
  const pad = { x: 0, z: 0, big: true, cool: 0 }
  const tickPad = () => updatePads([pad], [c], STEP, () => {})
  c.p.set(0, 96 * UU, 0)
  tickPad()
  near(c.boost, 100 / 3)
  c.p.set(209 * UU, RIDE, 0)
  tickPad()
  near(c.boost, 100 / 3)
  c.p.x = 207 * UU
  tickPad()
  near(c.boost, 100)
  c.boost = 0
  for (let i = 0; i < 1199; i++) tickPad()
  near(c.boost, 0)
  tickPad()
  near(c.boost, 100)
})
