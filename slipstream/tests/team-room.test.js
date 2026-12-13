import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRoom } from '../node_modules/@stellarr/sdk/dev/room.js'
import { makeRoom } from '../src/duel.js'
import { colors } from '../src/profile.js'

const manifest = JSON.parse(readFileSync(new URL('../public/stellarr.json', import.meta.url)))
const neutral = {
  throttle: 0,
  steer: 0,
  pitch: 0,
  roll: 0,
  drift: false,
  freeRoll: false,
  boost: false,
  jump: false,
  held: false,
}

// Use Stellarr's development room for seat election, routing, latest-only
// queues, byte limits and rate limits. Only the frame clock is synthetic.
function channel(count) {
  let time = 0
  const sdk = createRoom({ authority: manifest.authority, seats: manifest.seats, clock: () => time })
  const frames = Array.from({ length: count }, (_, i) => {
    const me = { id: 'guest-' + i, name: 'Kierowca ' + (i + 1) }
    const frame = crypto.randomUUID()
    const call = (op, args) => sdk(me, { op, frame, ...args })
    const { limits } = call('open', { initialState: {} })
    const look = {
      model: ['pulsar', 'vector', 'atlas'][i % 3],
      color: Object.values(colors)[i],
      skin: 'rally',
      fx: ['ion', 'prism', 'plasma', 'solar'][i % 4],
    }
    return { me, call, limits, look, listeners: new Map(), interrupts: 0, starts: 0 }
  })
  let peak = 0,
    packets = 0
  for (const p of frames) {
    const obs = (value) => ({ get: () => value, subscribe() {} })
    const view = p.call('read')
    p.session = {
      context: { me: p.me },
      limits: p.limits,
      connection: obs('connected'),
      host: obs(view.host),
      participants: obs(view.participants),
      seats: obs(view.seats),
      now: () => time,
      on: (kind, fn) => p.listeners.set(kind, fn),
      send(kind, data, { to, latest }) {
        const json = JSON.stringify(data)
        peak = Math.max(peak, Buffer.byteLength(json))
        if (kind === 'race.frame') {
          packets++
          assert.equal(p.me.id, view.host)
          assert.equal(to, undefined)
        }
        const epoch = p.me.id === view.host ? view.epoch : undefined
        return p.call('send', { kind, data: JSON.parse(json), to, latest, epoch }).accepted
      },
    }
    p.room = makeRoom(p.session, {
      start(match) {
        p.starts++
        p.match = match
      },
      interrupt() {
        p.interrupts++
      },
      changed(info) {
        p.info = info
      },
    })
  }
  function run(steps, inputs = [], drop = () => false) {
    for (let step = 0; step < steps; step++) {
      time += 50
      for (const [i, p] of frames.entries()) {
        p.room.pulse()
        p.room.tick(0.05, { ...neutral, ...inputs[i] })
      }
      const queues = frames.map((p) => p.call('read').messages)
      for (const [i, queue] of queues.entries()) {
        for (const msg of queue) {
          if (!drop(msg, i)) frames[i].listeners.get(msg.kind)(msg.data, { from: msg.from })
        }
      }
    }
  }
  const stats = () => ({ peak, packets })
  return { frames, run, stats }
}

test('the host chooses the rules, changes invalidate ready tickets, and three drivers wait for one bot', () => {
  const { frames, run } = channel(3)
  const [a, b, c] = frames
  const config = { teamSize: 2, duration: 120, unlimitedBoost: true }
  assert.ok(a.room.info().host)
  assert.ok(!c.room.info().seated)
  assert.equal(c.room.info().waitingCount, 1)
  assert.ok(!b.room.configure(config))
  assert.ok(!a.room.configure({ ...config, teamSize: 5 }))
  assert.ok(!a.room.configure({ ...config, duration: 0 }))
  assert.ok(!a.room.configure({ ...config, unlimitedBoost: 1 }))
  b.room.ready(b.look)
  run(2)
  assert.ok(a.room.info().peerReady)
  assert.ok(a.room.configure(config))
  run(3)
  for (const p of frames) {
    assert.deepEqual(p.room.info().config, config)
    assert.equal(p.room.info().readyCount, 0)
    assert.equal(p.room.info().count, 3)
    assert.equal(p.room.info().players[3], null)
  }
  a.room.ready(a.look)
  b.room.ready(b.look)
  run(16)
  assert.equal(a.room.info().readyCount, 2)
  assert.ok(frames.every((p) => !p.starts))
  c.room.ready(c.look)
  run(70)
  assert.ok(!a.room.configure({ ...config, duration: 600 }))
  for (const [i, p] of frames.entries()) {
    assert.equal(p.starts, 1)
    assert.equal(p.match.localSlot, i)
    assert.equal(p.match.localTeam, i % 2)
    assert.deepEqual(p.match.looks, [...frames.map((x) => x.look), null])
    assert.deepEqual(p.match.names, [...frames.map((x) => x.me.name), null])
    assert.ok(p.match.time > 119 && p.match.time < 120)
    assert.equal(p.match.cars.length, 4)
    assert.equal(p.match.cars[3].boost, 100)
    assert.ok(p.match.cars[3].v.length() > 0)
  }
  c.room.cancel()
  run(3)
  assert.equal(a.interrupts, 1)
  assert.equal(b.interrupts, 1)
  assert.equal(c.interrupts, 0)
  assert.ok(frames.every((p) => !p.room.info().ready))
})

for (const teamSize of [2, 3, 4]) {
  test(
    teamSize + 'v' + teamSize + ' uses one host broadcast, independent drivers and slot-specific jumps',
    () => {
      const count = teamSize * 2
      const { frames, run, stats } = channel(count + 1)
      const [host] = frames
      const drivers = frames.slice(0, count)
      const spectator = frames[count]
      const config = { teamSize, duration: 600, unlimitedBoost: false }
      host.room.configure(config)
      run(3)
      for (const p of frames) p.room.ready(p.look)
      // Lose the first countdown announcements to the last guest.
      run(5, [], (msg, i) => i === count - 1 && msg.kind === 'race.frame')
      run(67)
      assert.ok(!spectator.room.info().seated)
      assert.equal(spectator.starts, 0)
      for (const [i, p] of drivers.entries()) {
        assert.equal(p.starts, 1)
        assert.equal(p.match.localSlot, i)
        assert.equal(p.match.localTeam, i % 2)
        assert.equal(p.match.cars.length, count)
        assert.deepEqual(
          p.match.looks,
          drivers.map((x) => x.look),
        )
        assert.equal(p.match.phase, 'play')
      }
      const before = stats().packets
      const inputs = drivers.map((_, i) => ({ throttle: (i + 1) / count, steer: i / count, boost: !i }))
      run(20, inputs)
      assert.equal(stats().packets - before, 20)
      const last = drivers.at(-1)
      const pressing = [...inputs.slice(0, -1), { ...inputs.at(-1), jump: true, held: true }]
      run(1, pressing, (msg) => msg.kind === 'race.input' && msg.from === last.me.id)
      run(3, inputs)
      for (const p of drivers) {
        assert.equal(p.match.time, host.match.time)
        for (const [i, c] of p.match.cars.entries()) {
          assert.equal(c.steer, i / count)
          assert.equal(c.jumps, Number(i === count - 1))
          assert.deepEqual(c.p, host.match.cars[i].p)
          assert.deepEqual(c.v, host.match.cars[i].v)
        }
        const actions = p.match.events.filter((e) => e.type === 'jump')
        assert.equal(actions.length, 1)
        assert.equal(actions[0].slot, count - 1)
        assert.equal(actions[0].team, 1)
      }
      assert.ok(stats().peak < 12 * 1024, 'packet bytes ' + stats().peak)
      assert.ok(stats().peak < host.limits.messageBytes)
    },
  )
}
