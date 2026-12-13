import { soundtrack } from './music.js'
import { MathUtils, Vector3 } from './math.js'
import { FIELD, MAX_SPEED } from './field.js'
import { makeCrowd } from './crowd-audio.js'
import { makeEngine } from './engine-audio.js'
import { makeMotion } from './motion-audio.js'
import { gain, makeSoundKit } from './sound-kit.js'
import { buttonSound, contact, explosion, resultSound } from './cues.js'
import { makeSamples } from './sfx.js'
import { matchSignals, gameSound } from './signals.js'

const { smoothstep } = MathUtils

function mixer(ctx, profile, volume) {
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -13
  limiter.knee.value = 10
  limiter.ratio.value = 8
  limiter.attack.value = 0.003
  limiter.release.value = 0.105
  // The host scales the finished mix. Its level never changes the
  // compressor response or overwrites the driver's saved preferences.
  const output = gain(ctx.destination, 0.8 * volume)
  limiter.connect(output)
  const master = gain(limiter)
  const scene = gain(master)
  const ui = gain(master),
    engines = gain(scene),
    fx = gain(scene),
    crowd = gain(scene)
  const kit = makeSoundKit(ctx)
  const impacts = gain(fx, 0.9)
  impacts.connect(kit.reflections(fx))
  const engine = gain(engines),
    track = gain(fx)
  function configure() {
    const t = ctx.currentTime
    const silent = profile.muted || document.hidden
    master.gain.setTargetAtTime(silent ? 0 : profile.masterVolume / 80, t, 0.012)
    engines.gain.setTargetAtTime(profile.engineVolume / 75, t, 0.019)
    fx.gain.setTargetAtTime(profile.effectsVolume / 85, t, 0.019)
    ui.gain.setTargetAtTime(profile.effectsVolume / 85, t, 0.019)
    crowd.gain.setTargetAtTime(profile.crowdVolume / 55, t, 0.019)
  }
  configure()
  return { kit, configure, output, master, scene, ui, engine, track, impacts, crowd }
}

// The listener travels with the player. The camera supplies screen-right, so
// panning follows ball cam, the rear view, and the independent replay camera.
export function makeAudio(profile) {
  const right = new Vector3(),
    relative = new Vector3()
  let ctx, mix, engine, motion, stands, blast, sfx
  let music,
    place = 'menu',
    previewing = false
  function musicScene(next) {
    place = next
    previewing = false
    music?.(place, false)
  }
  let volume = 1
  let scene = '',
    duckStart = -1,
    reduction = 0,
    sample = '',
    sampleAt = 0
  const last = new Map()
  const signals = matchSignals()
  function signal(kind) {
    if (audible() && profile.effectsVolume) gameSound(mix.kit, mix.impacts, kind)
  }
  function init() {
    if (!window.AudioContext) return
    if (!ctx) {
      ctx = new AudioContext()
      mix = mixer(ctx, profile, volume)
      if (ctx.createMediaElementSource) music = soundtrack(ctx, mix.master, profile)
      engine = makeEngine(ctx, mix.engine, mix.kit)
      sfx = makeSamples(ctx)
      motion = makeMotion(mix.kit, mix.engine, mix.track, mix.impacts, sfx)
      stands = makeCrowd(ctx, mix.crowd)
    }
    music?.(place)
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume()
  }
  function audible() {
    return ctx && !profile.muted && profile.masterVolume > 0 && !document.hidden
  }
  function enter(next) {
    if (!ctx || scene === next) return
    const t = ctx.currentTime
    scene = next
    reduction = 0
    last.clear()
    motion.stop()
    engine.update(profile.model, 0, 0, true, false)
    stands.update(false, 0)
    if (blast) blast.gain.setTargetAtTime(0, t, 0.024)
    blast = null
    mix.scene.gain.setTargetAtTime(next === 'replay' ? 0.68 : next ? 1 : 0, t, 0.014)
  }
  function stop() {
    sample = ''
    enter('')
  }
  function configure() {
    mix?.configure()
    music?.(place)
    if (!audible()) stop()
  }
  function setVolume(value) {
    if (!Number.isFinite(value)) return
    volume = MathUtils.clamp(value, 0, 1)
    if (mix) mix.output.gain.setTargetAtTime(0.8 * volume, ctx.currentTime, 0.012)
  }
  function dip(amount) {
    const now = ctx.currentTime
    reduction = Math.max(amount, reduction * Math.exp((duckStart - now) / 0.105))
    duckStart = now
  }
  function focus(level) {
    const t = ctx.currentTime
    // Let the motor yield to a nearby impact without pulling the stereo
    // ambience out from under it. A distant touch barely affects the mix.
    const age = t - duckStart
    const depth = reduction * Math.exp(-Math.max(0, age - 0.036) / 0.095)
    const glide = age < 0.037 ? 0.006 : 0.051
    mix.engine.gain.setTargetAtTime(level * 0.75 * (1 - depth), t, glide)
    mix.track.gain.setTargetAtTime(level * 0.81 * (1 - depth * 0.55), t, glide)
  }
  function goal(against) {
    // The generated blast carries the celebration; the procedural
    // explosion stays as the fallback while samples load or go missing.
    if (!sfx?.trigger('explosion', 0.7, 0, 1, mix.impacts)) {
      if (blast) blast.gain.setTargetAtTime(0, ctx.currentTime, 0.024)
      blast = gain(mix.impacts, 0.75)
      explosion(mix.kit, blast, profile.fx, against)
    }
    stands.cheer(true)
  }
  function play(event, match, replay) {
    const { type, p, team, force } = event
    const t = ctx.currentTime
    const local = match.localSlot ?? match.localTeam ?? 0
    const source = event.slot ?? team
    if (type === 'goal') return goal(match.scorer !== (match.localTeam ?? 0))
    if (type === 'pad' && source !== local) return
    const id = type + (source ?? '')
    if (t - last.get(id) < (type === 'scrape' ? 0.11 : 0.041)) return
    last.set(id, t)
    relative.subVectors(p, match.cars[local].p)
    const distance = relative.length()
    const ball = type === 'hit' || type === 'bounce'
    const level = 1 / (1 + distance * (ball ? 0.038 : 0.071))
    const pan = (0.91 * relative.dot(right)) / Math.max(distance, 3)
    const rate = (replay ? 0.84 : 1) * (0.975 + Math.random() * 0.05)
    if (type === 'hit' && force > 10 && !match.training && match.ball.v.length() > 25) stands.cheer(false)
    if (profile.effectsVolume === 0) return
    if (ball) dip(level * (0.13 + 0.41 * smoothstep(force, 4, 21)))
    else if (type === 'demo' || type === 'bump') dip(0.39 * level)
    else if (source === local && (type === 'land' || type === 'jump' || type === 'flip')) dip(0.21)
    // Generated samples carry the frequent impacts; force bends their rate
    // the way the synthesized voices bend pitch. Everything else stays live.
    let kind = ''
    if (type === 'bump') kind = 'crash'
    else if (type === 'hit') kind = force > 10 ? 'shot' : 'touch'
    else if (type === 'bounce' && event.material === 'turf') kind = 'turf'
    const played =
      kind &&
      sfx?.trigger(kind, level * 0.75, pan, rate * (0.84 + 0.32 * smoothstep(force, 2, 27)), mix.impacts)
    if (!played) contact(mix.kit.cue(mix.impacts, level, pan, rate), type, force, event.material)
  }
  function update(match, camera, countdown) {
    signals(match, signal, countdown)
    if (!audible()) return
    const replay = match.phase === 'replay'
    enter(replay ? 'replay' : 'match')
    const car = match.cars[match.localSlot ?? match.localTeam ?? 0],
      speed = car.v.length()
    const scoring = match.phase === 'goal'
    const attacking = smoothstep(Math.abs(match.ball.p.z), FIELD.z * 0.48, FIELD.z)
    const excitement = attacking * smoothstep(match.ball.v.length(), 4, 33)
    stands.update(!match.training, scoring ? 1 : excitement)
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    for (const event of match.audioEvents ?? match.events) play(event, match, replay)
    focus(scoring ? 0.34 : 1)
    engine.update(
      profile.model,
      speed,
      car.boosting ? 1 : Math.abs(car.throttle),
      car.onGround,
      !car.demoTime,
    )
    motion.update(match, right)
    motion.boost(car.boosting ? profile.fx : '', speed / MAX_SPEED)
  }

  function audition(key) {
    if (!audible() || key === 'musicVolume') return
    const t = ctx.currentTime
    if (key === 'engineVolume' || key === 'crowdVolume') {
      sample = key
      sampleAt = t
    } else if (t - (last.get('test') ?? -1) > 0.095) {
      last.set('test', t)
      const bus = key === 'masterVolume' ? mix.master : mix.ui
      if (!sfx?.trigger('shot', 0.7, 0, 1, bus)) contact(mix.kit.cue(bus, 0.7), 'hit', 14)
    }
  }
  function preview(mode, scored) {
    if (!audible()) return
    const elapsed = ctx.currentTime - sampleAt
    if (mode || elapsed > 1.15) sample = ''
    const next = mode || sample
    if (previewing !== !!next) {
      previewing = !!next
      music?.(place, previewing)
    }
    const changed = next !== scene
    enter(next)
    if (!next) return
    if (changed) focus(1)
    if (next === 'boost') {
      motion.boost(profile.fx, 0.65)
    } else if (next === 'engineVolume') {
      const gas = smoothstep(elapsed, 0, 0.17) * (1 - smoothstep(elapsed, 0.32, 0.81))
      engine.update(profile.model, 0, gas, false, true)
    } else {
      stands.update(true, 0.95)
      if (next === 'goal' && scored) goal(false)
      if (next === 'crowdVolume' && changed) stands.cheer(false)
    }
  }
  // Navigation clicks and the garage spray ride on samples; the special
  // panel sounds stay synthesized until their own samples arrive.
  const specialized = new Set(['model', 'pause', 'resume', 'back', 'camera', 'launch'])
  function choice(action) {
    if (!audible()) return
    if (action === 'model') audition('engineVolume')
    const kind = action === 'paint' ? 'paint' : specialized.has(action) ? '' : 'click'
    if (!kind || !sfx?.trigger(kind, kind === 'paint' ? 0.35 : 0.3, 0, 1, mix.ui))
      buttonSound(mix.kit, mix.ui, action)
  }
  function finish(won) {
    musicScene('results')
    if (audible()) resultSound(mix.kit, mix.ui, won)
  }
  return {
    init,
    menu: (active) => musicScene(active ? 'menu' : 'match'),
    configure,
    setVolume,
    stop,
    update,
    preview,
    audition,
    choice,
    finish,
  }
}
