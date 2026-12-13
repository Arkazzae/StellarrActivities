import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, STEP } from '../src/game.js'
import { FrameInterpolator } from '../src/interpolate.js'
import { Replay } from '../src/replay.js'

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`)
}

test('rounding RAF timestamps and skipping ticks preserves constant motion at 60–240 Hz', () => {
  for (const hz of [60, 90, 120, 144, 165, 240]) {
    const m = new Match(true)
    const frames = new FrameInterpolator()
    const { cars, ball } = frames.sample(m, 0)
    const car = m.cars[0]
    const z = car.p.z
    let time = 0,
      acc = 0
    for (let frame = 1; frame <= hz; frame++) {
      const now = Math.round((frame * 10000) / hz) / 10000
      acc += now - time
      time = now
      while (acc >= STEP) {
        if (acc < STEP * 2) frames.capture(m)
        car.p.z -= 32 * STEP
        m.ball.p.x += 21 * STEP
        m.elapsed += STEP
        acc -= STEP
      }
      const view = frames.sample(m, acc / STEP)
      assert.equal(view.cars[0], cars[0])
      assert.equal(view.ball, ball)
      const t = Math.max(0, now - STEP)
      near(view.elapsed, t)
      near(view.cars[0].p.z, z - 32 * t)
      near(view.ball.p.x, 21 * t)
    }
  }
})

test('sampling suspension, wheels and rotations leaves the simulation and its events intact', () => {
  const m = new Match('match', 'normal', false, { teamSize: 4 })
  m.localSlot = 7
  const frames = new FrameInterpolator()
  const c = m.cars[7]
  c.q.identity()
  frames.capture(m)
  c.travel = 0.2
  c.compression = 0.06
  c.settleLift = 0.1
  c.v.z = -4
  c.q.setFromAxisAngle(c.normal, 0.4)
  c.settle.setFromAxisAngle(c.normal, 0.1)
  m.ball.q.setFromAxisAngle(c.normal, 0.2)
  m.emit('hit', c)
  const before = JSON.stringify(m)
  const view = frames.sample(m, 0.25)
  const d = view.cars[view.localSlot]
  near(d.travel, 0.05)
  near(d.compression, 0.015)
  near(d.settleLift, 0.025)
  near(d.v.z, -1)
  near(d.q.angleTo(c.q), 0.3)
  near(d.settle.angleTo(c.settle), 0.075)
  near(view.ball.q.angleTo(m.ball.q), 0.15)
  assert.equal(view.events[0].slot, 7)
  const p = d.p,
    q = d.q
  frames.sample(m, 0.75)
  assert.equal(d.p, p)
  assert.equal(d.q, q)
  near(d.travel, 0.15)
  assert.deepEqual(JSON.stringify(m), before)
})

test('kickoff, teleports and respawns never drag a body across the pitch', () => {
  const m = new Match()
  const frames = new FrameInterpolator()
  frames.capture(m)
  const c = m.cars[0]
  c.demos++
  c.p.x += 0.5
  c.travel = 5
  m.ball.p.z += 34
  const old = frames.sample(m, 0.1)
  assert.equal(old.cars[0].p.x, c.p.x)
  assert.equal(old.cars[0].travel, 5)
  assert.equal(old.ball.p.z, 34)
  m.kickoff()
  const next = frames.sample(m, 0.5)
  assert.notEqual(next.cars[0], old.cars[0])
  assert.notEqual(next.ball, old.ball)
  assert.deepEqual(next.cars[0].p, m.cars[0].p)
  assert.deepEqual(next.ball.p, m.ball.p)
  frames.capture(m)
  m.ball.p.z += 0.3
  m.phase = 'end'
  assert.deepEqual(frames.sample(m, 0).ball.p, m.ball.p)
})

test('slow motion blends across the replay ring without altering a recording or firing sounds early', () => {
  const m = new Match(),
    r = new Replay()
  m.phase = 'play'
  const c = m.cars[0]
  for (let tick = 0; tick < r.frames.length + 2; tick++) {
    c.p.x = tick * 0.1
    m.ball.p.z = -tick * 0.1
    m.events.length = 0
    if (tick === 3) m.emit('hit', c)
    r.record(m)
  }
  r.start(m)
  const s = r.advance(0),
    ball = s.ball,
    car = s.cars[0]
  const end = r.size + 1
  near(car.p.x, 0.2)
  r.advance(STEP)
  assert.ok(car.p.x > 0.2 && car.p.x < 0.3)
  assert.equal(s.audioEvents.length, 0)
  r.advance(STEP)
  assert.equal(s.audioEvents[0].type, 'hit')
  let previous = car.p.x
  while (s.progress < 1) {
    r.advance(1 / 144)
    assert.equal(s.ball, ball)
    assert.equal(s.cars[0], car)
    assert.equal(s.audioEvents.length, 0)
    assert.ok(car.p.x > previous)
    near(car.p.x, 0.2 + s.progress * (r.size - 1) * 0.1)
    near(car.p.x, -ball.p.z)
    previous = car.p.x
  }
  near(car.p.x, end * 0.1)
  r.start(m)
  near(r.advance(0).cars[0].p.x, 0.2)
})

test('network replay sync never rewinds on a clock correction or bridges a demolition', () => {
  const m = new Match(),
    r = new Replay()
  m.phase = 'play'
  const c = m.cars[0]
  for (let i = 0; i < 10; i++) {
    m.events.length = 0
    c.demos = i > 0 ? 1 : 0
    c.p.x = i * 0.2
    if (i === 1) m.emit('jump', c)
    r.record(m)
  }
  m.reviewTicks = r.ticks - 1
  r.sync(m)
  const s = r.state
  assert.equal(s.cars[0].p.x, 0)
  assert.equal(s.audioEvents.length, 0)
  --m.reviewTicks
  r.sync(m)
  const x = s.cars[0].p.x
  assert.ok(x > 0.2 && x < 0.4)
  assert.equal(s.audioEvents[0].type, 'jump')
  ++m.reviewTicks
  r.sync(m)
  assert.equal(s.cars[0].p.x, x)
  assert.equal(s.audioEvents.length, 0)
})
