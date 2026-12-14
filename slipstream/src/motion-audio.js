import { MathUtils, Vector3 } from './math.js'
import { BALL, MAX_SPEED } from './field.js'
import { makeEngine } from './engine-audio.js'
import { gain } from './sound-kit.js'

const { smoothstep, clamp } = MathUtils

// Jet core, exhaust hiss, turbine and pulse rate. The on/off transients
// use the same tuning as the continuous exhaust.
const jets = {
  ion: [225, 1480, 382, 4.2],
  solar: [132, 720, 87, 11],
  prism: [342, 2350, 587, 6],
  plasma: [175, 1090, 172, 8],
}

function makeThruster(kit, dest, sfx) {
  const { line, cue } = kit
  const body = kit.pair(dest, 200, 0.61),
    exhaust = kit.pair(dest, 1500, 0.86)
  const turbine = line(dest, 340, 'triangle'),
    overtone = line(dest, 550, 'sine')
  let previous = '',
    start = 0,
    release = 0
  // The generated thruster bed replaces the synthesized exhaust layers once
  // its buffer arrives; the style and release punctuation stays either way.
  let bed, bedLevel
  function ensureBed() {
    const buffer = bed ? null : sfx?.buffer('thruster')
    if (!buffer) return
    bedLevel = gain(dest, 0)
    bed = dest.context.createBufferSource()
    bed.buffer = buffer
    bed.loop = true
    bed.connect(bedLevel)
    bed.start()
  }
  return (style, speed, silent = false) => {
    if (!style && !previous) return
    const t = dest.context.currentTime
    const [low, high, hz, pulse] = jets[style || previous]
    if (style && style !== previous) {
      start = t
      const { tone, hiss, knock } = cue(dest, t < release ? 0.55 : 1)
      tone(101, 48, 0.29, 0.27)
      knock(1260, 498, 0.075, 0.9)
      hiss(high * 1.75, 376, 0.27, 0.39, 0.018)
      tone(hz * 0.45, hz * 1.13, 0.32, 0.059)
    }
    if (!style && !silent && t - start > 0.16) {
      release = t + 0.15
      const { hiss, edge } = cue(dest)
      hiss(high * 1.5, 245, 0.39, 0.21)
      edge(hz, hz * 0.32, 0.36, 0.05)
    }
    previous = style
    ensureBed()
    if (bed) {
      bedLevel.gain.setTargetAtTime(style ? 0.5 : 0, t, style ? 0.06 : 0.09)
      bed.playbackRate.setTargetAtTime(0.88 + 0.24 * speed, t, 0.05)
      return
    }
    const phase = (t - start) * pulse * Math.PI * 2
    const flutter = Math.sin(phase)
    const power = style
      ? (1 + (style === 'plasma' ? 0.37 : 0.11) * flutter) * (1 - 0.22 * smoothstep(t - start, 0.25, 1.35))
      : 0
    const pitch = 0.88 + 0.28 * speed + 0.012 * Math.sin(0.31 * phase)
    body((style === 'solar' ? 0.78 : 0.48) * power, low * pitch, 0.026)
    exhaust(0.11 * power, high * (pitch + flutter * 0.16), 0.022, 0.1 * flutter)
    turbine((hz < 200 ? 0.072 : 0.028) * power, hz * pitch, 0.051)
    overtone((style === 'prism' ? 0.024 : 0.009) * power, hz * pitch * 1.5, 0.049)
  }
}

export function makeMotion(kit, engine, effects, impacts, sfx) {
  const { line, cue } = kit
  const side = new Vector3(),
    forward = new Vector3(),
    offset = new Vector3(),
    relative = new Vector3()
  const ctx = effects.context
  const road = kit.pair(effects, 370, 0.86),
    wind = kit.pair(effects, 920, 0.74)
  const skid = kit.pair(effects, 1450, 0.64),
    rubber = line(effects, 940, 'noise', 25),
    squeal = line(effects, 1230, 'noise', 39)
  const boost = makeThruster(kit, effects, sfx)
  let fast = false,
    nextBoom = 0

  function spatial(dest) {
    const node = ctx.createStereoPanner()
    node.connect(dest)
    return node
  }
  const opponent = spatial(engine),
    ball = spatial(effects)
  const whine = line(opponent, 120, 'triangle'),
    rival = line(opponent, 350, 'noise', 2)
  // The remote driver has their own transmission and boost sound. Both
  // use the opponent's screen position, but keep independent volume buses.
  let remote
  function makeRemote() {
    const thruster = spatial(effects)
    const motorLevel = gain(opponent)
    const jetLevel = gain(thruster)
    const motor = makeEngine(ctx, motorLevel, kit)
    const jet = makeThruster(kit, jetLevel, sfx)
    return {
      thruster,
      update(car, look, level, pitch) {
        const speed = car.v.length()
        const t = ctx.currentTime
        motorLevel.gain.setTargetAtTime(level * 0.58, t, 0.035)
        jetLevel.gain.setTargetAtTime(level * 0.43, t, 0.035)
        motor.update(look.model, speed, car.boosting ? 1 : Math.abs(car.throttle), car.onGround, true, pitch)
        jet(car.boosting ? look.fx : '', speed / MAX_SPEED)
      },
      stop() {
        motor.update(null, 0, 0, false, false)
        jet('', 0, true)
      },
    }
  }
  const rush = line(ball, 915),
    roll = line(ball, 162, 'noise', 1.8)
  let spin = 0,
    lastTime = 0
  function track(source, panner, car, right, second) {
    offset.subVectors(source.p, car.p)
    const d = Math.max(2, offset.length())
    const pan = (0.92 * offset.dot(right)) / d
    panner.pan.setTargetAtTime(pan, ctx.currentTime, 0.028)
    second?.pan.setTargetAtTime(pan, ctx.currentTime, 0.028)
    const closing = relative.subVectors(car.v, source.v).dot(offset) / d
    return clamp(1 + closing / 220, 0.78, 1.26)
  }
  let nearest
  function update(match, right) {
    const local = match.localSlot ?? match.localTeam ?? 0
    const car = match.cars[local]
    // Give the closest passing engine a stereo voice. Hysteresis prevents
    // rapid changes of timbre when several cars challenge for the ball.
    let other,
      closest = Infinity
    for (const candidate of match.cars) {
      if (candidate === car || candidate.demoTime) continue
      const d = candidate.p.distanceToSquared(car.p) * (candidate === nearest ? 0.8 : 1)
      if (d < closest) {
        closest = d
        other = candidate
      }
    }
    nearest = other
    const look = match.looks ? match.looks[other?.slot] : match.rivalLook
    const speed = car.demoTime ? 0 : car.v.length() / MAX_SPEED
    const sideways = side.set(1, 0, 0).applyQuaternion(car.q).dot(car.v)
    const lateral = Math.abs(sideways)
    const weight = clamp(sideways / 26, -0.48, 0.48) * side.dot(right)
    const longitudinal = forward.set(0, 0, -1).applyQuaternion(car.q).dot(car.v)
    const braking = !car.boosting && longitudinal * car.throttle < -1
    const brakeSlip = (car.slide ? 0.49 : braking ? 0.39 : 0) * smoothstep(speed, 0.19, 0.73)
    const slip = car.onGround ? Math.max(brakeSlip, smoothstep(lateral, car.slide ? 0.35 : 2.7, 9.5)) : 0
    const rolling = car.onGround ? Math.sqrt(speed) : 0
    const t = ctx.currentTime
    const wall = 1 - Math.abs(car.normal.y)
    const grit = 1 + 0.08 * Math.sin(t * 53) + 0.14 * Math.sin(t * 25)
    road((0.181 * rolling + 0.134 * slip) * grit, 158 + 268 * speed + 520 * wall, 0.043, weight)
    wind(0.142 * speed ** 1.55, 353 + speed * 491, 0.114)
    const chirp = 660 + 515 * slip + 180 * Math.sin(9 * t) + 49 * Math.sin(53 * t)
    skid(0.115 * slip, 1440 + lateral * 36, 0.04, weight)
    rubber(0.59 * slip, chirp, 0.023)
    squeal(0.36 * slip, chirp * 1.46, 0.018)
    if (car.supersonic && !fast && t > nextBoom) {
      const { tone, hiss } = cue(impacts)
      tone(84, 36, 0.54, 0.37)
      hiss(1180, 187, 0.65, 0.43, 0.016)
      nextBoom = t + 1.15
    }
    fast = car.supersonic

    if (other && !other.demoTime) {
      if (look) remote ??= makeRemote()
      const pitch = track(other, opponent, car, right, remote?.thruster)
      const level = 1 / (1 + 0.0038 * offset.lengthSq())
      if (look) {
        remote.update(other, look, level, pitch)
        whine(0)
        rival(0)
      } else {
        remote?.stop()
        const drive = other.v.length() / MAX_SPEED
        whine((0.038 + drive * 0.086) * level, (79 + drive * 174) * pitch)
        rival((other.boosting ? 0.59 : 0.35) * level, (410 + drive * 859) * pitch)
      }
    } else {
      remote?.stop()
      whine(0)
      rival(0)
    }
    const doppler = track(match.ball, ball, car, right)
    const velocity = match.ball.v.length()
    const flight = smoothstep(velocity, 12, 49)
    const near = match.phase === 'goal' ? 0 : 1 / (1 + offset.lengthSq() * 0.006)
    rush(0.39 * flight * near, (660 + 750 * flight) * doppler, 0.036)
    // Soft pulses from the ball panels rolling past the contact patch.
    // Follow the ball's rotation so that skidding and rolling sound different.
    const onGrass = 1 - smoothstep(match.ball.p.y, BALL, BALL + 0.095)
    spin += match.ball.spin.length() * Math.min(0.1, t - lastTime)
    lastTime = t
    const seams = 0.77 + 0.23 * Math.cos(spin * 4)
    roll(0.38 * onGrass * near * seams * smoothstep(velocity, 0.6, 12), (118 + velocity * 7) * doppler, 0.043)
  }
  function stop() {
    remote?.stop()
    for (const fade of [road, wind, skid, rubber, squeal, whine, rival, rush, roll]) fade(0)
    boost('', 0, true)
    fast = false
  }
  return { update, boost, stop }
}
