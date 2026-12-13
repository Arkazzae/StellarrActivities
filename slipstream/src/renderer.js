import { buildMesh, createEngine } from 'zorzajs'
import { V } from './art.js'
import { Quaternion } from './math.js'

// Each batch has one material. The wheels, boost pads, turf tiles and
// particles can reference the same packed mesh with independent transforms.
function compile(root) {
  const materials = [],
    meshes = [],
    textures = [],
    nodes = [],
    liveries = []
  const materialIds = new Map(),
    meshIds = new Map(),
    images = new Map()
  function textureId(map) {
    if (images.has(map.image)) return images.get(map.image)
    const index = textures.length
    textures.push({ image: map.image, usage: 'baseColor', colorSpace: 'srgb', mipmaps: true })
    images.set(map.image, index)
    if (map.needsUpdate) {
      map.needsUpdate = false
      liveries.push({ map, index })
    }
    return index
  }
  function materialId(m) {
    if (materialIds.has(m)) return materialIds.get(m)
    const id = materials.length
    materialIds.set(m, id)
    const desc = {
      unlit: !!m.unlit,
      metallicFactor: m.metalness ?? 0,
      roughnessFactor: m.roughness ?? 0.6,
      doubleSided: !!m.doubleSided,
      alphaMode: m.additive ? 'additive' : m.transparent ? 'blend' : 'opaque',
      fog: m.fog !== false,
    }
    if (m.clearcoat) desc.clearcoat = { factor: m.clearcoat, roughnessFactor: m.clearcoatRoughness }
    if (m.emissiveIntensity)
      desc.emissiveFactor = m.emissive.clone().multiplyScalar(m.emissiveIntensity).toArray()
    if (m.map) {
      const { x = 1, y = 1 } = m.map.repeat ?? {}
      desc.baseColorTexture = textureId(m.map)
      desc.wrap = m.map.wrap || x !== 1 || y !== 1 ? 'repeat' : 'clamp'
      desc.uvScaleOffset = [x, y, 0, 1 - y]
    }
    materials.push({ ...desc, ...m.desc })
    return id
  }
  root.traverse((part) => {
    part.world = { p: V(), q: new Quaternion(), s: V(1, 1, 1) }
    const g = part.geometry
    if (!g) return
    const mat = materialId(part.material)
    if (!meshIds.has(g)) {
      const id = meshes.length
      meshIds.set(g, id)
      const { positions, normals, uvs, colors, indices } = g
      meshes.push(
        buildMesh({
          name: 'part-' + id,
          positions,
          normals,
          uvs,
          colors,
          indices,
          material: mat,
          wideIndices: positions.length > 65535 * 3,
        }),
      )
    }
    part.meshId = meshIds.get(g)
    part.materialId = mat
    nodes.push(part)
  })
  return { meshes, materials, textures, nodes, liveries }
}

const mirror = new Quaternion()
function compose(part, parent) {
  const { p, q, s } = part.world
  if (!parent) {
    p.copy(part.position)
    q.copy(part.quaternion)
    s.copy(part.scale)
    return
  }
  p.copy(part.position).multiply(parent.s).applyQuaternion(parent.q).add(parent.p)
  s.copy(parent.s).multiply(part.scale)
  // Carry reflections through child rotations, including the mirrored
  // tyres on the left side and the two reflected quadrants of the arena.
  const a = parent.s,
    b = part.quaternion
  if (a.x < 0 || a.y < 0 || a.z < 0) {
    const x = Math.sign(a.x),
      y = Math.sign(a.y),
      z = Math.sign(a.z)
    q.multiplyQuaternions(parent.q, mirror.set(y * z * b.x, x * z * b.y, x * y * b.z, b.w))
  } else q.multiplyQuaternions(parent.q, b)
}

function sync(scene, part, parent, visible, camera) {
  const m = part.material
  const show = !!(visible && part.visible && m?.visible !== false)
  if (!show && part.shown === false) return
  if (show) compose(part, parent)
  if (m) {
    const { p, q, s } = part.world
    const h = part.handle
    if (part.shown !== show) scene.setVisible(h, show)
    if (show) {
      if (part.billboard) q.copy(camera.quaternion)
      const prev = part.last
      if (!p.equals(prev.p) || !s.equals(prev.s) || !q.equals(prev.q)) {
        scene.setTransformAxes(h, p.x, p.y, p.z, q.x, q.y, q.z, q.w, s.x, s.y, s.z)
        prev.p.copy(p)
        prev.q.copy(q)
        prev.s.copy(s)
      }
      const { r, g, b } = m.color,
        alpha = m.opacity
      if (prev.r !== r || prev.g !== g || prev.b !== b || prev.a !== alpha) {
        scene.setTint(h, r, g, b, alpha)
        prev.r = r
        prev.g = g
        prev.b = b
        prev.a = alpha
      }
      if (part.uvTransform) scene.setUvTransform(h, ...part.uvTransform)
    }
  }
  part.shown = show
  for (const child of part.children) sync(scene, child, part.world, show, camera)
}

function lights(shadows) {
  return [
    {
      kind: 'directional',
      direction: [0.58, -0.69, 0.41],
      color: [1, 0.89, 0.78],
      intensity: 3.05,
      castShadows: shadows,
      shadow: { cascades: 2, distance: 56, split: 0.23, normalBias: 1.2 },
    },
    { kind: 'directional', direction: [-0.8, -0.35, 0.42], color: [0.47, 0.8, 1], intensity: 1.22 },
    { kind: 'directional', direction: [-0.37, -0.52, -0.78], color: [0.33, 0.49, 1], intensity: 1.32 },
  ]
}

export async function createRenderer(canvas, root, profile, backend = 'auto') {
  const engine = await createEngine(canvas, {
    backend,
    tier: profile.lowPower ? 'medium' : 'high',
    onError: console.error,
  })
  canvas.dataset.backend = engine.backend
  const camera = engine.createCamera()
  const { meshes, materials, textures, nodes, liveries } = compile(root)
  let shadows = !profile.lowPower
  const scene = await engine.createScene(
    { meshes, materials, textures, lights: lights(shadows) },
    {
      lines: true,
      particles: root.particleKinds,
      stretch: true,
      editable: true,
      dynamicCapacity: nodes.length + 32,
      ambient: { sky: [0.62, 0.77, 1], ground: [0.16, 0.23, 0.42], intensity: 0.46 },
      fog: { color: [0.055, 0.11, 0.31], density: 0.00318 },
    },
  )
  scene.envIntensity = 0.92
  scene.exposure = 1.1
  Object.assign(engine.post, { toneMapper: 'neutral', bloomRadius: 0.6, sharpen: 0.12 })
  root.native = scene
  for (const part of nodes) {
    part.handle = scene.spawn(part.meshId, {
      materials: [part.materialId],
      visibility: part.visibility ?? 1,
      visible: false,
      castShadows: !!part.castShadow,
    })
    part.last = { p: V(), q: new Quaternion(), s: V() }
  }
  function resize(w, h, dpr) {
    if (shadows !== !profile.lowPower) {
      shadows = !profile.lowPower
      scene.setLight(0, lights(shadows)[0])
    }
    engine.resize(w, h, dpr)
    root.pixelHeight = canvas.height
  }

  // A scene edit publishes between frames. If the picker is dragged
  // during upload, coalesce all intermediate colours into the next edit.
  let pending = false
  function updatePaint() {
    if (pending) return
    let edit
    for (const { map, index } of liveries) {
      if (!map.needsUpdate) continue
      map.needsUpdate = false
      edit ??= scene.edit()
      edit.replaceTexture(index, textures[index])
    }
    if (edit) {
      pending = true
      edit
        .commit()
        .catch(console.error)
        .finally(() => {
          pending = false
        })
    }
  }
  function render(speed, view) {
    updatePaint()
    sync(scene, root, null, true, view)
    view.syncTo(camera, canvas.width, canvas.height)
    engine.post.bloom = profile.lowPower ? 0.03 : 0.14
    engine.post.vignette = 0.2 + 0.12 * speed
    engine.frame(scene, camera, performance.now())
  }
  return { render, resize, engine, scene, sync: (view) => sync(scene, root, null, true, view) }
}
