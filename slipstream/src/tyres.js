import { CAR_SCALE } from './field.js'

// Model-space pivot positions and tyre envelope. The rolling centre,
// shoulder and outside rim have different radii and half-widths.
export const HUB_X = 0.977
export const HUB_Y = -0.204
export const FRONT_Z = -1.125
export const REAR_Z = 1.14

export function tyreExtent(axial, radial) {
  return Math.max(
    0.446 * radial + 0.163 * axial,
    0.441 * radial + 0.22 * axial,
    0.325 * radial + 0.262 * axial,
    0.026 * radial + 0.275 * axial,
  )
}

// Distance from chassis centre to the lowest tyre in world units.
// The supplied surface normal is expressed in the chassis frame.
export function tyreSupport(normal) {
  const { x, y, z } = normal
  const axial = Math.abs(x)
  const axle = z > 0 ? FRONT_Z : REAR_Z
  const extent = tyreExtent(axial, Math.hypot(y, z))
  return CAR_SCALE * (extent + HUB_X * axial - HUB_Y * y - axle * z)
}
