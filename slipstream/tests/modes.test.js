import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, FIELD, BALL, STEP } from '../src/game.js'
import { Replay } from '../src/replay.js'

function run(m, ticks, input = {}) {
  for (let i = 0; i < ticks; i++) m.step(input)
}

function enterNet(m, team) {
  m.ball.p.set(0, BALL, (team ? 1 : -1) * (FIELD.z + BALL + 0.1))
  m.ball.v.setScalar(0)
  m.step({ throttle: 1 })
}

test('boolean and named modes wait for input with the correct clock, cars and replay policy', () => {
  for (const [mode, time, cars, replay] of [
    ['match', 300, 2, true],
    ['practice', 300, 1, false],
    ['golden', 0, 2, true],
    ['rush', 90, 2, true],
    ['striker', 60, 1, false],
  ]) {
    const m = new Match(mode)
    const start = m.ball.p.clone()
    run(m, 30)
    assert.equal(m.mode, mode)
    assert.equal(m.difficulty, 'normal')
    assert.equal(m.training, mode === 'practice')
    assert.equal(m.replays, replay)
    assert.equal(m.cars.length, cars)
    assert.equal(m.time, time)
    assert.equal(m.phase, 'ready')
    assert.ok(m.ball.p.equals(start))
  }
  assert.equal(new Match().mode, 'match')
  assert.equal(new Match(false).mode, 'match')
  assert.equal(new Match(true).mode, 'practice')
  const practice = new Match('practice')
  practice.kickoff(3)
  run(practice, 180, { boost: true })
  assert.equal(practice.drill, 3)
  assert.equal(practice.time, 300)
  assert.equal(practice.cars[0].boost, 100)
})

test('golden goal has no countdown and ends after the first goal for either team', () => {
  for (const team of [0, 1]) {
    const m = new Match('golden')
    const replay = new Replay()
    for (let i = 0; i < 80; i++) {
      m.step({ throttle: 1 })
      replay.record(m)
    }
    assert.equal(m.phase, 'play')
    assert.equal(m.time, 0)
    assert.ok(!m.overtime)
    enterNet(m, team)
    assert.equal(m.phase, 'goal')
    replay.start(m)
    assert.ok(replay.active)
    assert.equal(replay.advance(1).scorer, team)
    run(m, 400, { throttle: 1 })
    assert.equal(m.phase, 'end')
    assert.deepEqual(m.score, team ? [0, 1] : [1, 0])
    assert.equal(m.time, 0)
  }
})

test('rush keeps full boost and counts down after each goal except the winner', () => {
  const m = new Match('rush')
  let rivalBoosted = false
  for (let i = 0; i < 210; i++) {
    m.step({ boost: true })
    assert.ok(m.cars.every((c) => c.boost === 100))
    rivalBoosted ||= m.cars[1].boosting
  }
  assert.ok(rivalBoosted)
  assert.ok(Math.abs(m.time - 88.25) < 1e-8)
  assert.ok(m.pads.every((p) => p.cool === 0))
  for (const team of [0, 1]) {
    enterNet(m, team)
    assert.equal(m.phase, 'goal')
    const frozen = m.time
    for (let i = 0; i < 330 && m.phase === 'goal'; i++) m.step({})
    for (const label of ['3', '2', '1']) {
      assert.equal(m.phase, 'ready')
      assert.equal(m.countdown, label)
      run(m, 1 / STEP, { throttle: 1, boost: true, jump: true })
      assert.equal(m.time, frozen)
      assert.ok(m.cars.every((c) => c.boost === 100 && !c.v.lengthSq() && c.onGround))
    }
    assert.equal(m.phase, 'play')
    assert.equal(m.countdown, 'START!')
    m.step({})
    assert.ok(m.time < frozen)
  }
  m.time = STEP
  m.step({ throttle: 1 })
  assert.ok(m.overtime)
  assert.equal(m.phase, 'ready')
  assert.ok(m.cars.every((c) => c.boost === 100))
  enterNet(m, 0)
  run(m, 330)
  assert.equal(m.phase, 'end')
  assert.equal(m.countdown, '')
  assert.deepEqual(m.score, [2, 1])
})

test('striker keeps serving without further input and stops at 60 seconds with no free goals', () => {
  const m = new Match('striker')
  const start = m.ball
  m.step({ steer: 1 })
  run(m, 719)
  assert.equal(m.shot, 2)
  assert.notEqual(m.ball, start)
  assert.equal(m.phase, 'play')
  assert.ok(Math.abs(m.time - 54) < 1e-8)
  run(m, 6479)
  assert.equal(m.phase, 'play')
  assert.equal(m.shot, 10)
  m.ball.p.y = 8
  m.step({})
  assert.equal(m.phase, 'end')
  assert.equal(m.time, 0)
  assert.deepEqual(m.score, [0, 0])
  assert.ok(!m.overtime)
})

test('each striker pass can be finished using ordinary driving inputs', () => {
  // A measured run-up for each pass. The sixth needs steering, the
  // seventh a jump. Test both sides without moving the ball by hand.
  const boosts = [0, 0, 90, 120, 40, 60, 240, 40]
  for (let shot = 1; shot <= 16; shot++) {
    const m = new Match('striker')
    while (m.shot < shot) m.kickoff()
    const pass = (shot - 1) % boosts.length
    for (let i = 0; i < 720 && m.phase !== 'goal' && m.shot === shot; i++) {
      m.step({
        throttle: 1,
        boost: i < boosts[pass],
        steer: pass === 5 && i < 6 ? (shot > 8 ? 1 : -1) : 0,
        pitch: 0,
        jump: pass === 6 && i === 84,
        held: pass === 6 && i >= 84 && i < 89,
      })
    }
    assert.equal(m.phase, 'goal', 'pass ' + shot)
    assert.equal(m.ball.owner, 0)
    assert.deepEqual(m.score, [1, 0])
    const time = m.time
    run(m, 150)
    assert.equal(m.phase, 'play')
    assert.equal(m.shot, shot + 1)
    assert.equal(m.ball.owner, -1)
    assert.ok(Math.abs(m.time - (time - 1.25)) < 1e-8)
    assert.equal(m.events.filter((e) => e.type === 'goal').length, 1)
  }
})

test('striker ignores an own goal and counts a finish on the last tick exactly once', () => {
  const m = new Match('striker')
  enterNet(m, 1)
  assert.deepEqual(m.score, [0, 0])
  assert.equal(m.shot, 2)
  m.time = STEP
  enterNet(m, 0)
  run(m, 360, { boost: true })
  assert.equal(m.phase, 'end')
  assert.deepEqual(m.score, [1, 0])
  assert.equal(m.time, 0)
})

test('difficulty changes decisions while the default bot keeps the standard kickoff', () => {
  const play = (difficulty) => {
    const m = new Match('match', difficulty)
    m.step({ throttle: 1 })
    run(m, 370)
    return m
  }
  const easy = play('easy')
  const normal = play('normal')
  const hard = play('hard')
  assert.equal(easy.ball.owner, -1)
  assert.equal(normal.ball.owner, 1)
  assert.equal(hard.ball.owner, 1)
  assert.ok(play().ball.p.equals(normal.ball.p))
  run(hard, 390)
  assert.deepEqual(hard.score, [0, 1])
  assert.equal(hard.phase, 'goal')
})
