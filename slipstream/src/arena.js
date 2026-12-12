import * as T from 'three'
import { FIELD as F } from './game.js'
import {
  V,
  TAU,
  random,
  mesh,
  group,
  basic,
  paint,
  plane,
  box,
  cyl,
  beam,
  glowTex,
  bake,
  repeat,
  texture,
} from './art.js'

const { x: X, z: Z, goal: G, bar: H, depth: D, corner: C, curve: R, height: TOP } = F
const A = X - C,
  B = A + (C * Math.PI) / 2,
  L = B + Z - C
const rand = random(1321)
const steel = paint(0x687d97, 0.56, 0.37),
  carbon = paint(0x182338, 0.42, 0.48),
  obsidian = paint(0x090f1f, 0.42, 0.38)
const ice = basic(0xd1edff),
  silver = paint(0xb1c3cc, 0.67, 0.29),
  shadow = basic(0x070d1e)
const glass = basic(0x78b5ff, { transparent: true, opacity: 0.032, side: T.DoubleSide, depthWrite: false })
const halfPi = Math.PI / 2
const rise = (s) => T.MathUtils.smoothstep(s, A * 0.4, B + 0.5 * (L - B)) * 5.2
const edge = D + 1.6
const front = 4.8,
  lowerRows = 11,
  upperRows = 15
const corridor = front + lowerRows * 0.58 + 0.3
const balcony = corridor + 3.55
const rim = balcony + upperRows * 0.59 + 0.45

// s is arc length along one quarter of the pitch, starting at the goal centre.
function path(s, offset = 0, y = 0) {
  const phi = T.MathUtils.clamp((s - A) / C, 0, halfPi)
  return V(
    Math.min(A, s) + (C + offset) * Math.sin(phi),
    y,
    Z - C - Math.max(0, s - B) + (C + offset) * Math.cos(phi),
  )
}
function frame(parent, s, offset = 0, y = 0) {
  const p = path(s, offset, y),
    g = group(parent, p.x, p.y, p.z)
  g.rotation.y = T.MathUtils.clamp((s - A) / C, 0, halfPi)
  return g
}

// Uniform spacing along a curved tier, including the longer outer arc.
const distanceAt = (s, r) => s + r * T.MathUtils.clamp((s - A) / C, 0, halfPi)
const stationAt = (d, r) => (d < A ? d : d > B + r * halfPi ? d - r * halfPi : A + ((d - A) * C) / (C + r))
const aisleRadius = edge + 6
const aisles = Math.round(distanceAt(L, aisleRadius) / 16)
const bayLength = distanceAt(L, aisleRadius) / aisles

// Static light cards share one draw. Keep the hardware in world space
// and offset only the halo vertices in the camera plane.
const lights = []
function glow(parent, color, x, y, z, width, height, opacity) {
  lights.push({ p: parent.localToWorld(V(x, y, z)), tint: new T.Color(color), width, height, opacity })
}
function batchLights(scene) {
  const pos = [],
    offset = [],
    colors = [],
    uv = [],
    indices = []
  for (const { p, tint, width, height, opacity } of lights) {
    const k = pos.length / 3
    for (let i = 0; i < 4; i++) {
      const x = i % 2,
        y = i >> 1
      pos.push(p.x, p.y, p.z)
      offset.push((x - 0.5) * width, (y - 0.5) * height)
      colors.push(tint.r, tint.g, tint.b, opacity)
      uv.push(x, y)
    }
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }
  lights.length = 0
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('offset', new T.Float32BufferAttribute(offset, 2))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('tint', new T.Float32BufferAttribute(colors, 4))
  geo.setIndex(indices)
  const material = new T.ShaderMaterial({
    uniforms: { sprite: { value: glowTex } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec2 offset;
      attribute vec4 tint;
      varying vec4 shade;
      varying vec2 coord;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.);
        mv.xy += offset;
        shade = tint;
        coord = uv;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D sprite;
      varying vec2 coord;
      varying vec4 shade;
      void main() {
        gl_FragColor = texture2D(sprite, coord) * shade;
        #include <colorspace_fragment>
      }`,
  })
  mesh(scene, geo, material)
}

// Keep panel spacing unchanged around corners by measuring UVs along the offset curve.
function ribbon(parent, material, profile, start = 0, end = L, tile = L, slope = false) {
  const points = [],
    uv = [],
    indices = []
  const rows = profile.length,
    steps = Math.ceil(end - start)
  const span = (s) => distanceAt(s, profile[0][0])
  for (let i = 0; i <= steps; i++) {
    const s = start + ((end - start) * i) / steps
    for (let j = 0; j < rows; j++) {
      const [d, y, lift = slope] = profile[j]
      const p = path(s, d, y + (lift ? rise(s) : 0))
      points.push(p.x, p.y, p.z)
      uv.push((span(s) - span(start)) / tile, j / (rows - 1))
      const k = i * rows + j
      if (i && j) indices.push(k - 1 - rows, k - rows, k, k - 1 - rows, k, k - 1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  material.side = T.DoubleSide
  return mesh(parent, geo, material)
}
function net(opacity, scale = 1) {
  const map = repeat(
    texture(256, 444, (c) => {
      c.lineWidth = 3.1 * scale
      c.strokeStyle = '#b9e5ff'
      for (let i = -1; i <= 1; i++)
        for (let j = 0; j < 4; j++) {
          const x = 256 * i + (j % 2) * 128,
            y = j * 222
          c.beginPath()
          for (let k = 0; k < 6; k++)
            c.lineTo(x + 148 * Math.sin((k * TAU) / 6), y + 148 * Math.cos((k * TAU) / 6))
          c.closePath()
          c.stroke()
        }
    }),
    1,
    1,
  )
  return basic(0xffffff, { map, transparent: true, opacity, depthWrite: false, side: T.DoubleSide })
}

// Individual spectators on solid, stepped terraces. One point primitive per
// spectator preserves parallax and depth testing with a single draw per stand.
function crowd(parent, upper, team) {
  const pos = [],
    rgb = [],
    seed = []
  const colors = [team, team, team, 0x65b3fa, 0xd3e0fa, 0xff8c32, 0xfbefe2, 0xa983d1, 0x4583c5, 0xb6f8f6].map(
    (c) => new T.Color(c),
  )
  const rows = upper ? upperRows : lowerRows
  const depth = upper ? edge + 4.4 : edge,
    height = upper ? balcony : front
  const dz = upper ? 0.87 : 0.81,
    dy = upper ? 0.59 : 0.58
  const stairs = [[depth, height - 0.58]]
  for (let row = 0; row < rows; row++) {
    const z = depth + row * dz,
      y = height + row * dy
    stairs.push([z, y], [z + dz, y])
    const r = z + dz * 0.46,
      pitch = 0.645
    const width = L + r * halfPi
    const count = Math.floor(width / pitch)
    for (let j = 0; j < count; j++) {
      const d = ((j + 0.45) * width) / count
      const s = stationAt(d, r)
      const block = distanceAt(s, aisleRadius) / bayLength
      if (Math.abs((block % 1) - 0.5) * bayLength < 0.83 || rand() < 0.035) continue
      const h = y + 0.37 + (upper ? rise(s) : 0)
      const p = path(s + 0.17 * (rand() - 0.5), r, h + rand() * 0.31)
      pos.push(...p.toArray())
      const tint =
        Math.sin(block * 3.14 + row * 0.07) > 0.27 && rand() < 0.57
          ? team
          : colors[Math.floor(rand() * colors.length)]
      const key = 0.08 + rand() ** 1.5 * 0.51 + (0.5 + Math.cos(block * TAU)) * 0.045
      const shade = (0.47 + 0.57 * Math.sin((Math.PI * (row + 0.4)) / rows)) * key
      rgb.push(tint.r * shade, tint.g * shade, tint.b * shade)
      seed.push(rand())
    }
  }
  ribbon(parent, shadow, stairs, 0, L, L, upper)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('shade', new T.Float32BufferAttribute(rgb, 3))
  geo.setAttribute('seed', new T.Float32BufferAttribute(seed, 1))
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, pixels: { value: 1 } },
    vertexShader: `
    uniform float time,pixels;
    attribute float seed;
    attribute vec3 shade;
    varying vec3 vColor;
    varying float flash,detail;
    void main(){
      vec3 p=position;
      float wave=sin(time*2.7+position.z*.48+position.x*.28);
      p.y+=.16*max(0.,wave+seed*.8-.72);
      vec4 view=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*view;
      flash=smoothstep(.991,1.,sin(time*3.+seed*220.))*step(.91,seed);
      gl_PointSize=clamp(pixels*projectionMatrix[1][1]*(.34+.095*seed+.095*flash)/-view.z,1.,42.);
      detail=smoothstep(3.,10.,gl_PointSize);
      vColor=mix(shade,vec3(.043,.061,.125),smoothstep(48.,188.,-view.z)*.35);
    }`,
    fragmentShader: `
    varying vec3 vColor;
    varying float flash,detail;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      // Tapered, helmeted spectators with separate shoulders and a rim
      // catch the strip lights at different heights on each terrace.
      vec2 face = vec2(p.x*1.52, (p.y+.26)*1.4);
      vec2 suit = vec2(p.x*1.06, (p.y-.94)*1.35);
      float helmet = dot(face,face);
      float body = dot(suit,suit);
      if(min(helmet,body)>1.) discard;
      float light=.16+.72*sqrt(max(0.,1.-min(body,helmet)))-p.y*.15;
      vec3 surface=vColor*light+vec3(.11,.14,.21)*smoothstep(.47,1.,-p.y);
      float visor=1.-smoothstep(.41,.6,length(vec2(face.x*.68,(face.y-.04)*1.48)));
      surface=mix(surface,vec3(.008,.015,.038),visor*.8*detail);
      surface+=vec3(.06,.085,.12)*detail*smoothstep(.48,.97,-suit.y)*step(1.,helmet)*step(body,1.);
      gl_FragColor=vec4(surface+flash*vec3(.88,.96,1.),1.);
      #include <colorspace_fragment>
    }`,
  })
  const spectators = new T.Points(geo, material)
  const size = new T.Vector4()
  spectators.onBeforeRender = (renderer) => {
    material.uniforms.time.value = performance.now() * 0.001
    material.uniforms.pixels.value = renderer.getCurrentViewport(size).w
  }
  return spectators
}

function marquee(col) {
  return repeat(
    texture(2048, 128, (c, w, h) => {
      c.fillStyle = '#061227'
      c.fillRect(0, 0, w, h)
      c.font = 'italic 900 73px Barlow'
      c.textAlign = 'center'
      c.fillStyle = '#d3e2f1'
      c.fillText('SLIPSTREAM', 518, 89)
      c.fillStyle = col
      c.font = '700 63px "Barlow Condensed"'
      c.fillText('O R B I T A L   0 7', 1518, 86)
      for (const x of [65, 963, 1890]) {
        for (let i = 0; i < 3; i++) {
          c.globalAlpha = 0.35 + 0.26 * i
          c.beginPath()
          const a = x + i * 28
          for (const [u, v] of [
            [0, 31],
            [17, 31],
            [42, 64],
            [17, 97],
            [0, 97],
            [25, 64],
          ])
            c.lineTo(a + u, v)
          c.fill()
        }
      }
      c.globalAlpha = 1
      for (let i = 0; i < w; i += 4) {
        c.fillStyle = '#090e2744'
        c.fillRect(i, 0, 1, h)
      }
    }),
    1,
    1,
  )
}

const glowStrip = texture(16, 256, (c, w, h) => {
  const grad = c.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, '#ffffff00')
  grad.addColorStop(0.64, '#ffffff2e')
  grad.addColorStop(0.9, '#ffffff8a')
  grad.addColorStop(1, '#ffffff')
  c.fillStyle = grad
  c.fillRect(0, 0, w, h)
})
const suites = basic(0xffffff, {
  map: repeat(
    texture(1536, 256, (c, w, h) => {
      c.fillStyle = '#071022'
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 20; i++) {
        const x = i * 77
        c.globalAlpha = 0.48 + rand() * 0.51
        const pane = c.createLinearGradient(0, 5, 0, h)
        pane.addColorStop(0, '#14223e')
        pane.addColorStop(0.3, i % 7 === 1 || i % 5 === 0 ? '#e5a56e' : '#769bc9')
        pane.addColorStop(1, '#0c182e')
        c.fillStyle = pane
        c.fillRect(x + 4, 18, 70, 201)
        c.fillStyle = rand() < 0.16 ? '#ffcd83' : '#cfeaff'
        c.fillRect(x + 7, 51, 61, 11)
        c.fillStyle = '#09132b'
        c.fillRect(x + 4, 17, 72, 16)
        for (let j = 0; j < 4; j++) {
          c.fillStyle = '#080e1c'
          const px = x + 7 + rand() * 58,
            py = 116 + rand() * 28
          c.beginPath()
          c.arc(px, py, 6, 0, TAU)
          c.fill()
          c.fillRect(px - 8, py + 5, 16, 63)
        }
        c.fillStyle = '#090c18'
        c.fillRect(x, 165, 77, 5)
        c.fillStyle = '#384c71'
        c.fillRect(x, 182, 77, 3)
      }
    }),
    1,
    1,
  ),
})
const lamp = basic(0xffffff, {
  map: texture(384, 256, (c) => {
    c.fillStyle = '#071428'
    c.fillRect(0, 0, 384, 256)
    for (let x = 32; x < 384; x += 64)
      for (let y = 32; y < 256; y += 64) {
        const lens = c.createRadialGradient(x, y, 0, x, y, 32)
        lens.addColorStop(0.5, '#ffffff')
        lens.addColorStop(0.72, '#e1fbff')
        lens.addColorStop(0.83, '#6d99bf')
        lens.addColorStop(1, '#293b60')
        c.fillStyle = lens
        c.fillRect(x - 31, y - 31, 62, 62)
      }
  }),
})
function goal(parent, tint, hot, team) {
  const root = group(parent, 0, 0, Z),
    g = group(root)
  const back = net(0.61, 4)
  back.map.repeat.set((2 * G) / 0.8, H / 1.39)
  plane(root, back, G * 2, H, 0, H / 2, D - 0.08)
  const side = net(0.49, 3.8)
  side.map.repeat.set(D / 0.8, H / 1.39)
  const ceiling = net(0.41, 3.8)
  ceiling.map.repeat.set((2 * G) / 0.8, D / 1.39)
  plane(root, ceiling, G * 2, D, 0, H, D / 2).rotation.x = halfPi
  box(g, carbon, G * 2, 0.15, D, 0, -0.074, D / 2)
  const backing = texture(1024, 384, (c, w, h) => {
    const wash = c.createLinearGradient(0, 0, 0, h)
    wash.addColorStop(0, '#000')
    wash.addColorStop(0.51, '#343f52')
    wash.addColorStop(0.91, '#141726')
    wash.addColorStop(1, '#697c9d')
    c.fillStyle = wash
    c.fillRect(0, 0, w, h)
    for (const dir of [-1, 1]) {
      c.save()
      c.translate(dir === 1 ? 0 : w, 0)
      c.scale(dir, 1)
      for (let j = 0; j < 4; j++) {
        const d = 23 + j * 66
        c.fillStyle = 'rgba(200,225,255,' + (0.34 - j * 0.075) + ')'
        c.beginPath()
        for (const [x, y] of [
          [d, 50],
          [d + 33, 50],
          [d + 139, 192],
          [d + 33, 334],
          [d, 334],
          [d + 106, 192],
        ])
          c.lineTo(x, y)
        c.fill()
      }
      c.restore()
    }
  })
  const background = basic(team, { map: backing, side: T.DoubleSide })
  plane(g, background, 2 * G + 0.9, H + 0.8, 0, H * 0.5, D + 0.5)
  box(g, obsidian, 2 * G + 0.09, 0.15, D, 0, H + 0.39, D / 2 + 0.24)
  for (const s of [-1, 1]) {
    box(g, obsidian, 0.2, H + 0.46, D, s * (G + 0.36), H / 2, D / 2 + 0.15)
    for (let i = 0; i < 8; i++) {
      const d = (i + 0.5) * (D / 8)
      box(g, tint, 0.16, 0.7, D / 8 - 0.14, s * (G + 0.23), 1.25, d)
      box(g, ice, 0.17, 0.055, D / 8 - 0.46, s * (G + 0.22), 1.64, d)
    }
  }
  box(g, tint, 2 * G - 0.3, 0.026, 0.64, 0, 0.022, 0.38)
  box(g, hot, G * 2, 0.03, 0.13, 0, 0.041, 0.19)
  box(g, hot, G * 2, 0.14, 0.16, 0, 0.09, D - 0.16)
  for (const s of [-1, 1]) {
    plane(root, side, D, H, s * G, H / 2, D / 2).rotation.y = halfPi
    for (const y of [0.08, H]) beam(g, hot, V(s * G, y, 0), V(s * G, y, D), 0.13)
    for (const x of [G - 1.6, G - 1.1]) {
      box(g, steel, 0.14, 0.025, D - 0.7, s * x, 0.02, D / 2 + 0.33)
    }
    for (let i = 1; i < D; i += 1.25) {
      box(g, ice, 0.12, 0.028, 0.8, s * (G - 0.58), 0.02, i)
    }
    glow(root, team, s * G, H * 0.75, -0.91, 8, 7, 0.35)
    glow(root, team, s * G, 0.25, -0.68, 6, 6, 0.45)
  }
  // Sweep interlocking metal lips, paint and inlaid light strips along the same arch.
  const radius = 1.48
  function arch(m, r, extra, z) {
    // Sample only the two bends. The long uprights and crossbar
    // are straight and need just one span each.
    const pos = [],
      uv = [],
      indices = []
    function sweep(x, y, angle) {
      const row = pos.length / 27
      for (let j = 0; j <= 8; j++) {
        const a = (j * TAU) / 8,
          radial = radius + extra + r * Math.cos(a)
        pos.push(x + Math.cos(angle) * radial, y + Math.sin(angle) * radial, z + r * Math.sin(a))
        uv.push(row / 23, j / 8)
        const k = row * 9 + j
        if (row && j) indices.push(k - 10, k - 1, k, k - 10, k, k - 9)
      }
    }
    sweep(G - radius, 0, 0)
    for (const dir of [1, -1]) {
      for (let j = 0; j <= 10; j++) {
        const a = ((dir === 1 ? j : j + 10) * halfPi) / 10
        sweep(dir * (G - radius), H - radius, a)
      }
    }
    sweep(radius - G, 0, Math.PI)
    const shape = new T.BufferGeometry()
    shape.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    shape.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    shape.setIndex(indices)
    shape.computeVertexNormals()
    mesh(g, shape, m)
  }
  arch(carbon, 0.89, 0.73, 0.32)
  arch(tint, 0.52, 0.52, -0.2)
  arch(silver, 0.21, 1.22, -0.38)
  arch(hot, 0.163, 0.27, -0.67)
  arch(ice, 0.052, 0.25, -0.807)
  arch(hot, 0.11, 1.51, -0.14)
  arch(steel, 0.32, 0.21, D + 0.07)
  arch(hot, 0.115, 0.04, D - 0.23)
  // Successive recessed portals, cable trays and illuminated side
  // panels emphasize the depth behind the scoring plane.
  for (let i = 1; i < 4; i++) {
    const z = (i * D) / 4
    arch(carbon, 0.26, 0.22, z)
    arch(i === 2 ? tint : steel, 0.11, 0.03, z - 0.14)
  }
  for (const dir of [-1, 1]) {
    const x = dir * (G + 0.14)
    for (let i = 0; i < 4; i++) {
      const z = ((i + 0.5) * D) / 4
      for (const y of [2.4, H - 1.65]) {
        box(g, steel, 0.19, 0.34, 2.71, x, y, z)
        box(g, hot, 0.09, 0.13, 2.36, x - dir * 0.11, y, z)
      }
      beam(g, steel, V(x, 2.56, z - 1.3), V(x, H - 1.8, z + 1.3), 0.23)
      box(g, carbon, 2.06, 0.29, D / 4 - 0.11, dir * (G - 3.2), H + 0.17, z)
      box(g, tint, 1.35, 0.11, D / 4 - 0.37, dir * (G - 3.2), H + 0.05, z)
      box(g, ice, 0.22, 0.12, D / 4 - 0.54, dir * (G - 3.2), H, z)
      glow(root, team, dir * (G - 3.2), H - 0.31, z, 7.6, 3.8, 0.43)
    }
    // Protective fascia plates leave the inner outline unbroken.
    for (let j = 0; j < 5; j++) {
      const y = 0.75 + j * 1.51
      const x = dir * (G + 1.01)
      box(g, carbon, 0.67, 1.43, 0.32, x, y, -0.57)
      box(g, tint, 0.39, 1.28, 0.08, x, y, -0.76)
      box(g, ice, 0.096, 0.89, 0.076, x, y, -0.81)
      box(g, silver, 0.63, 0.09, 0.09, x, y - 0.67, -0.76)
      glow(root, team, x, y, -1.02, 3.6, 3.3, 0.21)
    }
    for (let i = 0; i < 3; i++) box(g, steel, 0.08, 0.12, D, dir * (G - 4.6 - i * 0.3), H + 0.05, D / 2)
  }
  for (let i = -5; i <= 5; i++) {
    const x = (i * G) / 6
    box(g, carbon, 2.07, 0.65, 0.49, x, H + 1.12, -0.53)
    box(g, steel, 1.8, 0.44, 0.11, x, H + 1.12, -0.8)
    box(g, tint, 1.71, 0.35, 0.08, x, H + 1.12, -0.89)
    box(g, ice, 1.45, 0.095, 0.074, x, H + 1.12, -0.96)
    if (i % 2 === 0) glow(root, team, x, H + 1.1, -1.1, 8, 3.6, 0.4)
  }
  // Diffuse reflected LED light on the slatted tunnel floor.
  const floor = texture(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = '#091125'
    ctx.fillRect(0, 0, w, h)
    for (const x of [0, 125, w - 125, w]) {
      const sheen = ctx.createLinearGradient(x - 114, 0, x + 114, 0)
      for (const [t, alpha] of [
        [0, 0],
        [0.42, 0.21],
        [0.5, 0.33],
        [0.58, 0.21],
        [1, 0],
      ])
        sheen.addColorStop(
          t,
          '#' +
            hot.color.getHexString() +
            Math.round(255 * alpha)
              .toString(16)
              .padStart(2, '0'),
        )
      ctx.fillStyle = sheen
      ctx.fillRect(x - 114, 0, 228, h)
    }
    for (let j = 0; j < h; j += 8) {
      ctx.fillStyle = '#cfe9ff10'
      ctx.fillRect(0, j, w, 2)
      ctx.fillStyle = '#020b1878'
      ctx.fillRect(0, j + 4, w, 2)
    }
    for (let i = 0; i < w; i += 128) {
      ctx.fillStyle = '#01040f'
      ctx.fillRect(i, 0, 2, h)
    }
  })
  plane(g, basic(0xffffff, { map: floor }), G * 2, D, 0, 0.011, D / 2).rotation.x = -halfPi
  bake(g)
}

function apronMap(color) {
  const map = repeat(
    texture(1024, 512, (c, w, h) => {
      const gradient = c.createLinearGradient(0, 0, 0, h)
      for (const [t, col] of [
        [0, '#17243b'],
        [0.11, '#51617c'],
        [0.32, '#8090a6'],
        [0.54, '#465b78'],
        [0.9, '#24324c'],
        [1, '#0d1327'],
      ])
        gradient.addColorStop(t, col)
      c.fillStyle = gradient
      c.fillRect(0, 0, w, h)
      for (let x = 0; x < w; x += 256) {
        c.fillStyle = '#0c1527'
        c.fillRect(x, 0, 8, h)
        c.fillRect(x + 25, 148, 212, 29)
        c.fillStyle = '#a8c9da'
        c.fillRect(x + 8, 15, 2, 460)
        c.fillRect(x + 25, 177, 212, 3)
        c.fillStyle = '#fff'
        c.shadowColor = '#9ce1ff'
        c.shadowBlur = 27
        c.fillRect(x + 38, 157, 184, 9)
        c.shadowBlur = 0
        for (const i of [25, 231])
          for (const j of [88, 290, 453]) {
            c.fillStyle = '#b9defa'
            c.beginPath()
            c.arc(x + i, j, 5, 0, TAU)
            c.fill()
            c.fillStyle = '#192644'
            c.beginPath()
            c.arc(x + i, j - 1, 4, 0, TAU)
            c.fill()
          }
        c.fillStyle = color
        c.fillRect(x + 16, 403, 226, 11)
        for (let i = 43; i < 203; i += 14) {
          c.fillStyle = '#071022'
          c.fillRect(x + i, 361, 7, 17)
        }
      }
    }),
    1,
    1,
  )
  return basic(0xffffff, { map })
}

function boards(parent, g, tint, hot, signs, panels, mirror) {
  const lip = G + 0.55,
    steps = 16
  const curve = []
  for (let i = 0; i <= steps; i++) {
    const t = (i * halfPi) / steps
    curve.push([R * (Math.sin(t) - 1), R * (1 - Math.cos(t))])
  }
  const ramp = ribbon(g, panels, curve, lip, L, 13.4)
  // Smooth the entry near the posts using the same falloff as the ball boundary.
  const vertices = ramp.geometry.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    const z = vertices.getZ(i),
      x = vertices.getX(i)
    if (x >= G + 4 || z < Z - R - 0.01) continue
    const scale = T.MathUtils.smoothstep(x - G, 0, 4)
    vertices.setZ(i, Z + (z - Z) * scale)
    vertices.setY(i, vertices.getY(i) * scale)
  }
  const start = G + 4
  ribbon(
    g,
    carbon,
    [
      [-R - 0.24, 0.018],
      [-R + 0.12, 0.018],
    ],
    start,
  )
  ribbon(
    g,
    hot,
    [
      [-R - 0.16, 0.026],
      [-R - 0.07, 0.026],
    ],
    start,
  )
  ribbon(
    g,
    carbon,
    [
      [0, R],
      [-0.07, R + 1.51],
      [0.08, R + 1.68],
      [0.7, R + 1.61],
      [0.7, 0],
    ],
    lip,
  )
  const repeats = Math.round((L - lip) / 27)
  const stripe = ribbon(
    g,
    signs,
    [
      [-0.073, R + 0.07],
      [-0.15, R + 1.38],
    ],
    lip,
    L,
    (L - lip - 0.073 * halfPi) / repeats,
  )
  stripe.material.map.repeat.x = -mirror
  ribbon(
    g,
    tint,
    [
      [-0.15, R + 1.4],
      [-0.12, R + 1.7],
    ],
    lip,
  )
  ribbon(
    g,
    hot,
    [
      [-0.125, R + 1.64],
      [-0.11, R + 1.74],
    ],
    lip,
  )
  const reflection = basic(hot.color, {
    map: glowStrip,
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  ribbon(
    parent,
    reflection,
    [
      [-0.117, R + 1.73],
      [-0.11, R + 4.09],
    ],
    lip,
  )
  // Transparent safety cage continues across the goal and curls onto the ceiling.
  const grid = net(0.127, 1.36),
    roofProfile = [[0.02, H + 1.4]]
  for (let j = 0; j <= 8; j++) {
    const t = (halfPi * j) / 8
    roofProfile.push([R * (Math.cos(t) - 1), TOP - R + R * Math.sin(t)])
  }
  const bottom = net(0.127, 1.36)
  const startY = R + 1.72,
    endY = H + 1.4,
    pitch = 2.55
  bottom.map.repeat.set((L - lip) / pitch, (endY - startY) / (pitch * Math.sqrt(3)))
  grid.map.repeat.set(L / pitch, (TOP - endY + R * 0.57) / (pitch * Math.sqrt(3)))
  ribbon(
    parent,
    bottom,
    [
      [0.02, startY],
      [0.02, endY],
    ],
    lip,
    L,
    L - lip,
  )
  const high = ribbon(parent, grid, roofProfile)
  const uv = high.geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    const row = i % roofProfile.length
    const v = row === 0 ? 0 : (TOP - R - endY + ((row - 1) * R * halfPi) / 8) / (TOP - endY + R * 0.57)
    uv.setY(i, v)
  }
  ribbon(
    parent,
    glass,
    [
      [0.03, startY],
      [0.03, TOP - R],
    ],
    lip,
  )
  ribbon(g, steel, [
    [0.18, H + 2.25],
    [0.18, H + 2.35],
  ])
  ribbon(g, tint, [
    [-R, TOP],
    [-R + 0.1, TOP + 0.045],
  ])
  const count = Math.round((L - start) / 12)
  for (let i = 0; i < count; i++) {
    const m = frame(g, start + (i * (L - start)) / count)
    box(m, steel, 0.11, H + 2.3 - startY, 0.16, 0, (H + 2.3 + startY) / 2, 0.23)
    box(m, tint, 0.28, 1.62, 0.31, 0, startY + 0.61, 0.19)
    box(m, ice, 0.087, 0.67, 0.085, 0, startY + 0.6, 0.013)
  }
}
function terraces(parent, g, tint, hot) {
  const lip = edge + 4.4
  ribbon(g, shadow, [
    [edge, -0.5],
    [edge, front + 0.18],
  ])
  // Grated service deck covers the space between the curved ramp and the stands.
  ribbon(g, obsidian, [
    [0, -0.12],
    [edge, -0.12],
  ])
  ribbon(
    g,
    carbon,
    [
      [0.28, 0.17],
      [edge - 0.8, 0.17],
    ],
    G + 1.25,
  )
  ribbon(
    g,
    tint,
    [
      [edge - 1.6, 0.19],
      [edge - 1.3, 0.19],
    ],
    G + 1.25,
  )
  ribbon(
    g,
    steel,
    [
      [edge - 2.6, 0.19],
      [edge - 2.1, 0.19],
    ],
    G + 1.25,
  )
  for (let i = 0; i < Math.floor(L / 6); i++) {
    const s = G + 3 + (i * (L - G - 3)) / Math.floor(L / 6)
    const p = frame(g, s)
    box(p, steel, 0.48, 0.21, edge - 1, 0, 0.24, edge / 2)
  }
  ribbon(g, steel, [
    [edge - 0.4, front - 0.9],
    [edge - 0.4, front + 0.03],
    [edge, front + 0.19],
  ])
  ribbon(g, hot, [
    [edge - 0.42, front + 0.02],
    [edge - 0.41, front + 0.108],
  ])
  // Treads and the space between tiers extend behind and above the goal net.
  for (const upper of [false, true]) parent.add(crowd(g, upper, hot.color))
  ribbon(g, obsidian, [
    [edge + 9, corridor - 0.2],
    [lip - 1, corridor],
    [lip - 1, corridor + 0.66],
    [lip, corridor + 0.8],
  ])
  ribbon(g, hot, [
    [lip - 1.04, corridor + 0.13],
    [lip - 1.04, corridor + 0.22],
  ])
  ribbon(g, shadow, [
    [lip + 1, corridor],
    [lip + 1, balcony, true],
  ])
  ribbon(
    g,
    suites,
    [
      [lip + 0.84, corridor + 0.61],
      [lip + 0.84, balcony],
    ],
    A * 0.24,
    L,
    24,
  )
  ribbon(
    g,
    suites,
    [
      [lip + 0.79, corridor + 0.61],
      [lip + 0.79, balcony],
    ],
    0,
    L,
    24,
    true,
  )
  ribbon(
    g,
    tint,
    [
      [lip + 0.71, corridor + 0.67],
      [lip + 0.71, corridor + 0.97],
    ],
    0,
    L,
    L,
    true,
  )
  ribbon(
    g,
    hot,
    [
      [lip + 0.67, corridor + 0.73],
      [lip + 0.67, corridor + 0.81],
    ],
    0,
    L,
    L,
    true,
  )
  ribbon(
    g,
    steel,
    [
      [lip + 0.9, balcony - 0.22],
      [lip - 1, balcony - 0.22],
      [lip - 1, balcony],
      [lip, balcony + 0.08],
    ],
    0,
    L,
    L,
    true,
  )
  ribbon(
    g,
    ice,
    [
      [lip - 1.07, balcony - 0.08],
      [lip - 1.07, balcony - 0.025],
    ],
    0,
    L,
    L,
    true,
  )
  ribbon(
    g,
    shadow,
    [
      [lip + 13.2, balcony],
      [lip + 13.2, rim + 0.73],
    ],
    0,
    L,
    L,
    true,
  )
  ribbon(
    g,
    tint,
    [
      [lip + 13.16, rim - 0.13],
      [lip + 13.16, rim + 0.7],
    ],
    0,
    L,
    L,
    true,
  )
  ribbon(
    g,
    ice,
    [
      [lip + 13.14, rim + 0.52],
      [lip + 13.14, rim + 0.59],
    ],
    0,
    L,
    L,
    true,
  )
  // Offset the stairs from the seats and carry the stair vanishing
  // lines into the balcony columns, including along the rounded ends.
  for (let i = 0; i < aisles; i++) {
    const s = stationAt((i + 0.5) * bayLength, aisleRadius)
    const p = frame(g, s),
      h = rise(s)
    box(p, carbon, 0.72, 3.82 + h, 1.16, 0, corridor + 1.6 + h * 0.5, lip + 0.32)
    box(p, steel, 0.43, 3.62 + h, 0.22, 0, corridor + 1.56 + h * 0.5, lip - 0.35)
    box(p, tint, 0.18, 3.37 + h, 0.17, 0, corridor + 1.56 + h * 0.5, lip - 0.49)
    for (const upper of [false, true]) {
      const y = upper ? balcony + h : front
      const z = upper ? lip : edge
      const n = upper ? upperRows : lowerRows
      const dz = upper ? 0.87 : 0.81
      const dy = upper ? 0.59 : 0.58
      beam(p, carbon, V(0, y - 0.2, z), V(0, y + dy * n - 0.2, z + dz * n), 1.28, 0.26)
      for (let j = 0; j < n; j += 2)
        box(p, j % 4 ? hot : ice, 0.86, 0.102, 0.19, 0, y + j * dy + 0.08, z + j * dz + 0.07)
    }
    // Projected glass-fronted booths cast deep breaks in the suite band.
    if (i % 2 === 0) {
      const y = balcony + h - 1.42
      box(p, carbon, 6.4, 2.98, 3.2, 0, y, lip - 0.75)
      box(p, steel, 6.74, 0.24, 3.6, 0, y - 1.42, lip - 0.85)
      box(p, shadow, 6.67, 0.32, 3.68, 0, y + 1.23, lip - 0.85)
      box(p, hot, 5.96, 0.116, 0.12, 0, y - 1.4, lip - 2.68)
      const window = plane(p, suites, 6.02, 2.32, 0, y - 0.14, lip - 2.38)
      const uvs = window.geometry.attributes.uv
      for (let k = 0; k < uvs.count; k++) uvs.setX(k, 0.25 * uvs.getX(k))
      for (const d of [-1, 1])
        beam(p, steel, V(d * 2.44, y - 1.47, lip - 2.61), V(d * 3.14, y + 1.26, lip - 2.66), 0.24)
    }
  }
  // The suites split into two floors along the sideline. Span the
  // recess between them with a service catwalk and diagonal braces.
  const start = B + 0.45 * (L - B)
  const deck = balcony + 0.12
  ribbon(
    g,
    carbon,
    [
      [lip + 1, deck],
      [lip - 0.31, deck],
      [lip - 0.31, deck - 0.25],
    ],
    start,
  )
  ribbon(
    g,
    steel,
    [
      [lip - 0.34, deck + 0.49],
      [lip - 0.34, deck + 0.58],
    ],
    start,
  )
  for (let i = 0; i < 6; i++) {
    const s = start + (i * (L - start)) / 6
    const end = start + ((i + 1) * (L - start)) / 6
    const middle = (s + end) / 2
    beam(g, carbon, path(s, lip + 0.32, deck), path(middle, lip + 0.32, deck + 2.16), 0.24)
    beam(g, carbon, path(end, lip + 0.32, deck), path(middle, lip + 0.32, deck + 2.16), 0.24)
    const post = frame(g, s, lip - 0.34, deck)
    box(post, steel, 0.11, 0.6, 0.1, 0, 0.3)
    box(post, hot, 0.75, 0.11, 0.08, 0.46, 1.84, 0.96)
    box(post, ice, 0.24, 0.09, 0.08, 1.14, 1.84, 0.96)
  }
}

function canopy(parent, g, tint, hot) {
  const lip = edge + 4.4,
    back = lip + 18,
    near = lip + 4.7
  const y = rim + 2.85,
    start = Math.max(A * 0.7, G + 6)
  ribbon(
    g,
    obsidian,
    [
      [back, y - 0.89],
      [near, y],
      [near, y + 1.37],
      [back, y + 1.1],
    ],
    start,
    L,
    L,
    true,
  )
  ribbon(
    g,
    steel,
    [
      [near - 0.1, y],
      [near - 0.2, y + 0.46],
      [near + 0.65, y + 1.73],
      [back, y + 1.94],
    ],
    start,
    L,
    L,
    true,
  )
  ribbon(
    g,
    tint,
    [
      [near - 0.24, y + 0.59],
      [near + 0.35, y + 1.56],
    ],
    start,
    L,
    L,
    true,
  )
  ribbon(
    g,
    ice,
    [
      [near - 0.24, y + 0.42],
      [near - 0.26, y + 0.49],
    ],
    start,
    L,
    L,
    true,
  )
  ribbon(
    g,
    hot,
    [
      [near + 0.44, y + 1.73],
      [near + 0.47, y + 1.87],
    ],
    start,
    L,
    L,
    true,
  )
  for (const d of [2.4, 5.8, 8.6])
    ribbon(
      g,
      steel,
      [
        [near + d, y - 1.1],
        [near + d, y],
      ],
      start,
      L,
      L,
      true,
    )
  const spill = basic(0x7bbdff, {
    map: glowStrip,
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.174,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  ribbon(
    parent,
    spill,
    [
      [near - 0.1, y - 1.76],
      [near - 5.3, y - 10.55],
    ],
    start,
    L,
    L,
    true,
  )
  // Longitudinal bowstring trusses. The upper chord rises beyond the
  // canopy, while the near chord carries the downward-facing luminaires.
  const length = distanceAt(L, near) - start
  const bays = 12
  const span = length / bays
  const station = (i) => stationAt(start + i * span, near)
  function chord(i, d, h) {
    const s = station(i)
    return path(s, near + d, y + rise(s) + h)
  }
  for (let wing = 0; wing < 3; wing++) {
    const arch = (i, dz, dy) => {
      const t = i / 12
      const lift = Math.sin(t * Math.PI)
      return chord(wing * 4 + 4 * t, dz + 3.6 * lift, dy + 1.86 + lift * (wing === 1 ? 7.8 : 5.7))
    }
    for (let j = 0; j < 12; j++) {
      const a = arch(j, 0, 0),
        b = arch(j + 1, 0, 0)
      const left = chord(wing * 4 + j / 3, 0.7, 1.68)
      const right = chord(wing * 4 + (j + 1) / 3, 0.7, 1.68)
      beam(g, carbon, a, b, 0.62, 0.62)
      beam(g, tint, arch(j, -0.29, 0.16), arch(j + 1, -0.29, 0.16), 0.24)
      beam(g, silver, arch(j, 1.82, 0), arch(j + 1, 1.82, 0), 0.2)
      beam(g, steel, a, arch(j + 1, 1.82, 0), 0.17)
      beam(g, steel, j % 2 ? a : b, j % 2 ? right : left, 0.19)
      if (j % 3 === 0) beam(g, silver, a, left, 0.26)
    }
    for (const j of [3, 6, 9]) {
      const tip = chord(wing * 4 + j / 3, -3.6, -1.5)
      beam(g, silver, arch(j, 0, 0), tip, 0.17)
    }
    const crown = arch(6, 0, 0)
    box(g, hot, 0.56, 0.32, 0.56, crown.x, crown.y + 0.4, crown.z)
  }

  for (let i = 0; i <= bays; i++) {
    const s = station(i),
      height = y + rise(s)
    const rib = frame(g, s)
    beam(rib, carbon, V(0, 3, back + 3), V(0, height + 1.62, back), 1.8, 1.3)
    beam(rib, steel, V(0, height - 3.1, back), V(0, height - 0.15, near), 0.49, 0.54)
    beam(rib, tint, V(0, height - 2.95, back - 2.6), V(0, height - 0.38, near), 0.12, 0.14)
    // Steel outriggers and paired tie rods are visible in silhouette.
    const tip = V(0, height - 1.5, near - 3.6)
    beam(rib, carbon, V(0, height + 0.82, near), tip, 0.54, 0.65)
    beam(rib, steel, V(0, height - 2.24, near + 4), tip, 0.34)
    if (i === bays) continue
    const lightS = station(i + 0.5)
    const heightAtLamp = y + rise(lightS)
    const fixture = frame(g, lightS, near - 2.64, heightAtLamp - 1.47)
    beam(g, carbon, chord(i, -3.58, -1.5), chord(i + 1, -3.58, -1.5), 0.38)
    beam(g, hot, chord(i, -3.76, -1.6), chord(i + 1, -3.76, -1.6), 0.089)
    for (let j = 0; j < 4; j++) {
      const left = chord(i + j / 4, -3.53, -1.41)
      const right = chord(i + (j + 1) / 4, -3.53, -1.41)
      const mid = chord(i + (j + 0.5) / 4, -0.07, 0.2)
      beam(g, steel, left, mid, 0.16)
      beam(g, steel, right, mid, 0.16)
    }
    // Each head has its own tilt, visor and barrel. A shared six-by-four
    // reflector texture supplies subpixel detail at game viewing angles.
    const count = i % 4 === 1 || i % 4 === 2 ? 3 : 2
    box(fixture, steel, count * 2.74, 0.39, 0.43, 0, -0.45, -0.48)
    for (const dir of [-1, 1]) box(fixture, steel, 0.24, 1.61, 0.3, dir * 2.25, -0.32, -0.75)
    for (let j = 0; j < count; j++) {
      const dir = j - (count - 1) / 2
      const panel = group(fixture, dir * 2.74, -1.37, -0.7)
      panel.rotation.set(-0.49 + dir * 0.045, dir * 0.22, 0, 'YXZ')
      box(panel, obsidian, 2.67, 1.95, 0.86)
      box(panel, steel, 2.64, 0.12, 1.21, 0, 1, -0.17)
      plane(panel, lamp, 2.46, 1.68, 0, 0, -0.45).rotation.y = Math.PI
      glow(panel, 0xbbdeff, 0, -0.03, -0.6, 4.7, 3.1, 0.61)
    }
    glow(fixture, 0x77aeff, 0, -1.6, -2.35, 18, 12, 0.55)
    glow(fixture, 0xc6f3ff, 0, -1.68, -2.35, 15, 2.55, 0.72)
  }
}

function towers(parent, g, team, hot, tint) {
  // Slim pylons flank the goal, with a second pair at the curve of the stand.
  for (const s of [G + 5, A + 0.53 * (B - A), L - 0.35 * (L - B)]) {
    const height = H + 5.45 + rise(s) * 0.45
    const m = frame(g, s, 6.6)
    box(m, obsidian, 2.4, height, 2.18, 0, height * 0.5, 0, 0.24)
    box(m, steel, 2.12, height - 0.83, 2.41, 0, height * 0.5, 0, 0.15)
    box(m, carbon, 1.95, height - 2.8, 2.5, 0, height * 0.5, 0, 0.15)
    for (const dir of [-1, 1]) {
      box(m, tint, 0.24, height - 3, 0.21, dir * 1.04, height * 0.5, -1.2)
      box(m, hot, 0.08, height - 3.4, 0.11, dir * 1.05, height * 0.5, -1.33)
    }
    for (let j = 0; j < 2; j++)
      for (const d of [-1, 1]) {
        const cy = height - 3.16 - 1.6 * j
        beam(m, j ? hot : ice, V(-0.58, cy, -1.36), V(0.58, cy + d * 0.7, -1.36), 0.2, 0.19)
      }
    box(m, hot, 1.92, 0.17, 0.13, 0, height - 0.81, -1.23)
    glow(frame(parent, s, 5.14, height - 0.76), team, 0, 0, 0, 6, 3, 0.54)
  }
  for (let i = 0; i < 18; i++) {
    const s = 6 + rand() * (L - 7),
      height = 15 + rand() ** 2 * 27
    const p = frame(g, s, edge + 23 + rand() * 28)
    const width = 3 + rand() * 6
    box(p, carbon, width, height, 7, 0, height * 0.5, 0)
    box(p, steel, width * 0.83, height * 0.7, 7.3, 0, height * 0.55, 0)
    box(p, silver, width + 0.2, 1.2, 7.32, 0, height - 3, 0)
    box(p, hot, width, 0.19, 7.6, 0, height - 2.27, 0)
    for (let j = 0; j < 7; j++)
      box(p, rand() > 0.35 ? ice : hot, rand() * width * 0.58, 0.17, 0.1, 0, height - 4 - j * 0.85, -3.72)
    cyl(p, steel, 0.09, 4, 0, height + 2, 0, 6)
    cyl(p, hot, 0.18, 0.46, 0, height + 4, 0, 6)
  }
}
export function arena(scene) {
  for (const s of [-1, 1]) {
    const team = s > 0 ? 0x006eff : 0xff5000
    const half = group(scene)
    half.rotation.y = s > 0 ? 0 : Math.PI
    const tint = paint(team, 0.33, 0.31, { emissive: team, emissiveIntensity: 0.24 })
    const hot = basic(s > 0 ? 0x21c8ff : 0xff8726)
    const color = s > 0 ? '#29bdff' : '#ff922b'
    const panels = apronMap(color)
    const banner = marquee(color)
    goal(half, tint, hot, team)
    for (const mirror of [1, -1]) {
      const quarter = group(half)
      quarter.scale.x = mirror
      const g = group(quarter)
      const signs = basic(0xffffff, { map: banner.clone() })
      boards(quarter, g, tint, hot, signs, panels, mirror)
      terraces(quarter, g, tint, hot)
      canopy(quarter, g, tint, hot)
      towers(quarter, g, team, hot, tint)
      bake(g)
    }
  }
  batchLights(scene)
  const roof = net(0.071, 1.5)
  roof.map.repeat.set(((X - R) * 2) / 2.55, ((Z - R) * 2) / (2.55 * Math.sqrt(3)))
  plane(scene, roof, (X - R) * 2, (Z - R) * 2, 0, F.height, 0).rotation.x = halfPi
}
