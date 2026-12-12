// The stands are synthesized once. At stadium distances most of the detail
// above 5 kHz is lost, so the voices can use small, low-rate mono buffers.
const RATE = 12000
const { PI, cos, sin, sqrt, exp, random } = Math
const between = (min, max) => min + random() * (max - min)

// A pair of poles for each vowel resonance, with zeros at DC and Nyquist.
// Scaling with bandwidth keeps open and closed vowels at a similar loudness.
function band(input, output, start, end, frequency, width, level) {
  const radius = exp((-PI * width) / RATE)
  const a = 2 * radius * cos((2 * PI * frequency) / RATE)
  const b = radius * radius
  const volume = level * sqrt(1 - radius)
  let y1 = 0,
    y2 = 0,
    x1 = 0,
    x2 = 0
  for (let i = start; i < end; i++) {
    const x = input[i]
    const y = x - x2 + a * y1 - b * y2
    output[i] += volume * y
    x2 = x1
    x1 = x
    y2 = y1
    y1 = y
  }
}

function mix(samples, layer, level) {
  let power = 0
  for (let i = 0; i < layer.length; i++) power += layer[i] * layer[i]
  if (!power) return
  const volume = level * sqrt(layer.length / power)
  for (let i = 0; i < layer.length; i++) samples[i] += layer[i] * volume
}

function fans(samples, loud) {
  const end = samples.length
  const source = new Float32Array(end)
  const voices = new Float32Array(end)
  // Diffuse, unresolved voices underneath the few distinguishable shouts.
  for (let i = 0; i < end; i++) source[i] = random() - 0.5
  band(source, voices, 0, end, 155, 135, 0.54)
  band(source, voices, 0, end, 305, 230, 0.71)
  band(source, voices, 0, end, 540, 350, loud ? 0.9 : 0.55)
  band(source, voices, 0, end, 965, 560, loud ? 0.76 : 0.36)
  band(source, voices, 0, end, 1840, 840, loud ? 0.53 : 0.23)
  band(source, voices, 0, end, 3030, 1350, loud ? 0.29 : 0.14)
  mix(samples, voices, 1)
  voices.fill(0)
  // Stagger syllables. Each pulse train drifts up and down independently,
  // then excites three formants scaled for that particular vocal tract.
  for (let fan = 0; fan < 6; fan++) {
    const voice = between(0.78, 1.29)
    let start = Math.floor(random() * 0.23 * RATE)
    while (start < end) {
      const size = Math.floor(RATE * (loud ? between(0.43, 1.53) : between(0.14, 0.46)))
      const stop = Math.min(end, start + size)
      const pitch = voice * (loud ? between(178, 412) : between(107, 201))
      const shape = between(0.8, 1.23)
      const accent = between(0.42, 1.55)
      const slope = between(-0.33, 0.16)
      const bend = between(0.06, loud ? 0.52 : 0.29)
      let phase = 0,
        pulse = 0
      for (let i = start; i < stop; i++) {
        const t = (i - start) / size
        const rise = 4 * t * (1 - t)
        phase += (pitch * (1 + slope * t + bend * rise)) / RATE
        if (phase >= 1) {
          phase -= between(0.983, 1.017)
          pulse = between(0.76, 1.19)
        }
        const env = Math.min(1, t * 9, (1 - t) * 4) * accent
        source[i] = env * (pulse + (random() - 0.5) * 0.165)
        pulse *= 0.59
      }
      band(source, voices, start, stop, voice * shape * (loud ? 746 : 529), 104, 0.98)
      band(source, voices, start, stop, voice * between(974, 1610), 172, 0.71)
      band(source, voices, start, stop, voice * between(1990, 2950), 310, 0.36)
      start = stop + Math.floor(RATE * between(0.01, 0.18))
    }
  }
  mix(samples, voices, loud ? 1.57 : 1.17)
}

// Short, uneven trains of handclaps. The distant seats blur into a patter
// while a few nearby spectators are still individually audible.
function applause(samples) {
  const source = new Float32Array(samples.length)
  const claps = new Float32Array(samples.length)
  for (let pair = 0; pair < 16; pair++) {
    const spacing = between(0.17, 0.37) * RATE
    const strength = pair === 0 ? 1.28 : between(0.26, 0.83)
    let start = random() * spacing
    while (start < samples.length) {
      let amplitude = strength * between(0.46, 1.16)
      const decay = between(0.988, 0.995)
      const end = Math.min(samples.length, start + RATE * 0.058)
      for (let i = Math.floor(start); i < end; i++) {
        source[i] += amplitude * (random() - 0.5)
        amplitude *= decay
      }
      start += spacing * between(0.87, 1.14)
    }
  }
  band(source, claps, 0, source.length, 1020, 760, 0.48)
  band(source, claps, 0, source.length, 1860, 850, 0.96)
  band(source, claps, 0, source.length, 3150, 1370, 0.65)
  // Reflections off the roof and the far side spread the nearest claps.
  for (let i = claps.length - 1; i >= 1710; i--) claps[i] += claps[i - 907] * 0.32 + claps[i - 1710] * 0.17
  mix(samples, claps, 1)
  // A distant two-finger whistle rises, wavers and breaks up in the air.
  const length = Math.floor(RATE * between(0.27, 0.49))
  const start = Math.floor((samples.length - length) * random())
  let phase = 0
  for (let i = 0; i < length; i++) {
    const t = i / length
    phase +=
      ((2 * PI) / RATE) *
      (1790 + 420 * Math.min(1, t * 5) - 130 * t * t + 34 * sin(34 * t) + between(-41, 41))
    samples[i + start] += 1.65 * sin(phase) * sin(t * PI) * (0.81 + 0.19 * sin(153 * t))
  }
}

function texture(ctx, duration, render) {
  const buffer = ctx.createBuffer(1, Math.floor(RATE * duration), RATE)
  const pcm = buffer.getChannelData(0)
  const layer = new Float32Array(pcm.length)
  render(layer)
  const edge = Math.floor(0.046 * RATE)
  for (let i = 0; i < edge; i++) {
    layer[i] *= i / edge
    layer[layer.length - 1 - i] *= i / edge
  }
  mix(pcm, layer, 0.125)
  return buffer
}

// Automation uses exponential targets throughout. Cancelling just the
// future targets also preserves continuity on browsers without hold().
function interrupt(param, t) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t)
  else param.cancelScheduledValues(t)
}

export function makeCrowd(ctx, dest) {
  const gate = ctx.createGain()
  gate.gain.value = 0
  // Leave quiet samples untouched. Simultaneous nearby handclaps can
  // otherwise send an occasional isolated spike into the effects mix.
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = Float32Array.from({ length: 513 }, (_, i) => {
    const x = i / 256 - 1
    const excess = Math.abs(x) - 0.23
    return excess <= 0 ? x : Math.sign(x) * (0.23 + 0.14 * Math.tanh(excess / 0.14))
  })
  gate.connect(ceiling).connect(dest)
  function bus() {
    const node = ctx.createGain()
    node.gain.value = 0
    node.connect(gate)
    return node
  }
  // Four uncorrelated sections of seating. Independent speeds and offsets
  // keep syllables from neighbouring sections from coinciding twice.
  function stands(buffer, accent) {
    const node = bus()
    const sources = []
    const positions = [-0.94, -0.46, 0.46, 0.94]
    const speeds = [0.891, 1.035, 0.963, 1.119]
    for (let i = 0; i < 4; i++) {
      const src = ctx.createBufferSource(),
        pan = ctx.createStereoPanner()
      src.buffer = buffer
      src.loop = true
      src.playbackRate.value = speeds[i] + between(-0.011, 0.011)
      pan.pan.value = positions[i]
      src.connect(pan).connect(node)
      if (accent) pan.connect(accent)
      src.start(ctx.currentTime, (buffer.duration * (i + 0.22)) / 4)
      sources.push(src.detune)
    }
    return { gain: node.gain, sources }
  }
  const swell = bus()
  const murmur = stands(texture(ctx, 6.43, (data) => fans(data, false)))
  const voices = stands(
    texture(ctx, 5.87, (data) => fans(data, true)),
    swell,
  )
  const claps = stands(texture(ctx, 4.27, applause))
  const automation = [murmur.gain, voices.gain, swell.gain, claps.gain, ...voices.sources]
  // Each channel receives two full-power mono equivalents.
  const scale = 1 / (0.125 * Math.SQRT2)
  let enabled = false,
    last = -1,
    next = 0
  function update(active, excitement = 0) {
    const t = ctx.currentTime
    if (active !== enabled) {
      enabled = active
      gate.gain.setTargetAtTime(active ? 1 : 0, t, active ? 0.075 : 0.022)
      if (!active) {
        // A trip to the garage must not leave a goal celebration queued.
        for (const param of automation) {
          interrupt(param, t)
          param.setTargetAtTime(0, t, 0.009)
        }
        next = 0
        last = -1
      }
    }
    if (!active) return
    const e = Math.max(0, Math.min(1, excitement))
    if (Math.abs(e - last) < 0.01) return
    const transition = last < 0 ? 0.02 : 0.28
    last = e
    murmur.gain.setTargetAtTime((0.00815 + 0.0058 * e) * scale, t, transition)
    voices.gain.setTargetAtTime((0.001 + 0.014 * e) * scale, t, transition)
  }
  function cheer(goal) {
    const t = ctx.currentTime
    if (!enabled || (!goal && t < next)) return
    next = t + (goal ? 2.45 : 0.73)
    const start = t + (goal ? 0.079 : 0.106)
    const peak = start + (goal ? 0.3 : 0.178)
    const level = swell.gain
    interrupt(level, t)
    level.setTargetAtTime((goal ? 0.061 : 0.022) * scale, start, goal ? 0.115 : 0.064)
    level.setTargetAtTime((goal ? 0.051 : 0.015) * scale, peak, goal ? 0.34 : 0.067)
    level.setTargetAtTime(0, peak + (goal ? 0.75 : 0.086), goal ? 0.76 : 0.204)
    for (const pitch of voices.sources) {
      interrupt(pitch, t)
      pitch.setTargetAtTime(between(82, 182), start, 0.139)
      pitch.setTargetAtTime(goal ? 0 : -152, peak, goal ? 0.78 : 0.183)
      if (!goal) pitch.setTargetAtTime(0, peak + 0.39, 0.25)
    }
    if (goal) {
      interrupt(claps.gain, t)
      claps.gain.setTargetAtTime(0.017 * scale, start + 0.12, 0.23)
      claps.gain.setTargetAtTime(0, peak + 1.23, 0.86)
    }
  }
  return { update, cheer }
}
