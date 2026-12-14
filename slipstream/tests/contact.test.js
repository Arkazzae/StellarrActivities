import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '../src/math.js'
import { STEP, GRAVITY, Match, FIELD, RIDE } from '../src/game.js'
import { tyreSupport } from '../src/tyres.js'

const Z = new Vector3(0, 0, 1)
const roof = (c) => new Vector3(0, 1, 0).applyQuaternion(c.q)
function incoming(degrees, spin, slide = -12) {
  const match = new Match(true)
  match.phase = 'play'
  const c = match.cars[0]
  const angle = (degrees * Math.PI) / 180
  const normal = new Vector3(Math.sin(angle), Math.cos(angle), 0)
  // Start one time step before the same impact, including air drag.
  const clearance = Math.max(
    tyreSupport(normal),
    0.11 + 0.195 * Math.abs(normal.y) + 0.44 * Math.abs(normal.x),
    -0.355 * normal.y + 0.531 * Math.abs(normal.x),
  )
  c.p.set(0, clearance + 3 * STEP - 0.0004, 32)
  c.v.set(slide, -3 + GRAVITY * STEP, -12)
  c.q.setFromAxisAngle(Z, angle - spin * STEP)
  c.spin.z = spin / (1 - ((50 * 2 * Math.PI * 1000) / 65536) * STEP)
  c.onGround = false
  c.jumps = 2
  c.air = 0.6
  match.step({})
  return { match, c }
}

test('the first loaded shoulder preserves the real tilt and does not restore jumps', () => {
  for (const spin of [-5, 5]) {
    const { c } = incoming(42, spin)
    assert.ok(c.resting > 0 && !c.onGround)
    assert.equal(c.jumps, 2)
    assert.deepEqual(c.wheelsWithContact, [true, false, true, false])
    // The pair of loaded tyres starts applying torque on this very step.
    const expected = spin < 0 ? 41.89 : 42.05
    assert.ok(Math.abs((Math.acos(roof(c).y) * 180) / Math.PI - expected) < 0.025)
    assert.ok(c.settle.w > 0.99999)
  }
})

test('changing only spin or lateral momentum can tip the car or put it back on its wheels', () => {
  for (const [spin, slide, wheels] of [
    [-5, -12, true],
    [5, -12, false],
    [5, 12, true],
  ]) {
    const { match, c } = incoming(42, spin, slide)
    for (let i = 0; i < 360; i++) match.step({})
    assert.equal(c.onGround, wheels)
    assert.equal(c.jumps, wheels ? 0 : 2)
    if (wheels) assert.ok(roof(c).y > 0.999)
    else assert.ok(Math.abs(roof(c).y) < 0.35)
  }
})

test('side and roof impacts stay down until the driver requests recovery', () => {
  for (const angle of [42, 165]) {
    const { match, c } = incoming(angle, 5)
    for (let i = 0; i < 300; i++) match.step({})
    assert.ok(!c.onGround && c.resting > 0)
    assert.ok(angle === 165 ? roof(c).y < -0.95 : Math.abs(roof(c).y) < 0.35)
    match.step({ jump: true })
    for (let i = 0; i < 130; i++) match.step({})
    assert.ok(c.onGround && roof(c).y > 0.999 && c.jumps === 0)
  }
})

test('held gas and powerslide do not keep turning a car on its side or roof', () => {
  for (const degrees of [90, -90, 180]) {
    for (const steer of [0, -1, 1]) {
      const { match, c } = incoming(degrees, 0)
      const keys = { drift: true, throttle: 1, steer, roll: steer, freeRoll: true }
      let rotation = 0
      for (let i = 0; i < 360; i++) {
        const before = c.q.clone()
        match.step(keys)
        if (i >= 240) rotation += before.angleTo(c.q)
      }
      assert.ok(!c.onGround && c.resting > 0 && rotation < 0.15)
      assert.ok(degrees === 180 ? roof(c).y < -0.95 : Math.abs(roof(c).y) < 0.35)
      match.step({ ...keys, jump: true })
      for (let i = 0; i < 150; i++) match.step({ drift: true, throttle: 1 })
      assert.ok(c.onGround && c.v.length() > 5)
    }
  }
})

test('a brief bounce does not start another air roll but a clean departure restores air control', () => {
  const { match, c } = incoming(90, 0)
  for (let i = 0; i < 240; i++) match.step({})
  c.p.y += 0.01
  const keys = { drift: true, throttle: 1, steer: 1, freeRoll: true, roll: 1 }
  for (let i = 0; i < 6; i++) match.step(keys)
  assert.ok(c.spin.length() < 0.3)
  c.v.y = 7
  for (let i = 0; i < 32; i++) match.step(keys)
  assert.ok(!c.resting && c.p.y > 1.5 && c.spin.z < -3 && c.spin.x < -1)
})

function freeDodge(spin = 0, hold = false) {
  const match = new Match(true)
  match.phase = 'play'
  const c = match.cars[0]
  c.onGround = false
  c.p.y = 15
  c.jumps = 1
  c.air = 0.4
  c.dodgeTime = 0.9
  c.spin.z = spin
  c.v.z = -15
  c.wheelSpeed = 15
  let earlyRoll
  for (let i = 0; i < 78; i++) {
    const travel = c.travel
    match.step({ jump: i === 0, throttle: hold || !i ? 1 : 0 })
    if (i === 4) earlyRoll = c.spin.z
    assert.ok(c.travel > travel)
  }
  return { c, match, earlyRoll }
}

test('a dodge retains pre-existing spin and free wheels never reverse mid-flip', () => {
  const clean = freeDodge().c
  const { c: rolling, earlyRoll } = freeDodge(3)
  assert.ok(clean.spin.x < -0.2)
  assert.ok(earlyRoll > 1.8)
  assert.ok(rolling.q.angleTo(clean.q) > 0.05)
})

test('holding forward after a dodge regains pitch control without a key release', () => {
  const coast = freeDodge()
  const held = freeDodge(0, true)
  for (let i = 0; i < 84; i++) {
    coast.match.step({})
    held.match.step({ throttle: 1 })
  }
  assert.ok(!coast.c.onGround && !held.c.onGround)
  assert.ok(held.c.spin.x < -5.4 && Math.abs(coast.c.spin.x + 0.7343) < 0.01)
  assert.ok(held.c.q.angleTo(coast.c.q) > 0.65)
})

test('the upright post deflects the bumper while the open goal and the curved ramp stay driveable', () => {
  for (const sign of [-1, 1]) {
    for (const [offset, expected] of [
      [-1, 'through'],
      [-0.2, 'glance'],
      [0, 'bounce'],
      [4, 'climb'],
    ]) {
      const match = new Match(true)
      const c = match.cars[0]
      c.p.set(sign * (FIELD.goal + offset), RIDE, 3 - FIELD.z)
      c.v.z = -24
      for (let i = 0; i < 36; i++) match.step({ throttle: 1, drift: true })
      if (expected === 'climb') {
        assert.ok(c.p.y > 4 && c.normal.y < 0.1)
        continue
      }
      assert.ok(c.p.y < RIDE + 0.02 && c.normal.y > 0.99)
      if (expected === 'through') assert.ok(c.p.z < -FIELD.z - 3)
      else {
        assert.equal(match.events.filter((e) => e.type === 'bump').length, 1)
        assert.ok(c.p.z > -FIELD.z)
        if (expected === 'bounce') assert.ok(c.v.z > 4)
        else assert.ok(c.v.x * sign < 0)
      }
    }
  }
})
