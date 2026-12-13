import { extrude, sphere } from 'zorzajs/geometry'
import { MathUtils, PerspectiveCamera, Quaternion } from '../src/math.js'
import { V, group, basic, paint, plane, texture, repeat, mesh, box, bake } from '../src/art.js'
import { createRenderer } from '../src/renderer.js'
import { car } from '../src/drive.js'
import { vehicle } from '../src/models.js'
import { gameBall } from '../src/ball-model.js'
import { BALL, CAR_SCALE, FIELD, STEP } from '../src/field.js'

function wall(parent) {
  const x = FIELD.x,
    r = FIELD.curve
  const ramp = group(parent)
  function point(angle, radius = r) {
    return [x - r + radius * Math.sin(angle), r - radius * Math.cos(angle)]
  }
  const path = Array.from({ length: 37 }, (_, i) => point((Math.PI * i) / 72))
  path.push([x, FIELD.height], [x + 1, FIELD.height], [x + 1, 0])
  mesh(ramp, extrude(path, { depth: 60 }), paint(0x254967, 0, 0.7), 0, 0, -30)
  const minor = basic(0x43739d),
    major = basic(0x51b9ee)
  for (let i = 0; i < 30; i++) {
    const [px, py] = point(Math.min(Math.PI / 2, i / r), r - 0.009)
    box(ramp, i % 5 ? minor : major, 0.012, 0.012, 60, px, py + Math.max(0, i - (Math.PI * r) / 2))
  }
  return bake(ramp)
}

function studio(root) {
  const map = texture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#162f46'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i <= 5; i++) {
      ctx.fillStyle = i % 5 ? '#2a5275' : '#4593ba'
      const at = Math.round((i * w) / 5)
      const size = i % 5 ? 1 : 2
      ctx.fillRect(at - size / 2, 0, size, h)
      ctx.fillRect(0, at - size / 2, w, size)
    }
  })
  const floor = plane(root, paint(0xffffff, 0, 0.79, { map: repeat(map, 40, 40) }), 200, 200)
  floor.rotation.x = -Math.PI / 2
  mesh(root, sphere(140, 32, 16), basic(0x102335, { doubleSided: true, fog: false }))
  return wall(root)
}

// Bit 0 is the shared studio. Each view also sees one car, its contact
// shadow and ball. The simulation camera is identical in all three views.
function actor(root, bit) {
  const stage = group(root)
  const model = vehicle(stage, 0)
  model.root.scale.setScalar(CAR_SCALE)
  const ball = gameBall(stage)
  stage.traverse((part) => {
    part.visibility = bit
    // Directional shadow maps are shared across the visibility masks.
    part.castShadow = false
  })
  const c = car(0)
  const b = { p: V(), q: new Quaternion(), owner: -1 }
  return (name, row, i) => {
    c.p.copy(row.p)
    c.q.copy(row.q)
    c.onGround = row.grounded
    c.normal.set(0, 1, 0)
    if (name === 'arc') c.normal.applyQuaternion(c.q)
    c.air = c.onGround ? 0 : 0.3
    c.travel = row.travel
    c.boosting = name === 'launch' && i < 125
    model.update(c, (i + 1) * STEP)
    if (row.ball) {
      b.p.copy(row.ball)
      b.q.copy(row.rotation)
    }
    ball(b, !row.ball)
  }
}

export async function createScene(canvas) {
  const root = group()
  const camera = new PerspectiveCamera(36, 1, 0.04, 160)
  const target = V(),
    offset = V(),
    shift = V(),
    heightAxis = V(),
    delta = V()
  const ramp = studio(root)
  const panes = [...canvas.parentNode.querySelectorAll('article')]
  const actors = panes.map((_, i) => actor(root, 2 << i))
  const { engine, scene, sync, resize } = await createRenderer(canvas, root, {})
  const views = panes.map((_, i) => ({
    camera: engine.createCamera(),
    rect: { x: 0, y: 0, width: 1, height: 1 },
    mask: 1 | (2 << i),
  }))
  let width, height, dpr
  function layout() {
    if (width === canvas.clientWidth && height === canvas.clientHeight && dpr === window.devicePixelRatio)
      return
    width = canvas.clientWidth
    height = canvas.clientHeight
    dpr = window.devicePixelRatio
    resize(width, height, Math.min(2, dpr))
    const bounds = canvas.getBoundingClientRect()
    const sx = canvas.width / bounds.width,
      sy = canvas.height / bounds.height
    panes.forEach((pane, i) => {
      const box = pane.getBoundingClientRect(),
        rect = views[i].rect
      rect.x = Math.round((box.left - bounds.left) * sx)
      rect.y = Math.round((box.top - bounds.top) * sy)
      rect.width = Math.round((box.right - bounds.left) * sx) - rect.x
      rect.height = Math.round((box.bottom - bounds.top) * sy) - rect.y
    })
    camera.aspect = views[0].rect.width / views[0].rect.height
    camera.updateProjectionMatrix()
  }
  layout()
  const prepared = await engine.prepareViews(scene, views)
  return function render(name, tracks, i) {
    layout()
    const base = tracks[0][i]
    ramp.visible = name === 'arc'
    // Frame the extent of the vehicles at this tick, not their individual centres.
    target.copy(base.p)
    if (base.ball) target.lerp(base.ball, 0.5)
    let spread = 0
    for (const rows of tracks) spread = Math.max(spread, rows[i].p.distanceTo(base.p))
    const framing = MathUtils.smoothstep(spread, 0.07, 0.6)
    if (!base.ball) target.lerp(tracks[1][i].p, 0.5 * framing)
    if (ramp.visible) offset.set(-0.37, 0.35, 1)
    else if (name === 'side') offset.set(0.35, 0.34, 1)
    else if (name === 'slide') offset.set(0.35, 1.3, 0.82)
    else offset.set(1, base.ball ? 0.51 : 0.32, 0.43)
    let field = Math.max(3.25, 4.25 / camera.aspect)
    if (base.ball) field = Math.max(field, (base.ball.distanceTo(base.p) + 3.6) / camera.aspect, 4.2)
    else field += spread * 1.14 * framing
    target.y += 0.1
    const lens = 2 * Math.tan((camera.fov * Math.PI) / 360)
    if (base.ball) {
      // A lob can exceed the vertical span of a wide mobile panel. Project
      // both bodies onto the view's up axis, accounting for their depth.
      offset.normalize()
      heightAxis.copy(camera.up).projectOnPlane(offset).normalize()
      for (const track of tracks) {
        const row = track[i]
        for (const p of [row.p, row.ball]) {
          delta.subVectors(p, target)
          const extent = Math.abs(delta.dot(heightAxis)) + (p === row.p ? 0.88 : BALL * 1.06)
          field = Math.max(field, 2.4 * extent + lens * delta.dot(offset))
        }
      }
    }
    offset.setLength(field / lens)
    camera.position.copy(target).add(offset)
    if (canvas.clientWidth < 760) {
      // Keep mobile labels clear of the car, including a vertical flip.
      shift.crossVectors(offset, camera.up).setLength(0.085 * field * camera.aspect)
      camera.position.add(shift)
      target.add(shift)
    }
    camera.lookAt(target)
    for (let j = 0; j < views.length; j++) {
      actors[j](name, tracks[j][i], i)
      camera.syncTo(views[j].camera)
    }
    sync(camera)
    engine.frameViews(scene, prepared, performance.now())
  }
}
