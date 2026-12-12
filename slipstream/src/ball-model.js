import * as T from 'three'
import { V, TAU, random, basic, paint, texture, mesh, group, ring, bake, shadow } from './art.js'
import { BALL } from './field.js'

// Draw one tile per panel type in face coordinates. The rivets and recessed
// vents follow the outline rather than stretching around the sphere's poles.
function panelMap(n, vent = false) {
  const dark = n === 5
  const rand = random(170)
  const angle = TAU / n
  return texture(512, 512, (ctx, w, h) => {
    ctx.translate(w / 2, h / 2)
    const coat = ctx.createRadialGradient(-12, -34, 3, 0, 0, 248)
    coat.addColorStop(0, dark ? '#93897c' : '#f2eee3')
    coat.addColorStop(0.73, dark ? '#978e81' : '#e0d9ca')
    coat.addColorStop(1, dark ? '#544e49' : '#968a76')
    ctx.fillStyle = coat
    ctx.fillRect(-256, -256, 512, 512)

    for (let i = 0; i < 12000; i++) {
      ctx.fillStyle = i % 2 ? '#211e1921' : '#fffaf636'
      ctx.fillRect(512 * rand() - 256, 512 * rand() - 256, rand() * 3.5, rand() * 2.2)
    }
    // Hairline scuffs, scattered chips and brushed grain in the plate.
    for (let i = 0; i < 690; i++) {
      ctx.save()
      ctx.translate(490 * rand() - 245, 490 * rand() - 245)
      ctx.rotate(rand() * 1.8 - 0.8)
      const length = 3 + rand() ** 3 * 40
      ctx.fillStyle = '#33271e50'
      ctx.fillRect(0, 0, length, 0.65 + rand() * 1.5)
      ctx.fillStyle = '#fff9e885'
      ctx.fillRect(0, 1.3, length, 0.8)
      ctx.restore()
    }
    function outline(r, color, thickness) {
      ctx.beginPath()
      for (let i = 0; i < n; i++) ctx.lineTo(r * Math.cos(angle * i), r * Math.sin(angle * i))
      ctx.closePath()
      ctx.lineWidth = thickness
      ctx.strokeStyle = color
      ctx.stroke()
    }
    outline(244, '#191a1d', 12)
    outline(236, '#5d574d', 5)
    outline(231, '#fff6df', 4)
    outline(225, '#89785f', 1.8)
    if (vent) {
      ctx.save()
      const port = new Path2D(
        'M-144 -41 Q-154 -71 -115 -71 L120 -71 Q155 -71 140 -39 L22 120 Q0 143 -22 120Z',
      )
      ctx.lineJoin = 'round'
      for (const [color, width] of [
        ['#fff5df', 26],
        ['#73695c', 22],
        ['#413f3d', 15],
        ['#12151a', 10],
      ]) {
        ctx.strokeStyle = color
        ctx.lineWidth = width
        ctx.stroke(port)
      }
      ctx.clip(port)
      ctx.fillStyle = '#393837'
      ctx.fillRect(-180, -115, 360, 260)
      for (let y = -6; y <= 10; y++)
        for (let x = -8; x <= 8; x++) {
          const cx = x * 21 + (y % 2) * 10.5,
            cy = y * 18.18
          ctx.beginPath()
          for (let i = 0; i < 6; i++)
            ctx.lineTo(cx + 10.9 * Math.sin(i * angle), cy + 10.9 * Math.cos(i * angle))
          ctx.closePath()
          ctx.fillStyle = '#07090c'
          ctx.fill()
          ctx.strokeStyle = '#756d61'
          ctx.lineWidth = 1.5
          ctx.stroke()
        }
      const inset = ctx.createLinearGradient(0, -82, 0, 50)
      inset.addColorStop(0, '#000')
      inset.addColorStop(0.35, '#0001')
      inset.addColorStop(1, '#0000')
      ctx.fillStyle = inset
      ctx.fillRect(-160, -80, 320, 220)
      ctx.restore()
    } else if (!dark) {
      ctx.fillStyle = '#5247306a'
      ctx.fill(new Path2D('M-11 -24h44l-7 9H-6l15 7H-8L-23 -14ZM20 16H-25l8-10h32L-11 -4h23l19 8z'))
    }
    for (let i = 0; i < n; i++) {
      for (const [r, shade] of [
        [11, '#feecc8'],
        [9, '#171718'],
        [6, '#8e877c'],
        [4, '#242326'],
      ]) {
        ctx.fillStyle = shade
        ctx.beginPath()
        ctx.arc(196, 0, r, 0, TAU)
        ctx.fill()
      }
      ctx.rotate(angle / 2)
      const dist = 216 * Math.cos(angle / 2)
      if (!dark) {
        // Recessed latch, dark seal and a pair of steel fasteners.
        ctx.fillStyle = '#2e2f30'
        ctx.fillRect(dist - 13, -30, 19, 60)
        ctx.fillStyle = '#958879'
        ctx.fillRect(dist - 10, -24, 14, 48)
        ctx.fillStyle = '#fff0d3'
        ctx.fillRect(dist - 10, -24, 2, 48)
        ctx.fillStyle = '#2e2925'
        for (const y of [-18, 14]) ctx.fillRect(dist - 6, y, 6, 5)
      }
      ctx.rotate(angle / 2)
    }
  })
}

export function gameBall(scene) {
  const root = group(scene),
    shell = group(root)
  const carbon = paint(0x0b1321, 0.42, 0.31)
  const alloy = paint(0xe0c8ab, 0.8, 0.28)

  function plate(map, color, roughness) {
    return paint(color, 0.59, roughness, { map, bumpMap: map, bumpScale: 0.007 })
  }
  const panels = plate(panelMap(6), 0xf5ebdf, 0.38)
  const panelsAlt = plate(panelMap(6, true), 0xdfd5c6, 0.34)
  const edge = plate(panelMap(5), 0xfcebd6, 0.42)
  const light = basic(0xff5605),
    hot = basic(0xff9a32)
  light.color.multiplyScalar(3.2)
  hot.color.multiplyScalar(2.6)
  const seed = new T.IcosahedronGeometry(1, 0).getAttribute('position')
  const corners = new Map()
  const at = (i) => V().fromBufferAttribute(seed, i)
  mesh(shell, new T.SphereGeometry(BALL * 0.965, 64, 32), carbon)
  function panel(path, m) {
    const center = path.reduce((sum, p) => sum.add(p), V()).normalize()
    const pos = [],
      uv = [],
      index = []
    const layers = [0, 0.29, 0.57, 0.78, 0.922, 0.975, 1]
    for (let i = 0; i < layers.length; i++) {
      const radius = BALL * (i === 6 ? 0.968 : i === 5 ? 0.995 : 1)
      for (let j = 0; j < path.length; j++) {
        for (let l = 0; l < 5; l++) {
          const p = path[j].clone().lerp(path[(j + 1) % path.length], l / 5)
          const a = center
            .clone()
            .lerp(p, layers[i] * 0.967)
            .normalize()
            .multiplyScalar(radius)
          pos.push(...a.toArray())
          const angle = (TAU * j) / path.length,
            nextAngle = (TAU * (j + 1)) / path.length
          const radiusUV = 0.475 * layers[i]
          uv.push(
            0.5 + radiusUV * T.MathUtils.lerp(Math.cos(angle), Math.cos(nextAngle), l / 5),
            0.5 + radiusUV * T.MathUtils.lerp(Math.sin(angle), Math.sin(nextAngle), l / 5),
          )
          const k = pos.length / 3 - 1,
            n = path.length * 5,
            next = k % n === n - 1 ? k + 1 - n : k + 1
          if (i) index.push(k - n, k, next, next, next - n, k - n)
        }
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(index)
    geo.computeVertexNormals()
    m.side = T.DoubleSide
    mesh(shell, geo, m)
    return center
  }
  for (let i = 0; i < seed.count; i += 3) {
    const tri = [at(i), at(i + 1), at(i + 2)]
    const path = []
    for (let j = 0; j < 3; j++) {
      const a = tri[j],
        b = tri[(j + 1) % 3]
      const key = a.toArray().join()
      if (!corners.has(key)) corners.set(key, { a, points: [] })
      const p = a.clone().lerp(b, 0.333)
      corners.get(key).points.push(p)
      path.push(p, b.clone().lerp(a, 0.333))
    }
    const normal = tri.reduce((sum, p) => sum.add(p), V()).normalize()
    // Eight diagonal faces carry vents. The twelve axial faces stay solid.
    panel(path, Math.abs(normal.x * normal.y * normal.z) > 0.1 ? panelsAlt : panels)
  }
  for (const { a, points } of corners.values()) {
    const x = V()
        .crossVectors(a, V(1, 1, 1))
        .normalize(),
      y = V().crossVectors(a, x)
    points.sort((p, q) => Math.atan2(y.dot(p), x.dot(p)) - Math.atan2(y.dot(q), x.dot(q)))
    panel(points, edge)
    const hub = group(
      shell,
      ...a
        .clone()
        .multiplyScalar(BALL - 0.035)
        .toArray(),
    )
    hub.quaternion.setFromUnitVectors(V(0, 0, 1), a)
    // The pentagon, trim and lens share an axis, leaving the panel seams free.

    ring(hub, carbon, 0.247, 0.037, 0, 0, -0.009, 40)
    ring(hub, alloy, 0.251, 0.021, 0, 0, 0.003, 40)
    mesh(hub, new T.CircleGeometry(0.235, 40), carbon, 0, 0, 0.018)
    ring(hub, alloy, 0.134, 0.014, 0, 0, 0.028, 32)
    ring(hub, light, 0.11, 0.008, 0, 0, 0.035, 32)
    mesh(hub, new T.CircleGeometry(0.097, 32), alloy, 0, 0, 0.036)
    ring(hub, carbon, 0.048, 0.014, 0, 0, 0.038, 12)
    mesh(hub, new T.CircleGeometry(0.032, 8), hot, 0, 0, 0.04)
    for (let i = 0; i < 12; i++) {
      const sweep = TAU / 12
      mesh(hub, new T.RingGeometry(0.156, 0.218, 5, 1, sweep * i + 0.044, sweep - 0.088), light, 0, 0, 0.033)
      mesh(hub, new T.RingGeometry(0.176, 0.204, 5, 1, sweep * i + 0.056, sweep - 0.112), hot, 0, 0, 0.034)
    }
    // Recessed amber running lights on the outer edge of the socket.
    for (let i = 0; i < 5; i++) {
      const center = (i * TAU) / 5
      mesh(hub, new T.RingGeometry(0.285, 0.351, 9, 1, center - 0.3, 0.6), carbon, 0, 0, 0.004)
      for (let j = -1; j <= 1; j++) {
        mesh(
          hub,
          new T.RingGeometry(0.298, 0.334, 3, 1, center + j * 0.156 - 0.055, 0.11),
          light,
          0,
          0,
          0.006,
        )
      }
    }
  }
  bake(shell)
  const contact = shadow(scene, 4.8, 4.8, 0.89)
  const marker = group(scene)
  const track = basic(0xeefaff, { transparent: true, opacity: 0.83, depthWrite: false })
  mesh(marker, new T.RingGeometry(BALL * 0.973, BALL * 1.013, 72), track)
  const step = TAU / 8
  for (let i = 0; i < 8; i++) {
    mesh(marker, new T.RingGeometry(BALL * 0.875, BALL * 0.89, 12, 1, step * i + 0.069, step - 0.138), track)
    mesh(marker, new T.RingGeometry(BALL * 0.84, BALL * 0.93, 2, 1, step * i - 0.018, 0.036), track)
  }
  bake(marker)
  marker.rotation.x = -Math.PI / 2
  return (b, hidden, showMarker = true) => {
    root.visible = contact.visible = !hidden
    marker.visible = showMarker && !hidden
    root.position.copy(b.p)
    root.quaternion.copy(b.q)
    contact.position.set(b.p.x, 0.023, b.p.z)
    marker.position.set(b.p.x, 0.041, b.p.z)
    const height = Math.max(0, b.p.y - BALL)
    contact.material.opacity = 0.85 / (1 + height * 0.31)
    track.opacity = 0.52 + 0.36 * T.MathUtils.smoothstep(height, 0, 3)
  }
}
