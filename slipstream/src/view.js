import * as T from 'three'
import { V } from './art.js'
import { makeHangar } from './hangar.js'
import { ChaseRig } from './camera.js'
import { BALL, CAR_SCALE, FIELD, RIDE } from './game.js'
import { car } from './drive.js'
import { lighting } from './light.js'
import { effects } from './effects.js'
import { arena } from './arena.js'
import { cosmos } from './space.js'
import { pads, pitch } from './pitch.js'
import { vehicle } from './models.js'
import { gameBall } from './ball-model.js'

const screen = V(),
  label = V()
export async function makeView(canvas, match, profile) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(63, 1, 0.045, 1900)
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(
      Math.min(
        profile.lowPower ? 1 : 1.7,
        devicePixelRatio,
        Math.sqrt((profile.lowPower ? 1150000 : 2950000) / (innerWidth * innerHeight)),
      ),
    )
    renderer.setSize(innerWidth, innerHeight, false)
  }
  window.addEventListener('resize', resize)
  resize()
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  scene.add(new T.HemisphereLight(0xe4eeff, 0x536083, 1.18))
  const key = new T.DirectionalLight(0xffebd5, 3.05)
  const lightArm = V(-37, 44, -26)
  key.position.copy(lightArm)
  key.castShadow = true
  // Track the action with a high-resolution shadow volume. Quantization
  // prevents the shadow edges from swimming as the car moves.
  const extent = 34
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, {
    left: -extent,
    right: extent,
    bottom: -extent,
    top: extent,
    near: 1,
    far: 132,
  })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.radius = 2.2
  key.shadow.normalBias = 0.012
  key.shadow.bias = -0.00013
  scene.add(key, key.target)
  const blue = new T.DirectionalLight(0x9acaff, 1.56)
  blue.position.set(16, 23, 35)
  scene.add(blue)
  const edge = new T.DirectionalLight(0xc5efff, 1.17)
  edge.position.set(35, 12, -18)
  scene.add(edge)
  const tex = await new T.TextureLoader().loadAsync('./solstice.png')
  const space = cosmos(scene, tex)
  scene.fog = new T.FogExp2(0x415b9a, 0.00318)
  const lightTurf = pitch(scene, match.pads)
  arena(scene)
  const lightProbe = new T.WebGLCubeRenderTarget(256, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const probe = new T.CubeCamera(0.1, 1850, lightProbe)
  probe.position.set(0, 2, 7)
  space(0)
  probe.update(renderer, scene)
  scene.environment = lightProbe.texture
  scene.environmentIntensity = 1.38
  const pickups = pads(scene, match.pads)
  const actors = new T.Group()
  scene.add(actors)
  const playerGroup = new T.Group()
  // The garage and afterburners hold these handles across model swaps.
  // Only rebuild the geometry if the body or factory trim has changed.
  function driver(parent) {
    let car, body, team
    return {
      dress(id, look) {
        if (car && team === id && body === look?.model) {
          if (look) car.customize(look)
          return
        }
        car?.dispose()
        car = vehicle(parent, id, look)
        body = look?.model
        team = id
        car.root.scale.setScalar(CAR_SCALE)
        car.root.traverse(setupMesh)
      },
      update: (c, t) => car.update(c, t),
      get jets() {
        return car.jets
      },
    }
  }
  const player = driver(playerGroup)
  const rival = driver(actors)
  const ball = gameBall(actors)
  function setupMesh(obj) {
    if (obj.isMesh && obj.material.isMeshStandardMaterial) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  }
  actors.traverse(setupMesh)
  const focus = V(),
    basis = V(),
    lightForward = lightArm.clone().normalize()
  const across = V()
    .crossVectors(V(0, 1, 0), lightForward)
    .normalize()
  const along = V().crossVectors(lightForward, across)
  function shadowFocus(m) {
    const player = m.cars[m.localTeam ?? 0]
    const texel = (2 * extent) / key.shadow.mapSize.width
    if (m.phase === 'replay' || m.phase === 'goal') focus.copy(m.ball.p)
    else focus.copy(player.p).add(basis.subVectors(m.ball.p, player.p).multiplyScalar(0.5).clampLength(0, 16))
    for (const direction of [across, along]) {
      const raw = direction.dot(focus)
      focus.addScaledVector(direction, Math.round(raw / texel) * texel - raw)
    }
    key.target.position.copy(focus)
    key.position.copy(focus).add(lightArm)
  }
  const hangar = makeHangar(tex, scene.environment, playerGroup, player, renderer)
  const fx = effects(scene, player, rival),
    render = lighting(renderer, scene, camera, profile)
  const rig = new ChaseRig(camera)
  const tag = document.querySelector('#tag')
  const botName = tag.textContent
  const arrow = document.querySelector('#direction')
  let local = 0,
    rivalLook
  function dress() {
    player.dress(local, profile)
    rival.dress(1 - local, rivalLook)
    fx.select(profile.fx, rivalLook?.fx)
  }
  function setDuel(team = 0, rivalName = botName, look) {
    local = team
    rivalLook = look
    tag.hidden = true
    tag.textContent = rivalName
    tag.dataset.team = local ? 'blue' : 'orange'
    dress()
    fx.reset()
  }
  function chase(m, dt, ballCam, rear, opponent) {
    const b = m.ball.p
    rig.update(m, dt, ballCam, rear)
    screen.copy(b).project(camera)
    if (opponent && !opponent.demoTime) {
      label.copy(opponent.p)
      label.y += 1.33
      label.project(camera)
      tag.hidden = label.z > 1 || label.z < 0 || m.phase === 'goal'
      // Both players line up behind the ball at kickoff. Lift the name
      // slightly if it would otherwise obscure the approaching sphere.
      if (!tag.hidden && screen.z > 0 && screen.z < 1) {
        const radius =
          (BALL * camera.projectionMatrix.elements[5]) / Math.max(BALL, b.distanceTo(camera.position))
        const dx = Math.abs(label.x - screen.x) * camera.aspect
        const halfWidth = 0.015 + 0.008 * tag.textContent.length
        const top = Math.min(0.91, screen.y + radius + 0.024)
        const overlap = Math.min(radius + halfWidth - dx, label.y - screen.y + radius + 0.065)
        label.y += Math.max(0, top - label.y) * T.MathUtils.smoothstep(overlap, -0.1, 0)
      }
      tag.style.left = 50 + 50 * label.x + '%'
      tag.style.top = 50 - 50 * label.y + '%'
    } else tag.hidden = true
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
  const goalCamera = new T.PerspectiveCamera(50, 1, 0.05, 1900)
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
  const fieldCamera = new T.PerspectiveCamera(49, 1, 0.04, 1900)
  const up = V(0, 1, 0),
    look = V()
  const parked = car(0)
  parked.p.set(-6, RIDE, -26)
  const lineup = {
    cars: [parked],
    ball: { p: V(), q: new T.Quaternion(), v: V(), owner: -1 },
    phase: 'ready',
  }
  const forward = V(),
    acrossField = V()
  let atStadium = false
  function fieldPreview(t, dt) {
    if (!atStadium) {
      actors.add(playerGroup)
      rival.update(null, t)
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
    shadowFocus(lineup)
    pickups(match.pads, time)
    lightTurf(fieldCamera, lineup.cars, lineup.ball)
    render(0, scene, fieldCamera)
  }
  function preview(t, dt) {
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
    shadowFocus(demo)
    pickups(match.pads, t)
    lightTurf(goalCamera, match.cars, demo.ball)
    fx(demo, goalCamera, dt, t)
    render(0, scene, goalCamera)
    demo.goalTime -= dt
    demo.events.length = 0
    return scored
  }
  function configure() {
    dress()
    hangar.select(profile.fx)
    renderer.shadowMap.enabled = !profile.lowPower
    resize()
  }
  configure()
  const visibleCars = []
  function draw(m, t, dt, ballCam, rear) {
    atStadium = false
    if (playerGroup.parent !== actors) {
      actors.add(playerGroup)
      fx.reset()
    }
    space(t)
    shadowFocus(m)
    pickups(m.pads, t)
    // Physics and events are team-indexed. Only the turf shader wants
    // the car carrying the camera first, for headlights and exhaust glow.
    const team = m.localTeam ?? 0
    visibleCars[0] = m.cars[team]
    visibleCars[1] = m.cars[1 - team]
    player.update(visibleCars[0], t)
    rival.update(visibleCars[1], t)
    ball(m.ball, m.phase === 'goal')
    chase(m, dt, ballCam, rear, visibleCars[1])
    lightTurf(camera, visibleCars, m.ball)
    fx(m, camera, dt, t)
    render(T.MathUtils.smoothstep(rig.speed, 0.77, 1.12))
  }
  return {
    camera,
    draw,
    configure,
    setDuel,
    hangar,
    preview,
    demoGoal,
    reset: () => fx.reset(),
  }
}
