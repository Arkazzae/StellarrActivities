import * as T from 'three'
import {
  V,
  TAU,
  mesh,
  group,
  basic,
  paint,
  plane,
  box,
  ring,
  cyl,
  beam,
  glow,
  bake,
  texture,
  shadow,
} from './art.js'
import { paintwork } from './liveries.js'
import { roofClearance } from './drive.js'
import { CAR_SCALE, boundary } from './game.js'
import { FRONT_Z, REAR_Z, HUB_X, HUB_Y, tyreExtent } from './tyres.js'

const MODEL_RIDE = 0.65

const carbon = paint(0x121829, 0.39, 0.33),
  rubber = paint(0x10121a, 0.04, 0.79)
const shadowMetal = paint(0x30374c, 0.82, 0.22),
  chrome = paint(0x9eaabc, 0.84, 0.21)
const dark = paint(0x060915, 0.18, 0.47),
  ivory = paint(0xe4f6ff, 0.34, 0.28)
const windshield = new T.MeshPhysicalMaterial({
  color: 0x0d1e38,
  metalness: 0.67,
  roughness: 0.088,
  clearcoat: 1,
  clearcoatRoughness: 0.071,
  envMapIntensity: 1.55,
})
const brake = basic(0xff1524),
  lamp = basic(0xfffefa),
  red = paint(0xaa0313, 0.32, 0.28, { emissive: 0xff0022, emissiveIntensity: 0.24 })

// Loft between cross sections. Every longitudinal edge can have a hard
// crease, with smooth shading in the direction of travel.
function loft(parent, mat, rows, close = false) {
  const pos = [],
    index = [],
    uv = []
  const n = rows.length,
    m = rows[0].length
  for (let i = 1; i < m + (close ? 1 : 0); i++) {
    for (let k = 0; k < n; k++) {
      const row = rows[k],
        j = pos.length / 3
      pos.push(...row[i - 1], ...row[i % m])
      uv.push(0, k / (n - 1), 1, k / (n - 1))
      if (k) index.push(j - 2, j - 1, j, j - 1, j + 1, j)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  mat.side = T.DoubleSide
  return mesh(parent, geo, mat)
}
function shell(parent, m, sections) {
  return loft(
    parent,
    m,
    sections.map(([z, w, bottom, y, top]) => [
      [-w * 0.88, bottom, z],
      [-w, bottom + 0.12, z],
      [-w, y - 0.082, z],
      [-w * 0.94, y, z],
      [-w * 0.79, top, z],
      [w * 0.79, top, z],
      [w * 0.94, y, z],
      [w, y - 0.082, z],
      [w, bottom + 0.12, z],
      [w * 0.88, bottom, z],
    ]),
    true,
  )
}
const exhaustTexture = texture(128, 128, (c) => {
  c.fillStyle = '#06102b'
  c.fillRect(0, 0, 128, 128)
  c.translate(64, 64)
  for (let j = 0; j < 20; j++) {
    c.rotate(TAU / 20)
    c.fillStyle = '#507095'
    c.fillRect(-2, 24, 4, 36)
    c.fillStyle = '#8feaff'
    c.fillRect(-1, 34, 2, 18)
  }
  c.fillStyle = '#7ed6ff'
  c.beginPath()
  c.arc(0, 0, 18, 0, TAU)
  c.fill()
})

const headlight = basic(0xecfcff)
const lens = basic(0xff9f95)
const tireBlock = paint(0x282b36, 0.02, 0.71)
const satin = paint(0x52596c, 0.66, 0.31)
const rotor = paint(0x545e70, 0.76, 0.45)
const jetCore = basic(0xffffff, { map: exhaustTexture })

// One small twill tile serves the splitter, wing and undertray. Project it
// in body space after batching so the weave has a consistent physical size.
const weaveMap = texture(64, 64, (ctx) => {
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const along = ((x + y) & 3) < 2
      for (let t = 0; t < 8; t++) {
        const c = (along ? 14 : 27) + (t % 2 ? 3 : 0) + Math.round(9 * Math.sin((t * Math.PI) / 8))
        ctx.fillStyle = 'rgb(' + c + ',' + (c + 5) + ',' + (c + 18) + ')'
        if (along) ctx.fillRect(x * 8 + t, y * 8, 1, 8)
        else ctx.fillRect(x * 8, y * 8 + t, 8, 1)
      }
    }
  }
})
weaveMap.wrapS = weaveMap.wrapT = T.RepeatWrapping
const weave = paint(0xffffff, 0.42, 0.32, { map: weaveMap, side: T.DoubleSide })
function carbonFinish(body) {
  const part = body.children.find((part) => part.material === carbon)
  if (!part) return
  const { position, normal, uv } = part.geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(normal.getX(i)),
      y = Math.abs(normal.getY(i)),
      z = Math.abs(normal.getZ(i))
    const u = x > y && x > z ? position.getZ(i) : position.getX(i)
    const v = y > x && y > z ? position.getZ(i) : position.getY(i)
    uv.setXY(i, (u - v) * 4, (u + v) * 4)
  }
  part.material = weave
}

const honeycomb = paint(0xffffff, 0.17, 0.64, {
  map: texture(384, 224, (c, w, h) => {
    c.fillStyle = '#080b14'
    c.fillRect(0, 0, w, h)
    for (let y = -1; y <= 8; y++) {
      for (let x = (y & 1) * 16; x <= w + 16; x += 32) {
        const cy = y * 28
        const gradient = c.createLinearGradient(0, cy - 18, 0, cy + 18)
        gradient.addColorStop(0, '#151c28')
        gradient.addColorStop(0.52, '#303948')
        gradient.addColorStop(1, '#74829a')
        c.strokeStyle = gradient
        c.beginPath()
        for (let j = 0; j < 6; j++) {
          const a = (j * TAU) / 6
          c.lineTo(x + 16 * Math.sin(a), cy + 16 * Math.cos(a))
        }
        c.closePath()
        c.lineWidth = 3.8
        c.stroke()
      }
    }
  }),
  side: T.DoubleSide,
})
honeycomb.map.wrapS = honeycomb.map.wrapT = T.RepeatWrapping
function grille(body, w, h, x, y, z, pitch = 0.05) {
  const face = plane(body, honeycomb, w, h, x, y, z)
  const { uv } = face.geometry.attributes
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) * w) / (12 * pitch), (uv.getY(i) * h) / (7 * pitch))
  }
  return face
}

// Keep the rubber markings on the curved shoulder, so the lettering
// follows the wheel into a slide and the sidewall still catches rim light.
const sidewall = paint(0xffffff, 0.045, 0.69, {
  map: texture(512, 512, (c) => {
    c.fillStyle = '#141724'
    c.fillRect(0, 0, 512, 512)
    c.translate(256, 256)
    for (const [radius, color] of [
      [191, '#333847'],
      [195, '#262d3d'],
      [232, '#343944'],
    ]) {
      c.beginPath()
      c.arc(0, 0, radius, 0, TAU)
      c.strokeStyle = color
      c.lineWidth = 2
      c.stroke()
    }
    for (let side = 0; side < 2; side++) {
      const label = side ? 'GT  •  RADIAL' : 'SLIPSTREAM'
      c.font = 'italic 900 29px Arial, sans-serif'
      c.fillStyle = '#d9dde1'
      c.textAlign = 'center'
      for (let j = 0; j < label.length; j++) {
        c.save()
        c.rotate((j - (label.length - 1) / 2) * 0.109)
        c.fillText(label[j], 0, -202, 22)
        c.restore()
      }
      for (let j = 0; j < 20; j++) {
        c.save()
        c.rotate(0.82 + j * 0.08)
        c.fillStyle = j < 3 ? '#dddfe6' : '#535866'
        c.transform(1, 0, -0.46, 1, -97, 0)
        c.fillRect(-4, -217, j < 3 ? 10 : 4, 13)
        c.restore()
      }
      c.rotate(Math.PI)
    }
  }),
})

// Turn a cross-section around the wheel axle. A hollow barrel, recessed
// drilled disc and dished spokes give the rim depth from oblique views.
function wheel(proto, rim, model) {
  const g = group(proto)
  function turn(material, profile, segments = 48) {
    const geo = new T.LatheGeometry(
      profile.map(([x, r]) => new T.Vector2(r, x)),
      segments,
    )
    geo.rotateZ(-Math.PI / 2)
    if (material === sidewall) {
      const { position, uv } = geo.attributes
      for (let i = 0; i < position.count; i++) {
        uv.setXY(i, 0.5 - position.getZ(i) / 0.89, 0.5 + position.getY(i) / 0.89)
      }
    }
    mesh(g, geo, material)
  }
  turn(rubber, [
    [-0.18, 0.255],
    [-0.217, 0.298],
    [-0.238, 0.361],
    [-0.215, 0.405],
    [-0.181, 0.426],
    [0.181, 0.426],
  ])
  turn(sidewall, [
    [0.181, 0.426],
    [0.214, 0.412],
    [0.23, 0.396],
    [0.24, 0.369],
    [0.237, 0.345],
    [0.229, 0.319],
    [0.215, 0.305],
  ])
  turn(shadowMetal, [
    [0.209, 0.323],
    [0.24, 0.324],
    [0.254, 0.296],
    [0.233, 0.274],
    [-0.17, 0.263],
    [-0.191, 0.269],
  ])
  turn(chrome, [
    [0.239, 0.324],
    [0.256, 0.319],
    [0.261, 0.307],
    [0.25, 0.3],
  ])
  turn(rim, [
    [0.25, 0.298],
    [0.254, 0.292],
    [0.242, 0.283],
  ])
  cyl(g, carbon, 0.27, 0.04, -0.165, 0, 0, 32).rotation.z = Math.PI / 2
  cyl(g, rotor, 0.171, 0.025, -0.198, 0, 0, 16).rotation.z = Math.PI / 2
  cyl(g, rotor, 0.233, 0.029, 0.104, 0, 0, 36).rotation.z = Math.PI / 2
  cyl(g, shadowMetal, 0.099, 0.185, 0.089, 0, 0).rotation.z = Math.PI / 2
  turn(
    chrome,
    [
      [0.164, 0.082],
      [0.205, 0.09],
      [0.22, 0.074],
      [0.211, 0.057],
    ],
    20,
  )
  cyl(g, carbon, 0.066, 0.061, 0.194, 0, 0, 12).rotation.z = Math.PI / 2
  cyl(g, rim, 0.033, 0.012, 0.226, 0, 0, 6).rotation.z = Math.PI / 2
  for (let i = 0; i < 36; i++) {
    const a = (i * TAU) / 36,
      r = i % 2 ? 0.178 : 0.211
    mesh(g, new T.CircleGeometry(0.013, 6), dark, 0.12, r * Math.cos(a), r * Math.sin(a)).rotation.y =
      Math.PI / 2
  }
  const spokes = model === 'atlas' ? 8 : model === 'vector' ? 7 : 5
  if (model === 'atlas') {
    turn(carbon, [
      [0.242, 0.323],
      [0.271, 0.316],
      [0.273, 0.268],
      [0.217, 0.256],
    ])
    turn(rim, [
      [0.273, 0.284],
      [0.28, 0.275],
      [0.273, 0.268],
    ])
    for (let i = 0; i < 16; i++) {
      const t = (TAU * i) / 16
      cyl(g, chrome, 0.012, 0.014, 0.284, 0.296 * Math.cos(t), 0.296 * Math.sin(t), 6).rotation.z =
        Math.PI / 2
    }
  }
  for (let i = 0; i < spokes; i++) {
    const blade = group(g)
    blade.rotation.x = (i * TAU) / spokes
    const spoke = (mat, path) =>
      loft(
        blade,
        mat,
        path.map(([x, y, z, width]) => [
          [x - 0.04, y, z - width],
          [x - 0.008, y, z - width],
          [x, y, z - width * 0.72],
          [x, y, z + width * 0.72],
          [x - 0.008, y, z + width],
          [x - 0.04, y, z + width],
        ]),
        true,
      )
    cyl(blade, chrome, 0.011, 0.023, 0.222, 0.054, 0, 6).rotation.z = Math.PI / 2
    if (model === 'atlas') {
      spoke(carbon, [
        [0.212, 0.063, 0.009, 0.029],
        [0.243, 0.178, 0.028, 0.051],
        [0.265, 0.275, 0.042, 0.039],
      ])
      beam(blade, satin, V(0.226, 0.097, 0.015), V(0.259, 0.232, 0.035), 0.012, 0.034)
    } else if (model === 'vector') {
      spoke(chrome, [
        [0.212, 0.065, 0, 0.028],
        [0.245, 0.165, 0.053, 0.019],
        [0.256, 0.248, 0.127, 0.042],
      ])
      beam(blade, rim, V(0.243, 0.15, 0.046), V(0.26, 0.247, 0.122), 0.011)
    } else {
      spoke(satin, [
        [0.215, 0.059, 0, 0.036],
        [0.231, 0.135, 0.021, 0.043],
        [0.254, 0.181, 0.034, 0.031],
      ])
      for (const s of [-1, 1]) {
        spoke(chrome, [
          [0.213, 0.071, 0.024 * s, 0.012],
          [0.248, 0.156, 0.025 + 0.026 * s, 0.017],
          [0.26, 0.2, 0.034 + 0.049 * s, 0.014],
          [0.256, 0.275 - 0.012 * s, 0.03 + 0.092 * s, 0.019],
        ])
      }
    }
  }
  for (let i = 0; i < 29; i++) {
    const block = group(g)
    block.rotation.x = (i * TAU) / 29
    if (model === 'atlas') {
      for (const s of [-1, 1]) {
        box(block, tireBlock, 0.197, 0.048, 0.068, s * 0.118, 0.421, 0).rotation.y = s * 0.31
        if (i % 2) box(block, rubber, 0.048, 0.039, 0.064, 0.211 * s, 0.412, 0)
      }
      continue
    }
    for (const s of [-1, 1]) {
      box(block, tireBlock, 0.159, 0.017, 0.068, s * 0.078, 0.43, 0).rotation.y = s * 0.25
      box(block, tireBlock, 0.061, 0.018, 0.056, s * 0.185, 0.425, 0.018).rotation.y = -s * 0.18
    }
  }
  return bake(g)
}

function racingStripes(body, path, rim) {
  for (const s of [-1, 1]) {
    for (const [material, x, w] of [
      [ivory, 0.046, 0.138],
      [rim, 0.208, 0.025],
    ]) {
      const rows = path.map(([z, y]) => [
        [x * s, y, z],
        [(x + w) * s, y, z],
      ])
      loft(body, material, rows)
    }
  }
}

function fender(body, s, z, team, trim) {
  // A shaped rim follows the tyre but the rear quarters end high, exposing
  // the wheel tread and the two independent suspension arms underneath.
  const rear = z > 0
  const lip = [],
    flare = [],
    seam = []
  for (let j = 0; j <= 32; j++) {
    const t = j / 32
    const a = rear ? 0.7 + t * 2.83 : -0.39 + t * 3.86
    const point = (x, r) => [s * x, 0.446 + Math.sin(a) * r, z + Math.cos(a) * r]
    const shoulder = rear ? 1.211 : 1.202
    const tuck = 0.15 * T.MathUtils.smoothstep(rear ? t : 1 - t, 0.72, 1)
    const w = shoulder - tuck
    lip.push([point(0.73, 0.463), point(w, 0.463), point(w + 0.009, 0.482)])
    flare.push([
      point(w + 0.009, 0.482),
      point(w + 0.005, 0.507),
      point(w - 0.043, 0.539),
      point(w - 0.205, 0.579 - 0.027 * Math.cos(a) ** 2),
      point(0.652, 0.489),
    ])
    seam.push([point(w + 0.011, 0.482), point(w + 0.012, 0.505)])
  }
  loft(body, carbon, lip)
  loft(body, team, flare)
  loft(body, trim, seam)
  // Outer swage frames the wheel. The flat return under it is visible
  // on a hard landing and catches a highlight around the tyre.
  loft(
    body,
    carbon,
    lip.map((row) => {
      const [x, y, depth] = row[1]
      return [[x, y, depth], [x + 0.021 * s, y, depth], [x + 0.02 * s, row[2][1], row[2][2]], row[2]]
    }),
  )
  const louvers = rear ? [7, 9] : [11, 13, 15]
  for (const j of louvers) {
    const panel = flare.slice(j, j + 2).map((row, i) => {
      const point = (fraction) => {
        const a = V(...row[2]).lerp(V(...row[3]), fraction)
        a.y += 0.007 + i * 0.013
        return a.toArray()
      }
      return [point(0.15), point(0.98)]
    })
    loft(body, carbon, panel)
    loft(body, dark, [panel[1], panel[1].map(([x, y, z]) => [x, y - 0.024, z])])
    beam(body, satin, V(...panel[1][0]), V(...panel[1][1]), 0.011, 0.019)
  }
  // Close the inside of the wheel well so the tyre cannot show through
  // the bonnet when the camera travels past the front quarter.
  loft(
    body,
    team,
    flare.map((row) => {
      const inner = row[4]
      return [inner, [0.609 * s, Math.min(inner[1], 0.718), inner[2]]]
    }),
  )
  if (!rear) {
    // Bridge the nose to the highest part of the fender with a shoulder.
    loft(body, team, [
      [
        [0.707 * s, 0.664, -1.787],
        [0.864 * s, 0.708, -1.729],
        [1.021 * s, 0.688, -1.679],
      ],
      [
        [0.681 * s, 0.784, -1.539],
        [0.902 * s, 0.792, -1.546],
        [1.052 * s, 0.708, -1.591],
      ],
      [
        [0.661 * s, 0.872, -1.31],
        [0.915 * s, 0.909, -1.335],
        [1.049 * s, 0.881, -1.419],
      ],
    ])
  }
  if (rear) {
    const row = flare[0]
    loft(body, team, [
      row,
      [
        [1.101 * s, 0.728, 1.589],
        [1.1 * s, 0.744, 1.589],
        [1.073 * s, 0.784, 1.595],
        [0.974 * s, 0.833, 1.614],
        [0.633 * s, 0.861, 1.649],
      ],
    ])
    beam(body, carbon, V(0.739 * s, 0.262, 1.51), V(0.85 * s, 0.42, 1.28), 0.061)
    beam(body, satin, V(0.578 * s, 0.216, 1.405), V(0.852 * s, 0.383, 1.28), 0.055)
  }
}

function undertray(body, team, rim) {
  box(body, dark, 1.336, 0.08, 3.124, 0, 0.139, 0.017, 0.04)
  box(body, shadowMetal, 0.73, 0.079, 1.528, 0, 0.115, 0.017, 0.036)
  // Longitudinal tunnel, crossmembers, and the rear differential.
  box(body, carbon, 0.146, 0.067, 2.45, 0, 0.096, 0)
  box(body, satin, 0.067, 0.046, 2.31, 0, 0.083, 0)
  for (const z of [FRONT_Z, REAR_Z]) {
    box(body, shadowMetal, 1.23, 0.071, 0.242, 0, 0.117, z)
    cyl(body, satin, 0.189, 0.069, 0, 0.092, z, 10)
    cyl(body, carbon, 0.127, 0.014, 0, 0.053, z, 10)
    for (const s of [-1, 1]) {
      for (const end of [-1, 1]) {
        beam(body, rotor, V(0.54 * s, 0.135, z + end * 0.22), V(0.86 * s, 0.335, z), 0.061)
      }
      cyl(body, chrome, 0.039, 0.025, 0.47 * s, 0.075, z, 6)
    }
  }
  for (const s of [-1, 1]) {
    box(body, satin, 0.084, 0.063, 2.733, 0.482 * s, 0.119, 0)
    box(body, team, 0.093, 0.046, 1.824, 0.581 * s, 0.09, 0)
    box(body, rim, 0.018, 0.014, 1.477, 0.581 * s, 0.065, 0)
    for (let i = 0; i < 5; i++)
      box(body, carbon, 0.211, 0.037, 0.086, 0.221 * s, 0.078, 0.115 + i * 0.123).rotation.y = s * 0.37
    beam(body, satin, V(0.085 * s, 0.063, -0.13), V(0.502 * s, 0.092, -0.842), 0.066, 0.035)
    for (const z of [-0.74, 0, 0.74]) cyl(body, chrome, 0.031, 0.029, 0.481 * s, 0.086, z, 6)
  }
}

function bodyParts(body, team, trim, rim, nozzle) {
  // Narrow cradle around the axles, broader door shoulders between them.
  shell(body, carbon, [
    [-1.84, 0.878, 0.157, 0.307, 0.36],
    [-1.6, 0.731, 0.14, 0.348, 0.42],
    [-0.69, 0.706, 0.126, 0.31, 0.405],
    [-0.54, 1.016, 0.134, 0.31, 0.42],
    [0.54, 1.016, 0.134, 0.31, 0.42],
    [0.69, 0.706, 0.126, 0.31, 0.405],
    [1.5, 0.698, 0.142, 0.34, 0.401],
    [1.72, 0.697, 0.187, 0.404, 0.46],
  ])
  shell(body, team, [
    [-1.827, 0.759, 0.322, 0.566, 0.628],
    [-1.683, 0.806, 0.261, 0.654, 0.71],
    [-1.527, 0.732, 0.244, 0.705, 0.766],
    [-1.11, 0.714, 0.234, 0.739, 0.829],
    [-0.718, 0.783, 0.234, 0.766, 0.893],
    [-0.565, 0.982, 0.254, 0.79, 0.904],
    [-0.321, 1.013, 0.229, 0.809, 0.902],
    [0.293, 1.017, 0.224, 0.828, 0.909],
    [0.594, 0.963, 0.246, 0.857, 0.924],
    [0.801, 0.735, 0.258, 0.889, 0.951],
    [1.117, 0.724, 0.249, 0.891, 0.961],
    [1.507, 0.708, 0.27, 0.831, 0.892],
    [1.676, 0.761, 0.401, 0.779, 0.835],
  ])
  // Keep the differential and crossmembers above the bump stop at full load.
  undertray(group(body, 0, 0.056, 0), team, rim)
  // Compound glazing and thin painted frames. The rear screen carries
  // separate overlapping aero blades with a slim metal leading edge.
  const glass = [
    [-0.926, 0.822, 0.818, 0.85],
    [-0.821, 0.787, 0.913, 0.937],
    [-0.442, 0.721, 1.209, 1.247],
    [-0.34, 0.687, 1.261, 1.289],
    [0.329, 0.685, 1.273, 1.302],
    [0.496, 0.719, 1.238, 1.276],
    [1.063, 0.833, 0.952, 0.99],
    [1.19, 0.842, 0.861, 0.922],
  ]
  loft(
    body,
    windshield,
    glass.map(([z, w, y, top]) => [
      [-w, 0.817, z],
      [-w * 0.91, y, z],
      [-w * 0.69, top, z],
      [w * 0.69, top, z],
      [w * 0.91, y, z],
      [w, 0.817, z],
    ]),
  )
  shell(body, team, [
    [-0.393, 0.635, 1.167, 1.229, 1.277],
    [-0.287, 0.647, 1.183, 1.293, 1.328],
    [0.041, 0.656, 1.191, 1.311, 1.348],
    [0.367, 0.646, 1.189, 1.306, 1.341],
    [0.52, 0.651, 1.153, 1.245, 1.278],
  ])
  const stripes = group(body)
  racingStripes(
    stripes,
    [
      [-1.811, 0.646],
      [-1.683, 0.719],
      [-1.527, 0.772],
      [-1.11, 0.837],
      [-0.837, 0.887],
    ],
    rim,
  )
  racingStripes(
    stripes,
    [
      [-0.391, 1.286],
      [-0.287, 1.336],
      [0.041, 1.356],
      [0.367, 1.349],
      [0.52, 1.286],
    ],
    rim,
  )
  racingStripes(
    stripes,
    [
      [1.1, 0.968],
      [1.507, 0.901],
      [1.676, 0.844],
    ],
    rim,
  )
  const paints = new Map()
  for (const mesh of stripes.children) {
    if (!paints.has(mesh.material)) paints.set(mesh.material, mesh.material.clone())
    mesh.material = paints.get(mesh.material)
    mesh.material.name = 'factory stripe'
  }
  box(body, carbon, 1.161, 0.071, 0.061, 0, 1.248, 0.52, 0.025)
  for (let i = 0; i < 4; i++) {
    const z = 0.588 + i * 0.138,
      y = 1.239 - i * 0.067
    box(body, carbon, 1.21 + i * 0.046, 0.036, 0.114, 0, y, z).rotation.x = 0.28
    box(body, satin, 1.204 + i * 0.046, 0.013, 0.013, 0, y - 0.012, z + 0.054)
  }
  box(body, trim, 0.408, 0.064, 0.234, 0, 1.346, 0.198, 0.03)
  box(body, dark, 0.334, 0.041, 0.016, 0, 1.345, 0.318)
  for (const s of [-1, 1]) {
    fender(body, s, FRONT_Z, team, trim)
    fender(body, s, REAR_Z, team, trim)
    const pt = (x, y, z) => V(s * x, y, z)
    beam(body, team, pt(0.775, 0.841, -0.87), pt(0.608, 1.251, -0.358), 0.095, 0.073)
    beam(body, shadowMetal, pt(0.831, 0.847, 0.156), pt(0.609, 1.253, 0.115), 0.056, 0.079)
    beam(body, team, pt(0.833, 0.891, 1.199), pt(0.603, 1.272, 0.412), 0.145, 0.145)
    beam(body, ivory, pt(0.865, 0.909, 1.09), pt(0.684, 1.251, 0.46), 0.054, 0.049)
    beam(body, carbon, pt(0.824, 0.871, -0.85), pt(0.859, 0.894, 1.066), 0.064, 0.037)
    beam(body, team, pt(0.626, 1.267, -0.361), pt(0.626, 1.279, 0.465), 0.057, 0.07)
    beam(body, trim, pt(0.709, 0.868, -0.942), pt(0.886, 0.865, -0.704), 0.068, 0.064)
    // Sculpted air inlet at the base of each door.
    box(body, carbon, 0.151, 0.113, 1.363, s * 1.013, 0.215, 0.014, 0.028)
    box(body, rim, 0.022, 0.021, 1.274, s * 1.091, 0.232, 0.029)
    loft(body, trim, [
      [
        [1.018 * s, 0.267, -0.564],
        [1.036 * s, 0.382, -0.52],
        [1.034 * s, 0.39, -0.529],
      ],
      [
        [1.044 * s, 0.267, 0.461],
        [1.063 * s, 0.59, 0.489],
        [1.04 * s, 0.614, 0.454],
      ],
      [
        [1.022 * s, 0.279, 0.573],
        [1.049 * s, 0.632, 0.581],
        [1.036 * s, 0.679, 0.533],
      ],
    ])
    loft(body, dark, [
      [
        [1.06 * s, 0.315, 0.226],
        [1.064 * s, 0.343, 0.193],
      ],
      [
        [1.065 * s, 0.311, 0.511],
        [1.07 * s, 0.604, 0.512],
      ],
    ])
    for (let j = 0; j < 3; j++) {
      const dz = 0.21 - j * 0.055
      box(body, satin, 0.015, 0.013, dz, 1.076 * s, 0.348 + j * 0.069, 0.512 - dz * 0.5)
    }
    beam(body, ivory, pt(1.049, 0.433, -0.556), pt(1.056, 0.732, 0.551), 0.041, 0.081)
    beam(body, rim, pt(1.048, 0.507, -0.481), pt(1.045, 0.775, 0.535), 0.02, 0.024)
    box(body, shadowMetal, 0.036, 0.037, 0.155, 1.012 * s, 0.77, 0.191)
    // The stalk bridges the sill and the mirror, including in a top view.
    beam(body, carbon, pt(0.794, 0.891, -0.597), pt(1.032, 0.963, -0.484), 0.05)
    box(body, team, 0.208, 0.095, 0.113, s * 1.054, 0.968, -0.492, 0.033)
    box(body, carbon, 0.193, 0.041, 0.109, s * 1.068, 0.938, -0.485, 0.014)
    box(body, chrome, 0.143, 0.05, 0.024, s * 1.066, 0.963, -0.437, 0.012)
    for (let j = 0; j < 3; j++) {
      box(body, dark, 0.193, 0.018, 0.054, s * 0.432, 0.824 - j * 0.018, -1.207 - j * 0.105).rotation.x =
        -0.17
      box(body, satin, 0.189, 0.011, 0.014, s * 0.432, 0.837 - j * 0.018, -1.19 - j * 0.105).rotation.x =
        -0.17
    }
  }
  nose(body, team, trim, rim)
  tail(body, team, trim, rim, nozzle)
  wing(body, team, trim)
  bake(body)
}
// Form the return on a stamped panel, then bevel its mouth into the
// recessed lamp or radiator. Coordinates run from the centreline out.
function bezel(parent, s, mat, outline, sections) {
  const edges = [...outline, outline[0]].map(([x, y]) =>
    sections.map(([scale, z]) => [s * x * scale, y * scale, z]),
  )
  loft(parent, mat, edges)
}

function nose(body, team, trim, rim) {
  box(body, trim, 1.553, 0.407, 0.162, 0, 0.427, -1.748, 0.056)
  box(body, carbon, 1.77, 0.091, 0.233, 0, 0.176, -1.801, 0.037)
  box(body, rim, 1.321, 0.021, 0.047, 0, 0.18, -1.915)
  box(body, dark, 1.018, 0.233, 0.097, 0, 0.365, -1.831, 0.043)
  grille(body, 0.962, 0.213, 0, 0.364, -1.882)
  box(body, team, 0.955, 0.126, 0.118, 0, 0.55, -1.789, 0.04)
  box(body, dark, 0.647, 0.079, 0.049, 0, 0.575, -1.843, 0.012)
  grille(body, 0.611, 0.065, 0, 0.575, -1.87, 0.03)
  const vent = group(body, 0, 0.355, -1.857)
  bezel(
    vent,
    1,
    carbon,
    [
      [-0.568, -0.128],
      [-0.431, 0.144],
      [-0.365, 0.162],
      [0.365, 0.162],
      [0.431, 0.144],
      [0.568, -0.128],
      [0.49, -0.15],
      [-0.49, -0.15],
    ],
    [
      [1, 0.063],
      [1, -0.025],
      [0.973, -0.054],
      [0.851, -0.055],
      [0.812, -0.024],
    ],
  )
  for (const s of [-1, 1]) {
    const pt = (x, y, z) => V(s * x, y, z)
    beam(body, chrome, pt(0.005, 0.549, -1.883), pt(0.079, 0.59, -1.883), 0.018, 0.023)
    beam(body, rim, pt(0.01, 0.579, -1.884), pt(0.052, 0.601, -1.884), 0.012, 0.01)
    // Raised power bulge fades into the cowl, with captive bonnet pins.
    const rib = [
      [-1.752, 0.681, 0.323, 0],
      [-1.57, 0.757, 0.315, 0.021],
      [-1.265, 0.811, 0.315, 0.037],
      [-0.934, 0.866, 0.33, 0.028],
      [-0.836, 0.88, 0.34, 0],
    ]
    loft(
      body,
      team,
      rib.map(([z, y, x, lift]) => [
        [(x - 0.087) * s, y - 0.005, z],
        [(x - 0.024) * s, y + lift, z],
        [x * s, y + lift, z],
        [(x + 0.026) * s, y - 0.011, z],
      ]),
    )
    const lock = group(body, s * 0.49, 0.753, -1.589)
    lock.rotation.x = -0.33
    cyl(lock, carbon, 0.041, 0.011, 0, 0, 0, 12)
    cyl(lock, chrome, 0.021, 0.016, 0, 0.004, 0, 6)
    box(lock, satin, 0.015, 0.012, 0.086, 0, 0.012, 0.027).rotation.y = -0.62 * s
    // Recessed projectors with a hooked running light above the lens.
    const lampPod = group(body, 0.713 * s, 0.591, -1.766)
    lampPod.rotation.y = -0.219 * s
    lampPod.rotation.z = 0.116 * s
    box(lampPod, team, 0.687, 0.281, 0.168, 0, -0.042, 0.062, 0.056)
    const aperture = [
      [-0.351, 0.121],
      [0.269, 0.153],
      [0.346, 0.113],
      [0.329, -0.064],
      [0.279, -0.114],
      [-0.232, -0.129],
      [-0.334, -0.081],
    ]
    bezel(lampPod, s, team, aperture, [
      [1.05, 0.121],
      [1.035, -0.04],
      [0.98, -0.065],
      [0.923, -0.071],
      [0.91, -0.042],
    ])
    bezel(lampPod, s, carbon, aperture, [
      [0.949, -0.061],
      [0.928, -0.085],
      [0.86, -0.092],
      [0.744, -0.05],
    ])
    box(lampPod, dark, 0.585, 0.194, 0.097, 0, 0.005, -0.012, 0.035)
    beam(lampPod, headlight, pt(-0.253, 0.045, -0.079), pt(0.209, 0.067, -0.079), 0.027)
    beam(lampPod, headlight, pt(0.205, 0.066, -0.079), pt(0.243, -0.016, -0.079), 0.024)
    for (let i = 0; i < 3; i++) {
      const x = s * (0.145 - i * 0.133)
      cyl(lampPod, satin, 0.06, 0.031, x, -0.022, -0.063, 8).rotation.x = Math.PI / 2
      cyl(lampPod, chrome, 0.048, 0.019, x, -0.022, -0.077, 8).rotation.x = Math.PI / 2
      cyl(lampPod, headlight, 0.036, 0.019, x, -0.022, -0.082, 8).rotation.x = Math.PI / 2
    }
    const chin = group(body, s * 0.784, 0.333, -1.766)
    chin.rotation.y = -s * 0.208
    box(chin, trim, 0.531, 0.293, 0.211, 0, 0, 0.048, 0.046)
    const duct = [
      [-0.306, 0.135],
      [0.198, 0.147],
      [0.283, 0.089],
      [0.302, -0.131],
      [-0.175, -0.141],
      [-0.252, -0.022],
    ]
    bezel(chin, s, team, duct, [
      [1, 0.134],
      [1.031, -0.096],
      [0.968, -0.137],
      [0.812, -0.15],
      [0.773, -0.142],
      [0.714, -0.07],
    ])
    box(chin, dark, 0.451, 0.216, 0.063, 0, 0, -0.054, 0.024)
    grille(chin, 0.384, 0.192, 0, 0, -0.088, 0.039)
    for (let j = 0; j < 2; j++) {
      const y = 0.033 - 0.07 * j
      box(chin, carbon, 0.415, 0.023, 0.071, 0.014 * s, y, -0.117).rotation.x = 0.18
      box(chin, satin, 0.357, 0.011, 0.012, 0.026 * s, y + 0.009, -0.152)
    }
    box(chin, carbon, 0.426, 0.068, 0.332, 0.078 * s, -0.146, -0.015, 0.021)
    box(chin, rim, 0.273, 0.018, 0.036, 0.096 * s, -0.143, -0.168)
    loft(
      chin,
      carbon,
      [
        [0.26, -0.139, -0.172],
        [0.334, -0.073, -0.102],
        [0.348, 0.003, 0.104],
      ].map(([x, y, z]) => [
        [(x - 0.166) * s, y + 0.019, z],
        [x * s, y + 0.017, z],
        [x * s, y - 0.014, z],
        [(x - 0.166) * s, y - 0.019, z],
      ]),
      true,
    )
  }
}

function tail(body, team, trim, rim, nozzle) {
  // The lenses sit in a recessed continuous surround. Bumper and diffusers
  // taper inward at the wheel wells to reveal the tread from chase view.
  box(body, trim, 1.677, 0.354, 0.194, 0, 0.661, 1.633, 0.062)
  box(body, team, 1.725, 0.065, 0.114, 0, 0.818, 1.679, 0.029)
  box(body, dark, 1.683, 0.277, 0.167, 0, 0.643, 1.686, 0.055)
  box(body, carbon, 1.466, 0.207, 0.195, 0, 0.419, 1.689, 0.036)
  box(body, shadowMetal, 1.275, 0.171, 0.218, 0, 0.271, 1.758, 0.05)
  box(body, brake, 1.561, 0.02, 0.026, 0, 0.723, 1.78)
  box(body, carbon, 0.631, 0.168, 0.061, 0, 0.615, 1.77, 0.018)
  box(body, carbon, 0.749, 0.152, 0.117, 0, 0.41, 1.783, 0.02)
  grille(body, 0.72, 0.127, 0, 0.411, 1.844, 0.044)
  const badge = texture(512, 128, (c, w, h) => {
    c.fillStyle = '#061025'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#c9e6ff'
    c.font = 'italic 900 78px Barlow'
    c.textAlign = 'center'
    c.fillText('PULSAR', 256, 92)
  })
  plane(body, basic(0xffffff, { map: badge }), 0.526, 0.131, 0, 0.613, 1.804)
  for (const s of [-1, 1]) {
    const light = group(body, 0.619 * s, 0.646, 1.793)
    light.rotation.y = s * 0.174
    light.rotation.z = s * 0.054
    box(light, carbon, 0.577, 0.229, 0.105, 0, 0, -0.019, 0.037)
    box(light, satin, 0.483, 0.016, 0.059, 0, -0.093, 0.018)
    box(light, red, 0.519, 0.164, 0.081, 0, 0, 0, 0.037)
    box(light, brake, 0.463, 0.024, 0.021, 0, 0.058, 0.039)
    for (let j = 0; j < 3; j++) {
      const seg = group(light, s * (0.154 - j * 0.145), -0.004, 0.044)
      seg.rotation.z = -s * 0.331
      box(seg, brake, 0.087, 0.121, 0.023, 0, 0, 0)
      box(seg, lens, 0.027, 0.101, 0.012, 0.017 * s, 0, 0.015)
    }
    // Wing pylons are tied into the shoulders by forged brackets.
    const brace = group(body, s * 0.659, 0.999, 1.444)
    brace.rotation.z = -s * 0.299
    brace.rotation.x = 0.615
    for (let i = 0; i < 3; i++) {
      cyl(brace, chrome, 0.019, 0.092, 0, 0.034 + 0.065 * i, -0.026, 8).rotation.z = Math.PI / 2
    }
    beam(body, trim, V(s * 0.777, 0.79, 1.682), V(s * 0.983, 0.822, 1.532), 0.128, 0.127)
    beam(body, carbon, V(s * 0.921, 0.615, 1.692), V(s * 1.068, 0.765, 1.556), 0.045)
    box(body, trim, 0.226, 0.103, 0.155, 0.808 * s, 0.692, 1.609, 0.036)
    box(body, team, 0.236, 0.065, 0.098, 0.754 * s, 0.524, 1.753, 0.016)
    box(body, rim, 0.181, 0.019, 0.02, 0.767 * s, 0.513, 1.804)
    // Cooling louvres below the wing.
    for (let i = 0; i < 5; i++) {
      box(body, dark, 0.179, 0.023, 0.039, s * 0.439, 0.94 - i * 0.016, 1.304 + i * 0.073).rotation.x = 0.204
    }
    diffuser(body, s, trim)
    exhaust(body, s, nozzle)
  }
}

// Paired venturi channels. The height change is visible from the chase
// camera, while the full underside reads during a roll.
function diffuser(body, s, trim) {
  const section = [
    [1.438, 0.121, 0.176],
    [1.731, 0.116, 0.237],
    [1.88, 0.136, 0.324],
    [1.941, 0.21, 0.331],
  ]
  loft(
    body,
    carbon,
    section.map(([z, bottom, top]) => [
      [0, top, z],
      [0.382 * s, top, z],
      [0.39 * s, top - 0.036, z],
      [0, top - 0.036, z],
    ]),
    true,
  )
  for (const x of [0.076, 0.204, 0.341]) {
    const path = section.map(([z, bottom, top]) => {
      const centre = x * s * (1 + (z - 1.94) * 0.42)
      const w = 0.013 + 0.018 * x
      return [
        [centre - w, top, z],
        [centre - w, bottom, z],
        [centre + w, bottom, z],
        [centre + w, top, z],
      ]
    })
    loft(body, carbon, path, true)
    const [a, b, c, d] = path[3]
    loft(body, satin, [
      [a, b],
      [d, c],
    ])
  }
  beam(body, trim, V(s * 0.343, 0.325, 1.94), V(s * 0.072, 0.325, 1.94), 0.019)
  // Centre rain light in the high-pressure zone above the diffuser.
  box(body, shadowMetal, 0.105, 0.094, 0.053, 0.052 * s, 0.406, 1.869)
  for (let j = 0; j < 3; j++) {
    box(body, brake, 0.022, 0.056, 0.011, (0.016 + 0.029 * j) * s, 0.408, 1.9)
  }
}

function exhaust(body, s, nozzle) {
  const jet = group(body, 0.568 * s, 0.342, 1.852)
  jet.rotation.x = Math.PI / 2
  cyl(jet, carbon, 0.192, 0.192, 0, -0.066, 0, 24, 0.207)
  cyl(jet, satin, 0.17, 0.041, 0, 0.024, 0, 24, 0.195)
  cyl(jet, shadowMetal, 0.159, 0.083, 0, 0.052, 0, 24, 0.17)
  cyl(jet, carbon, 0.145, 0.052, 0, 0.112, 0, 32, 0.15)
  // Swept titanium petals with a radial vent between each pair.
  for (let j = 0; j < 12; j++) {
    const fin = group(jet)
    fin.rotation.y = (j * TAU) / 12
    loft(fin, j % 3 ? satin : chrome, [
      [
        [-0.037, 0.009, 0.168],
        [-0.037, 0.025, 0.182],
        [0.031, 0.025, 0.182],
        [0.031, 0.018, 0.165],
      ],
      [
        [-0.029, 0.094, 0.142],
        [-0.024, 0.088, 0.176],
        [0.037, 0.088, 0.176],
        [0.043, 0.097, 0.141],
      ],
      [
        [-0.018, 0.131, 0.134],
        [-0.016, 0.147, 0.155],
        [0.032, 0.147, 0.155],
        [0.037, 0.135, 0.138],
      ],
    ])
    box(fin, nozzle, 0.021, 0.064, 0.01, -0.04, 0.065, 0.159).rotation.x = -0.187
  }
  ring(jet, chrome, 0.153, 0.011, 0, 0.145, 0, 32).rotation.x = Math.PI / 2
  ring(jet, nozzle, 0.124, 0.012, 0, 0.148, 0, 32).rotation.x = Math.PI / 2
  mesh(jet, new T.CircleGeometry(0.114, 32), jetCore, 0, 0.14).rotation.x = -Math.PI / 2
}

function wing(body, team, trim) {
  for (const s of [-1, 1]) {
    beam(body, carbon, V(0.601 * s, 0.842, 1.252), V(0.718 * s, 1.243, 1.552), 0.088, 0.14)
    beam(body, satin, V(0.607 * s, 0.849, 1.621), V(0.716 * s, 1.195, 1.526), 0.044, 0.045)
    box(body, trim, 0.152, 0.044, 0.313, s * 0.639, 0.91, 1.418, 0.018).rotation.x = 0.22
    const cap = group(body, 1.071 * s, 1.259, 1.555)
    cap.rotation.x = -0.151
    box(cap, team, 0.073, 0.237, 0.446, 0, 0, 0, 0.032)
    box(cap, ivory, 0.012, 0.042, 0.349, 0.037 * s, 0.026, 0)
    for (const z of [-0.155, 0.155]) {
      cyl(cap, chrome, 0.017, 0.019, s * 0.039, -0.04, z, 6).rotation.z = Math.PI / 2
    }
    box(cap, carbon, 0.078, 0.042, 0.38, 0, -0.103, -0.021, 0.014)
  }
  const span = [
    [-1.064, 0.047],
    [-0.918, 0.017],
    [-0.695, 0],
    [-0.255, 0.02],
    [0.255, 0.02],
    [0.695, 0],
    [0.918, 0.017],
    [1.064, 0.047],
  ]
  const section = (x, h) => [
    [x, 1.209 + h, 1.397],
    [x, 1.262 + h, 1.382],
    [x, 1.288 + h, 1.499],
    [x, 1.311 + h, 1.721],
    [x, 1.258 + h, 1.74],
    [x, 1.218 + h, 1.587],
  ]
  loft(
    body,
    carbon,
    span.map(([x, h]) => section(x, h)),
    true,
  )
  loft(
    body,
    team,
    span.map(([x, h]) => [
      [x, 1.274 + h, 1.743],
      [x, 1.308 + h, 1.735],
      [x, 1.324 + h, 1.725],
      [x, 1.314 + h, 1.631],
    ]),
  )
  for (const s of [-1, 1]) {
    for (const [x, w] of [
      [0.055, 0.128],
      [0.789, 0.073],
      [0.918, 0.032],
    ]) {
      const offset = x > 0.7 ? 0.021 : 0.02
      for (const path of [
        [
          [1.383, 1.269],
          [1.499, 1.292],
          [1.631, 1.307],
        ],
        [
          [1.631, 1.32],
          [1.724, 1.331],
          [1.742, 1.274],
        ],
      ]) {
        loft(
          body,
          ivory,
          path.map(([z, y]) => [
            [s * x, y + offset, z],
            [s * (x + w), y + offset, z],
          ]),
        )
      }
    }
  }
  box(body, brake, 0.418, 0.025, 0.042, 0, 1.244, 1.684)
}

function nameplate(body, name, y, z) {
  const map = texture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#080d1b'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#e8ffff'
    ctx.font = 'italic 900 78px Barlow, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(name, 256, 91)
  })
  plane(body, basic(0xffffff, { map }), 0.53, 0.133, 0, y, z)
}

function canopy(body, sill, rows) {
  loft(
    body,
    windshield,
    rows.map(([z, width, shoulder, top]) => [
      [-width, sill, z],
      [-width * 0.87, shoulder, z],
      [-width * 0.59, top, z],
      [width * 0.59, top, z],
      [width * 0.87, shoulder, z],
      [width, sill, z],
    ]),
  )
}

function mirror(body, s, team, start, end) {
  beam(body, carbon, start, end, 0.044, 0.063)
  const m = group(body, end.x, end.y, end.z)
  m.rotation.y = -0.21 * s
  box(m, carbon, 0.203, 0.084, 0.11, 0, 0, 0, 0.022)
  box(m, team, 0.217, 0.057, 0.117, 0, 0.027, -0.016, 0.023)
  box(m, chrome, 0.18, 0.054, 0.016, 0, 0.006, 0.053, 0.008)
}

// Single volume glasshouse, turned-up blade at the tail and twin
// channels cut between the nose and the outboard wheel fairings.
function vector(body, team, trim, rim, nozzle) {
  undertray(group(body, 0, 0.045, 0), team, rim)
  shell(body, carbon, [
    [-1.97, 0.59, 0.144, 0.326, 0.332],
    [-1.815, 1.033, 0.144, 0.33, 0.355],
    [-1.598, 0.682, 0.163, 0.375, 0.417],
    [-0.619, 0.697, 0.149, 0.313, 0.396],
    [-0.469, 1.053, 0.144, 0.338, 0.384],
    [0.578, 1.046, 0.157, 0.41, 0.541],
    [0.789, 0.667, 0.184, 0.45, 0.651],
    [1.731, 0.732, 0.227, 0.511, 0.601],
  ])
  shell(body, team, [
    [-1.964, 0.315, 0.227, 0.401, 0.408],
    [-1.771, 0.69, 0.22, 0.479, 0.522],
    [-1.37, 0.686, 0.241, 0.57, 0.659],
    [-0.893, 0.704, 0.226, 0.623, 0.724],
    [-0.595, 0.943, 0.236, 0.681, 0.789],
    [-0.44, 1.029, 0.201, 0.697, 0.81],
    [0.162, 0.977, 0.24, 0.796, 0.831],
    [0.568, 1.062, 0.271, 0.889, 0.875],
    [0.807, 0.699, 0.282, 0.917, 0.843],
    [1.313, 0.711, 0.413, 0.928, 0.834],
    [1.701, 0.976, 0.489, 0.89, 0.901],
    [1.794, 0.88, 0.506, 0.848, 0.89],
  ])
  canopy(body, 0.671, [
    [-1.31, 0.665, 0.613, 0.655],
    [-0.96, 0.732, 0.776, 0.846],
    [-0.326, 0.769, 1.009, 1.109],
    [-0.065, 0.785, 1.112, 1.188],
    [0.393, 0.757, 1.114, 1.187],
    [0.742, 0.689, 1.042, 1.122],
    [1.492, 0.545, 0.823, 0.856],
  ])
  shell(body, team, [
    [-0.149, 0.591, 1.039, 1.123, 1.181],
    [0.086, 0.627, 1.044, 1.167, 1.225],
    [0.431, 0.605, 1.061, 1.132, 1.209],
    [0.693, 0.552, 1.011, 1.09, 1.166],
  ])
  // Pointed nose insert between the two headlight buckets.
  loft(body, carbon, [
    [
      [-0.045, 0.426, -1.944],
      [0.045, 0.426, -1.944],
    ],
    [
      [-0.287, 0.516, -1.804],
      [0.287, 0.516, -1.804],
    ],
    [
      [-0.241, 0.572, -1.651],
      [0.241, 0.572, -1.651],
    ],
  ])
  for (const s of [-1, 1]) {
    beam(body, rim, V(0, 0.482, -1.873), V(s * 0.105, 0.512, -1.831), 0.022)
    beam(body, carbon, V(0.351 * s, 0.563, -1.672), V(0.475 * s, 0.67, -1.358), 0.064, 0.031)
  }
  box(body, dark, 0.526, 0.123, 0.049, 0, 0.311, -1.952, 0.023)
  box(body, carbon, 1.324, 0.069, 0.146, 0, 0.167, -1.933, 0.027)
  box(body, rim, 0.601, 0.019, 0.013, 0, 0.179, -2.009)
  box(body, carbon, 1.81, 0.368, 0.134, 0, 0.653, 1.759, 0.049)
  box(body, dark, 1.561, 0.18, 0.12, 0, 0.652, 1.793, 0.044)
  box(body, shadowMetal, 1.419, 0.177, 0.192, 0, 0.414, 1.752, 0.041)
  box(body, brake, 1.764, 0.032, 0.019, 0, 0.768, 1.831)
  box(body, lens, 1.764, 0.009, 0.016, 0, 0.777, 1.836)
  grille(body, 0.497, 0.102, 0, 0.31, -1.979, 0.036)
  grille(body, 1.486, 0.144, 0, 0.652, 1.855)
  nameplate(body, 'VECTOR', 0.625, 1.861)
  for (let i = 0; i < 6; i++) {
    const z = 0.784 + i * 0.132
    box(body, carbon, 1.065, 0.029, 0.121, 0, 1.144 - i * 0.045, z).rotation.x = 0.191
    box(body, satin, 0.984, 0.008, 0.016, 0, 1.15 - i * 0.045, z + 0.055)
  }
  for (const s of [-1, 1]) {
    const p = (x, y, z) => V(s * x, y, z)
    const line = (material, a, b, w, h) => beam(body, material, p(...a), p(...b), w, h)
    for (const z of [FRONT_Z, REAR_Z]) {
      const strip = [],
        lining = []
      for (let j = 0; j <= 30; j++) {
        const a = -0.34 + (3.82 * j) / 30
        const pt = (x, r) => [s * x, 0.446 + Math.sin(a) * r, z + Math.cos(a) * r]
        const width = (z > 0 ? 1.217 : 1.202) - 0.081 * Math.cos(a) ** 2
        lining.push([pt(0.691, 0.466), pt(width, 0.466), pt(width, 0.483)])
        strip.push([
          pt(width, 0.483),
          pt(width - 0.039, 0.515),
          pt(width - 0.132, 0.544),
          pt(0.803, 0.466),
          [s * 0.641, 0.385 + Math.sin(a) * 0.331, z + Math.cos(a) * 0.47],
        ])
      }
      loft(body, carbon, lining)
      loft(body, team, strip)
      loft(
        body,
        trim,
        strip.map(([a, b]) => [a, [b[0] + 0.007 * s, b[1], b[2]]]),
      )
      loft(
        body,
        carbon,
        lining.map(([, a, b]) => [a, [b[0] + s * 0.011, b[1], b[2]], b]),
      )
    }
    const slab = (mat, rows) =>
      loft(
        body,
        mat,
        rows.map((row) => row.map(([x, y, z]) => [s * x, y, z])),
      )
    slab(team, [
      [
        [0.189, 0.405, -1.969],
        [0.782, 0.482, -1.864],
        [1.076, 0.551, -1.724],
      ],
      [
        [0.446, 0.556, -1.653],
        [0.857, 0.639, -1.627],
        [1.084, 0.644, -1.586],
      ],
      [
        [0.657, 0.659, -1.27],
        [0.891, 0.894, -1.312],
        [1.094, 0.846, -1.421],
      ],
    ])
    // Low splitters curl up the outside edge of each duct. Recessed
    // projectors sit below the swept daytime running lights.
    slab(carbon, [
      [
        [0.56, 0.162, -1.957],
        [0.61, 0.23, -1.956],
        [0.68, 0.225, -1.916],
      ],
      [
        [0.946, 0.178, -1.861],
        [1.052, 0.265, -1.853],
        [1.017, 0.259, -1.77],
      ],
      [
        [1.112, 0.203, -1.809],
        [1.167, 0.36, -1.735],
        [1.103, 0.359, -1.621],
      ],
    ])
    line(trim, [0.687, 0.207, -1.945], [1.071, 0.241, -1.859], 0.03, 0.019)
    line(carbon, [0.541, 0.325, -1.914], [1.106, 0.364, -1.805], 0.106, 0.021)
    line(team, [0.456, 0.432, -1.916], [0.613, 0.226, -1.928], 0.035, 0.043)
    line(carbon, [0.276, 0.392, -1.918], [1.028, 0.536, -1.772], 0.139, 0.146)
    line(headlight, [0.335, 0.416, -1.982], [1.018, 0.541, -1.84], 0.042, 0.031)
    for (let j = 0; j < 3; j++) {
      const t = 0.099 * j
      const projector = group(body, s * (0.569 + t), 0.409 + t * 0.184, -1.93 + t * 0.21)
      projector.rotation.y = -0.21 * s
      projector.rotation.z = 0.185 * s
      box(projector, satin, 0.089, 0.047, 0.049)
      box(projector, headlight, 0.058, 0.024, 0.035, 0, 0, -0.015)
    }
    line(headlight, [1.011, 0.532, -1.84], [0.853, 0.399, -1.866], 0.033, 0.029)
    slab(carbon, [
      [
        [0.368, 0.222, -1.888],
        [0.488, 0.394, -1.88],
      ],
      [
        [1.088, 0.218, -1.742],
        [1.078, 0.51, -1.716],
      ],
    ])
    line(trim, [1.064, 0.21, -1.772], [1.089, 0.289, -1.539], 0.057, 0.11)
    line(carbon, [0.577, 0.166, -1.936], [1.138, 0.192, -1.794], 0.147, 0.061)
    line(team, [1.068, 0.206, -1.731], [1.043, 0.538, -1.706], 0.086)
    line(trim, [0.323, 0.171, -1.899], [0.538, 0.44, -1.888], 0.097)
    for (let i = 0; i < 3; i++) {
      line(shadowMetal, [0.465, 0.254 + i * 0.058, -1.884], [1.026, 0.261 + i * 0.053, -1.754], 0.031, 0.023)
      line(
        carbon,
        [0.864, 0.895 - i * 0.026, -1.247 - i * 0.065],
        [1.063, 0.959 - i * 0.028, -1.247 - i * 0.065],
        0.061,
        0.015,
      )
    }
    line(team, [0.724, 0.715, -1.095], [0.569, 1.151, -0.108], 0.054, 0.052)
    line(carbon, [0.764, 0.732, -0.989], [0.808, 0.793, 0.587], 0.064, 0.055)
    line(team, [0.578, 1.145, -0.127], [0.586, 1.155, 0.521], 0.071)
    mirror(body, s, team, p(0.728, 0.759, -0.525), p(1.038, 0.829, -0.38))
    slab(team, [
      [
        [0.5, 1.159, 0.437],
        [0.655, 1.131, 0.466],
        [0.793, 0.743, 0.235],
      ],
      [
        [0.528, 1.079, 0.889],
        [0.752, 1.048, 0.992],
        [1.056, 0.744, 0.684],
      ],
      [
        [0.611, 0.888, 1.523],
        [0.949, 0.959, 1.625],
        [1.086, 0.823, 1.512],
      ],
    ])
    slab(dark, [
      [
        [1.033, 0.31, -0.376],
        [1.036, 0.347, -0.372],
      ],
      [
        [1.101, 0.265, 0.495],
        [1.103, 0.782, 0.571],
      ],
    ])
    for (let j = 0; j < 4; j++) {
      const t = 0.11 * j
      line(
        satin,
        [1.088 + t * 0.05, 0.287, 0.022 + t],
        [1.094 + t * 0.05, 0.423 + t * 0.487, 0.155 + t],
        0.016,
      )
    }
    line(trim, [1.045, 0.268, -0.437], [1.111, 0.292, 0.473], 0.033, 0.039)
    line(team, [1.036, 0.341, -0.414], [1.115, 0.813, 0.593], 0.045, 0.064)
    line(rim, [1.051, 0.341, -0.414], [1.132, 0.813, 0.593], 0.022)
    line(carbon, [1.078, 0.184, -0.601], [1.12, 0.195, 0.592], 0.139, 0.096)
    line(team, [1.142, 0.219, -0.6], [1.181, 0.246, 0.593], 0.037)
    line(brake, [0.366, 0.596, 1.858], [0.869, 0.748, 1.856], 0.043)
    line(lens, [0.492, 0.635, 1.875], [0.855, 0.748, 1.872], 0.016)
    line(team, [0.383, 0.51, 1.816], [0.941, 0.577, 1.763], 0.082, 0.061)
    diffuser(body, s, trim)
    line(carbon, [0.317, 0.517, 1.853], [0.77, 0.584, 1.837], 0.077, 0.055)
    line(satin, [0.32, 0.521, 1.898], [0.774, 0.591, 1.877], 0.018, 0.023)
    line(brake, [0.66, 0.764, 1.848], [0.872, 0.753, 1.855], 0.044, 0.038)
    for (let i = 0; i < 4; i++) {
      const t = i * 0.081
      line(red, [0.429 + t, 0.639 + t * 0.27, 1.861], [0.384 + t, 0.744, 1.86], 0.026, 0.016)
    }
    slab(team, [
      [
        [0.878, 0.821, 1.525],
        [1.106, 0.791, 1.496],
        [1.128, 0.684, 1.535],
      ],
      [
        [0.888, 0.861, 1.711],
        [0.997, 0.797, 1.686],
        [0.947, 0.598, 1.732],
      ],
      [
        [0.869, 0.846, 1.802],
        [0.895, 0.792, 1.799],
        [0.854, 0.597, 1.816],
      ],
    ])
    line(carbon, [0.389, 0.951, 1.82], [1.096, 1.015, 1.703], 0.087, 0.026)
    line(rim, [0.766, 0.977, 1.835], [1.088, 1.012, 1.755], 0.019, 0.017)
    line(trim, [0.966, 0.733, 1.496], [1.031, 0.949, 1.742], 0.131, 0.09)
    exhaust(body, s, nozzle)
  }
  loft(
    body,
    team,
    [-1.126, -0.857, 0, 0.857, 1.126].map((x) => {
      const y = 0.923 + 0.06 * Math.abs(x) ** 3,
        z = 1.838 - 0.108 * Math.abs(x) ** 3
      return [
        [x, y - 0.062, z - 0.19],
        [x, y + 0.042, z],
        [x, y - 0.021, z],
        [x, y - 0.097, z - 0.18],
      ]
    }),
    true,
  )
  bake(body)
}

// Short cab, open rear deck, exposed cage and an inclined spare. The
// spring pivots and tyre rolling radii are common to all three frames.
function atlas(body, team, trim, rim, nozzle) {
  undertray(group(body, 0, 0.079, 0), team, rim)
  shell(body, carbon, [
    [-1.794, 0.761, 0.303, 0.631, 0.677],
    [-0.704, 0.701, 0.205, 0.68, 0.702],
    [-0.562, 1.014, 0.185, 0.689, 0.767],
    [0.577, 1.01, 0.185, 0.647, 0.717],
    [0.681, 0.69, 0.215, 0.565, 0.593],
    [1.73, 0.688, 0.262, 0.535, 0.601],
  ])
  shell(body, team, [
    [-1.786, 0.766, 0.493, 0.897, 0.943],
    [-1.572, 0.794, 0.438, 0.926, 0.977],
    [-1.201, 0.748, 0.381, 0.959, 1.012],
    [-0.799, 0.875, 0.422, 0.983, 1.044],
    [-0.598, 0.989, 0.348, 0.951, 1.015],
    [0.417, 0.994, 0.346, 0.931, 1.005],
    [0.572, 0.972, 0.413, 0.899, 0.974],
    [0.77, 0.704, 0.426, 0.821, 0.857],
    [1.612, 0.711, 0.42, 0.773, 0.838],
    [1.741, 0.874, 0.467, 0.809, 0.858],
  ])
  canopy(body, 0.908, [
    [-0.888, 0.82, 0.976, 1.01],
    [-0.664, 0.837, 1.239, 1.263],
    [-0.469, 0.848, 1.376, 1.419],
    [0.229, 0.853, 1.397, 1.414],
    [0.394, 0.852, 1.311, 1.361],
    [0.48, 0.834, 0.992, 1.015],
  ])
  box(body, team, 1.528, 0.098, 0.958, 0, 1.413, -0.082, 0.045)
  box(body, carbon, 1.448, 0.066, 0.089, 0, 1.372, -0.537, 0.024)
  box(body, dark, 1.244, 0.117, 0.121, 0, 1.491, -0.432, 0.026)
  for (let j = 0; j < 12; j++) {
    const x = (j - 5.5) * 0.098
    box(body, j === 0 || j === 11 ? rim : headlight, 0.076, 0.061, 0.021, x, 1.491, -0.498, 0.01)
  }
  for (let i = 0; i < 5; i++) box(body, trim, 0.062, 0.037, 0.592, (i - 2) * 0.229, 1.457, 0.003, 0.016)
  box(body, trim, 1.821, 0.445, 0.234, 0, 0.714, -1.697, 0.065)
  box(body, dark, 1.749, 0.305, 0.099, 0, 0.743, -1.786, 0.047)
  for (let i = 0; i < 11; i++) {
    box(body, satin, 0.028, 0.217, 0.04, (i - 5) * 0.085, 0.741, -1.844)
  }
  box(body, carbon, 0.672, 0.092, 0.095, 0, 0.738, -1.853, 0.021)
  box(body, rim, 0.295, 0.028, 0.016, 0, 0.74, -1.903)
  box(body, carbon, 1.598, 0.199, 0.209, 0, 0.459, -1.788, 0.048)
  box(body, shadowMetal, 1.125, 0.157, 0.211, 0, 0.292, -1.692, 0.035).rotation.x = -0.456
  for (let i = 0; i < 6; i++)
    box(body, dark, 0.061, 0.086, 0.034, (i - 2.5) * 0.142, 0.341, -1.797).rotation.x = -0.456
  // Raised ram intake with a curved throat and sloped return.
  loft(
    body,
    carbon,
    [
      [-1.574, 0.401, 0.965, 1.087],
      [-1.498, 0.411, 0.969, 1.102],
      [-1.306, 0.384, 0.991, 1.09],
      [-0.987, 0.305, 1.012, 1.035],
    ].map(([z, x, low, top]) => [
      [-x, low, z],
      [0.057 - x, top - 0.008, z],
      [0.074 - x, top, z],
      [x - 0.074, top, z],
      [x - 0.057, top - 0.008, z],
      [x, low, z],
    ]),
  )
  box(body, dark, 0.653, 0.088, 0.097, 0, 1.022, -1.501)
  grille(body, 0.631, 0.078, 0, 1.028, -1.554, 0.038)
  box(body, satin, 0.638, 0.016, 0.029, 0, 1.076, -1.571)
  // Recessed fairlead and winch.
  box(body, satin, 0.568, 0.121, 0.096, 0, 0.454, -1.884, 0.038)
  box(body, dark, 0.463, 0.074, 0.036, 0, 0.452, -1.922, 0.014)
  box(body, carbon, 0.602, 0.077, 0.134, 0, 0.419, 1.817)
  for (let i = 0; i < 6; i++) {
    box(body, shadowMetal, 0.013, 0.062, 0.036, (i - 2.5) * 0.06, 0.45, -1.928)
    box(body, satin, 0.021, 0.059, 0.086, (i - 2.5) * 0.073, 0.433, 1.862)
  }
  box(body, team, 1.754, 0.342, 0.159, 0, 0.69, 1.713, 0.046)
  box(body, carbon, 1.338, 0.164, 0.118, 0, 0.652, 1.768, 0.041)
  box(body, carbon, 1.416, 0.23, 0.198, 0, 0.41, 1.73, 0.043)
  box(body, satin, 0.699, 0.092, 0.146, 0, 0.326, 1.827, 0.026)
  grille(body, 0.984, 0.246, 0, 0.742, -1.838)
  grille(body, 1.293, 0.139, 0, 0.651, 1.829)
  nameplate(body, 'ATLAS', 0.653, 1.831)
  // Place the spare on the sloped carrier and cinch it down with straps.
  const spare = group(body, 0, 1.009, 1.071)
  spare.rotation.x = 0.36
  cyl(spare, rubber, 0.453, 0.228, 0, 0, 0, 32)
  ring(spare, rubber, 0.375, 0.069, 0, 0.081).rotation.x = Math.PI / 2
  cyl(spare, satin, 0.288, 0.023, 0, 0.116, 0, 32)
  ring(spare, chrome, 0.276, 0.014, 0, 0.127).rotation.x = Math.PI / 2
  cyl(spare, dark, 0.101, 0.063, 0, 0.119, 0, 12)
  for (let i = 0; i < 28; i++) {
    const bg = group(spare)
    bg.rotation.y = (TAU * i) / 28
    box(bg, tireBlock, 0.078, 0.261, 0.04, 0, 0, 0.447).rotation.z = 0.19
    if (i % 2 === 0) cyl(bg, carbon, 0.035, 0.023, 0, 0.125, 0.207, 8)
  }
  for (const s of [-1, 1]) {
    const p = (x, y, z) => V(s * x, y, z)
    const bar = (material, a, b, r = 0.044) => {
      const start = p(...a),
        end = p(...b),
        mid = start.clone().lerp(end, 0.5)
      const tube = cyl(body, material, r, start.distanceTo(end) + r * 0.67, mid.x, mid.y, mid.z, 14)
      tube.quaternion.setFromUnitVectors(V(0, 1, 0), end.sub(start).normalize())
    }
    for (const z of [FRONT_Z, REAR_Z]) {
      const armor = [],
        curb = []
      for (let j = 0; j <= 12; j++) {
        const a = -0.33 + (j * 3.8) / 12
        const pt = (x, r) => [x * s, 0.446 + r * Math.sin(a), z + r * Math.cos(a)]
        const width = 1.227 - 0.085 * Math.cos(a) ** 2
        armor.push([pt(width, 0.552), pt(width - 0.05, 0.583), pt(0.777, 0.586), pt(0.67, 0.455)])
        curb.push([pt(0.713, 0.49), pt(width, 0.49), pt(width + 0.013, 0.538), pt(width, 0.563)])
        if (j % 2 === 0)
          cyl(body, chrome, 0.018, 0.02, ...pt(width + 0.016, 0.527), 6).rotation.z = Math.PI / 2
      }
      loft(body, team, armor)
      loft(body, carbon, curb)
    }
    box(body, team, 0.154, 0.548, 1.076, s * 0.947, 0.623, -0.002, 0.029)
    box(body, carbon, 0.025, 0.095, 0.953, s * 1.028, 0.451, 0, 0.012)
    box(body, rim, 0.013, 0.017, 0.879, s * 1.043, 0.443, 0, 0.006)
    for (let i = 0; i < 3; i++) box(body, satin, 0.019, 0.035, 0.053, s * 1.046, 0.464, 0.263 + 0.073 * i)
    for (const z of [-0.496, 0.496]) box(body, carbon, 0.008, 0.382, 0.011, s * 1.025, 0.676, z)
    box(body, carbon, 0.027, 0.069, 0.167, s * 1.03, 0.798, 0.263, 0.009)
    box(body, satin, 0.032, 0.021, 0.139, s * 1.045, 0.813, 0.263, 0.005)
    box(body, trim, 0.068, 0.143, 1.094, s * 1.006, 0.373, 0, 0.018)
    bar(carbon, [1.035, 0.369, 0.463], [1.083, 0.233, 0.447], 0.032)
    bar(carbon, [1.035, 0.369, -0.463], [1.083, 0.233, -0.447], 0.032)
    bar(shadowMetal, [1.077, 0.245, -0.554], [1.077, 0.245, 0.531], 0.057)
    bar(rim, [1.11, 0.273, -0.467], [1.11, 0.273, 0.455], 0.013)
    bar(carbon, [0.813, 0.944, -0.831], [0.743, 1.396, -0.514], 0.054)
    bar(team, [0.855, 0.912, 0.433], [0.737, 1.387, 0.279], 0.091)
    bar(carbon, [0.84, 0.955, -0.816], [0.858, 0.955, 0.486], 0.047)
    bar(shadowMetal, [0.858, 0.955, 0.053], [0.755, 1.383, 0.046], 0.036)
    mirror(body, s, team, p(0.808, 1.007, -0.488), p(1.05, 1.108, -0.44))
    bar(carbon, [0.749, 1.338, 0.357], [0.853, 0.877, 1.584], 0.059)
    bar(satin, [0.847, 0.891, 0.551], [0.785, 1.146, 0.935], 0.034)
    bar(shadowMetal, [0.678, 0.872, 1.584], [0.23, 1.262, 0.693], 0.033)
    bar(trim, [0.484, 0.887, 1.513], [0.193, 1.15, 1.108], 0.034)
    box(spare, trim, 0.848, 0.022, 0.061, 0, 0.157, 0).rotation.y = s * 0.776
    const lensGroup = group(body, s * 0.669, 0.749, -1.845)
    cyl(lensGroup, chrome, 0.148, 0.068).rotation.x = Math.PI / 2
    cyl(lensGroup, carbon, 0.134, 0.069, 0, 0, -0.016).rotation.x = Math.PI / 2
    ring(lensGroup, headlight, 0.103, 0.016, 0, 0, -0.053)
    cyl(lensGroup, headlight, 0.058, 0.032, 0, 0, -0.053).rotation.x = Math.PI / 2
    bar(satin, [0.309, 0.439, -1.919], [0.332, 0.596, -1.915], 0.024)
    bar(satin, [0.332, 0.596, -1.915], [0.149, 0.628, -1.914], 0.024)
    bar(satin, [0.149, 0.628, -1.914], [0, 0.628, -1.914], 0.024)
    bar(carbon, [0.376, 0.431, -1.903], [0.784, 0.489, -1.93], 0.062)
    bar(carbon, [0.78, 0.49, -1.93], [1.049, 0.547, -1.71], 0.057)
    bar(carbon, [0.956, 0.481, -1.771], [0.926, 0.902, -1.781], 0.043)
    ring(body, red, 0.058, 0.019, s * 0.453, 0.397, -1.946, 18)
    // Tailgate hinges, protective tubes and the diagonal dampers on
    // the spare-wheel carrier, with their contrasting collars.
    bar(chrome, [0.684, 1.113, 0.681], [0.517, 0.862, 1.481], 0.028)
    bar(red, [0.629, 1.03, 0.947], [0.519, 0.856, 1.477], 0.053)
    bar(carbon, [0.584, 0.949, 1.164], [0.55, 0.903, 1.319], 0.06)
    bar(satin, [0.545, 0.819, 1.752], [0.326, 0.819, 1.752], 0.057)
    box(body, carbon, 0.076, 0.08, 0.067, s * 0.423, 0.818, 1.793)
    box(body, red, 0.142, 0.032, 0.084, s * 0.427, 0.818, 1.798)
    box(body, dark, 0.202, 0.315, 0.167, s * 0.811, 0.717, 1.744, 0.033)
    for (let i = 0; i < 3; i++) {
      box(body, brake, 0.162, 0.069, 0.061, s * 0.811, 0.628 + i * 0.09, 1.814, 0.018)
      box(body, lens, 0.11, 0.016, 0.021, s * 0.811, 0.639 + i * 0.09, 1.841)
    }
    bar(shadowMetal, [0.673, 0.413, 1.786], [1.002, 0.377, 1.665], 0.062)
    bar(carbon, [0.814, 0.541, 1.789], [0.989, 0.479, 1.671], 0.043)
    box(body, carbon, 0.266, 0.304, 0.059, s * 0.971, 0.337, 1.629, 0.023)
    box(body, rim, 0.195, 0.02, 0.015, s * 0.971, 0.231, 1.661)
    exhaust(body, s, nozzle)
  }
  bake(body)
}

// Only material instances allocated per vehicle belong to that vehicle.
// Glass, rubber, lights and metals are also used by the other car or ball.
const shared = new Set([
  sidewall,
  weave,
  honeycomb,
  carbon,
  rubber,
  shadowMetal,
  chrome,
  dark,
  ivory,
  windshield,
  brake,
  lamp,
  red,
  headlight,
  lens,
  tireBlock,
  satin,
  rotor,
  jetCore,
])
const flames = { ion: 0x39dcff, solar: 0xff903a, plasma: 0xcc79ff, prism: 0x4afaff }

export function vehicle(scene, teamId, options = {}) {
  const root = group(scene),
    sprung = group(root),
    body = group(sprung, 0, -MODEL_RIDE, 0)
  const isBlue = !teamId
  const color = isBlue ? 0x0053ec : 0xff5312
  const team = new T.MeshPhysicalMaterial({
    color,
    metalness: 0.52,
    roughness: 0.281,
    clearcoat: 1,
    clearcoatRoughness: 0.135,
    emissive: color,
    emissiveIntensity: 0.065,
  })
  const trim = paint(isBlue ? 0x062586 : 0xad2012, 0.44, 0.32)
  const rim = basic(isBlue ? 0x36dbff : 0xffd164)
  const model = options.model ?? 'pulsar'
  const nozzle = rim.clone()
  const make = model === 'atlas' ? atlas : model === 'vector' ? vector : bodyParts
  make(body, team, trim, rim, nozzle)
  carbonFinish(body)
  // The turbine pattern is shared. Only its tint belongs to this car.
  const core = jetCore.clone()
  for (const part of body.children) if (part.material === jetCore) part.material = core
  const livery = paintwork(body, team, trim, rim, isBlue)
  const proto = group(root)
  const tire = wheel(proto, rim, model)
  root.remove(proto)
  const wheels = [],
    jets = []
  for (let s of [-1, 1]) {
    for (let z of [FRONT_Z, REAR_Z]) {
      const pivot = group(root, HUB_X * s, HUB_Y, z)
      const rolling = tire.clone()
      rolling.scale.x = s
      // The tread must be mirrored, the sidewall lettering must read
      // normally from both sides. A second reflection turns just the band.
      for (const part of rolling.children) if (part.material === sidewall) part.scale.z = s
      pivot.add(rolling)
      box(pivot, red, 0.048, 0.202, 0.091, 0.147 * s, 0.017, -0.193, 0.015)
      wheels.push({ pivot, rolling, s, z })
    }
    const offroad = model === 'atlas',
      sport = model === 'vector'
    glow(body, 0xff0a00, (offroad ? 0.807 : 0.637) * s, offroad ? 0.76 : 0.65, 1.924, 0.82, 0.42, 0.68)
    glow(body, 0xbbefff, 0.694 * s, offroad ? 0.799 : sport ? 0.485 : 0.597, -1.924, 0.88, 0.56, 0.56)
    const jet = group(body, s * 0.568, 0.342, 2.023)
    const fire = glow(jet, isBlue ? 0x00adff : 0xff801a, 0, 0, 0.018, 0.8, 0.8, 0.91)
    const plasma = mesh(
      jet,
      new T.ConeGeometry(0.135, 1, 16),
      basic(0xfff5e1, { transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }),
    )
    plasma.rotation.x = Math.PI / 2
    const flare = glow(jet, 0xff8634, 0, 0, 0.2, 1.23, 1.13, 1)
    jets.push({ jet, fire, plasma, flare })
  }
  const contact = shadow(scene, 4.12 * CAR_SCALE, 6.2 * CAR_SCALE)
  const wash = plane(
    root,
    basic(color, {
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      map: jets[0].fire.material.map,
      blending: T.AdditiveBlending,
    }),
    4.4,
    5,
    0,
    0.04 - MODEL_RIDE,
    0.1,
  )
  wash.rotation.x = -Math.PI / 2
  const planeRotation = wash.quaternion.clone()
  const ground = V(),
    chassisUp = V(0, 1, 0)
  const inverse = new T.Quaternion()
  const localNormal = V()
  const dir = V()
  let skin = 'stock',
    finish = color,
    fx
  let disposed = false
  function tintJets(time) {
    if (!fx) return
    for (let i = 0; i < jets.length; i++) {
      const { fire, plasma, flare } = jets[i]
      const tint = fire.material.color
      if (fx === 'prism') tint.setHSL(0.52 + time * 0.44 + i * 0.32, 1, 0.52)
      else tint.setHex(flames[fx])
      plasma.material.color.copy(tint).lerp(lamp.color, 0.39)
      flare.material.color.copy(tint)
      if (!i) {
        nozzle.color.copy(tint)
        core.color.copy(tint).lerp(lamp.color, 0.12)
      }
    }
  }
  function customize(next = {}) {
    if (disposed) return
    skin = next.skin ?? skin
    finish = next.color ?? finish
    livery.apply(skin, finish)
    wash.material.color.setHex(finish)
    if (fx !== next.fx && next.fx) {
      fx = next.fx
      tintJets(0)
    }
  }
  customize(options)
  for (const { plasma, flare } of jets) plasma.visible = flare.visible = false
  contact.visible = false
  return {
    root,
    jets,
    customize,
    dispose() {
      if (disposed) return
      disposed = true
      const geometries = new Set(),
        materials = new Set()
      for (const object of [root, contact]) {
        object.removeFromParent()
        object.traverse((child) => {
          if (child.isMesh) geometries.add(child.geometry)
          if (child.material && !shared.has(child.material)) materials.add(child.material)
        })
      }
      const lightMap = jets[0].fire.material.map
      for (const mat of materials) {
        if (mat.map && mat.map !== lightMap && mat !== trim && mat !== team && mat !== core) mat.map.dispose()
        mat.dispose()
      }
      for (const geometry of geometries) geometry.dispose()
      livery.dispose()
      root.clear()
    },
    update(c, t) {
      root.visible = contact.visible = !!c && !c.demoTime
      if (!root.visible) return
      const lift = c.settleLift ?? 0
      root.position.copy(c.p).addScaledVector(c.normal, lift)
      root.quaternion.copy(c.q).premultiply(c.settle)
      const pitch = c.leanPitch * 0.028 + (c.pitchLoad ?? 0)
      const roll = c.lean * 0.066 + (c.rollLoad ?? 0)
      // Share finite suspension travel between heave, roll and pitch. The
      // low bumper and wheel arches set separate limits on compression.
      const heave = c.compression
      const endLoad = heave + 1.97 * Math.abs(pitch) + 0.84 * Math.abs(roll)
      const wheelLoad = heave + 1.14 * Math.abs(pitch) + 0.98 * Math.abs(roll)
      const travel = 1 / Math.max(1, endLoad / 0.126, wheelLoad / 0.103)
      sprung.position.y = -heave * travel
      sprung.rotation.set(pitch * travel, 0, roll * travel)

      // In flight c.normal still describes the takeoff surface. Query the
      // nearest boundary for the landing, including transitions onto walls.
      // Strut extension and chassis compression change the separation
      // between the body, wheels and the contact shadow independently.
      let height = boundary(root.position, ground) / CAR_SCALE
      localNormal.copy(ground)
      localNormal.applyQuaternion(inverse.copy(root.quaternion).invert())
      const { x: nx, y: ny, z: nz } = localNormal
      // Keep the taller roof and spoiler above the pitch during a
      // nose-to-roof rollover without adding a second physical impulse.
      if (ny < 0) {
        // The tall Atlas cab and light bar extend beyond the shared
        // body collider. Only adjust what is drawn, never the chassis.
        let clearance = roofClearance(localNormal)
        if (model === 'atlas') {
          const cab = 0.764 * Math.abs(nx) - 0.812 * ny + Math.max(0.561 * nz, -0.397 * nz)
          const lightBar = 0.622 * Math.abs(nx) - 0.9 * ny + 0.498 * nz
          clearance = Math.max(clearance, Math.max(cab, lightBar) * CAR_SCALE)
        }
        const lift = Math.max(0, clearance - height * CAR_SCALE)
        root.position.addScaledVector(ground, lift)
        height += lift / CAR_SCALE
      }
      const droop = c.onGround
        ? 0.19
        : T.MathUtils.lerp(0.074, 0.19, T.MathUtils.smoothstep(c.air ?? 0, 0, 0.08))
      const steer = Math.tan(c.steeringAngle)
      const angle = -c.travel / (0.44 * CAR_SCALE)
      for (const { pivot, rolling, s, z } of wheels) {
        const x = pivot.position.x
        // A shorter turning radius gives the inside front tyre more lock.
        const yaw = z < 0 ? -Math.atan(steer / (1 - 0.34 * s * steer)) : 0
        pivot.rotation.y = yaw
        // Project the whole steered tread onto the plane, including the
        // outer shoulder that reaches the ground first during a roll.
        const sin = Math.sin(yaw),
          cos = Math.cos(yaw)
        const axial = Math.abs(nx * cos - nz * sin)
        const along = nz * cos + nx * sin
        const hub = height + x * nx + HUB_Y * ny + z * nz
        const extent = tyreExtent(axial, Math.hypot(ny, along))
        const reach = ny > 0.001 ? T.MathUtils.clamp((hub - extent) / ny, -0.105, droop) : droop
        const load = (heave + pitch * z - roll * x) * travel - reach
        const squash = c.onGround ? T.MathUtils.clamp(load * 0.44, 0, 0.045) : 0
        pivot.scale.y = 1 - squash / 0.44
        // Keep the loaded contact patch planted as the tyre compresses.
        const compressed = tyreExtent(axial, Math.hypot(ny * pivot.scale.y, along))
        pivot.position.y = HUB_Y - reach - (extent - compressed) / Math.max(0.2, ny)
        rolling.rotation.x = angle
      }
      wash.visible = c.onGround
      if (c.onGround) {
        wash.position.copy(localNormal).multiplyScalar(0.04 - height)
        wash.quaternion.setFromUnitVectors(chassisUp, localNormal).multiply(planeRotation)
        wash.translateY(-0.1)
        contact.position.copy(root.position).addScaledVector(ground, 0.021 - height * CAR_SCALE)
        contact.quaternion.multiplyQuaternions(root.quaternion, wash.quaternion)
      } else {
        contact.position.set(c.p.x, 0.021, c.p.z)
        dir.set(0, 0, 1).applyQuaternion(c.q)
        contact.rotation.set(-Math.PI / 2, Math.atan2(dir.x, dir.z), 0, 'YXZ')
      }
      const clearance = c.onGround ? lift / CAR_SCALE : Math.max(0, c.p.y / CAR_SCALE - MODEL_RIDE)
      contact.material.opacity = 0.92 * Math.exp(-0.32 * clearance)
      contact.scale.setScalar(1 + (clearance + MODEL_RIDE) * 0.054)
      if (fx === 'prism') tintJets(t)
      jets.forEach(({ fire, plasma, flare }, i) => {
        plasma.visible = c.boosting
        const length =
          (c.boosting ? 1.82 : 0.13 + 0.08 * Math.abs(c.throttle)) * (0.92 + 0.19 * Math.sin(t * 68 + i))
        plasma.scale.y = length
        plasma.position.z = length * 0.5
        flare.visible = c.boosting
        fire.material.opacity = c.boosting ? 1 : 0.47
      })
    },
  }
}
