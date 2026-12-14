import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from '../src/math.js'
import { car, drive } from '../src/drive.js'
import { FIELD, STEP } from '../src/field.js'

const right = new Vector3(1, 0, 0)
const back = new Vector3(0, 0, 1)
const gas = { throttle: 1, pitch: 0, drift: true }
const tick = (c, input = gas) => drive(c, input, STEP, () => {})

function approach(pitch, roll, vx, vy, vz, spin = 0) {
  const c = car(0)
  c.p.set(0, 1.3, 0)
  c.v.set(vx, vy, vz)
  c.spin.z = spin
  c.q
    .setFromAxisAngle(right, (pitch * Math.PI) / 180)
    .multiply(new Quaternion().setFromAxisAngle(back, (roll * Math.PI) / 180))
  c.onGround = false
  c.jumps = 2
  c.air = 0.3
  return c
}

function landing(c) {
  let first = 0
  let sweep = 0
  const previous = new Quaternion()
  for (let i = 1; i <= 168; i++) {
    previous.copy(c.q)
    tick(c)
    if (!first && c.onGround) first = i
    sweep = Math.max(sweep, previous.angleTo(c.q))
  }
  return { first, sweep }
}

// Ground contact and forward speed at 1.4 s from a native RocketSim run
// with Slipstream's wheel locations and box on a horizontal surface.
test('a rolling landing with handbrake and gas can load the far wheels on either side', () => {
  for (const sign of [-1, 1]) {
    const c = approach(0, 35 * sign, -11 * sign, -4, -12, 3 * sign)
    const { first } = landing(c)
    assert.ok(Math.abs(first - 57) <= 5, String(first))
    assert.ok(c.onGround && Math.abs(c.v.z + 14.89) < 1.2)
    assert.ok(Math.abs(c.v.x) < 2)
    for (let i = 0; i < 16; i++) tick(c, { ...gas, steer: sign })
    assert.ok(c.spin.y * sign < -0.5)
  }
})

test('keyboard gas and free roll on a sideways landing keep traction after the first rebound', () => {
  for (const sign of [-1, 1]) {
    const c = approach(0, 35 * sign, -11 * sign, -4, -12, 3 * sign)
    let first = 0
    for (let i = 1; i <= 168; i++) {
      tick(c, { ...gas, pitch: -1, freeRoll: !c.onGround })
      if (c.onGround && !first) first = i
    }
    assert.ok(Math.abs(first - 55) <= 3, String(first))
    assert.ok(c.onGround && Math.abs(c.v.x * sign - 7.24) < 0.8)
    assert.ok(Math.abs(c.v.z + 4.5) < 0.8)
  }
})

test('a nose landing under power regains drive before losing its forward speed', () => {
  const c = approach(-55, 0, 0, -8, -18)
  const { first } = landing(c)
  assert.ok(Math.abs(first - 55) <= 5, String(first))
  assert.ok(c.onGround && Math.abs(c.v.z + 17.33) < 0.8)
})

test('hard impacts limit the angular step before pose integration without preventing rollovers', () => {
  for (const pitch of [-45, -65]) {
    const c = approach(pitch, 0, 0, -25, -15)
    const { sweep } = landing(c)
    assert.ok(sweep < 0.1, String(sweep))
    assert.equal(c.onGround, pitch === -45)
  }
})

test('the approaching bumper contacts the net even when the turf is closer to the chassis centre', () => {
  for (const sign of [-1, 1]) {
    const c = approach(0, 0, 0, -2, sign * 32)
    const net = FIELD.z + FIELD.depth
    c.p.set(2, 0.8, sign * (net - 4))
    if (sign > 0) c.q.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)
    for (let i = 0; i < 30; i++) {
      tick(c, { throttle: 1, pitch: 0 })
      assert.ok(Math.abs(c.p.z) < net - 0.5)
    }
    assert.ok(sign * c.v.z < 0)
  }
})

test('a tumbling boost approach stays inside the back wall while the contact point moves', () => {
  const c = car(0)
  c.p.set(7.803880311269314, 2.23579528182745, 67)
  c.v.set(-2.4452143051141877, 0, 32.6836587915439)
  c.q.set(0, 0.9993030278360601, 0, 0.03732905781938071)
  c.onGround = false
  for (let i = 0; i < 80; i++) {
    tick(c, { throttle: 1, boost: true })
    assert.ok(c.p.z <= FIELD.z + FIELD.depth - 0.25)
  }
  assert.ok(c.v.z < 0)
})

test('the net cannot mask a floor impact as the car descends into their shared corner', () => {
  const c = car(0)
  c.p.set(9.04703631270677, 6.479087962303311, 67)
  c.v.set(-17.474284449143585, 0, 27.728144690736507)
  c.q.set(0, 0.9607328175769971, 0, 0.27747513984240907)
  c.onGround = false
  for (let i = 0; i < 140; i++) {
    tick(c, { throttle: 1, boost: true })
    assert.ok(c.p.y > 0 && c.p.z < FIELD.z + FIELD.depth)
  }
})
