import { box, circle, createModel, icosahedron, lathe, plane, torus } from 'zorzajs/geometry'
import { basic, Color, glowTex, group, mesh, paint, TAU } from './art.js'

// Both pickup sizes share the same housing; the height always clears the bumper.
function housing() {
  const shell = createModel()
  shell.add(
    lathe(
      [
        [1, 0],
        [1, 0.037],
        [0.94, 0.073],
        [0.8, 0.061],
        [0, 0.061],
      ],
      20,
    ),
    { color: 0x182338 },
  )
  shell.add(
    lathe(
      [
        [0.979, 0.053],
        [0.912, 0.082],
      ],
      20,
    ),
    { color: 0x65819a },
  )
  for (let i = 0; i < 4; i++) {
    const lug = shell.group({ rotation: [0, ((i + 0.5) * TAU) / 4, 0] })
    lug.add(box(0.23, 0.076, 0.32), { position: [0, 0.072, 0.84], color: 0x364761 })
    lug.add(circle(0.057, 6), {
      position: [0, 0.112, 0.867],
      rotation: [-Math.PI / 2, 0, 0],
      color: 0xc3cad3,
    })
    lug.add(plane(0.067, 0.019), {
      position: [0, 0.114, 0.867],
      rotation: [-Math.PI / 2, 0, 0],
      color: 0x080f1c,
    })
  }
  return shell.toMeshInput('pickup base')
}

function tinted(geometry, sample) {
  const colors = new Float32Array((geometry.positions.length / 3) * 4)
  for (let i = 0; i < colors.length / 4; i++) {
    const tint = sample(i)
    tint.toArray(colors, 4 * i)
    colors[4 * i + 3] = 1
  }
  return { ...geometry, colors }
}

function rotor(radius, inner) {
  const hoop = torus(radius, 0.048, 5, 24)
  const base = new Color(inner ? 0xffbb33 : 0xe77808)
  const gold = new Color(0xffdf77)
  const copper = new Color(0x7d3511)
  const ring = tinted(hoop, (i) => {
    const mark = Math.round(hoop.uvs[i * 2] * 24) % 6
    return mark < 2 ? copper : mark === 2 || mark === 5 ? gold : base
  })
  if (!inner) return ring
  const gem = icosahedron(0.4)
  const crystal = tinted(gem, (i) => {
    const hot = 1 - Math.abs(gem.positions[i * 3 + 1]) * 2.28
    return base.setRGB(1, (0.13 + hot * 0.64) * (i % 3 === 0 ? 1.2 : 0.83), 0.04 * hot)
  })
  return createModel()
    .add(ring)
    .add(crystal, { scale: [0.94, 1.27, 0.94] })
    .toMeshInput('charge')
}

// The renderer instances equal shapes. Each sector has its own tint, so
// neither the ring geometry nor a texture needs to be uploaded on cooldown.
function dialShape(profile, angles) {
  const lathed = lathe(
    profile.map(([r, y]) => [r, y]),
    ...angles,
  )
  const palette = profile.map(([, , color]) => new Color(color))
  return tinted(lathed, (i) => palette[i % profile.length])
}
const active = new Color(0xffbb2e),
  charging = new Color(0x4bd5ff),
  empty = new Color(0x435067)
const warm = new Color(0xffe256),
  cold = new Color(0x465373)

export function pads(scene, list) {
  const shell = housing()
  const trim = paint(0xffffff, 0.62, 0.44)
  const arc = TAU / 12
  const sector = dialShape(
    [
      [0.824, 0.06, 0x8a8684],
      [0.76, 0.123, 0xffffff],
      [0.68, 0.123, 0xe9e5db],
      [0.602, 0.123, 0xd3cabe],
      [0.56, 0.06, 0x655959],
    ],
    [3, arc * 0.06, arc * 0.88],
  )
  const lens = dialShape(
    [
      [0.44, 0.06, 0x565152],
      [0.36, 0.108, 0x857867],
      [0.282, 0.11, 0xbfb5ac],
      [0.257, 0.11, 0x786651],
      [0.232, 0.11, 0xc0ad8e],
      [0, 0.114, 0xffffff],
    ],
    [16],
  )
  const innerHoop = rotor(0.602, true),
    outerHoop = rotor(0.775, false)
  const alloy = paint(0xffffff, 0.48, 0.29, { emissive: 0xff6800, emissiveIntensity: 0.3 })
  const flare = plane()
  const models = list.map(({ x, z, big }) => {
    const size = big ? 1.24 : 0.64
    const base = group(scene, x, 0, z)
    base.scale.set(size, 1, size)
    mesh(base, shell, trim).receiveShadow = true
    const lights = Array.from({ length: 12 }, (_, i) => {
      const part = mesh(base, sector, basic(active))
      part.rotation.y = arc * i
      return part.material
    })
    const center = mesh(base, lens, basic(warm))
    const halo = mesh(
      scene,
      flare,
      basic(0xff980a, { map: glowTex, additive: true, opacity: 0.36 }),
      x,
      big ? 0.84 : 0.17,
      z,
    )
    halo.billboard = true
    halo.scale.set(3.3 * size, 2.4 * size, 1)
    const inner = big && mesh(scene, innerHoop, alloy, x, 0.94, z)
    const outer = big && mesh(scene, outerHoop, alloy, x, 0.94, z)
    return { lights, center, halo, inner, outer, level: 12 }
  })
  return (pads, t) => {
    for (let i = 0; i < pads.length; i++) {
      const { big, cool } = pads[i]
      const ready = cool <= 1e-9
      const model = models[i]
      const { inner, outer, center, lights, halo } = model
      const level = ready ? 12 : Math.min(11, Math.floor(12 * (1 - cool / (big ? 10 : 4))))
      if (level !== model.level) {
        model.level = level
        for (let j = 0; j < 12; j++) lights[j].color.copy(ready ? active : j < level ? charging : empty)
        center.material.color.copy(ready ? warm : cold)
        halo.visible = ready
        if (big) inner.visible = outer.visible = ready
      }
      if (!ready) continue
      halo.material.opacity = 0.36 + 0.05 * Math.sin(t * 3 + i)
      if (!big) continue
      const phase = t * 1.65 + i
      inner.position.y = outer.position.y = 0.94 + Math.sin(phase * 1.37) * 0.07
      inner.rotation.set(0.42, phase, phase * 0.33, 'YXZ')
      outer.rotation.set(0.97, -phase * 0.73, phase, 'YXZ')
    }
  }
}
