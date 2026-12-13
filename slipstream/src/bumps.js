// Adapted from RocketSim c2baacb (MIT), Arena::_BtCallback_OnCarCarCollision
// and RLConst.h. See public/licenses/RocketSim.txt.
import { MathUtils, Quaternion, Vector3 as V } from './math.js'
import { CHASSIS, MAX_SPEED, INERTIA_BOX } from './field.js'
import { ANGULAR_LIMIT, UU, curve } from './rocketPhysics.js'

const ground = [
  [0, 5 / 6],
  [1400, 1100],
  [2200, 1530],
]
const air = [
  [0, 5 / 6],
  [1400, 1390],
  [2200, 1945],
]
const upward = [
  [0, 2 / 6],
  [1400, 278],
  [2200, 417],
]
const FRICTION = 0.09,
  RESTITUTION = 0.1
const { width, height, length } = CHASSIS
const half = [width / 2, height / 2, length / 2]
const diagonal = Math.hypot(width, height, length)
// Our origin is the centre of the shell. Preserve the fraction of the
// front overhang that qualifies as a bumper, accounting for the reference
// car's 13.8757 UU forward offset relative to its centre of mass.
const bumper = half[2] * ((64.5 - 13.8757) / (120.507 / 2))
const inverseInertia = new V(
  12 / (INERTIA_BOX.height ** 2 + INERTIA_BOX.length ** 2),
  12 / (INERTIA_BOX.length ** 2 + INERTIA_BOX.width ** 2),
  12 / (INERTIA_BOX.width ** 2 + INERTIA_BOX.height ** 2),
)

function frame() {
  return {
    centre: new V(),
    q: new Quaternion(),
    axes: [new V(), new V(), new V()],
    arm: new V(),
    velocity: new V(),
    bonus: new V(),
  }
}
const first = frame(),
  second = frame()
const delta = new V(),
  normal = new V(),
  axis = new V(),
  tangent = new V(),
  impulse = new V(),
  torque = new V(),
  travel = new V()
const inverse = new Quaternion()
const up = new V(0, 1, 0)
let depth

function pose(body, car) {
  body.centre.copy(car.p).addScaledVector(car.normal, car.settleLift)
  body.q.multiplyQuaternions(car.settle, car.q)
  body.axes[0].set(1, 0, 0).applyQuaternion(body.q)
  body.axes[1].set(0, 1, 0).applyQuaternion(body.q)
  body.axes[2].set(0, 0, 1).applyQuaternion(body.q)
  body.bonus.setScalar(0)
}

function extent(body, n) {
  let r = 0
  for (let i = 0; i < 3; i++) r += Math.abs(body.axes[i].dot(n)) * half[i]
  return r
}

// Separate on the shallowest of the six face normals and nine edge
// crosses. A long airborne car can pass directly over another car.
function overlaps(n) {
  const d = n.dot(delta)
  const overlap = extent(first, n) + extent(second, n) - Math.abs(d)
  if (overlap <= 0) return false
  if (overlap < depth - 1e-8) {
    depth = overlap
    normal.copy(n).multiplyScalar(d < 0 ? -1 : 1)
  }
  return true
}

function contactPoint(body, car, sign) {
  body.arm.setScalar(0)
  for (let i = 0; i < 3; i++) {
    const n = body.axes[i]
    const facing = n.dot(normal)
    // Choose the centre of a shared face instead of an arbitrary corner.
    const d =
      Math.abs(facing) > 1e-4
        ? Math.sign(facing) * half[i]
        : MathUtils.clamp(0.5 * n.dot(delta), -half[i], half[i])
    body.arm.addScaledVector(n, d * sign)
  }
  body.velocity.copy(car.spin).applyQuaternion(body.q).cross(body.arm).add(car.v)
}

// Both tests run on the incoming states. Only the extra bump has a
// cooldown. A second touch must still keep the two chassis apart.
function bump(car, victim, body, other, sign, event) {
  if (car.bumpCooldown > 1e-8 || -body.arm.dot(body.axes[2]) <= bumper) return 0
  const speed = sign * car.v.dot(delta)
  if (speed <= 0) return 0
  travel.copy(car.v).normalize()
  if (speed <= victim.v.dot(travel)) return 0
  car.bumpCooldown = 0.25
  if (car.supersonic && car.team !== victim.team) {
    victim.demoTime = 3
    event('demo', victim, speed)
  } else {
    const uu = speed / UU
    const lift = victim.onGround ? other.axes[1] : up
    other.bonus.copy(travel).multiplyScalar(curve(uu, victim.onGround ? ground : air) * UU)
    other.bonus.addScaledVector(lift, curve(uu, upward) * UU)
  }
  return speed
}

function effectiveMass(body, direction) {
  torque.crossVectors(body.arm, direction).applyQuaternion(inverse.copy(body.q).invert())
  return 1 + axis.copy(torque).multiply(inverseInertia).dot(torque)
}

function apply(car, body, sign) {
  car.p.addScaledVector(normal, 0.5 * depth * sign)
  car.v.addScaledVector(impulse, sign).add(body.bonus).clampLength(0, MAX_SPEED)
  torque.crossVectors(body.arm, impulse).applyQuaternion(inverse.copy(body.q).invert())
  torque.multiply(inverseInertia).multiplyScalar(sign)
  if (car.onGround && car.v.dot(car.normal) > 0.2) {
    car.onGround = false
    car.wheelsWithContact.fill(false)
    car.air = 0
    car.dodgeTime = Infinity
  }
  if (car.onGround) {
    car.spin.y += torque.y
    car.pitchSpeed += torque.x
    car.rollSpeed += torque.z
  } else car.spin.add(torque)
  car.spin.clampLength(0, ANGULAR_LIMIT)
}

export function collideCars(a, b, event) {
  if (a.demoTime > 0 || b.demoTime > 0) return
  if (a.p.distanceToSquared(b.p) >= (diagonal + a.settleLift + b.settleLift) ** 2) return
  pose(first, a)
  pose(second, b)
  delta.subVectors(second.centre, first.centre)
  depth = Infinity
  for (let i = 0; i < 3; i++) {
    if (!overlaps(first.axes[i]) || !overlaps(second.axes[i])) return
    for (let j = 0; j < 3; j++) {
      axis.crossVectors(first.axes[i], second.axes[j])
      if (axis.lengthSq() > 1e-10 && !overlaps(axis.normalize())) return
    }
  }
  contactPoint(first, a, 1)
  contactPoint(second, b, -1)
  delta.subVectors(b.p, a.p).normalize()
  const speedA = bump(a, b, first, second, 1, event)
  if (b.demoTime > 0) return
  const speedB = bump(b, a, second, first, -1, event)
  if (a.demoTime > 0) return

  tangent.subVectors(first.velocity, second.velocity)
  const closing = tangent.dot(normal)
  impulse.setScalar(0)
  if (closing > 0) {
    const restitution = closing < 10 * UU ? 0 : RESTITUTION
    const amount =
      ((1 + restitution) * closing) / (effectiveMass(first, normal) + effectiveMass(second, normal))
    impulse.copy(normal).multiplyScalar(amount)
    tangent.addScaledVector(normal, -closing)
    const slip = tangent.length()
    if (slip > 1e-8) {
      tangent.multiplyScalar(1 / slip)
      const friction = slip / (effectiveMass(first, tangent) + effectiveMass(second, tangent))
      impulse.addScaledVector(tangent, Math.min(friction, FRICTION * amount))
    }
  }
  apply(a, first, -1)
  apply(b, second, 1)
  if (Math.max(speedA, speedB, closing) > 6)
    event('bump', speedA >= speedB ? a : b, Math.max(speedA, speedB, closing))
}

// Eight cars mean at most 28 pairs. collideCars rejects distant pairs
// before constructing either contact frame and ignores demolished cars.
export function collideRoster(cars, emit) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) collideCars(cars[i], cars[j], emit)
  }
  for (const c of cars) {
    if (!c.demoTime) continue
    c.v.setScalar(0)
    c.spin.setScalar(0)
    c.boosting = c.supersonic = c.onGround = false
    c.throttle = 0
  }
}
