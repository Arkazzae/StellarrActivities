import test from 'node:test'
import assert from 'node:assert/strict'
import { makeRoom } from '../src/duel.js'
import { BALL, FIELD } from '../src/game.js'
import { colors } from '../src/profile.js'

const blue = { model: 'pulsar', color: colors.Kobalt, skin: 'rally', fx: 'ion' }
const orange = { model: 'atlas', color: colors.Koral, skin: 'nova', fx: 'solar' }
const neutral = {
  throttle: 0,
  steer: 0,
  pitch: 0,
  roll: 0,
  drift: false,
  freeRoll: false,
  held: false,
  boost: false,
  jump: false,
}

function observable(value) {
  const listeners = new Set()
  return {
    get: () => value,
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    set(next) {
      value = next
      for (const fn of listeners) fn(next)
    },
  }
}

// A frame lasts 50 ms (six physics ticks). Both peers run first; even a
// response generated while draining the queue waits for the next frame.
function channel(initialSeats = ['a', 'b']) {
  let time = 0
  const queue = []
  const seats = observable(initialSeats)
  const host = observable('a')
  const participants = observable([
    { id: 'a', name: 'Ada' },
    { id: 'b', name: 'Ben' },
  ])
  function player(id) {
    const handlers = new Map()
    const connection = observable('connected')
    const session = {
      context: { me: { id } },
      participants,
      host,
      connection,
      seats: {
        ...seats,
        async claim() {
          if (seats.get().length >= 2) throw new Error('full')
          seats.set([...seats.get(), id])
        },
      },
      limits: { messagesPerSecond: 96 },
      now: () => time,
      on(kind, fn) {
        handlers.set(kind, fn)
        return () => handlers.delete(kind)
      },
      send(kind, data, { to, latest }) {
        const packet = { from: id, to, kind, data: JSON.parse(JSON.stringify(data)) }
        const index = latest ? queue.findIndex((p) => p.from === id && p.to === to && p.kind === kind) : -1
        if (index >= 0) queue[index] = packet
        else queue.push(packet)
        return true
      },
    }
    const p = { handlers, connection, starts: 0, interrupts: 0 }
    p.room = makeRoom(session, {
      start(match, name) {
        p.starts++
        p.match = match
        p.rival = name
      },
      interrupt() {
        p.interrupts++
      },
      changed(info) {
        p.info = info
      },
    })
    return p
  }
  const a = player('a'),
    b = player('b')
  function deliver({ from, to, kind, data }) {
    const receiver = { a, b }[to]
    if (receiver.connection.get() === 'connected') receiver.handlers.get(kind)(data, { from })
  }
  function frame(inputA, inputB, accept = () => true) {
    time += 50
    for (const p of [a, b]) p.room.pulse()
    a.label = a.room.tick(0.05, { ...neutral, ...inputA })
    b.label = b.room.tick(0.05, { ...neutral, ...inputB })
    const packets = queue.splice(0)
    for (const packet of packets) if (accept(packet)) deliver(packet)
    return packets
  }
  function run(frames, ...inputs) {
    for (let i = 0; i < frames; i++) frame(...inputs)
  }
  function start() {
    a.room.ready(blue)
    b.room.ready(orange)
    run(70)
    for (const p of [a, b]) assert.equal(p.match?.phase, 'play')
  }
  return { a, b, host, seats, frame, run, start, deliver }
}

test('only seated players can ready, and both drivers wait for a shared countdown', async () => {
  const { a, b, frame, run } = channel(['a'])
  b.room.ready(orange)
  assert.equal(b.room.info().ready, false)
  assert.equal(b.room.info().canClaim, true)
  await b.room.claim()
  assert.equal(b.info.seated, true)
  b.room.ready({ ...orange, xp: 20 })
  run(20)
  assert.equal(a.info.peerReady, true)
  assert.equal(a.starts, 0)
  assert.equal(b.starts, 0)
  a.room.ready(blue)
  for (let i = 0; i < 10; i++) {
    frame()
    for (const p of [a, b]) assert.ok(!p.label || p.label === '3')
  }
  assert.equal(a.rival, 'Ben')
  assert.equal(b.rival, 'Ada')
  assert.deepEqual(a.match.rivalLook, orange)
  assert.deepEqual(b.match.rivalLook, blue)
  assert.equal(a.match.localTeam, 0)
  assert.equal(b.match.localTeam, 1)
  for (const label of ['3', '2', '1']) {
    for (const p of [a, b]) {
      assert.equal(p.label, label)
      assert.equal(p.match.phase, 'ready')
      assert.equal(p.match.time, 300)
    }
    frame({ jump: true }, { jump: true })
    run(19)
  }
  for (const p of [a, b]) {
    assert.equal(p.label, '')
    assert.equal(p.starts, 1)
    assert.equal(p.match.phase, 'play')
    assert.ok(p.match.time < 300)
    assert.ok(p.match.cars.every((c) => c.onGround))
    assert.ok(!p.match.replays)
  }
})

test('the lobby retries lost readiness and ignores spectators', () => {
  const { a, b, run, frame, deliver } = channel()
  a.room.ready(blue)
  const grid = frame({}, {}, () => false).find((p) => p.kind === 'race.grid')
  deliver({ ...grid, from: 'spectator' })
  assert.equal(b.room.info().peerReady, false)
  run(11)
  assert.equal(b.room.info().peerReady, true)
  b.room.ready(orange)
  run(72)
  for (const p of [a, b]) {
    assert.equal(p.starts, 1)
    assert.equal(p.match.phase, 'play')
  }
})

test('host and guest drive their own cars, reconciling the two real simulations', () => {
  const { a, b, start, run } = channel()
  start()
  const [ours, theirs] = a.match.cars.map((c) => c.p.z)
  run(15, { throttle: 1, boost: true }, { throttle: 1, steer: 0.6 })
  const [car0, car1] = a.match.cars
  assert.ok(car0.p.z < ours - 5)
  assert.ok(car1.p.z > theirs + 2)
  assert.ok(Math.abs(car1.p.x) > 0.1)
  assert.ok(car0.boost < car1.boost)
  assert.ok(b.match.predicting)
  for (const i of [0, 1]) {
    assert.deepEqual(b.match.cars[i].p, a.match.cars[i].p)
    assert.deepEqual(b.match.cars[i].v, a.match.cars[i].v)
  }
  assert.equal(b.match.time, a.match.time)
})

test('a missed jump survives packet loss and old or duplicate packets cannot replay it', () => {
  const { a, b, start, frame, run, deliver } = channel()
  start()
  const old = frame()
  const dropped = frame({}, { jump: true }, () => false)
  frame()
  frame()
  assert.equal(a.match.cars[1].jumps, 1)
  const current = frame()
  for (const packet of [...old, ...dropped, ...current]) deliver(packet)
  assert.equal(b.match.time, a.match.time)
  run(3)
  for (const p of [a, b]) {
    assert.equal(p.match.cars[1].jumps, 1)
    assert.equal(p.match.events.filter((e) => e.type === 'jump' && e.team === 1).length, 1)
  }
  // The driver releases the stick before the next packet gets through.
  frame({}, { jump: true, pitch: -1 }, () => false)
  run(3)
  assert.ok(a.match.cars[1].flip > 0)
  assert.equal(a.match.cars[1].flip, b.match.cars[1].flip)
})

test('a guest jump and the following flip both survive a 200 ms input outage', () => {
  const { a, b, start, frame, run } = channel()
  start()
  const dropInput = (p) => p.kind !== 'race.input'
  frame({}, { jump: true, held: true }, dropInput)
  run(3, {}, {}, dropInput)
  frame({}, { jump: true, pitch: -1 })
  run(5)
  for (const p of [a, b]) {
    assert.equal(p.match.cars[1].jumps, 2)
    assert.ok(p.match.cars[1].flip > 0)
    const actions = p.match.events.filter((e) => e.team === 1).map((e) => e.type)
    assert.deepEqual(actions, ['jump', 'flip'])
  }
})

test('the wrong sender, old tickets and invalid controls cannot supersede valid game traffic', () => {
  const { a, b, start, frame, run, deliver } = channel()
  start()
  const sample = frame()
  const input = sample.find((p) => p.kind === 'race.input')
  const state = sample.find((p) => p.kind === 'race.frame')
  run(2)
  const clock = b.match.time
  const forged = { ...input.data, seq: 10000, input: { ...input.data.input, jumps: 1, boost: true } }
  deliver({ ...input, from: 'spectator', data: forged })
  deliver({ ...input, data: { ...forged, to: 'old-key' } })
  deliver({ ...input, data: { ...forged, input: { ...forged.input, steer: 2 } } })
  deliver({ ...input, data: { ...forged, input: { ...forged.input, axes: [0, -2, 0] } } })
  deliver({ ...state, from: 'spectator', data: { ...state.data, seq: 10000 } })
  deliver({ ...state, data: { ...state.data, seq: 10000, key: 'old-key' } })
  deliver({ ...state, data: { ...state.data, seq: 10000, state: { v: 1, data: 'AA==' } } })
  assert.equal(b.match.time, clock)
  frame()
  assert.equal(a.match.cars[1].jumps, 0)
  assert.ok(!a.match.cars[1].boosting)
  run(3, {}, { throttle: 1, boost: true })
  assert.ok(a.match.cars[1].boosting)
  assert.equal(a.match.time, b.match.time)
  assert.deepEqual(a.match.cars[1].p, b.match.cars[1].p)
})

test('only the host confirms goals, a fresh kickoff and the final result', () => {
  const { a, b, start, frame, run } = channel()
  start()
  const score = (match, sign) => {
    match.ball.p.set(0, BALL, sign * (FIELD.z + BALL + 0.1))
    match.ball.v.setScalar(0)
  }
  score(b.match, -1)
  frame({}, {}, () => false)
  assert.deepEqual(b.match.score, [0, 0])
  const round = a.match.roundId
  score(a.match, 1)
  frame({}, {}, () => false)
  assert.equal(a.match.phase, 'goal')
  assert.deepEqual(b.match.score, [0, 0])
  run(4)
  for (const p of [a, b]) {
    assert.deepEqual(p.match.score, [0, 1])
    assert.equal(p.match.scorer, 1)
    assert.equal(p.match.events.filter((e) => e.type === 'goal').length, 1)
  }
  run(55)
  for (const p of [a, b]) {
    assert.equal(p.match.roundId, round + 1)
    assert.equal(p.match.phase, 'play')
  }
  a.match.time = 0.02
  frame({}, {}, () => false)
  assert.equal(a.match.phase, 'end')
  assert.notEqual(b.match.phase, 'end')
  run(8)
  for (const p of [a, b]) {
    assert.equal(p.match.phase, 'end')
    assert.equal(p.match.time, 0)
    assert.deepEqual(p.match.score, [0, 1])
    assert.equal(p.interrupts, 0)
  }
})

test('cancelling readiness or leaving a race invalidates both tickets before a rematch', () => {
  const { a, b, start, frame, run, deliver } = channel()
  a.room.ready(blue)
  frame()
  assert.equal(b.info.peerReady, true)
  a.room.cancel()
  frame()
  assert.equal(b.info.peerReady, false)
  start()
  b.room.cancel()
  const leave = frame().find((p) => p.kind === 'race.leave')
  run(2)
  assert.equal(a.interrupts, 1)
  assert.equal(a.room.info().ready, false)
  assert.equal(b.room.info().ready, false)
  start()
  deliver(leave)
  run(2)
  assert.equal(a.interrupts, 1)
  assert.equal(a.starts, 2)
  assert.equal(b.starts, 2)
})

for (const initiator of ['host', 'guest']) {
  test(`the ${initiator} can ready for a rematch while the other player is still viewing results`, () => {
    const { a, b, start, run } = channel()
    const first = initiator === 'host' ? a : b
    const second = first === a ? b : a
    start()
    a.match.score[0] = 1
    a.match.time = 0.02
    run(2)
    assert.equal(first.match.phase, 'end')
    assert.equal(second.match.phase, 'end')

    // Returning to the lobby in main.js cancels the previous ticket.
    first.room.cancel()
    first.room.ready(first === a ? blue : orange)
    run(12)
    assert.equal(first.starts, 1)
    assert.equal(second.starts, 1)
    second.room.cancel()
    assert.equal(second.room.info().peerReady, true)
    second.room.ready(second === a ? blue : orange)
    run(70)
    for (const p of [a, b]) {
      assert.equal(p.starts, 2)
      assert.equal(p.interrupts, 0)
      assert.equal(p.match.phase, 'play')
      assert.deepEqual(p.match.score, [0, 0])
    }
  })
}

test('a host change interrupts both roles and a rematch swaps authority', () => {
  const { a, b, host, start, run, frame } = channel()
  start()
  host.set('b')
  run(2)
  assert.equal(a.interrupts, 1)
  assert.equal(b.interrupts, 1)
  start()
  assert.equal(a.match.localTeam, 1)
  assert.equal(b.match.localTeam, 0)
  assert.equal(frame().find((p) => p.kind === 'race.frame').from, 'b')
})

test('losing a seat interrupts immediately and leaves the other driver in the lobby', () => {
  const { a, b, seats, start } = channel()
  start()
  seats.set(['a'])
  assert.equal(a.interrupts, 1)
  assert.equal(b.interrupts, 1)
  assert.equal(a.info.seated, true)
  assert.equal(a.info.rival, '')
  assert.equal(b.info.canClaim, true)
  assert.equal(b.info.ready, false)
})

test('a brief disconnect stalls simulation, reconnect resumes it and a timeout ends the session', () => {
  const { a, b, start, run } = channel()
  start()
  b.connection.set('reconnecting')
  run(22)
  const stopped = a.match.time
  run(5)
  assert.equal(a.match.time, stopped)
  assert.ok(a.label && b.label)
  b.connection.set('connected')
  run(4)
  assert.ok(a.match.time < stopped)
  assert.equal(b.match.time, a.match.time)
  b.connection.set('closed')
  run(220)
  for (const p of [a, b]) {
    assert.equal(p.interrupts, 1)
    assert.equal(p.room.info().ready, false)
    assert.ok(p.info.note)
  }
})
