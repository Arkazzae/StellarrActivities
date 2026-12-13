import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, FIELD, STEP, BALL, CHASSIS, MAX_SPEED, RIDE, boundary } from '../src/game.js'
import { Vector3 } from '../src/math.js'
import { touchCars } from '../src/ball.js'
import { updatePads } from '../src/pads.js'
import { Replay } from '../src/replay.js'

const online = (teamSize = 4) => new Match('match', 'normal', true, { teamSize })

test('match settings accept supported sizes and clocks without changing drills or special mode rules', () => {
  for (const duration of [120, 180, 300, 600]) {
    const m = new Match('match', 'normal', false, { teamSize: 3, duration, unlimitedBoost: true })
    assert.equal(m.duration, duration)
    assert.equal(m.time, duration)
    assert.equal(m.cars.length, 6)
    m.step({ throttle: 1, boost: true })
    assert.ok(m.cars.every((c) => c.boost === 100))
    assert.ok(m.time < duration)
  }
  for (const [mode, count, duration, unlimited] of [
    [true, 1, 300, true],
    ['striker', 1, 60, true],
    ['rush', 8, 90, true],
    ['golden', 8, 0, false],
  ]) {
    const m = new Match(mode, 'normal', false, { teamSize: 4, duration: 120, unlimitedBoost: !unlimited })
    assert.equal(m.cars.length, count)
    assert.equal(m.teamSize, count === 1 ? 1 : 4)
    assert.equal(m.time, duration)
    assert.equal(m.unlimitedBoost, unlimited)
  }
  for (const config of [
    null,
    {},
    { teamSize: 5, duration: -1, unlimitedBoost: 1 },
    { teamSize: '3', duration: '120' },
  ]) {
    const m = new Match('match', 'normal', true, config)
    assert.deepEqual([m.teamSize, m.time, m.unlimitedBoost], [1, 300, false])
  }
})

test('all roster sizes have distinct mirrored kickoff lanes aimed at midfield', () => {
  for (const n of [1, 2, 3, 4]) {
    const m = online(n)
    m.localTeam = 1
    assert.equal(m.localSlot, 1)
    m.localSlot = 2 * n - 2
    assert.equal(m.localTeam, 0)
    for (let round = 0; round < 2; round++) {
      assert.equal(m.cars.length, 2 * n)
      assert.equal(m.localSlot, 2 * n - 2)
      for (const [i, c] of m.cars.entries()) {
        assert.deepEqual([c.slot, c.team], [i, i % 2])
        const opposite = m.cars[i ^ 1]
        assert.ok(c.p.x + opposite.p.x === 0 && c.p.z + opposite.p.z === 0)
        const f = new Vector3(0, 0, -1).applyQuaternion(c.q)
        assert.ok(f.dot(new Vector3(-c.p.x, 0, -c.p.z).normalize()) > 0.9999)
        for (const other of m.cars) if (other !== c) assert.ok(c.p.distanceTo(other.p) > 2 * CHASSIS.length)
      }
      m.score[0]++
      m.kickoff()
    }
  }
})

test('solo teammates wait for the player, cover the shot and rotate when a defender reaches the ball', () => {
  const m = new Match('match', 'normal', false, { teamSize: 4 })
  m.step({})
  assert.equal(m.phase, 'ready')
  m.step({ throttle: 1 })
  assert.equal(m.phase, 'play')
  assert.deepEqual(m.roles, [undefined, 'attack', 'support', 'support', 'wing', 'wing', 'defend', 'defend'])
  for (const c of m.cars) assert.ok(m.inputs[c.slot].throttle > 0)
  m.cars[6].p.set(0, RIDE, 5)
  m.cars[7].p.set(0, RIDE, -5)
  m.step({})
  assert.deepEqual(m.roles.slice(6), ['attack', 'attack'])
  assert.equal(m.roles.filter((x) => x === 'attack').length, 2)
  m.cars[6].demoTime = 1
  m.step({})
  assert.equal(m.roles[6], undefined)
  assert.ok([2, 4].some((i) => m.roles[i] === 'attack'))
})

test('online controls distinguish idle, missing, bot and human seats, including the last driver', () => {
  const m = online()
  m.localSlot = 7
  assert.equal(m.localTeam, 1)
  m.step([{}, undefined])
  assert.equal(m.phase, 'ready')
  const controls = new Array(8)
  controls[7] = { throttle: 10, steer: Infinity, boost: 1, jump: true }
  m.step(controls)
  assert.equal(m.phase, 'play')
  assert.equal(m.inputs[7].throttle, 1)
  assert.equal(m.inputs[7].steer, 0)
  assert.equal(m.inputs[7].boost, false)
  assert.equal(m.cars[7].jumps, 1)
  assert.ok(m.events.some((e) => e.type === 'jump' && e.team === 1 && e.slot === 7))
  assert.ok(m.cars.slice(0, 7).every((c) => !c.throttle))
  assert.ok(m.roles.every((role) => role === undefined))
  m.step([{}, null, undefined, null])
  assert.ok(m.roles[1] && m.roles[3])
  assert.equal(m.roles.filter(Boolean).length, 2)
  assert.ok(m.inputs[1].throttle > 0)
  m.step([])
  assert.ok(m.roles.every((role) => role === undefined))
})

test('both teams predict the same bot controls and contest a kickoff without a vertical stalemate', () => {
  const host = online(),
    client = online()
  client.localSlot = 7
  client.predicting = true
  const inputs = Array(8).fill(null)
  for (let i = 0; i < 4 / STEP; i++) {
    host.step(inputs)
    client.step(inputs)
    assert.ok(boundary(host.ball.p, new Vector3()) > BALL - 0.1)
  }
  assert.ok(inputs.every((i) => i === null))
  assert.deepEqual(client.inputs, host.inputs)
  assert.deepEqual(client.roles, host.roles)
  assert.deepEqual(client.ball, host.ball)
  assert.deepEqual(client.cars, host.cars)
  assert.deepEqual(
    host.events.filter((e) => e.type === 'hit').map((e) => e.team),
    [0, 1],
  )
  assert.ok(Math.abs(host.ball.p.x) > 10)
})

test('late roster pairs collide, opponents can be demolished and four teammates can respawn together', () => {
  for (const victim of [4, 7]) {
    const m = online()
    const a = m.cars[6],
      b = m.cars[victim]
    a.p.set(10, RIDE, CHASSIS.length + 0.1)
    a.q.identity()
    a.v.z = -MAX_SPEED
    b.p.set(10, RIDE, 0)
    b.q.identity()
    const inputs = []
    inputs[6] = { boost: true }
    m.step(inputs)
    if (victim === 4) {
      assert.ok(b.v.z < -10)
      assert.equal(b.demoTime, 0)
      assert.ok(m.events.some((e) => e.type === 'bump' && e.slot === 6))
      continue
    }
    assert.equal(b.demoTime, 3)
    assert.ok(m.events.some((e) => e.type === 'demo' && e.slot === 7 && e.team === 1))
    const orange = m.cars.filter((c) => c.team === 1)
    for (const c of orange) c.demoTime = STEP
    m.step([])
    assert.deepEqual(
      m.events.filter((e) => e.type === 'respawn').map((e) => e.slot),
      [1, 3, 5, 7],
    )
    for (const c of orange) {
      assert.equal(m.cars[c.slot], c)
      assert.ok(!c.demoTime && c.onGround && c.p.z < 0 && c.team === 1)
      for (const other of orange) if (other !== c) assert.ok(c.p.distanceTo(other.p) > CHASSIS.length)
    }
  }
})

test('a pad rewards the closest arrival once and grants extended contact only to that driver', () => {
  const m = online()
  const a = m.cars[2],
    b = m.cars[6]
  a.q.identity()
  b.q.identity()
  a.p.set(1, RIDE, 0)
  b.p.set(0, RIDE, 0)
  a.boost = b.boost = 0
  const pad = { x: 0, z: 0, cool: 0 }
  const tick = () => updatePads([pad], m.cars, STEP, m.emit)
  tick()
  assert.deepEqual([a.boost, b.boost, pad.locked], [0, 12, 6])
  b.p.x = 2.18
  tick()
  assert.equal(pad.locked, 6)
  a.p.x = 2.18
  b.p.x = 5
  pad.cool = 0
  tick()
  assert.equal(pad.locked, undefined)
  assert.equal(a.boost, 0)
  a.p.x = 0
  tick()
  assert.deepEqual(
    m.events.map((e) => [e.type, e.team, e.slot]),
    [
      ['pad', 0, 6],
      ['pad', 0, 2],
    ],
  )
})

test('a three-car challenge combines every impulse and leaves ownership with the strongest team or neutral', () => {
  function challenge(speed, reverse = false) {
    const m = online()
    const [side, blue, orange] = m.cars.slice(5)
    const d = CHASSIS.length / 2 + BALL - 0.05
    m.ball.p.set(0, 6, 0)
    side.p.set(d, 6, 0)
    side.q.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
    side.v.x = -6
    blue.p.set(0, 6, d)
    blue.q.identity()
    blue.v.z = -20
    orange.p.set(0, 6, -d)
    orange.q.set(0, 1, 0, 0)
    orange.v.z = speed
    touchCars(reverse ? [...m.cars].reverse() : m.cars, m.ball, m.emit)
    assert.deepEqual(
      m.events
        .filter((e) => e.type === 'hit')
        .map((e) => e.slot)
        .sort(),
      [5, 6, 7],
    )
    return m.ball
  }
  for (const [speed, owner] of [
    [15, 0],
    [20, -1],
    [25, 1],
  ]) {
    const b = challenge(speed),
      reversed = challenge(speed, true)
    assert.equal(b.owner, owner)
    assert.equal(reversed.owner, owner)
    assert.ok(b.v.x < -5)
    assert.ok(b.v.distanceTo(reversed.v) < 1e-8)
  }
})

test('a team goal resets all slots, keeps the local seat and settles overtime on the next point', () => {
  const m = online(3)
  m.localSlot = 5
  m.phase = 'play'
  const first = m.cars
  m.ball.p.z = -FIELD.z - BALL - 0.2
  m.step([])
  assert.deepEqual(m.score, [1, 0])
  for (let i = 0; i < 320; i++) m.step([])
  assert.equal(m.phase, 'ready')
  assert.equal(m.localSlot, 5)
  assert.equal(m.localTeam, 1)
  assert.equal(m.cars.length, 6)
  assert.ok(m.cars.every((c, i) => c !== first[i] && c.slot === i))
  m.score[1] = 1
  m.time = STEP / 2
  m.phase = 'play'
  m.step([])
  assert.ok(m.overtime)
  assert.equal(m.cars.length, 6)
  m.ball.p.z = FIELD.z + BALL + 0.2
  m.step([{ throttle: 1 }])
  for (let i = 0; i < 320; i++) m.step([])
  assert.equal(m.phase, 'end')
  assert.deepEqual(m.score, [1, 2])
})

test('replays retain historical cars, slot sounds and pad locks when the roster changes between matches', () => {
  const replay = new Replay()
  for (const n of [4, 2, 3, 1]) {
    const m = online(n),
      slot = 2 * n - 1
    m.localSlot = slot
    m.phase = 'play'
    const c = m.cars[slot]
    m.emit('pad', c, 12)
    m.pads[0].cool = 4
    m.pads[0].locked = slot
    c.boost = 56
    replay.record(m)
    c.boost = 20
    c.spin.x = 4
    m.pads[0].cool = 0
    m.pads[0].locked = undefined
    replay.record(m, m.events.length)
    replay.start(m)
    const state = replay.advance(0)
    assert.equal(state.localSlot, slot)
    assert.equal(state.teamSize, n)
    assert.equal(state.cars.length, 2 * n)
    assert.equal(state.cars[slot].boost, 56)
    assert.equal(state.cars[slot].spin.x, 0)
    assert.equal(state.audioEvents[0].slot, slot)
    assert.equal(state.pads[0].cool, 4)
    assert.equal(state.pads[0].locked, slot)
    assert.equal(m.pads[0].cool, 0)
    replay.advance(2 * STEP)
    assert.equal(state.pads[0].locked, undefined)
    assert.equal(state.cars[slot].boost, 20)
  }
})
