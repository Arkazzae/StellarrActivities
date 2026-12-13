import { MathUtils, Vector3 as V, Quaternion } from './math.js'
import { GRAVITY, BALL, CHASSIS, FIELD, INERTIA_BOX, MAX_SPEED, boundary, goalGap } from './field.js'
import { ballSupportsCar } from './suspension.js'
import { ANGULAR_LIMIT, UU, curve } from './rocketPhysics.js'

// Soccar coefficients and the delayed extra impulse are adapted from
// RocketSim c2baacb (MIT), RLConst.h and Sim/Ball/Ball.cpp.
const { clamp } = MathUtils
export const BALL_SPEED_LIMIT = 6000 * UU
// RocketSim's sphere broad phase adds 0.08 Bullet units (4 UU) to the
// radius before deriving the relative contact-breaking threshold.
export const BALL_CONTACT_MARGIN = 0.02 * (BALL + 4 * UU)
const SPIN_LIMIT = 6
const MASS_RATIO = 1 / 6 // Ball mass / car mass
const INVERSE_INERTIA = 2.5 // Solid sphere, expressed in units of mass * radius²
const BALL_DRAG = 0.03
const WORLD_FRICTION = 0.35,
  WORLD_RESTITUTION = 0.6,
  REST_THRESHOLD = 10 * UU // 0.2 Bullet units/s
const CAR_FRICTION = 2
const extraForce = [
  [0, 0.65],
  [500, 0.65],
  [2300, 0.55],
  [4600, 0.3],
]

const { width, height, length } = INERTIA_BOX
// Bullet rounds the edges of a box using a 0.04-unit margin, capped
// at one tenth of the shortest half extent. Its sphere-box threshold
// uses the smaller of the two relative contact-breaking distances.
const edgeRadius = Math.min(2 * UU, CHASSIS.height / 20)
const reach = BALL + edgeRadius
const shellMargin = Math.min(BALL_CONTACT_MARGIN, 0.01 * Math.hypot(width, height, length))
const inverseInertia = new V(
  12 / (height ** 2 + length ** 2),
  12 / (length ** 2 + width ** 2),
  12 / (width ** 2 + height ** 2),
)
const rotation = new Quaternion(),
  chassis = new Quaternion()
const axis = new V(),
  wall = new V(),
  slip = new V(),
  torque = new V()
const lever = new V(),
  local = new V(),
  sample = new V(),
  relative = new V(),
  tangentArm = new V(),
  normalArm = new V(),
  reaction = new V()
const impulse = new V(),
  spinChange = new V(),
  separation = new V(),
  extra = new V(),
  hitDir = new V(),
  forward = new V()

// The extra speed uses the centres and linear velocities, independently
// of the surface normal and the rotational velocity of the bumper. Skip
// the tick following an impulse even on a different face of the same car.
function queueExtra(c, b) {
  const tick = b.tick ?? 0
  if (tick - (c.lastBallImpulse ?? -2) < 2) return
  c.lastBallImpulse = tick
  const speed = Math.min(4600, b.v.distanceTo(c.v) / UU)
  hitDir.copy(sample).applyQuaternion(chassis).addScaledVector(c.normal, c.settleLift)
  hitDir.y *= 0.35
  forward.set(0, 0, -1).applyQuaternion(chassis)
  hitDir.addScaledVector(forward, -0.35 * hitDir.dot(forward)).normalize()
  extra.addScaledVector(hitDir, speed * UU * curve(speed, extraForce))
}

// Solve the contact against an oriented box. Keep the point in local
// space until it has also been checked against the four wheel positions.
function contact(c, b, event, dt) {
  if (c.demoTime > 0) return -1
  chassis.multiplyQuaternions(c.settle, c.q)
  local
    .subVectors(b.p, c.p)
    .addScaledVector(c.normal, -c.settleLift)
    .applyQuaternion(rotation.copy(chassis).invert())
  if (!c.onGround && local.y < -BALL && local.y > -BALL - 0.6 && ballSupportsCar(c, local) && c.jumps > 0) {
    c.jumps = 0
    c.jumpTime = c.flip = c.pitchLock = 0
    c.dodgeTime = Infinity
    event('reset', c)
  }
  const x = width / 2 - edgeRadius,
    y = height / 2 - edgeRadius,
    z = length / 2 - edgeRadius
  relative.subVectors(c.v, b.v).applyQuaternion(rotation)
  // Drive and ball movement have already advanced the centres. Recover
  // their relative position at the start of this tick for the manifold.
  sample.copy(local).addScaledVector(relative, dt)
  lever.set(clamp(sample.x, -x, x), clamp(sample.y, -y, y), clamp(sample.z, -z, z))
  axis.subVectors(sample, lever)
  let distance = axis.length()
  if (distance >= reach + shellMargin) return -1
  if (distance < 1e-6) {
    // A deeply embedded centre exits through the nearest face.
    const dx = x - Math.abs(sample.x),
      dy = y - Math.abs(sample.y),
      dz = z - Math.abs(sample.z)
    distance = -Math.min(dx, dy, dz)
    if (-distance === dy) axis.set(0, Math.sign(sample.y) || 1, 0)
    else if (-distance === dx) axis.set(Math.sign(sample.x) || 1, 0, 0)
    else axis.set(0, 0, Math.sign(sample.z) || 1)
    lever.addScaledVector(axis, -distance)
  } else axis.multiplyScalar(1 / distance)
  lever.addScaledVector(axis, edgeRadius)
  normalArm.crossVectors(lever, axis)
  torque.copy(normalArm).multiply(inverseInertia).multiplyScalar(MASS_RATIO)
  const nn = 1 + MASS_RATIO + normalArm.dot(torque)
  const correction = (0.8 * Math.max(reach - distance, 0)) / nn
  wall.copy(axis).applyQuaternion(chassis)
  separation.addScaledVector(wall, correction)
  c.p.addScaledVector(wall, -MASS_RATIO * correction)
  // Bullet resolves overlap separately from velocities. Only a tenth
  // of the positional correction turns the chassis about the contact.
  const tilt = torque.length()
  if (dt && tilt > 1e-8 && correction > 0) {
    forward.copy(torque).multiplyScalar(1 / tilt)
    c.q.multiply(rotation.setFromAxisAngle(forward, -0.1 * tilt * correction)).normalize()
    rotation.copy(chassis).invert()
  }
  relative.add(torque.crossVectors(c.spin, lever))
  const closing = axis.dot(relative)
  // A ball carried on the roof can still receive the scheduled boost
  // during a light rebound, before it leaves the contact margin.
  queueExtra(c, b)
  if (closing <= 0) return 0

  // Solve the normal and sliding constraints together. Both include the
  // chassis angular response. Only the tangent applies torque to the ball.
  // Restitution against the car is zero, unlike a bounce off the boards.
  slip.copy(b.spin).applyQuaternion(rotation).cross(axis).multiplyScalar(BALL)
  slip.add(relative).addScaledVector(axis, -closing)
  const sliding = slip.length()
  if (sliding > 1e-8) slip.multiplyScalar(1 / sliding)
  else slip.setScalar(0)
  tangentArm.crossVectors(lever, slip)
  torque.copy(normalArm).multiply(inverseInertia).multiplyScalar(MASS_RATIO)
  const nt = tangentArm.dot(torque)
  torque.copy(tangentArm).multiply(inverseInertia).multiplyScalar(MASS_RATIO)
  const tt = 1 + MASS_RATIO + INVERSE_INERTIA + tangentArm.dot(torque)
  let normal = (tt * closing - nt * sliding) / (nn * tt - nt * nt)
  let friction = (sliding - nt * normal) / tt
  if (Math.abs(friction) > CAR_FRICTION * normal) {
    const ratio = Math.sign(friction) * CAR_FRICTION
    normal = closing / (nn + nt * ratio)
    friction = normal * ratio
  }

  reaction.copy(axis).multiplyScalar(normal).addScaledVector(slip, friction)
  torque.crossVectors(lever, reaction).multiply(inverseInertia).multiplyScalar(-MASS_RATIO)
  // Release the fixed ride height so the wheel springs can absorb
  // the linear and angular recoil on the following ticks.
  if (c.onGround) c.sprung = true
  const turn = torque.length()
  if (dt && turn > 1e-8) {
    forward.copy(torque).multiplyScalar(1 / turn)
    c.q.multiply(rotation.setFromAxisAngle(forward, turn * dt)).normalize()
  }
  c.spin.add(torque).clampLength(0, ANGULAR_LIMIT)
  torque.crossVectors(axis, slip).applyQuaternion(chassis)
  spinChange.addScaledVector(torque, (-INVERSE_INERTIA * friction) / BALL)
  reaction.applyQuaternion(chassis)
  impulse.add(reaction)
  // Correct the already integrated motion for the physical impulse
  // only. The extra forward speed takes effect on the next step.
  separation.addScaledVector(reaction, dt)
  c.p.addScaledVector(reaction, -dt * MASS_RATIO)
  c.v.addScaledVector(reaction, -MASS_RATIO).clampLength(0, MAX_SPEED)

  // The audiovisual hit debounce is independent of the physics cooldown.
  if (c.hitDelay > 0 || closing <= 2) return 0
  event('hit', c, normal)
  c.hitDelay = 0.09
  return normal
}

// All cars see the same incoming ball. Sum the impulses before moving it,
// so a contested hit has the same result regardless of the driver order.
export function touchCars(cars, b, event) {
  impulse.setScalar(0)
  separation.setScalar(0)
  spinChange.setScalar(0)
  extra.setScalar(0)
  const dt = b.motionStep ?? 0
  b.motionStep = 0
  let blue = -1,
    orange = -1
  for (const c of cars) {
    const hit = contact(c, b, event, dt)
    if (c.team === 0) blue = Math.max(blue, hit)
    else orange = Math.max(orange, hit)
  }
  if (blue < 0 && orange < 0) return
  if (Math.max(blue, orange) > 0) b.owner = Math.abs(blue - orange) < 1e-6 ? -1 : blue > orange ? 0 : 1
  b.p.add(separation)
  const turn = spinChange.length()
  if (dt && turn > 1e-8) {
    forward.copy(spinChange).multiplyScalar(1 / turn)
    b.q.premultiply(rotation.setFromAxisAngle(forward, turn * dt)).normalize()
  }
  b.spin.add(spinChange)
  b.v.add(impulse)
  resolveBallBoundary(b, event)
  // RocketSim defers this until after the rigid body solver. The extra
  // impulse changes neither the rotation of the ball nor the car's speed.
  b.v.add(extra).clampLength(0, BALL_SPEED_LIMIT)
  b.spin.clampLength(0, SPIN_LIMIT)
}

export function touch(c, b, event) {
  touchCars([c], b, event)
}

// Use the contact point, not the ball centre. A glancing shot can reach
// the frame while its centre is still well inside the opening.
function bounceMaterial(p, normal) {
  if (normal.y === 1) return 'turf'
  const depth = Math.abs(p.z - BALL * normal.z) - FIELD.z
  const lip = 0.52 // Radius of the painted arch in arena.js.
  if (depth < -lip) return 'wall'
  const x = Math.abs(p.x - BALL * normal.x)
  const y = p.y - BALL * normal.y
  const rim = -goalGap(x, y)
  if (depth > lip && rim <= lip) return 'net'
  return Math.abs(rim) <= lip ? 'post' : 'wall'
}

function bounce(b, event, gravityStep) {
  // The target rebound uses the incoming speed after drag, before the
  // current gravity impulse. The constraint also carries the ball's weight.
  const closing = -b.v.dot(wall)
  const impact = closing - gravityStep * wall.y
  const amount = closing + (impact < REST_THRESHOLD ? 0 : WORLD_RESTITUTION * impact)
  if (amount <= 0) return
  // The contact lies at -radius * normal. Friction exchanges linear
  // and angular speed until the contact point rolls without slipping.
  slip.crossVectors(b.spin, wall).multiplyScalar(BALL).sub(b.v)
  slip.addScaledVector(wall, -slip.dot(wall)).multiplyScalar(1 / (1 + INVERSE_INERTIA))
  slip.clampLength(0, WORLD_FRICTION * amount)
  torque.crossVectors(wall, slip).multiplyScalar(-INVERSE_INERTIA / BALL)
  b.v.addScaledVector(wall, amount).add(slip)
  b.spin.add(torque)
  if (impact > 3) event('bounce', b, impact, bounceMaterial(b.p, wall))
}

// A car can push the ball into a second surface after the regular step.
export function resolveBallBoundary(b, event) {
  for (let i = 0; i < 4; i++) {
    const d = boundary(b.p, wall)
    if (d >= BALL) break
    b.p.addScaledVector(wall, BALL - d + 1e-5)
    bounce(b, event, 0)
  }
  b.v.clampLength(0, BALL_SPEED_LIMIT)
  b.spin.clampLength(0, SPIN_LIMIT)
}

const probe = new V()

// A rolling ball may already be touching the floor. Keep the floor out of
// the side-impact query without moving the simulated body.
function distanceAt(b, t, discreteFloor) {
  probe.copy(b.p).addScaledVector(b.v, t)
  if (discreteFloor) probe.y = Math.max(BALL, probe.y)
  return boundary(probe, wall)
}

function rotateBall(b, dt) {
  const speed = b.spin.length()
  if (speed > 1e-5)
    b.q.premultiply(rotation.setFromAxisAngle(axis.copy(b.spin).normalize(), speed * dt)).normalize()
}

// At maximum shot speed the ball travels 0.71 scene units per tick. Resolve
// new board and frame contacts at the crossing, including a second face in
// the net, then carry the rebound through the remainder of this tick.
// Preserve the 120 Hz drop solver on flat turf unless a hard slam would
// embed the ball by more than an eighth of its radius in one step.
function travel(b, dt, event) {
  let remaining = dt
  for (let i = 0; i < 3; i++) {
    const discreteFloor = -b.v.y * remaining <= BALL / 8
    let safe = 0,
      hit = remaining
    if (distanceAt(b, remaining, discreteFloor) >= BALL) {
      // Only a convex lip can be crossed twice in one straight segment.
      // Test the closest approach to the rim even if both endpoints clear it.
      if (Math.abs(Math.abs(b.p.z) - FIELD.z) > BALL + 1 || Math.abs(b.p.x) > FIELD.goal + 1) break
      const rim = goalGap(b.p.x, b.p.y, wall)
      const rate = wall.dot(b.v)
      const depth = Math.abs(b.p.z) - FIELD.z
      const vz = Math.sign(b.p.z) * b.v.z
      const speed2 = rate * rate + vz * vz
      if (speed2 < 1e-8) break
      hit = -(rim * rate + depth * vz) / speed2
      if (hit <= 0 || hit >= remaining) break
      if (distanceAt(b, hit, discreteFloor) >= BALL) break
    }
    // Thirteen subdivisions locate the hit within 0.0001 scene units.
    for (let j = 0; j < 13; j++) {
      const t = (safe + hit) * 0.5
      if (distanceAt(b, t, discreteFloor) < BALL) hit = t
      else safe = t
    }
    distanceAt(b, hit, discreteFloor)
    if (b.v.dot(wall) >= -1e-6) break
    b.p.addScaledVector(b.v, safe)
    rotateBall(b, safe)
    bounce(b, event, 0)
    remaining -= safe
  }
  // A bumper test can reconstruct the final straight segment from b.v.
  b.motionStep = remaining
  b.p.addScaledVector(b.v, remaining)
  rotateBall(b, remaining)
}

export function moveBall(b, dt, event) {
  b.tick = (b.tick ?? 0) + 1
  b.v.multiplyScalar((1 - BALL_DRAG) ** dt)
  b.v.y -= GRAVITY * dt
  // Evaluate the contact at the start of the step. The split impulse
  // corrects 80% of any overlap without adding rebound speed.
  const gap = boundary(b.p, wall) - BALL
  if (gap < BALL_CONTACT_MARGIN) {
    if (gap < 0) {
      // Restoring a saved position can place the ball deeper than a full
      // step of travel inside a post. Clear that overlap immediately.
      const correction = -gap > BALL_SPEED_LIMIT * dt ? 1 : 0.8
      b.p.addScaledVector(wall, -correction * gap)
    }
    bounce(b, event, GRAVITY * dt)
  }
  travel(b, dt, event)
  b.v.clampLength(0, BALL_SPEED_LIMIT)
  b.spin.clampLength(0, SPIN_LIMIT)
}
