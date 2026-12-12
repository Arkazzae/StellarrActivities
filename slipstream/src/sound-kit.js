// Small Web Audio building blocks shared by the pitch, hangar and interface.
export function gain(dest, level = 0) {
  const node = dest.context.createGain()
  node.gain.value = level
  node.connect(dest)
  return node
}

export function makeSoundKit(ctx) {
  const random = () => Math.random() * 2 - 1
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = random()

  // Different early reflections in each ear, then a short, diffuse tail.
  // Roll off the sub-bass so successive impacts keep their definition.
  function reflections(dest) {
    const room = ctx.createConvolver()
    const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 0.63), ctx.sampleRate)
    for (let ear = 0; ear < 2; ear++) {
      const data = impulse.getChannelData(ear)
      let last = 0
      for (let i = 0; i < data.length; i++) {
        const t = i / ctx.sampleRate
        last = 0.63 * last + 0.37 * random()
        if (t > 0.046) data[i] = last * Math.exp(-10 * t)
      }
      for (const ms of [29, 47, 74, 113]) {
        data[Math.round((ctx.sampleRate * (ms + random() * 7)) / 1000)] += 210 / ms
      }
    }
    room.buffer = impulse
    const cut = ctx.createBiquadFilter()
    cut.type = 'highpass'
    cut.frequency.value = 185
    cut.connect(room).connect(gain(dest, 0.61))
    return cut
  }

  function noise(dest, freq, q, loop, start) {
    const src = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter()
    src.buffer = buffer
    src.loop = loop
    filter.type = 'bandpass'
    filter.frequency.value = freq
    filter.Q.value = q
    src.connect(filter).connect(dest)
    src.start(start, Math.random() * (loop ? 3 : 0.8))
    return { src, frequency: filter.frequency }
  }

  // A fixed bank of continuous voices. Only parameters change while driving.
  function line(dest, hz, type = 'noise', q = 0.75) {
    const amp = gain(dest)
    let frequency
    if (type === 'noise') {
      frequency = noise(amp, hz, q, true, ctx.currentTime).frequency
    } else {
      const osc = ctx.createOscillator()
      osc.type = type
      frequency = osc.frequency
      frequency.value = hz
      osc.connect(amp)
      osc.start(ctx.currentTime)
    }
    return (level, pitch = hz, glide = 0.055) => {
      const t = ctx.currentTime
      amp.gain.setTargetAtTime(level, t, glide)
      frequency.setTargetAtTime(pitch, t, glide)
    }
  }

  // Independent turbulence on either side of the car. Avoid a delayed
  // copy of the same signal, which would cancel frequencies in mono.
  function pair(dest, hz, width) {
    const side = (pan) => {
      const speaker = ctx.createStereoPanner()
      speaker.pan.value = pan
      speaker.connect(dest)
      return line(speaker, hz)
    }
    const left = side(-width),
      right = side(width)
    return (level, pitch = hz, glide, balance = 0) => {
      left(level * (1 - balance), pitch * 0.96, glide)
      right(level * (1 + balance), pitch * 1.04, glide)
    }
  }

  // One panner per physical event, shared by all of its component sounds.
  function cue(dest, volume = 1, pan = 0, rate = 1) {
    const bus = ctx.createStereoPanner()
    bus.pan.value = pan
    bus.connect(dest)
    let voices = 0
    const now = ctx.currentTime
    function voice(type, from, to, seconds, level, delay = 0, attack = 0.003) {
      if (level * volume < 0.0001) return
      const t = now + delay / rate,
        length = seconds / rate
      const amp = gain(bus)
      let src, frequency
      if (type === 'noise' || type === 'knock') {
        const q = type === 'knock' ? 5 : 0.78
        ;({ src, frequency } = noise(amp, from * rate, q, false, t))
      } else {
        src = ctx.createOscillator()
        src.type = type
        frequency = src.frequency
        src.connect(amp)
        src.start(t)
      }
      frequency.setValueAtTime(from * rate, t)
      frequency.exponentialRampToValueAtTime(to * rate, t + length * 0.66)
      const peak = volume * level
      amp.gain.setValueAtTime(0, t)
      amp.gain.linearRampToValueAtTime(peak, t + attack)
      amp.gain.exponentialRampToValueAtTime(peak * 0.25, t + length * 0.43)
      amp.gain.exponentialRampToValueAtTime(0.00001, t + length)
      src.stop(t + length + 0.005)
      voices++
      src.onended = () => {
        amp.disconnect()
        if (--voices === 0) bus.disconnect()
      }
    }
    return {
      tone: voice.bind(null, 'sine'),
      edge: voice.bind(null, 'triangle'),
      hiss: voice.bind(null, 'noise'),
      knock: voice.bind(null, 'knock'),
    }
  }
  return { line, pair, cue, reflections }
}
