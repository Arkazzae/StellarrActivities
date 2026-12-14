import { Vector3 as V, Quaternion, MathUtils } from './math.js'
import { STEP, FIELD, CHASSIS, INERTIA_BOX, KICKOFF, RIDE, MAX_SPEED, GRAVITY, boundary } from './field.js'
import { followRamp, RAMP_CLEARANCE } from './ramps.js'
import { contactLoad, wheelContact } from './suspension.js'
import { driveWheels, airborneWheels } from './wheels.js'
import {
  UU,
  JUMP_IMPULSE,
  JUMP_MIN,
  JUMP_MAX,
  FLIP_TIME,
  FLIP_ROLL_STEP,
  ANGULAR_LIMIT,
  jumpAccel,
  airTorque,
  dodgeImpulse,
  flipTorque,
  updateBoost,
  updateSupersonic,
} from './rocketPhysics.js'
import { tyreSupport } from './tyres.js'

const { clamp, damp, lerp, smoothstep } = MathUtils
const UP = new V(0, 1, 0),
  RIGHT = new V(1, 0, 0),
  FORWARD = new V(0, 0, -1)
const q = new Quaternion()
const f = new V(),
  side = new V(),
  up = new V(),
  v = new V(),
  n = new V(),
  axis = new V()
export function car(team) {
  return {
    team,
    p: new V(0, RIDE, KICKOFF),
    v: new V(),
    q: new Quaternion(),
    normal: UP.clone(),
    spin: new V(),
    flipAxis: new V(),
    onGround: true,
    jumps: 0,
    air: 0,
    jumpTime: 0,
    launching: false,
    sprung: false,
    wheelState: null,
    flip: 0,
    dodgeTime: 0,
    cancelled: false,
    pitchLock: 0,
    recoveryDir: 1,
    recovery: 0,
    handbrake: 0,
    wheelsWithContact: [true, true, true, true],
    resting: 0,
    surfaceHold: 0,
    edgeRoll: 0,
    contactDelay: 0,
    settleLift: 0,
    settleRate: 0,
    pitchLoad: 0,
    rollLoad: 0,
    pitchSpeed: 0,
    rollSpeed: 0,
    steeringAngle: 0,
    boostTime: 0,
    supersonic: false,
    supersonicTime: 0,
    demoTime: 0,
    bumpCooldown: 0,
    compression: 0,
    compressionSpeed: 0,
    leanPitch: 0,
    settle: new Quaternion(),
    hitDelay: 0,
    lastBallImpulse: -2,
    steer: 0,
    boost: 100 / 3,
    demos: 0,
    boosting: false,
    slide: false,
    travel: 0,
    wheelSpeed: 0,
    lean: 0,
    throttle: 0,
    reverseTime: 0,
    stuckTime: 0,
  }
}

function takeOff(c, event) {
  c.onGround = false
  c.launching = true
  c.sprung = false
  c.surfaceHold = 0
  c.jumps = 1
  c.air = 0
  c.jumpTime = JUMP_MAX
  c.dodgeTime = 1.25
  c.pitchLock = 0
  c.v.addScaledVector(c.normal, JUMP_IMPULSE)
  event('jump', c)
}

const localImpulse = new V()
function secondJump(c, pitch, yaw, roll, event) {
  c.surfaceHold = 0
  c.jumpTime = c.dodgeTime = 0
  c.jumps = 2
  if (Math.abs(pitch) + Math.abs(yaw) + Math.abs(roll) < 0.5) {
    c.v.addScaledVector(up, JUMP_IMPULSE)
    event('jump', c, 0, 'air')
    return
  }
  // Opposite yaw and roll can cancel for a stall. Keep the timer and
  // vertical damping even when the horizontal impulse vanishes.
  const horizontal = yaw + roll
  if (Math.abs(horizontal) < 0.1 && Math.abs(pitch) < 0.1) c.flipAxis.set(0, 0, 0)
  else c.flipAxis.set(pitch, 0, -horizontal).normalize()
  dodgeImpulse(localImpulse, c.v.dot(f), -c.flipAxis.x, -c.flipAxis.z)
  v.set(f.x, 0, f.z)
  if (v.lengthSq() < 1e-8) v.crossVectors(UP, side.copy(RIGHT).applyQuaternion(c.q))
  v.normalize()
  axis.crossVectors(v, UP)
  c.v.addScaledVector(v, -localImpulse.z).addScaledVector(axis, localImpulse.x)
  // The press sets the impulse. Torque starts on the following tick.
  c.flip = FLIP_TIME + STEP
  c.cancelled = false
  event('flip', c)
}

function airborne(c, input, dt, event, loaded) {
  const { throttle = 0, pitch = -throttle, steer = 0, roll = 0, jump, held } = input
  const yaw = input.freeRoll ? 0 : steer
  const oldAir = c.air
  c.air += dt
  // Suppress free-air controls during brief bounces on a door or shoulder.
  const authority = c.edgeRoll > 0 ? 1 : 1 - smoothstep(c.surfaceHold, 0, 0.05)
  if (c.recovery > 0) {
    // Only a deliberate jump while overturned engages recovery. The
    // side case needs less rotation than starting on the roof. Brake
    // before contact so a held direction cannot roll through upright.
    const angle = Math.acos(clamp(up.dot(c.normal), -1, 1))
    axis.crossVectors(up, c.normal).applyQuaternion(q.copy(c.q).invert())
    if (axis.lengthSq() < 1e-5) axis.set(0, 0, c.recoveryDir)
    axis.normalize().multiplyScalar(Math.min(ANGULAR_LIMIT, 12 * angle))
    c.spin.add(axis.sub(c.spin).clampLength(0, 50 * dt))
    c.recovery = Math.max(0, c.recovery - dt)
  } else if (c.flip > 0) {
    flipTorque(c, pitch, -yaw, -roll, dt)
  } else if (!loaded) {
    airTorque(c.spin, c.pitchLock > 0 ? 0 : pitch * authority, -yaw * authority, -roll * authority, dt)
  }
  if (loaded < 3) c.v.addScaledVector(f, dt * throttle * authority * (200 / 3) * UU)
  if (c.jumpTime > 1e-9 && (held || oldAir < JUMP_MIN - 1e-9)) {
    c.v.addScaledVector(up, Math.min(dt, c.jumpTime) * jumpAccel(oldAir))
    c.jumpTime = Math.max(0, c.jumpTime - dt)
  } else {
    c.jumpTime = 0
    c.dodgeTime = Math.max(0, c.dodgeTime - dt)
  }
  c.pitchLock = Math.max(0, c.pitchLock - dt)
  if (loaded < 3 && jump && c.dodgeTime > 1e-9 && c.jumps < 2) secondJump(c, pitch, yaw, roll, event)
  if (c.flip > 0) {
    c.flip = Math.max(0, c.flip - dt)
    if (c.flip < 1e-9) c.flip = 0
    const age = FLIP_TIME + STEP - c.flip
    if (c.flip && age >= 0.15 - 1e-9 && (age < 0.21 || c.v.y < 0)) c.v.y *= 0.65 ** (dt * 120)
    c.pitchLock = 0.3
  }
}

function integrateSpin(c, dt) {
  // RocketSim caps the post-tick velocity. During integration the torque
  // for this tick is still present, which matters for fast rotations.
  const omega = c.spin.length()
  if (omega > 1e-6) {
    axis.copy(c.spin).multiplyScalar(1 / omega)
    c.q.multiply(q.setFromAxisAngle(axis, omega * dt)).normalize()
  }
  f.copy(FORWARD).applyQuaternion(c.q)
}
const identity = new Quaternion()
const contactArm = new V(),
  localNormal = new V(),
  inertia = new V()
const leverTorque = new V()

// The lowest wheel pair decides which axle is loaded first. Axle and
// track lengths are in world units, measured from the chassis centre.
const axle = 0.543,
  track = 0.469
// When the lower corner passes beneath the centre of mass the car tips
// onto its door. Leave side and roof recovery to the jump control.
const tippingCosine = CHASSIS.height / Math.hypot(CHASSIS.width, CHASSIS.height)
const corner = (k) => clamp(-k * 32, -1, 1)

// Shared by the collision support and the rendered model. The cab and
// spoiler protrude beyond the simplified collision box used at speed.
export function roofClearance(normal, arm) {
  const x = Math.abs(normal.x)
  const spoiler = -0.355 * normal.y + 0.531 * x - 0.836 * normal.z
  const roof = -0.351 * normal.y + 0.1 * x - 0.095 * normal.z
  const canopy = -0.337 * normal.y + 0.265 * x + 0.145 * normal.z
  const depth = Math.max(spoiler, roof, canopy)
  if (arm) {
    const side = corner(normal.x)
    if (depth === spoiler) arm.set(0.531 * side, 0.355, 0.836)
    else {
      // Share the load across both ends of a nearly flat roof. Picking
      // alternating corners each step would keep a resting car rocking.
      const front = smoothstep(canopy - roof, -0.006, 0.006)
      arm.set(lerp(0.1, 0.265, front) * side, lerp(0.351, 0.337, front), lerp(0.095, -0.145, front))
    }
  }
  return depth
}

function support(normal, arm) {
  const ax = Math.abs(normal.x),
    az = Math.abs(normal.z)
  const shell = 0.11 + 0.195 * Math.abs(normal.y) + 0.44 * ax + 0.75 * az
  const bumper = 0.267 * normal.y + 0.42 * ax + 0.935 * az
  const cabin = roofClearance(normal)
  const wheel = tyreSupport(normal)
  const depth = Math.max(wheel, shell, bumper, cabin)
  if (arm) {
    const x = corner(normal.x),
      z = corner(normal.z)
    if (depth === wheel) {
      const radial = Math.max(0.01, Math.hypot(normal.y, normal.z))
      arm.set((track + 0.1) * x, -0.098 - (0.212 * normal.y) / radial, axle * z - (0.212 * normal.z) / radial)
    } else if (depth === bumper) arm.set(0.42 * x, -0.267, 0.935 * z)
    else if (depth === cabin) roofClearance(normal, arm)
    else arm.set(0.44 * x, 0.195 * corner(normal.y), 0.75 * z)
  }
  return depth
}

function loadSuspension(c, load, event) {
  if (c.contactDelay > 0) return
  const pitch = localNormal.z,
    roll = -localNormal.x
  const strength = clamp(load / 12, 0, 1)
  c.compressionSpeed = clamp(load * 0.52, 0, 4.4)
  c.pitchSpeed = clamp((pitch * 6 - c.spin.x * 0.13) * (0.4 + strength), -2.7, 2.7)
  c.rollSpeed = clamp((roll * 6 - c.spin.z * 0.13) * (0.4 + strength), -3.1, 3.1)
  if (load > 3) event('land', c, load)
  c.contactDelay = 0.14
}

// Only enter tyre steering once the whole tread is within suspension travel.
// The remaining few degrees are carried by the shocks and the collision hull.
function land(c, approach, gap, event) {
  const load = Math.max(0, -approach - leverTorque.dot(c.spin))
  if (!c.onGround) loadSuspension(c, load, event)
  c.settleLift = Math.max(0, support(localNormal) - RIDE)
  axis.crossVectors(localNormal, UP).normalize()
  const closing = c.spin.dot(axis)
  const arm = Math.max(0, -leverTorque.dot(axis))
  const inverse = inverseBox.x * axis.x ** 2 + inverseBox.z * axis.z ** 2
  c.settleRate = clamp(closing - (load * inverse * arm) / (1 + inverse * arm ** 2), -5.5, 0)
  c.p.addScaledVector(n, RIDE - gap)
  c.v.addScaledVector(n, -c.v.dot(n))
  const yaw = clamp(c.spin.dot(localNormal), -ANGULAR_LIMIT, ANGULAR_LIMIT)
  q.setFromUnitVectors(up, n)
  c.settle.copy(q).invert()
  c.q.premultiply(q).normalize()
  c.spin.set(0, yaw, 0)
  c.wheelsWithContact.fill(true)
  c.cancelled = false
  c.surfaceHold = 0
  c.onGround = true
  c.sprung = false
  c.recovery = c.pitchLock = c.resting = c.air = c.jumps = c.jumpTime = c.dodgeTime = c.flip = 0
}

// Inertia about the contact patch. A bumper that catches the pitch
// rotates the chassis, whereas a flat roof landing mostly slides.
const inverseBox = new V(
  12 / (INERTIA_BOX.height ** 2 + INERTIA_BOX.length ** 2),
  12 / (INERTIA_BOX.width ** 2 + INERTIA_BOX.length ** 2),
  12 / (INERTIA_BOX.height ** 2 + INERTIA_BOX.width ** 2),
)
const tangentArm = new V(),
  slip = new V()
// Bullet's contact distance is 2% of the box's angular motion disc.
const contactMargin = 0.01 * Math.hypot(INERTIA_BOX.length, INERTIA_BOX.width, INERTIA_BOX.height)

const boxReach = (x, y, z) =>
  0.5 *
  (INERTIA_BOX.width * Math.abs(x) + INERTIA_BOX.height * Math.abs(y) + INERTIA_BOX.length * Math.abs(z))

// A pitched roll can load just one corner before the tyre rays hit.
// Resolve that first impulse with the box, as for a nose landing. Otherwise
// the visual shoulder takes a second impulse a tick before the suspension.
// Require a full strut stroke across the track and more than a ray margin
// of pitch along the wheelbase. A level axle still uses the paired tyres.
function isolatedCorner(normal) {
  return normal.y > 0.55 && Math.abs(normal.x) * track > 12 * UU && Math.abs(normal.z) * axle > 2.5 * UU
}

// Contact with the lower corner or the edge after a cancelled dodge. Solve
// normal and tangential impulses together. Slipping along the surface
// produces a pitching moment even if the driver is pressing no buttons.
function edgeContact(c, dt, event, supported = false) {
  let gap = boundary(c.p, n)
  // During a low jump the turf can be nearer to the mass centre than
  // the net, even as the leading bumper has already reached the net.
  // Leave the turf to the springs and solve that second contact here.
  const back = FIELD.z + FIELD.depth - Math.abs(c.p.z)
  if (back < 1.1 && n.y === 1 && gap > boxReach(side.y, up.y, f.y) && Math.abs(f.z) >= 0.5) {
    const reach = boxReach(side.z, up.z, f.z)
    if (back <= reach + contactMargin) {
      n.set(0, 0, -Math.sign(c.p.z))
      gap = back
    }
  }
  if (gap > 1.15) return
  const approach = c.v.dot(n)
  localNormal.set(side.dot(n), up.dot(n), -f.dot(n))
  if (!supported && !c.edgeRoll && Math.abs(localNormal.z) < 0.5 && !isolatedCorner(localNormal)) return
  const penetration = boxReach(localNormal.x, localNormal.y, localNormal.z) - gap
  if (penetration < -contactMargin) {
    c.resting = 0
    return
  }

  // A square hit loads both bumper corners. Use their centre of pressure
  // instead of choosing one arbitrarily when incidence is nearly head-on.
  const atNet = back < 1.1 && Math.abs(n.z) === 1
  contactArm.set(
    0.5 * INERTIA_BOX.width * (atNet ? corner(localNormal.x) : localNormal.x > 0 ? -1 : 1),
    0.5 * INERTIA_BOX.height * (atNet ? corner(localNormal.y) : localNormal.y > 0 ? -1 : 1),
    0.5 * INERTIA_BOX.length * (atNet ? corner(localNormal.z) : localNormal.z > 0 ? -1 : 1),
  )
  leverTorque.crossVectors(contactArm, localNormal)
  const closing = -approach - leverTorque.dot(c.spin)
  if (closing > 0) {
    v.copy(c.v).applyQuaternion(q.copy(c.q).invert())
    slip.crossVectors(c.spin, contactArm).add(v).projectOnPlane(localNormal)
    const speed = slip.length()
    if (speed > 1e-8) slip.multiplyScalar(1 / speed)
    tangentArm.crossVectors(contactArm, slip)
    inertia.copy(leverTorque).multiply(inverseBox)
    const nn = 1 + leverTorque.dot(inertia)
    const nt = tangentArm.dot(inertia)
    const tt = 1 + tangentArm.dot(inertia.copy(tangentArm).multiply(inverseBox))
    // Restitution uses the incoming speed before gravity and the
    // extra half-gravity pressing loaded tyres against the surface.
    const incoming = closing - (n.y + (supported ? 0.5 : 0)) * GRAVITY * dt
    const rebound = closing + (incoming > 10 * UU ? 0.3 * incoming : 0)
    const freeFriction = (-speed * nn - rebound * nt) / (tt * nn - nt ** 2)
    const ratio = 0.3 * Math.sign(freeFriction)
    const limit = (0.3 * rebound) / (nn + nt * ratio)
    const friction = clamp(freeFriction, -limit, limit)
    const normal = (rebound - nt * friction) / nn
    v.copy(localNormal).multiplyScalar(normal).addScaledVector(slip, friction)
    c.spin.add(inertia.crossVectors(contactArm, v).multiply(inverseBox))
    c.v.add(v.applyQuaternion(c.q))
    if (!supported && closing > 3 && !c.resting) event('scrape', c, closing)
  }
  // Separate positional correction from the reaction impulse. The
  // loaded corner may also turn the body slightly as it separates.
  if (penetration > 0) {
    inertia.copy(leverTorque).multiply(inverseBox)
    const push = (0.8 * penetration) / (1 + leverTorque.dot(inertia))
    c.p.addScaledVector(n, push)
    const angle = 0.1 * push * inertia.length()
    if (angle > 1e-8) c.q.multiply(q.setFromAxisAngle(inertia.normalize(), angle)).normalize()
  }
  if (supported) return
  // A nose-first impact can roll onto the roof. Until the pitch
  // settles, contact remains on the box and the driver can still
  // counter-steer. Hand off to the resting roof and door supports
  // once the car has stopped pitching or the driver jumps.
  if (!c.recovery && localNormal.y < 0 && Math.abs(localNormal.z) >= 0.5 && closing > 0) c.edgeRoll = 0.25
  c.normal.copy(n)
  c.resting += dt
  c.surfaceHold = 0.1
}

function balance(c, approach, dt, event) {
  const localSpeed = approach + leverTorque.dot(c.spin)
  const tyre = localNormal.y > 0.55
  if (localSpeed < 0) {
    if (tyre) loadSuspension(c, -localSpeed, event)
    inertia.set(3.2 * leverTorque.x, 2.45 * leverTorque.y, 5.3 * leverTorque.z)
    const restitution = !tyre && localSpeed < -2 ? 0.16 : 0
    const force = (-(1 + restitution) * localSpeed) / (1 + leverTorque.dot(inertia))
    c.v.addScaledVector(n, force)
    c.spin.addScaledVector(inertia, force)
    // Lateral slip at the loaded shoulder can either arrest the roll or
    // tip the car over the outside tyres. Free wheels roll longitudinally.
    axis.copy(RIGHT).addScaledVector(localNormal, -localNormal.x)
    if (tyre && axis.lengthSq() > 0.01) {
      axis.normalize()
      leverTorque.crossVectors(contactArm, axis)
      inertia.set(3.2 * leverTorque.x, 2.45 * leverTorque.y, 5.3 * leverTorque.z)
      v.copy(axis).applyQuaternion(c.q)
      const slip = v.dot(c.v) + leverTorque.dot(c.spin)
      const shoulder = 1 - smoothstep(localNormal.y, 0.84, 1)
      const limit = force * lerp(0.105 + 0.475 * shoulder, 0.06, c.handbrake)
      const friction = clamp(-slip / (1 + leverTorque.dot(inertia)), -limit, limit)
      c.v.addScaledVector(v, friction)
      c.spin.addScaledVector(inertia, friction)
    }
    if (!tyre && localSpeed < -4 && c.resting === 0) event('scrape', c, -localSpeed)
  }
  c.resting += dt
  c.surfaceHold = 0.1
  c.normal.copy(n)
  if (!tyre) c.v.multiplyScalar(Math.exp(-dt * 0.82))
  c.spin.multiplyScalar(Math.exp(-dt * (tyre ? 1.2 + 17 * smoothstep(localNormal.y, 0.946, 0.998) : 2.6)))
}

const invYaw = 12 / (CHASSIS.width ** 2 + CHASSIS.length ** 2)

// A post or the back of the net can be closer than the ground. Check
// the obstacle from above the tyre patch, before the nearest surface
// switches. A sharp edge gives a bumper impulse instead of instant lift.
function goalFrame(c, event) {
  const { p, normal, spin } = c
  if (Math.abs(p.z) < FIELD.z - 1.5 || Math.abs(p.x) > FIELD.goal + 1.5) return
  const gap = boundary(v.copy(p).addScaledVector(normal, 0.9), n)
  if (gap > 1.2 || Math.abs(n.dot(normal)) > 0.45) return
  n.projectOnPlane(normal).normalize()
  localNormal.copy(n).applyQuaternion(q.copy(c.q).invert())
  const overlap = support(localNormal, contactArm) - gap
  if (overlap <= 0) return
  p.addScaledVector(n, overlap)
  const arm = leverTorque.crossVectors(contactArm, localNormal).y
  const closing = -c.v.dot(n) - arm * spin.y
  if (closing <= 0) return
  const restitution = closing > 10 * UU ? 0.3 : 0
  const impulse = ((1 + restitution) * closing) / (1 + invYaw * arm ** 2)
  c.v.addScaledVector(n, impulse)
  spin.y += invYaw * arm * impulse
  axis.crossVectors(normal, n)
  const sideArm = contactArm.dot(localNormal)
  const slip = c.v.dot(axis) + sideArm * spin.y
  const friction = clamp(-slip / (1 + invYaw * sideArm ** 2), -0.3 * impulse, 0.3 * impulse)
  c.v.addScaledVector(axis, friction).clampLength(0, MAX_SPEED)
  spin.y += invYaw * sideArm * friction
  if (closing > 4) event('bump', c, closing)
}

function contact(c, dt, event) {
  const { p, v: vel, normal } = c
  if (c.onGround) goalFrame(c, event)
  const gap = boundary(p, n)
  if (c.onGround && !c.sprung && gap < RAMP_CLEARANCE && c.normal.dot(n) > 0.99)
    return followRamp(c, gap, n, dt)
  if (c.onGround && !c.sprung) {
    c.onGround = false
    c.wheelsWithContact.fill(false)
    c.air = 0
    c.dodgeTime = Infinity
  }
  up.copy(UP).applyQuaternion(c.q)
  side.copy(RIGHT).applyQuaternion(c.q)
  const wheels = up.dot(n)
  const approach = vel.dot(n)
  localNormal.set(side.dot(n), wheels, -f.dot(n))
  if (c.onGround || c.recovery || wheels > 0 || gap > 1.15) c.edgeRoll = 0
  if (c.edgeRoll && Math.abs(c.spin.x) < 1) c.edgeRoll = Math.max(0, c.edgeRoll - dt)
  if (!c.onGround && (c.edgeRoll || Math.abs(localNormal.z) >= 0.5 || isolatedCorner(localNormal))) {
    if (gap > 1.15) c.resting = 0
    // Resolve the remaining penetration separately from the rotational
    // impulse. A tumbling car can otherwise cut through the back wall.
    if (Math.abs(n.z) === 1 && Math.abs(p.z) > FIELD.z + FIELD.depth - 1.1) {
      localNormal.copy(n).applyQuaternion(q.copy(c.q).invert())
      const reach = boxReach(localNormal.x, localNormal.y, localNormal.z)
      if (reach > gap) p.addScaledVector(n, reach - gap)
    }
    return
  }
  const clearance = support(localNormal, contactArm)
  // Supported landings can use the suspension travel before the body
  // itself bottoms out. Do not silently flatten the car at touchdown.
  if (c.sprung && c.onGround) {
    const tilt = Math.hypot(localNormal.x, localNormal.z)
    // Keep solving spring forces until both the vertical speed and
    // remaining displacement have decayed. An early snap changes grip.
    const settled = tilt < 0.0008 && Math.abs(approach) < 0.008 && Math.abs(gap - RIDE) < 0.0004
    if (wheels > 0.99 && settled && n.y > -0.99) {
      leverTorque.crossVectors(contactArm, localNormal)
      normal.copy(n)
      land(c, approach, gap, event)
      return
    }
    normal.copy(n)
    return
  }
  // One side can support the car while the opposite wheels are still
  // in the air. The springs and the hull have already reacted this tick.
  if (c.wheelsWithContact.some(Boolean) && wheels > 0.55 && !c.flip) {
    c.resting = gap < clearance + 0.001 ? c.resting + dt : 0
    return
  }
  // Extended tyres can catch a last instant dodge before the nose
  // swings through the turf between two simulation ticks.
  const dash = c.flip > FLIP_TIME - 0.12 && c.air > 0.24 && wheels > 0.86 && approach < -0.55
  if (gap > clearance + (dash ? 0.025 : 0.001)) {
    c.resting = 0
    return
  }
  leverTorque.crossVectors(contactArm, localNormal)
  // A late dodge can be caught by the extended tyres. A second axle
  // moving away from the floor still has to swing back into contact.
  if (dash) c.flip = 0
  const across = track * Math.abs(localNormal.x) + axle * Math.abs(localNormal.z)
  const tipping = !dash && leverTorque.dot(c.spin) < Math.min(-0.7, approach)
  if (wheels > 0 && across < 0.036 && !tipping && approach <= 0 && (c.flip < 0.145 || c.cancelled)) {
    normal.copy(n)
    land(c, approach, gap, event)
    return
  }
  if (gap < clearance) p.addScaledVector(n, clearance - gap)
  if (c.flip > 0 && wheels > 0 && c.flip > FLIP_TIME - 0.13) {
    if (approach < 0) vel.addScaledVector(n, -approach)
    return
  }
  if (approach > 0 && gap >= clearance) return
  if (c.flip > 0 && approach < -0.8) c.flip = 0
  balance(c, approach, dt, event)
}

function suspension(c, dt) {
  // Separate heave, pitch and roll. The second half of a hard landing is
  // a smaller rebound as the load returns to all four tyres.
  const angle = c.settle.angleTo(identity)
  if (angle > 1e-5) {
    // Critically damped tilt. Bound the angular speed, especially when
    // touching down on one side after a slow roll. Recompute ride height
    // from the rotated contact patch so the supported tyre stays planted.
    const rate = 25
    const b = c.settleRate + angle * rate
    const decay = Math.exp(-rate * dt)
    const next = Math.max(0, angle - dt * 5.5, (angle + b * dt) * decay)
    c.settleRate = clamp((c.settleRate - b * rate * dt) * decay, -5.5, 0)
    c.settle.slerp(identity, 1 - next / angle)
    if (c.onGround) {
      q.multiplyQuaternions(c.settle, c.q).invert()
      localNormal.copy(c.normal).applyQuaternion(q)
      c.settleLift = Math.max(0, support(localNormal) - RIDE)
    } else c.settleLift *= next / angle
  } else {
    c.settle.identity()
    c.settleRate = c.settleLift = 0
  }
  c.compressionSpeed -= dt * (c.compression * 485 + c.compressionSpeed * 21)
  c.compression = clamp(c.compression + c.compressionSpeed * dt, -0.04, 0.09)
  c.pitchSpeed -= dt * (c.pitchLoad * 425 + c.pitchSpeed * 21)
  c.pitchLoad = clamp(c.pitchLoad + c.pitchSpeed * dt, -0.072, 0.072)
  c.rollSpeed -= dt * (c.rollLoad * 510 + c.rollSpeed * 23)
  c.rollLoad = clamp(c.rollLoad + c.rollSpeed * dt, -0.079, 0.079)
}

export function drive(c, input, dt, event) {
  const { throttle = 0, steer = 0, drift, boost, jump } = input
  c.throttle = throttle
  const gas = boost && c.boost > 0 ? 1 : throttle
  c.hitDelay -= dt
  c.bumpCooldown = Math.max(0, c.bumpCooldown - dt)
  c.contactDelay -= dt
  c.surfaceHold = Math.max(0, c.surfaceHold - dt)
  c.slide = !!drift && c.onGround
  c.handbrake = clamp(c.handbrake + dt * (drift ? 5 : -2), 0, 1)
  c.steer = steer
  suspension(c, dt)
  f.copy(FORWARD).applyQuaternion(c.q)
  side.copy(RIGHT).applyQuaternion(c.q)
  up.copy(UP).applyQuaternion(c.q)
  const speed = f.dot(c.v)
  c.lean = damp(c.lean, c.onGround ? c.steer * clamp(speed / 16, -1, 1) : 0, 11, dt)
  // The wheel traces belong to the start of the physics step. The springs
  // keep extending for several ticks after the jump impulse. During that
  // interval the tyres still drive and the engine uses grounded boost.
  const constrained = c.onGround && !c.sprung && c.normal.y > -0.999
  c.wheelsWithContact.fill(constrained)
  let loaded = constrained ? 4 : 0
  if (constrained) {
    driveWheels(c, gas, !!drift, dt, f, side)
  } else {
    const gap = boundary(c.p, n)
    if (gap < 1.15 && up.dot(n) > 0.55 && !c.recovery) {
      const impact = -c.v.dot(n)
      loaded = wheelContact(c, gas, !!drift, dt, up, f, side)
      if (loaded && !c.onGround && !c.launching && impact > 3) {
        localNormal.set(side.dot(n), up.dot(n), -f.dot(n))
        loadSuspension(c, impact, event)
      }
    }
    if (loaded < 3) {
      if (c.onGround) {
        c.air = 0
        c.dodgeTime = Infinity
      }
      c.launching = c.onGround = c.sprung = false
    } else if (!c.launching) {
      c.onGround = c.sprung = true
      c.normal.copy(n)
      c.recovery =
        c.resting =
        c.surfaceHold =
        c.pitchLock =
        c.air =
        c.jumps =
        c.jumpTime =
        c.dodgeTime =
        c.flip =
          0
      c.cancelled = false
    }
    if (!loaded) airborneWheels(c, gas, !!drift, speed)
  }
  const boostAccel = updateBoost(c, boost, dt, loaded >= 3)
  if (jump && c.onGround) {
    takeOff(c, event)
    // The compressed springs were balancing gravity and downforce when
    // the jump began. Their impulse still acts for this first tick.
    if (constrained) c.v.addScaledVector(c.normal, GRAVITY * dt)
  } else if (c.surfaceHold > 0 && !c.recovery && !c.flip && jump && up.dot(c.normal) < 0.55) {
    const tilt = Math.atan2(side.dot(c.normal), up.dot(c.normal))
    c.v.addScaledVector(c.normal, 200 * UU)
    c.recovery = 0.7
    c.recoveryDir = Math.abs(tilt) > 3.13 ? (steer > 0 ? -1 : 1) : -Math.sign(tilt)
    c.surfaceHold = c.resting = 0
    c.jumps = 2
    event('jump', c)
  }
  if (!c.onGround) {
    airborne(c, input, dt, event, loaded)
    c.leanPitch = damp(c.leanPitch, 0, 9, dt)
  }
  c.v.addScaledVector(f, dt * boostAccel)
  c.v.y -= GRAVITY * dt
  // The wheel rays can briefly lose the ground while the chassis is
  // still supported at a corner. Only use the last actual contact here.
  if (!loaded && c.throttle && !c.recovery && c.resting > 0 && up.dot(c.normal) > tippingCosine)
    contactLoad(c, dt, up, f, side, c.normal)
  if (loaded && !constrained && !c.flip) edgeContact(c, dt, event, true)
  else if (!c.onGround) edgeContact(c, dt, event)
  if (c.onGround && !c.sprung) c.spin.x = c.spin.z = 0
  // A hard contact can create a very large instantaneous angular speed.
  // Limit its sweep before advancing the pose, leaving room for the full
  // one-tick dodge torque above RocketSim's post-integration spin limit.
  c.spin.clampLength(0, ANGULAR_LIMIT + FLIP_ROLL_STEP)
  integrateSpin(c, dt)
  if (c.onGround && !c.sprung) c.v.addScaledVector(c.normal, -c.normal.dot(c.v))
  c.p.addScaledVector(c.v, dt)
  // Free wheels coast through a somersault. Projecting velocity onto a
  // rotating nose would reverse them twice in the course of a single flip.
  if (c.onGround || !c.air) c.wheelSpeed = damp(c.wheelSpeed, speed, 32, dt)
  else c.wheelSpeed *= Math.exp(-0.45 * dt)
  c.travel += c.wheelSpeed * dt
  contact(c, dt, event)
  c.v.clampLength(0, MAX_SPEED)
  c.spin.clampLength(0, ANGULAR_LIMIT)
  updateSupersonic(c, dt)
}
