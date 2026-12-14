import { Quaternion, Vector3 } from './math.js'
import { boundary, CHASSIS, FIELD, RIDE, UU } from './field.js'

const halfLength = CHASSIS.length / 2
const halfWidth = CHASSIS.width / 2
const radius = Math.hypot(halfLength, halfWidth)
const sill = RIDE - CHASSIS.height / 2
// A supported car can be higher than its nominal ride height on the
// concave part of a ramp. Stay within the travel of its wheel rays.
export const RAMP_CLEARANCE = RIDE + (12 - 2.5) * UU

const surfaces = Array.from({ length: 4 }, () => new Vector3())
const probe = new Vector3(),
  forward = new Vector3(),
  side = new Vector3(),
  omega = new Vector3()
const rotation = new Quaternion(),
  inverse = new Quaternion()

// Slope from the ends and sides of the hull. The nose starts to rise
// before the centre crosses the seam, and the tail follows it gradually.
// The mean depression of the surface at the centre lifts the chassis
// only after the remaining clearance below the sills has been used up.
function profile(c, gap, n) {
  const { p } = c
  const x = Math.abs(p.x),
    z = Math.abs(p.z)
  const reach = FIELD.curve + radius
  if (Math.min(p.y, FIELD.height - p.y) > reach) return false
  if (x < FIELD.x - FIELD.corner - radius && z < FIELD.z - reach) return false
  if (p.y < FIELD.bar && z > FIELD.z - reach && x < FIELD.goal + 4) return false

  forward.set(0, 0, -1).applyQuaternion(c.q).projectOnPlane(n).normalize()
  side.crossVectors(forward, n).normalize()
  const front = boundary(probe.copy(p).addScaledVector(forward, halfLength), surfaces[0])
  const back = boundary(probe.copy(p).addScaledVector(forward, -halfLength), surfaces[1])
  const right = boundary(probe.copy(p).addScaledVector(side, halfWidth), surfaces[2])
  const left = boundary(probe.copy(p).addScaledVector(side, -halfWidth), surfaces[3])
  let vertical = false
  for (const surface of surfaces) {
    // Reject discontinuities and leave horizontal wall turns to steering.
    if (surface.dot(n) < 0.92) return false
    vertical ||= surface.y !== n.y
  }
  if (!vertical) return false
  const lift = Math.max(0, 2 * gap - 0.5 * (front + back + right + left) - sill)
  p.addScaledVector(n, RIDE + lift - gap)
  n.addScaledVector(forward, (front - back) / CHASSIS.length)
    .addScaledVector(side, (right - left) / CHASSIS.width)
    .normalize()
  return true
}

// While supported the constraint supplies pitch and roll. Store their
// local angular velocity for the first free step after a jump.
export function followRamp(c, gap, n, dt) {
  const curved = profile(c, gap, n)
  if (!curved) c.p.addScaledVector(n, RIDE - gap)
  if (n.equals(c.normal)) {
    c.spin.x = c.spin.z = 0
    return
  }
  rotation.setFromUnitVectors(c.normal, n)

  if (curved) {
    // Approximate the impulse lost to the arena along the bent profile.
    // Use RocketSim's car/world friction and restitution (both 0.3).
    const speed = c.v.length()
    const closing = -c.v.dot(n)
    if (closing > 0 && speed > 1e-6) {
      const tangent = Math.sqrt(Math.max(0, speed * speed - closing * closing))
      const impulse = closing * (closing > 10 * UU ? 1.3 : 1)
      c.v.multiplyScalar(Math.max(0, tangent - 0.3 * impulse) / speed)
    }
  }

  c.v.applyQuaternion(rotation)
  c.q.premultiply(rotation).normalize()
  c.normal.copy(n)
  omega.set(rotation.x, rotation.y, rotation.z).multiplyScalar(2 / dt)
  omega.applyQuaternion(inverse.copy(c.q).invert())
  c.spin.x = omega.x
  c.spin.z = omega.z
  if (c.settleLift > 0) c.settle.premultiply(rotation).multiply(rotation.invert()).normalize()
}
