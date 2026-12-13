import { buildMesh } from 'zorzajs'

// Crest heights in percent of distance, going clockwise from the north.
// A shared low pass in the eastern ridges leaves a channel to open sea.
const ridges = [
  {
    radius: 102, shade: [.039, .077, .091], light: [.161, .156, .069],
    profile: [4, -3, 5, 3, 8, 1, -6, -7, -4, 6, 9, 2, -4, 2, 4, 7, 3, -5, -4, 2, 9, 5, 2, 7],
  },
  {
    radius: 177, shade: [.106, .183, .208], light: [.227, .171, .095],
    profile: [11, 6, 13, 9, 4, 12, 6, -6, -2, 13, 8, 10, 4, -4, 7, 10, 14, 7, -3, 5, 11, 7, 16, 8],
  },
  {
    radius: 264, shade: [.31, .398, .465], light: [.243, .17, .095],
    profile: [20, 12, 17, 22, 16, 11, 3, -7, -5, 8, 19, 13, 8, 5, 10, 23, 16, 12, 5, 14, 20, 15, 11, 17],
  },
]
const circle = Math.PI * 2
const sections = 720
const rise = [0, .04, .21, .5, .76, 1]
const clamp = x => Math.max(0, Math.min(1, x))

function periodic(values, turn) {
  const pos = turn * values.length
  const i = Math.floor(pos), u = pos - i
  return values[i % values.length] +
    (values[(i + 1) % values.length] - values[i % values.length]) * u * u * (3 - 2 * u)
}

export function coast() {
  const positions = [], indices = [], colors = [], tangents = [], normals = []
  let seed = 724123
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  function vertex(x, y, z, sin, cos, rgb) {
    positions.push(x, y, z)
    normals.push(-sin, 0, cos)
    tangents.push(cos, 0, sin, 1)
    colors.push(...rgb, 1)
    return positions.length / 3 - 1
  }

  // Trees face the whole yard. One triangular fan per bough tier, with
  // a narrow strip of reflected sunlight on the sunward edge.
  function spruce(sin, cos, radius, base, height, rgb, layers) {
    const x = 24 + radius * sin, z = 24 - radius * cos
    const width = height * (.125 + random() * .163)
    const sun = -.74 * cos + .38 * sin
    const light = rgb.map((v, i) => v + [.082, .073, .027][i] * Math.abs(sun))
    const lean = (random() - .5) * width * .7
    const point = (t, y, color) => vertex(x + cos * t, base + height * y, z + sin * t, sin, cos, color)
    for (let j = 0; j < layers; j++) {
      const t = j / layers, mid = lean * t
      const w = width * (1 - .78 * t) * (.77 + .46 * random())
      const low = .09 + .65 * t
      const a = point(mid - w, low, sun < 0 ? light : rgb)
      const b = point(mid, low + .055, rgb)
      const c = point(mid + w, low + .045 * random(), sun > 0 ? light : rgb)
      const d = point(mid + lean / layers, j === layers - 1 ? 1 : low + .41, rgb)
      indices.push(a, b, d, b, c, d)
    }
  }

  ridges.forEach(({ radius, profile, shade, light }, layer) => {
    // All octaves wrap, including the seam directly ahead of the player.
    const fields = [11, 37, 89, 217, 493].map(n => Array.from({ length: n }, () => random() - .5))
    const points = Array.from({ length: sections }, (_, i) => {
      const turn = i / sections
      const [inlet, a, b, c, d] = fields.map(field => periodic(field, turn))
      const noise = (.019 + .014 * layer) * (a + .69 * b + .35 * c + .2 * d)
      const crest = radius * (.01 * periodic(profile, turn) + noise)
      const r = radius * (1 + .134 * inlet + .035 * a + .014 * b)
      return { sin: Math.sin(circle * turn), cos: Math.cos(circle * turn), crest, r, inlet }
    })
    function join(previous, begin) {
      for (let row = 1; row < rise.length; row++) {
        const left = previous + row, right = begin + row
        indices.push(left - 1, right - 1, right, left - 1, right, left)
      }
    }

    let previous
    const first = positions.length / 3
    for (let i = 0; i < sections; i++) {
      const { sin, cos, crest, r, inlet } = points[i]
      const prev = points[(i + sections - 1) % sections], next = points[(i + 1) % sections]
      const slope = (next.crest - prev.crest) * sections / (2 * circle * radius)
      const sun = clamp(.4 + .32 * (.74 * sin + .38 * cos) + .58 * slope * (-.74 * cos + .38 * sin))
      const haze = Math.pow(clamp(-.89 * sin - .46 * cos), 5)
      const h = Math.max(.02, crest + .65)
      const begin = positions.length / 3
      for (let row = 0; row < rise.length; row++) {
        const elevation = rise[row]
        const y = row === 0 ? -1.95 : -.65 + h * elevation + Math.max(-1, Math.min(0, crest + .65))
        const distance = r - radius * (.17 - .17 * elevation + .005 * random())
        const bounce = row === 1 ? .08 : 0
        const direct = (sun * sun + bounce) * (.58 + .56 * random()) * (.72 + .28 * elevation)
        const mist = .024 + (.06 + .134 * layer) * (1 - elevation) ** 2 + haze * .1
        const albedo = .85 + .21 * random() + .14 * inlet
        const rgb = shade.map((v, k) => clamp(
          v * albedo + light[k] * direct +
          mist * [1.13, 1, .84][k] + haze * [.091, .043, .013][k]
        ))
        vertex(24 + sin * distance, y, 24 - cos * distance, sin, cos, rgb)
      }
      if (i > 0 && (crest > -.65 || prev.crest > -.65)) join(previous, begin)
      previous = begin
      if (layer === 2 || crest < .47) continue
      // Stagger the stands up the slope, leaving occasional strips of
      // bare rock and a broken edge of taller firs along the skyline.
      for (const row of [2, 3, 4, 5]) {
        const stand = periodic(fields[1], i / sections) + .62 * periodic(fields[3], i / sections)
        if (random() < [.0, .0, .4, .26, .2, .08][row] + stand * .4) continue
        const p = (begin + row) * 3
        const distance = Math.hypot(positions[p] - 24, positions[p + 2] - 24) - .15 - .8 * random()
        const height = (.43 + random() ** 1.4 * .88 - stand * .23) *
          (layer ? 6.4 : 5.75) * Math.min(1, h * .48) * (row === 2 ? .72 : 1)
        const tint = .46 + .4 * random() + .06 * (row - 2)
        const rgb = shade.map((v, k) => v * tint + .017 + haze * [.19, .134, .077][k] +
          .082 * Math.max(0, -stand) * [1, .77, .23][k])
        const angle = (i + random() - .5) * circle / sections
        spruce(Math.sin(angle), Math.cos(angle), distance, positions[p + 1] - height * .24,
          height, rgb, layer || row === 2 ? 3 : 5)
      }
    }
    join(previous, first)
  })

  // The headlands sit beyond the editable yard. Give their stepped rock
  // faces the same warm west light as the shipyard and a cool haze in shade.
  const chalk = [.79, .76, .64], iron = [.055, .074, .089], red = [.59, .086, .044]
  const lantern = [2.4, 1.29, .39]
  const tint = (color, light) => color.map((v, k) => clamp(v * light + [.045, .059, .072][k]))
  function block(x, y, z, width, height, depth, color) {
    const a = x - width / 2, b = x + width / 2, c = z - depth / 2, d = z + depth / 2
    const corners = [[a, d], [b, d], [b, c], [a, c]]
    for (let side = 0; side < 4; side++) {
      const [x0, z0] = corners[side], [x1, z1] = corners[(side + 1) % 4]
      const rgb = tint(color, [.79, .39, .51, 1.06][side])
      const i = vertex(x0, y, z0, 0, 1, rgb)
      vertex(x1, y, z1, 0, 1, rgb)
      vertex(x1, y + height, z1, 0, 1, rgb)
      vertex(x0, y + height, z0, 0, 1, rgb)
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
    const top = tint(color, 1.08)
    const i = positions.length / 3
    for (const [px, pz] of corners) vertex(px, y + height, pz, 0, 1, top)
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  function skerry(x, z, width, depth, height, trees) {
    const stone = [.149, .151, .146]
    block(x, -1.6, z, width * .77, height + 1.6, depth * .78, stone)
    for (let i = 0; i < 80; i++) {
      const a = random() * circle, radius = .34 + .41 * random()
      const dx = Math.cos(a) * width * radius, dz = Math.sin(a) * depth * radius
      const h = Math.max(.96, 1.4 + (1.45 - radius * 2) * height + random() * .52)
      const shade = .36 + random() * .7
      block(x + dx, -1.5, z + dz, 1 + random() * 2.8, h, .8 + random() * 2.2,
        stone.map(v => v * shade))
    }
    for (let i = 0; i < trees; i++) {
      const a = x - 24 + width * (random() - .5) * .69
      const b = 24 - z + depth * (random() - .5) * .59
      const r = Math.hypot(a, b), size = 1.8 + random() ** 1.7 * 5.2
      spruce(a / r, b / r, r, height - .21 * size, size, [.055, .097, .098], 5)
    }
  }
  skerry(99, 31, 16, 11, 1.23, 16)
  skerry(85, 79, 19, 9, 1.69, 24)
  skerry(-34, 52, 23, 12, 1.15, 23)
  skerry(35, -55, 20, 12, 1.48, 0)

  // A small light station on the northern approach. Its tapered masonry
  // and lantern use separate rings so the gallery reads against the sky.
  function ring(y, height, lower, upper, color) {
    const segments = 12
    for (let i = 0; i < segments; i++) {
      const a = circle * i / segments, b = circle * (i + 1) / segments
      const nx = Math.sin((a + b) / 2), nz = Math.cos((a + b) / 2)
      const rgb = tint(color, .44 + .65 * Math.max(0, -.84 * nx + .46 * nz))
      const point = (angle, r, h) => vertex(35 + Math.sin(angle) * r, h, -55 + Math.cos(angle) * r, -nx, nz, rgb)
      const k = point(a, lower, y)
      point(b, lower, y)
      point(b, upper, y + height)
      point(a, upper, y + height)
      indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
    }
  }
  ring(1.46, .74, 3.08, 2.51, iron)
  ring(2.2, 3.5, 2.42, 2.12, chalk)
  ring(5.7, 3.3, 2.12, 1.84, red)
  ring(9, 3.1, 1.84, 1.61, chalk)
  ring(12.1, .66, 1.61, 2.25, iron)
  ring(12.76, .31, 2.25, 2.25, red)
  ring(13.07, .69, 1.36, 1.36, iron)
  ring(13.76, 1.31, 1.28, 1.28, lantern)
  ring(15.07, .18, 1.64, 1.64, iron)
  ring(15.25, .93, 1.64, .21, red)
  ring(13.87, .1, 2.2, 2.2, iron)
  for (let j = 0; j < 8; j++) {
    const a = circle * j / 8
    for (const r of [1.32, 2.16]) {
      block(35 + r * Math.sin(a), 13.07, -55 + r * Math.cos(a), .11, r > 2 ? .81 : 2.02, .11, iron)
    }
  }
  block(35, 16.17, -55, .23, .79, .23, iron)
  for (const y of [4, 7.12, 10.36]) block(35, y, -55 + 2.29 - .086 * (y - 4), .48, 1.04, .3, iron)
  block(35, 2.2, -52.66, 1.13, 1.93, .26, red)
  // The keeper's cottage, slate roof, chimney, landing and timber piles.
  block(29.5, 1.46, -54.7, 5.4, 2.79, 4.12, red)
  for (let i = 0; i < 5; i++) block(29.5, 4.25 + .29 * i, -54.7, 6, .29, 4.8 - i * .93, iron)
  block(28, 4.62, -54.53, .64, 1.81, .7, red)
  for (const x of [28, 29.5, 31]) {
    block(x, 2.4, -52.6, .94, 1.18, .16, chalk)
    block(x, 2.55, -52.48, .7, .88, .16, lantern)
  }
  block(40, .79, -46.6, 2.5, .42, 10, [.18, .117, .067])
  for (const x of [38.79, 41.21]) {
    for (let z = -50; z <= -42; z += 2) block(x, -1.25, z, .36, 2.85, .36, iron)
  }
  return buildMesh({ name: 'coast', positions, normals, tangents, colors, indices, material: 6, wideIndices: true })
}
