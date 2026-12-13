import { collideCars } from './bumps.js'
import { Vector3 as V, Quaternion, MathUtils } from './math.js'
import { FIELD, STEP, CHASSIS, BALL, UNITS_PER_METRE, KICKOFF, RIDE } from './field.js'
import { rules, serve } from './modes.js'
import { updatePads } from './pads.js'
import { UU } from './rocketPhysics.js'
import { car, drive } from './drive.js'
import { moveBall, touchCars, BALL_CONTACT_MARGIN } from './ball.js'
export * from './field.js'
const { x: X, z: Z, goal: G, bar: H } = FIELD
const { clamp } = MathUtils
const GOAL_DURATION = 2.65
const STRIKER_CELEBRATION = 1.1
const f = new V(),
  v = new V(),
  FORWARD = new V(0, 0, -1),
  UP = new V(0, 1, 0)
function pickups() {
  const pads = []
  function add(x, z, big = false) {
    pads.push({ x, z, big, cool: 0 })
  }
  for (const s of [1, -1]) {
    add(0, s * 39)
    add(0, s * 16)
    for (const a of [-1, 1]) {
      add(a * 44, s * 58, true)
      add(a * 23, s * 58)
      add(a * 14, s * 44)
      add(a * 36, s * 32)
      add(a * 22, s * 21)
      add(a * 8, s * 10)
      add(a * 42, s * 12)
    }
    add(s * 51, 0, true)
    add(s * 24, 0)
  }
  return pads
}

function stepCar(c, input, dt, emit, round) {
  if (c.demoTime > 0) {
    c.demoTime = Math.max(0, c.demoTime - dt)
    if (c.demoTime > 1e-9) return
    const direction = c.team ? -1 : 1
    const slot = (round + c.team + c.demos) % 4
    const x = [-2304, -2688, 2304, 2688][slot]
    const demos = c.demos + 1
    Object.assign(c, car(c.team), { demos })
    c.p.set(x * UU, RIDE, direction * 4608 * UU)
    if (c.team) c.q.setFromAxisAngle(UP, Math.PI)
    emit('respawn', c)
    return
  }
  drive(c, input, dt, emit)
}

function startsRound(input) {
  return input.jump || input.boost || input.throttle || input.steer
}

// Remote drivers control only the same bounded axes and buttons as a
// local gamepad. Never pass a received object on to the physics engine.
const inputAxis = (value) => (Number.isFinite(value) ? clamp(value, -1, 1) : 0)
function driverInput(input) {
  const throttle = inputAxis(input?.throttle)
  return {
    throttle,
    pitch: input?.pitch === undefined ? -throttle : inputAxis(input.pitch),
    steer: inputAxis(input?.steer),
    roll: inputAxis(input?.roll),
    boost: input?.boost === true,
    drift: input?.drift === true,
    jump: input?.jump === true,
    held: input?.held === true,
    freeRoll: input?.freeRoll === true,
  }
}

function bot(c, b, dt, difficulty) {
  const easy = difficulty === 'easy',
    hard = difficulty === 'hard'
  const distance = c.p.distanceTo(b.p)
  const speed = c.v.length()
  // Beginners follow the ball. A stronger rival leads it according to
  // closing speed and takes a more direct route towards the shot.
  const lead = easy ? 0 : hard ? Math.min(1, distance / Math.max(19, speed)) : Math.min(0.78, distance / 35)
  const tx = clamp(b.p.x + b.v.x * lead, -X + 2, X - 2)
  const tz = clamp(b.p.z + b.v.z * lead, -Z + 2, Z - 2)
  const aim = v.set(-tx, 0, Z + 1 - tz).normalize()
  const behind = c.p.z < tz - 1
  const setup = behind ? clamp((distance - 3) * (hard ? 0.25 : 0.35), 0, 4) : Math.min(8, distance + 2)
  let targetX = tx - aim.x * setup
  let targetZ = tz - aim.z * setup
  if (!behind && Math.abs(c.p.x - tx) < 3 && tz > -Z + 6) targetX += (c.p.x > tx ? 1 : -1) * 4.3
  if (tz < -Z + 7) {
    targetZ = tz
    targetX = tx
  }
  const angle = Math.atan2(clamp(targetX, -X + 2, X - 2) - c.p.x, c.p.z - clamp(targetZ, -Z + 1, Z - 1))
  f.copy(FORWARD).applyQuaternion(c.q)
  const diff = angle - Math.atan2(f.x, -f.z)
  const error = Math.atan2(Math.sin(diff), Math.cos(diff))
  const turn = Math.abs(error)
  c.stuckTime = speed < 2 || c.normal.y < 0.85 ? c.stuckTime + dt : 0
  if (c.stuckTime > 0.6 || (Math.abs(c.p.z) > Z + 0.5 && c.reverseTime < -0.8)) {
    c.reverseTime = 0.65
    c.stuckTime = 0
  }
  c.reverseTime -= dt
  const reverse = c.reverseTime > 0
  const jump =
    c.resting > 0.23 ||
    (!easy && distance < (hard ? 8 : 6) && b.p.y > 2.4 && b.p.y < 5.3 && turn < 0.45 && c.onGround)
  return {
    steer: clamp(error * (easy ? 1.4 : hard ? 3 : 2), -1, 1) * (reverse ? -1 : 1),
    throttle: !c.onGround ? 0 : reverse ? -1 : turn > 1.3 && speed > 11 ? -0.4 : easy ? 0.65 : 1,
    drift: turn > 0.89,
    boost:
      !easy &&
      !reverse &&
      turn < (hard ? 0.32 : 0.21) &&
      distance > (hard ? 5 : 12) &&
      speed < 31 &&
      c.boost > 1,
    jump,
    held: true,
  }
}

export class Match {
  constructor(mode = 'match', difficulty = 'normal', duel = false) {
    Object.assign(this, rules(mode, difficulty))
    if (duel && this.mode === 'match') {
      this.duel = true
      this.roundId = 0
    }
    this.score = [0, 0]
    this.shot = 0
    this.overtime = false
    this.events = []
    this.emit = (type, body, force = 0, material) =>
      this.events.push({ type, p: body.p.clone(), team: body.team, force, material })
    this.kickoff()
  }
  kickoff(drill = 0) {
    this.cars = this.training || this.mode === 'striker' ? [car(0)] : [car(0), car(1)]
    if (this.unlimitedBoost) for (const c of this.cars) c.boost = 100
    const rival = this.cars[1]
    if (this.duel) {
      this.roundId++
      rival.p.set(0, RIDE, -KICKOFF)
      rival.q.set(0, 1, 0, 0)
    } else if (rival) {
      // Alternate the opponent's approach to the centre after each point.
      const round = (this.score[0] + this.score[1] + Number(this.overtime)) % 6
      const x = [30, -25, 10, -22, 35, -15][round]
      const z = [46, 40, 49, 36, KICKOFF, 46][round]
      rival.p.set(x, RIDE, -z)
      rival.q.setFromAxisAngle(UP, Math.PI - Math.atan2(x, z))
    }
    this.ball = { p: new V(0, BALL, 0), v: new V(), q: new Quaternion(), spin: new V(), owner: -1 }
    this.drill = this.training ? drill : 0
    if (this.mode === 'striker') {
      this.shotTime = 6
      serve(this.cars[0], this.ball, ++this.shot)
    }
    // Fixed starting states for repeatable free-play exercises. Neither
    // the car nor ball moves until the driver supplies the first input.
    if (this.drill) {
      const car = this.cars[0],
        b = this.ball
      car.p.z = 24
      if (this.drill === 1) {
        car.v.z = b.v.z = -14.4
        b.p.set(0, RIDE + CHASSIS.height / 2 + BALL + 0.01, car.p.z - 0.22)
      } else if (this.drill === 2) {
        b.p.z = -10
        b.v.z = 13.5
        b.spin.x = 6
      } else {
        b.p.z = -18
        b.v.set(0, 14.4, 8)
      }
    }
    this.pads = pickups()
    this.phase = 'ready'
    this.goalTime = 0
    this.elapsed = 0
  }
  advanceChallenge(dt) {
    this.time = Math.max(0, this.time - dt)
    this.shotTime = Math.max(0, this.shotTime - dt)
    if (this.time < 1e-9) {
      this.time = 0
      this.phase = 'end'
      return
    }
    const scored = this.phase === 'goal'
    if (scored ? this.goalTime > GOAL_DURATION - STRIKER_CELEBRATION : this.shotTime > 1e-9) return
    // New identities reset the camera and trails, but only the opening
    // serve waits for input. Keep the HUD clock running between passes.
    const elapsed = this.elapsed
    this.kickoff()
    this.elapsed = elapsed
    this.phase = 'play'
  }
  step(input, dt = STEP, otherInput) {
    if (this.phase === 'end') return
    if (this.duel) {
      input = driverInput(input)
      otherInput = driverInput(otherInput)
    }
    if (this.phase === 'ready') {
      if (!startsRound(input) && !(this.duel && startsRound(otherInput))) return
      this.phase = 'play'
    }
    const [player, rival] = this.cars
    this.elapsed += dt
    const striker = this.mode === 'striker'
    const round = this.score[0] + this.score[1]
    stepCar(player, input, dt, this.emit, round)
    if (rival) {
      let controls = otherInput
      if (!this.duel) {
        controls = bot(rival, this.ball, dt, this.difficulty)
        // A hard bot saves its limited fuel for the faster part of the run.
        const boostDelay = this.difficulty === 'hard' ? (this.unlimitedBoost ? 0 : 0.35) : 0.27
        if (this.elapsed < boostDelay) controls.boost = false
      }
      stepCar(rival, controls, dt, this.emit, round)
      if (!player.demoTime && !rival.demoTime) {
        collideCars(player, rival, this.emit)
        for (const c of this.cars) {
          if (!c.demoTime) continue
          c.v.setScalar(0)
          c.spin.setScalar(0)
          c.boosting = c.supersonic = c.onGround = false
          c.throttle = 0
        }
      }
    }
    if (this.unlimitedBoost) for (const c of this.cars) c.boost = 100
    if (this.phase === 'goal') {
      this.goalTime -= dt
      // Clients can animate the celebration but must wait for the host
      // before resetting the pitch or announcing the final result.
      if (this.predicting) {
        this.goalTime = Math.max(0, this.goalTime)
        return
      }
      if (striker) return this.advanceChallenge(dt)
      if (this.goalTime <= 0) {
        const decided = (this.overtime || this.time <= 0) && this.score[0] !== this.score[1]
        if (this.mode === 'golden' || decided) this.phase = 'end'
        else this.kickoff()
      }
      return
    }
    moveBall(this.ball, dt, this.emit)
    touchCars(this.cars, this.ball, this.emit)
    if (!this.unlimitedBoost) updatePads(this.pads, this.cars, dt, this.emit)
    const p = this.ball.p
    if (Math.abs(p.z) > Z + BALL && Math.abs(p.x) < G && p.y < H) {
      if (this.predicting) return
      if (striker && p.z > 0) {
        this.shotTime = 0
        return this.advanceChallenge(dt)
      }
      this.scorer = p.z < 0 ? 0 : 1
      this.score[this.scorer]++
      this.phase = 'goal'
      this.goalTime = GOAL_DURATION
      this.shotSpeed = Math.round((this.ball.v.length() * 3.6) / UNITS_PER_METRE)
      this.emit('goal', this.ball)
      for (const c of this.cars) {
        if (c.demoTime) continue
        v.subVectors(c.p, p)
        const blast = 22 * Math.exp(-v.length() / 18)
        c.v.addScaledVector(v.normalize(), blast)
        c.v.y += blast * 0.65
        if (blast > 1) c.onGround = false
      }
    } else if (this.mode === 'match' || this.mode === 'rush') {
      this.time = this.overtime ? this.time + dt : Math.max(0, this.time - dt)
      if (!this.predicting && this.time === 0 && p.y <= BALL + BALL_CONTACT_MARGIN) {
        if (this.score[0] !== this.score[1]) this.phase = 'end'
        else {
          this.overtime = true
          this.kickoff()
        }
      }
    }
    if (striker) this.advanceChallenge(dt)
  }
}
