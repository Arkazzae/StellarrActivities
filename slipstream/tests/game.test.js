import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '../src/math.js'
import { Match, BALL, FIELD, RIDE, STEP, boundary } from '../src/game.js'
import { BALL_SPEED_LIMIT } from '../src/ball.js'
import { Replay } from '../src/replay.js'

function run(m, n, input = {}) {
  for (let i = 0; i < n; i++) m.step(input)
}

test('kickoff waits for input and a clean boosted shot scores only once', () => {
  const m = new Match()
  run(m, 500)
  assert.equal(m.time, 300)
  run(m, 600, { boost: true })
  assert.equal(m.phase, 'goal')
  assert.deepEqual(m.score, [1, 0])
  const t = m.time
  run(m, 320)
  assert.equal(m.phase, 'ready')
  assert.equal(m.time, t)
  assert.deepEqual(m.score, [1, 0])
  assert.equal(m.events.filter((e) => e.type === 'goal').length, 1)
  assert.equal(m.cars[0].boost, 100 / 3)
  assert.equal(m.cars[0].p.y, RIDE)
})

test('the opposing car can win a kickoff and score', () => {
  const m = new Match()
  m.score[0] = 5
  m.kickoff()
  m.step({ throttle: 1 })
  run(m, 600)
  assert.deepEqual(m.score, [5, 1])
})

test('the ball must cross the line completely, inside the posts and below the bar', () => {
  for (const [x, y, z, score] of [
    [0, 2, FIELD.z + BALL - 0.02, 0],
    [0, 2, FIELD.z + BALL + 0.02, 1],
    [FIELD.goal + 0.5, 2, FIELD.z - 0.5, 0],
    [0, FIELD.bar + 0.6, FIELD.z - 0.5, 0],
  ]) {
    const m = new Match()
    m.ball.p.set(x, y, z)
    m.step({ throttle: 1 })
    assert.equal(m.score[1], score)
    assert.ok(boundary(m.ball.p, new Vector3()) >= BALL - 0.001)
  }
})

test('the ball rebounds off walls, rounded corners and crossbar', () => {
  const edge = BALL + 0.08
  const corner = FIELD.corner - (FIELD.corner - edge) * Math.SQRT1_2
  for (const [x, y, z, vx, vy, vz] of [
    [FIELD.x - edge, 4, 0, 20, 0, 0],
    [0, FIELD.bar + 0.5, FIELD.z - edge, 0, 0, 40],
    [FIELD.x - corner, 7, FIELD.z - corner, 20, 0, 20],
    [0, FIELD.height - edge, 8, 0, 21, 0],
  ]) {
    const m = new Match(true)
    const b = m.ball
    b.p.set(x, y, z)
    b.v.set(vx, vy, vz)
    run(m, 5, { throttle: 1 })
    assert.ok(b.v.dot(new Vector3(vx, vy, vz)) < 0)
    assert.ok(boundary(b.p, new Vector3()) >= BALL - 0.002)
  }
})

test('cars drive through the curved boards, then jump off the wall', () => {
  const m = new Match(true),
    c = m.cars[0]
  c.q.setFromAxisAngle(c.normal, -Math.PI / 2)
  run(m, 490, { throttle: 1 })
  assert.ok(c.onGround && c.normal.x < -0.99 && c.p.y > 6)
  m.step({ jump: true })
  assert.ok(!c.onGround && c.v.x < -4.2 && c.v.x > -4.4)
})

test('double jump and directional flip have different impulses and reset on landing', () => {
  for (const throttle of [0, 1]) {
    const m = new Match(true),
      c = m.cars[0]
    m.step({ jump: true, held: true })
    run(m, 20, { held: true })
    m.step({ jump: true, throttle })
    assert.equal(c.jumps, 2)
    if (throttle) assert.ok(c.flip > 0 && c.v.z < -7.1 && c.v.z > -7.2)
    else assert.ok(!c.flip && c.v.y > 9.97 && c.v.y < 9.98)
    run(m, 300)
    assert.ok(c.onGround && c.jumps === 0 && c.flip === 0)
  }
})

test('nose up and boost produce a powered aerial', () => {
  const m = new Match(true),
    c = m.cars[0]
  m.step({ jump: true })
  run(m, 35, { throttle: -1, held: true })
  run(m, 115, { boost: true })
  assert.ok(c.p.y > 6 && !c.onGround)
  assert.equal(c.boost, 100)
  assert.equal(m.time, 300)
})

test('boost pickups require proximity and recharge after collection', () => {
  const m = new Match(),
    c = m.cars[0],
    pad = m.pads[0]
  c.p.set(pad.x, RIDE, pad.z)
  m.ball.p.x = 26
  c.boost = 50
  m.step({ steer: 1 })
  assert.equal(c.boost, 62)
  assert.equal(m.events.find((event) => event.type === 'pad').force, 12)
  assert.ok(pad.cool > 0)
  run(m, 120)
  assert.equal(c.boost, 62)
  run(m, 370)
  assert.equal(c.boost, 74)
  const large = m.pads.find((item) => item.big)
  c.p.set(large.x, RIDE, large.z)
  m.events.length = 0
  m.step({})
  assert.equal(m.events.find((event) => event.type === 'pad').force, 100)
})

test('a tie enters overtime only once the ball lands, then the golden goal ends play', () => {
  const m = new Match()
  m.ball.p.y = 3
  m.time = STEP
  m.step({ throttle: 1 })
  assert.ok(!m.overtime && m.time === 0)
  m.ball.p.y = BALL
  m.step({})
  assert.ok(m.overtime && m.phase === 'ready')
  m.ball.p.z = -FIELD.z - BALL - 0.02
  m.step({ throttle: 1 })
  run(m, 340)
  assert.deepEqual(m.score, [1, 0])
  assert.equal(m.phase, 'end')
})

test('replay shows recorded positions in order without changing live game state', () => {
  const m = new Match(),
    r = new Replay()
  for (let i = 0; i < 600; i++) {
    m.step({ boost: true })
    r.record(m)
  }
  const t = m.time,
    z = m.ball.p.z
  r.start(m)
  const first = r.advance(0).ball.p.z
  assert.ok(r.active)
  const last = r.advance(5).ball.p.z
  assert.ok(!r.active && last < first)
  assert.equal(m.time, t)
  assert.equal(m.ball.p.z, z)
  assert.deepEqual(m.score, [1, 0])
})

test('slow motion plays each recorded sound once across skipped and repeated frames', () => {
  const m = new Match(),
    r = new Replay()
  m.phase = 'play'
  for (const type of ['jump', 'flip', 'hit', 'land']) {
    const first = m.events.length
    m.emit(type, m.cars[0])
    r.record(m, first)
  }
  m.events.length = 0
  r.start(m)
  const sounds = (dt) => r.advance(dt).audioEvents.map((e) => e.type)
  assert.deepEqual(sounds(0), ['jump'])
  assert.deepEqual(sounds(STEP / 2), [])
  assert.deepEqual(sounds(2 * STEP), ['flip', 'hit'])
  assert.deepEqual(sounds(0.5), ['land'])
  assert.deepEqual(m.events, [])
})

test('stress test preserves a finite world during a full five-minute match', () => {
  const m = new Match()
  const normal = new Vector3()
  const radius = Math.hypot(FIELD.x, FIELD.z + FIELD.depth, FIELD.height)
  let max = STEP
  for (let i = 0; i < 120 * 550 && m.phase !== 'end'; i++) {
    m.step({
      throttle: Math.cos(i * 0.003),
      steer: Math.sin(i * 0.012),
      jump: i % 160 === 0,
      boost: i % 800 < 280,
      drift: i % 400 < 60,
    })
    for (const obj of [...m.cars, m.ball]) {
      assert.ok(obj.p.length() < radius && obj.v.length() <= BALL_SPEED_LIMIT + 1e-6)
      assert.ok(boundary(obj.p, normal) > -0.5)
      assert.ok(Math.abs(obj.q.length() - 1) < 0.01)
    }
    if (!m.overtime) max = Math.max(max, m.time)
    m.events.length = 0
  }
  assert.ok(max <= 300)
  assert.ok(m.overtime || m.phase === 'end')
})

test('after a regulation goal both replay paths freeze the clock and restart automatically on START', () => {
  for (const skipped of [false, true]) {
    const m = new Match('match', 'normal', false, { teamSize: 2 })
    const replay = new Replay()
    const step = () => {
      const first = m.events.length
      m.step({ throttle: 1 })
      replay.record(m, first)
    }
    for (let i = 0; i < 90; i++) step()
    m.ball.p.z = -FIELD.z - BALL - 0.02
    step()
    const t = m.time
    while (m.goalTime > STEP) step()
    replay.start(m)
    assert.ok(replay.active)
    if (!skipped) {
      const last = replay.advance(5)
      assert.ok(last.ball.p.z < -FIELD.z - BALL)
      assert.equal(last.audioEvents.filter((e) => e.type === 'goal').length, 1)
    }
    m.finishGoal()
    for (const label of ['3', '2', '1']) {
      assert.equal(m.countdown, label)
      assert.equal(m.phase, 'ready')
      run(m, 120, { boost: true, jump: true, throttle: 1 })
      assert.equal(m.time, t)
      assert.ok(m.cars.every((c) => !c.v.lengthSq() && c.onGround && c.boost === 100 / 3))
    }
    assert.equal(m.countdown, 'START!')
    assert.equal(m.phase, 'play')
    m.step({})
    assert.ok(m.time < t)
    assert.ok(m.cars.every((c) => !c.jumps))
    run(m, 90)
    assert.equal(m.countdown, '')
  }
})
