import { Vector3, MathUtils, Matrix4, Quaternion } from './math.js'
import { FIELD, MAX_SPEED, boundary, goalGap } from './game.js'

const { clamp, damp, lerp, smoothstep } = MathUtils
const up = new Vector3(0, 1, 0)
const wrap = (radians) => Math.atan2(Math.sin(radians), Math.cos(radians))

// A critically damped angular spring. The unwrapped angle preserves the
// direction of travel when a high ball crosses directly over the roof.
class TrackingAngle {
  value = 0
  velocity = 0
  snap(target = 0) {
    this.value = target
    this.velocity = 0
  }
  follow(target, rate, limit, dt, acceleration = 0) {
    if (acceleration && dt > 1 / 30) {
      this.follow(target, rate, limit, dt * 0.5, acceleration)
      return this.follow(target, rate, limit, dt * 0.5, acceleration)
    }
    let delta = wrap(target - this.value)
    if (Math.abs(delta) > 2.94 && Math.abs(this.velocity) > 1 && delta * this.velocity < 0)
      delta -= Math.sign(delta) * Math.PI * 2
    const e = Math.exp(-rate * dt)
    const b = this.velocity - delta * rate
    const step = delta * (1 - e) + b * dt * e
    if (acceleration) {
      // Limit changes in angular velocity too. Without braking distance a
      // capped spring can overshoot, then whip back towards the same target.
      const speed = Math.min(limit, Math.sqrt(1.7 * acceleration * Math.abs(delta)))
      const wanted = clamp((this.velocity - rate * b * dt) * e, -speed, speed)
      const change = clamp(wanted - this.velocity, -acceleration * dt, acceleration * dt)
      this.value += dt * (this.velocity + change * 0.5)
      this.velocity += change
      return this.value
    }
    this.velocity = clamp((this.velocity - rate * b * dt) * e, -limit, limit)
    this.value += clamp(step, -limit * dt, limit * dt)
    return this.value
  }
}

const wallAim = 0.48
const wall = new Vector3()
function clampToField(p, car) {
  const margin = 0.24
  const side = FIELD.x - FIELD.corner,
    end = FIELD.z - FIELD.corner
  // Retract smoothly on either side of the posts. Once the car has entered
  // the net, constrain the camera to the inside of the pocket instead.
  const room = goalGap(p.x, p.y)
  const opening = smoothstep(goalGap(car.x, car.y), -0.4, 0.3)
  const pocket = opening * smoothstep(Math.abs(car.z), FIELD.z - 4.8, FIELD.z + 0.3)
  const entry = Math.max(smoothstep(room, margin, 6), pocket)
  const constrain = pocket * smoothstep(Math.abs(p.z), FIELD.z - 1, FIELD.z)
  p.x = lerp(p.x, clamp(p.x, margin - FIELD.goal, FIELD.goal - margin), constrain)
  p.y = lerp(p.y, Math.min(p.y, FIELD.bar - margin), constrain)
  const z = FIELD.z - margin
  if (Math.abs(p.z) > z) p.z = Math.sign(p.z) * (z + entry * Math.min(FIELD.depth, Math.abs(p.z) - z))
  p.x = clamp(p.x, margin - FIELD.x, FIELD.x - margin)
  const dx = Math.abs(p.x) - side,
    dz = Math.abs(p.z) - end
  if (dx > 0 && dz > 0) {
    const k = Math.min(1, (FIELD.corner - margin) / Math.hypot(dx, dz))
    p.x = Math.sign(p.x) * (side + dx * k)
    p.z = Math.sign(p.z) * (end + dz * k)
  }
  p.y = clamp(p.y, 0.23, FIELD.height - 0.25)
  const gap = boundary(p, wall)
  if (gap < 0.2) p.addScaledVector(wall, 0.2 - gap)
}

export class ChaseRig {
  yaw = new TrackingAngle()
  pitch = new TrackingAngle()
  rearTime = 0
  speed = 0
  shake = 0
  lift = 0
  compression = 0
  zoom = 0
  shoulder = 0
  wallTrack = 0
  boards = 0
  tangent = 0
  rise = 0
  wallSide = 0
  pullback = 0
  wallYaw = new TrackingAngle()
  goalEye = new Vector3()
  aim = new TrackingAngle()
  look = new TrackingAngle()
  lag = new Vector3()
  forward = new Vector3()
  focus = new Vector3()
  eye = new Vector3()
  boom = new Vector3()
  offset = new Vector3()
  goalView = new Quaternion()
  goalMatrix = new Matrix4()
  constructor(camera) {
    this.camera = camera
  }

  ballHeading(car, ball, flat, height, tempo) {
    const focus = this.focus
    let heading = this.yaw.value
    // Predict closest approach only for passing balls. Leading a low shot
    // directly into the bumper would turn the camera before the hit.
    const vx = ball.v.x - car.v.x
    const vz = ball.v.z - car.v.z
    const rate = Math.hypot(vx, vz)
    const miss = Math.abs(focus.x * vz - focus.z * vx) / Math.max(0.01, rate)
    const over = smoothstep(height, 2.7, 5)
    const flyby = smoothstep(miss, 1.8, 3.1)
    // When the ball grazes the roof its horizontal bearing is undefined.
    // Latch the last useful heading until it clears the car, unless an
    // incoming lob has a stable trajectory we can turn into ahead of time.
    const radius = clamp(1.8 + height * 0.05, 1.6, 3.2)
    const passing = smoothstep(rate, 8, 17) * Math.max(over, flyby)
    this.holdBearing = flat < radius * (this.holdBearing ? 1.4 : 1)
    if (!this.holdBearing || passing > 0.6) {
      const approach = -(focus.x * vx + focus.z * vz) / Math.max(1, rate * rate)
      const imminent = smoothstep(approach, -0.36, 0) * (1 - smoothstep(approach, 0.97, 1.42))
      const lead =
        (0.21 + 0.32 * over * (1 - smoothstep(miss, 1, 7)) + 0.58 * (1 - tempo)) * passing * imminent
      const x = focus.x + vx * lead,
        z = focus.z + vz * lead
      const reach = Math.hypot(x, z)
      const turn = wrap(Math.atan2(x, -z) - heading)
      const strength = smoothstep(reach, 0.4, 1.8) * smoothstep(Math.abs(turn), 0.002, 0.026)
      heading += turn * strength
    }

    return heading
  }

  avoidWall(car, ball, yaw, room, dt) {
    // When the car backs towards a wall the camera can be squeezed into
    // a vertical dive. Slide along the wall before the boom hits it. Latch
    // the side for the whole turn, favouring the inside near a post.
    const outward = Math.atan2(-wall.x, wall.z)
    const facing = wrap(yaw - outward)
    const approach = Math.max(0, -car.v.dot(wall))
    const weight = wall.y ? 0 : 1 - smoothstep(room, 0.75, 6 + 0.48 * approach)
    if (weight < 0.01 || Math.abs(facing) < 1.3) this.wallSide = 0
    if (!this.wallSide && weight > 0.01) {
      const predicted = Math.atan2(
        ball.p.x - car.p.x - (car.v.x - ball.v.x) * 0.68,
        car.p.z - ball.p.z + (car.v.z - ball.v.z) * 0.68,
      )
      this.wallSide = Math.sign(Math.abs(facing) > 2.67 ? wrap(predicted - outward) : facing) || 1
      if (
        Math.abs(car.p.z) > FIELD.z - 23 &&
        Math.abs(car.p.x) < FIELD.goal + 11 &&
        Math.abs(car.p.x) > FIELD.goal - 6
      )
        this.wallSide = -Math.sign(car.p.x * car.p.z)
    }
    const bend =
      this.wallSide * Math.max(0, Math.PI / 2 - this.wallSide * wrap(outward + this.wallSide * Math.PI - yaw))
    return this.wallYaw.follow(clamp(bend, -2.35, 2.35) * weight, 21, 4.8, dt, 28)
  }

  update(match, dt, ballCam, rear = false, comfort = true, pace = 0.85) {
    const { camera, eye, offset, focus, forward } = this
    const local = match.localSlot ?? match.localTeam ?? 0
    const car = match.cars[local],
      ball = match.ball.p
    const tracking = ballCam && !rear
    // A quick tap of rear view must not carry a nine-radian-per-second
    // orbit into the slower tracking spring. Keep its manual return fast.
    this.rearTime = rear ? 0.58 : Math.max(0, this.rearTime - dt)
    const calm = comfort && !this.rearTime
    const tempo = calm && tracking ? clamp(pace, 0.6, 1) : 1
    forward.set(0, 0, -1).applyQuaternion(car.q)
    focus.subVectors(ball, car.p)
    if (match.phase !== 'replay' && (this.lastCar !== car || this.demos !== car.demos)) {
      // Start on the correct side immediately, including diagonal kickoffs
      // and the orange car's half-turn after a demolition.
      const direction = tracking && Math.hypot(focus.x, focus.z) > 1 ? focus : forward
      if (!tracking && Math.hypot(forward.x, forward.z) < 0.1) forward.set(0, 0, car.team ? 1 : -1)
      this.yaw.snap(Math.atan2(direction.x, -direction.z) + (rear ? Math.PI : 0))
      this.pitch.snap()
      this.lag.setScalar(0)
      this.boom.setScalar(0)
      this.speed = this.shake = this.lift = this.zoom = this.shoulder = this.compression = 0
      this.boards = this.wallTrack = this.tangent = this.rise = 0
      this.inGoal = this.holdBearing = false
      if (!rear) this.rearTime = 0
      this.wallSide = this.pullback = 0
      this.wallYaw.snap()
      this.aim.snap()
      this.look.snap(-0.09)
    }
    this.lastCar = car
    this.demos = car.demos
    const flat = Math.hypot(focus.x, focus.z)
    const height = focus.y
    // At dribble range the car and ball fit together in the normal
    // chase view. A steep orbit here would hide the bonnet behind the ball.
    const close = tracking ? (1 - smoothstep(flat, 2.4, 6)) * (1 - smoothstep(Math.abs(height), 2.1, 5)) : 0
    const speed = car.v.length()
    const power = smoothstep(speed, 6, MAX_SPEED)
    this.speed = damp(this.speed, power + (car.boosting ? 0.09 : 0), 4.7, dt)
    if ((!tracking || !calm) && this.wallYaw.value) {
      // Transfer the wall offset without changing either the eye or its heading on a camera switch.
      this.yaw.value -= this.wallYaw.value
      this.aim.value += this.wallYaw.value * (1 - wallAim)
      this.wallYaw.snap()
      this.wallSide = 0
    }
    let heading = this.yaw.value
    if (tracking && comfort) {
      heading = this.ballHeading(car, match.ball, flat, height, tempo)
    } else if (tracking) {
      // Anticipate a high crossing so most of the orbit happens while the
      // ball is above the roof. Never anticipate contact on a low shot.
      const lead = 0.18 * smoothstep(height, 3, 11)
      focus.addScaledVector(match.ball.v, lead).addScaledVector(car.v, -lead)
      const reach = Math.hypot(focus.x, focus.z)
      // Do not orbit around the roof when a carried ball drifts a few
      // centimetres behind the centre of the car.
      const carrying = height > 0.8 && height < 2.8
      if (reach > Math.max(carrying ? 1.15 : 0.36, Math.abs(height) * 0.046)) {
        const facing = Math.atan2(focus.x, -focus.z)
        heading += wrap(facing - heading) * smoothstep(reach, 0.2, Math.max(1.1, Math.abs(height) * 0.16))
      }
    } else if (car.flip <= 0) {
      // A stunt can turn the nose through vertical twice in a fraction of a
      // second. While airborne, only follow the component that steers the car.
      const level = Math.hypot(forward.x, forward.z)
      const facing = Math.atan2(forward.x, -forward.z) + (rear ? Math.PI : 0)
      let turn = wrap(facing - heading)
      if (!car.onGround && !rear) {
        const roof = 1 - 2 * (car.q.x ** 2 + car.q.z ** 2)
        const reversing = smoothstep(Math.abs(turn), 1.55, 2.85) * (1 - smoothstep(roof, -0.15, 0.1))
        turn *= 1 - reversing
      }
      heading += turn * smoothstep(level, 0.12, 0.62)
    }
    // On the curved approach to a wall the line through a nearby ball
    // can point straight through the boards. Swing the boom along the
    // tangent before it hits the wall, then open out into the aerial.
    focus.set(car.p.x, FIELD.height / 2, car.p.z)
    const room = boundary(focus, wall)
    // Ease out even if all tyres let go in a single tick. Aerial inputs
    // and rear view remain available throughout the transition.
    const nearWall = (1 - smoothstep(room, 2, 9)) * (0.32 + 0.68 * smoothstep(car.p.y, 0.6, 3.2))
    this.boards = damp(this.boards, nearWall, nearWall > this.boards ? 24 : 4, dt)
    const board = rear ? 0 : this.boards
    // At the ceiling the straight boom can be trapped between both
    // walls. Start turning along the corner before the arm folds under.
    const side = FIELD.x - FIELD.corner
    const end = FIELD.z - FIELD.corner
    const highCorner =
      smoothstep(car.p.y, FIELD.height - 10, FIELD.height - 4) *
      smoothstep(Math.abs(car.p.x), side - 10, side) *
      smoothstep(Math.abs(car.p.z), end - 10, end)
    const alongWall =
      tracking && !wall.y
        ? (1 - smoothstep(room, 2.2, 9)) *
          smoothstep(car.p.y + Math.max(0, height), 1.8, 4.2) *
          Math.max(1 - smoothstep(flat, 2.4, 8.5), comfort ? 0 : 0.68 * highCorner)
        : 0
    this.wallTrack = damp(this.wallTrack, alongWall, alongWall > this.wallTrack ? 19 : 6, dt)
    if (this.wallTrack > 0.001 && !wall.y && tracking) {
      const outward = Math.atan2(-wall.x, wall.z)
      const turn = wrap(heading - outward)
      if (!this.tangent || Math.abs(turn) < 0.95)
        this.tangent = Math.sign(turn) || Math.sign(wrap(this.yaw.value - outward)) || 1
      const maxTurn = Math.acos(clamp(-(room - 0.34) / 5.2, -1, 1))
      const tangent = outward + this.tangent * maxTurn
      if (Math.abs(turn) > maxTurn) heading += wrap(tangent - heading) * this.wallTrack
    } else this.tangent = 0
    if (!tracking && board > 0.01 && !wall.y) {
      // If the nose passes through vertical, both paths to the opposite
      // heading are equally short. Swing the boom over the field, away
      // from the boards, until the car has cleared the wall.
      const outward = Math.atan2(-wall.x, wall.z)
      const now = wrap(this.yaw.value - outward)
      const next = wrap(heading - outward)
      const arc = next - now
      if (Math.abs(arc) >= Math.PI - 0.001 && Math.abs(arc) < Math.PI * 1.25 && room < 2)
        heading = this.yaw.value + Math.sign(arc) * 2.85
    }
    const turnRate = lerp(tracking ? 17 : car.onGround ? 22 : 12, 12, board)
    const yawLimit = lerp(rear ? 9 : tracking ? 7.5 : 6, 3.5, board)
    const yaw = calm
      ? this.yaw.follow(
          heading,
          tracking ? 12 * tempo : 16,
          lerp(tracking ? 3.6 : 4.7, 3.15, board) * tempo,
          dt,
          tracking ? 18 * tempo : 28,
        )
      : this.yaw.follow(heading, turnRate, yawLimit, dt)
    const orbitYaw = calm && tracking ? yaw - this.avoidWall(car, match.ball, yaw, room, dt) : yaw
    const climb = Math.atan2(car.v.y, Math.hypot(car.v.x, car.v.z) + 2.5)
    const elevation = tracking
      ? Math.atan2(height, flat)
      : climb * smoothstep(speed, 3, 14) * (rear ? -0.46 : 0.46)
    const orbit = 1 - Math.max(close * 0.96, this.wallTrack * 0.72)
    const tiltTempo = lerp(1, tempo, 0.55 * (1 - board))
    const tilt = this.pitch.follow(
      clamp(elevation * orbit - 0.047, -1.23, 1.37),
      12.8 * tiltTempo,
      calm ? 2.9 * tiltTempo : 4.35,
      dt,
      calm ? 19 * tiltTempo : 0,
    )
    const narrow = Math.max(0, 1.42 - camera.aspect)
    // A fixed lens needs a little more distance to contain a high ball
    // and the car together. On the ground keep the arm above the turf.
    const extension = tracking ? 2.58 * smoothstep(height, 7, 17) * smoothstep(elevation, 0.42, 1.1) : 0
    this.pullback = damp(this.pullback, extension, 8.5, dt)
    const distance = (4.76 + (comfort ? this.pullback : this.speed * 0.26)) * (1 + narrow * 0.47)
    const steep = smoothstep(Math.abs(tilt), 0.29, 1.26)
    const incline = comfort
      ? Math.max(-Math.atan2(car.p.y - 0.26, distance), 0.456 - 0.79 * tilt)
      : 0.456 - 0.79 * tilt - 0.055 * this.speed
    const arm = distance * Math.cos(incline)
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    offset.set(-Math.sin(orbitYaw) * arm, Math.sin(incline) * distance, Math.cos(orbitYaw) * arm)
    // Let the player rise in frame on launch. Easing back from the lag on
    // touchdown keeps the lens moving through the suspension compression.
    this.lag.lerp(car.v, 1 - Math.exp(-dt * 10))
    this.lift = damp(this.lift, clamp(-this.lag.y * 0.048, -0.58, 0.48), 15, dt)
    eye
      .copy(car.p)
      .add(offset)
      .addScaledVector(this.lag, comfort ? -0.0025 : -0.009)
    // A soft dip from suspension travel, not a random rotation on touchdown.
    this.compression = damp(this.compression, car.compression, 26, dt)
    eye.y += this.lift + (comfort ? 0 : (car.settleLift * 0.82 - this.compression * 1.14) * car.normal.y)
    if (calm && tracking) {
      // Reserve headroom while crossing the bar; the roof otherwise
      // releases the boom in a single frame on the way out of the goal.
      const gate =
        smoothstep(Math.abs(car.p.z), FIELD.z - 6, FIELD.z - 0.8) *
        (1 - smoothstep(Math.abs(car.p.x), FIELD.goal, FIELD.goal + 5)) *
        (1 - smoothstep(car.p.y, FIELD.bar - 0.2, FIELD.bar + 2))
      eye.y = lerp(eye.y, Math.min(eye.y, Math.max(car.p.y, FIELD.bar - 0.35)), gate)
      const outside =
        (1 - smoothstep(Math.abs(car.p.z), FIELD.z - 0.65, FIELD.z + 0.15)) *
        (1 - smoothstep(Math.abs(car.v.z), 2, 8))
      eye.z = lerp(
        eye.z,
        clamp(eye.z, 1.1 - FIELD.z, FIELD.z - 1.1),
        gate * outside * smoothstep(Math.abs(eye.x), FIELD.goal - 2.5, FIELD.goal + 1.5),
      )
    }
    clampToField(eye, car.p)
    const blocked = 1 - smoothstep(eye.distanceTo(car.p), distance * 0.44, distance * 0.97)
    if (blocked > 0) {
      eye.y += blocked * distance * 0.45
      clampToField(eye, car.p)
    }
    // When the ceiling and the back wall both shorten the boom, slide along
    // the seam. Latch the side to prevent alternating shoulders at the apex.
    const ceiling = smoothstep(car.p.y, FIELD.height - 11, FIELD.height - 4.8)
    const short = Math.max(ceiling * blocked, 1 - smoothstep(eye.distanceTo(car.p), 1.65, 3.55))
    if (short > 0) {
      const across = (eye.x - car.p.x) * cos + (eye.z - car.p.z) * sin
      if (!this.shoulder) this.shoulder = across < 0 ? -1 : 1
      eye.x += cos * this.shoulder * short * 3.25
      eye.z += sin * this.shoulder * short * 3.25
      clampToField(eye, car.p)
    } else this.shoulder = 0
    if (calm && this.boom.lengthSq() > 0) {
      const delta = eye.y - car.p.y - this.boom.y
      eye.y += clamp(delta, -8.5 * dt, 6.4 * dt) - delta
      clampToField(eye, car.p)
    }
    // A post can cut several units from the arm in one tick. Rate-limit
    // only its motion relative to the chassis, then keep the lens clear
    // of the surface as the car slides across the face of the goal.
    const goalZone = smoothstep(Math.abs(car.p.z), FIELD.z - 12, FIELD.z - 5)
    if (this.boom.lengthSq() > 0) {
      offset.subVectors(eye, car.p).sub(this.boom)
      const rim = goalZone * (1 - smoothstep(Math.abs(car.p.x), FIELD.goal + 3, FIELD.goal + 11))
      const step = dt * (56 - 32 * rim)
      if (offset.lengthSq() > step * step) {
        eye.copy(car.p).add(this.boom).add(offset.setLength(step))
        const gap = boundary(eye, wall)
        if (gap < 0.2) eye.addScaledVector(wall, 0.2 - gap)
      }
    }
    this.boom.subVectors(eye, car.p)
    camera.position.copy(eye)
    // Measure the car in the camera's horizontal basis. The positive depth
    // regularizer removes the atan2 branch cut when the boom is vertical.
    const dx = car.p.x - eye.x,
      dz = car.p.z - eye.z
    const lateral = dx * cos + dz * sin
    const longitudinal = dx * sin - dz * cos
    const correction = Math.atan2(lateral, calm && tracking ? longitudinal : Math.max(0.55, longitudinal))
    // Split the yaw between the two targets, favouring the car when the
    // rounded ceiling has pushed the end of the boom around a corner.
    const skew = wrap(correction + this.wallYaw.value)
    const pinched = 0.4 * ceiling + 0.6 * highCorner
    const carBias =
      0.185 * smoothstep(Math.abs(skew - this.wallYaw.value), 2.04 - pinched * 0.5, 2.28 - pinched * 0.24)
    const yawCorrection =
      calm && tracking
        ? -this.wallYaw.value * wallAim +
          this.aim.follow(skew * wallAim + (skew - this.wallYaw.value) * carBias, 26, 3.8, dt, 32)
        : this.aim.follow(correction * (0.25 + 0.39 * blocked), 38, 4.6 - board * 2.45, dt, calm ? 24 : 0)
    const headingView = yaw + yawCorrection
    const viewX = Math.sin(headingView),
      viewZ = -Math.cos(headingView)
    const playerAngle = Math.atan2(car.p.y - eye.y, Math.max(0.01, dx * viewX + dz * viewZ))
    const depth = (ball.x - eye.x) * viewX + (ball.z - eye.z) * viewZ
    const ballAngle = Math.atan2(ball.y - eye.y, Math.max(0.05, depth))
    const baseFov = 75.5 + (comfort ? 0 : this.speed * 5.65) + narrow * 13
    // A low jump needs a piece of turf under the wheels to read its
    // height. Keep the shadow in frame, then hand off to aerial tracking.
    const rise = car.onGround ? 0 : smoothstep(car.p.y, 0.6, 2.3) * (1 - smoothstep(car.p.y, 3.6, 7.6))
    this.rise = damp(this.rise, rise * (1 - this.wallTrack), 13, dt)
    const framing = 0.52 - (calm ? 0.07 : 0.18) * this.rise - 0.14 * smoothstep(blocked, 0, 0.33)
    const normalAngle = playerAngle + Math.atan(framing * Math.tan((baseFov * Math.PI) / 360)) + 0.024 * tilt
    const middle = lerp(playerAngle, ballAngle, 0.478)
    let look = normalAngle
    let widening = 0
    if (tracking) {
      const high = smoothstep(height, 2.1, 9.5) * smoothstep(elevation, 0.43, 1.22)
      // Split the constrained vertical view during a lob, a dive or a run
      // along the boards. Blend back to the usual bumper framing on exit.
      const edge = smoothstep(depth, 0.3, 5) * smoothstep(Math.abs(ballAngle - normalAngle), 0.44, 0.78)
      const split = Math.max(steep, high * (1 - close), blocked, edge)
      look = lerp(look, middle, split)
      widening = (high * 12 + blocked * 14 + edge * 6) * (1 - 0.65 * this.wallTrack)
    } else {
      look = lerp(look, playerAngle + 0.61, blocked)
    }
    const zoomTarget = comfort
      ? 0
      : damp(this.zoom, Math.min(32, steep * 11 + widening + blocked * 7), 17, dt)
    this.zoom += clamp(zoomTarget - this.zoom, -68 * dt, 104 * dt)
    camera.fov = baseFov + this.zoom
    if (tracking) {
      // Keep space above the bonnet for the ball without moving the
      // car up to the middle of the view as the lens widens.
      const side = (1 - smoothstep(room, 1, 12)) * smoothstep(car.p.y, 3.8, 8)
      const halfWindow = Math.tan((camera.fov * Math.PI) / 360)
      const target = playerAngle + Math.atan((0.4 + this.wallTrack * 0.08) * halfWindow)
      const margin = Math.atan(0.78 * halfWindow)
      look = lerp(look, clamp(target, ballAngle - margin, ballAngle + margin), Math.max(side, this.wallTrack))
    }
    // Begin tilting before a fast reverse approach reaches the net.
    if (tracking && car.p.y < 5 && goalZone > 0) {
      const reverse = smoothstep(-(car.v.x * viewX + car.v.z * viewZ), 14, MAX_SPEED)
      const gap = boundary(offset.copy(eye).addScaledVector(car.v, 0.085), wall)
      look -= 0.21 * reverse * goalZone * (1 - smoothstep(car.p.y, 2, 5)) * (1 - smoothstep(gap, -0.6, 1.7))
    }
    if (calm && tracking && depth > 1) {
      const margin = Math.atan(0.86 * Math.tan((camera.fov * Math.PI) / 360))
      if (Math.abs(ballAngle - playerAngle) > margin * 2) look = (ballAngle + playerAngle) * 0.5
      else
        look = clamp(
          look,
          Math.max(ballAngle, playerAngle) - margin,
          Math.min(ballAngle, playerAngle) + margin,
        )
    }
    camera.rotation.set(
      this.look.follow(
        clamp(look, -1.52, 1.52),
        calm ? 21 * tiltTempo : 49,
        calm ? 2.45 * tiltTempo : 6 - board * 2.35,
        dt,
        calm ? 17 * tiltTempo : 0,
      ),
      -headingView,
      0,
      'YXZ',
    )
    if (match.phase === 'goal' && comfort) {
      // Keep the scoring shot instead of flying across the arena.
      if (!this.inGoal) {
        this.goalEye.copy(camera.position)
        this.goalView.copy(camera.quaternion)
      }
      camera.position.copy(this.goalEye)
      camera.quaternion.copy(this.goalView)
    } else if (match.phase === 'goal') {
      const age = 2.65 - match.goalTime
      const k = smoothstep(age, 0, 0.68)
      focus.set(0, FIELD.bar * 0.42, Math.sign(ball.z) * FIELD.z)
      const perch = offset.set(
        (ball.x > 0 ? -1 : 1) * (8 + age * 2.9),
        8 + age * 2.6,
        Math.sign(ball.z) * (FIELD.z - 23 - age * 3.1),
      )
      this.goalView.setFromRotationMatrix(this.goalMatrix.lookAt(perch, focus, up))
      camera.position.lerp(perch, k)
      camera.quaternion.slerp(this.goalView, k)
      camera.fov = lerp(camera.fov, 58, k)
    }
    this.inGoal = match.phase === 'goal' && comfort
    if (match.phase === 'replay') {
      const { side, progress } = match
      const end = match.scorer ? 1 : -1
      const px = clamp(ball.x * 0.67 + side * (15 - 6 * progress), -FIELD.x + 6, FIELD.x - 6)
      const pz = clamp(ball.z * 0.94 - end * (8 + progress * 4), -FIELD.z + 7, FIELD.z - 7)
      camera.position.set(px, Math.min(FIELD.height - 4, ball.y * 0.74 + 4 + progress * 3.5), pz)
      camera.lookAt(ball.x, ball.y * 0.93, ball.z)
      camera.fov = 54
    }
    if (comfort) this.shake = 0
    else
      for (const ev of match.events) {
        if (ev.type === 'goal') this.shake = 0.24
        if ((ev.type === 'bump' || ev.type === 'hit') && (ev.slot ?? ev.team) === local)
          this.shake = Math.min(0.076, ev.force * 0.0017)
      }
    if (this.shake > 0.0001) {
      camera.position.y += this.shake * Math.sin(match.elapsed * 65)
      camera.position.x += this.shake * 0.62 * Math.cos(match.elapsed * 52)
      this.shake *= Math.exp(-dt * 13)
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
}
