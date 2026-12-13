import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '../src/math.js'
import { Match, BALL, CHASSIS, FIELD, RIDE, STEP, GRAVITY, boundary } from '../src/game.js'
import { moveBall, touch, touchCars, resolveBallBoundary, BALL_SPEED_LIMIT } from '../src/ball.js'
import { UU } from '../src/rocketPhysics.js'

const front = CHASSIS.length / 2
const roof = CHASSIS.height / 2

function fixture() {
  const match = new Match()
  const [car, rival] = match.cars
  const ball = match.ball
  ball.p.y = 6
  car.p.set(0, 6, BALL + front - 0.01)
  car.onGround = false
  car.v.set(0, 0, -20)
  return { car, rival, ball, emit: match.emit, events: match.events }
}

function momentum(car, ball) {
  return ball.v.clone().addScaledVector(car.v, 6)
}

test('a glancing hit exchanges momentum and spin before the ball-only extra impulse', () => {
  const { car, ball, emit, events } = fixture()
  ball.p.x = CHASSIS.width / 2 + 0.1
  const before = momentum(car, ball)
  const dir = new Vector3(ball.p.x, 0, -0.65 * car.p.z)
  touch(car, ball, emit)
  assert.ok(ball.v.x > 0 && ball.v.z < 0 && ball.spin.length() > 0)
  const extra = momentum(car, ball).sub(before)
  const boost = 0.65 - ((20 / UU - 500) / 1800) * 0.1
  assert.ok(extra.distanceTo(dir.setLength(20 * boost)) < 1e-8)
  const velocity = ball.v.clone()
  ball.p.z += 0.05
  touch(car, ball, emit)
  assert.ok(ball.v.distanceTo(velocity) < 1e-8)
  assert.equal(events.filter((e) => e.type === 'hit').length, 1)
})

test('centre hits share the physical impulse 6:1, then add a speed-dependent kick to the ball only', () => {
  for (const [speed, factor] of [
    [250, 0.65],
    [500, 0.65],
    [1400, 0.6],
    [2300, 0.55],
    [4600, 0.3],
    [6000, 0.3],
  ]) {
    const { car, ball, emit } = fixture()
    car.v.z = -Math.min(2300, speed) * UU
    ball.v.z = car.v.z + speed * UU
    const combined = (car.v.z * 6 + ball.v.z) / 7
    touch(car, ball, emit)
    assert.ok(Math.abs(car.v.z - combined) < 1e-8)
    assert.ok(Math.abs(ball.v.z - (combined - Math.min(4600, speed) * UU * factor)) < 1e-8)
    assert.equal(ball.spin.length(), 0)
  }
})

test('an actual rotating nose changes launch direction, a flip flag alone adds no speed', () => {
  function strike(pitch, flip) {
    const { car, ball, emit } = fixture()
    car.spin.x = pitch
    car.flip = flip
    touch(car, ball, emit)
    return ball.v
  }
  assert.ok(strike(4, 0).y > 0 && strike(-4, 0).y < 0)
  assert.equal(strike(0, 0.2).z, strike(0, 0).z)
})

test('the extra impulse skips exactly one tick, independently of the sound effect', () => {
  const { car, ball, emit, events } = fixture()
  for (let i = 0; i < 3; i++) {
    moveBall(ball, STEP, emit)
    // Repeat the same approach, including the displacement in this tick.
    car.p.z = front + BALL - 0.01 - 10 * STEP
    car.v.set(0, 0, -10)
    ball.v.setScalar(0)
    ball.p.set(0, 6, 0)
    const before = momentum(car, ball)
    touch(car, ball, emit)
    const added = momentum(car, ball).distanceTo(before)
    if (i === 1) assert.ok(added < 1e-8)
    else assert.ok(added > 6)
  }
  assert.equal(events.filter((e) => e.type === 'hit').length, 1)
})

test('a demolished car cannot touch the ball', () => {
  const { car, ball, emit, events } = fixture()
  car.demoTime = 3
  touch(car, ball, emit)
  assert.equal(ball.v.length(), 0)
  assert.equal(events.length, 0)
})

test('flight damps translation only, integrates gravity and caps extreme velocities', () => {
  const { ball, emit } = fixture()
  ball.p.y = 15
  ball.v.x = 10
  ball.spin.y = 4
  for (let i = 0; i < 120; i++) moveBall(ball, STEP, emit)
  assert.ok(Math.abs(ball.v.x - 9.7) < 1e-8)
  const expectedY = (-GRAVITY * STEP * 0.03) / (1 - 0.97 ** STEP)
  assert.ok(Math.abs(ball.v.y - expectedY) < 1e-8)
  assert.equal(ball.spin.y, 4)
  ball.spin.z = 10
  ball.v.x = 100
  moveBall(ball, STEP, emit)
  assert.ok(Math.abs(ball.v.length() - BALL_SPEED_LIMIT) < 1e-8)
  assert.ok(Math.abs(ball.spin.length() - 6) < 1e-8)
})

test('boards return 60% of normal speed and cap the sliding impulse at 35% of the normal impulse', () => {
  const { ball, emit } = fixture()
  ball.p.x = FIELD.x - BALL + 0.01
  ball.v.set(5, 0, 20)
  resolveBallBoundary(ball, emit)
  assert.ok(Math.abs(ball.v.x + 3) < 1e-8)
  assert.ok(Math.abs(ball.v.z - (20 - 0.35 * 8)) < 1e-8)
})

function checkBounce(point, normal, expected, pushed = false) {
  const { ball } = fixture()
  ball.p.copy(point).addScaledVector(normal, BALL - 0.01)
  ball.v.copy(normal).multiplyScalar(-20)
  const emitted = []
  const emit = (...args) => emitted.push(args)
  if (pushed) resolveBallBoundary(ball, emit)
  else moveBall(ball, STEP, emit)
  assert.equal(emitted.length, 1)
  const [[type, body, force, material]] = emitted
  assert.equal(type, 'bounce')
  assert.equal(body, ball)
  assert.equal(material, expected, `contact at ${point.toArray()}`)
  const speed = pushed ? 20 : 20 * 0.97 ** STEP
  assert.ok(Math.abs(force - speed) < 1e-8)
  assert.ok(Math.abs(ball.v.dot(normal) - 0.6 * speed) < 1e-8)
}

test('both goal frames sound distinct from the adjacent backboard and turf', () => {
  const { goal, bar, z } = FIELD
  for (const end of [-1, 1]) {
    const inward = new Vector3(0, 0, -end)
    for (const side of [-1, 1]) {
      const post = new Vector3(side * goal, 4, end * z)
      checkBounce(post, new Vector3(-side * 0.8, 0, -end * 0.6), 'post')
      checkBounce(post, inward, 'post')
      checkBounce(new Vector3(side * (goal + 0.8), 4, end * z), inward, 'wall')
      checkBounce(new Vector3(side * (goal - 0.1), 0, end * (z - BALL - 0.1)), new Vector3(0, 1, 0), 'turf')
    }
    checkBounce(new Vector3(0, bar, end * z), new Vector3(0, -0.8, -end * 0.6), 'post')
    checkBounce(new Vector3(0, bar + 0.8, end * z), inward, 'wall')
  }
})

test('a second contact after a push reports the net, turf or boards with the same rebound force', () => {
  const { goal, bar, z, depth, x } = FIELD
  for (const end of [-1, 1]) {
    const inside = end * (z + 2)
    checkBounce(new Vector3(0, 4, end * (z + depth)), new Vector3(0, 0, -end), 'net', true)
    checkBounce(new Vector3(goal, 4, inside), new Vector3(-1, 0, 0), 'net', true)
    checkBounce(new Vector3(0, bar, inside), new Vector3(0, -1, 0), 'net', true)
    checkBounce(new Vector3(0, 0, inside), new Vector3(0, 1, 0), 'turf', true)
    checkBounce(new Vector3(end * x, 6, 0), new Vector3(-end, 0, 0), 'wall', true)
  }
})

// Checkpoints from RocketSim c2baacb at 120 Hz with Slipstream's radius,
// a flat floor and no cars. Position and linear velocity below are in UU.
test('a drop from 400 UU keeps all eight rebound times and settles without jitter', () => {
  const { ball, emit } = fixture()
  ball.p.y = 400 * UU
  ball.v.y = -0.0001 * UU
  const rebounds = []
  for (let tick = 1; tick <= 600; tick++) {
    const incoming = ball.v.y
    moveBall(ball, STEP, emit)
    if (incoming < 0 && ball.v.y > 0) rebounds.push(tick)
    if (tick === 118) {
      assert.ok(Math.abs(ball.p.y / UU - 95.234665) < 0.002)
      assert.ok(Math.abs(ball.v.y / UU - 374.611816) < 0.002)
    }
    if (tick >= 480) {
      assert.ok(Math.abs(ball.p.y / UU - 94.175301) < 0.002)
      assert.equal(ball.v.y, 0)
    }
  }
  assert.deepEqual(rebounds, [118, 256, 338, 387, 417, 435, 446, 453])
})

test('the first turf rebound converts backspin into forward spin before the angular cap', () => {
  const { ball, emit } = fixture()
  ball.p.y = 180 * UU
  ball.v.set(1100 * UU, -800 * UU, 0)
  ball.spin.z = 2
  for (let i = 0; i < 13; i++) moveBall(ball, STEP, emit)
  assert.ok(ball.v.y < 0 && ball.spin.z === 2)
  moveBall(ball, STEP, emit)
  assert.ok(Math.abs(ball.p.x / UU - 125.040146) < 0.002)
  assert.ok(Math.abs(ball.p.y / UU - 96.038574) < 0.002)
  assert.ok(Math.abs(ball.v.x / UU - 730.195374) < 0.002)
  assert.ok(Math.abs(ball.v.y / UU - 520.472412) < 0.002)
  assert.equal(ball.spin.z, -6)
  const stripe = new Vector3(1, 0, 0).applyQuaternion(ball.q)
  assert.ok(Math.abs(stripe.y - 0.150157) < 0.00001)
})

test('a sliding ball travels on its post-friction velocity and reaches rolling contact', () => {
  const { ball, emit } = fixture()
  ball.p.y = BALL
  ball.v.x = 500 * UU
  for (let i = 0; i < 75; i++) moveBall(ball, STEP, emit)
  assert.ok(Math.abs(ball.p.x / UU - 264.772797) < 0.002)
  assert.ok(Math.abs(ball.v.x / UU - 351.355438) < 0.002)
  assert.ok(Math.abs(ball.spin.z + 3.807463) < 0.0001)
  assert.ok(Math.abs(ball.v.x + BALL * ball.spin.z) < 1e-8)
})

test('simultaneous opposite hits pop up without a last-car advantage', () => {
  for (const reverse of [true, false]) {
    const { car, rival, ball, emit, events } = fixture()
    car.onGround = true
    ball.p.y = BALL
    car.p.set(0, RIDE, front + Math.sqrt(BALL ** 2 - (BALL - RIDE - roof) ** 2) - 0.05)
    rival.p.set(0, RIDE, -car.p.z)
    rival.q.setFromAxisAngle(rival.normal, Math.PI)
    rival.v.copy(car.v).negate()
    touchCars(reverse ? [car, rival] : [rival, car], ball, emit)
    assert.ok(ball.v.y > 4 && Math.abs(ball.v.z) < 1e-8)
    assert.ok(ball.spin.length() < 1e-8)
    assert.equal(ball.owner, -1)
    assert.equal(events.filter((e) => e.type === 'hit').length, 2)
  }
})

test('slow dribbles stay on the roof without repeatedly firing a hit', () => {
  const { car, ball, emit, events } = fixture()
  car.onGround = true
  car.p.set(0, RIDE, 0)
  car.v.z = ball.v.z = -5
  ball.p.y = RIDE + roof + BALL
  for (let i = 0; i < 120; i++) {
    car.v.y = 0
    car.p.addScaledVector(car.v, STEP)
    moveBall(ball, STEP, emit)
    touch(car, ball, emit)
  }
  // The roof moves with the chassis as the load compresses the springs.
  assert.ok(Math.abs(ball.p.y - (car.p.y + roof + BALL)) < 0.002)
  assert.ok(Math.abs(car.p.z - ball.p.z) < front)
  assert.equal(events.length, 0)
})

test('a centred wheels-down contact restores a flip once, but a corner does not', () => {
  for (const centred of [false, true]) {
    const { car, ball, emit, events } = fixture()
    car.jumps = 2
    car.p.set(centred ? 0 : CHASSIS.width * 0.47, 6 + roof + BALL - 0.01, 0)
    car.v.set(0, -1, 0)
    touch(car, ball, emit)
    ball.p.y += 0.02
    touch(car, ball, emit)
    assert.equal(car.jumps, centred ? 0 : 2)
    if (centred) assert.equal(car.dodgeTime, Infinity)
    assert.equal(events.filter((e) => e.type === 'reset').length, Number(centred))
  }
})

test('rolling friction turns skid into rotation and keeps a free ball stable', () => {
  const { ball, emit } = fixture()
  ball.p.y = BALL
  ball.v.x = 5
  for (let i = 0; i < 120; i++) moveBall(ball, STEP, emit)
  assert.ok(ball.v.x < 5 && ball.v.x > 2)
  assert.ok(Math.abs(ball.v.x + BALL * ball.spin.z) < 0.01)
  assert.ok(Math.abs(ball.q.length() - 1) < 1e-8)
  assert.ok(Math.abs(ball.p.y - BALL) < 0.001)
})

test('side spin changes the angle off the boards and penetration is corrected', () => {
  for (const side of [-1, 1]) {
    const { ball, emit } = fixture()
    ball.p.x = FIELD.x - BALL + 0.1
    ball.v.x = 20
    ball.spin.y = side * 4
    resolveBallBoundary(ball, emit)
    assert.ok(boundary(ball.p, new Vector3()) >= BALL)
    assert.ok(ball.v.x < 0 && ball.v.z * side > 0)
    assert.ok(Math.abs(ball.spin.y) < 4)
  }
})

test('front and corner shots match the native impact tick, direction, lift and recoil', () => {
  // RocketSim c2baacb, Slipstream box and wheel positions, throttle held.
  // Each pair starts 300 UU apart longitudinally. The last row strikes
  // the rounded bumper corner with a 65 UU lateral offset.
  for (const [speed, offset, tick, forward, sideways, lift, recoil] of [
    [800, 0, 24, 1187.081, 0, 407.47, 832.889],
    [2200, 0, 10, 2649.946, 0, 909.344, 1954.465],
    [2200, 65, 11, 2064.209, 1010.668, 801.07, 2006.129],
  ]) {
    const match = new Match(true)
    const [car] = match.cars
    const ball = match.ball
    car.p.z = 0
    car.v.z = -speed * UU
    ball.p.set(-offset * UU, BALL, -300 * UU)
    for (let i = 1; i < tick; i++) match.step({ throttle: 1 })
    assert.equal(ball.owner, -1)
    match.step({ throttle: 1 })
    assert.equal(ball.owner, car.team)
    assert.ok(Math.abs(-ball.v.z / UU - forward) < 0.1)
    assert.ok(Math.abs(-ball.v.x / UU - sideways) < 0.1)
    assert.ok(Math.abs(ball.v.y / UU - lift) < 0.1)
    assert.ok(Math.abs(-car.v.z / UU - recoil) < 0.1)
    assert.ok(ball.p.y > BALL && car.p.y < RIDE && car.sprung)
  }
})
