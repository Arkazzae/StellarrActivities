import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from '../src/math.js'
import { FIELD, MAX_SPEED, Match, RIDE, STEP, boundary } from '../src/game.js'
import { drive } from '../src/drive.js'
import { ChaseRig } from '../src/camera.js'

function scene() {
  const match = new Match(true)
  const camera = new PerspectiveCamera(65, 16 / 9, 0.045, 1900)
  const rig = new ChaseRig(camera)
  return { match, car: match.cars[0], camera, rig }
}

function visible(camera, point) {
  const screen = point.clone().project(camera)
  assert.ok(screen.z > 0 && screen.z < 1)
  assert.ok(Math.max(Math.abs(screen.x), Math.abs(screen.y)) < 0.96, screen.toArray().join(', '))
}

test('wall ride keeps both targets visible when the ball crosses the wall normal', () => {
  for (const fps of [30, 60, 120]) {
    const { match, car, camera, rig } = scene()
    car.p.set(FIELD.x - RIDE, 13, 0)
    car.normal.set(-1, 0, 0)
    for (let frame = -fps; frame < 3 * fps; frame++) {
      const t = Math.max(frame / fps, 0)
      match.ball.p.set(10, 4, 22.5 - 15 * t)
      match.ball.v.z = -15
      const previous = camera.quaternion.clone()
      rig.update(match, 1 / fps, true)
      if (frame < 0) continue
      assert.ok(previous.angleTo(camera.quaternion) * fps < 3)
      visible(camera, car.p)
      visible(camera, match.ball.p)
    }
  }
})

test('camera stays inside the curved seam when driving straight onto the ceiling', () => {
  const { match, car, camera, rig } = scene()
  car.p.z = 0
  car.q.setFromAxisAngle(car.normal, -Math.PI / 2)
  match.ball.p.x = -20
  let reachedCeiling = false
  for (let i = 0; i < 480; i++) {
    match.step({ boost: true })
    const before = camera.quaternion.clone()
    const fov = camera.fov
    rig.update(match, 1 / 120, true)
    match.events.length = 0
    if (i < 90) continue
    if (car.normal.y < -0.99) reachedCeiling = true
    assert.ok(boundary(camera.position, new Vector3()) > 0.1)
    assert.ok(camera.position.distanceTo(car.p) > 2.45)
    assert.ok(camera.quaternion.angleTo(before) * 120 < 8)
    assert.ok(Math.abs(camera.fov - fov) * 120 < 116)
    visible(camera, car.p)
    visible(camera, match.ball.p)
  }
  assert.ok(reachedCeiling)
})

test('air rolls, somersaults and diagonal dodges keep car cam level and facing downfield', () => {
  const { match, car, camera, rig } = scene()
  car.onGround = false
  car.p.y = 8
  for (const axis of [new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 1).normalize()]) {
    for (let i = 0; i <= 90; i++) {
      car.q.setFromAxisAngle(axis, (2 * Math.PI * i) / 90)
      car.flip = axis.x && axis.z ? (90 - i) / 120 : 0
      rig.update(match, 1 / 120, false)
      assert.ok(Math.abs(camera.rotation.z) < 0.001)
      assert.ok(Math.abs(camera.rotation.y) < 0.01)
      visible(camera, car.p)
    }
  }
})

test('classic camera pulls back and widens with speed, independently of refresh rate', () => {
  for (const fps of [30, 60, 120]) {
    const { match, car, camera, rig } = scene()
    const advance = () => {
      for (let i = 0; i < fps; i++) rig.update(match, 1 / fps, false, false, false)
    }
    advance()
    const normal = camera.fov
    const distance = camera.position.distanceTo(car.p)
    car.v.z = -MAX_SPEED
    car.boosting = true
    advance()
    assert.ok(camera.fov - normal > 5 && camera.fov - normal < 7)
    assert.ok(camera.position.distanceTo(car.p) > distance + 0.4)
    visible(camera, car.p)
    car.v.z = 0
    car.boosting = false
    advance()
    assert.ok(Math.abs(normal - camera.fov) < 0.1)
  }
})

test('comfort is the default and keeps a fixed lens and horizon through boost, impact and celebration', () => {
  const { match, car, camera, rig } = scene()
  for (let i = 0; i < 90; i++) rig.update(match, 1 / 60, true)
  const fov = camera.fov
  const start = camera.position.clone()
  car.v.z = -MAX_SPEED
  car.boosting = true
  for (let i = 0; i < 90; i++) {
    if (i === 50) match.events.push({ type: 'hit', slot: 0, force: 60 })
    rig.update(match, 1 / 60, true)
    match.events.length = 0
    assert.equal(camera.fov, fov)
    assert.equal(camera.rotation.z, 0)
    assert.equal(rig.shake, 0)
    assert.ok(camera.position.distanceTo(start) < 0.1)
  }
  match.phase = 'goal'
  match.events.push({ type: 'goal' })
  const eye = camera.position.clone()
  const view = camera.quaternion.clone()
  for (let i = 0; i < 120; i++) {
    match.goalTime = 2.65 - i / 60
    rig.update(match, 1 / 60, true)
    match.events.length = 0
    assert.equal(camera.fov, fov)
    assert.equal(rig.shake, 0)
    assert.ok(camera.position.distanceTo(eye) < 0.001)
    assert.ok(camera.quaternion.angleTo(view) < 0.001)
  }
})

test('a ball oscillating across the roof cannot trigger alternating half turns', () => {
  const { match, camera, car, rig } = scene()
  for (let i = 0; i < 480; i++) {
    const t = i * STEP
    match.ball.p.set(1.5 * Math.sin(7 * t), 3.8, car.p.z + 0.6 * Math.sin(3 * t))
    match.ball.v.set(10.5 * Math.cos(7 * t), 0, 1.8 * Math.cos(3 * t))
    rig.update(match, STEP, true)
    assert.ok(Math.abs(camera.rotation.y) < 0.015)
    if (i > 60) {
      visible(camera, car.p)
      visible(camera, match.ball.p)
    }
  }
})

test('ball-camera pace limits actual angular velocity and acceleration without losing either target', () => {
  for (const fps of [30, 60, 120]) {
    for (const [offset, height, speed] of [
      [0, 15, 22.5],
      [2.5, 2, 28],
    ]) {
      let previousPeak = 0
      for (const pace of [0.6, 0.85, 1]) {
        const { match, camera, car, rig } = scene()
        match.ball.v.z = speed
        let lastRate = 0,
          peak = 0,
          acceleration = 0
        for (let i = -2 * fps; i < fps; i++) {
          match.ball.p.set(offset, height, car.p.z + speed * Math.max(-1, i / fps))
          const before = camera.quaternion.clone()
          rig.update(match, 1 / fps, true, false, true, pace)
          if (i < -fps) continue
          visible(camera, car.p)
          visible(camera, match.ball.p)
          assert.equal(camera.fov, 75.5)
          const rate = before.angleTo(camera.quaternion) * fps
          peak = Math.max(peak, rate)
          acceleration = Math.max(acceleration, Math.abs(rate - lastRate) * fps)
          lastRate = rate
        }
        assert.ok(peak > previousPeak + 0.3 && peak < 3.85 * pace)
        assert.ok(acceleration < 21 * pace)
        previousPeak = peak
      }
    }
  }
})

test('switching to ball cam eases around a rear target without a pitch dive', () => {
  const { match, camera, car, rig } = scene()
  match.ball.p.set(2, 1.3, car.p.z + 15)
  for (let i = -60; i < 150; i++) {
    const before = camera.quaternion.clone()
    rig.update(match, 1 / 60, i >= 0)
    if (i < 0) continue
    assert.ok(before.angleTo(camera.quaternion) * 60 < 3.2)
    assert.ok(Math.abs(camera.rotation.x) < 0.2)
    visible(camera, car.p)
  }
  visible(camera, match.ball.p)
})

test('a quick rear-view tap returns without continuing into a full orbit', () => {
  const { match, camera, rig } = scene()
  let travel = 0
  for (let i = -60; i < 120; i++) {
    const before = camera.quaternion.clone()
    rig.update(match, 1 / 60, true, i >= 0 && i < 6)
    if (i >= 0) travel += before.angleTo(camera.quaternion)
  }
  assert.ok(travel < Math.PI)
  visible(camera, match.ball.p)
})

test('rear view returns to the ball without diving at the turf during the turn', () => {
  const { match, camera, rig, car } = scene()
  for (let i = 0; i < 180; i++) {
    const rear = i >= 30 && i < 90
    const before = camera.quaternion.clone()
    rig.update(match, 1 / 60, true, rear)
    assert.ok(camera.quaternion.angleTo(before) * 60 < 9.5)
    assert.ok(Math.abs(camera.rotation.x) < 0.2)
    visible(camera, car.p)
    if (i === 89) assert.ok(camera.position.z < car.p.z)
  }
  assert.ok(camera.position.z > car.p.z)
  visible(camera, match.ball.p)
})

test('car cam eases through takeoff and landing without rolling into a turn', () => {
  const { match, camera, rig, car } = scene()
  const fps = 60
  let airborne = false
  for (let i = 0; i < 4 * fps; i++) {
    const before = camera.quaternion.clone()
    const steer = i > 140 ? 1 : 0
    const throttle = car.onGround ? 1 : 0
    match.step({ throttle, jump: i === 30, held: true, steer })
    match.step({ throttle, held: true, steer })
    rig.update(match, 1 / fps, false)
    match.events.length = 0
    airborne ||= !car.onGround
    if (i > 0) assert.ok(camera.quaternion.angleTo(before) * fps < 5)
    assert.ok(Math.abs(camera.rotation.z) < 0.001)
    visible(camera, car.p)
  }
  assert.ok(airborne && car.onGround)
  const nose = new Vector3(0, 0, -1).applyQuaternion(car.q)
  assert.ok(nose.dot(camera.getWorldDirection(new Vector3())) > 0.9)
})

test('a dribble onto the boards and a jump into the ball keep the car centred', () => {
  for (const fps of [30, 60, 120]) {
    const { match, car, camera, rig } = scene()
    car.p.set(38.948, RIDE, 12)
    car.q.setFromAxisAngle(car.normal, -1.004565)
    car.v.set(0, 0, -21.375).applyQuaternion(car.q)
    match.ball.p.set(45.8024, 1.315, 7.2446)
    match.ball.v.set(18.5195, 0, -11.5608)
    match.ball.spin.z = -6
    for (let i = 0; i < fps; i++) rig.update(match, 1 / fps, true)
    let hit = false
    const jumpTick = 120
    for (let i = 0; i < 176; i++) {
      match.step({
        throttle: i < jumpTick ? 1 : 0,
        boost: i < 44 || i >= 146,
        jump: i === jumpTick,
        held: i >= jumpTick && i < jumpTick + 12,
        roll: i >= jumpTick + 16 ? -1 : 0,
      })
      hit ||= match.events.some((e) => e.type === 'hit' && e.p.y > 3)
      if ((i + 1) % (120 / fps)) continue
      rig.update(match, 1 / fps, true)
      match.events.length = 0
      if (i < 80) continue
      const p = car.p.clone().project(camera)
      assert.ok(Math.abs(p.x) < 0.06 && p.y < -0.32 && p.y > -0.62)
      assert.ok(camera.fov < 85)
      visible(camera, match.ball.p)
    }
    assert.ok(hit && !car.onGround)
  }
})

test('an inverted car meeting a nearby ball from below keeps the goal in front', () => {
  const { match, car, camera, rig } = scene()
  car.p.set(2, 10, -42)
  car.onGround = false
  car.jumps = 2
  car.air = 0.8
  car.q.set(0, 0, 1, 0)
  car.v.set(0, -4.75, -17.5)
  match.ball.p.set(2, 11.65, -41.05)
  match.ball.v.set(0, -5, -23.75)
  match.phase = 'play'
  for (let i = 0; i < 60; i++) rig.update(match, 1 / 60, true)
  for (let i = 0; i < 84; i++) {
    const input = { boost: i >= 5 && i <= 12, throttle: i >= 25 && i < 34 ? 1 : 0, jump: i === 29 }
    match.step(input)
    match.step({ ...input, jump: false })
    rig.update(match, 1 / 60, true)
    if (match.phase === 'goal') break
    assert.ok(Math.abs(camera.rotation.y) < 0.045)
    visible(camera, car.p)
    visible(camera, match.ball.p)
  }
  assert.deepEqual(
    match.events.filter((e) => ['reset', 'flip', 'hit', 'goal'].includes(e.type)).map((e) => e.type),
    ['reset', 'flip', 'hit', 'goal'],
  )
})

test('end-wall corners never pull the boom into the goal pocket', () => {
  for (const fps of [30, 60, 120])
    for (const tracking of [false, true]) {
      const { match, car, camera, rig } = scene()
      const up = new Vector3(0, 1, 0)
      const roll = car.q.clone().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
      const radius = FIELD.corner - RIDE
      const speed = 22
      const offset = new Vector3()
      match.ball.p.set(4, 9, -43)
      for (let frame = -fps; frame < 2 * fps; frame++) {
        const t = Math.max(0, frame / fps)
        const angle = Math.min((t * speed) / radius, Math.PI / 2)
        const run = t * speed - angle * radius
        car.normal.set(-Math.cos(angle), 0, Math.sin(angle))
        car.p
          .set(FIELD.x - FIELD.corner - run, 10, FIELD.corner - FIELD.z)
          .addScaledVector(car.normal, -radius)
        car.q.setFromAxisAngle(up, angle).multiply(roll)
        car.v.set(0, 0, -speed).applyQuaternion(car.q)
        const before = camera.quaternion.clone()
        rig.update(match, 1 / fps, tracking)
        const boom = camera.position.clone().sub(car.p)
        if (frame >= 0) {
          visible(camera, car.p)
          assert.ok(boom.distanceTo(offset) * fps < 18)
          assert.ok(before.angleTo(camera.quaternion) * fps < 4)
        }
        offset.copy(boom)
      }
    }
})

test('wall turn through vertical and takeoff keep a steady view with steering control', () => {
  for (const fps of [30, 60, 120])
    for (const side of [-1, 1]) {
      const { match, car, camera, rig } = scene()
      const up = new Vector3(0, 1, 0)
      const roll = car.q.clone().setFromAxisAngle(new Vector3(0, 0, 1), (side * Math.PI) / 2)
      car.normal.set(-side, 0, 0)
      for (let frame = -fps; frame < 2 * fps; frame++) {
        const t = Math.max(0, frame / fps)
        const air = Math.max(0, t - 1)
        const angle = Math.min(t, 1) * Math.PI
        car.p.set(
          side * (FIELD.x - RIDE - 10 * air),
          8 + (1 - Math.cos(angle)) * 4 - 4 * air ** 2,
          -4 * Math.sin(angle) + air * 13,
        )
        car.q.setFromAxisAngle(up, side * (angle - 0.6 * air)).premultiply(roll)
        car.onGround = t < 1
        car.v.set(0, 0, -13).applyQuaternion(car.q)
        if (air) car.v.x = -side * 10
        const before = camera.quaternion.clone()
        rig.update(match, 1 / fps, false)
        if (frame < 0) continue
        visible(camera, car.p)
        assert.ok(before.angleTo(camera.quaternion) * fps < 5)
      }
      const nose = new Vector3(0, 0, -1).applyQuaternion(car.q)
      assert.ok(nose.dot(camera.getWorldDirection(new Vector3())) > 0.8)
    }
})

test('live approaches to a wall, corner, post and goal keep the lens moving continuously', () => {
  const up = new Vector3(0, 1, 0)
  const runs = [
    ['corner', 46, 10, -0.54, 420],
    ['wall jump', 46, 10, -1.14, 340],
    ['post', FIELD.goal - 0.75, -59, 0, 220],
    ['arch', FIELD.goal + 9, -59, Math.atan(0.5), 220],
    ['goal line', 8, 0.6 - FIELD.z, Math.PI / 2, 162],
    ['net', 0, -59, 0, 190],
  ]
  for (const [name, x, z, yaw, ticks] of runs)
    for (const tracking of [false, true])
      for (const boost of [false, true]) {
        const { match, car, camera, rig } = scene()
        car.boost = 100
        car.p.set(x, RIDE, z)
        car.q.setFromAxisAngle(up, yaw)
        car.v.set(0, 0, boost ? -MAX_SPEED : -19.8).applyQuaternion(car.q)
        for (let i = 0; i < 120; i++) rig.update(match, STEP, tracking)
        const arm = camera.position.clone().sub(car.p)
        let jump = Infinity
        for (let i = 0; i < ticks; i++) {
          if (name === 'wall jump' && car.p.y > 3.7) jump = Math.min(jump, i)
          const air = i - jump
          drive(
            car,
            {
              throttle: 1,
              boost,
              jump: air === 0,
              held: air >= 0 && air < 22,
              roll: air >= 0 && air < 79 ? 0.9 : 0,
              pitch: air > 18 && air < 62 ? -0.33 : 0,
              steer: air >= 7 && air < 90 ? 0.75 : 0,
            },
            STEP,
            () => {},
          )
          const before = camera.quaternion.clone()
          rig.update(match, STEP, tracking)
          const next = camera.position.clone().sub(car.p)
          assert.ok(before.angleTo(camera.quaternion) < 7 * STEP, name)
          assert.ok(next.distanceTo(arm) < 65 * STEP, name)
          assert.ok(boundary(camera.position, new Vector3()) > 0.1, name)
          visible(camera, car.p)
          arm.copy(next)
        }
        if (name === 'wall jump') assert.ok(jump < ticks)
      }
})
