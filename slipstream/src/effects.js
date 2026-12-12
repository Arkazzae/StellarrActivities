import * as T from 'three'
import { CAR_SCALE, RIDE, boundary } from './game.js'
import { V, ring, basic, glow, plane } from './art.js'
import { afterburner } from './afterburner.js'

const { randFloatSpread: spread } = T.MathUtils
const teamColors = [0x2da4ff, 0xff7214]
const axis = V(),
  toCamera = V(),
  edge = V(),
  location = V(),
  dir = V()
function ribbon(scene, length, width, color, opacity, add = true) {
  const geo = new T.BufferGeometry()
  const vertices = new Float32Array(length * 6)
  const colors = [],
    index = []
  for (let i = 0; i < length; i++) {
    const alpha = opacity * (1 - i / length) ** 1.5
    colors.push(1, 1, 1, alpha, 1, 1, 1, alpha)
    if (!i) continue
    const j = i * 2
    index.push(j - 2, j - 1, j, j - 1, j + 1, j)
  }
  geo.setAttribute('position', new T.BufferAttribute(vertices, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  geo.setIndex(index)
  const mesh = new T.Mesh(
    geo,
    basic(color, {
      vertexColors: true,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      blending: add ? T.AdditiveBlending : T.NormalBlending,
    }),
  )
  mesh.frustumCulled = false
  scene.add(mesh)
  const history = Array.from({ length }, () => V())
  let life = 0,
    active = false
  const draw = (pos, on, cam, col) => {
    if (!life || (!add && on && !active) || history[0].distanceToSquared(pos) > 42) {
      for (const v of history) v.copy(pos)
    }
    active = on
    life = on ? length : Math.max(0, life - 1)
    mesh.visible = life > 0
    if (!life) return
    if (col) mesh.material.color.setHex(col)
    // A skid ends at the tyre contact, even if the car takes off.
    history.unshift(history.pop().copy(add || on ? pos : history[0]))
    for (let i = 0; i < length; i++) {
      const p = history[i]
      axis.subVectors(history[Math.max(0, i - 1)], history[Math.min(i + 1, length - 1)])
      if (add) toCamera.subVectors(p, cam.position)
      else boundary(p, toCamera)
      edge
        .crossVectors(axis, toCamera)
        .normalize()
        .multiplyScalar(width * (add ? (1 - i / length) ** 0.8 : 1) * (i >= length - life ? 1 : 0))
      // Taper the near end when the camera swings through a trail.
      if (add) {
        const fade = T.MathUtils.smoothstep(toCamera.length(), 1.15, 3.65)
        edge.multiplyScalar(fade)
        const alpha = colors[i * 8 + 3] * fade
        geo.attributes.color.setW(i * 2, alpha)
        geo.attributes.color.setW(i * 2 + 1, alpha)
      }
      location
        .copy(p)
        .add(edge)
        .toArray(vertices, i * 6)
      location
        .copy(p)
        .sub(edge)
        .toArray(vertices, i * 6 + 3)
    }
    geo.attributes.position.needsUpdate = true
    if (add) geo.attributes.color.needsUpdate = true
  }
  draw.reset = () => {
    life = 0
    mesh.visible = false
  }
  return draw
}

// Short-lived puffs stay where the tyres hit. Normal blending gives a
// translucent, dusty edge independent from the additive boost sparks.
function tyreDust(scene) {
  const capacity = 96
  const pool = Array.from({ length: capacity }, () => ({ p: V(), v: V(), age: 1, life: 0 }))
  let next = 0
  const geo = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(3 * capacity), 3)
  const shape = new T.BufferAttribute(new Float32Array(2 * capacity), 2)
  geo.setAttribute('position', position)
  geo.setAttribute('shape', shape)
  const dust = new T.Points(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { pixels: { value: 1 } },
      vertexShader: `
      attribute vec2 shape;
      uniform float pixels;
      varying float opacity;
      void main(){
        vec4 v = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * v;
        opacity = shape.y * smoothstep(1.35,3.8,-v.z);
        gl_PointSize = clamp(shape.x * pixels / max(.05,-v.z), 1., 110.);
      }`,
      fragmentShader: `
      varying float opacity;
      void main(){
        vec2 uv = gl_PointCoord * 2. - 1.;
        float edge = max(0.,1. - dot(uv,uv));
        gl_FragColor = vec4(.46,.51,.5, opacity * edge * edge);
      }`,
    }),
  )
  dust.frustumCulled = false
  scene.add(dust)
  const surface = V()
  return {
    reset() {
      dust.visible = false
      for (const a of pool) a.life = 0
    },
    emit(p, normal, outward, intensity) {
      const a = pool[next++ % capacity]
      a.p.copy(p).addScaledVector(normal, 0.08)
      a.v
        .randomDirection()
        .projectOnPlane(normal)
        .multiplyScalar(1.2)
        .addScaledVector(outward, 0.45 + 1.65 * intensity)
        .addScaledVector(normal, 0.65 + Math.random() * 0.85)
      a.life = 0.19 + Math.random() * 0.15 + 0.1 * intensity
      a.age = 0
      a.strength = 0.07 + intensity * 0.18
    },
    update(dt, pixels) {
      let count = 0
      for (const a of pool) {
        a.age += dt
        if (a.age >= a.life) continue
        a.p.addScaledVector(a.v, dt)
        a.v.multiplyScalar(Math.exp(-4 * dt))
        const size = 0.15 + a.age * 1.1
        const gap = boundary(a.p, surface)
        if (gap < size * 0.5) a.p.addScaledVector(surface, size * 0.5 - gap)
        position.setXYZ(count, a.p.x, a.p.y, a.p.z)
        shape.setXY(count++, size, a.strength * (1 - a.age / a.life) ** 1.5)
      }
      dust.visible = count > 0
      if (!count) return
      geo.setDrawRange(0, count)
      position.needsUpdate = shape.needsUpdate = true
      dust.material.uniforms.pixels.value = pixels
    },
  }
}

export function effects(scene, playerModel, rivalModel) {
  const dust = tyreDust(scene)
  const right = V(),
    surface = V(),
    debris = V(),
    source = V()
  const slipTime = [0, 0]
  const cap = 1700
  const p = new Float32Array(cap * 3),
    color = new Float32Array(cap * 3),
    scale = new Float32Array(cap)
  const particles = Array.from({ length: cap }, () => ({ pos: V(), vel: V(), life: 0, color: new T.Color() }))
  let next = 0
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(p, 3))
  geo.setAttribute('color', new T.BufferAttribute(color, 3))
  geo.setAttribute('size', new T.BufferAttribute(scale, 1))
  const sparks = new T.Points(
    geo,
    new T.ShaderMaterial({
      uniforms: { pixels: { value: 1 } },
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader: `
      attribute float size;
      attribute vec3 color;
      uniform float pixels;
      varying vec3 c;
      void main(){
        vec4 v=modelViewMatrix*vec4(position,1.);
        float fade=smoothstep(.86,4.,-v.z);
        c=color*fade;
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(size*pixels*fade/max(.01,-v.z),0.,110.);
        if(size<=0.)gl_Position=vec4(3.,3.,3.,1.);
      }`,
      fragmentShader: `
      varying vec3 c;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(c,clamp(1.-r,0.,1.)*(1.-smoothstep(.0,1.,r)));
      }`,
    }),
  )
  sparks.frustumCulled = false
  scene.add(sparks)
  let currentBall
  const custom = afterburner(scene, playerModel, particle)
  // Keep the second batch across duels. Single-player and the hangar
  // don't allocate it, and both drivers share the same pool of sparks.
  let rivalBatch, rival
  function particle(pos, vel, tint, life, size, g = 6) {
    const i = next++ % cap,
      a = particles[i]
    a.pos.copy(pos)
    a.vel.copy(vel)
    a.life = a.ttl = life
    a.width = size
    a.gravity = g
    a.color.setHex(tint).multiplyScalar(2.5)
  }
  const rings = [0, 1, 2].map(() =>
    ring(
      scene,
      basic(0xffffff, { transparent: true, blending: T.AdditiveBlending, depthWrite: false }),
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
      blending: T.AdditiveBlending,
    }),
    1,
    1,
  )
  reflection.rotation.x = -Math.PI / 2
  const ballTail = ribbon(scene, 21, 0.44, 0xffffff, 0.8)
  const trails = Array.from({ length: 2 }, (_, role) =>
    [1, -1].map((s) => ({
      s,
      jet: ribbon(scene, 13, role ? 0.109 : 0.076, 0xff6315, role ? 0.78 : 0.38),
      streak: ribbon(scene, 18, 0.027, 0xffffff, 0.63),
      skid: ribbon(scene, 42, 0.085, 0x020513, 0.57, false),
    })),
  )
  const lines = [ballTail, ...trails.flatMap((pair) => pair.flatMap((t) => [t.jet, t.skid, t.streak]))]
  const attributes = Object.values(geo.attributes)
  for (const a of attributes) a.setUsage(T.DynamicDrawUsage)
  function reset() {
    currentBall = undefined
    custom.reset()
    rivalBatch?.reset()
    dust.reset()
    slipTime.fill(0)
    for (const a of particles) a.life = 0
    for (const line of lines) line.reset()
    for (const ring of rings) ring.visible = false
    reflection.visible = burst.visible = sparks.visible = false
  }
  function fx(m, camera, dt, elapsed) {
    if (m.ball !== currentBall) {
      reset()
      currentBall = m.ball
    }
    custom.begin(camera, dt, elapsed)
    rival?.begin(camera, dt, elapsed)
    const local = m.localTeam ?? 0
    const goal = m.phase === 'goal'
    const t = 2.65 - m.goalTime
    const goalFx = m.scorer === local ? custom : rival
    const palette = goalFx?.palette
    const tint = palette?.[0] ?? teamColors[m.scorer]
    if (goal) goalFx?.goal(m.ball.p, t)
    for (const event of m.events) {
      const car = m.cars[event.team]
      if (event.type === 'land' || event.type === 'scrape') {
        const strength = T.MathUtils.smoothstep(event.force, 3, 18)
        const gap = boundary(event.p, surface)
        right.set(1, 0, 0).applyQuaternion(car.q)
        if (event.type === 'land') {
          for (const side of [-1, 1]) {
            debris.copy(right).multiplyScalar(side)
            for (let j = 0; j < 1 + Math.round(4 * strength); j++) {
              source
                .set(side * 0.977, 0, j % 2 ? -1.125 : 1.14)
                .multiplyScalar(CAR_SCALE)
                .applyQuaternion(car.q)
                .add(event.p)
                .addScaledVector(surface, -gap)
              dust.emit(source, surface, debris, strength)
            }
          }
        } else {
          source.copy(event.p).addScaledVector(surface, 0.06 - gap)
          for (let j = 0; j < 3 + strength * 8; j++) {
            dir
              .randomDirection()
              .projectOnPlane(surface)
              .multiplyScalar(3)
              .addScaledVector(car.v, 0.31)
              .addScaledVector(surface, 1.1 + Math.random() * 1.7)
            particle(source, dir, 0xffbb60, 0.1 + Math.random() * 0.12, 0.07 + strength * 0.06, 5)
          }
        }
        continue
      }
      if (event.type === 'flip') {
        // The small paired bursts follow the dodge plane, then trail in world space.
        const colors = (event.team === local ? custom : rival)?.palette
        for (const side of [-1, 1]) {
          source
            .copy(car.flipAxis)
            .multiplyScalar(0.39 * side)
            .applyQuaternion(car.q)
            .add(event.p)
          for (let j = 0; j < 7; j++) {
            dir
              .set(spread(2) - car.flipAxis.z * 3, spread(2.4), spread(2) - car.flipAxis.x * 3)
              .applyQuaternion(car.q)
              .addScaledVector(car.v, 0.13)
            particle(
              source,
              dir,
              j % 3 ? (colors ? colors[j % colors.length] : teamColors[event.team]) : 0xe9f8ff,
              0.11 + Math.random() * 0.13,
              0.09,
              2,
            )
          }
        }
        continue
      }
      if (event.type === 'demo' || event.type === 'respawn') {
        const demo = event.type === 'demo'
        for (let j = 0; j < (demo ? 270 : 60); j++) {
          dir.randomDirection().multiplyScalar((demo ? 12 : 4) * Math.random() + 1)
          dir.y = Math.abs(dir.y)
          const tint = demo ? (j % 4 ? 0xff5b0c : 0xffed9b) : teamColors[event.team]
          particle(event.p, dir, tint, 0.16 + 0.55 * Math.random(), demo ? 0.38 : 0.15, 13)
        }
        continue
      }
      const big = event.type === 'goal'
      const count = big ? 1060 : { hit: 60, bump: 36, bounce: 13, jump: 10, pad: 18 }[event.type] || 0
      for (let j = 0; j < count; j++) {
        dir.randomDirection().multiplyScalar(big ? Math.random() * 31 + 5 : Math.random() * 7 + 3)
        if (big) {
          dir.z = Math.abs(dir.z) * -Math.sign(event.p.z)
          if (goalFx?.style === 'solar') dir.y = Math.abs(dir.y) * 0.81
          if (goalFx?.style === 'plasma') dir.multiplyScalar(0.7)
          if (goalFx?.style === 'prism') dir.z *= 0.62
        }
        let col = event.type === 'hit' ? teamColors[event.team] : 0xffb948
        if (big) col = palette ? palette[j % palette.length] : tint
        if (j % 6 === 0) col = 0xffffef
        particle(
          event.p,
          dir,
          col,
          big ? 1 + Math.random() * 1.7 : 0.17 + Math.random() * 0.38,
          big ? 0.11 + Math.random() * 0.61 : 0.17,
          big ? 11 : 7,
        )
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
      reflection.material.opacity = 0.66 * (1 - T.MathUtils.smoothstep(t, 0.08, 1.14))
    }
    if (burst.visible) {
      burst.position.copy(m.ball.p)
      burst.material.color.setHex(tint)
      burst.scale.setScalar(48 + t * 59)
      burst.material.opacity = Math.max(0, 1.18 - 1.04 * t)
    }
    const ball = m.ball
    ballTail(ball.p, !goal && ball.v.length() > 14 && ball.owner !== -1, camera, teamColors[ball.owner])
    for (const [i, car] of m.cars.entries()) {
      const boosting = car.boosting && !car.demoTime
      const exhaust = i === local ? custom : rival
      if (boosting) exhaust?.boost(car, dt)
      right.set(1, 0, 0).applyQuaternion(car.q)
      const slip = Math.abs(right.dot(car.v))
      const sliding = car.onGround && car.v.lengthSq() > 36 && slip > (car.slide ? 1.25 : 5)
      const intensity = T.MathUtils.smoothstep(slip, 1, 13)
      slipTime[i] = sliding ? slipTime[i] + dt * (9 + 20 * intensity) : 0
      const emitDust = slipTime[i] >= 1
      if (emitDust) slipTime[i] %= 1
      for (const { s, jet, skid, streak } of trails[i === local ? 0 : 1]) {
        const nozzle = s > 0 ? 1 : 0
        if (exhaust && boosting) source.copy(exhaust.nozzle[nozzle])
        else
          source
            .set(s * 0.568, -0.31, 2)
            .multiplyScalar(CAR_SCALE)
            .applyQuaternion(car.q)
            .add(car.p)
        jet(source, boosting, camera, exhaust?.tail[nozzle] ?? 0xff6315)
        if (!exhaust && boosting)
          for (let j = 0; j < Math.ceil(dt * 180); j++) {
            dir.set(spread(2.8), spread(2.8), 5 + Math.random() * 9).applyQuaternion(car.q)
            particle(
              source,
              dir,
              j % 2 ? 0xff8024 : 0xffe571,
              0.14 + Math.random() * 0.16,
              Math.random() * 0.18 + 0.052,
              0,
            )
          }
        source
          .set(s * 1.02, -0.26, 1.53)
          .multiplyScalar(CAR_SCALE)
          .applyQuaternion(car.q)
          .add(car.p)
        streak(
          source,
          car.supersonic,
          camera,
          exhaust ? (boosting ? exhaust.tail[nozzle] : exhaust.palette[0]) : teamColors[i],
        )
        source
          .set(s * 0.95, -0.616, 1.1)
          .multiplyScalar(CAR_SCALE)
          .applyQuaternion(car.q)
          .add(car.p)
        if (sliding) {
          const gap = boundary(source, surface)
          source.addScaledVector(surface, RIDE * 0.06 - gap)
          if (emitDust) dust.emit(source, surface, debris.copy(right).multiplyScalar(s), intensity)
        }
        skid(source, sliding, camera)
      }
    }
    custom.end()
    rival?.end()
    updateParticles(dt, true)
  }
  function updateParticles(dt, play) {
    let count = 0
    for (const a of particles) {
      if (a.life <= 0) continue
      a.life -= dt
      if (a.life <= 0) continue
      a.pos.addScaledVector(a.vel, dt)
      if (play && a.pos.y < 0) {
        a.pos.y = 0.04
        a.vel.y = Math.abs(a.vel.y) * 0.47
      }
      a.vel.y -= a.gravity * dt
      a.pos.toArray(p, count * 3)
      a.color.toArray(color, count * 3)
      scale[count++] = a.width * (a.life / a.ttl) ** 0.56
    }
    const pixels = innerHeight * Math.min(devicePixelRatio, 1.7)
    if (play) dust.update(dt, pixels)
    sparks.visible = count > 0
    if (!count) return
    sparks.material.uniforms.pixels.value = pixels
    geo.setDrawRange(0, count)
    for (const a of attributes) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, count * a.itemSize)
      a.needsUpdate = true
    }
  }

  fx.select = (id, otherId) => {
    if (custom.style === id && rival?.style === otherId) return
    custom.select(id)
    if (otherId) {
      rivalBatch ??= afterburner(scene, rivalModel, particle)
      rival = rivalBatch
      rival.select(otherId)
    } else rival = undefined
    reset()
  }
  fx.reset = reset
  // The garage does not advance physics, process match events, or assume a floor.
  fx.preview = (car, camera, dt, elapsed) => {
    if (currentBall) reset()
    custom.begin(camera, dt, elapsed)
    if (car && car.boosting !== false) custom.boost(car, dt)
    custom.end()
    updateParticles(dt, false)
  }
  reset()
  return fx
}
