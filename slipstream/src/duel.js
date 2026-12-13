import { t as tr } from './i18n.js'
import { bodies, colors, finishes, paints, teamSizes, matchDurations } from './profile.js'
import { STEP } from './game.js'
import { Replay } from './replay.js'
import { FrameInterpolator } from './interpolate.js'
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

const defaults = { teamSize: 1, duration: 300, unlimitedBoost: false }
function settings(value) {
  if (!value || !teamSizes.includes(value.teamSize)) return null
  const { teamSize, duration, unlimitedBoost } = value
  if (!matchDurations.includes(duration) || typeof unlimitedBoost !== 'boolean') return null
  return { teamSize, duration, unlimitedBoost }
}
function sameSettings(a, b) {
  return a.teamSize === b.teamSize && a.duration === b.duration && a.unlimitedBoost === b.unlimitedBoost
}

// The elected host is always slot zero. After that, alternate teams in
// SDK seat order. The order is frozen at kickoff, including empty bot slots.
export function makeRoom(session, { start, interrupt, changed, replays = () => true }) {
  const { id } = session.context.me
  const now = () => session.now()
  const host = () => session.host.get()
  const connected = () => session.connection.get() === 'connected'
  const name = (uid) =>
    session.participants
      .get()
      .find((p) => p.id === uid)
      ?.name?.slice(0, 30) || tr('Kierowca', 'Driver')
  const interval = 1000 / Math.max(1, Math.min(30, session.limits.messagesPerSecond * 0.7))
  const peers = new Map()
  let config = defaults,
    leader = host(),
    // A reloaded host can keep the same SDK seat. Its first advertisement
    // must supersede settings from the previous page, even at defaults.
    revision = leader === id ? Math.floor(now()) : 0,
    ticket,
    race,
    note = '',
    nextGrid = 0

  function seats() {
    const all = session.seats.get()
    if (!all.includes(host())) return []
    return [host(), ...all.filter((uid) => uid !== host())].slice(0, config.teamSize * 2)
  }
  function info() {
    const ids = seats()
    const slot = ids.indexOf(id)
    const team = slot < 0 ? 1 : slot % 2
    const players = Array.from({ length: config.teamSize * 2 }, (_, index) => {
      const uid = ids[index]
      if (!uid) return null
      const me = uid === id
      return {
        slot: index,
        team: index % 2,
        name: name(uid),
        me,
        host: !index,
        ready: me ? !!ticket : peers.has(uid),
      }
    })
    const rival = players.find((p) => p && p.team !== team)
    const inSeat = session.seats.get().includes(id)
    return {
      config: { ...config },
      host: host() === id,
      slot,
      team,
      players,
      count: ids.length,
      readyCount: players.filter((p) => p?.ready).length,
      waitingCount: session.seats.get().length - ids.length,
      inSeat,
      seated: slot >= 0,
      canClaim: !inSeat && ids.length < players.length,
      connected: connected(),
      me: name(id),
      rival: rival?.name || '',
      ready: !!ticket,
      peerReady: !!rival?.ready,
      note: Array.isArray(note) ? tr(...note) : note,
    }
  }
  function update() {
    changed(info())
  }
  // One latest-only broadcast per frame, even with seven guests. In a
  // two-person room address the counterpart directly as in a plain duel.
  function send(kind, data, to) {
    if (!connected()) return
    if (!to) {
      const others = session.seats.get().filter((uid) => uid !== id)
      if (!others.length) return
      if (others.length === 1) to = others[0]
    }
    session.send(kind, data, { to, latest: true })
  }
  function announce() {
    if (race || (!ticket && host() !== id)) return
    nextGrid = now() + 450
    send(GRID, {
      ...ticket,
      revision,
      config: host() === id ? config : undefined,
      seen: peers.get(host())?.key || '',
    })
  }
  function cancel(reason = '') {
    if (ticket) send(LEAVE, { key: ticket.key })
    const playing = !!race && race.match.phase !== 'end'
    // Keep newer tickets from players who already returned to the lobby.
    if (race) {
      for (const entry of race.roster) {
        if (entry && peers.get(entry.id)?.key === entry.key) peers.delete(entry.id)
      }
    }
    race = ticket = null
    note = reason
    if (playing && reason) interrupt()
    update()
  }
  function configure(value) {
    const next = settings(value)
    if (!next || host() !== id || !seats().includes(id) || race) return false
    if (sameSettings(config, next)) return true
    config = next
    revision = Math.max(revision + 1, Math.floor(now()))
    peers.clear()
    ticket = null
    note = ''
    announce()
    update()
    return true
  }
  function ready(profile) {
    const look = lookOf(profile)
    if (!seats().includes(id) || !connected() || race || ticket || !look) return
    note = ''
    ticket = { key: crypto.randomUUID(), look }
    announce()
    update()
  }
  async function claim() {
    if (!info().canClaim) return
    try {
      await session.seats.claim()
      note = ''
    } catch {
      note = ['Brak wolnego miejsca. Spróbuj za chwilę.', 'No seats available. Try again in a moment.']
    }
    update()
  }
  async function releaseSeat() {
    if (!session.seats.get().includes(id) || race) return
    cancel()
    try {
      await session.seats.release()
    } catch {
      note = [
        'Nie udało się zwolnić miejsca. Spróbuj ponownie.',
        'Could not release your seat. Please try again.',
      ]
    }
    update()
  }
  function refresh() {
    const promoted = leader !== host()
    if (promoted) {
      leader = host()
      revision = leader === id ? Math.floor(now()) : 0
      peers.clear()
    }
    const ids = seats()
    for (const uid of peers.keys()) if (!ids.includes(uid)) peers.delete(uid)
    if (promoted || (race && race.roster.some((p) => p && !ids.includes(p.id)))) {
      cancel([
        'Zmienił się skład kanału. Rozpocznij nowy mecz.',
        'The lineup has changed. Start a new match.',
      ])
    } else {
      if (!ids.includes(id)) ticket = null
      update()
    }
  }

  function launch(at, roster, match) {
    const local = roster.findIndex((p) => p?.id === id)
    match.localSlot = local
    match.localTeam = local % 2
    match.names = roster.map((p) => p && name(p.id))
    match.looks = roster.map((p) => p && p.look)
    match.rivalLook = match.looks[1 - match.localTeam]
    match.replay = new Replay()
    race = {
      match,
      roster,
      at,
      seq: 0,
      next: 0,
      acc: 0,
      frames: new FrameInterpolator(),
      received: roster.map(() => 0),
      last: roster.map(() => now()),
      inputs: roster.map((p) => p && idle()),
      consumed: roster.map(() => 0),
      skipped: roster.map(() => 0),
    }
    start(match, match.names[1 - match.localTeam])
  }
  function tryLaunch() {
    if (race || host() !== id || !ticket || !connected()) return
    const ids = seats()
    if (ids.length < 2 || ids.slice(1).some((uid) => peers.get(uid)?.seen !== ticket.key)) return
    const roster = Array.from({ length: config.teamSize * 2 }, (_, slot) => {
      const uid = ids[slot]
      if (!uid) return null
      const { key, look } = uid === id ? ticket : peers.get(uid)
      return { id: uid, key, look }
    })
    launch(now() + 3200, roster, createDuel(config))
  }

  session.on(GRID, (data, { from }) => {
    if (from === id || (race && race.match.phase !== 'end') || !number(data?.revision)) return
    if (from === host()) {
      const next = settings(data.config)
      if (!next || data.revision < revision) return
      if (data.revision > revision || !sameSettings(config, next)) {
        const initialDefaults = revision === 0 && sameSettings(config, next)
        config = next
        revision = data.revision
        if (!initialDefaults) ticket = null
        else if (ticket) announce()
        peers.clear()
        update()
      }
    }
    if (!seats().includes(from) || data.revision !== revision || !token(data.key)) return
    const look = lookOf(data.look)
    if (!look) return
    const first = peers.get(from)?.key !== data.key
    peers.set(from, { key: data.key, seen: data.seen, look, time: now() })
    if (first) {
      if (from === host() || id === host()) announce()
      update()
    }
    tryLaunch()
  })
  session.on(LEAVE, (data, { from }) => {
    if (!token(data?.key)) return
    const playing = race?.roster.some((p) => p?.id === from && p.key === data.key)
    if (peers.get(from)?.key === data.key) peers.delete(from)
    else if (!playing) return
    if (playing && race.match.phase !== 'end') cancel(['Gracz opuścił mecz.', 'A player left the match.'])
    else update()
  })

  session.on(INPUT, (data, { from }) => {
    if (!race || host() !== id || data?.to !== ticket?.key || !number(data?.seq)) return
    const slot = race.roster.findIndex((p) => p?.id === from)
    if (slot < 1 || data.key !== race.roster[slot].key || data.seq <= race.received[slot]) return
    const input = controls(data.input)
    if (!input || input.jumps < race.inputs[slot].jumps) return
    if (race.match.reviewTicks && data.skip === race.match.roundId) race.skipped[slot] = data.skip
    race.inputs[slot] = input
    race.received[slot] = data.seq
    race.last[slot] = now()
  })

  // Only an elected host can bind a fresh roster. Each occupied slot must
  // refer to the current seat holder and the local ticket must be present.
  function readRoster(data) {
    const ids = seats()
    const raw = data.roster
    if (!Array.isArray(raw) || raw.length !== config.teamSize * 2 || !raw[1]) return null
    const roster = []
    for (let i = 0; i < raw.length; i++) {
      const entry = raw[i]
      if (entry === null) {
        roster.push(null)
        continue
      }
      const look = lookOf(entry?.look)
      if (!look || !token(entry.key) || entry.id !== ids[i] || !ids[i] || (i && !roster[i - 1])) return null
      roster.push({ id: entry.id, key: entry.key, look })
    }
    if (roster[0]?.key !== data.key || !roster.some((p) => p?.id === id && p.key === ticket.key)) return null
    return roster
  }
  session.on(FRAME, (data, { from }) => {
    // When the grid beacon expired during an outage, readRoster still
    // verifies both fresh tickets before accepting a first snapshot.
    const hostKey = race?.roster[0].key ?? peers.get(from)?.key
    if (
      !ticket ||
      from !== host() ||
      from === id ||
      !token(data?.key) ||
      (hostKey && data.key !== hostKey) ||
      data.revision !== revision ||
      !number(data.seq) ||
      data.seq <= (race?.received[0] ?? 0) ||
      !Number.isFinite(data.at) ||
      !Number.isFinite(data.sent) ||
      Math.abs(data.sent - now()) > 12000 ||
      data.at > now() + 5000 ||
      typeof data.stalled !== 'boolean'
    )
      return
    const roster = race?.roster ?? readRoster(data)
    if (!roster || !Array.isArray(data.inputs) || !Array.isArray(data.ack)) return
    if (data.inputs.length !== roster.length || data.ack.length !== roster.length) return
    const local = roster.findIndex((p) => p?.id === id)
    if (roster.length === 2 && data.to !== ticket.key) return
    const inputs = []
    for (let i = 0; i < roster.length; i++) {
      if (!roster[i]) {
        if (data.inputs[i] !== null || data.ack[i] !== 0) return
        inputs.push(null)
        continue
      }
      const input = controls(data.inputs[i])
      if (!input || !number(data.ack[i]) || data.ack[i] > input.jumps) return
      if (i !== local && race && input.jumps < race.inputs[i].jumps) return
      inputs.push(input)
    }
    const match = race?.match ?? createDuel(config)
    if (!applyMatch(match, data.state)) return
    if (!race) launch(data.at, roster, match)
    race.at = data.at
    if (!match.reviewTicks) match.replay.active = false
    inputs[local] = race.inputs[local]
    race.inputs = inputs
    race.consumed = data.ack.slice()
    race.consumed[local] = Math.min(inputs[local].jumps, data.ack[local])
    race.received[0] = data.seq
    race.last[0] = now()
    race.stalled = data.stalled
    race.snapshotAt = data.sent
  })

  for (const obs of [session.seats, session.host, session.connection, session.participants])
    obs.subscribe(refresh)

  function late(r, time, limit) {
    if (r.match.localSlot) return time - r.last[0] > limit
    return r.roster.some((p, i) => i && p && time - r.last[i] > limit)
  }
  function pulse() {
    if (race) {
      if (late(race, now(), 10500) && race.match.phase !== 'end')
        cancel(['Utracono połączenie z graczem.', 'Lost connection to a player.'])
      return
    }
    for (const [uid, peer] of peers) {
      if (now() - peer.time > 2200) {
        peers.delete(uid)
        update()
      }
    }
    if (now() >= nextGrid && (ticket || host() === id)) announce()
  }
  function skipReplay() {
    if (!race?.match.reviewTicks) return
    const m = race.match
    race.skipped[m.localSlot] = m.roundId
    m.replay.active = false
  }
  function step(r) {
    const m = r.match
    if (m.reviewTicks) {
      // A local skip hides only that screen. End early on the host if
      // every occupied seat skipped this specific goal, including us.
      if (!m.predicting && r.roster.every((p, i) => !p || r.skipped[i] === m.roundId)) m.reviewTicks = 1
      m.step([], STEP)
      return
    }
    // A missing packet may cover both presses of a double jump. Queue up
    // to two edges per driver and let the springs unload before the flip.
    const all = r.inputs.map((input, slot) => {
      if (!input) return null
      const used = Math.max(r.consumed[slot], input.jumps - 2)
      const jump = input.jumps > used && !m.cars[slot].launching
      const next = { ...input, jump }
      if (jump && input.axes && used + 1 === input.jumps) [next.pitch, next.steer, next.roll] = input.axes
      r.consumed[slot] = used + Number(jump)
      return next
    })
    if (m.phase === 'ready') m.phase = 'play'
    const firstEvent = m.events.length
    m.step(all, STEP)
    if (!m.predicting) m.replay.record(m, firstEvent)
  }
  function sample() {
    return race?.frame
  }
  function tick(dt, input) {
    if (!race) return ''
    const r = race,
      m = r.match,
      t = now()
    const slot = m.localSlot
    const stall = !connected() || r.stalled || late(r, t, 950)
    let countdown = Math.min(3, Math.max(0, Math.ceil((r.at - t) / 1000)))
    const local = input || idle()
    const mine = r.inputs[slot]
    const pressed = !!local.jump && m.phase !== 'ready' && !countdown && !stall && !m.reviewTicks
    const axes = pressed ? [local.pitch, local.steer, local.roll] : mine.axes
    r.inputs[slot] = { ...local, jumps: mine.jumps + Number(pressed), axes }
    if (countdown || stall) {
      r.acc = 0
      r.frames.capture(m)
      r.consumed = r.inputs.map((v) => v?.jumps ?? 0)
    } else if (m.phase !== 'end') {
      // Only extrapolate the wire delay not covered by the latest snapshot.
      if (r.snapshotAt !== undefined) r.acc = Math.max(0, Math.min(0.1, (t - r.snapshotAt) / 1000))
      else r.acc += dt
      // A packet replaces the predicted path. Interpolate only the final
      // two ticks of the corrected path, never across a host correction.
      if (r.snapshotAt !== undefined && r.acc < STEP) r.frames.capture(m)
      const round = m.roundId
      while (r.acc >= STEP) {
        if (r.acc < STEP * 2) r.frames.capture(m)
        step(r)
        r.acc -= STEP
        if (round !== m.roundId) {
          countdown = 3
          r.at = t + 3000
          r.acc = 0
          break
        }
      }
    }
    if (!m.reviewTicks) m.replay.active = false
    else if (!replays() || m.replay.size < 2) skipReplay()
    else if (r.skipped[slot] !== m.roundId) m.replay.sync(m)
    r.snapshotAt = undefined
    if (t >= r.next || (m.phase === 'end' && !r.ended)) {
      const packet = { key: ticket.key, seq: ++r.seq }
      if (slot) {
        if (m.reviewTicks && r.skipped[slot] === m.roundId) packet.skip = m.roundId
        send(INPUT, { ...packet, to: r.roster[0].key, input: r.inputs[slot] }, r.roster[0].id)
      } else {
        const joining = r.roster.some((p, i) => i && p && !r.received[i])
        send(FRAME, {
          ...packet,
          revision,
          sent: t,
          at: r.at,
          stalled: !!stall,
          to: r.roster.length === 2 ? r.roster[1].key : undefined,
          roster: joining ? r.roster : undefined,
          state: packMatch(m),
          inputs: r.inputs,
          ack: r.consumed,
        })
      }
      r.ended = m.phase === 'end'
      r.next = t + (r.ended ? 250 : interval)
    }
    const guest = m.predicting && !stall && !countdown && m.phase === 'play'
    r.frame = m.replay.active ? m.replay.state : r.frames.sample(m, r.acc / STEP, guest ? dt : undefined)
    if (stall) return tr('Łączenie…', 'Connecting…')
    if (countdown) return String(countdown)
    return m.roundId > 1 && m.phase === 'play' && m.elapsed < 0.65 ? 'START!' : ''
  }
  return { info, configure, ready, claim, releaseSeat, cancel, pulse, skipReplay, tick, sample }
}
