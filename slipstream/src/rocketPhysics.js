// Adapted from RocketSim (ZealanL, MIT). See public/licenses/RocketSim.txt.
import { UU, MAX_SPEED } from './field.js'
export { UU }

// RocketSim LinearPieceCurve: linear between knots, constant outside the range.
export function curve(speed, points) {
  if (speed <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i]
    if (speed <= x) {
      const [x0, y0] = points[i - 1]
      return y0 + ((speed - x0) / (x - x0)) * (y - y0)
    }
  }
  return points[points.length - 1][1]
}

// Sim/Car/Car.cpp, RLConst.h. Inputs use local axes (Y up, -Z forward).
export const JUMP_IMPULSE = (875 / 3) * UU
export const JUMP_MIN = 0.025
export const JUMP_MAX = 0.2
export const FLIP_TIME = 0.65
export const ANGULAR_LIMIT = 5.5
export const FLIP_ROLL_STEP = 260 / 120
const TORQUE_SCALE = (2 * Math.PI * 1000) / 65536

export function updateBoost(c, pressed, dt, grounded = c.onGround) {
  c.boosting = c.boost > 0 && (!!pressed || (c.boosting && c.boostTime < 0.1 - 1e-9))
  c.boostTime = c.boosting ? c.boostTime + dt : 0
  if (!c.boosting) return 0
  c.boost = Math.max(0, c.boost - (100 / 3) * dt)
  if (c.boost < 1e-9) c.boost = 0
  return ((grounded ? 2975 : 3175) / 3) * UU
}

export function updateSupersonic(c, dt) {
  const cutoff = c.supersonic && c.supersonicTime < 1 - 1e-9 ? 2100 : 2200
  c.supersonic = c.v.lengthSq() >= (cutoff * UU) ** 2
  c.supersonicTime = c.supersonic ? c.supersonicTime + dt : 0
}

export function jumpAccel(time) {
  return (4375 / 3) * UU * (time < JUMP_MIN - 1e-9 ? 0.62 : 1)
}

export function airTorque(w, pitch, yaw, roll, dt) {
  const scale = dt * TORQUE_SCALE
  w.x += scale * (130 * pitch - 30 * w.x * (1 - Math.abs(pitch)))
  w.y += scale * (95 * yaw - 20 * w.y * (1 - Math.abs(yaw)))
  w.z += scale * (400 * roll - 50 * w.z)
}

// A backward dodge is defined relative to actual travel. A front flip in
// reverse gets the stronger impulse, a backflip while reversing does not.
export function dodgeImpulse(out, speed, forward, lateral) {
  const backwards = Math.abs(speed) < 100 * UU ? forward < 0 : speed >= 0 !== forward >= 0
  const ratio = Math.abs(speed) / MAX_SPEED
  const longitudinal = backwards ? (1 + 1.5 * ratio) * (16 / 15) : 1
  const side = 1 + 0.9 * ratio
  out
    .set(
      Math.abs(lateral) < 0.1 ? 0 : lateral * side,
      0,
      Math.abs(forward) < 0.1 ? 0 : -forward * longitudinal,
    )
    .multiplyScalar(500 * UU)
  return out
}

export function flipTorque(c, pitch, yaw, roll, dt) {
  const a = c.flipAxis
  const cancel = pitch * a.x < 0 ? Math.min(Math.abs(pitch), 1) : 0
  // The source scales torque by the inverse tick duration relative to 120 Hz.
  c.spin.x += (224 / 120) * a.x * (1 - cancel)
  c.spin.z += FLIP_ROLL_STEP * a.z
  if (cancel || !a.lengthSq()) airTorque(c.spin, 0, yaw, roll, dt)
  c.cancelled = cancel === 1
}
