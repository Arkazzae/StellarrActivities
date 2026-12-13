import { STEP } from './field.js'

const duration = 3.1
const capacity = Math.ceil(duration / STEP)
const rate = 0.82
const playbackTicks = (size) => (size < 2 ? 0 : Math.ceil((size - 1 + 0.15 / STEP) / rate))
export const MAX_REPLAY_TICKS = playbackTicks(capacity)

function blend(body, previous, fraction) {
  body.p.lerp(previous.p, fraction)
  body.q.slerp(previous.q, fraction)
  body.v.lerp(previous.v, fraction)
}
const copy = (body) => ({
  ...body,
  p: body.p.clone(),
  q: body.q.clone(),
  normal: body.normal?.clone(),
  settle: body.settle?.clone(),
  v: body.v.clone(),
  spin: body.spin.clone(),
  flipAxis: body.flipAxis?.clone(),
  wheelsWithContact: body.wheelsWithContact?.slice(),
  wheelState: null,
})

// Keep the goal buildup in a ring buffer. The replay has its own clock and
// render state, so watching or skipping it never changes the next kickoff.
export class Replay {
  constructor() {
    this.frames = new Array(capacity)
    this.head = 0
    this.size = 0
    this.active = false
  }
  get ticks() {
    return playbackTicks(this.size)
  }
  record(match, firstEvent = 0) {
    if (!match.replays || (match.phase !== 'play' && match.phase !== 'goal')) return
    if (match.ball !== this.liveBall) {
      this.liveBall = match.ball
      this.head = this.size = 0
      this.scored = false
    }
    // Include the crossing, without recording the ensuing celebration.
    if (this.scored) return
    this.scored = match.phase === 'goal'
    // A guest records only accepted host snapshots. Reconstruct the fixed
    // step timeline between them, independent of render and packet rates.
    const tick = match.ball.tick
    const steps = match.predicting && this.size ? Math.min(capacity - 1, tick - this.lastTick) : 1
    this.lastTick = tick
    const previous = this.frames[(this.head + capacity - 1) % capacity]
    for (let i = 1; i < steps; i++) this.capture(match, match.events.length, previous, 1 - i / steps)
    if (steps > 0) this.capture(match, firstEvent)
  }
  capture(match, firstEvent, previous, fraction) {
    const slot = (this.frames[this.head] ??= {})
    // Physics can step several times before the renderer clears the events.
    // Each sound belongs to a single tick, independent of the display rate.
    slot.sounds = match.events.length > firstEvent ? match.events.slice(firstEvent) : null
    if (slot.cars?.length !== match.cars.length) {
      slot.cars = match.cars.map(copy)
      slot.ball = copy(match.ball)
      slot.cool = new Float64Array(match.pads.length)
      slot.locked = new Int8Array(match.pads.length)
    }
    for (let i = 0; i < match.pads.length; i++) {
      slot.cool[i] = match.pads[i].cool
      slot.locked[i] = match.pads[i].locked ?? -1
    }
    for (let i = 0; i < match.cars.length; i++) {
      const c = match.cars[i],
        d = slot.cars[i]
      d.p.copy(c.p)
      d.q.copy(c.q)
      d.v.copy(c.v)
      d.spin.copy(c.spin)
      d.flipAxis.copy(c.flipAxis)
      for (let j = 0; j < 4; j++) d.wheelsWithContact[j] = c.wheelsWithContact[j]
      d.boost = c.boost
      d.travel = c.travel
      d.boosting = c.boosting
      d.steer = c.steer
      d.steeringAngle = c.steeringAngle
      d.demoTime = c.demoTime
      d.demos = c.demos
      d.supersonic = c.supersonic
      d.lean = c.lean
      d.leanPitch = c.leanPitch
      d.settle.copy(c.settle)
      d.compression = c.compression
      d.settleLift = c.settleLift
      d.air = c.air
      d.normal.copy(c.normal)
      d.rollLoad = c.rollLoad
      d.pitchLoad = c.pitchLoad
      d.onGround = c.onGround
      d.flip = c.flip
      d.slide = c.slide
      d.throttle = c.throttle
      if (previous) {
        const a = previous.cars[i]
        // A demolition ends one motion path. Never interpolate a car
        // through the pitch on its way back to its respawn point.
        if (a.demos !== d.demos) d.demoTime = STEP
        else {
          blend(d, a, fraction)
          d.settle.slerp(a.settle, fraction)
          d.travel += (a.travel - d.travel) * fraction
        }
      }
    }
    slot.ball.p.copy(match.ball.p)
    slot.ball.q.copy(match.ball.q)
    slot.ball.v.copy(match.ball.v)
    slot.ball.owner = match.ball.owner
    slot.ball.spin.copy(match.ball.spin)
    if (previous) blend(slot.ball, previous.ball, fraction)
    this.head = (this.head + 1) % capacity
    this.size = Math.min(this.size + 1, capacity)
  }
  start(match) {
    if (this.size < 2) return
    this.active = true
    this.elapsed = 0
    this.nextSound = 0
    const first = this.frames[(this.head + capacity - this.size) % capacity]
    const events = []
    this.state = {
      cars: first.cars.map(copy),
      ball: copy(first.ball),
      pads: match.pads.map((p) => ({ ...p })),
      teamSize: match.teamSize,
      duel: match.duel,
      names: match.names,
      looks: match.looks,
      localTeam: match.localTeam,
      localSlot: match.localSlot,
      phase: 'replay',
      events,
      audioEvents: events,
      elapsed: 0,
      scorer: match.scorer,
      progress: 0,
      goalTime: 0,
    }
    this.state.side = first.ball.p.x > 0 ? -1 : 1
  }
  sync(match) {
    if (!this.active) this.start(match)
    if (!this.active) return
    // Align the goal frame to the host clock even when the start of the
    // buildup was lost. Never play a sound twice after a clock correction.
    const target = Math.max(0, this.ticks - match.reviewTicks) * STEP * rate
    // Do not play a burst of old impacts on reconnection.
    if (target > this.elapsed + 0.18) this.nextSound = Math.floor((target - 0.09) / STEP)
    this.elapsed = Math.max(this.elapsed, target)
    this.advance(0)
  }
  advance(dt) {
    const s = this.state
    this.elapsed += dt * rate
    s.elapsed = this.elapsed
    const k = Math.min(this.size - 1, Math.floor(this.elapsed / STEP))
    const sample = this.frames[(this.head + capacity - this.size + k) % capacity]
    s.audioEvents.length = 0
    while (this.nextSound <= k) {
      const { sounds } = this.frames[(this.head + capacity - this.size + this.nextSound++) % capacity]
      if (sounds) s.audioEvents.push(...sounds)
    }
    s.progress = k / (this.size - 1)
    for (let i = 0; i < s.cars.length; i++) Object.assign(s.cars[i], sample.cars[i])
    for (let i = 0; i < s.pads.length; i++) {
      s.pads[i].cool = sample.cool[i]
      s.pads[i].locked = sample.locked[i] === -1 ? undefined : sample.locked[i]
    }
    // Keep a stable ball identity for the trail renderer.
    Object.assign(s.ball, sample.ball)
    if (this.elapsed > (this.size - 1) * STEP + 0.15) this.active = false
    return s
  }
}
