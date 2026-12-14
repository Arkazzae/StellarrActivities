import { Quaternion, Vector3 } from './math.js'
import { Match, FIELD, STEP } from './game.js'
import { MAX_REPLAY_TICKS } from './replay.js'

const phases = ['ready', 'play', 'goal', 'end']
const events = [
  'jump',
  'flip',
  'reset',
  'land',
  'scrape',
  'bump',
  'demo',
  'respawn',
  'pad',
  'hit',
  'bounce',
  'goal',
]
const materials = [undefined, 'air', 'turf', 'wall', 'post', 'net']
const flags = ['onGround', 'launching', 'sprung', 'cancelled', 'supersonic', 'boosting', 'slide']
const history = new WeakMap()
const historySize = (slots) => slots * 4
// Version 1 keeps the two-car layout. In team games reserve 547 bytes
// per car plus 4 × 19 bytes for its share of recent audiovisual events.
const maxBytes = (slots) => (slots === 2 ? 1500 : 256 + slots * 624)
const DAY = 86400

// Keep the full precision of the integrator, including the previous tick's
// spring and traction state. The bounds also form the decoder's allowlist.
const fields = [
  ['air', 0, DAY],
  ['jumpTime', 0, 0.21],
  ['flip', 0, 0.67],
  ['pitchLock', 0, 0.31],
  ['recovery', 0, 0.71],
  ['handbrake', 0, 1],
  ['resting', 0, DAY],
  ['surfaceHold', 0, 0.11],
  ['edgeRoll', 0, 0.26],
  ['contactDelay', -DAY, 0.15],
  ['settleLift', 0, 2],
  ['settleRate', -6, 1],
  ['pitchLoad', -0.08, 0.08],
  ['rollLoad', -0.08, 0.08],
  ['pitchSpeed', -256, 256],
  ['rollSpeed', -256, 256],
  ['steeringAngle', -1, 1],
  ['boostTime', 0, DAY],
  ['supersonicTime', 0, DAY],
  ['demoTime', 0, 3],
  ['bumpCooldown', 0, 0.25],
  ['compression', -0.05, 0.1],
  ['compressionSpeed', -16, 16],
  ['leanPitch', -1, 1],
  ['hitDelay', -DAY, 0.1],
  ['steer', -1, 1],
  ['boost', 0, 100],
  ['travel', -4e6, 4e6],
  ['wheelSpeed', -100, 100],
  ['lean', -1, 1],
  ['throttle', -1, 1],
]

export function createDuel(config) {
  const match = new Match('match', 'normal', true, config)
  const log = { serial: 0, round: match.roundId, recent: [] }
  history.set(match, log)
  const emit = match.emit
  match.emit = (...args) => {
    // Prediction is silent. The host supplies the exact contact and goal
    // events even if several simulation or render steps precede a send.
    if (match.predicting) return
    emit(...args)
    if (log.round !== match.roundId) {
      log.round = match.roundId
      log.recent.length = 0
    }
    log.serial++
    log.recent.push(match.events.at(-1))
    if (log.recent.length > historySize(match.cars.length)) log.recent.shift()
  }
  return match
}

// Little-endian binary in a JSON string avoids decimal expansion of doubles.
// Event coordinates can use single precision as they never feed the solver.
export function packMatch(m) {
  const slots = m.cars.length
  const teams = slots > 2
  const view = new DataView(new ArrayBuffer(maxBytes(slots)))
  let i = 0
  function byte(n) {
    view.setUint8(i++, n)
  }
  function short(n) {
    view.setUint16(i, n, true)
    i += 2
  }
  function uint(n) {
    view.setUint32(i, n, true)
    i += 4
  }
  function number(n) {
    view.setFloat64(i, n, true)
    i += 8
  }
  function sound(n) {
    view.setFloat32(i, n, true)
    i += 4
  }
  function vector(v) {
    number(v.x)
    number(v.y)
    number(v.z)
  }
  function quat(q) {
    vector(q)
    number(q.w)
  }
  function body(b) {
    vector(b.p)
    vector(b.v)
    quat(b.q)
    vector(b.spin)
  }

  if (teams) byte(slots)
  uint(m.roundId)
  byte(phases.indexOf(m.phase))
  byte(+m.overtime)
  short(m.score[0])
  short(m.score[1])
  byte((m.scorer ?? -1) + 1)
  byte(m.shotSpeed ?? 0)
  number(m.time)
  number(m.elapsed)
  number(m.goalTime)
  uint(m.ball.tick ?? 0)
  byte(m.ball.owner + 1)
  body(m.ball)
  for (const c of m.cars) {
    body(c)
    vector(c.normal)
    vector(c.flipAxis)
    quat(c.settle)
    let bits = flags.reduce((mask, key, k) => mask | (+c[key] << k), 0)
    for (let k = 0; k < 4; k++) bits |= +c.wheelsWithContact[k] << (flags.length + k)
    short(bits)
    byte(c.jumps)
    byte(c.recoveryDir + 1)
    short(c.demos)
    uint(c.lastBallImpulse + 2)
    // An unused aerial dodge after driving off the wall has no deadline.
    number(c.dodgeTime === Infinity ? -1 : c.dodgeTime)
    for (const [key] of fields) number(c[key])
    if (teams) {
      number(c.reverseTime)
      number(c.stuckTime)
    }
    const wheels = c.wheelState
    byte(wheels ? 1 : 0)
    if (wheels) {
      number(wheels.drive)
      number(wheels.brake)
      for (const grip of wheels.lateral) number(grip)
      for (const grip of wheels.longitudinal) number(grip)
    }
  }
  // No lock is 0. Team matches need four low bits to include slot 7.
  const stride = teams ? 16 : 4
  for (const pad of m.pads) short(Math.round(pad.cool / STEP) * stride + (pad.locked ?? -1) + 1)

  const log = history.get(m)
  const recent = log.round === m.roundId ? log.recent : []
  uint(log.serial)
  byte(recent.length)
  for (const e of recent) {
    byte(events.indexOf(e.type))
    byte(((teams ? e.slot : e.team) ?? -1) + 1)
    byte(materials.indexOf(e.material))
    sound(e.force)
    sound(e.p.x)
    sound(e.p.y)
    sound(e.p.z)
  }
  const wire = { v: teams ? 2 : 1, data: btoa(String.fromCharCode(...new Uint8Array(view.buffer, 0, i))) }
  // Send only the shared playback clock. Guests already have the buildup.
  if (m.reviewTicks) wire.review = m.reviewTicks
  return wire
}

function check(valid) {
  if (!valid) throw new RangeError('Invalid duel snapshot')
}

function decode(wire, pads, slots) {
  const teams = slots > 2
  check(
    wire?.v === (teams ? 2 : 1) &&
      typeof wire.data === 'string' &&
      wire.data.length <= Math.ceil(maxBytes(slots) / 3) * 4,
  )
  const raw = atob(wire.data)
  const view = new DataView(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer)
  let i = 0
  function bounded(n, min, max) {
    check(n >= min && n <= max)
    return n
  }
  function byte(max = 255) {
    return bounded(view.getUint8(i++), 0, max)
  }
  function short() {
    const n = view.getUint16(i, true)
    i += 2
    return n
  }
  function uint() {
    const n = view.getUint32(i, true)
    i += 4
    return n
  }
  function number(min, max) {
    const n = view.getFloat64(i, true)
    i += 8
    return bounded(n, min, max)
  }
  function sound(min, max) {
    const n = view.getFloat32(i, true)
    i += 4
    return bounded(n, min, max)
  }
  function position(read) {
    const x = FIELD.x + 3,
      z = FIELD.z + FIELD.depth + 3
    return new Vector3(read(-x, x), read(-3, FIELD.height + 3), read(-z, z))
  }
  function vector(max) {
    const v = new Vector3(number(-max, max), number(-max, max), number(-max, max))
    check(v.lengthSq() <= max * max)
    return v
  }
  function quat() {
    const component = () => number(-1.00001, 1.00001)
    const q = new Quaternion(component(), component(), component(), component())
    check(Math.abs(q.lengthSq() - 1) < 1e-6)
    return q
  }
  function body() {
    return { p: position(number), v: vector(90), q: quat(), spin: vector(6.01) }
  }
  function car() {
    const c = body()
    c.normal = vector(1.00001)
    check(Math.abs(c.normal.lengthSq() - 1) < 1e-6)
    c.flipAxis = vector(1.00001)
    check(c.flipAxis.lengthSq() === 0 || Math.abs(c.flipAxis.lengthSq() - 1) < 1e-6)
    c.settle = quat()
    const bits = short()
    check(bits < 1 << (flags.length + 4))
    flags.forEach((key, k) => {
      c[key] = !!(bits & (1 << k))
    })
    c.wheelsWithContact = Array.from({ length: 4 }, (_, k) => !!(bits & (1 << (flags.length + k))))
    c.jumps = byte(2)
    c.recoveryDir = byte(2) - 1
    c.demos = short()
    c.lastBallImpulse = uint() - 2
    check(c.lastBallImpulse <= tick)
    const dodge = number(-1, 1.25)
    check(dodge === -1 || dodge >= 0)
    c.dodgeTime = dodge === -1 ? Infinity : dodge
    for (const [key, min, max] of fields) c[key] = number(min, max)
    if (teams) {
      c.reverseTime = number(-1, 0.65)
      c.stuckTime = number(0, 0.61)
    }
    const grip = () => number(0, 1.001)
    c.wheelState = byte(1)
      ? {
          drive: number(-6, 6),
          brake: number(0, 38),
          lateral: Array.from({ length: 4 }, grip),
          longitudinal: Array.from({ length: 4 }, grip),
        }
      : null
    return c
  }

  if (teams) check(byte() === slots)
  const roundId = uint()
  check(roundId > 0)
  const phase = phases[byte(phases.length - 1)]
  const overtime = !!byte(1)
  const score = [short(), short()]
  const scorer = byte(2) - 1,
    shotSpeed = byte(217)
  const time = number(0, DAY),
    elapsed = number(0, DAY),
    goalTime = number(-1, 2.65)
  check(phase !== 'goal' || (scorer !== -1 && goalTime > 0))
  const reviewTicks = wire.review === undefined ? 0 : wire.review
  check(Number.isInteger(reviewTicks) && reviewTicks >= 0 && reviewTicks <= MAX_REPLAY_TICKS)
  check(!reviewTicks || (phase === 'goal' && goalTime === STEP))
  const tick = uint(),
    owner = byte(2) - 1
  const ball = { ...body(), tick, owner, motionStep: 0 }
  const cars = Array.from({ length: slots }, car)
  const stride = teams ? 16 : 4
  const pickups = pads.map((pad) => {
    const value = short()
    const lock = value % stride,
      ticks = Math.floor(value / stride)
    check(lock <= slots && ticks <= (pad.big ? 10 : 4) / STEP)
    return { locked: lock ? lock - 1 : undefined, cool: ticks * STEP }
  })
  const serial = uint()
  const count = byte(historySize(slots))
  check(count <= serial)
  const recent = Array.from({ length: count }, () => {
    const type = events[byte(events.length - 1)]
    const slot = byte(slots) - 1
    const material = materials[byte(materials.length - 1)]
    check((slot === -1) === (type === 'bounce' || type === 'goal'))
    return {
      type,
      team: slot === -1 ? undefined : slot % 2,
      slot: slot === -1 ? undefined : slot,
      material,
      force: sound(0, 256),
      p: position(sound),
    }
  })
  check(i === view.byteLength)
  return {
    roundId,
    phase,
    overtime,
    score,
    scorer,
    shotSpeed,
    time,
    elapsed,
    goalTime,
    reviewTicks,
    ball,
    cars,
    pickups,
    serial,
    recent,
  }
}

// Decode fully before touching the local simulation. The renderer tracks
// cars and balls by identity, so only a new kickoff should replace them.
export function applyMatch(m, wire) {
  const log = history.get(m)
  if (!log) return false
  let next
  try {
    next = decode(wire, m.pads, m.cars.length)
  } catch {
    return false
  }
  if (next.roundId !== m.roundId) {
    m.kickoff()
    m.roundId = next.roundId
    m.events.length = 0
  }
  m.phase = next.phase
  m.overtime = next.overtime
  m.time = next.time
  m.elapsed = next.elapsed
  m.goalTime = next.goalTime
  m.reviewTicks = next.reviewTicks
  m.scorer = next.scorer < 0 ? undefined : next.scorer
  m.shotSpeed = next.scorer < 0 ? undefined : next.shotSpeed
  m.score[0] = next.score[0]
  m.score[1] = next.score[1]
  Object.assign(m.ball, next.ball)
  for (let i = 0; i < m.cars.length; i++) Object.assign(m.cars[i], next.cars[i])
  for (let i = 0; i < m.pads.length; i++) Object.assign(m.pads[i], next.pickups[i])
  if (!m.predicting) m.events.length = 0
  const firstEvent = m.events.length
  const first = next.serial - next.recent.length
  for (let i = 0; i < next.recent.length; i++) {
    if (first + i >= log.serial || !m.predicting) m.events.push(next.recent[i])
  }
  log.serial = m.predicting ? Math.max(log.serial, next.serial) : next.serial
  m.predicting = true
  log.round = next.roundId
  log.recent = next.recent
  m.replay?.record(m, firstEvent)
  return true
}
