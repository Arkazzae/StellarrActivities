import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from '../src/math.js'
import { Match, STEP, FIELD, KICKOFF, BALL, RIDE } from '../src/game.js'
import { applyMatch, createDuel, packMatch } from '../src/net-match.js'

function transfer(host, client) {
  const payload = JSON.stringify(packMatch(host))
  assert.ok(Buffer.byteLength(payload) < 2048)
  const wire = JSON.parse(payload)
  assert.equal(applyMatch(client, wire), true)
  return wire
}

function symmetric(m) {
  assert.equal(m.phase, 'ready')
  const [a, b] = m.cars
  assert.deepEqual(a.p.toArray(), [0, RIDE, KICKOFF])
  assert.deepEqual(b.p.toArray(), [0, RIDE, -KICKOFF])
  assert.equal(a.boost, b.boost)
  assert.equal(new Vector3(0, 0, -1).applyQuaternion(b.q).z, 1)
  assert.ok(m.pads.every((p) => !p.cool))
}

function onGoalLine(host, end = 1) {
  host.phase = 'play'
  host.ball.p.set(0, 4, end * (FIELD.z + BALL - 0.05))
  host.ball.v.set(0, 0, end * 12)
}

test('either driver can start and boost immediately, neither seat falls back to the bot', () => {
  const controls = Object.freeze({ throttle: 1, boost: true })
  const m = createDuel()
  assert.ok(m instanceof Match)
  symmetric(m)
  m.step({})
  assert.equal(m.phase, 'ready')
  m.step({}, STEP, controls)
  assert.equal(m.phase, 'play')
  assert.equal(m.cars[1].boosting, true)
  const blue = m.cars[0].p.clone()
  for (let i = 0; i < 60; i++) m.step({}, STEP, controls)
  assert.deepEqual(m.cars[0].p, blue)
  assert.ok(m.cars[1].p.z > -KICKOFF + 2)
  const next = createDuel()
  for (let i = 0; i < 60; i++) next.step(controls)
  assert.equal(next.cars[1].p.z, -KICKOFF)
  assert.equal(next.cars[1].boosting, false)
  const solo = new Match('match')
  solo.step({ throttle: 1 })
  assert.notEqual(solo.cars[1].p.x, 0)
  assert.equal(solo.cars[1].boosting, false)
})

test('identical runs reach the ball on the same tick from both sides', () => {
  const m = createDuel()
  const gas = { throttle: 1, boost: true }
  for (let i = 0; i < 360; i++) {
    m.events.length = 0
    m.step(gas, STEP, gas)
    const [a, b] = m.cars
    assert.ok(Math.abs(a.p.z + b.p.z) < 1e-8)
    assert.equal(a.boost, b.boost)
    if (m.events.some((e) => e.type === 'hit')) {
      assert.deepEqual(
        m.events.filter((e) => e.type === 'hit').map((e) => e.team),
        [0, 1],
      )
      assert.equal(m.ball.owner, -1)
      assert.ok(m.ball.v.y > 0)
      return
    }
  }
  assert.fail('No kickoff collision')
})

test('driver controls are bounded and non-numeric axes and non-boolean buttons are ignored', () => {
  const m = createDuel()
  m.step({}, STEP, { throttle: '1', steer: NaN, jump: {}, boost: 1 })
  assert.equal(m.phase, 'ready')
  m.step({ throttle: 1 }, STEP, { throttle: 4, steer: -8, roll: Infinity, boost: 'true' })
  assert.equal(m.cars[1].throttle, 1)
  assert.equal(m.cars[1].steer, -1)
  assert.equal(m.cars[1].boosting, false)
  assert.ok(m.cars[1].v.toArray().every(Number.isFinite))
})

test('ready, goals in either net, restarts, overtime and sudden death are authoritative', () => {
  const host = createDuel(),
    client = createDuel()
  client.localTeam = 1
  transfer(host, client)
  symmetric(client)
  for (const end of [-1, 1]) {
    const ball = client.ball,
      car = client.cars[1]
    onGoalLine(host, end)
    transfer(host, client)
    client.step({})
    assert.equal(client.phase, 'play')
    assert.deepEqual(client.score, host.score)
    host.step({})
    transfer(host, client)
    assert.equal(client.phase, 'goal')
    assert.equal(client.scorer, end < 0 ? 0 : 1)
    assert.ok(client.shotSpeed > 0)
    assert.equal(client.events.filter((e) => e.type === 'goal').length, 1)
    assert.equal(client.ball, ball)
    assert.equal(client.cars[1], car)
    for (let i = 0; i < 320; i++) client.step({})
    assert.equal(client.phase, 'goal')
    assert.equal(client.goalTime, 0)
    while (host.phase === 'goal') host.step({})
    transfer(host, client)
    symmetric(host)
    symmetric(client)
    assert.notEqual(client.ball, ball)
    assert.notEqual(client.cars[1], car)
    assert.equal(client.events.length, 0)
  }
  assert.deepEqual(client.score, [1, 1])
  host.time = STEP / 2
  transfer(host, client)
  client.step({ throttle: 1 })
  assert.equal(client.overtime, false)
  host.step({ throttle: 1 })
  transfer(host, client)
  symmetric(client)
  assert.equal(client.overtime, true)
  onGoalLine(host)
  host.step({})
  transfer(host, client)
  for (let i = 0; i < 320; i++) {
    host.step({})
    client.step({})
  }
  assert.equal(client.phase, 'goal')
  assert.equal(host.phase, 'end')
  transfer(host, client)
  assert.equal(client.phase, 'end')
  assert.deepEqual(client.score, [1, 2])
  assert.equal(client.localTeam, 1)
})

test('expiry with a winner is decided only by the host', () => {
  const host = createDuel(),
    client = createDuel()
  host.score[0] = 1
  host.time = STEP / 2
  transfer(host, client)
  client.step({ throttle: 1 })
  assert.equal(client.phase, 'play')
  host.step({ throttle: 1 })
  transfer(host, client)
  assert.equal(client.phase, 'end')
})

test('snapshot restores the complete tyre state and predicts jumps, flips and landings without drift', () => {
  const host = createDuel(),
    client = createDuel()
  const inputs = (i, side) => ({
    throttle: 1,
    steer: side * Math.sin(i / 61) * 0.57,
    drift: i > 402 && i < 523,
    boost: i < 115 || i > 411,
    jump: i === 78 || i === 111 || i === 498,
    held: i > 78 && i < 101,
    pitch: i < 111 ? 0 : -0.9,
    roll: i < 110 ? 0 : side * 0.25,
  })
  let flip = false,
    land = false
  for (let i = 0; i < 720; i++) {
    const a = inputs(i, 1),
      b = inputs(i, -1)
    if (i % 13 === 0) transfer(host, client)
    client.events.length = 0
    host.step(a, STEP, b)
    client.step(a, STEP, b)
    assert.equal(client.events.length, 0)
    flip ||= host.events.some((e) => e.type === 'flip')
    land ||= host.events.some((e) => e.type === 'land')
    host.events.length = 0
    assert.deepEqual(client.cars, host.cars)
    assert.deepEqual(client.ball, host.ball)
  }
  assert.ok(flip && land)
  assert.ok(client.ball.q instanceof Quaternion)
  assert.ok(client.cars[1].settle instanceof Quaternion)
  assert.ok(client.cars[1].normal instanceof Vector3)
})

test('boost lock, demolition cooldown and an unlimited airborne dodge survive JSON', () => {
  const host = createDuel(),
    client = createDuel()
  const pad = host.pads[0]
  host.cars[1].p.set(pad.x, RIDE, pad.z)
  host.step({ steer: 1 })
  assert.equal(pad.locked, 1)
  host.cars[0].demoTime = STEP
  host.cars[0].demos = 3
  host.cars[1].dodgeTime = Infinity
  host.cars[1].bumpCooldown = 0.18
  transfer(host, client)
  assert.equal(client.cars[1].dodgeTime, Infinity)
  assert.equal(client.cars[1].bumpCooldown, 0.18)
  assert.equal(client.pads[0].locked, 1)
  assert.equal(client.pads[0].cool, 4)
  client.step({})
  host.step({})
  assert.equal(client.cars[0].demos, 4)
  assert.deepEqual(client.pads, host.pads)
  assert.deepEqual(client.cars, host.cars)
})

test('host effects survive skipped packets and are emitted only once on the client', () => {
  const host = createDuel(),
    client = createDuel()
  host.step({}, STEP, { jump: true })
  host.events.length = 0
  host.emit('bounce', host.ball, 12.25, 'post')
  host.events.length = 0
  const wire = transfer(host, client)
  assert.deepEqual(
    client.events.map((e) => e.type),
    ['jump', 'bounce'],
  )
  assert.equal(client.events[0].team, 1)
  assert.equal(client.events[1].team, undefined)
  assert.equal(client.events[1].material, 'post')
  assert.equal(client.events[1].force, 12.25)
  assert.ok(client.events[1].p instanceof Vector3)
  assert.ok(applyMatch(client, wire))
  assert.equal(client.events.length, 2)
  client.events.length = 0
  host.emit('jump', host.cars[1], 0, 'air')
  transfer(host, client)
  assert.deepEqual(
    client.events.map((e) => e.material),
    ['air'],
  )
  for (let i = 0; i < 14; i++) host.emit('hit', host.cars[i % 2], i + 1)
  client.events.length = 0
  transfer(host, client)
  assert.deepEqual(
    client.events.map((e) => e.force),
    [7, 8, 9, 10, 11, 12, 13, 14],
  )
  client.events.length = 0
  transfer(host, client)
  assert.equal(client.events.length, 0)
})

test('malformed, oversized and physically invalid snapshots fail before any state is applied', () => {
  const client = createDuel()
  client.step({ throttle: 1 })
  const before = packMatch(client)
  const tamper = (change) => {
    const host = createDuel()
    host.score[1] = 7
    host.step({ throttle: 1 })
    change(host)
    return packMatch(host)
  }
  const attacks = [
    null,
    {},
    { v: 1, data: 3 },
    { ...before, v: 9 },
    { ...before, data: '?%%' },
    { ...before, data: 'A'.repeat(2004) },
    { ...before, data: before.data.slice(0, -8) },
    { ...before, data: before.data + 'AAAA' },
    tamper((h) => (h.cars[1].v.x = Infinity)),
    tamper((h) => h.cars[0].q.set(0, 0, 0, 0)),
    tamper((h) => (h.cars[0].throttle = NaN)),
    tamper((h) => (h.cars[1].wheelState.lateral[3] = 30)),
    tamper((h) => (h.ball.p.y = 1000)),
    tamper((h) => (h.ball.owner = 3)),
    tamper((h) => (h.pads.at(-1).cool = 42)),
    tamper((h) => h.emit('__proto__', h.ball)),
    tamper((h) => h.emit('bounce', h.ball, Infinity, 'wall')),
    tamper((h) => h.emit('land', h.ball, 20)),
  ]
  for (const attack of attacks) {
    assert.equal(applyMatch(client, attack), false)
    assert.deepEqual(packMatch(client), before)
    assert.ok(!client.predicting)
  }
})

test('team snapshots carry eight tyre states, bot memory, pickup locks and effect slots', () => {
  const config = { teamSize: 4, duration: 600, unlimitedBoost: false }
  const host = createDuel(config)
  const guest = createDuel(config)
  guest.localSlot = 7
  host.step(Array.from({ length: 8 }, () => ({ throttle: 1 })))
  host.pads[0].locked = 7
  host.pads[0].cool = 4
  host.cars[6].reverseTime = 0.41
  host.cars[6].stuckTime = 0.06
  for (let i = 0; i < 38; i++) host.emit('land', host.cars[i % 8], i + 1)
  const snapshot = packMatch(host)
  assert.ok(Buffer.byteLength(JSON.stringify(snapshot)) < 7500)
  assert.ok(applyMatch(guest, snapshot))
  assert.equal(guest.localSlot, 7)
  assert.equal(guest.localTeam, 1)
  assert.deepEqual(guest.cars, host.cars)
  assert.deepEqual(guest.pads, host.pads)
  assert.equal(guest.events.length, 32)
  assert.equal(guest.events[1].slot, 7)
  assert.equal(guest.events[1].team, 1)
  assert.equal(guest.events.at(-1).force, 38)
  guest.events.length = 0
  assert.ok(applyMatch(guest, snapshot))
  assert.equal(guest.events.length, 0)
  assert.ok(!applyMatch(guest, packMatch(createDuel())))
  assert.ok(!applyMatch(guest, packMatch(createDuel({ ...config, teamSize: 3 }))))
  host.cars[6].reverseTime = 100
  assert.ok(!applyMatch(guest, packMatch(host)))
  assert.equal(guest.cars[6].reverseTime, 0.41)
})

test('mixed bot and human inputs predict from the complete team snapshot', () => {
  const config = { teamSize: 3, duration: 180, unlimitedBoost: true }
  const host = createDuel(config)
  const guest = createDuel(config)
  guest.localSlot = 2
  for (let i = 0; i < 510; i++) {
    const input = [{ throttle: 1 }, { boost: true }, { throttle: 1, steer: 0.16 }, null, null, null]
    if (!(i % 19)) assert.ok(applyMatch(guest, packMatch(host)), 'tick ' + i)
    guest.step(input)
    host.step(input)
    assert.deepEqual(guest.cars, host.cars)
    assert.deepEqual(guest.ball, host.ball)
  }
})

test('the replay clock is valid only for a frozen goal and the guest cannot conclude it independently', () => {
  const host = createDuel(),
    client = createDuel()
  const ready = packMatch(host)
  assert.ok(!applyMatch(client, { ...ready, review: 1 }))
  onGoalLine(host)
  host.step({})
  const celebrating = packMatch(host)
  assert.ok(!applyMatch(client, { ...celebrating, review: 1 }))
  host.goalTime = STEP
  host.reviewTicks = 10
  const valid = transfer(host, client)
  assert.equal(client.reviewTicks, 10)
  for (const malformed of [null, NaN, Infinity, -1, 0.2, 9999, '10']) {
    assert.ok(!applyMatch(client, { ...valid, review: malformed }))
    assert.equal(client.reviewTicks, 10)
  }
  for (let i = 0; i < 20; i++) client.step({ throttle: 1 })
  assert.equal(client.phase, 'goal')
  assert.equal(client.reviewTicks, 1)
  assert.equal(client.time, host.time)
  for (let i = 0; i < 10; i++) host.step({})
  transfer(host, client)
  assert.equal(client.reviewTicks, 0)
  symmetric(client)
})
