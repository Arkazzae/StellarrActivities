import { collideRoster } from './bumps.js'
import { Vector3 as V, Quaternion, MathUtils } from './math.js'
import { FIELD, STEP, CHASSIS, BALL, UNITS_PER_METRE, RIDE } from './field.js'
import { rules, serve } from './modes.js'
import { updatePads } from './pads.js'
import { fillBots, kickoffCars, respawn } from './teams.js'
import { drive } from './drive.js'
import { moveBall, touchCars, BALL_CONTACT_MARGIN } from './ball.js'
export * from './field.js'
const { z: Z, goal: G, bar: H } = FIELD
const { clamp } = MathUtils
const GOAL_DURATION = 2.65
const STRIKER_CELEBRATION = 1.1
const v = new V()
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

export class Match {
  constructor(mode = 'match', difficulty = 'normal', duel = false, config = {}) {
    Object.assign(this, rules(mode, difficulty, config))
    this.localTeam = 0
    if (duel && this.mode === 'match') {
      this.duel = true
      this.roundId = 0
    }
    this.score = [0, 0]
    this.shot = 0
    this.overtime = false
    this.events = []
    this.emit = (type, body, force = 0, material) =>
      this.events.push({ type, p: body.p.clone(), team: body.team, slot: body.slot, force, material })
    this.kickoff()
  }
  get localSlot() {
    return this._localSlot ?? this.localTeam ?? 0
  }
  set localSlot(slot) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.cars.length) return
    this._localSlot = slot
    this.localTeam = slot % 2
  }
  kickoff(drill = 0) {
    this.cars = kickoffCars(this)
    this.inputs = new Array(this.cars.length)
    this.roles = new Array(this.cars.length)
    if (this.duel) this.roundId++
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
    this.reviewTicks = 0
    this.restartTime = null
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
  finishGoal() {
    const decided = (this.overtime || this.time <= 0) && this.score[0] !== this.score[1]
    if (this.mode === 'golden' || decided) {
      this.phase = 'end'
      return
    }
    this.kickoff()
    // The online room schedules its countdown on the shared SDK clock.
    if (!this.duel && (this.mode === 'match' || this.mode === 'rush')) this.restartTime = 3
  }
  get countdown() {
    if (this.restartTime > 0) return String(Math.ceil(this.restartTime - 1e-9))
    return this.restartTime === 0 && this.phase === 'play' && this.elapsed < 0.65 ? 'START!' : ''
  }
  step(input, dt = STEP, otherInput) {
    if (this.phase === 'end') return
    if (this.reviewTicks) {
      // Clients can seek their playback but only the host ends the break.
      if (this.predicting) this.reviewTicks = Math.max(1, this.reviewTicks - 1)
      else if (--this.reviewTicks === 0) this.finishGoal()
      return
    }
    if (this.restartTime > 0) {
      this.restartTime -= dt
      if (this.restartTime <= 1e-9) {
        this.restartTime = 0
        this.phase = 'play'
      }
      return
    }
    const { inputs, cars } = this
    if (inputs.length !== cars.length) inputs.length = this.roles.length = cars.length
    if (this.duel) {
      // A null seat is deliberately filled by AI. Missing packets are
      // neutral input, never a request to take over someone's car.
      const roster = Array.isArray(input)
      for (let i = 0; i < cars.length; i++) {
        const raw = roster ? input[i] : i === 0 ? input : i === 1 ? otherInput : undefined
        inputs[i] = roster && raw === null ? null : driverInput(raw)
      }
    } else {
      inputs.fill(null)
      inputs[this.localSlot] = input ?? {}
    }
    const bots = inputs.includes(null)
    if (this.phase === 'ready') {
      if (!inputs.some((c) => c && startsRound(c)) && !(this.duel && bots)) return
      this.phase = 'play'
    }
    this.elapsed += dt
    const striker = this.mode === 'striker'
    if (bots) fillBots(this, dt)
    else this.roles.fill(undefined)
    for (const c of cars) {
      if (c.demoTime > 0) {
        c.demoTime = Math.max(0, c.demoTime - dt)
        if (c.demoTime <= 1e-9) respawn(this, c)
      } else {
        drive(c, inputs[c.slot], dt, this.emit)
      }
    }
    if (cars.length > 1) collideRoster(cars, this.emit)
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
        if (this.duel && this.replay?.ticks) {
          this.goalTime = STEP
          this.reviewTicks = this.replay.ticks
        } else this.finishGoal()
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
