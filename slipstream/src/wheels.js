// Adapted from RocketSim (ZealanL, MIT). See public/licenses/RocketSim.txt.
// Car::_UpdateWheels and btVehicleRL::calcFrictionImpulses, expressed in
// scene units using our car's wheel positions and inertia.
import { MathUtils, Vector3, Quaternion } from './math.js'
import { CAR_SCALE, INERTIA_BOX, RIDE } from './field.js'
import { FRONT_Z, REAR_Z, HUB_X } from './tyres.js'
import { UU, curve } from './rocketPhysics.js'

const { clamp, damp, lerp } = MathUtils
const steering = [
  [0, 0.53356],
  [500, 0.3193],
  [1000, 0.18203],
  [1500, 0.1057],
  [1750, 0.08507],
  [3000, 0.03454],
]
const powerslide = [
  [0, 0.39235],
  [2500, 0.1261],
]
const torque = [
  [0, 1],
  [1400, 0.1],
  [1410, 0],
]
const coastingGrip = [
  [0, 0.1],
  [0.7075, 0.5],
  [1, 1],
]
const halfTrack = HUB_X * CAR_SCALE
const frontZ = FRONT_Z * CAR_SCALE
const rearZ = REAR_Z * CAR_SCALE
const mountY = 0.1
const { length, width, height } = INERTIA_BOX
const invPitch = 12 / (length ** 2 + height ** 2)
const invYaw = 12 / (length ** 2 + width ** 2)
const invRoll = 12 / (width ** 2 + height ** 2)
const mass = 180
const sideDamping = (0.2 * mass) / 3
const brakeForce = (14.25 + 1 / 3) * mass * UU
const local = new Quaternion(),
  normal = new Vector3(),
  velocity = new Vector3()
const axle = new Vector3(),
  rolling = new Vector3(),
  arm = new Vector3(),
  torqueArm = new Vector3()
const patch = new Vector3(),
  force = new Vector3(),
  impulse = new Vector3(),
  turning = new Vector3()
const invInertia = new Vector3(invPitch, invYaw, invRoll)

export function steerAngle(c, speedUU) {
  return c.steer * lerp(curve(speedUU, steering), curve(speedUU, powerslide), c.handbrake)
}

// RocketSim solves the current contacts before updating the steering,
// motor and tyre coefficients. Keep those settings, never the impulse.
function wheelState(c) {
  return (c.wheelState ??= {
    drive: 0,
    brake: 0,
    lateral: [0, 0, 0, 0],
    longitudinal: [0, 0, 0, 0],
  })
}

function setControls(c, state, throttle, drift, longitudinal, count) {
  const speed = Math.abs(longitudinal) / UU
  c.steeringAngle = steerAngle(c, speed)

  // Holding the handbrake decouples engine torque from foot braking.
  // This also lets the driver accelerate out of a broadside skid.
  let gas = throttle,
    brake = 0
  if (!drift) {
    if (Math.abs(gas) < 0.001) {
      gas = 0
      brake = speed < 25 ? 1 : 0.15
    } else if (speed > 25 && gas * longitudinal < 0) {
      gas = 0
      brake = 1
    }
  }
  state.drive = gas * (count < 3 ? 100 : 400) * UU * curve(speed, torque)
  state.brake = brakeForce * brake
}

// An unloaded tyre keeps the last measured friction. Steering and drive
// continue to change in flight, at a quarter of the grounded torque.
export function airborneWheels(c, throttle, drift, speedWorld) {
  setControls(c, wheelState(c), throttle, drift, speedWorld, 0)
}

// Forward and right are tangent to the driving surface. Keep their basis
// fixed throughout the tick so every wheel sees the same incoming motion.
export function driveWheels(c, throttle, drift, dt, forward, right, heights) {
  // Work in the body frame so the suspension ray hit, steering axis
  // and diagonal inertia tensor share one basis during a tilted landing.
  local.copy(c.q).invert()
  velocity.copy(c.v).applyQuaternion(local)
  const longitudinal = -velocity.z
  const h = c.handbrake
  const contact = c.wheelsWithContact
  const count = Number(contact[0]) + Number(contact[1]) + Number(contact[2]) + Number(contact[3])
  const state = wheelState(c)
  const { drive, brake } = state
  const angle = c.steeringAngle
  setControls(c, state, throttle, drift, longitudinal, count)
  if (!count) return

  normal.crossVectors(right, forward)
  const scale = throttle ? 1 : curve(normal.y, coastingGrip)
  normal.applyQuaternion(local)
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  turning.setScalar(0)
  impulse.setScalar(0)
  for (let i = 0; i < 4; i++) {
    if (!contact[i]) continue
    // Front left, front right, rear left, rear right. The wheel's axle
    // in the (right, forward) basis is (cosine, -sine).
    const x = i % 2 ? halfTrack : -halfTrack
    const z = i < 2 ? frontZ : rearZ
    const a = i < 2 ? sin : 0,
      b = i < 2 ? cos : 1
    axle.set(b, 0, a)
    rolling.crossVectors(normal, axle)
    arm.set(x, mountY, z)
    patch.crossVectors(c.spin, arm).add(velocity)
    const crossSpeed = Math.abs(patch.dot(axle))
    const wheelSpeed = Math.abs(patch.dot(rolling))
    const slip = crossSpeed > 5 * UU ? crossSpeed / (crossSpeed + wheelSpeed) : 0
    const sideGrip = state.lateral[i]
    const driveGrip = state.longitudinal[i]
    state.lateral[i] = (1 - 0.8 * slip) * (1 - 0.9 * h) * scale
    state.longitudinal[i] = (1 + h * (0.4 * slip - 0.5)) * scale

    // Resolve the lateral constraint using the full contact offset. Its
    // effective mass includes the moment of inertia about all three axes.
    arm.y = heights ? heights[i] : -RIDE
    axle.projectOnPlane(normal).normalize()
    rolling.normalize()
    torqueArm.crossVectors(arm, axle)
    const inverseMass = 1 + torqueArm.dot(force.copy(torqueArm).multiply(invInertia))
    patch.crossVectors(c.spin, arm).add(velocity)
    const sideForce = (-sideDamping * patch.dot(axle) * sideGrip) / inverseMass
    const forwardForce =
      driveGrip * (brake ? clamp(-patch.dot(rolling) * 113.73963, -brake, brake) / 3 : drive)
    force.copy(axle).multiplyScalar(sideForce).addScaledVector(rolling, forwardForce)
    impulse.add(force)
    // As in btVehicleRL, apply traction in the chassis plane. A tilted
    // chassis still feels roll and pitch from the road-tangent force.
    arm.y = 0
    turning.add(torqueArm.crossVectors(arm, force))
  }
  c.v.addScaledVector(impulse.applyQuaternion(c.q), dt)
  c.spin.addScaledVector(turning.multiply(invInertia), dt)
  const along = impulse.dot(forward)
  c.leanPitch = damp(c.leanPitch, clamp(along / 27, -1, 1), 12, dt)
}
