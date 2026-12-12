// Four-stroke exhausts. Each list describes the firing order over 720°
// of crank travel. The two banks have different collector lengths.
const voices = {
  pulsar: {
    order: 'LRRL',
    stagger: 0.255,
    bank: 0.71,
    idle: 990,
    redline: 6650,
    pipe: 0.94,
    gearing: 1,
    resonance: 0.21,
  },
  vector: {
    order: 'LRLRLR',
    stagger: 0.055,
    bank: 0.53,
    idle: 1070,
    redline: 8500,
    pipe: 1.27,
    gearing: 1.08,
    resonance: 0.12,
  },
  atlas: {
    order: 'LRRLRLLR',
    stagger: 0.205,
    bank: 0.38,
    idle: 760,
    redline: 4850,
    pipe: 0.71,
    gearing: 0.92,
    resonance: 0.49,
  },
}
const models = Object.keys(voices)
const shiftAt = [6.8, 11.6, 16.8, 22.4, 28.2, 36]
const baseRPM = 3000
const clamp = (x) => Math.min(1, Math.max(0, x))
const approach = (a, b, dt, tau) => b + (a - b) * Math.exp(-dt / tau)

function randomSequence() {
  let n = 0x9c5e93
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 2147483648 - 1
  }
}

// Synthesize a bank of seamless, phase-aligned recordings in memory.
// Wrap each pressure pulse and its reflections across the loop boundary.
function buildMotor(ctx, random) {
  const turns = 48
  const samples = Math.round((120 * ctx.sampleRate) / baseRPM)
  const buffer = ctx.createBuffer(models.length, samples * turns, ctx.sampleRate)
  models.forEach((name, channel) => {
    const { order, stagger, bank, pipe, resonance } = voices[name]
    const wave = buffer.getChannelData(channel)
    const interval = samples / order.length
    const eventCount = turns * order.length
    const bell = (x) => Math.exp(-x * x)
    // Tabulate the pressure profile once per collector. Time-warp it a
    // little for each firing to avoid a rigid repeating oscillator tone.
    const pulse = new Float32Array(3072)
    const turbulence = new Float32Array(pulse.length)
    for (let j = 0; j < pulse.length; j++) {
      const t = j / 1024
      const blowdown = bell((t - 0.17) / 0.086) - 0.56 * bell((t - 0.4) / 0.165)
      const reflection = 0.33 * bell((t - 0.71) / 0.11) - 0.19 * bell((t - 1.15) / 0.23)
      turbulence[j] = Math.exp(-t * 2.8)
      pulse[j] = blowdown + reflection + 0.25 * Math.sin(t * 27 * pipe) * turbulence[j]
    }
    const runner = new Float32Array(samples)
    for (let i = 0; i < samples; i++) {
      const phase = (Math.PI * i * order.length) / samples
      runner[i] = resonance * (Math.sin(phase - 0.45) + 0.21 * Math.sin(phase * 2 - 0.64))
    }
    for (let i = 0; i < eventCount; i++) {
      const cylinder = i % order.length
      const far = order[cylinder] === 'R'
      const pressure = (far ? bank : 1) * (1 + random() * 0.13 + (cylinder === 0 ? 0.15 : 0))
      const start = Math.round(interval * (i + (far ? stagger : 0) + random() * 0.023))
      const width = (far ? 1.12 : 1) * (1 + random() * 0.055)
      const step = 1024 / (interval * width)
      for (let j = 0; j * step < pulse.length; j++) {
        const point = Math.floor(j * step)
        const rasp = 0.58 * random() * turbulence[point]
        wave[(start + j) % wave.length] += pressure * (pulse[point] + rasp)
      }
    }
    let mean = 0,
      power = 0
    for (let i = 0; i < wave.length; i++) {
      wave[i] += runner[i % samples]
      mean += wave[i]
    }
    mean /= wave.length
    for (let i = 0; i < wave.length; i++) {
      wave[i] = Math.tanh(1.85 * (wave[i] - mean))
      power += wave[i] ** 2
    }
    const scale = 0.3 / Math.sqrt(power / wave.length)
    for (let i = 0; i < wave.length; i++) wave[i] *= scale
  })
  return buffer
}

export function makeEngine(ctx, dest, kit) {
  const random = randomSequence()
  function gain(node) {
    const g = ctx.createGain()
    g.gain.value = 0
    g.connect(node)
    return g
  }
  function filter(type, hz, q) {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = hz
    f.Q.value = q
    return f
  }
  function loop(buffer, node) {
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.connect(node)
    source.start()
    return source
  }

  // All voices share one clock and one mono mix. Changing car only
  // crossfades splitter outputs and never starts another sound source.
  const saturator = ctx.createWaveShaper()
  saturator.curve = Float32Array.from({ length: 2049 }, (_, i) => 0.35 * Math.tanh((i / 1024 - 1) * 3))
  // Keep the idle fundamental, but take the sustained drone out of the
  // exhaust. This is also where the ball and shock absorbers resonate.
  const body = filter('peaking', 295, 0.95)
  body.gain.value = -5
  saturator.connect(body).connect(dest)
  const vents = kit.pair(dest, 830, 0.83)
  const master = gain(saturator)
  master.channelCountMode = 'explicit'
  master.channelCount = 1
  const exhaust = filter('lowpass', 240, -1.5)
  const rumble = filter('highpass', 29, -1)
  rumble.connect(exhaust).connect(master)
  const splitter = ctx.createChannelSplitter(models.length)
  const motor = loop(buildMotor(ctx, random), splitter)
  const voicesIn = models.map((name, i) => {
    const level = gain(rumble)
    splitter.connect(level, i)
    return level.gain
  })

  // Turbulence at the throttle plate is independent of crank speed.
  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2.73), ctx.sampleRate)
  const air = noise.getChannelData(0)
  for (let i = 0; i < air.length; i++) air[i] = random()
  const throat = filter('bandpass', 540, 0.82)
  const induction = gain(master)
  throat.connect(induction)
  loop(noise, throat)

  let selected,
    last,
    gear = 0,
    rpm = 0,
    throttle = 0
  let cut = 0,
    breath = 0,
    lock = 0,
    wasActive = false
  let cruise = 0,
    previousSpeed = 0,
    lastGas = 0,
    nextRelease = 0
  function update(model, speed, load, grounded, active, doppler = 1) {
    const t = ctx.currentTime
    if (!active) {
      if (wasActive) {
        master.gain.setTargetAtTime(0, t, 0.028)
        vents(0)
      }
      wasActive = false
      return
    }
    const name = Object.hasOwn(voices, model) ? model : 'pulsar'
    const { idle, redline, pipe, gearing } = voices[name]
    const dt = Math.min(0.1, Math.max(0, t - (last ?? t)))
    last = t
    const road = Math.abs(speed) / gearing
    const reset = !wasActive || name !== selected
    if (name !== selected) {
      voicesIn.forEach((param, i) => param.setTargetAtTime(models[i] === name ? 1 : 0, t, 0.022))
      selected = name
    }
    if (reset) {
      gear = 0
      while (gear + 1 < shiftAt.length && road >= shiftAt[gear]) gear++
      throttle = clamp(load)
      lock = cut = breath = 0
      cruise = 0
      previousSpeed = road
    }
    wasActive = true
    lock -= dt
    cut *= Math.exp(-dt / 0.061)
    breath *= Math.exp(-dt / 0.104)
    const gas = clamp(load)
    if (!reset && lastGas > 0.55 && gas < 0.3 && road > 8 && t > nextRelease) {
      // The intake valve shuts before the last exhaust pulses die away.
      const { hiss, knock, edge } = kit.cue(dest, Math.min(1, road / 21), -0.26)
      hiss(2370, 568, 0.32, 0.13)
      knock(882, 451, 0.097, 0.34, 0.043)
      edge(103, 75, 0.174, 0.088, 0.061)
      nextRelease = t + 0.45
    }
    lastGas = gas
    // At the speed limit the engine no longer has to pull as hard.
    // Soften the upper partials once the transmission has settled.
    const acceleration = Math.abs(road - previousSpeed) / Math.max(dt, 0.001)
    previousSpeed = road
    const steady = grounded && road > 12 && acceleration < 1.8 && lock <= 0 ? gas : 0
    cruise = approach(cruise, steady, dt, steady > cruise ? 0.64 : 0.082)
    breath = Math.max(breath, (throttle - gas) * 0.72)
    throttle = approach(throttle, gas, dt, gas > throttle ? 0.029 : 0.093)
    if (grounded && lock <= 0) {
      const up = gear + 1 < shiftAt.length && road > shiftAt[gear]
      const down = gear > 0 && road < shiftAt[gear - 1] * 0.76
      if (up || down) {
        gear += up ? 1 : -1
        cut = up ? 1 : 0.44
        breath = up ? 0.39 : 0.21
        lock = 0.18
      }
    }

    // Clutch slip lets the engine pick up from idle. On a jump the
    // gearbox holds its selection and the unloaded motor can free-rev.
    const ratio = clamp(road / shiftAt[gear])
    const coupled = Math.max(ratio, throttle * 0.25 + 0.66 * ratio)
    const rev = grounded ? coupled : 0.14 + 0.82 * throttle
    const target = idle + (redline - idle) * rev
    const tau = grounded ? (cut > 0.25 ? 0.043 : 0.077) : throttle > 0.5 ? 0.27 : 0.47
    rpm = reset ? target : approach(rpm, target, dt, tau)
    const spin = clamp((rpm - idle) / (redline - idle))
    const hunt = (0.016 - 0.009 * spin) * (Math.sin(t * 9.7) + 0.67 * Math.sin(t * 15.6))
    motor.playbackRate.setTargetAtTime((rpm / baseRPM) * (1 + hunt) * doppler, t, 0.016)
    const effort = throttle * (grounded ? 1 : 0.8)
    const cutoff = pipe * (270 + 690 * spin + 835 * effort) * (1 - 0.35 * cruise)
    exhaust.frequency.setTargetAtTime(cutoff, t, 0.039)
    throat.frequency.setTargetAtTime(310 + 690 * spin + 340 * breath, t, 0.052)
    induction.gain.setTargetAtTime(0.1 + effort * 0.38 + 0.62 * breath, t, 0.019)
    vents(
      (0.028 * spin + 0.084 * effort + 0.073 * breath) * (1 - 0.36 * cruise),
      585 + 765 * spin + 580 * breath,
      0.032,
    )
    const idleLevel = name === 'atlas' ? 0.071 : 0.064
    const volume =
      (idleLevel + spin * (0.145 - idleLevel) + effort * 0.124) * (1 - 0.52 * cut) * (1 - 0.27 * cruise)
    master.gain.setTargetAtTime(volume, t, cut > 0.45 ? 0.012 : 0.03)
  }
  return { update }
}
