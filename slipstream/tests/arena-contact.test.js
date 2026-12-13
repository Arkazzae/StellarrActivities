import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 as V } from '../src/math.js'
import { BALL, FIELD, STEP, boundary, RIDE } from '../src/field.js'
import { Match } from '../src/game.js'
import { BALL_SPEED_LIMIT, moveBall, resolveBallBoundary } from '../src/ball.js'

const { x: X, z: Z, height: top, corner: C, curve: R, goal: G, bar: H, depth: D, arch: A } = FIELD
const inward = new V()
const signs = [-1, 1]
function surface(point, direction) {
  for (const offset of [-0.04, 0, 0.04]) {
    const gap = boundary(point.clone().addScaledVector(direction, offset), inward)
    assert.ok(Math.abs(gap - offset) < 1e-6, 'signed gap at ' + point.toArray())
    assert.ok(inward.distanceTo(direction) < 1e-5, 'normal at ' + point.toArray())
  }
}

test('the corner arc sweeps continuously between the turf, side cage and ceiling', () => {
  for (const sx of signs)
    for (const sz of signs)
      for (const sy of signs) {
        for (const yaw of [0, 0.42, Math.PI / 4, 1.16, Math.PI / 2]) {
          const x = sx * Math.sin(yaw),
            z = sz * Math.cos(yaw)
          for (const a of [0, Math.PI / 6, Math.PI / 3, Math.PI / 2]) {
            const radius = C - R + R * Math.sin(a)
            const rise = R * (1 - Math.cos(a))
            surface(
              new V(sx * (X - C) + radius * x, sy === 1 ? rise : top - rise, sz * (Z - C) + radius * z),
              new V(-x * Math.sin(a), sy * Math.cos(a), -z * Math.sin(a)),
            )
          }
        }
      }
})

test('the side of the ramp tapers across the pitch and leaves the goal entrance flat', () => {
  for (const sx of signs)
    for (const sz of signs) {
      for (const t of [0.2, 0.45, 0.68, 0.9]) {
        const r = R * t * t * (3 - 2 * t)
        const w = r * (1 - Math.SQRT1_2)
        const slope = 1.5 * R * t * (1 - t)
        surface(
          new V(sx * (G + 4 * t), w, sz * (Z - w)),
          new V(sx * slope * (1 - Math.SQRT2), Math.SQRT1_2, -sz * Math.SQRT1_2).normalize(),
        )
      }
      for (const depth of [-2, -1.6, -0.5, 0, 2, D - 1]) {
        const p = new V(sx * (G - 0.65), RIDE, sz * (Z + depth))
        assert.equal(boundary(p, inward), RIDE)
        assert.equal(inward.y, 1)
      }
    }
})

test('rounded posts and crossbar meet both the goal line and the full depth of the net', () => {
  for (const sx of signs)
    for (const sz of signs) {
      for (const a of [0, 0.2, Math.PI / 4, 1.35, Math.PI / 2]) {
        const n = new V(-sx * Math.cos(a), -Math.sin(a), 0)
        for (const depth of [0.1, D / 4, D / 2, D - 0.5]) {
          const point = new V(sx * (G - A), H - A, sz * (Z + depth)).addScaledVector(n, -A)
          surface(point, n)
        }
        const rim = new V(sx * (G - A), H - A, sz * Z).addScaledVector(n, -A)
        const direction = n
          .clone()
          .multiplyScalar(0.8)
          .setZ(-sz * 0.6)
        const b = new Match('practice').ball
        b.p.copy(rim).addScaledVector(direction, BALL - 0.01)
        b.v.copy(direction).multiplyScalar(-24)
        const sounds = []
        resolveBallBoundary(b, (...args) => sounds.push(args[3]))
        assert.deepEqual(sounds, ['post'])
        assert.ok(Math.abs(b.v.dot(direction) - 14.4) < 1e-7)
      }
      // A point just behind the end board should return to the field, not
      // be pushed all the way sideways into the goal.
      const gap = boundary(new V(sx * (G + 2), 4, sz * (Z + 0.03)), inward)
      assert.ok(Math.abs(gap + 0.03) < 1e-7)
      assert.equal(inward.z, -sz)
    }
})

test('maximum-speed shots rebound within the impact step without crossing the cage', () => {
  for (const sz of signs) {
    for (const [point, normal] of [
      [new V(0, 4, sz * (Z + D)), new V(0, 0, -sz)],
      [new V(0, top, 0), new V(0, -1, 0)],
      [new V(0, 0, 0), new V(0, 1, 0)],
      [new V(G, 4, sz * (Z + D / 2)), new V(-1, 0, 0)],
      [new V(0, H, sz * (Z + D / 2)), new V(0, -1, 0)],
      [
        new V(X - C + C * Math.SQRT1_2, 7, sz * (Z - C + C * Math.SQRT1_2)),
        new V(-Math.SQRT1_2, 0, -sz * Math.SQRT1_2),
      ],
    ]) {
      const b = new Match('practice').ball
      b.p.copy(point).addScaledVector(normal, BALL + 0.3)
      b.v.copy(normal).multiplyScalar(-BALL_SPEED_LIMIT)
      moveBall(b, STEP, () => {})
      assert.ok(boundary(b.p, inward) > BALL + 0.22)
      assert.ok(Math.abs(b.v.dot(normal) - BALL_SPEED_LIMIT * 0.6) < 0.2)
    }
  }
})

test('a fast glancing shot can touch a post even when both ends of a step clear it', () => {
  const b = new Match('practice').ball
  const n = new V(-0.8, 0, -0.6)
  const tangent = new V(-0.6, 0, 0.8)
  b.p
    .set(G, 4, Z)
    .addScaledVector(n, BALL - 0.01)
    .addScaledVector(tangent, -0.35)
  b.v.copy(tangent).multiplyScalar(BALL_SPEED_LIMIT)
  assert.ok(boundary(b.p, inward) > BALL)
  assert.ok(boundary(b.p.clone().addScaledVector(b.v, STEP), inward) > BALL)
  const sounds = []
  moveBall(b, STEP, (...args) => sounds.push(args[3]))
  assert.deepEqual(sounds, ['post'])
  assert.ok(b.v.dot(n) > 4)
  assert.ok(boundary(b.p, inward) > BALL)
})

test('a grounded driver can enter the goal at speed and rebound from its back', () => {
  for (const sz of signs) {
    const m = new Match('practice')
    const car = m.cars[0]
    car.p.set(0, RIDE, sz * (Z - 4))
    if (sz === 1) car.q.set(0, 1, 0, 0)
    car.v.z = sz * 30
    let deep = 0
    for (let i = 0; i < 90; i++) {
      m.step({ throttle: 1 })
      deep = Math.max(deep, sz * car.p.z - Z)
      assert.ok(boundary(car.p, inward) > 0)
    }
    assert.ok(deep > D - 1)
    assert.ok(m.events.some((e) => e.type === 'bump'))
  }
})

test('after a glancing strike on the net the floor takes over from the rear wall', () => {
  const match = new Match('practice')
  const car = match.cars[0]
  car.p.set(9.04703631270677, 6.479087962303311, Z - 6)
  car.v.set(-17.474284449143585, 0, 27.728144690736507)
  car.q.set(0, 0.9607328175769971, 0, 0.27747513984240907)
  car.onGround = false
  let reachedNet = false
  for (let i = 0; i < 140; i++) {
    match.step({ throttle: 1, boost: true })
    reachedNet ||= car.p.z > Z + D - 1
    assert.ok(boundary(car.p, inward) > 0)
  }
  assert.ok(reachedNet)
})
