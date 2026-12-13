import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from '../src/math.js'
import { FIELD, MAX_SPEED, Match, RIDE, boundary } from '../src/game.js'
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

test('speed pulls the boom back and widens the lens, independently of refresh rate', () => {
  for (const fps of [30, 60, 120]) {
    const { match, car, camera, rig } = scene()
    for (let i = 0; i < fps; i++) rig.update(match, 1 / fps, false)
    const normal = camera.fov
    const distance = camera.position.distanceTo(car.p)
    car.v.z = -MAX_SPEED
    car.boosting = true
    for (let i = 0; i < fps; i++) rig.update(match, 1 / fps, false)
    assert.ok(camera.fov - normal > 5 && camera.fov - normal < 7)
    assert.ok(camera.position.distanceTo(car.p) > distance + 0.4)
    visible(camera, car.p)
    car.v.z = 0
    car.boosting = false
    for (let i = 0; i < fps; i++) rig.update(match, 1 / fps, false)
    assert.ok(Math.abs(normal - camera.fov) < 0.1)
  }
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
