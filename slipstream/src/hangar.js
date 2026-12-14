import * as shape from 'zorzajs/geometry'
import { MathUtils, PerspectiveCamera } from './math.js'
import { V, TAU, random, mesh, group, basic, paint, box, cyl, beam, glow, bake, shadow } from './art.js'
import { car } from './drive.js'
import { RIDE, CAR_SCALE } from './field.js'
import { FRONT_Z, REAR_Z, HUB_X } from './tyres.js'

function turntable(scene) {
  const deck = mesh(
    scene,
    shape.circle(1.62, 128),
    paint(0x243b62, 0.78, 0.22, { clearcoat: 1, clearcoatRoughness: 0.18 }),
  )
  deck.rotation.x = -Math.PI / 2
  const base = group(scene)
  const gun = paint(0x202e4c, 0.76, 0.53),
    black = paint(0x070c19, 0.71, 0.54),
    steel = paint(0x495d7c, 0.72, 0.53)
  const mint = basic(0x64eaff),
    white = basic(0xd0faff),
    faint = basic(0x357bb7),
    amber = basic(0xff9254)
  const disc = (m, r, h, y) => cyl(base, m, r, h, 0, y, 0, 144)
  disc(gun, 1.67, 0.11, -0.056)
  disc(black, 1.715, 0.08, -0.075)
  disc(mint, 1.665, 0.025, -0.119)
  disc(gun, 1.68, 0.17, -0.219)
  disc(black, 1.81, 0.045, -0.284)
  disc(steel, 1.84, 0.04, -0.313)
  const arc = (m, r, w, a = 0, len = TAU, y = 0.001) => {
    mesh(base, shape.ring(r, r + w, Math.max(3, Math.ceil(len * 32)), 1, a, len), m, 0, y).rotation.x =
      -Math.PI / 2
  }
  arc(black, 1.43, 0.017)
  arc(faint, 1.454, 0.002)
  arc(black, 1.525, 0.08)
  arc(steel, 1.603, 0.006)
  for (let i = 0; i < 12; i++) {
    const a = (TAU * i) / 12
    arc(i % 3 === 0 ? white : mint, 1.555, 0.014, a + 0.014, TAU / 12 - 0.028, 0.002)
    arc(gun, 1.48, 0.018, a + 0.035, 0.46)
    arc(steel, 1.49, 0.008, a + 0.036, 0.055, 0.002)
    arc(black, 1.6, 0.068, a, 0.022, 0.002)
    arc(amber, 1.625, 0.022, a + 0.01, 0.018, 0.003)
    for (let j = 0; j < 20; j++)
      arc(j % 5 === 0 ? white : faint, 1.45, j % 5 === 0 ? 0.025 : 0.011, a + (TAU * j) / 240, 0.004, 0.003)
  }
  const floor = paint(0x0c142e, 0.68, 0.93)
  box(base, floor, 60, 0.2, 11, 0, -0.439, -1.23)
  for (let i = 0; i < 36; i++) {
    const pivot = group(base)
    pivot.rotation.y = (TAU * (i + 0.5)) / 36
    box(pivot, gun, 0.32, 0.052, 0.5, 0, -0.32, 1.98)
    box(pivot, black, 0.023, 0.01, 8, 0, -0.333, 6.27)
    box(pivot, i % 3 ? faint : mint, 0.27, 0.005, 0.014, 0, -0.292, 2.16)
    if (i % 3 === 1) box(pivot, mint, 0.024, 0.01, 2.26, 0, -0.332, 4.35)
  }
  bake(base)
  shadow(scene, 2.85, 2.85, 0.78).position.y = 0.006
}

// The outer docks share a single draw call, including each lit cabin.
// Cool, higher blacks in the distance stand in for the intervening haze.
function docks(scene) {
  const rand = random(936)
  const blocks = []
  function block(x, y, z, width, height, depth, tint, tilt = 0) {
    blocks.push({ x, y, z, width, height, depth, tint, tilt })
  }
  const decks = [
    { depth: 46, step: 0.53, hull: 0x203568, rim: 0x385887, glass: 0x112651, light: 0x5384b9 },
    { depth: 31, step: 0.71, hull: 0x102556, rim: 0x29416c, glass: 0x0a1840, light: 0x549dd6 },
    { depth: 20, step: 0.98, hull: 0x0c1937, rim: 0x273b63, glass: 0x060f23, light: 0x68cdee },
  ]
  for (const [layer, { depth, step, hull, rim, glass, light }] of decks.entries()) {
    // Leave a valley beneath the planet's limb and step up at the pylons.
    for (let u = -15; u < 11; u += step * (0.74 + rand() * 0.65)) {
      const z = -depth - rand() * 4
      const scale = (4 - z) / 28
      const x = u * scale,
        w = step * (0.49 + rand() * 0.72) * scale
      const shoulder = MathUtils.smoothstep(Math.abs(u + 0.75), 2.8, 6.4)
      const roof = 1.1 - scale * (2.34 + 0.26 * layer - shoulder * 0.78 - rand() * 0.89)
      const level = 0.111 * scale
      const section = (dx, dy, width, height, color, dz = 0) =>
        block(x + w * dx, roof + dy * level, z + dz * scale, w * width, level * height, 0.048 * scale, color)
      block(x, roof - 2 * scale, z - 0.32 * scale, w, 4 * scale, 0.64 * scale, hull)
      section(0, -0.15, 1.04, 0.31, rim, 0.02)
      section(-0.39, -7, 0.076, 13, glass, 0.02)
      const offset = (rand() - 0.5) * 0.31
      if (rand() > 0.37) {
        const height = 0.06 + rand() * 0.23
        block(
          x + w * offset,
          roof + height * scale * 0.5,
          z - 0.24 * scale,
          w * 0.58,
          height * scale,
          0.41 * scale,
          hull,
        )
        section(offset, height / 0.111, 0.61, 0.23, rim)
      }
      const cols = 4 + Math.floor(rand() * 5)
      const rows = 2 + Math.floor(rand() * 5)
      for (let row = 0; row < rows; row++) {
        const y = -1.01 - row * 1.11
        if (row % 3 === 0) section(0.046, y, 0.79, 0.63, glass, 0.022)
        const tint = layer && rand() > 0.84 ? 0xf6a265 : light
        if (rand() < 0.16) section(0.101, y, 0.52, 0.146, tint, 0.062)
        else
          for (let j = 0; j < cols; j++) {
            if (rand() < 0.58) continue
            section(-0.32 + ((j + 0.5) * 0.75) / cols, y, 0.47 / cols, 0.246, tint, 0.062)
          }
      }
      // Cantilevered transfer platforms with a recessed service bay.
      if (layer && rand() > 0.5) {
        section(0.12, -3.64, 1.34, 0.55, rim, 0.116)
        section(0.12, -4.01, 1.19, 0.38, glass, 0.117)
        section(0.45, -3.64, 0.47, 0.177, light, 0.157)
      }
    }
  }

  // Observation galleries and navigation beacons frame the open sky.
  for (const [x, y, z, scale] of [
    [-6.38, -0.03, -21, 1],
    [-3.23, -0.68, -23, 0.58],
    [4.42, -0.24, -23, 0.85],
    [7, 0.11, -22, 1.07],
    [-10.2, 0.05, -20, 0.89],
  ]) {
    const part = (dx, dy, w, h, color, dz = 0, tilt = 0) =>
      block(x + dx * scale, y + dy * scale, z + dz * scale, w * scale, h * scale, 0.18 * scale, color, tilt)
    part(0, -1.45, 0.45, 2.6, 0x101d39)
    part(-0.14, -1.44, 0.076, 2.5, 0x2d4976, 0.03)
    part(0.09, -0.635, 0.028, 0.61, 0x488ada, 0.065)
    part(0, -0.023, 0.091, 0.49, 0x12244a)
    for (const s of [-1, 1]) {
      part(s * 0.244, -0.332, 0.057, 0.341, 0x21345a, 0.028, -s * 0.7)
      part(s * 0.069, 0.19, 0.023, s > 0 ? 0.54 : 0.31, 0x3c5177)
    }
    part(0, -0.108, 0.83, 0.216, 0x08122c, 0.085)
    part(0, -0.184, 0.875, 0.044, 0x324d74, 0.121)
    part(0, 0.014, 0.76, 0.057, 0x314973, 0.122)
    part(0, 0.049, 0.57, 0.013, 0x79a9da, 0.134)
    for (let i = -4; i <= 4; i++) part(0.083 * i, -0.068, 0.065, 0.046, i % 4 ? 0x3b7ea9 : 0x8dd4ee, 0.132)
    part(0.069, 0.467, 0.047, 0.043, 0xff7947)
    glow(scene, 0xff5d2e, x + 0.069 * scale, y + 0.467 * scale, z + 0.14, 0.39, 0.25, 0.94)
  }
  const city = shape.createModel()
  const blockGeo = shape.box()
  for (const { x, y, z, width, height, depth, tint, tilt } of blocks)
    city.add(blockGeo, {
      position: [x, y, z],
      scale: [width, height, depth],
      rotation: [0, 0, tilt],
      color: tint,
    })
  mesh(scene, city.toMeshInput('docks'), basic(0xffffff))
}

function structure(scene) {
  const rail = group(scene)
  const navy = paint(0x0e1831, 0.66, 0.29),
    alloy = paint(0x2d405d, 0.69, 0.68),
    inset = paint(0x050b17, 0.6, 0.35)
  const light = basic(0x77edff),
    white = basic(0xd6faff),
    accent = basic(0xff8850),
    strip = basic(0x156cdf)
  for (let i = -7; i <= 7; i++) {
    const frame = group(rail, i * 2.35, 0, -6.8)
    box(frame, navy, 2.3, 0.65, 0.76, 0, -0.14)
    box(frame, alloy, 2.31, 0.064, 0.83, 0, 0.17)
    box(frame, inset, 2.21, 0.08, 0.04, 0, 0.12, 0.427)
    box(frame, strip, 2.16, 0.024, 0.048, 0, 0.123, 0.45)
    box(frame, navy, 0.28, 0.45, 0.5, -1.16, 0.13, 0.22)
    box(frame, i % 3 === 0 ? accent : white, 0.16, 0.043, 0.045, -1.16, 0.29, 0.49)
    for (let j = 0; j < 6; j++)
      box(frame, alloy, 0.12, 0.17, 0.052, j * 0.24 - 0.58, -0.06, 0.4).rotation.z = -0.42
    if (i === 2 || i === -2) {
      const sign = Math.sign(i)
      const girder = group(frame, -sign * 0.55, 0, 0.03)
      girder.scale.x = sign
      beam(girder, navy, V(0, -0.3), V(-2.2, 5.6), 0.54, 0.59)
      beam(girder, alloy, V(-0.21, -0.3, 0.3), V(-2.41, 5.6, 0.3), 0.12, 0.13)
      beam(girder, light, V(-0.16, 0.22, 0.33), V(-1.6, 4.03, 0.33), 0.036, 0.025)
      beam(girder, strip, V(0.13, -0.3, 0.316), V(-1.96, 5.3, 0.316), 0.066, 0.028)
      box(girder, navy, 0.82, 0.39, 0.82, -0.025, 0.217, 0.022)
      for (let j = 0; j < 7; j++) {
        const y = 0.42 + j * 0.36,
          x = -0.36 * (y + 0.19)
        box(girder, alloy, 0.32, 0.073, 0.68, x, y, 0.04).rotation.z = 0.356
        box(girder, accent, 0.07, 0.035, 0.02, x + 0.086, y + 0.03, 0.388).rotation.z = 0.356
      }
    }
  }
  docks(scene)
  bake(rail)
  for (let j = -4; j <= 4; j++)
    glow(scene, j % 3 === 1 ? 0xff7733 : 0x178fff, j * 2.35 - 1.16, 0.3, -6.27, 2.4, 0.62, 0.65)
}

export function makeHangar(scene, actor, player, space, fx) {
  const camera = new PerspectiveCamera(33, 1, 0.04, 1900)
  turntable(scene)
  structure(scene)
  const footprints = group(scene)
  const patch = shadow(footprints, 0.41, 0.59, 0.93)
  for (const side of [-1, 1])
    for (const axle of [FRONT_Z, REAR_Z]) {
      const tyre = side === -1 && axle === FRONT_Z ? patch : patch.clone()
      tyre.position.set(side * HUB_X * CAR_SCALE, 0.013, axle * CAR_SCALE)
      footprints.add(tyre)
    }
  const target = V(0, 0.334, 0),
    up = V(0, 1, 0)
  const c = car(0)
  c.p.set(0, RIDE, 0)
  let yaw = 2.21,
    angle = yaw,
    auto = true,
    inPreview = false,
    previewBlend = 0
  const stage = document.querySelector('#showcase')
  let dragging = false,
    prev = 0
  function rotate(amount) {
    auto = false
    angle += amount
  }
  stage.onpointerdown = (e) => {
    if (e.button !== 0) return
    stage.setPointerCapture(e.pointerId)
    prev = e.clientX
    dragging = true
    stage.classList.add('rotating')
  }
  stage.onpointermove = (e) => {
    if (!dragging || !stage.hasPointerCapture(e.pointerId)) return
    rotate(((e.clientX - prev) * 5) / stage.clientWidth)
    prev = e.clientX
  }
  stage.onlostpointercapture = () => {
    dragging = false
    stage.classList.remove('rotating')
  }
  function preview(on) {
    if (inPreview === on) return
    inPreview = on
    auto = !on
    angle = on ? 1.12 : 2.21
    fx.reset()
  }
  function orientation(t, dt, profile) {
    yaw = MathUtils.damp(yaw, angle + (auto && !profile.still ? 0.095 * Math.sin(t * 0.34) : 0), 10, dt)
    return yaw
  }
  function draw(t, dt, render, profile) {
    if (actor.parent !== scene) scene.add(actor)
    space(profile.still ? 0 : t)
    const area = stage.getBoundingClientRect(),
      width = innerWidth,
      height = innerHeight
    previewBlend = MathUtils.damp(previewBlend, inPreview ? 1 : 0, 9, dt)
    const span =
      Math.max((1.79 * height) / area.height, (2.56 * height) / area.width) * (1 + 0.67 * previewBlend)
    const dist = span / (2 * Math.tan((camera.fov * Math.PI) / 360))
    const offsetX = width * 0.5 - (area.left + area.width * (0.5 - 0.196 * previewBlend))
    const offsetY = height * 0.5 - (area.top + area.height * 0.5)
    camera.setViewOffset(width, height, offsetX, offsetY, width, height)
    camera.position.set(0, target.y + dist * 0.196, dist * 0.981)
    camera.lookAt(target)
    c.q.setFromAxisAngle(up, orientation(t, dt, profile))
    footprints.quaternion.copy(c.q)
    c.boosting = inPreview
    player.update(c, profile.still && !inPreview ? 0 : t)
    if (inPreview) fx.preview(c, camera, dt, t)
    render(0, camera)
  }
  return {
    draw,
    orientation,
    rotate,
    preview,
    reset() {
      preview(false)
      angle = 2.21
      auto = true
    },
  }
}
