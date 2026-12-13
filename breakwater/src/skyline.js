import { buildMesh } from 'zorzajs'

// Non-playable perimeter, behind the local buildings and street. Distances
// are in metres, with each street drawn in its own local frame facing +Z.
export function skyline() {
  const positions = [], indices = [], normals = [], tangents = [], colors = []
  let seed = 762941
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const tint = (color, t) => color.map(v => Math.min(v * t, 1))
  const slate = [.108, .122, .136], trim = [.48, .438, .35], dark = [.054, .069, .086]
  const walls = [[.246, .155, .132], [.27, .268, .24], [.24, .185, .126], [.093, .16, .17], [.24, .135, .112]]
  const foliage = [[.059, .111, .078], [.076, .136, .068], [.124, .155, .062], [.092, .139, .069]]
  const bark = [.069, .052, .044]
  let dx = 1, dz = 0

  function vertex(x, y, z, color) {
    positions.push(24 + dx * x - dz * z, y, 24 + dz * x + dx * z)
    normals.push(-dz, 0, dx)
    tangents.push(dx, 0, dz, 1)
    colors.push(...color, 1)
    return positions.length / 3 - 1
  }
  function panel(x, y, z, w, h, color, back = 0, shift = 0, top = color) {
    const k = vertex(x, y, z, color)
    vertex(x + w, y, z, color)
    vertex(x + w + shift, y + h, z + back, top)
    vertex(x + shift, y + h, z + back, top)
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }

  // A low-poly crown from irregular horizontal rings. Vary radius and
  // elevation on separate axes to leave gaps between neighbouring trees.
  function tree(x, z, height) {
    const width = Math.min(2.84, height * (.19 + rand() * .18))
    const lean = (rand() - .5) * width * .54
    const base = foliage[Math.floor(rand() * foliage.length)]
    const sun = -.74 * dx + .38 * dz
    const narrow = rand() < .28
    panel(x - .13, 0, z, .26, height * .64, bark, 0, lean)
    panel(x - .13, 0, z + .01, .068, height * .35, tint(bark, 1.57), 0, lean * .55)
    for (const sign of [-1, 1]) {
      panel(x + lean * .46, height * .29, z, .11, height * .18, bark, .05, sign * width * .58)
    }

    const radii = narrow ? [.46, .83, .67, .48, .14] : [.51, .93, 1, .77, .31]
    const levels = [.35, .43, .69, .86, 1]
    const phase = rand() * 6.28
    const first = positions.length / 3
    for (let row = 0; row < levels.length; row++) {
      const t = levels[row]
      const mid = x + lean * t
      for (let j = 0; j < 8; j++) {
        const a = phase + j * Math.PI / 4
        const nx = Math.cos(a), nz = Math.sin(a)
        const r = width * radii[row] * (.78 + rand() * .41)
        const elevation = height * (t + (rand() - .5) * .083)
        const light = (.48 + .64 * t + .24 * rand()) * (1 + .32 * nx * sun)
        const color = tint(base, light)
        if (row >= 3) color[0] += .023 * (row - 2)
        const k = vertex(mid + r * nx, elevation, z + r * nz * .81, color)
        if (row) {
          const next = j === 7 ? k - 7 : k + 1
          indices.push(k - 8, k, next, k - 8, next, next - 8)
        }
      }
    }
    for (let i = 1; i < 7; i++) {
      indices.push(first, first + i, first + i + 1, first + 32, first + 33 + i, first + 32 + i)
    }

    // Small square sprays around the contour break up the facets and echo
    // the scale of needles and leaves in the destructible foreground.
    for (let j = 0; j < 13; j++) {
      const t = .42 + rand() * .49
      const u = (t - .42) / .49
      const reach = narrow ? .81 - u * .43 : .86 - u * .27 + .15 * Math.sin(u * Math.PI)
      const side = j % 2 ? 1 : -1
      const size = width * (.13 + .24 * rand())
      const tip = x + lean * t + side * (width * reach + size * .5)
      const span = size + .22 * width
      const px = side > 0 ? tip - span : tip
      const shade = .5 + t * .65 + rand() * .28 + side * sun * .16
      panel(px, height * t, z + .12 * width, span, size * (.64 + rand() * .6), tint(base, shade))
    }
  }

  panel(-180, -.065, 180, 360, 0, [.093, .097, .097], -360)
  for (const [sx, sz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    dx = sx
    dz = sz
    const exposure = .76 + .37 * Math.max(0, .74 * dz + .38 * dx)
    for (const far of [true, false]) {
      const extent = far ? 111 : 54
      let x = -extent
      while (x < extent) {
        const w = 9 + Math.floor(rand() * 10)
        const z = far ? -88 - rand() * 14 : -41 - rand() * 4
        const levels = far ? 3 + Math.floor(rand() * 7) : 2 + Math.floor(rand() * 3)
        const h = levels * 3.1 + .36
        const c = walls[Math.floor(rand() * walls.length)]
        const haze = far ? .19 + rand() * .065 : .049 + rand() * .024
        const sky = [.62, .65, .76]
        const fog = (color, light = 1) => color.map((v, k) => Math.min(1, (1 - haze) * v * light + haze * sky[k]))
        const eaves = 1.5 + rand() * 1.35
        const roof = rand() < .24 ? [.202, .097, .062] : slate
        const cornice = fog(trim, .77)
        const stone = fog(c, exposure)
        panel(x, -.1, z, w, h + .1, fog(c, exposure * .53), 0, 0, stone)
        panel(x, h, z, w, eaves, fog(roof, .67), -1.6, 0, fog(roof, 1.14))
        panel(x, h - .16, z + .05, w, .25, cornice)
        panel(x + w * .16, h, z - .75, .7, 3.3, fog(c))
        panel(x + w * .16 - .1, h + 3.26, z - .75, .9, .22, fog(slate))
        const cols = Math.floor(w / 2.5)
        if (!far) {
          for (const edge of [x, x + w]) {
            const shade = fog(c, .54)
            const k = vertex(edge, -.1, z, shade)
            vertex(edge, h, z, shade)
            vertex(edge, h + eaves, z - 1.6, shade)
            vertex(edge, h + eaves, z - 6, shade)
            vertex(edge, -.1, z - 6, shade)
            indices.push(k, k + 1, k + 2, k, k + 2, k + 3, k, k + 3, k + 4)
          }
          // Recessed entries, gutter, stone corners and roofline dormers.
          panel(x, -.1, z + .05, w, .53, fog(slate))
          panel(x, 3.18, z + .05, w, .17, cornice)
          panel(x + .18, 0, z + .07, .16, h - .17, fog(slate, .65))
          panel(x + w - .29, .45, z + .06, .23, h - .67, cornice)
          panel(x, h - .34, z + .06, w, .16, fog(dark, .72))
          panel(x, h + eaves - .1, z - 1.55, w, .13, fog(slate))
          for (let i = 1; i < cols; i += 2) {
            const px = x + (i + .5) * w / cols
            panel(px - .69, h + .03, z + .02, 1.38, 1.24, stone)
            panel(px - .47, h + .16, z + .05, .94, .94, fog(dark))
            panel(px - .82, h + 1.27, z + .08, 1.64, .18, cornice)
          }
        }
        for (let i = 0; i < cols; i++) for (let y = 0; y < levels; y++) {
          const px = x + (i + .5) * w / cols - .55, py = .85 + 3.1 * y
          if (!far && !y && i === (cols >> 1)) {
            panel(px - .26, 0, z + .1, 1.62, 2.71, cornice)
            panel(px - .11, 0, z + .13, 1.32, 2.52, fog(dark))
            panel(px - .04, 2.03, z + .15, 1.18, .4, fog([.82, .53, .24]))
            panel(px + .5, 0, z + .16, .09, 2.04, stone)
            continue
          }
          const lit = rand() < .14
          const glass = lit ? [.96, .54, .215] : tint(dark, .54 + rand())
          panel(px, py, z + .05, 1.1, 1.61, fog(glass), 0, 0, fog(glass, lit ? .83 : 1.58))
          if (!far) {
            panel(px - .08, py - .13, z + .07, 1.26, .15, cornice)
            panel(px + .5, py, z + .08, .09, 1.61, stone)
            panel(px, py + 1.07, z + .09, 1.1, .08, stone)
            if (i % 3 === 1 && y > 0) {
              panel(px - .28, py - .32, z + .59, 1.66, .18, fog(slate))
              panel(px - .28, py + .49, z + .59, 1.66, .085, fog(dark))
              for (let j = 0; j < 5; j++) panel(px - .28 + .396 * j, py - .14, z + .59, .075, .65, fog(dark))
            }
          }
        }
        x += w - .02
      }
    }

    // A low retaining wall and a broken avenue soften the transition
    // from the open square to the next row of townhouses.
    panel(-33, -.1, -35, 66, .76, [.084, .089, .096])
    panel(-33, .64, -35, 66, .11, [.17, .167, .157])
    for (let i = 0; i < 16; i++) {
      const x = -25 + i * 3.35 + (rand() - .5) * 1.6
      tree(x, -28 - rand() * 6, 3.8 + rand() * 4.25)
    }
  }
  return buildMesh({ name: 'coast', positions, normals, tangents, indices, colors, material: 6, wideIndices: true })
}
