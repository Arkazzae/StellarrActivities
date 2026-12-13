import { createAudio } from 'zorzajs/audio'
import { M } from './materials.js'

const glass = new Set([M.Glass, M.Glow, M.Lamp, M.Tail])
const metal = new Set([M.Steel, M.Iron, M.Tin, M.Roof, M.Teal, M.TealLight, M.TealDark, M.Blue])
const masonry = new Set([M.Concrete, M.Stone, M.Brick])
const soft = new Set([M.Leaf, M.Moss, M.Grass, M.Pine, M.Sand, M.Rubber])
const vary = (base, spread = .12) => base * (1 + spread * (Math.random() * 2 - 1))

// All sources are synthesized locally. Zorza owns the graph, bus faders,
// convolution, limiter and the gesture / tab visibility lifecycle.
export class Sound {
  constructor() {
    this.muted = false
    this.paused = false
    this.foot = 1
    this.lastFall = -Infinity
  }

  start() {
    if (!globalThis.AudioContext) return
    if (!this.engine) {
      this.engine = createAudio({
        maxVoices: 1, maxStreams: 0, idleSuspend: 0,
        reverb: { decay: 1.24, preDelay: .033, damping: .53, size: .51 },
      })
      const ctx = this.ctx = this.engine.context
      this.engine.setMasterVolume(.78, 0)
      this.engine.setMuted(this.muted || this.paused, 0)
      this.engine.setBusReverbSend('effects', .24, 0)
      this.effects = this.engine.mixer.require('effects').input
      this.buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 4.7), ctx.sampleRate)
      const data = this.buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      this.shore()
    }
    this.engine.unlock()
  }

  setMuted(value) {
    this.muted = value
    this.engine?.setMuted(value || this.paused)
  }

  setPaused(value) {
    this.paused = value
    this.engine?.setMuted(value || this.muted, .09)
  }

  dispose() {
    this.drive(false, 0)
    this.spray(-1)
    this.fire(0)
    this.engine?.dispose()
    this.engine = this.ctx = this.buffer = this.effects = null
    this.lastFall = -Infinity
  }

  // Two independently filtered streams share an envelope. Reuse them
  // across frames until a jet stops or the last nearby fire dies out.
  noiseBed(layers) {
    const ctx = this.ctx
    const level = ctx.createGain()
    level.gain.value = 0
    level.connect(this.effects)
    const sources = layers.map(([hz, q, volume]) => {
      const source = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), gain = ctx.createGain()
      source.buffer = this.buffer
      source.loop = true
      tone.type = 'bandpass'
      tone.frequency.value = hz
      tone.Q.value = q
      gain.gain.value = volume
      source.connect(tone).connect(gain).connect(level)
      source.start(0, Math.random() * 4)
      return source
    })
    return {
      volume: (amount, lag) => level.gain.setTargetAtTime(amount, ctx.currentTime, lag),
      stop() {
        level.gain.setTargetAtTime(0, ctx.currentTime, .036)
        for (const source of sources) source.stop(ctx.currentTime + .21)
      },
    }
  }

  fire(heat) {
    if (!this.ctx) return
    if (heat <= 0) {
      this.blaze?.stop()
      this.blaze = null
      return
    }
    if (this.paused) return
    if (!this.blaze) {
      this.blaze = this.noiseBed([[182, .88, .86], [1540, .66, .16]])
      this.blaze.next = 0
    }
    const now = this.ctx.currentTime
    if (now < this.blaze.next) return
    this.blaze.next = now + vary(.094, .45)
    this.blaze.volume(heat * vary(.83, .31), .077)
    if (Math.random() < heat * .65) {
      const pan = Math.random() - .5
      this.voice('noise', vary(3550, .46), 764, vary(.105, .52), heat * vary(.34, .6), 0, .001, pan)
      this.voice('triangle', vary(264, .43), 123, .083, heat * .051, .009, .002, pan)
    }
  }

  spray(tool) {
    if (!this.ctx || this.jet?.tool === tool) return
    this.jet?.stop()
    this.jet = null
    if ((tool !== 3 && tool !== 4) || this.paused) return
    const torch = tool === 3
    this.jet = this.noiseBed(torch ? [[610, 1.8, .61], [2730, 1.1, .19]] :
      [[1280, .65, .35], [4970, .81, .21]])
    this.jet.tool = tool
    this.jet.volume(1, torch ? .043 : .074)
    this.voice('noise', 2700, 1130, .107, .37, 0, .002, .14)
    if (torch) this.voice('noise', 375, 131, .32, .78, .02, .014)
  }

  // A low firing pulse, a quieter rattling overtone and a filtered bed of
  // mechanical noise. All three are continuous for the whole trip.
  startMotor() {
    const ctx = this.ctx
    const piston = ctx.createOscillator(), rattle = ctx.createOscillator()
    const air = ctx.createBufferSource(), body = ctx.createBiquadFilter()
    const level = ctx.createGain(), overtone = ctx.createGain(), hiss = ctx.createGain()
    piston.type = 'triangle'
    piston.frequency.value = 19
    rattle.type = 'sawtooth'
    rattle.frequency.value = 41
    overtone.gain.value = .38
    air.buffer = this.buffer
    air.loop = true
    hiss.gain.value = 1.7
    body.frequency.value = 360
    body.Q.value = 1.1
    level.gain.value = 0
    piston.connect(body)
    rattle.connect(overtone).connect(body)
    air.connect(hiss).connect(body)
    body.connect(level).connect(this.effects)
    piston.start()
    rattle.start()
    air.start()
    this.voice('noise', 2160, 615, .123, .29)
    this.voice('triangle', 97, 234, .31, .06, .04, .15)
    this.voice('noise', 470, 103, .39, .48, .16)
    this.motor = {
      piston, rattle, air, body, level,
      speed: 0, last: -Infinity, nextBeep: 0, nextBrake: 0,
    }
  }

  drive(driving, speed) {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    if (!driving) {
      if (!this.motor) return
      const { piston, rattle, air, level } = this.motor
      level.gain.setTargetAtTime(0, now, .045)
      for (const source of [piston, rattle, air]) source.stop(now + .24)
      this.motor = null
      return
    }
    if (this.paused) return
    if (!this.motor) this.startMotor()
    const motor = this.motor
    const dt = now - motor.last
    if (dt < .032) return
    const velocity = Math.abs(speed)
    const load = Math.min(1, velocity / (speed < 0 ? 6.7 : 11))
    const pulse = 33 + 54 * load + .64 * Math.sin(now * 12.3) + .27 * Math.sin(now * 29)
    motor.piston.frequency.setTargetAtTime(pulse, now, .085)
    motor.rattle.frequency.setTargetAtTime(pulse * 2.013, now, .082)
    motor.body.frequency.setTargetAtTime(215 + 595 * load, now, .095)
    motor.level.gain.setTargetAtTime(.071 + .057 * load, now, .1)
    // The lift coasts at 4.7 m/s² and brakes at 15 m/s².
    if (motor.speed > 1.3 && (motor.speed - velocity) / dt > 9 && now >= motor.nextBrake) {
      this.voice('noise', 3160, 665, .42, .21, 0, .029, -.1)
      this.voice('sine', 832, 461, .26, .022, 0, .024)
      motor.nextBrake = now + .71
    }
    if (speed < -.25 && now >= motor.nextBeep) {
      this.voice('sine', 929, 925, .29, .046, 0, .084, -.18)
      motor.nextBeep = now + .86
    }
    motor.last = now
    motor.speed = velocity
  }

  // Three slightly out-of-sync swells. Each draws from a different part
  // of the noise buffer so their stereo positions survive mono summing.
  shore() {
    const ctx = this.ctx
    const ambience = this.engine.mixer.require('ambience').input
    this.engine.setBusVolume('ambience', 0, 0)
    this.engine.setBusVolume('ambience', 1, 1.6)
    for (const [freq, volume, pan, rate] of [
      [185, .19, -.22, .059], [760, .061, .7, .103], [1740, .029, -.75, .148],
    ]) {
      const wind = ctx.createBufferSource(), filter = ctx.createBiquadFilter()
      wind.buffer = this.buffer
      wind.loop = true
      wind.playbackRate.value = 1 + .21 * pan
      filter.type = 'bandpass'
      filter.frequency.value = freq
      filter.Q.value = .63
      const gain = ctx.createGain(), stereo = ctx.createStereoPanner()
      gain.gain.value = volume
      stereo.pan.value = pan
      wind.connect(filter).connect(gain).connect(stereo).connect(ambience)
      const swell = ctx.createOscillator(), depth = ctx.createGain()
      swell.frequency.value = rate
      depth.gain.value = volume * .68
      swell.connect(depth).connect(gain.gain)
      swell.start()
      wind.start(0, 2 + pan)
    }
  }

  // A noise voice sweeps its band-pass centre. Tonal voices use the same
  // envelope with a pitch glide. A short ramp on either end avoids clicks.
  voice(type, from, to, length, level, delay = 0, attack = .003, pan = 0, q = 1) {
    if (!this.ctx || this.paused || this.muted) return
    const ctx = this.ctx, start = ctx.currentTime + delay, end = start + length
    const noise = type === 'noise'
    const source = noise ? ctx.createBufferSource() : ctx.createOscillator()
    const out = noise ? ctx.createBiquadFilter() : source
    if (noise) {
      source.buffer = this.buffer
      source.loop = true
      out.type = 'bandpass'
      out.Q.value = q
      source.connect(out)
    } else {
      source.type = type
    }
    out.frequency.setValueAtTime(from, start)
    out.frequency.exponentialRampToValueAtTime(to, end)
    const envelope = ctx.createGain()
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(level, start + attack)
    envelope.gain.exponentialRampToValueAtTime(.0001, end)
    out.connect(envelope)
    if (pan) {
      const stereo = ctx.createStereoPanner()
      stereo.pan.value = pan
      envelope.connect(stereo).connect(this.effects)
    } else envelope.connect(this.effects)
    if (noise) source.start(start, Math.random() * 3)
    else source.start(start)
    source.stop(end + .002)
  }

  step(sprinting = false) {
    this.foot = -this.foot
    const weight = sprinting ? 1.38 : 1, pan = .11 * this.foot
    this.voice('sine', vary(132), 49, .136, .097 * weight, 0, .006, pan)
    this.voice('noise', vary(465), 128, .148, .31 * weight, 0, .005, pan)
    this.voice('noise', vary(2150), 660, .16, .12 * weight, .045, .023, pan, .67)
  }

  land() {
    this.voice('sine', 135, 32, .32, .2)
    this.voice('noise', 560, 116, .32, .53)
    this.voice('noise', 2330, 810, .23, .18, .056)
  }

  swing(tool) {
    if (tool === 0) {
      this.voice('noise', 1140, 138, .255, .54, .038, .141, .2, .65)
      this.voice('noise', 2040, 393, .206, .22, .073, .081, -.1)
    } else if (tool === 1) {
      this.voice('triangle', 222, 187, .26, .07, 0, .088)
      this.voice('sine', 1205, 1072, .25, .02, 0, .08)
      this.voice('noise', 2670, 1920, .27, .29, 0, .082, .13)
    } else if (tool === 2) {
      this.voice('noise', 580, 1880, .36, .34, 0, .236, .12)
      this.voice('triangle', 57, 143, .38, .11, 0, .285)
      for (const delay of [.35, .43]) {
        this.voice('sine', 128, 28, .34, .29, delay)
        this.voice('noise', 1380, 217, .21, .53, delay)
      }
    }
  }

  impact(tool, material, count = 1) {
    if (tool > 2) return
    const power = [1, .49, 1.17][tool]
    const base = vary(152), grit = Math.min(1, .38 + Math.sqrt(count) / 22) * power
    this.voice('sine', base, 43, .23, .23 * power)
    this.voice('noise', 2060, 302, .11, .56 * power, 0, .001, 0, .62)
    if (glass.has(material)) {
      this.voice('noise', 6870, 2950, .44, .42 * power)
      for (let i = 0; i < 13; i++) {
        const pitch = vary(3970, .56)
        this.voice('sine', pitch, pitch * .96, vary(.24, .45), .067 * power,
          .0023 * i * i, .001, Math.random() - .5)
      }
    } else if (metal.has(material)) {
      const pitch = vary(391, .19)
      for (const ratio of [1, 1.53, 2.85, 4.32]) {
        this.voice('sine', pitch * ratio, pitch * ratio * .998, .84 / Math.sqrt(ratio), .12 * power / ratio)
      }
      this.voice('noise', 3200, 390, .46, .32 * power, .005)
    } else if (masonry.has(material)) {
      this.voice('noise', 311, 75, .55, 1.24 * power)
      this.voice('noise', 2570, 460, .52, .43 * power, .016)
    } else if (soft.has(material)) {
      this.voice('noise', 3020, 1250, .42, .22 * power)
      return
    } else {
      this.voice('triangle', vary(235), 127, .21, .13 * power)
      this.voice('noise', 494, 198, .27, .77 * power)
      for (let i = 0; i < 4; i++) {
        this.voice('noise', vary(2840, .35), 720, .079, .34 * power, Math.random() * .113, .001)
      }
    }
    // Successively quieter grit and fragments skittering on the ground.
    for (let i = 0; i < (tool === 1 ? 3 : 7); i++) {
      const time = .052 + (i + Math.random()) * .054
      this.voice('noise', vary(1690, .73), 310, .13, grit * .47 / (1 + .24 * i), time, .002, Math.random() - .5)
    }
  }

  collapse(count = 100) {
    if (!this.ctx || this.ctx.currentTime - this.lastFall < .14) return
    this.lastFall = this.ctx.currentTime
    const power = Math.min(1, .16 + Math.sqrt(count) / 27)
    this.voice('noise', 248, 68, 1.2, 1.6 * power, 0, .063)
    this.voice('sine', 76, 33, .71, .24 * power, .03, .038)
    for (let i = 0; i < 10; i++) {
      this.voice('noise', vary(1470, .82), 176, vary(.28), power * .46, Math.random() * .57, .004, Math.random() - .5)
    }
  }

  equip() {
    this.voice('noise', 1210, 290, .217, .25, 0, .064, .33)
    this.voice('noise', 1800, 730, .091, .32, .11, .001)
    this.voice('triangle', 207, 142, .14, .061, .11)
  }

  pickup() {
    this.voice('sine', 740, 740, .25, .11)
    this.voice('sine', 1110, 1110, .42, .086, .08)
    this.voice('noise', 2320, 649, .13, .14)
  }

  win() {
    for (const [i, hz] of [277.18, 370, 466.16, 554.37, 740].entries()) {
      this.voice('sine', hz, hz, 1.45, .123, i * .12, .023, (i - 2) * .17)
      this.voice('triangle', hz / 2, hz / 2, 1.72, .07, i * .12, .042)
    }
  }
}
