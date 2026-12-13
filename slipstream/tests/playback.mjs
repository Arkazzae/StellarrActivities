import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { pathToFileURL } from 'node:url'

const file = process.argv[2]
const server = file ? null : await preview({ preview: { host: '127.0.0.1', port: 4220 } })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1180, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript(() => {
    const source = AudioContext.prototype.createMediaElementSource
    AudioContext.prototype.createMediaElementSource = function (track) {
      window.theme = track
      return source.call(this, track)
    }
    const pad = {
      index: 0,
      id: 'Wireless Controller (Vendor: 054c Product: 09cc)',
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    }
    window.controller = pad
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  })
  const button = (n, pressed) =>
    page.evaluate(
      ([i, value]) => {
        controller.buttons[i] = { pressed: value, value: Number(value) }
      },
      [n, pressed],
    )
  const track = (seconds) =>
    page.waitForFunction(
      (length) => !theme.paused && theme.currentTime > 0.08 && Math.abs(theme.duration - length) < 0.05,
      seconds,
    )
  const waitText = (selector, text) =>
    page.waitForFunction(
      ([selector, text]) => document.querySelector(selector)?.textContent === text,
      [selector, text],
    )
  const goal = async () => {
    await button(1, true)
    await waitText('#blue', '1')
    await button(1, false)
    await page.waitForSelector('#replay')
    assert.match(await page.textContent('#skip'), /✕/)
    await button(0, true)
    await page.waitForSelector('#replay', { state: 'hidden' })
    await button(0, false)
  }
  await page.goto(file ? pathToFileURL(file).href : server.resolvedUrls.local[0])
  await page.waitForSelector('#load', { state: 'detached' })
  await page.click('#go-settings')
  await track(201.56)
  await waitText('#now-playing', 'Euphoric Ascent')
  // Seek to each actual end to exercise native media events and playlist wrap.
  for (const [seconds, title] of [
    [209.88, 'Where the Colors Change'],
    [246.0, 'We Come Alive'],
    [201.56, 'Euphoric Ascent'],
  ]) {
    await page.evaluate(() => {
      theme.currentTime = theme.duration - 0.18
    })
    await track(seconds)
    await waitText('#now-playing', title)
  }
  await page.click('[data-prop="locale"][data-value="en"]')
  await page.click('#done')
  await page.click('#go-modes')
  await page.click('#start-game')
  await page.waitForFunction(() => theme.paused)
  await waitText('#cam span', 'BALL CAM')
  await goal()
  const clock = await page.textContent('#clock')
  for (const signal of ['3', '2', '1', 'START!']) {
    await waitText('#race-count', signal)
    assert.equal(await page.textContent('#clock'), clock)
  }
  await button(9, true)
  await page.waitForSelector('#menu[open]')
  await button(9, false)
  assert.match(await page.textContent('#menu .commands'), /R2/)
  await page.click('#leave')
  await page.click('#go-modes')
  await page.click('[data-mode="golden"]')
  await page.click('#start-game')
  await goal()
  await page.waitForSelector('#menu[open]')
  await waitText('#title', 'Victory!')
  await track(209.88)
  const played = await page.evaluate(() => theme.currentTime)
  await page.click('#leave')
  await page.click('#go-settings')
  await waitText('#now-playing', 'Where the Colors Change')
  assert.ok((await page.evaluate(() => theme.currentTime)) > played)
  await page.click('[data-setting="musicInGame"]')
  await page.click('#done')
  await page.click('#go-modes')
  await page.click('#start-game')
  await page.waitForTimeout(600)
  await track(209.88)
  assert.ok((await page.evaluate(() => theme.currentTime)) > played)
  await page.keyboard.press('m')
  await page.waitForFunction(() => theme.paused)
  await page.keyboard.press('m')
  await track(209.88)
  assert.deepEqual(errors, [])
  console.log(
    'Passed all three tracks, album loop, PS4 replay skip, kickoff countdown, EN results, continuous menu playback, match audio and mute.',
  )
} finally {
  await browser.close()
  server?.httpServer.close()
}
