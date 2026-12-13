import { MathUtils } from './math.js'
import { STEP } from './field.js'

const { lerp, clamp } = MathUtils

// Allocate once per round for rendering, or once per slot in the replay ring.
// Never let interpolation write into physics vectors or a recorded frame.
function copy(body) {
  return {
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
  }
}

export function createBodies(source) {
  return { cars: source.cars.map(copy), ball: copy(source.ball) }
}

function pose(out, a, b, t, rewind) {
  // A fresh snapshot may not have a full tick of history. Only backtrack
  // steady motion, never an impact, respawn or large host correction.
  const steady =
    rewind > 0 &&
    out.demos === a.demos &&
    out.onGround === a.onGround &&
    out.p.distanceToSquared(a.p) < 4 &&
    out.v.distanceToSquared(a.v) < 1 &&
    a.v.distanceToSquared(b.v) < 1
  out.p.copy(a.p)
  out.q.copy(a.q)
  out.v.copy(a.v)
  out.spin.copy(a.spin)
  // Even the fastest shot travels less than one unit per tick. Allow a
  // little extra room for contact correction, but never tween teleports.
  if (t) {
    if (a.demos !== b.demos || a.p.distanceToSquared(b.p) > 4) return 0
    out.p.lerp(b.p, t)
    out.q.slerp(b.q, t)
    out.v.lerp(b.v, t)
  }
  if (steady) out.p.addScaledVector(out.v, -rewind)
  return t
}

// Discrete state (contacts, fuel, ownership, boosts) belongs to the base
// tick. Only continuous motion is blended towards the adjacent tick.
export function sampleBodies(out, base, adjacent = base, fraction = 0, rewind = 0) {
  for (let i = 0; i < base.cars.length; i++) {
    const d = out.cars[i],
      a = base.cars[i],
      b = adjacent.cars[i]
    const t = pose(d, a, b, fraction, rewind)
    d.settle.copy(a.settle).slerp(b.settle, t)
    d.normal.copy(a.normal)
    if (t && a.normal.dot(b.normal) > 0) d.normal.lerp(b.normal, t).normalize()
    d.travel = lerp(a.travel, b.travel, t)
    d.steeringAngle = lerp(a.steeringAngle, b.steeringAngle, t)
    d.lean = lerp(a.lean, b.lean, t)
    d.leanPitch = lerp(a.leanPitch, b.leanPitch, t)
    d.compression = lerp(a.compression, b.compression, t)
    d.settleLift = lerp(a.settleLift, b.settleLift, t)
    d.rollLoad = lerp(a.rollLoad, b.rollLoad, t)
    d.pitchLoad = lerp(a.pitchLoad, b.pitchLoad, t)
    d.flipAxis.copy(a.flipAxis)
    for (let j = 0; j < 4; j++) d.wheelsWithContact[j] = a.wheelsWithContact[j]
    d.boost = a.boost
    d.boosting = a.boosting
    d.steer = a.steer
    d.demoTime = a.demoTime
    d.demos = a.demos
    d.supersonic = a.supersonic
    d.air = a.air
    d.onGround = a.onGround
    d.flip = a.flip
    d.slide = a.slide
    d.throttle = a.throttle
  }
  pose(out.ball, base.ball, adjacent.ball, fraction, rewind)
  out.ball.owner = base.ball.owner
}

export class FrameInterpolator {
  // A kickoff replaces the ball and all cars. Give the camera and trails
  // fresh identities only there, even when several RAFs share a physics tick.
  reset(match) {
    this.source = match.ball
    this.displayTime = undefined
    this.previous = createBodies(match)
    this.state = {
      ...createBodies(match),
      teamSize: match.teamSize,
      duel: match.duel,
      names: match.names,
      looks: match.looks,
      events: match.events,
      pads: match.pads,
    }
    this.previous.elapsed = match.elapsed
    this.previous.goalTime = match.goalTime
    this.previous.phase = match.phase
  }
  capture(match) {
    if (this.source !== match.ball) return this.reset(match)
    sampleBodies(this.previous, match)
    this.previous.elapsed = match.elapsed
    this.previous.goalTime = match.goalTime
    this.previous.phase = match.phase
  }
  sample(match, alpha, guestDt) {
    if (this.source !== match.ball) this.reset(match)
    const { state, previous } = this
    state.phase = match.phase
    state.scorer = match.scorer
    state.localSlot = match.localSlot
    state.localTeam = match.localTeam
    // A terminal snapshot has no following tick to finish the blend.
    let t = match.phase === 'end' ? 0 : 1 - clamp(alpha, 0, 1)
    let rewind = 0
    state.elapsed = lerp(match.elapsed, previous.elapsed, t)
    // The host sends whole physics ticks. Its fractional display time
    // varies by up to one tick between snapshots. Ease out just that
    // timing error, without ever presenting a future simulation state.
    if (guestDt !== undefined && this.displayTime !== undefined) {
      const error = this.displayTime + guestDt - state.elapsed
      if (Math.abs(error) < 2 * STEP) {
        state.elapsed += clamp(error * Math.exp(-12 * guestDt), -STEP, match.elapsed - state.elapsed)
        const span = match.elapsed - previous.elapsed
        const lag = match.elapsed - state.elapsed
        if (span > 0) t = clamp(lag / span, 0, 1)
        rewind = Math.max(0, lag - span)
      }
    }
    this.displayTime = guestDt === undefined ? undefined : state.elapsed
    sampleBodies(state, match, previous, t, rewind)
    state.goalTime =
      previous.phase === match.phase ? lerp(match.goalTime, previous.goalTime, t) : match.goalTime
    return state
  }
}
