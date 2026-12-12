import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { createServer } from 'vite'

// Use a real stereo Web Audio graph. Suspend rendering between inputs to
// advance the graph clock without depending on wall time or audio hardware.
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await server.listen()
let browser
try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/listen', (route) => route.fulfill({ contentType: 'text/html', body: '<body></body>' }))
  await page.goto(server.resolvedUrls.local[0] + 'listen')
  const result = await page.evaluate(async () => {
    const { makeAudio } = await import('/src/audio.js')
    const { Match, BALL } = await import('/src/game.js')
    const { readProfile } = await import('/src/profile.js')
    const hz = 48000
    let ctx
    window.AudioContext = class extends OfflineAudioContext {
      constructor() {
        super(2, 19 * hz, hz)
        ctx = this
      }
      get state() {
        return 'running'
      }
    }
    const p = readProfile()
    p.crowdVolume = p.engineVolume = 0
    const audio = makeAudio(p)
    const match = new Match('practice')
    const car = match.cars[0]
    const right = [1, 0, 0]
    const camera = { matrixWorld: { elements: right } }
    const models = ['pulsar', 'atlas', 'vector']
    const styles = ['ion', 'prism', 'plasma', 'solar']
    function frame(i) {
      if (i >= 140) {
        if (i === 140) {
          match.training = true
          car.v.setScalar(0)
          car.throttle = 0
          p.masterVolume = 80
          p.crowdVolume = 0
          audio.configure()
        }
        if (i === 143 || i === 153) match.emit('bounce', { p: car.p }, 26, i === 143 ? 'post' : 'turf')
        if (i === 164) {
          match.ball.p.copy(car.p).setY(BALL)
          match.ball.v.z = -10
          match.ball.spin.x = -6
        }
        if (i === 171) match.ball.p.y = 5
        if (i === 180) car.boosting = true
        audio.update(match, camera)
        match.events.length = 0
        return
      }
      if (i === 3 || i === 13) {
        right[0] = i === 3 ? 1 : -1
        match.emit('bounce', { p: car.p.clone().setX(8) }, 27)
      }
      if (i === 24) {
        p.engineVolume = 75
        p.effectsVolume = 0
        car.throttle = 1
        car.v.z = -18
        audio.configure()
      }
      if (i >= 24 && i < 48) p.model = models[Math.floor((i - 24) / 8)]
      if (i === 48) {
        p.engineVolume = 0
        match.emit('hit', car, 24)
        audio.configure()
      }
      if (i === 54) {
        p.crowdVolume = 100
        match.training = false
        audio.configure()
      }
      if (i === 61) {
        p.muted = true
        audio.configure()
        audio.choice('launch')
      }
      if (i < 67) {
        audio.update(match, camera)
        match.events.length = 0
        return
      }
      if (i === 67) {
        p.muted = false
        p.masterVolume = p.effectsVolume = 100
        audio.configure()
      }
      if (i < 91) {
        p.fx = styles[Math.floor((i - 67) / 6)]
        audio.preview('boost', false)
      } else if (i < 123) {
        p.fx = styles[Math.floor((i - 91) / 8)]
        audio.preview('goal', (i - 91) % 8 === 0)
      } else if (i === 123) audio.stop()
      else if (i === 129) {
        p.masterVolume = 0
        audio.configure()
        audio.preview('goal', true)
        audio.choice('launch')
      }
    }
    audio.init()
    frame(0)
    let pending = ctx.suspend(0.1)
    const rendering = ctx.startRendering()
    for (let i = 1; i < 190; i++) {
      await pending
      frame(i)
      if (i < 189) pending = ctx.suspend((i + 1) / 10)
      ctx.resume()
    }
    const samples = await rendering
    const channels = [samples.getChannelData(0), samples.getChannelData(1)]
    let peak = 0
    for (const data of channels) for (const x of data) peak = Math.max(peak, Math.abs(x))
    const rms = (start, duration, channel = 0) => {
      const first = Math.round(start * hz),
        n = Math.round(duration * hz)
      let power = 0
      for (let i = first; i < first + n; i++) power += channels[channel][i] ** 2
      return Math.sqrt(power / n)
    }
    let mid = 0,
      side = 0
    for (let i = Math.round(18.4 * hz); i < 18.95 * hz; i++) {
      mid += (channels[0][i] + channels[1][i]) ** 2
      side += (channels[0][i] - channels[1][i]) ** 2
    }
    return {
      post: rms(14.61, 0.19),
      turf: rms(15.61, 0.19),
      rolling: rms(16.65, 0.33),
      airborne: rms(17.59, 0.36),
      stereo: Math.sqrt(side / mid),
      peak,
      front: [rms(0.3, 0.26), rms(0.3, 0.26, 1)],
      rear: [rms(1.3, 0.26), rms(1.3, 0.26, 1)],
      engines: models.map((_, i) => rms(2.7 + i * 0.8, 0.39)),
      crowd: rms(5.65, 0.36),
      boosts: styles.map((_, i) => rms(6.96 + i * 0.6, 0.3)),
      goals: styles.map((_, i) => rms(9.1 + i * 0.8, 0.3)),
      quiet: [rms(0.08, 0.2), rms(5.15, 0.22), rms(6.46, 0.19), rms(12.62, 0.26), rms(13.45, 0.5)],
    }
  })
  assert.deepEqual(errors, [])
  assert.ok(result.post > 3 * result.turf, 'the goal frame rings out longer than the grass')
  assert.ok(
    result.rolling > 0.004 && result.airborne < 0.0001,
    'rolling sound stops when the ball is in the air',
  )
  assert.ok(
    result.stereo > 0.15 && result.stereo < 1,
    'twin nozzles have stereo width and a solid mono centre',
  )
  const { front, rear, peak, engines, crowd, boosts, goals, quiet } = result
  assert.ok(peak > 0.25 && peak < 0.99, 'no clipping with the mixer at maximum')
  assert.ok(front[1] > 4 * front[0] && rear[0] > 4 * rear[1], 'rear view swaps the stereo image')
  assert.ok(
    engines.every((x) => x > 0.02),
    'each car has an engine',
  )
  assert.ok(crowd > 0.005, 'crowd is independent of engines and effects')
  assert.ok(boosts.every((x) => x > 0.025) && goals.every((x) => x > 0.08), 'four boost and goal previews')
  assert.ok(
    quiet.every((x) => x < 0.0001),
    'channel faders, mute, pause and master silence the mix',
  )
  console.log('Stereo, engine, crowd, boost, goal and mute checks passed. Peak', peak.toFixed(3))
} finally {
  await browser?.close()
  await server.close()
}
