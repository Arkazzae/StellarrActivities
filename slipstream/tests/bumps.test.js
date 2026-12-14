import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '../src/math.js'
import { car } from '../src/drive.js'
import { Match, BALL, CHASSIS, MAX_SPEED, RIDE, STEP } from '../src/game.js'
import { collideCars } from '../src/bumps.js'
import { UU } from '../src/rocketPhysics.js'

function pair(speed = 1400) {
  const a = car(0),
    b = car(1)
  a.p.z = CHASSIS.length - 0.02
  b.p.z = 0
  a.v.z = -speed * UU
  const events = []
  const emit = (type, body, force) => events.push({ type, body, force })
  return { a, b, events, emit }
}

function near(value, expected) {
  assert.ok(Math.abs(value - expected) < 1e-8, `${value} != ${expected}`)
}

test('front impacts use the ground or air curve of the receiving car', () => {
  for (const [grounded, bonus] of [
    [true, 1100],
    [false, 1390],
  ]) {
    for (const reverse of [false, true]) {
      const { a, b, emit, events } = pair()
      b.onGround = grounded
      if (reverse) collideCars(b, a, emit)
      else collideCars(a, b, emit)
      near(a.v.z, -0.45 * 1400 * UU)
      near(b.v.z, -(0.55 * 1400 + bonus) * UU)
      near(b.v.y, 278 * UU)
      near(a.p.z - b.p.z, CHASSIS.length)
      assert.equal(a.bumpCooldown, 0.25)
      assert.equal(b.bumpCooldown, 0)
      assert.equal(b.onGround, false)
      assert.equal(events.length, 1)
      assert.equal(events[0].type, 'bump')
      assert.equal(events[0].body, a)
    }
  }
})

test('a wall bump launches the receiver away from the wall, an aerial bump lifts it vertically', () => {
  for (const grounded of [false, true]) {
    const { a, b, emit } = pair()
    for (const body of [a, b]) {
      body.q.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
      body.normal.set(-1, 0, 0)
    }
    b.onGround = grounded
    collideCars(a, b, emit)
    near(b.v.x, grounded ? -278 * UU : 0)
    near(b.v.y, grounded ? 0 : 278 * UU)
  }
})

test('bump cooldown removes the extra kick but the two cars still collide', () => {
  const { a, b, emit } = pair()
  a.bumpCooldown = 0.1
  collideCars(a, b, emit)
  near(b.v.z, -0.55 * 1400 * UU)
  near(b.v.y, 0)
  near(a.v.z + b.v.z, -1400 * UU)
  near(a.p.z - b.p.z, CHASSIS.length)
})

test('a supersonic bumper demolishes the other team once, in either iteration order', () => {
  for (const reverse of [false, true]) {
    const { a, b, emit, events } = pair(2300)
    a.supersonic = true
    if (reverse) collideCars(b, a, emit)
    else collideCars(a, b, emit)
    collideCars(a, b, emit)
    near(b.demoTime, 3)
    assert.equal(a.demoTime, 0)
    assert.equal(events.length, 1)
    assert.equal(events[0].type, 'demo')
    assert.equal(events[0].body, b)
    near(events[0].force, MAX_SPEED)
  }
})

test('an opponent stays out of play for three seconds and respawns in its own half', () => {
  const match = new Match()
  const [a, b] = match.cars
  match.phase = 'play'
  a.p.set(10, RIDE, CHASSIS.length + 0.1)
  a.v.z = -MAX_SPEED
  b.p.set(10, RIDE, 0)
  match.ball.p.set(-30, BALL, 0)
  match.step({ boost: true })
  assert.equal(b.demoTime, 3)
  const position = b.p.clone()
  for (let tick = 1; tick < 3 / STEP; tick++) match.step({})
  assert.ok(b.demoTime > 0)
  near(b.p.distanceTo(position), 0)
  match.step({})
  assert.equal(b.demoTime, 0)
  assert.ok(b.p.z < 0 && b.onGround)
  const events = match.events.filter((e) => e.type === 'demo' || e.type === 'respawn')
  assert.deepEqual(
    events.map((e) => e.type),
    ['demo', 'respawn'],
  )
})

test('same-team and side contacts do not demolish a car at full speed', () => {
  const { a, b, emit } = pair(2300)
  a.supersonic = true
  b.team = a.team
  collideCars(a, b, emit)
  assert.equal(b.demoTime, 0)
  near(b.v.length(), MAX_SPEED)
  const side = pair(2300)
  side.a.supersonic = true
  side.a.p.set(CHASSIS.width - 0.05, side.b.p.y, 0)
  side.a.v.set(-MAX_SPEED, 0, 0)
  collideCars(side.a, side.b, side.emit)
  assert.equal(side.b.demoTime, 0)
  assert.equal(side.a.bumpCooldown, 0)
  near(side.b.v.x, -0.55 * MAX_SPEED)
})

test('a front bumper cannot hit a car that is pulling away', () => {
  const { a, b, emit, events } = pair()
  b.v.z = -1500 * UU
  collideCars(a, b, emit)
  near(b.v.z, -1500 * UU)
  assert.equal(events.length, 0)
  assert.equal(a.bumpCooldown, 0)
})

test('a car can fly over the roof and an off-centre hit applies yaw to both cars', () => {
  const { a, b, emit, events } = pair()
  a.p.y += CHASSIS.height + 0.005
  a.p.z = 0.5
  a.onGround = false
  collideCars(a, b, emit)
  assert.equal(events.length, 0)
  near(b.v.length(), 0)
  const offset = pair()
  offset.a.p.x = CHASSIS.width * 0.4
  collideCars(offset.a, offset.b, offset.emit)
  assert.ok(Math.abs(offset.a.spin.y) > 0.5 && Math.abs(offset.b.spin.y) > 0.5)
})
