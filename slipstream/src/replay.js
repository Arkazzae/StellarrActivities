import { STEP } from './game.js'

const duration = 3.1
const capacity = Math.ceil(duration / STEP)
const copy = (body) => ({
  ...body,
  p: body.p.clone(),
  q: body.q.clone(),
  normal: body.normal?.clone(),
  settle: body.settle?.clone(),
  v: body.v.clone(),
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
  record(match, firstEvent = 0) {
    if (!match.replays || match.phase !== 'play') return
    const slot = (this.frames[this.head] ??= {})
    // Physics can step several times before the renderer clears the events.
    // Each sound belongs to a single tick, independent of the display rate.
    slot.sounds = match.events.length > firstEvent ? match.events.slice(firstEvent) : null
    if (!slot.cars) {
      slot.cars = match.cars.map(copy)
      slot.ball = copy(match.ball)
    }
    for (let i = 0; i < match.cars.length; i++) {
      const c = match.cars[i],
        d = slot.cars[i]
      d.p.copy(c.p)
      d.q.copy(c.q)
      d.v.copy(c.v)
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
    }
    slot.ball.p.copy(match.ball.p)
    slot.ball.q.copy(match.ball.q)
    slot.ball.v.copy(match.ball.v)
    slot.ball.owner = match.ball.owner
    this.head = (this.head + 1) % capacity
    this.size = Math.min(this.size + 1, capacity)
  }
  start(match) {
    if (this.size < 2) return
    this.active = true
    this.elapsed = 0
    this.nextSound = 0
    const first = this.frames[(this.head + capacity - this.size) % capacity]
    this.state = {
      cars: first.cars.map(copy),
      ball: copy(first.ball),
      pads: match.pads,
      phase: 'replay',
      events: [],
      audioEvents: [],
      scorer: match.scorer,
      progress: 0,
      goalTime: 0,
    }
    this.state.side = first.ball.p.x > 0 ? -1 : 1
  }
  advance(dt) {
    const s = this.state
    this.elapsed += dt * 0.82
    const k = Math.min(this.size - 1, Math.floor(this.elapsed / STEP))
    const sample = this.frames[(this.head + capacity - this.size + k) % capacity]
    s.audioEvents.length = 0
    while (this.nextSound <= k) {
      const { sounds } = this.frames[(this.head + capacity - this.size + this.nextSound++) % capacity]
      if (sounds) s.audioEvents.push(...sounds)
    }
    s.progress = k / (this.size - 1)
    for (let i = 0; i < s.cars.length; i++) Object.assign(s.cars[i], sample.cars[i])
    // Keep a stable ball identity for the trail renderer.
    Object.assign(s.ball, sample.ball)
    if (this.elapsed > (this.size - 1) * STEP + 0.15) this.active = false
    return s
  }
}
