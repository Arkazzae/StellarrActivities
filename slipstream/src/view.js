import { MathUtils, PerspectiveCamera, Quaternion } from './math.js'
import { V, group, texture, imageMap } from './art.js'
import { makeHangar } from './hangar.js'
import { ChaseRig } from './camera.js'
import { BALL, CAR_SCALE, FIELD, RIDE } from './game.js'
import { car } from './drive.js'
import { createRenderer } from './renderer.js'
import { bodies, teamSizes } from './profile.js'
import { effects } from './effects.js'
import { arena } from './arena.js'
import { cosmos } from './space.js'
import { pads, pitch } from './pitch.js'
import { vehicle } from './models.js'
import { gameBall } from './ball-model.js'

const capacity = 2 * Math.max(...teamSizes)
const bots = ['NEON', 'VIPER', 'ECHO', 'NOVA', 'FLUX', 'EMBER', 'COSMO', 'APEX']
const models = ['pulsar', 'pulsar', 'vector', 'atlas', 'atlas', 'vector', 'pulsar', 'pulsar']
const screen = V(),
  label = V()
export async function makeView(canvas, match, profile) {
  const image = new Image()
  // The frame has an opaque origin in Stellarr. Request CORS permission
  // so either GPU backend can read the decoded pixels.
  image.crossOrigin = 'anonymous'
  image.src = './solstice.webp'
  await image.decode()
  const world = group()
  const sky = group(world),
    scene = group(world),
    garage = group(world)
  const camera = new PerspectiveCamera(63, 1, 0.045, 1900)
  const orbit = cosmos(sky, imageMap(await createImageBitmap(image)))
  const lightTurf = pitch(scene, match.pads)
  const stands = arena(scene)
  const pickups = pads(scene, match.pads)
  const actors = group(scene),
    playerGroup = group(actors)

  // Assemble the three bodies once per driver. Swapping cars then changes
  // visibility and the shared paint texture, including in an online duel.
  function driver(parent, id) {
    const resolution = id === 0 ? 1024 : 512
    const livery = texture(resolution, resolution, () => {})
    const fleet = new Map()
    for (const model of Object.keys(bodies)) {
      const mount = group(parent)
      const car = vehicle(mount, id % 2, { model, livery })
      car.root.scale.setScalar(CAR_SCALE)
      mount.visible = false
      fleet.set(model, { mount, car })
    }
    let current = fleet.get('pulsar')
    return {
      dress(look) {
        current.mount.visible = false
        current = fleet.get(look?.model) ?? fleet.get('pulsar')
        current.mount.visible = true
        current.car.customize(look)
      },
      update: (c, t) => current.car.update(c, t),
      get jets() {
        return current.car.jets
      },
    }
  }
  const pool = Array.from({ length: capacity }, (_, i) => driver(i ? actors : playerGroup, i))
  const player = pool[0]
  const roster = []
  const ball = gameBall(actors)
  actors.traverse((part) => {
    if (part.material && !part.material.unlit) part.castShadow = true
  })
  const fx = effects(world, pool)
  function space(t) {
    orbit(t)
    if (scene.visible) stands(t)
  }
  const hangar = makeHangar(garage, playerGroup, player, space, fx)
  const preference = new URLSearchParams(location.search).get('backend')
  const backend = preference === 'webgl2' || preference === 'webgpu' ? preference : 'auto'
  const { render, resize: resizeEngine } = await createRenderer(canvas, world, profile, backend)
  function locationMode(inGarage) {
    if (garage.visible === inGarage && scene.visible !== inGarage) return
    garage.visible = inGarage
    scene.visible = !inGarage
    sky.rotation.set(inGarage ? -0.185 : 0, inGarage ? 0.29 : 0, 0)
    if (!inGarage) actors.add(playerGroup)
    fx.reset()
  }
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    resizeEngine(
      innerWidth,
      innerHeight,
      Math.min(
        profile.lowPower ? 1 : 1.7,
        devicePixelRatio,
        Math.sqrt((profile.lowPower ? 1150000 : 2950000) / (innerWidth * innerHeight)),
      ),
    )
  }
  window.addEventListener('resize', resize)
  const rig = new ChaseRig(camera)
  const firstTag = document.querySelector('#tag')
  const labels = Array.from({ length: capacity - 1 }, (_, i) => {
    const tag = i ? firstTag.cloneNode(false) : firstTag
    if (i) {
      tag.removeAttribute('id')
      firstTag.parentNode.append(tag)
    }
    tag.hidden = true
    return tag
  })
  const arrow = document.querySelector('#direction')
  // Render slot zero is always the garage car. Network slots instead
  // alternate blue and orange and stay stable during a whole fixture.
  function setLineup(m) {
    const local = m?.localSlot ?? m?.localTeam ?? 0
    const count = m?.cars.length ?? 1
    roster.length = 0
    for (const tag of labels) tag.hidden = true
    for (let i = 1; i < pool.length; i++) pool[i].update(null, 0)
    let next = 1
    for (let slot = 0; slot < count; slot++) {
      const index = slot === local ? 0 : next++
      const team = slot % 2
      const tag = index ? labels[index - 1] : null
      const driver = pool[index]
      const look = !index
        ? profile
        : (m.looks?.[slot] ??
          (m.duel && count === 2 ? m.rivalLook : null) ?? {
            model: models[slot],
            skin: 'stock',
            color: team ? 0xff5312 : 0x0053ec,
            fx: team ? 'solar' : 'ion',
          })
      driver.dress(look)
      if (tag) {
        const name = m.names?.[slot] ?? (m.duel && count === 2 ? m.rivalName : null) ?? bots[slot]
        tag.textContent = name
        tag.dataset.team = team ? 'orange' : 'blue'
      }
      roster.push({ index, driver, tag, model: look.model, style: look.fx })
    }
    fx.select(roster)
  }
  const placed = []
  function chase(m, dt, ballCam, rear) {
    const b = m.ball.p
    rig.update(m, dt, ballCam, rear, profile.comfortCamera, profile.cameraPace / 100)
    screen.copy(b).project(camera)
    placed.length = 0
    for (let i = 0; i < roster.length; i++) {
      const { tag } = roster[i]
      if (!tag) continue
      const car = m.cars[i]
      tag.hidden = true
      if (!car || car.demoTime || m.phase === 'goal') continue
      label.copy(car.p)
      label.y += 1.33
      label.project(camera)
      if (label.z > 1 || label.z < 0 || Math.abs(label.x) > 1 || Math.abs(label.y) > 1) continue
      const halfWidth = 0.015 + 0.008 * Math.min(12, tag.textContent.length)
      if (screen.z > 0 && screen.z < 1) {
        const radius =
          (BALL * camera.projectionMatrix.elements[5]) / Math.max(BALL, b.distanceTo(camera.position))
        const dx = Math.abs(label.x - screen.x) * camera.aspect
        const top = Math.min(0.91, screen.y + radius + 0.024)
        const overlap = Math.min(radius + halfWidth - dx, label.y - screen.y + radius + 0.065)
        label.y += Math.max(0, top - label.y) * MathUtils.smoothstep(overlap, -0.1, 0)
      }
      // In a tight challenge, avoid covering the ball or stacking names
      // over one another. Keep the highest priority slots stable.
      const collision = placed.some(
        (other) =>
          Math.abs(label.y - other.y) < 0.075 &&
          Math.abs(label.x - other.x) * camera.aspect < other.w + halfWidth,
      )
      if (collision) continue
      const pos = roster[i]
      pos.x = label.x
      pos.y = label.y
      pos.w = halfWidth
      placed.push(pos)
      tag.hidden = false
      tag.style.left = 50 + 50 * label.x + '%'
      tag.style.top = 50 - 50 * label.y + '%'
    }
    arrow.hidden =
      m.phase === 'goal' || (screen.z <= 1 && Math.abs(screen.x) < 0.98 && Math.abs(screen.y) < 0.97)
    if (!arrow.hidden) {
      let dx = screen.x,
        dy = -screen.y
      if (screen.z > 1) {
        dx = -dx
        dy = 1
      }
      const mag = Math.max(Math.abs(dx), Math.abs(dy), 0.01)
      arrow.style.left = 50 + (46 * dx) / mag + '%'
      arrow.style.top = 50 + (42 * dy) / mag + '%'
      arrow.style.transform = 'translate(-50%,-50%) rotate(' + Math.atan2(dy, dx) + 'rad)'
    }
  }
  // Play a goal using the same particles, pitch and net as a match. Keep
  // a separate clock and camera so it never consumes an actual game event.
  const goalCamera = new PerspectiveCamera(50, 1, 0.05, 1900)
  const demo = {
    ball: { p: V(0, 3, -FIELD.z - 1), v: V(), owner: 0 },
    scorer: 0,
    phase: 'goal',
    goalTime: 0,
    events: [],
    cars: [],
  }
  const stand = document.querySelector('#showcase')
  let showingGoal = false
  function demoGoal(active) {
    if (showingGoal || active) fx.reset()
    showingGoal = active
    demo.goalTime = 0
    actors.visible = !active
  }
  // The main menu uses the live stadium, including the individual grass
  // blades, animated stands and the same car and ball as the next match.
  const hub = document.querySelector('#hub')
  const fieldCamera = new PerspectiveCamera(49, 1, 0.04, 1900)
  const up = V(0, 1, 0),
    look = V()
  const parked = car(0)
  parked.p.set(-6, RIDE, -26)
  const lineup = {
    cars: [parked],
    ball: { p: V(), q: new Quaternion(), v: V(), owner: -1 },
    phase: 'ready',
  }
  const forward = V(),
    acrossField = V()
  let atStadium = false
  function fieldPreview(t, dt) {
    if (!atStadium) {
      actors.add(playerGroup)
      fx.reset()
      atStadium = true
    }
    const time = profile.still ? 0 : t
    const bearing = 0.25 + 0.025 * Math.sin(time * 0.26)
    forward.set(Math.sin(bearing), 0, -Math.cos(bearing))
    acrossField.crossVectors(forward, up)
    parked.q.setFromAxisAngle(up, hangar.orientation(time, dt, profile) - bearing)
    const area = stand.getBoundingClientRect(),
      w = innerWidth,
      h = innerHeight
    const span = Math.max((1.53 * h) / area.height, (3.2 * h) / area.width)
    const portrait = area.width > w * 0.8
    const distance = span / (2 * Math.tan((fieldCamera.fov * Math.PI) / 360))
    fieldCamera.setViewOffset(
      w,
      h,
      w * 0.5 - area.left - area.width * 0.428,
      h * 0.5 - area.top - area.height * 0.59,
      w,
      h,
    )
    look.copy(parked.p).setY(0.4)
    fieldCamera.position.copy(look).addScaledVector(forward, -distance)
    fieldCamera.position.y += distance * 0.085
    fieldCamera.lookAt(look)
    lineup.ball.p
      .copy(parked.p)
      .setY(BALL)
      .addScaledVector(forward, portrait ? 6.6 : 5.55)
      .addScaledVector(acrossField, portrait ? 1.94 : 2.52)
    lineup.ball.q.setFromAxisAngle(up, -0.79)
    player.update(parked, time)
    ball(lineup.ball, false, false)
    space(time)
    pickups(match.pads, time)
    lightTurf(fieldCamera, lineup.cars, lineup.ball)
    render(0, fieldCamera)
  }
  function preview(t, dt) {
    locationMode(hub.dataset.page === 'garage' && !showingGoal)
    if (hub.dataset.page !== 'garage' && !showingGoal) return fieldPreview(t, dt)
    atStadium = false
    if (!showingGoal) return hangar.draw(t, dt, render, profile)
    const area = stand.getBoundingClientRect()
    const { innerWidth: w, innerHeight: h } = window
    const span = Math.max((22 * h) / area.height, (36 * h) / area.width)
    goalCamera.setViewOffset(
      w,
      h,
      (w - area.width) * 0.5 - area.left,
      (h - area.height) * 0.5 - area.top,
      w,
      h,
    )
    goalCamera.position.set(0, 6, -FIELD.z + span / (2 * Math.tan((goalCamera.fov * Math.PI) / 360)))
    goalCamera.lookAt(demo.ball.p)
    const scored = demo.goalTime <= 0
    if (scored) {
      demo.goalTime = 2.65
      demo.events.push({ type: 'goal', p: demo.ball.p })
    }
    space(t)
    pickups(match.pads, t)
    lightTurf(goalCamera, match.cars, demo.ball)
    fx(demo, goalCamera, dt, t)
    render(0, goalCamera)
    demo.goalTime -= dt
    demo.events.length = 0
    return scored
  }
  function configure() {
    setLineup()
    resize()
  }
  configure()
  function draw(m, t, dt, ballCam, rear) {
    atStadium = false
    locationMode(false)
    space(t)
    pickups(m.pads, t)
    for (let i = 0; i < roster.length; i++) roster[i].driver.update(m.cars[i], t)
    ball(m.ball, m.phase === 'goal')
    chase(m, dt, ballCam, rear)
    lightTurf(camera, m.cars, m.ball)
    fx(m, camera, dt, t)
    render(MathUtils.smoothstep(rig.speed, 0.77, 1.12), camera)
  }
  return {
    camera,
    draw,
    configure,
    lineup: setLineup,
    drivers: () => roster.map(({ tag, model }) => ({ name: tag?.textContent, model })),
    resize,
    hangar,
    preview,
    demoGoal,
    reset: () => fx.reset(),
  }
}
