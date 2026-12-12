import { chromium } from 'playwright'
import { preview } from 'vite'
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const out = path.resolve(process.env.SHOTS || '.cache/shots')
await mkdir(out, { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 4219 } })
let browser
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  const monitor = (target) => {
    target.setDefaultTimeout(20000)
    target.on('pageerror', (e) => errors.push(e.message))
    target.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    target.on('response', (r) => {
      // Reload revalidates the cached fonts and stadium textures.
      if (!r.ok() && r.status() !== 304) errors.push(r.url() + ' ' + r.status())
    })
  }
  monitor(page)
  const snap = (name) => page.screenshot({ path: path.join(out, name + '.jpg'), quality: 95 })
  const ready = async (target) => {
    await target.locator('#load').waitFor({ state: 'detached' })
    await target.locator('#go-modes').waitFor()
  }
  const start = async (target, method = 'click', mode = 'match') => {
    await target.locator('#go-modes')[method]()
    const selection = target.locator(`#panel [data-mode="${mode}"]`)
    if (mode !== 'match') await selection[method]()
    assert.equal(await selection.getAttribute('aria-pressed'), 'true')
    await target.locator('#start-game')[method]()
    await target.locator('#hub').waitFor({ state: 'hidden' })
    await target.locator('#clock').waitFor()
  }
  await page.goto(server.resolvedUrls.local[0])
  await ready(page)
  await snap('menu')
  await start(page)
  const label = (id) => page.locator(id).textContent()
  assert.equal(await label('#clock'), '5:00')
  await snap('kickoff')
  await page.keyboard.down('b')
  await page.waitForFunction(() => Number(document.querySelector('#boost').textContent) < 16)
  await snap('turbo')
  await page.waitForFunction(() => document.querySelector('#blue').textContent === '1')
  await page.keyboard.up('b')
  await page.waitForTimeout(410)
  await snap('scored')
  const afterGoal = await label('#clock')
  await page.waitForSelector('#replay', { state: 'visible' })
  await page.waitForTimeout(1010)
  await snap('replay')
  await page.keyboard.press('Space')
  await page.waitForSelector('#replay', { state: 'hidden' })
  assert.equal(await label('#clock'), afterGoal)
  assert.equal(await label('#boost'), '33')
  await page.keyboard.press('c')
  assert.equal(await label('#cam span'), 'KAMERA AUTA')
  await page.keyboard.press('m')
  await page.keyboard.press('h')
  await page.waitForSelector('#menu[open]')
  await page.click('#practice')
  await page.waitForFunction(() => document.querySelector('#clock').textContent === '∞')
  await page.keyboard.press('Space')
  await page.waitForTimeout(140)
  await page.keyboard.down('w')
  await page.keyboard.press('Space')
  await page.waitForTimeout(235)
  await snap('flip')
  await page.keyboard.up('w')
  for (const [key, name] of [
    ['1', 'PROWADZENIE'],
    ['2', 'PODANIE'],
    ['3', 'LOB'],
    ['t', 'TRENING'],
  ]) {
    await page.keyboard.press(key)
    await page.waitForFunction((value) => document.querySelector('#mode').textContent === value, name)
  }
  await page.keyboard.press('Escape')
  await page.waitForSelector('#menu[open]')
  await page.click('#again')
  await page.waitForFunction(() => document.querySelector('#clock').textContent === '5:00')
  assert.equal(await label('#blue'), '0')
  await page.setViewportSize({ width: 980, height: 570 })
  await page.waitForTimeout(150)
  await snap('compact')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(150)
  await snap('portrait')
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    buttons[1] = { value: 1, pressed: true }
    buttons[3] = { value: 1, pressed: true }
    const pad = { mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  })
  await page.waitForFunction(() => Number(document.querySelector('#boost').textContent) < 25)
  assert.equal(await label('#cam span'), 'KAMERA PIŁKI')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.click('#leave')
  await page.click('#go-garage')
  const custom = [
    '[data-prop="model"][data-value="vector"]',
    '[data-prop="skin"][data-value="nova"]',
    '[data-prop="color"][aria-label="Mięta"]',
    '[data-prop="fx"][data-value="prism"]',
  ]
  for (const selector of custom) {
    await page.click(selector)
    assert.equal(await page.getAttribute(selector, 'aria-pressed'), 'true')
  }
  assert.equal(await page.getAttribute('#test-fx', 'aria-pressed'), 'true')
  // Let the hangar camera turn towards the exhaust for the screenshot.
  await page.waitForTimeout(600)
  await snap('garage')
  await page.click('#test-fx')
  assert.equal(await page.getAttribute('#test-fx', 'aria-pressed'), 'false')
  await page.click('#test-goal')
  await page.waitForSelector('#hub.demo-goal')
  await page.waitForTimeout(330)
  await snap('goal-preview')
  await page.click('#test-goal')
  await page.waitForSelector('#hub:not(.demo-goal)')
  await page.click('#done')

  // Reload the actual page to verify the saved build through the UI.
  await page.reload()
  await ready(page)
  assert.equal(await label('#show-car strong'), 'Vector')
  assert.match(await label('#show-car span'), /Supernowa\s*\/\s*Pryzmat/)
  await page.click('#go-garage')
  for (const selector of custom) assert.equal(await page.getAttribute(selector, 'aria-pressed'), 'true')
  assert.equal(await label('#hue'), 'Mięta')
  await page.keyboard.press('Escape')

  await start(page, 'click', 'golden')
  assert.equal(await label('#clock'), '∞')
  assert.equal(await label('#mode'), 'ZŁOTY GOL')
  assert.equal(await label('#blue'), '0')
  await snap('golden')
  await page.keyboard.down('b')
  await page.waitForFunction(() => document.querySelector('#blue').textContent === '1')
  await page.keyboard.up('b')
  assert.equal(await label('#orange'), '0')
  await page.click('#skip')
  await page.waitForSelector('#menu[open]')
  assert.equal(await label('#title'), 'Wygrana!')
  assert.match(await label('#scoreline'), /Złoty gol.*1 – 0.*\+115 PD/)
  await page.click('#leave')
  await page.locator('#go-career').waitFor()
  await page.reload()
  await ready(page)
  await page.click('#go-career')
  assert.deepEqual(await page.locator('#panel .record b').allTextContents(), ['1', '1', '1', '0', '0'])
  assert.equal(await label('#panel .progress span'), '115 / 500 PD')
  await snap('career')
  await page.click('#panel [data-page="home"]')
  await page.locator('#go-modes').waitFor()
  assert.equal(await page.getAttribute('#hub', 'data-page'), 'home')
  await page.click('#go-settings')
  // The earlier M shortcut muted the profile. Re-enable audio and verify
  // that navigating the mixer doesn't change the selected car or game.
  const sound = page.locator('[data-setting="muted"]')
  assert.equal(await sound.getAttribute('aria-pressed'), 'false')
  await sound.click()
  await page.locator('#engineVolume').focus()
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.inputValue('#engineVolume'), '74')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'effectsVolume')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('m')
  await page.reload()
  await ready(page)
  await page.click('#go-settings')
  assert.equal(await sound.getAttribute('aria-pressed'), 'false')
  await sound.click()
  assert.equal(await page.inputValue('#engineVolume'), '74')
  assert.equal(await page.inputValue('#effectsVolume'), '86')
  await snap('mixer')
  await page.click('[data-setting="replays"]')
  await page.click('[data-setting="lowPower"]')
  await page.click('#done')
  await page.click('#go-modes')
  await page.click('[data-mode="rush"]')
  await page.click('[data-value="hard"]')
  await page.click('#start-game')
  assert.equal(await label('#clock'), '1:30')
  assert.equal(await label('#boost'), '100')
  await page.keyboard.press('Escape')
  await page.click('#leave')
  await start(page, 'click', 'striker')
  assert.equal(await label('#clock'), '1:00')
  assert.equal(await label('#mode'), 'STRZAŁ 1')
  assert.equal(await page.locator('.score.orange').isVisible(), false)
  await page.keyboard.down('b')
  await page.waitForFunction(() => document.querySelector('#mode').textContent === 'STRZAŁ 2')
  await page.keyboard.up('b')
  await snap('striker')
  await page.keyboard.press('Escape')
  await page.click('#leave')
  await page.click('#go-drills')
  await page.click('[data-drill="3"]')
  assert.equal(await label('#mode'), 'LOB')
  await page.close()
  const touch = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  })
  monitor(touch)
  await touch.goto(server.resolvedUrls.local[0])
  await ready(touch)
  await start(touch, 'tap')
  const ctrl = touch.locator('[data-code="KeyB"]')
  await ctrl.waitFor({ state: 'visible' })
  const rect = await ctrl.boundingBox()
  const cdp = await touch.context().newCDPSession(touch)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: rect.x + 10, y: rect.y + 10 }],
  })
  await touch.waitForFunction(() => Number(document.querySelector('#boost').textContent) < 26)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await touch.screenshot({ path: path.join(out, 'touch.jpg') })
  await touch.close()
  assert.deepEqual(errors, [])
  console.log(
    'Passed menu, kickoff, boost, score, replay, pause, controls, training, reset, resize, gamepad, garage, reload, golden goal, career and touch input.',
  )
} finally {
  await browser?.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
