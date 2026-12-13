import { gain } from './sound-kit.js'

// Impact samples for the loudest, most frequent cues. Each file replaces the
// synthesized body of one event; every other sound stays procedural. The
// samples sit next to the soundtrack in public/ and inline into the
// portable build the same way.
const sources = {
  shot: ['./ball-shot.ogg', './ball-shot-alt.ogg'],
  touch: ['./ball-touch.ogg'],
  turf: ['./ball-turf.ogg'],
  crash: ['./car-crash.ogg'],
  explosion: [
    './goal-explosion.ogg',
    './goal-explosion-alt.ogg',
    './goal-explosion-alt2.ogg',
  ],
  click: ['./ui-click.ogg'],
  paint: ['./paint-spray.ogg'],
  thruster: ['./boost-loop.ogg'],
}

export function makeSamples(ctx) {
  const loaded = new Map()
  for (const [name, files] of Object.entries(sources)) {
    Promise.all(
      files.map(async (url) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())),
    )
      .then((list) => loaded.set(name, { list, take: 0 }))
      .catch((error) => {
        // A missing or undecodable sample keeps the synthesized cue alive.
        console.warn('Impact sample unavailable', name, error)
      })
  }
  // One panner and gain per playback, mirroring the synthesized cue bus.
  function trigger(kind, level, pan, rate, dest) {
    const slot = loaded.get(kind)
    if (!slot) return false
    const source = ctx.createBufferSource()
    source.buffer = slot.list[slot.take]
    slot.take = (slot.take + 1) % slot.list.length
    source.playbackRate.value = rate
    const amp = gain(dest)
    amp.gain.value = level
    const speaker = ctx.createStereoPanner()
    speaker.pan.value = pan
    source.connect(amp)
    amp.connect(speaker)
    speaker.connect(dest)
    source.onended = () => {
      amp.disconnect()
      speaker.disconnect()
    }
    source.start()
    return true
  }
  // The thruster bed loops one buffer continuously, so it asks for the
  // raw buffer instead of firing a one-shot.
  return { trigger, buffer: (kind) => loaded.get(kind)?.list[0] ?? null }
}
