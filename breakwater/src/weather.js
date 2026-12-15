import { HEIGHT, SCALE } from './world.js'

// Each emitter releases one small patch per frame. Patches sample the live
// field before spawning, so removing a ceiling opens the room to precipitation.
const patches = 6
export const weatherKinds = [
  {
    name: 'rain', maxEmitters: patches, capacity: 640,
    shape: { kind: 'box', size: [1.8, 3.8, 1.8] },
    direction: [.058, -1, .018], speed: [10.5, 14], spread: .012,
    life: [.59, .82], ground: { kill: true },
    align: 'velocity', stretch: .024, size: [.011, .022],
    blend: 'premultiplied',
    color: [[0, .74, .83, .91, 0], [.1, 1.11, 1.25, 1.38, .32], [.8, .91, 1.02, 1.18, .24], [1, .86, .96, 1.11, 0]],
  },
  {
    name: 'splash', maxEmitters: 4, capacity: 64,
    spread: 1.1, speed: [.58, 1.58], gravity: [0, -12, 0],
    life: [.095, .2], ground: { kill: true }, size: [.018, .052],
    align: 'velocity', stretch: .026,
    color: [[0, 1.29, 1.49, 1.66, .5], [1, .79, .95, 1.18, 0]],
  },
  {
    name: 'snow', maxEmitters: patches, capacity: 560,
    shape: { kind: 'box', size: [2, 4.8, 2] },
    direction: [.21, -1, .095], spread: .29, speed: [1.1, 2.1],
    turbulence: { amplitude: .18, frequency: .42 },
    life: [2.4, 3.5], ground: { kill: true }, size: [.025, .078],
    blend: 'premultiplied',
    color: [[0, 1, 1, 1, 0], [.15, 1.45, 1.52, 1.63, .85], [.72, 1.16, 1.24, 1.34, .81], [1, 1, 1.12, 1.23, 0]],
  },
]

function roof(world, x, z, floor) {
  const i = Math.floor(x * SCALE), k = Math.floor(z * SCALE)
  if (i < 0 || i >= world.width || k < 0 || k >= world.depth) return false
  for (let y = Math.max(-(world.earth?.depth??0), Math.floor(floor * SCALE)); y < HEIGHT; y++) {
    if (world.get(i, y, k)) return true
  }
  return false
}

export function createWeather(scene, world) {
  const fx = scene.particles
  const drops = [], splashes = []
  let active = 'clear', amount = 0, impacts = 0

  function change(type) {
    for (const id of drops) fx.removeEmitter(id, true)
    for (const id of splashes) fx.removeEmitter(id, true)
    drops.length = splashes.length = 0
    active = type
    amount = impacts = 0
    if (type === 'clear') return
    for (let i = 0; i < patches; i++) drops.push(fx.addEmitter(type))
    if (type === 'rain') for (let i = 0; i < 4; i++) splashes.push(fx.addEmitter('splash'))
  }

  return function weather(type, eye, dt, density=1) {
    if (type !== 'rain' && type !== 'snow') type = 'clear'
    // Sample diagonally so the narrow utility wires above the road do not
    // turn the weather off for a single frame when crossing under them.
    if (type !== 'clear' && roof(world, eye[0], eye[2], eye[1]) &&
      (roof(world, eye[0] + .32, eye[2] + .32, eye[1]) || roof(world, eye[0] - .32, eye[2] - .32, eye[1]))) {
      type = 'clear'
    }
    if (type !== active) change(type)
    if (type === 'clear' || !(dt > 0)) return

    const rain = type === 'rain'
    const step = Math.min(dt, .067)*density
    amount += step * (rain ? 3800 : 850) / patches
    const count = Math.floor(amount)
    amount -= count
    if (!count) return
    // Stratify the air around the camera by sector, keeping the closest
    // droplets away from the near plane. Turbulence and streak orientation
    // are handled by the engine's particle shader.
    const phase = Math.random() * Math.PI * 2
    for (let i = 0; i < patches; i++) {
      const angle = phase + i * Math.PI * 2 / patches
      const radius = 1.6 + Math.sqrt(Math.random()) * 8
      const x = eye[0] + Math.sin(angle) * radius
      const z = eye[2] + Math.cos(angle) * radius
      if (roof(world, x, z, .6) || roof(world, x + .91, z + .91, .6) || roof(world, x - .91, z - .91, .6)) continue
      fx.setEmitterPosition(drops[i], x, eye[1] + (rain ? 3.8 : 2), z)
      fx.burst(drops[i], count)
    }
    if (!rain) return
    impacts += step * 90
    const n = Math.min(Math.floor(impacts), splashes.length)
    impacts -= Math.floor(impacts)
    for (let i = 0; i < n; i++) {
      const x = eye[0] + (Math.random() - .5) * 13
      const z = eye[2] + (Math.random() - .5) * 13
      if (x < 0 || z < 0 || x >= world.width / SCALE || z >= world.depth / SCALE || roof(world, x, z, 0)) continue
      fx.setEmitterPosition(splashes[i], x, .025, z)
      fx.burst(splashes[i], 3)
    }
  }
}
