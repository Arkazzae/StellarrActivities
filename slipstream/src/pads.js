// Adapted from RocketSim Sim/BoostPad/BoostPad.cpp (MIT, ZealanL).
import { Vector3 } from './math.js'
import { CHASSIS } from './field.js'
import { UU } from './rocketPhysics.js'

const sizes = [CHASSIS.width, CHASSIS.height, CHASSIS.length]
const extent = new Vector3(),
  axis = new Vector3()
function touches(c, pad) {
  const x = Math.abs(c.p.x - pad.x),
    z = Math.abs(c.p.z - pad.z)
  if (pad.locked !== c.team) {
    // First contact uses the centre of the car against a cylinder.
    return Math.abs(c.p.y) < 95 * UU && x * x + z * z < ((pad.big ? 208 : 144) * UU) ** 2
  }
  // The pad stays locked while the two bounding boxes overlap, even
  // if the driver leaves the pickup cylinder while it recharges.
  extent.setScalar(0)
  for (let i = 0; i < 3; i++) {
    axis
      .setScalar(0)
      .setComponent(i, sizes[i] / 2)
      .applyQuaternion(c.q)
    extent.x += Math.abs(axis.x)
    extent.y += Math.abs(axis.y)
    extent.z += Math.abs(axis.z)
  }
  const radius = (pad.big ? 160 : 120) * UU
  return x < radius + extent.x && z < radius + extent.z && c.p.y - extent.y < 64 * UU && c.p.y + extent.y > 0
}

export function updatePads(pads, cars, dt, event) {
  for (const pad of pads) {
    pad.cool = Math.max(0, pad.cool - dt)
    let locked
    for (const c of cars) {
      if (!c.demoTime && c.boost < 100 && touches(c, pad)) locked = c
    }
    pad.locked = locked?.team
    if (!locked || pad.cool > 1e-9) continue
    locked.boost = Math.min(100, locked.boost + (pad.big ? 100 : 12))
    pad.cool = pad.big ? 10 : 4
    event('pad', locked, pad.big ? 100 : 12)
  }
}
