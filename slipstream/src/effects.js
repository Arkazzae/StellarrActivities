import { MathUtils, Quaternion } from './math.js'
import { CAR_SCALE, RIDE, boundary } from './field.js'
import { Color, V, ring, basic, glow, plane } from './art.js'
import { afterburner, exhaustColors, trailLines } from './afterburner.js'

const { smoothstep } = MathUtils
const teamColors = [0x2da4ff, 0xff7214]
const up = V(0, 1, 0)
const identity = new Quaternion()
const ground = { height: 0.035, bounce: 0.47, friction: 0.86 }
const shrink = [
  [0, 1],
  [0.65, 0.58],
  [1, 0],
]
const key = (t, hex, light = 3, alpha = 1) => [t, ...new Color(hex).multiplyScalar(light).toArray(), alpha]

function particleKinds() {
  const kinds = [
    {
      name: 'dust',
      capacity: 24,
      maxEmitters: 32,
      life: [0.21, 0.43],
      speed: [1.4, 3.4],
      spread: 0.77,
      drag: 4,
      size: [0.21, 0.44],
      shape: { kind: 'disc', radius: 0.11 },
      sizeOverLife: [
        [0, 0.6],
        [1, 2.2],
      ],
      color: [
        [0, 0.28, 0.37, 0.38, 0.28],
        [0.46, 0.26, 0.32, 0.3, 0.13],
        [1, 0.3, 0.4, 0.47, 0],
      ],
      soft: 0.14,
      blend: 'premultiplied',
    },
    {
      name: 'scrape',
      capacity: 56,
      maxEmitters: 16,
      life: [0.09, 0.24],
      speed: [2, 8],
      spread: 1.15,
      gravity: [0, -6, 0],
      ground,
      size: [0.03, 0.09],
      sizeOverLife: shrink,
      align: 'velocity',
      stretch: 0.023,
      color: [key(0, 0xfff6c0, 5), key(0.52, 0xffae34), key(1, 0xfa470e, 1, 0)],
    },
    {
      name: 'demo',
      capacity: 280,
      maxEmitters: 8,
      life: [0.16, 0.71],
      speed: [1, 13],
      spread: Math.PI / 2,
      gravity: [0, -13, 0],
      ground,
      size: [0.24, 0.63],
      sizeOverLife: shrink,
      color: [key(0, 0xfff5ac, 6), key(0.33, 0xff670c, 4), key(1, 0xff2705, 1, 0)],
    },
  ]
  for (const [i, tint] of [...teamColors, 0xffb948].entries()) {
    kinds.push({
      name: 'impact-' + i,
      capacity: 160,
      maxEmitters: 6,
      life: [0.17, 0.55],
      speed: [3, 10],
      spread: Math.PI,
      gravity: [0, -7, 0],
      ground,
      size: [0.09, 0.25],
      sizeOverLife: shrink,
      color: [key(0, 0xfff8d7, 4), key(0.14, tint), key(1, tint, 2, 0)],
    })
  }
  for (const [style, palette] of Object.entries(exhaustColors)) {
    const solar = style === 'solar'
    const tint = palette[0],
      hot = palette[2]
    const trail = [key(0, hot, 4), key(0.4, tint), key(1, palette[1], 2, 0)]
    kinds.push(
      {
        name: 'jet-' + style,
        capacity: 72,
        maxEmitters: 16,
        life: [0.11, solar ? 0.33 : 0.25],
        direction: [0, 0, 1],
        speed: [5, 12],
        spread: solar ? 0.17 : 0.09,
        gravity: [0, solar ? 2 : 0, 0],
        size: [0.05, solar ? 0.22 : 0.16],
        align: 'velocity',
        stretch: 0.008,
        sizeOverLife: shrink,
        color: trail,
        fog: false,
      },
      {
        name: 'flip-' + style,
        capacity: 12,
        maxEmitters: 16,
        life: [0.11, 0.24],
        speed: [2, 4],
        spread: 0.52,
        gravity: [0, -2, 0],
        size: [0.07, 0.14],
        sizeOverLife: shrink,
        color: trail,
      },
    )
    // Split the goal into two independent flares. Each starts in a
    // different colour so the explosion isn't a single flat tint.
    for (const j of [0, 1]) {
      const stop = (i) => palette[(i + j * 2) % palette.length]
      kinds.push({
        name: 'goal-' + style + j,
        capacity: 540,
        maxEmitters: 1,
        life: [1, 2.7],
        speed: [4, style === 'plasma' ? 25 : 36],
        spread: Math.PI / 2,
        gravity: [0, -11, 0],
        ground,
        size: [0.11, 0.72],
        sizeOverLife: shrink,
        align: 'velocity',
        stretch: 0.013,
        fog: false,
        color: [key(0, stop(2), 5), key(0.22, stop(0), 4), key(0.7, stop(1)), key(1, stop(2), 1, 0)],
      })
    }
  }
  return kinds
}

// A burst takes its pose at render time. Give simultaneous bursts distinct
// handles and reuse those handles next frame. Already flying particles
// keep their original world-space position and velocity in Zorza's rings.
function emitters(scene) {
  scene.particleKinds = particleKinds()
  const pools = new Map(
    scene.particleKinds.map((k) => [k.name, { handles: [], next: 0, max: k.maxEmitters }]),
  )
  let system
  function reset() {
    for (const pool of pools.values()) {
      for (const handle of pool.handles) system.removeEmitter(handle, true)
      pool.handles.length = pool.next = 0
    }
  }
  function begin() {
    if (system !== scene.native?.particles) {
      reset()
      system = scene.native?.particles
    }
    for (const pool of pools.values()) pool.next = 0
  }
  function emit(name, p, count, q = identity) {
    if (!system || !count) return
    const pool = pools.get(name)
    if (pool.next >= pool.max) return
    const handle = (pool.handles[pool.next++] ??= system.addEmitter(name))
    system.setEmitterTransform(handle, p.x, p.y, p.z, q.x, q.y, q.z, q.w)
    system.burst(handle, count)
  }
  return { begin, emit, reset }
}

function ribbon(lines, length, width, tint, opacity, light = true) {
  const history = Array.from({ length }, () => V())
  const color = new Color(tint)
  let life = 0,
    active = false
  function draw(pos, on, hex) {
    if (!life || (!light && on && !active) || history[0].distanceToSquared(pos) > 42) {
      if (!on) return draw.reset()
      for (const v of history) v.copy(pos)
    }
    active = on
    life = on ? length : Math.max(0, life - 1)
    if (!life) return
    if (on && hex != null) color.setHex(hex)
    // Keep the end of a skid on the tyre patch when a car takes off.
    history.unshift(history.pop().copy(light || on ? pos : history[0]))
    for (let i = length - life; i < length; i++) {
      const t = 1 - i / length
      lines.point(
        history[i],
        i === length - life,
        light ? width * t ** 0.8 : width,
        color,
        opacity * t ** 1.5,
        light,
      )
    }
  }
  draw.reset = () => {
    life = 0
  }
  return draw
}

export function effects(scene, pool) {
  const right = V(),
    surface = V(),
    dir = V(),
    source = V(),
    rotation = new Quaternion()
  const slipTime = new Float32Array(pool.length)
  const particles = emitters(scene)
  const { emit } = particles
  const lines = trailLines(scene)
  let currentBall
  const emittersByDriver = pool.map((driver) => afterburner(lines, driver, emit))
  const custom = emittersByDriver[0]
  const exhausts = []

  function dust(p, normal, side, strength, count) {
    dir
      .copy(normal)
      .addScaledVector(right, side * (0.45 + strength))
      .normalize()
    rotation.setFromUnitVectors(up, dir)
    emit('dust', p.addScaledVector(normal, 0.08), count, rotation)
    p.addScaledVector(normal, -0.08)
  }
  const rings = [0, 1, 2].map(() =>
    ring(
      scene,
      basic(0xffffff, { transparent: true, additive: true, depthWrite: false }),
      1,
      0.024,
      0,
      0,
      0,
      80,
    ),
  )
  const burst = glow(scene, 0xffffff, 0, 0, 0, 1, 1, 0)
  // The goal flash lights the turf where its upright sprite meets the ground.
  const reflection = plane(
    scene,
    basic(0xffffff, {
      map: burst.material.map,
      transparent: true,
      depthWrite: false,
      additive: true,
    }),
    1,
    1,
  )
  reflection.rotation.x = -Math.PI / 2
  const ballTail = ribbon(lines, 21, 0.44, 0xffffff, 0.8)
  const trails = Array.from({ length: pool.length }, (_, role) =>
    [1, -1].map((s) => ({
      s,
      jet: ribbon(lines, 13, role ? 0.109 : 0.076, 0xff6315, role ? 0.78 : 0.38),
      streak: ribbon(lines, 18, 0.027, 0xffffff, 0.63),
      skid: ribbon(lines, 42, 0.085, 0x020513, 0.57, false),
    })),
  )
  const ribbons = [ballTail, ...trails.flatMap((pair) => pair.flatMap((t) => [t.jet, t.skid, t.streak]))]
  function reset() {
    currentBall = undefined
    for (const exhaust of emittersByDriver) exhaust.reset()
    particles.reset()
    lines.reset()
    slipTime.fill(0)
    for (const line of ribbons) line.reset()
    for (const ring of rings) ring.visible = false
    reflection.visible = burst.visible = false
  }
  function fx(m, camera, dt, elapsed) {
    if (m.ball !== currentBall) {
      reset()
      currentBall = m.ball
    }
    particles.begin()
    lines.begin(camera)
    for (const exhaust of exhausts) exhaust.begin(dt, elapsed)
    const local = m.localTeam ?? 0
    const goal = m.phase === 'goal'
    const t = 2.65 - m.goalTime
    const goalFx = m.scorer === local ? custom : exhausts[m.scorer]
    const palette = goalFx?.palette
    const tint = palette?.[0] ?? teamColors[m.scorer]
    if (goal) goalFx?.goal(m.ball.p, t)
    for (const event of m.events) {
      const slot = event.slot ?? event.team
      const car = m.cars[slot]
      if (event.type === 'land' || event.type === 'scrape') {
        const strength = smoothstep(event.force, 3, 18)
        const gap = boundary(event.p, surface)
        right.set(1, 0, 0).applyQuaternion(car.q)
        if (event.type === 'land') {
          for (const side of [-1, 1]) {
            for (const axle of [-1.125, 1.14]) {
              source
                .set(side * 0.977, 0, axle)
                .multiplyScalar(CAR_SCALE)
                .applyQuaternion(car.q)
                .add(event.p)
              source.addScaledVector(surface, -boundary(source, surface))
              dust(source, surface, side, strength, 1 + Math.round(2 * strength))
            }
          }
        } else {
          source.copy(event.p).addScaledVector(surface, 0.06 - gap)
          dir.copy(surface).addScaledVector(car.v, 0.09).normalize()
          emit('scrape', source, 3 + Math.round(strength * 8), rotation.setFromUnitVectors(up, dir))
        }
      } else if (event.type === 'flip') {
        const style = exhausts[slot]?.style ?? (event.team ? 'solar' : 'ion')
        dir
          .set(-car.flipAxis.z, 0, -car.flipAxis.x)
          .applyQuaternion(car.q)
          .addScaledVector(car.v, 0.043)
          .normalize()
        if (dir.lengthSq() < 0.01) dir.copy(up)
        rotation.setFromUnitVectors(up, dir)
        for (const side of [-1, 1]) {
          source
            .copy(car.flipAxis)
            .multiplyScalar(0.39 * side)
            .applyQuaternion(car.q)
            .add(event.p)
          emit('flip-' + style, source, 7, rotation)
        }
      } else if (event.type === 'goal') {
        const style = goalFx?.style ?? (m.scorer ? 'solar' : 'ion')
        dir.set(0, style === 'solar' ? 0.66 : 0, -Math.sign(event.p.z)).normalize()
        rotation.setFromUnitVectors(up, dir)
        emit('goal-' + style + 0, event.p, 530, rotation)
        emit('goal-' + style + 1, event.p, 530, rotation)
      } else if (event.type === 'demo') {
        emit('demo', event.p, 270)
      } else if (event.type === 'respawn' || event.type === 'hit') {
        emit('impact-' + event.team, event.p, 60)
      } else {
        const count = { bump: 36, bounce: 13, jump: 10, pad: 18 }[event.type]
        if (count) emit('impact-2', event.p, count)
      }
    }
    rings.forEach((r, i) => {
      r.visible = goal && t < 0.84 && goalFx?.style !== 'solar'
      if (!r.visible) return
      r.position.copy(m.ball.p)
      r.material.color.setHex(palette?.[i] ?? tint)
      if (goalFx?.style === 'plasma') {
        r.rotation.set(i * 1.05 + t * 3, i * 2.1 - t * 2, t)
        r.scale.setScalar(1 + 10 * Math.sin(t * 3.2))
      } else if (goalFx?.style === 'prism') {
        r.rotation.set(0, 0, i + t * 2)
        r.scale.set(1 + 18 * t + i, 1 + 10 * t + i, 1 + 18 * t)
      } else {
        r.rotation.set(i * 0.44, i * (goalFx ? 0.56 : 0.78), 0)
        r.scale.setScalar(1 + 18 * t + i * 1.6)
      }
      r.material.opacity = Math.max(0, 1 - t * 1.2)
    })
    burst.visible = goal && t < 1.14
    reflection.visible = burst.visible && !!goalFx
    if (reflection.visible) {
      reflection.position.set(m.ball.p.x, 0.036, m.ball.p.z - Math.sign(m.ball.p.z) * 1.4)
      reflection.scale.setScalar(30 + t * 40)
      reflection.material.color.setHex(tint)
      reflection.material.opacity = 0.66 * (1 - smoothstep(t, 0.08, 1.14))
    }
    if (burst.visible) {
      burst.position.copy(m.ball.p)
      burst.material.color.setHex(tint)
      burst.scale.setScalar(48 + t * 59)
      burst.material.opacity = Math.max(0, 1.18 - 1.04 * t)
    }
    const ball = m.ball
    ballTail(ball.p, !goal && ball.v.length() > 14 && ball.owner !== -1, teamColors[ball.owner])
    for (const [i, car] of m.cars.entries()) {
      const boosting = car.boosting && !car.demoTime
      const exhaust = exhausts[i]
      if (boosting) exhaust?.boost(car, dt)
      right.set(1, 0, 0).applyQuaternion(car.q)
      const slip = Math.abs(right.dot(car.v))
      const sliding = car.onGround && car.v.lengthSq() > 36 && slip > (car.slide ? 1.25 : 5)
      const intensity = smoothstep(slip, 1, 13)
      slipTime[i] = sliding ? slipTime[i] + dt * (9 + 20 * intensity) : 0
      const emitDust = slipTime[i] >= 1
      if (emitDust) slipTime[i] %= 1
      for (const { s, jet, skid, streak } of trails[i]) {
        const nozzle = s > 0 ? 1 : 0
        if (exhaust && boosting) source.copy(exhaust.nozzle[nozzle])
        else
          source
            .set(s * 0.568, -0.31, 2)
            .multiplyScalar(CAR_SCALE)
            .applyQuaternion(car.q)
            .add(car.p)
        jet(source, boosting, exhaust?.tail[nozzle] ?? 0xff6315)
        if (!exhaust && boosting) emit('jet-solar', source, Math.ceil(Math.min(dt, 0.05) * 155), car.q)
        source
          .set(s * 1.02, -0.26, 1.53)
          .multiplyScalar(CAR_SCALE)
          .applyQuaternion(car.q)
          .add(car.p)
        streak(
          source,
          car.supersonic,
          exhaust ? (boosting ? exhaust.tail[nozzle] : exhaust.palette[0]) : teamColors[car.team],
        )
        source
          .set(s * 0.95, -0.616, 1.1)
          .multiplyScalar(CAR_SCALE)
          .applyQuaternion(car.q)
          .add(car.p)
        if (sliding) {
          const gap = boundary(source, surface)
          source.addScaledVector(surface, RIDE * 0.06 - gap)
          if (emitDust) dust(source, surface, s, intensity, 1)
        }
        skid(source, sliding)
      }
    }
    lines.end()
  }

  fx.select = (roster) => {
    exhausts.length = 0
    for (const { index, style } of roster) {
      const exhaust = emittersByDriver[index]
      exhaust.select(style)
      exhausts.push(exhaust)
    }
    reset()
  }
  fx.reset = reset
  // The garage does not advance physics, process match events, or assume a floor.
  fx.preview = (car, camera, dt, elapsed) => {
    if (currentBall) reset()
    particles.begin()
    lines.begin(camera)
    custom.begin(dt, elapsed)
    if (car && car.boosting !== false) custom.boost(car, dt)
    lines.end()
  }
  reset()
  return fx
}
