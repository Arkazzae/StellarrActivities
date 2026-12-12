import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { car } from '../src/drive.js'
import { vehicle } from '../src/models.js'
import { gameBall } from '../src/ball-model.js'
import { CAR_SCALE, FIELD, STEP } from '../src/field.js'

function wall() {
  const shape = new T.Shape()
  const x = FIELD.x,
    r = FIELD.curve
  shape.moveTo(x - r, 0)
  shape.absarc(x - r, r, r, -Math.PI / 2, 0, false)
  shape.lineTo(x, FIELD.height)
  shape.lineTo(x + 1, FIELD.height)
  shape.lineTo(x + 1, 0)
  const ramp = new T.Mesh(
    new T.ExtrudeGeometry(shape, { depth: 60, curveSegments: 36, bevelEnabled: false }),
    new T.MeshStandardMaterial({ color: 0x254967, roughness: 0.7 }),
  )
  ramp.position.z = -30
  for (let i = 0; i < 30; i++) {
    const t = Math.min(Math.PI * 0.5, i / r)
    const line = new T.Mesh(
      new T.BoxGeometry(0.012, 0.012, 60),
      new T.MeshBasicMaterial({ color: i % 5 ? 0x43739d : 0x51b9ee }),
    )
    line.position.set(
      x - r + (r - 0.009) * Math.sin(t),
      r - (r - 0.009) * Math.cos(t) + Math.max(0, i - Math.PI * 0.5 * r),
      30,
    )
    ramp.add(line)
  }
  return ramp
}

export function createScene(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(36, 1, 0.04, 110)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.18
  scene.background = new T.Color(0x102335)
  scene.fog = new T.FogExp2(0x17314c, 0.051)
  const pmrem = new T.PMREMGenerator(renderer)
  const studio = new RoomEnvironment()
  scene.environment = pmrem.fromScene(studio).texture
  scene.environmentIntensity = 0.75
  pmrem.dispose()
  studio.dispose()
  scene.add(new T.HemisphereLight(0xc5eaff, 0x829aff, 1.3))
  const sun = new T.DirectionalLight(0xfff8ec, 2.4)
  sun.position.set(6, 7, 5)
  const rim = new T.DirectionalLight(0x4dcaff, 3.8)
  rim.position.set(-6, 4, -3)
  scene.add(sun, rim)
  const floor = new T.Mesh(
    new T.PlaneGeometry(200, 200),
    new T.MeshStandardMaterial({ color: 0x162f46, roughness: 0.79 }),
  )
  floor.rotation.x = -Math.PI / 2
  scene.add(floor)
  const grid = new T.GridHelper(180, 180, 0x50769a, 0x2a5275)
  grid.position.y = 0.007
  scene.add(grid)
  const guides = new T.GridHelper(180, 36, 0x4593ba, 0x3e7297)
  guides.position.y = 0.008
  scene.add(guides)
  const ramp = wall()
  scene.add(ramp)
  const c = car(0),
    model = vehicle(scene, 0)
  model.root.scale.setScalar(CAR_SCALE)
  const b = { p: new T.Vector3(), q: new T.Quaternion(), owner: -1 }
  const ball = gameBall(scene)
  const target = new T.Vector3(),
    offset = new T.Vector3()
  const viewports = [...canvas.parentNode.querySelectorAll('article')]
  function resize() {
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
  }
  resize()
  renderer.setScissorTest(true)
  return function render(name, tracks, i) {
    if (
      canvas.width !== Math.floor(canvas.clientWidth * renderer.getPixelRatio()) ||
      canvas.height !== Math.floor(canvas.clientHeight * renderer.getPixelRatio())
    )
      resize()
    const base = tracks[0][i]
    const rect = canvas.getBoundingClientRect()
    ramp.visible = name === 'arc'
    // One world-space camera for all three panels, even for large deviations.
    // Frame the extent of the vehicles at this tick, not their individual centres.
    target.copy(base.p)
    const side = name === 'side'
    if (base.ball) target.lerp(base.ball, 0.5)
    let spread = 0
    for (const rows of tracks) spread = Math.max(spread, rows[i].p.distanceTo(base.p))
    const framing = T.MathUtils.smoothstep(spread, 0.07, 0.6)
    if (!base.ball) target.lerp(tracks[1][i].p, 0.5 * framing)
    if (ramp.visible) offset.set(-0.37, 0.35, 1)
    else if (side) offset.set(0.35, 0.34, 1)
    else if (name === 'slide') offset.set(0.35, 1.3, 0.82)
    else offset.set(1, base.ball ? 0.51 : 0.32, 0.43)
    const { width: w, height: h } = viewports[0].getBoundingClientRect()
    camera.aspect = w / h
    let field = Math.max(3.25, 4.25 / camera.aspect)
    if (base.ball) field = Math.max(field, (base.ball.distanceTo(base.p) + 3.6) / camera.aspect, 4.2)
    else field += spread * 1.14 * framing
    target.y += 0.1
    offset.setLength(field / (2 * Math.tan((camera.fov * Math.PI) / 360)))
    camera.position.copy(target).add(offset)
    if (canvas.clientWidth < 760) {
      // Keep mobile labels clear of the car, including a vertical flip.
      const shift = new T.Vector3().crossVectors(offset, camera.up).setLength(0.085 * field * camera.aspect)
      camera.position.add(shift)
      target.add(shift)
    }
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    tracks.forEach((rows, j) => {
      const row = rows[i]
      c.p.copy(row.p)
      c.q.copy(row.q)
      c.onGround = row.grounded
      c.normal.set(0, 1, 0)
      if (ramp.visible) c.normal.applyQuaternion(c.q)
      c.air = c.onGround ? 0 : 0.3
      c.travel = row.travel
      c.boosting = name === 'launch' && i < 125
      model.update(c, (i + 1) * STEP)
      if (row.ball) {
        b.p.copy(row.ball)
        b.q.copy(row.rotation)
      }
      ball(b, !row.ball)
      const pane = viewports[j].getBoundingClientRect()
      const x = pane.left - rect.left,
        y = rect.bottom - pane.bottom
      renderer.setViewport(x, y, w, h)
      renderer.setScissor(x, y, w, h)
      renderer.render(scene, camera)
    })
  }
}
