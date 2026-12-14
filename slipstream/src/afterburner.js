import { MathUtils, Quaternion } from './math.js'
import { CAR_SCALE } from './field.js'
import { TAU, V, Color } from './art.js'

const { sin, cos, pow } = Math
const { smoothstep } = MathUtils
export const exhaustColors = {
  ion: [0x39dcff, 0x1261ff, 0xc3ffff],
  solar: [0xff903a, 0xff3106, 0xffe185],
  prism: [0x45fff2, 0xff41cf, 0x85ff36, 0x8168ff, 0xffb534, 0x2cabff],
  plasma: [0xcc79ff, 0x7735ff, 0xff44c7],
}

// Zorza's line widths are in screen pixels. Group segments of the two
// exhausts, both cars, goal arcs and trails by projected thickness. The
// luminous core shares the path of a wider, translucent halo.
export function trailLines(scene) {
  const batches = [1.2, 1.95, 3.2, 5.2, 8.5, 14, 23, 38, 62].map((size) => ({
    size,
    count: 0,
    positions: new Float32Array(384),
    colors: new Float32Array(512),
    lines: null,
  }))
  const eye = V(),
    ahead = V(),
    v = V(),
    last = V(),
    previous = new Color()
  let focal = 1,
    native
  const weights = new Float32Array(batches.length)

  // Integrate a soft cross-section over nested strokes. Interpolating
  // their endpoint opacities makes tapering continuous as the camera moves.
  function profile(width, size, glow) {
    const x = size / width
    const r = x * x
    if (!glow) return 1 / (1 + r * r * r)
    const falloff = 1 + 3.4 * r
    return 1 / (falloff * falloff * falloff)
  }
  function grow(buffer) {
    const next = new Float32Array(buffer.length * 2)
    next.set(buffer)
    return next
  }
  function reset() {
    for (const batch of batches) {
      batch.count = 0
      if (batch.lines) batch.lines.visible = false
    }
  }
  return {
    begin(camera) {
      if (native !== scene.native) {
        native = scene.native
        for (const batch of batches) batch.lines = null
      }
      eye.copy(camera.position)
      ahead.set(0, 0, -1).applyQuaternion(camera.quaternion)
      const fov = camera.fovY || ((camera.fov || 64) * Math.PI) / 180
      focal = (scene.pixelHeight || 900) / Math.tan(fov / 2)
      reset()
    },
    point(p, start, width, color, strength, glow = true) {
      const depth = v.subVectors(p, eye).dot(ahead)
      const fade = glow ? smoothstep(depth, 0.9, 3.2) : 1
      const pixels = (width * focal * fade) / Math.max(0.9, depth)
      const draw = !start && last.distanceToSquared(p) > 1e-10
      const light = glow ? 3.2 : 1
      const alpha = Math.min(1.3, Math.max(0, strength * fade)) * Math.min(1, pixels / batches[0].size)
      let total = 1
      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i]
        const outside = i < batches.length - 1 ? profile(pixels, batch.size, glow) : 0
        const a = weights[i]
        const b = (total - outside) * alpha
        weights[i] = b
        total = outside
        if (!draw || a + b < 0.025) continue
        const k = batch.count++
        if (k * 6 === batch.positions.length) {
          batch.positions = grow(batch.positions)
          batch.colors = grow(batch.colors)
        }
        last.toArray(batch.positions, k * 6)
        p.toArray(batch.positions, k * 6 + 3)
        const tint = batch.colors
        tint[k * 8] = previous.r * light
        tint[k * 8 + 1] = previous.g * light
        tint[k * 8 + 2] = previous.b * light
        tint[k * 8 + 3] = Math.min(1, a)
        tint[k * 8 + 4] = color.r * light
        tint[k * 8 + 5] = color.g * light
        tint[k * 8 + 6] = color.b * light
        tint[k * 8 + 7] = Math.min(1, b)
      }
      last.copy(p)
      previous.copy(color)
    },
    end() {
      if (!native) return
      for (const b of batches) {
        if (!b.count) continue
        const desc = {
          kind: 'segments',
          size: b.size,
          positions: b.positions.subarray(0, b.count * 6),
          colors: b.colors.subarray(0, b.count * 8),
        }
        if (!b.lines) b.lines = native.createLines(desc, { label: 'Vehicle trails', fog: false })
        else b.lines.update(desc)
        b.lines.visible = true
      }
    },
    reset,
  }
}

export function afterburner(lines, model, emit) {
  const p = V(),
    origin = V(),
    q = new Quaternion()
  const main = new Color(),
    edge = new Color(),
    hot = new Color(),
    color = new Color()
  const nozzle = [V(), V()]
  const tail = [0, 0]
  let style,
    palette,
    time = 0,
    remainder = 0
  function select(id) {
    style = Object.hasOwn(exhaustColors, id) ? id : 'ion'
    palette = exhaustColors[style]
    main.setHex(palette[0])
    edge.setHex(palette[1])
    hot.setHex(palette[2])
  }
  select('ion')

  // Coordinates follow the local exhaust axes, including suspension travel.
  function point(first, x, y, z, width, strength) {
    p.set(x, y, z).applyQuaternion(q).add(origin)
    lines.point(p, first, width, color, strength)
  }

  function ion() {
    // Concentric shock cells travelling along a tapered collimated jet.
    for (let i = 0; i <= 24; i++) {
      const t = i / 24
      color.copy(main).lerp(edge, t)
      point(i === 0, 0, 0, t * 2.15, (1 - t) * (0.16 + 0.012 * sin(t * 24 - time * 27)), 1.6 * (1 - t))
    }
    for (let j = 0; j < 4; j++) {
      const t = (j + ((time * 5) % 1)) / 4
      const r = 0.077 + t * 0.063
      color.copy(hot).lerp(main, t)
      for (let i = 0; i <= 20; i++) {
        const angle = (i * TAU) / 20
        point(!i, r * cos(angle), r * sin(angle), 0.1 + t * 1.6, 0.019, (1 - t) * sin(t * Math.PI) * 1.5)
      }
    }
  }

  function solar(phase) {
    // A dense yellow centre gives way to five uneven tongues of flame.
    for (let j = 0; j < 5; j++) {
      const a = j * 2.4 + phase
      const length = 1.35 + 0.32 * sin(time * 21 + 3 * a) + 0.28 * cos(time * 35 + a)
      for (let i = 0; i <= 19; i++) {
        const t = i / 19,
          r = t * (0.095 + 0.07 * sin(8 * t + a - time * 30))
        color.copy(hot).lerp(edge, Math.sqrt(t))
        point(!i, r * cos(a), r * sin(a) + t * t * 0.085, t * length, 0.093 * (1 - t * t), 0.96 * (1 - t))
      }
    }
  }

  function prism(phase) {
    // Three narrow spectral bands unfurl into a twisted fan.
    for (let j = -1; j <= 1; j++) {
      for (let i = 0; i <= 32; i++) {
        const t = i / 32,
          a = t * 3.1 + time * 3.7 + phase * TAU,
          r = j * (0.035 + 0.15 * sin(t * 2.4))
        color.setHSL(0.52 + time * 0.44 + phase + j * 0.16 - t * 0.48, 1, 0.54, 'srgb')
        point(!i, r * cos(a), r * sin(a), t * (2.15 - j * 0.29), 0.076 * (1 - t * t), 1.35 * (1 - t * t))
      }
    }
  }

  function plasma(phase) {
    // Two electric arcs orbit a pulsing core.
    for (let i = 0; i <= 32; i++) {
      const t = i / 32,
        pulse = 0.5 + 0.5 * cos(t * 17 - time * 18)
      color.copy(edge).lerp(main, pulse)
      point(!i, 0, 0, t * 1.96, (0.085 + 0.13 * pulse) * (1 - t * t), (0.4 + 0.9 * pulse) * (1 - t))
    }
    for (let j of [-1, 1]) {
      color.copy(j < 0 ? hot : main)
      for (let i = 0; i <= 46; i++) {
        const t = i / 46,
          a = t * 12.7 - time * 12 + phase
        const r = (0.054 + 0.098 * sin(t * 3.14) + 0.03 * sin(time * 27 + i * 8)) * j
        point(!i, r * cos(a), r * sin(a), t * 1.94, 0.035 * (1 - t * t), 1.24 * (1 - t * t))
      }
    }
  }

  function boost(c, dt) {
    const solarFire = style === 'solar'
    remainder += Math.min(dt, 0.05) * (solarFire ? 155 : 54)
    const n = Math.floor(remainder)
    remainder -= n
    const jets = model?.jets
    for (let j = 0; j < 2; j++) {
      const jet = jets?.[j]?.jet
      if (jet) {
        jet.getWorldPosition(origin)
        q.identity()
        for (let node = jet; node; node = node.parent) q.premultiply(node.quaternion)
      } else {
        q.copy(c.q)
        if (c.settle) q.premultiply(c.settle)
        origin
          .set(j ? 0.568 : -0.568, -0.308, 2.023)
          .multiplyScalar(CAR_SCALE)
          .applyQuaternion(q)
          .add(c.p)
      }
      nozzle[j].copy(origin)
      tail[j] =
        style === 'prism' ? color.setHSL(0.52 + time * 0.44 + j * 0.32, 1, 0.52, 'srgb').getHex() : palette[0]
      if (style === 'solar') solar(j * 3.7)
      else if (style === 'prism') prism(j * 0.32)
      else if (style === 'plasma') plasma(j * Math.PI)
      else ion()
      if (n) emit('jet-' + style, origin, n, q)
    }
  }

  // Draw a fast silhouette around the existing goal flash. The last
  // particles continue independently after the leading arcs dissipate.
  function goal(center, seconds) {
    const t = Math.max(0, seconds) / 1.08
    if (t >= 1) return
    const extent = 1 + 16 * (1 - pow(1 - t, 2))
    const fade = 1 - smoothstep(t, 0.25, 1)
    const electric = style === 'plasma',
      rainbow = style === 'prism',
      fire = style === 'solar'
    const branches = electric ? 14 : rainbow ? 12 : fire ? 24 : 18
    for (let j = 0; j < branches; j++) {
      const angle = (TAU * j) / branches
      const length = extent * (0.82 + 0.18 * cos(j * 2.4))
      for (let k = 0; k <= 27; k++) {
        const u = k / 27
        let a = angle,
          r = length * u,
          depth = length * (0.6 + 0.38 * sin(j * 4.3)) * u
        if (electric) {
          a += u * 1.15 + t * 2 + 0.09 * sin(k * 2.3 + time * 20 + j)
          r = length * (0.28 + u * 0.72)
          depth += length * 0.1 * cos(2.4 * k - time * 18)
          color.copy(main).lerp(hot, u)
        } else if (rainbow) {
          a += t * 1.8
          r = length * (0.22 + 0.78 * u)
          depth += length * 0.25 * (1 - Math.abs(2 * u - 1))
          color.setHSL(j / branches + u * 0.18 + t, 0.98, 0.58, 'srgb')
        } else if (fire) {
          a += 0.22 * sin(4 * u + j * 2 + t * 2)
          r *= 1.24
          color.copy(edge).lerp(hot, u)
        } else {
          r = length * (0.67 + 0.33 * u)
          color.copy(edge).lerp(main, u)
        }
        p.set(
          r * cos(a),
          r * sin(a) + (fire ? extent * (u - 0.85 * t * u * u) : 0),
          -Math.sign(center.z) * depth,
        ).add(center)
        const width = rainbow ? 0.42 : fire ? 0.25 : electric ? 0.13 : 0.16
        lines.point(p, !k, width * (0.25 + sin(u * Math.PI)), color, fade * (0.23 + u) * 1.6)
      }
    }
  }

  return {
    select,
    nozzle,
    tail,
    boost,
    goal,
    get palette() {
      return palette
    },
    get style() {
      return style
    },
    begin(dt, elapsed) {
      time = elapsed ?? time + dt
    },
    reset() {
      remainder = 0
    },
  }
}
