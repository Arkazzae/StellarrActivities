import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '../src/math.js'
import { Match, STEP, RIDE, MAX_SPEED } from '../src/game.js'
const heading = (car) => new Vector3(0, 0, -1).applyQuaternion(car.q)
const up = (car) => new Vector3(0, 1, 0).applyQuaternion(car.q)
function bounds(value, min, max) {
  assert.ok(value >= min && value <= max, `${value} outside [${min}, ${max}]`)
}
function setup() {
  const match = new Match(true)
  match.ball.p.x = 36
  const car = match.cars[0]
  match.phase = 'play'
  const drive = (steps, input = {}) => {
    for (let i = 0; i < steps; i++) match.step(input)
  }
  return { match, car, drive }
}

test('tyres steer at rest without spinning the car, turning radius grows with speed', () => {
  const { car, drive } = setup()
  drive(90, { steer: 1 })
  assert.equal(heading(car).x, 0)
  for (const [speed, radius] of [
    [7.1, 3.06],
    [14.25, 5.89],
    [20, 9.12],
    [MAX_SPEED, 17.54],
    [-14.25, 5.45],
  ]) {
    const turning = setup()
    const c = turning.car
    c.v.z = -speed
    // Establish a steady turn at the desired speed. The yaw rate builds up
    // from wheel forces, so the first frame cannot describe the radius.
    for (let i = 0; i < 80; i++) {
      const previous = heading(c)
      c.v.setLength(Math.abs(speed))
      turning.drive(1, { steer: 1, throttle: Math.sign(speed) })
      const angle = previous.angleTo(heading(c))
      if (i === 0) assert.ok(angle < (Math.abs(speed) * STEP) / (radius * 3))
      if (i === 79) bounds((Math.abs(speed) * STEP) / angle, radius - 0.05, radius + 0.05)
    }
  }
})

test('coasting, braking and keeping the throttle down after boost differ', () => {
  for (const [throttle, target] of [
    [1, 30],
    [0, 26.322],
    [-1, 5.478],
  ]) {
    const { car, drive } = setup()
    car.v.z = -30
    drive(60, { throttle })
    bounds(-car.v.z, target - 0.03, target + 0.03)
  }
})

test('a powerslide allows more sideways travel, then regains grip', () => {
  const slip = []
  for (const drift of [false, true]) {
    const { car, drive } = setup()
    car.v.z = -20
    drive(38, { steer: 1, throttle: 1, drift })
    slip.push(heading(car).angleTo(car.v))
    drive(65, { throttle: 1 })
    assert.ok(heading(car).angleTo(car.v) < 0.07)
  }
  assert.ok(slip[1] > 2 * slip[0] && slip[1] > 0.35)
})

test('short, held and double jumps have separate heights and landing times', () => {
  for (const [duration, second, height, flight] of [
    [1, -1, 1.028, 110 * STEP],
    [24, -1, 3.061, 200 * STEP],
    [24, 28, 6.613, 301 * STEP],
  ]) {
    const { match, car } = setup()
    let apex = 0
    for (let i = 0; i < 360; i++) {
      match.step({ jump: i === 0 || i === second, held: i < duration })
      apex = Math.max(apex, car.p.y - RIDE)
      if (car.onGround) break
    }
    bounds(apex, height - 0.003, height + 0.003)
    bounds(match.elapsed, flight - 1e-8, flight + 1e-8)
    assert.equal(car.jumps, 0)
    assert.equal(car.flip, 0)
  }
})

test('front, back, side and diagonal flips rotate fully, preserve momentum and land wheels first', () => {
  for (const [throttle, steer] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, -1],
  ]) {
    const { match, car, drive } = setup()
    match.step({ jump: true, held: true })
    drive(13, { held: true })
    drive(2)
    match.step({ jump: true, throttle, steer })
    if (throttle) assert.ok(-car.v.z * throttle > 4.9)
    if (steer) assert.ok(car.v.x * steer > 4.9)
    drive(51, { throttle })
    assert.ok(up(car).y < -0.99)
    bounds(car.v.y, -0.25, -0.2)
    drive(27, { throttle })
    assert.equal(car.flip, 0)
    // When the torque ends the rotation continues under inertia.
    bounds(car.spin.length(), 5.49, 5.51)
    const upright = !throttle ? 0.187 : steer ? 0.092 : -0.011
    bounds(up(car).y, upright - 0.01, upright + 0.01)
    assert.equal(car.onGround, false)
    drive(120, { throttle })
    assert.ok(car.onGround && up(car).y > 0.999 && heading(car).z < (throttle && steer ? -0.97 : -0.999))
    assert.equal(match.events.filter((e) => e.type === 'flip').length, 1)
  }
})

test('the second jump expires after a held jump, but can still be spent before timeout', () => {
  for (const ticks of [158, 181]) {
    const { car, drive } = setup()
    drive(1, { jump: true, held: true })
    drive(ticks, { held: true })
    assert.equal(car.onGround, false)
    drive(1, { jump: true })
    assert.equal(car.jumps, ticks === 158 ? 2 : 1)
  }
})

test('counter-pitch cancels a flip while keeping its forward impulse', () => {
  const { car, drive } = setup()
  drive(1, { jump: true })
  drive(13, { held: true })
  drive(1, { jump: true, pitch: -1 })
  drive(2)
  const before = car.spin.x
  drive(28, { pitch: 1 })
  const damping = ((2 * Math.PI * 1000) / 65536) * 30
  assert.ok(car.cancelled)
  assert.ok(Math.abs(car.spin.x - before * (1 - damping * STEP) ** 28) < 1e-8)
  assert.ok(car.v.z < -7 && heading(car).z < -0.4)
})

test('air controls build angular velocity, coast, then counter-steer about the local axes', () => {
  const { car, drive } = setup()
  drive(1, { jump: true })
  drive(18, { pitch: 1, held: true })
  bounds(car.spin.x, 1.45, 1.46)
  drive(6)
  bounds(car.spin.x, 1.25, 1.27)
  drive(20, { pitch: -1 })
  assert.ok(car.spin.x < 0)
  drive(30, { roll: 1, steer: 1, boost: true })
  bounds(car.spin.length(), 5.4, 5.51)
  assert.ok(car.v.length() <= MAX_SPEED)
})

test('a roof impact slides, then a jump can right the car', () => {
  const { car, drive } = setup()
  car.q.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI)
  car.onGround = false
  drive(15)
  assert.ok(!car.onGround && up(car).y < -0.95)
  drive(1, { jump: true })
  drive(123)
  assert.ok(car.onGround && up(car).y > 0.999)
})

test('lob drill can be intercepted and scored by a boosted double jump', () => {
  const m = new Match(true)
  m.kickoff(3)
  for (let i = 0; i < 480; i++) {
    m.step({
      boost: i < 270,
      jump: i === 50 || i === 90,
      held: i >= 50 && i < 84,
      throttle: i >= 50 && i < 84 ? -1 : i >= 94 && i < 114 ? 1 : 0,
    })
  }
  assert.ok(m.events.some((e) => e.type === 'hit' && e.p.y > 10))
  assert.deepEqual(m.score, [1, 0])
})

function perform(match, frameCount, control) {
  for (let i = 0; i < frameCount; i++) {
    const input = control(i)
    match.step(input)
    match.step({ ...input, jump: false })
  }
}

test('reversing into a cancelled backflip and rolling over lands facing back at speed', () => {
  const { match, car } = setup()
  // Leave room to accelerate after turning around, clear of the goal wall.
  car.p.z = 24
  perform(match, 135, (i) => ({
    throttle: i < 49 ? -1 : 1,
    jump: i === 27 || i === 40,
    held: i >= 27 && i < 37,
    roll: i >= 73 && i < 111 ? -1 : 0,
  }))
  assert.ok(heading(car).z > 0.99 && car.v.z > 15)
  assert.ok(car.onGround && up(car).y > 0.999 && car.jumps === 0)
  assert.deepEqual(
    match.events.map((e) => e.type),
    ['jump', 'flip', 'land'],
  )
})

test('a late forward dodge carries a wavedash through contact with the ground', () => {
  const { match, car } = setup()
  perform(match, 104, (i) => ({
    throttle: i < 35 ? 1 : i < 36 ? -1 : i >= 86 ? 1 : 0,
    boost: i < 34,
    jump: i === 35 || i === 86,
    held: i === 35,
  }))
  assert.ok(car.onGround && car.flip === 0 && car.jumps === 0)
  bounds(-car.v.z, 22, 23)
  assert.deepEqual(
    match.events.map((e) => e.type),
    ['jump', 'flip', 'land'],
  )
})

test('opposite wheel-first landings load the two sides differently and settle smoothly', () => {
  for (const sign of [-1, 1]) {
    const { match, car, drive } = setup()
    car.q.setFromAxisAngle(new Vector3(0, 0, 1), sign * 0.43)
    car.onGround = false
    car.p.y = 1
    car.v.set(0, -10, -14)
    for (let i = 0; i < 20 && !car.resting; i++) drive(1)
    // At first contact the car is still balancing on the low side.
    // Its physical attitude must agree with the visible body.
    assert.ok(!car.onGround && car.p.y > RIDE + 0.08)
    assert.ok(car.q.z * sign > 0.17 && car.spin.z * sign < 0)
    assert.ok(match.events.some((event) => event.type === 'land' && event.force > 9))
    drive(6, { throttle: 1 })
    assert.ok(car.rollLoad * sign < -0.02)
    assert.ok(car.compression > 0.04 && Math.abs(car.q.z) < 0.14)
    drive(70, { throttle: 1 })
    assert.ok(car.onGround && up(car).y > 0.999)
    assert.ok(Math.abs(car.compression) < 0.001 && Math.abs(car.rollLoad) < 0.001)
  }
})

test('a hard drop compresses more than a light hop and then rebounds', () => {
  const response = (speed) => {
    const { car, drive } = setup()
    car.onGround = false
    car.p.y = RIDE + 0.003
    car.v.y = -speed
    const heights = []
    for (let i = 0; i < 35; i++) {
      drive(1)
      heights.push(car.compression)
    }
    return heights
  }
  const soft = response(2),
    hard = response(13)
  assert.ok(Math.max(...hard) > Math.max(...soft) * 2)
  assert.ok(Math.min(...hard) < -0.005)
})

test('a fast sideways touchdown can preserve a slide under handbrake', () => {
  const slide = (drift) => {
    const { car, drive } = setup()
    car.onGround = false
    car.p.y = RIDE + 0.01
    car.v.set(14, -7, -5)
    drive(24, { drift })
    return car.v.x
  }
  assert.ok(slide(true) > slide(false) * 2)
})

test('gas drives through a sideways landing with the handbrake held after releasing steer', () => {
  for (const sign of [-1, 1]) {
    const { car, drive } = setup()
    car.onGround = false
    car.air = 0.3
    car.p.y = RIDE + 0.01
    car.v.set(sign * 18, -3, 0)
    const keys = { throttle: 1, drift: true }
    drive(1, { ...keys, steer: -sign, roll: -sign, freeRoll: true })
    assert.ok(car.onGround && car.v.x * sign > 15)
    drive(160, keys)
    assert.ok(heading(car).dot(car.v) > 12.2 && Math.abs(car.v.x) < 0.7)
    drive(25, keys)
    assert.ok(heading(car).dot(car.v) > 13 && Math.abs(car.v.x) > 1)
  }
})

test('a powerslide out of reverse restores steering direction without releasing Shift', () => {
  const { car, drive } = setup()
  car.v.z = 15
  drive(360, { drift: true, throttle: 1 })
  assert.ok(car.v.z < -8)
  drive(32, { drift: true, throttle: 1, steer: 1 })
  assert.ok(heading(car).x > 0.15)
})

test('steering out of a side dodge does not stall the engine during a drift', () => {
  const { match, car } = setup()
  car.v.z = -15
  for (let i = 0; i <= 300; i++) {
    const steer = i === 16 ? 1 : i > 160 && i < 210 ? -1 : 0
    match.step({
      throttle: i > 16 ? 1 : 0,
      drift: true,
      jump: i === 0 || i === 16,
      held: i < 14,
      steer,
      freeRoll: !car.onGround,
      roll: car.onGround ? 0 : steer,
    })
  }
  assert.ok(car.onGround && heading(car).dot(car.v) > 10)
})

test('a directionally vertical nose uses its own chassis for a second jump', () => {
  const { car, drive } = setup()
  car.onGround = false
  car.jumps = 1
  car.air = 0.4
  car.dodgeTime = 0.9
  car.p.y = 5
  car.q.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2)
  drive(1, { jump: true, pitch: -1 })
  assert.ok(car.v.z < -7 && Math.abs(car.v.x) < 0.001)
})
