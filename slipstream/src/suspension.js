// Adapted from btVehicleRL::rayCast and updateSuspension in RocketSim
// (ZealanL, MIT). The mounts follow the axles of the Slipstream car.
import { MathUtils, Vector3 } from './math.js'
import { boundary, INERTIA_BOX, RIDE, CAR_SCALE, GRAVITY, BALL } from './field.js'
import { HUB_X, FRONT_Z, REAR_Z } from './tyres.js'
import { UU } from './rocketPhysics.js'
import { driveWheels } from './wheels.js'

const { clamp } = MathUtils
const front = FRONT_Z * CAR_SCALE,
  rear = REAR_Z * CAR_SCALE,
  track = HUB_X * CAR_SCALE
const travel = 12 * UU,
  margin = 2.5 * UU
const invMass = 1 / 180
const invInertia = new Vector3(
  12 / (INERTIA_BOX.length ** 2 + INERTIA_BOX.height ** 2),
  12 / (INERTIA_BOX.width ** 2 + INERTIA_BOX.length ** 2),
  12 / (INERTIA_BOX.width ** 2 + INERTIA_BOX.height ** 2),
)
const arm = new Vector3(),
  tip = new Vector3(),
  normal = new Vector3()
const side = new Vector3(),
  along = new Vector3(),
  average = new Vector3()
const torque = new Vector3(),
  axis = new Vector3(),
  delta = new Vector3(),
  spin = new Vector3()
const mountHeight = 0.1
const heights = [0, 0, 0, 0]
// With 1.5 g on the springs at rest, distribute the load between axles
// so the moments about the chassis centre cancel at our ride height.
function spring(z, scale) {
  const load = (0.75 * GRAVITY * Math.abs(z === front ? rear : front)) / (rear - front)
  const stiffness = scale * invMass
  return { z, stiffness, rest: RIDE + mountHeight + load / (500 * stiffness) }
}
const frontSpring = spring(front, 35.75),
  rearSpring = spring(rear, 54.265)

// RocketSim Car::_UpdateAutoRoll, projected into the chassis axes.
// Under throttle a loaded shoulder pushes back against the body. The
// torque comes from the current tilt, never a prescribed orientation.
export function contactLoad(c, dt, up, forward, right, surface) {
  const pitch = forward.dot(surface)
  const roll = 1 - clamp(up.dot(surface), 0, 1)
  c.spin.x -= pitch * Math.abs(pitch) * 80 * dt
  c.spin.z -= Math.sign(right.dot(surface)) * roll * 80 * dt
  c.v.addScaledVector(surface, -100 * UU * dt)
}

// Resolve the part of a landing where the axles are loaded unequally.
// With all four wheels planted, drive.js constrains ride height to the
// stadium profile and carries remaining heave into the sprung body.
export function wheelContact(c, gas, drift, dt, up, forward, right) {
  let count = 0
  average.setScalar(0)
  delta.setScalar(0)
  spin.setScalar(0)
  for (let i = 0; i < 4; i++) {
    const { z, rest, stiffness } = i < 2 ? frontSpring : rearSpring
    const x = i % 2 ? track : -track
    const length = rest + travel - margin
    // Intersect a short ray along body-down with the local tangent plane
    // at its tip. The stadium distance field includes ramps and goal lips.
    tip
      .copy(c.p)
      .addScaledVector(right, x)
      .addScaledVector(forward, -z)
      .addScaledVector(up, mountHeight - length)
    const gap = boundary(tip, normal)
    const dot = up.dot(normal)
    if (gap > 0 || dot < 0.55) continue
    const dist = length + gap / dot
    if (dist < 0) continue
    count++
    c.wheelsWithContact[i] = true
    average.add(normal)
    axis.set(normal.dot(right), dot, -normal.dot(forward))
    heights[i] = mountHeight - dist
    arm.set(x, heights[i], z)
    torque.crossVectors(arm, axis)
    const speed = c.v.dot(normal) + torque.dot(c.spin)
    const compression = clamp(rest - dist, -travel, travel)
    const damping = (speed < 0 ? 25 : 40) * speed
    const force = ((500 * compression - damping) * stiffness) / dot
    if (force <= 0) continue
    axis.copy(torque).multiply(invInertia)
    const push =
      dist < rest - margin
        ? Math.max(0, (0.2 * (rest - margin - dist)) / dt - speed) / (4 * (1 + axis.dot(torque)))
        : 0
    const dv = force * dt + push
    delta.addScaledVector(normal, dv)
    spin.addScaledVector(axis, dv)
  }
  if (!count) return 0
  average.normalize()
  side.crossVectors(forward, average).normalize()
  along.crossVectors(average, side)
  driveWheels(c, gas, drift, dt, along, side, heights)
  if (count < 4 && c.throttle) contactLoad(c, dt, up, forward, right, average)
  const sticky = gas || Math.abs(c.v.dot(forward)) > 25 * UU
  const downforce = 0.5 + (sticky ? 1 - Math.abs(average.y) : 0)
  c.v.add(delta).addScaledVector(average, -GRAVITY * downforce * dt)
  c.spin.add(spin)
  return count
}

// The ball can touch an extended tyre before reaching the collision box.
// Check the tread at each mount, in chassis coordinates, against the sphere.
export function ballSupportsCar(c, local) {
  const radius = 0.441 * CAR_SCALE
  const shoulder = 0.22 * CAR_SCALE
  let count = 0
  for (let i = 0; i < 4; i++) {
    const { z, rest } = i < 2 ? frontSpring : rearSpring
    const x = i % 2 ? track : -track
    const dx = Math.max(0, Math.abs(local.x - x) - shoulder)
    const dy = Math.max(0, -local.y - (rest + travel - margin - mountHeight - radius))
    const dz = local.z - z
    const radialGap = Math.max(0, Math.hypot(dy, dz) - radius)
    const loaded = dx * dx + radialGap ** 2 <= BALL ** 2
    if (loaded) {
      c.wheelsWithContact[i] = true
      count++
    }
  }
  return count >= 3
}
