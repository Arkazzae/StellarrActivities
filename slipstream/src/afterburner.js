import * as T from 'three'
import { CAR_SCALE } from './field.js'
import { TAU, V, basic } from './art.js'

const { sin, cos, pow } = Math
const { smoothstep } = T.MathUtils
const colors = {
  ion: [0x39dcff, 0x1261ff, 0xc3ffff],
  solar: [0xff903a, 0xff3106, 0xffe185],
  prism: [0x45fff2, 0xff41cf, 0x85ff36, 0x8168ff, 0xffb534, 0x2cabff],
  plasma: [0xcc79ff, 0x7735ff, 0xff44c7],
}

// Batch all strands from both engines and the goal into one draw. Each
// 3D path has a bright spine and two transparent, camera-facing edges.
function strands(scene) {
  // The largest combination is Solar (24 × 28 goal points, 2 × 100 exhaust points).
  const capacity = 1024
  const geo = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(capacity * 9), 3)
  const tint = new T.BufferAttribute(new Float32Array(capacity * 12), 4)
  const index = new T.BufferAttribute(new Uint16Array(capacity * 12), 1)
  for (const data of [position, tint, index]) data.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position', position)
  geo.setAttribute('color', tint)
  geo.setIndex(index)
  const material = basic(0xffffff, {
    vertexColors: true,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    fog: false,
  })
  const mesh = new T.Mesh(geo, material)
  mesh.visible = mesh.frustumCulled = false
  scene.add(mesh)
  const camera = V(),
    edge = V(),
    view = V(),
    last = V(),
    tangent = V()
  let vertex = 0,
    count = 0
  return {
    begin(cam) {
      vertex = count = 0
      camera.copy(cam.position)
    },
    point(p, start, width, color, strength) {
      view.subVectors(camera, p)
      const fade = smoothstep(view.lengthSq(), 0.64, 6.25)
      if (start) {
        edge.setScalar(0)
      } else {
        tangent.subVectors(p, last)
        edge.crossVectors(tangent, view).normalize()
        edge.multiplyScalar(width * fade)
        for (let i = vertex - 3; i < vertex - 1; i++) {
          index.setXYZ(count, i, i + 1, i + 3)
          index.setXYZ(count + 3, i + 3, i + 1, i + 4)
          count += 6
        }
      }
      last.copy(p)
      for (let side = -1; side <= 1; side++) {
        position.setXYZ(vertex, p.x + edge.x * side, p.y + edge.y * side, p.z + edge.z * side)
        tint.setXYZW(vertex++, color.r, color.g, color.b, side === 0 ? strength * fade : 0)
      }
    },
    end() {
      mesh.visible = !!count
      if (!count) return
      geo.setDrawRange(0, count)
      for (const data of [position, tint, index]) {
        data.clearUpdateRanges()
        data.addUpdateRange(0, data === index ? count : vertex * data.itemSize)
        data.needsUpdate = true
      }
    },
    reset() {
      mesh.visible = false
    },
  }
}

export function afterburner(scene, model, particle) {
  const lines = strands(scene)
  const p = V(),
    origin = V(),
    scale = V(),
    velocity = V(),
    q = new T.Quaternion()
  const main = new T.Color(),
    edge = new T.Color(),
    hot = new T.Color(),
    color = new T.Color()
  const nozzle = [V(), V()]
  const tail = [0, 0]
  let style,
    palette,
    time = 0,
    remainder = 0
  function select(id) {
    style = Object.hasOwn(colors, id) ? id : 'ion'
    palette = colors[style]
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
      point(i === 0, 0, 0, t * 2.15, (1 - t) * (0.16 + 0.025 * sin(t * 24 - time * 27)), 1.6 * (1 - t))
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
        color.setHSL(0.52 + time * 0.44 + phase + j * 0.16 - t * 0.48, 1, 0.54, T.SRGBColorSpace)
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
        jet.updateWorldMatrix(true, false)
        jet.matrixWorld.decompose(origin, q, scale)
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
        style === 'prism'
          ? color.setHSL(0.52 + time * 0.44 + j * 0.32, 1, 0.52, T.SRGBColorSpace).getHex()
          : palette[0]
      if (style === 'solar') solar(j * 3.7)
      else if (style === 'prism') prism(j * 0.32)
      else if (style === 'plasma') plasma(j * Math.PI)
      else ion()
      for (let i = 0; i < n; i++) {
        const spread = solarFire ? 1.95 : 0.92
        velocity
          .set(
            T.MathUtils.randFloatSpread(spread),
            T.MathUtils.randFloatSpread(spread),
            5 + Math.random() * 7,
          )
          .applyQuaternion(q)
        particle(
          origin,
          velocity,
          palette[Math.floor(Math.random() * palette.length)],
          0.11 + Math.random() * (solarFire ? 0.22 : 0.14),
          0.05 + Math.random() * (solarFire ? 0.16 : 0.11),
          solarFire ? -2 : 0,
        )
      }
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
          color.setHSL(j / branches + u * 0.18 + t, 0.98, 0.58, T.SRGBColorSpace)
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
    begin(camera, dt, elapsed) {
      time = elapsed ?? time + dt
      lines.begin(camera)
    },
    end: lines.end,
    reset() {
      remainder = 0
      lines.reset()
    },
  }
}
