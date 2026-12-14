import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from '../src/math.js'
import { Match, FIELD, STEP, CHASSIS, BALL, MAX_SPEED } from '../src/game.js'
import { ChaseRig } from '../src/camera.js'

const between = (n, low, high) => assert.ok(n >= low && n <= high, `${n} outside [${low}, ${high}]`)
const rig16x9 = () => new ChaseRig(new PerspectiveCamera(65, 16 / 9, 0.045, 1900))

test('field, goals, ball, speed and boosted approach remain in proportion', () => {
  between((2 * FIELD.z) / CHASSIS.length, 85, 88)
  between((2 * FIELD.x) / CHASSIS.width, 95, 99)
  between((2 * FIELD.goal) / CHASSIS.width, 20.8, 21.7)
  between((2 * BALL) / CHASSIS.length, 1.5, 1.6)
  between((2 * FIELD.z) / MAX_SPEED, 4.35, 4.55)
  const m = new Match()
  for (let s = 0; s < 3 && m.ball.owner === -1; s += STEP) m.step({ boost: true })
  assert.equal(m.ball.owner, 0)
  between(m.elapsed, 2.4, 2.48)
})

test('16:9 chase camera frames the bumper and distant ball at kickoff', () => {
  const m = new Match()
  const rig = rig16x9()
  for (let i = 0; i < 60; i++) rig.update(m, 1 / 60, true)
  const rear = new Vector3(CHASSIS.width / 2, 0, CHASSIS.length / 2).add(m.cars[0].p)
  between(rear.project(rig.camera).x, 0.105, 0.132)
  between(0.5 - m.cars[0].p.clone().project(rig.camera).y / 2, 0.72, 0.79)
  between(m.ball.p.clone().setX(BALL).project(rig.camera).x, 0.014, 0.019)
})

test('a lob across the roof stays in shot without snapping to the opposite heading', () => {
  for (const fps of [30, 60, 120]) {
    const m = new Match(true)
    const car = m.cars[0]
    const rig = rig16x9()
    m.ball.v.z = 22.5
    for (let i = -fps; i < fps; i++) {
      const before = rig.camera.quaternion.clone()
      m.ball.p.set(0, 15, car.p.z + (m.ball.v.z * i) / fps)
      rig.update(m, 1 / fps, true)
      if (i < -fps / 2) continue
      between(before.angleTo(rig.camera.quaternion) * fps, 0, 9)
      for (const p of [car.p, m.ball.p]) {
        const v = p.clone().project(rig.camera)
        between(v.z, 0, 1)
        between(Math.max(Math.abs(v.x), Math.abs(v.y)), 0, 0.94)
      }
    }
  }
})

test('on a run across the curved wall and ceiling the camera clears the car', () => {
  const m = new Match(true)
  const rig = rig16x9()
  const car = m.cars[0]
  car.q.setFromAxisAngle(car.normal, -Math.PI / 2)
  let reachedCeiling = false
  for (let i = 0; i < 245; i++) {
    m.step({ boost: true })
    m.step({ boost: true })
    rig.update(m, 1 / 60, true)
    m.events.length = 0
    if (car.normal.y < -0.99) reachedCeiling = true
    const eye = rig.camera.position
    between(eye.y, 0.1, FIELD.height)
    assert.ok(eye.distanceTo(car.p) > 1.65)
    const v = car.p.clone().project(rig.camera)
    between(v.z, 0, 1)
    between(Math.max(Math.abs(v.x), Math.abs(v.y)), 0, 0.99)
  }
  assert.ok(reachedCeiling)
})
