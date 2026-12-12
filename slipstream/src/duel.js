import { bodies, colors, finishes, paints } from './profile.js'
import { STEP } from './game.js'
import { applyMatch, createDuel, packMatch } from './net-match.js'

const FRAME = 'race.frame',
  INPUT = 'race.input',
  GRID = 'race.grid',
  LEAVE = 'race.leave'
const number = (v) => Number.isSafeInteger(v) && v >= 0
const token = (v) => typeof v === 'string' && /^[a-zA-Z0-9-]{1,48}$/.test(v)
const validAxis = (v) => Number.isFinite(v) && Math.abs(v) <= 1
export function lookOf(value) {
  if (!value || !Object.values(colors).includes(value.color)) return null
  const { model, color, skin, fx } = value
  for (const [k, list] of [
    [model, bodies],
    [skin, paints],
    [fx, finishes],
  ]) {
    if (typeof k !== 'string' || !Object.hasOwn(list, k)) return null
  }
  return { model, color, skin, fx }
}
function controls(data) {
  if (!data || !number(data.jumps)) return null
  const { throttle, steer, pitch, roll, drift, freeRoll, held, boost, jumps } = data
  if (![throttle, steer, pitch, roll].every(validAxis)) return null
  if (![drift, freeRoll, held, boost].every((v) => typeof v === 'boolean')) return null
  const axes = data.axes
  if (axes && (!Array.isArray(axes) || axes.length !== 3 || !axes.every(validAxis))) return null
  return { throttle, steer, pitch, roll, drift, freeRoll, held, boost, jumps, axes }
}
const idle = () => ({
  throttle: 0,
  steer: 0,
  pitch: 0,
  roll: 0,
  drift: false,
  freeRoll: false,
  held: false,
  boost: false,
  jumps: 0,
})

// A race lives only for the lifetime of these two ready tickets. Do not
// recover an old match from the channel's persistent state after a reload.
export function makeRoom(session, { start, interrupt, changed }) {
  const { id } = session.context.me
  const now = () => session.now()
  const team = () => (session.host.get() === id ? 0 : 1)
  const seated = () => session.seats.get().includes(id)
  const rival = () => seated() && session.seats.get().find((x) => x !== id)
  const connected = () => session.connection.get() === 'connected'
  const name = (uid) =>
    session.participants
      .get()
      .find((p) => p.id === uid)
      ?.name?.slice(0, 30) || 'Kierowca'
  const interval = 1000 / Math.max(1, Math.min(30, session.limits.messagesPerSecond * 0.7))
  let ticket,
    peer,
    race,
    note = '',
    nextGrid = 0

  function info() {
    const other = rival()
    return {
      team: team(),
      seated: seated(),
      canClaim: !seated() && session.seats.get().length < 2,
      connected: connected(),
      me: name(id),
      rival: other ? name(other) : '',
      ready: !!ticket,
      peerReady: !!peer,
      note,
    }
  }
  function update() {
    changed(info())
  }
  function send(kind, data, to = rival()) {
    if (to && connected()) session.send(kind, data, { to, latest: true })
  }
  function announce() {
    if (!ticket || race) return
    nextGrid = now() + 450
    send(GRID, { ...ticket, seen: peer?.key || '' })
  }
  function cancel(reason = '') {
    if (ticket) send(LEAVE, { key: ticket.key }, race?.other || rival())
    const playing = !!race && race.match.phase !== 'end'
    if (race && race.peerKey === peer?.key) peer = null
    race = ticket = null
    note = reason
    if (playing && reason) interrupt()
    update()
  }
  function ready(profile) {
    if (!seated() || !connected() || race) return
    note = ''
    ticket = { key: crypto.randomUUID(), look: lookOf(profile) }
    announce()
    update()
  }
  async function claim() {
    try {
      await session.seats.claim()
      note = ''
    } catch {
      note = 'Brak wolnego miejsca. Spróbuj za chwilę.'
    }
    update()
  }
  async function releaseSeat() {
    if (!seated() || race) return
    cancel()
    try {
      await session.seats.release()
    } catch {
      note = 'Nie udało się zwolnić miejsca. Spróbuj ponownie.'
    }
    update()
  }
  function refresh() {
    if (peer && peer.id !== rival()) peer = null
    if (race && (race.other !== rival() || team() !== race.match.localTeam)) {
      cancel('Zmienił się skład kanału. Rozpocznij nowy pojedynek.')
    } else {
      if (!seated()) ticket = null
      update()
    }
  }
  function launch(at, match = createDuel()) {
    match.localTeam = team()
    match.rivalLook = peer.look
    match.replays = false
    race = {
      match,
      other: peer.id,
      peerKey: peer.key,
      at,
      seq: 0,
      received: 0,
      last: now(),
      next: 0,
      acc: 0,
      mine: idle(),
      theirs: idle(),
      localJumps: 0,
      remoteJumps: 0,
    }
    start(match, name(peer.id))
  }

  session.on(GRID, (data, { from }) => {
    if (from !== rival() || !token(data?.key) || !lookOf(data.look)) return
    if (race && race.match.phase !== 'end') return
    const first = peer?.key !== data.key
    peer = { id: from, key: data.key, look: lookOf(data.look), time: now() }
    if (first) {
      announce()
      update()
    }
    if (!race && ticket && !team() && data.seen === ticket.key) launch(now() + 3200)
  })
  session.on(LEAVE, (data, { from }) => {
    if (from !== rival() || !peer || data?.key !== peer.key) return
    peer = null
    if (race && race.match.phase !== 'end') cancel('Rywal opuścił pojedynek.')
    else update()
  })

  function receive(data, from, isFrame) {
    if (
      !ticket ||
      !peer ||
      from !== rival() ||
      from !== peer.id ||
      team() !== Number(isFrame) ||
      data?.key !== peer.key ||
      data.to !== ticket.key ||
      !number(data.seq) ||
      data.seq <= (race?.received || 0)
    )
      return
    const input = controls(data.input)
    if (!input || (race && (race.peerKey !== peer.key || input.jumps < race.theirs.jumps))) return
    if (isFrame) {
      if (
        from !== session.host.get() ||
        !Number.isFinite(data.at) ||
        !Number.isFinite(data.sent) ||
        !number(data.ack) ||
        Math.abs(data.sent - now()) > 12000 ||
        data.at > now() + 5000
      )
        return
      if (!race) {
        const fixture = createDuel()
        if (!applyMatch(fixture, data.state)) return
        launch(data.at, fixture)
      } else if (!applyMatch(race.match, data.state)) return
      race.at = data.at
      // Extrapolate only a short wire delay. The host supplies the score,
      // contacts and all impulses, and every new frame replaces prediction.
      race.snapshotAt = data.sent
      race.remoteJumps = input.jumps
      race.localJumps = Math.min(race.mine.jumps, data.ack)
    }
    if (!race) return
    race.theirs = input
    race.received = data.seq
    race.last = now()
  }
  session.on(FRAME, (data, meta) => receive(data, meta.from, true))
  session.on(INPUT, (data, meta) => receive(data, meta.from, false))
  for (const obs of [session.seats, session.host, session.connection, session.participants])
    obs.subscribe(refresh)

  function pulse() {
    if (race) {
      if (now() - race.last > 10500 && race.match.phase !== 'end') {
        peer = null
        cancel('Utracono połączenie z rywalem.')
      }
      return
    }
    if (peer && now() - peer.time > 2200) {
      peer = null
      update()
    }
    if (now() >= nextGrid && ticket) announce()
  }
  function tick(dt, input) {
    if (!race) return ''
    const r = race,
      m = r.match,
      t = now()
    const stall = !connected() || t - r.last > 950
    const countdown = Math.min(3, Math.max(0, Math.ceil((r.at - t) / 1000)))
    const local = input || idle()
    // Keep the stick direction that triggered the last jump through any
    // dropped packets, even if the player already let go of the stick.
    const axes = local.jump ? [local.pitch, local.steer, local.roll] : r.mine.axes
    r.mine = { ...local, jumps: r.mine.jumps + Number(!!local.jump), axes }
    if (countdown || stall) {
      r.acc = 0
      r.localJumps = r.mine.jumps
      r.remoteJumps = r.theirs.jumps
    } else if (m.phase !== 'end') {
      // The fresh snapshot already covers part of this render interval.
      if (r.snapshotAt !== undefined) r.acc = Math.max(0, Math.min(0.1, (t - r.snapshotAt) / 1000))
      else r.acc += dt
      while (r.acc >= STEP) {
        const a = { ...r.mine, jump: r.mine.jumps > r.localJumps }
        // A dropped input may contain the first edge of a double jump.
        // Queue at most two edges and wait for the wheels to leave the turf
        // before consuming the second one.
        r.remoteJumps = Math.max(r.remoteJumps, r.theirs.jumps - 2)
        const remoteCar = m.cars[1 - m.localTeam]
        const b = { ...r.theirs, jump: r.theirs.jumps > r.remoteJumps && !remoteCar.launching }
        if (b.jump && b.axes && r.remoteJumps + 1 === b.jumps) [b.pitch, b.steer, b.roll] = b.axes
        if (a.jump && a.axes) [a.pitch, a.steer, a.roll] = a.axes
        r.localJumps = r.mine.jumps
        if (b.jump) r.remoteJumps++
        if (m.phase === 'ready') m.phase = 'play'
        if (m.localTeam) m.step(b, STEP, a)
        else m.step(a, STEP, b)
        r.acc -= STEP
      }
    }
    r.snapshotAt = undefined
    if ((t >= r.next || (m.phase === 'end' && !r.ended)) && peer?.key === r.peerKey && ticket) {
      const packet = { key: ticket.key, to: peer.key, seq: ++r.seq, input: r.mine }
      if (m.localTeam) send(INPUT, packet)
      else send(FRAME, { ...packet, sent: t, at: r.at, state: packMatch(m), ack: r.remoteJumps })
      r.ended = m.phase === 'end'
      r.next = t + (r.ended ? 250 : interval)
    }
    return stall ? 'Łączenie…' : countdown ? String(countdown) : ''
  }
  return { info, ready, claim, releaseSeat, cancel, pulse, tick }
}
