import { createAudio } from 'zorzajs/audio'
import { M, foliage, paintedMetal, paintedStone } from './materials.js'
import { contactPhase, durations } from './tools.js'

const glass = new Set([M.Glass, M.Glow, M.Lamp, M.Tail])
const metal = new Set([M.Steel, M.Iron, M.Tin, M.Roof, M.Blue, ...paintedMetal])
const masonry = new Set([M.Concrete, M.Stone, M.Brick, ...paintedStone])
const soft = new Set([M.Leaf, M.Moss, M.Grass, M.Pine, M.Sand, M.Rubber, ...foliage])
const vary = (base, spread = .12) => base * (1 + spread * (Math.random() * 2 - 1))

// Each held tool winds up once. Slightly detuned partials beat against
// one another without timers or per-frame retriggering on the game clock.
const drives = {
  6: { // loaded motor and clattering teeth
    noise:[[155,.73,.92],[1380,.93,.32]], rise:.17,
    tones:[['triangle',32,65,.123],['triangle',96,199,.044]],
    tail:[68,28,.32,.086],
  },
  7: { // slow, wavering field
    noise:[[490,1.3,.14]], rise:.19,
    tones:[['sine',69,138,.074],['sine',101,142,.053],['sine',336,276,.022]],
    tail:[279,69,.29,.061],
  },
  8: { // high current and air through the cooling fins
    noise:[[3120,.9,.16],[890,1.18,.18]], rise:.049,
    tones:[['sine',190,382,.042],['triangle',405,777,.018]],
    tail:[754,204,.135,.034],
  },
}

// All sources are synthesized locally. Zorza owns the graph, bus faders,
// convolution, limiter and the gesture / tab visibility lifecycle.
export class Sound {
  constructor() {
    this.muted = false
    this.paused = false
    this.foot = 1
    this.falls = []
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
    this.jet?.stop()
    this.jet = null
    this.fire(0)
    this.engine?.dispose()
    this.engine = this.ctx = this.buffer = this.effects = null
    this.falls.length = 0
  }

  // Independently filtered streams share an envelope. Reuse them
  // across frames until a jet stops or the last nearby fire dies out.
  noiseBed(layers, tones=[], rise=.03) {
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
    for (const [type,from,to,volume] of tones) {
      const source=ctx.createOscillator(), gain=ctx.createGain()
      source.type=type
      source.frequency.setValueAtTime(from,ctx.currentTime)
      source.frequency.exponentialRampToValueAtTime(to,ctx.currentTime+rise)
      gain.gain.value=volume
      source.connect(gain).connect(level)
      source.start()
      sources.push(source)
    }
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
    if (!this.ctx) return
    const now = this.ctx.currentTime
    if (this.jet?.tool === tool) {
      if (tool !== 3 || this.paused || now < this.jet.next) return
      // Slow pressure fluctuations and faster, irregular flutter. Smooth
      // changes on the audio clock without creating more sources per frame.
      this.jet.next = now + vary(.043, .35)
      const flow = .87 + .095 * Math.sin(now * 10.1) + .061 * Math.sin(now * 36.3)
      this.jet.volume(vary(flow, .095), .023)
      return
    }
    const tail=drives[this.jet?.tool]?.tail
    if (tail) this.voice('triangle',...tail)
    if (this.jet?.tool === 3) {
      this.voice('noise', 1670, 183, .175, .29, 0, .009, .15)
      this.voice('triangle', 1340, 437, .05, .047, .015, .001, .15)
    }
    this.jet?.stop()
    this.jet = null
    if (this.paused) return
    const drive=drives[tool]
    if (drive) {
      this.jet=this.noiseBed(drive.noise,drive.tones,drive.rise)
      this.jet.tool=tool
      this.jet.volume(1,drive.rise*.45)
      if (tool===6) this.voice('noise',780,164,.18,.43,.01,.004,.14)
      if (tool===8) this.voice('sine',1320,730,.078,.037,0,.005,.14)
      return
    }
    if (tool !== 3 && tool !== 4) return
    const torch = tool === 3
    this.jet = this.noiseBed(torch ? [[245, .7, .89], [820, 1.03, .55], [3520, .92, .18]] :
      [[1280, .65, .35], [4970, .81, .21]])
    this.jet.tool = tool
    this.jet.volume(1, torch ? .029 : .074)
    if (torch) {
      this.jet.next = now + .11
      this.voice('noise', 5280, 1650, .048, .24, 0, .001, .16)
      this.voice('triangle', 1890, 710, .057, .065, .002, .001, .16)
      this.voice('noise', 455, 122, .355, .78, .017, .017, .1, .66)
    } else this.voice('noise', 2700, 1130, .107, .37, 0, .002, .14)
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
      stereo.pan.value = Math.max(-1,Math.min(1,pan))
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
      // The heavy head sweeps right to left. The edge whistles just
      // before contact, including when a swing passes through open air.
      const hit = durations[0] * contactPhase
      this.voice('noise', vary(192), 1080, hit + .086, .75, .018, hit - .052, .32, .69)
      this.voice('noise', vary(2530), 352, .236, .37, hit - .143, .121, .035, .76)
      this.voice('noise', vary(3910), 684, .074, .26, hit - .023, .019, -.26, 1.1)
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
    } else if (tool===5) {
      const hit=durations[tool]*contactPhase
      this.voice('triangle',73,224,hit+.06,.117,0,hit-.074,.1)
      this.voice('noise',284,1010,hit+.025,.47,0,hit-.046,.16)
      this.voice('noise',2700,610,.093,.37,hit,.001,.04)
      this.voice('sine',144,53,.28,.134,hit)
      this.voice('noise',1670,273,.31,.32,durations[tool]*.51,.032,.17)
    } else if (tool===9) {
      const tap=durations[tool]*contactPhase
      this.voice('noise',3120,941,.043,.26,tap,.001,.15)
      this.voice('sine',672,670,.093,.062,tap+.008)
      this.voice('sine',1008,1006,.151,.056,tap+.084)
    }
  }

  impact(tool, material, count = 1) {
    // At five cuts per second the head needs short material transients.
    // The underlying motor is already running on the continuous bus.
    if (tool===6) {
      const hard=metal.has(material) || glass.has(material)
      const grain=hard?3730:soft.has(material)?740:2050
      this.voice('noise',vary(grain),grain*.21,.125,.32)
      this.voice('triangle',vary(hard?508:136),hard?281:59,.174,.07)
      this.voice('noise',vary(337),88,.192,.66,.013,.008)
      return
    }
    if (tool===9) {
      this.voice('sine',756,55,.24,.14)
      this.voice('sine',96,27,.91,.29,.017,.024)
      this.voice('noise',1920,86,.74,.72,.01,.023)
      this.voice('triangle',336,91,.51,.06,.053,.08)
      return
    }
    if (tool>2 && tool!==5) return
    const power = tool===5 ? 1.27 : [.8, .49, 1.17][tool]
    const grit = Math.min(1, .38 + Math.sqrt(count) / 22) * power
    if (tool === 0) {
      // Let the surface speak first, then the shock through the handle.
      // Leave space for the material-specific resonance and loose debris.
      const crack = glass.has(material) ? 7650 : metal.has(material) ? 4680 :
        masonry.has(material) ? 3230 : soft.has(material) ? 885 : 2110
      this.voice('noise', vary(crack), crack * .24, .077, .4, 0, .001, 0, .79)
      this.voice('triangle', vary(193), 77, .237, .11, .002, .002)
      this.voice('sine', vary(106, .07), 39, .475, .255, .004, .008)
    } else {
      this.voice('sine', vary(152), 43, .23, .23 * power)
      this.voice('noise', 2060, 302, .11, .56 * power, 0, .001, 0, .62)
    }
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

  // Keep the fracture and the subsequent landing on separate clocks.
  // A large nearby impact can break through a quieter one once per window.
  fallSource(landing,weight,point,player) {
    if (!this.ctx || this.paused || this.muted || !(weight>0)) return
    let d=0, pan=0
    if(point && player) {
      const x=point[0]-player.x, z=point[2]-player.z, yaw=player.yaw??0
      d=Math.hypot(x,point[1]-player.y-(player.eyeHeight??1.65),z)
      pan=.82*(x*Math.cos(yaw)+z*Math.sin(yaw))/Math.hypot(x,z,1.35)
    }
    const size=Math.cbrt(weight/(weight+900))
    const power=size/(1+(d/(5+size*17))**2)
    if(power<.025) return
    const now=this.ctx.currentTime, channel=Number(landing)
    const recent=this.falls[channel]
    if(recent && now<recent.until) {
      if(recent.raised || power<2.2*recent.power) return
      recent.raised=true
    } else this.falls[channel]={until:now+(landing?.115:.18),power}
    // Let high-frequency detail fall away before the low rumble.
    const clarity=1/(1+d*.032), delay=d/343
    const play=(type,hz,end,len,volume,at=0,attack=.003,spread=0)=>
      this.voice(type,hz,end,len,power*volume,delay+at,attack,pan+spread)
    return {size,clarity,play}
  }

  tree(landing,point,player,weight=480) {
    const source=this.fallSource(landing,weight,point,player)
    if (!source) return
    const {play,clarity}=source
    if (landing) {
      play('noise', 3100, 670, .85, .8*clarity, 0, .05)
      play('noise', 254, 79, .58, 1.1, .045, .032)
      play('sine', 99, 46, .32, .2, .08)
    } else {
      play('triangle', 246, 94, .64, .12, 0, .056)
      play('noise', 1750, 320, .67, .53*clarity)
    }
    for (let i=0; i<4; i++)
      play('noise', vary(2400,.55), 510, .11, .32*clarity, Math.random()*.37, .001, .3*(Math.random()-.5))
  }

  // Joints that give way inside a wall: a dry snap, and a long groan when a
  // wide seam opens. It is the only warning before the wall comes down.
  crack(faces,id,point,player) {
    if (faces<4) return
    const source=this.fallSource(2,faces*7,point,player)
    if (!source) return
    const {clarity,play}=source, ringing=metal.has(id), wooden=!ringing && !masonry.has(id) && !glass.has(id)
    const snap=ringing ? 2900 : wooden ? 1500 : 2100
    play('noise',vary(snap,.4),snap*.3,.05,.5*clarity,0,.001)
    play('noise',vary(snap*.7,.4),snap*.2,.07,.3*clarity,vary(.05,.5),.001,.2)
    if (faces<24) return
    const groan=vary(ringing ? 168 : wooden ? 118 : 74,.3)
    play('triangle',groan,groan*.72,.7,ringing ? .16 : .11,.02,.09)
    play('noise',vary(260),90,.6,.4,.03,.08)
  }

  collapse(weight=100,id=M.Concrete,point,player,landing=false) {
    const source=this.fallSource(landing,weight,point,player)
    if (!source) return
    const {size,clarity,play}=source
    const brittle=glass.has(id), ringing=metal.has(id)
    const stone=masonry.has(id) || id===M.Shale || id===M.Slate || id===M.Gravel
    const snap=brittle?6810:ringing?3930:stone?2380:soft.has(id)?1150:1670
    play('noise',vary(snap),snap*.24,.09+.13*size,.52*clarity,0,.002)
    if(!landing) {
      // Short rip as a joint lets go, with no ground thump yet.
      play('noise',vary(530),122,.42,.66,.017,.024)
      play('triangle',ringing?546:237,103,.33,.083,.012,.026)
      return
    }
    if(brittle || ringing) {
      const hz=vary(brittle?2930:356,.26)
      for (const r of [1,1.67,2.38]) play('sine',hz*r,hz*r*.986,
        (brittle?.32:.86)/r,(brittle?.07:.105)*clarity/r,.007*r,.002)
    } else if(!stone && !soft.has(id)) play('triangle',vary(226),87,.27,.15,.009)
    // The pressure wave is reserved for heavy landings. Scattered pieces
    // hit at successively wider intervals, losing brightness on each bounce.
    if (size>.28) {
      play('noise',vary(308),69,.18+.92*size,1.36*size,.009,.017)
      play('sine',124-48*size,34,.18+.54*size,.24*size,.019,.012)
    }
    for (let i=1;i<=1+size*5;i++) {
      const hz=vary(snap/(1+.18*i),.32)
      play('noise',hz,hz*.34,.089+.09*size,.47*clarity/(1+.35*i),
        vary(.035*i+.014*i*i,.13),.002,(Math.random()-.5)*.3)
    }
  }

  equip() {
    this.voice('noise', 1210, 290, .217, .25, 0, .064, .33)
    this.voice('noise', 1800, 730, .091, .32, .11, .001)
    this.voice('triangle', 207, 142, .14, .061, .11)
  }
}
