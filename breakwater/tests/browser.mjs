import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'

// Exercise the built game through the same HUD and controls players use.
// Run after pnpm build. BACKEND=webgl2 forces the fallback renderer.
const backend = process.env.BACKEND || 'auto'
assert.ok(['auto', 'webgpu', 'webgl2'].includes(backend))
const out = path.resolve('.cache/shots', backend)
await mkdir(out, { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 4191 } })
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(45000)
  const errors = new Set()
  page.on('pageerror', error => errors.add(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.add(message.text())
  })
  page.on('response', r => {
    if (!r.ok() && r.status() !== 304) errors.add(r.status() + ' ' + r.url())
  })
  const ui = selector => page.locator(selector)
  const press = key => page.keyboard.press(key)
  const click = selector => ui(selector).click()
  const expectText = (selector, pattern) => ui(selector).filter({ hasText: pattern }).waitFor()
  const snap = async name => {
    await page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
    assert.deepEqual([...errors], [])
  }
  async function ready() {
    await ui('body[data-ready], #retry:not([hidden])').first().waitFor({ state: 'attached' })
    assert.deepEqual([...errors], [])
    await ui('#play').waitFor()
    const info = await ui('#build').textContent()
    assert.match(info, /Zorza\.js.*WEB(GPU|GL2)/i)
    if (backend !== 'auto') assert.ok(info.toLowerCase().includes(backend), info)
    return info
  }
  async function map(name, contract) {
    await page.keyboard.down('Tab')
    await ui('#map').waitFor()
    assert.ok(await ui('#hud').isHidden())
    assert.equal(await ui('.legend span:nth-child(2)').isVisible(), contract)
    // Centre the mouse while the map suppresses camera movement. Otherwise
    // clicking at the crosshair can turn the view in pointer-lock mode.
    await page.mouse.move(683, 384)
    await snap(name)
    await page.keyboard.up('Tab')
    await ui('#hud').waitFor()
  }
  async function pause(mode) {
    await press('KeyP')
    await ui('#pause').waitFor()
    await expectText('#mode', mode)
    assert.ok(await ui('#hud').isHidden())
  }
  async function approachHall(turnMs) {
    // Walking straight slides past the bollard and stops at the west wall
    // of hall 07. The hint disappears at 8 simulation seconds, so even a
    // slow software renderer has time to reach that wall.
    await page.keyboard.down('KeyW')
    await ui('#hint:empty').waitFor({ state: 'attached' })
    await page.keyboard.up('KeyW')
    await page.keyboard.down('ArrowRight')
    await ui('#aim.reach').waitFor()
    await page.waitForTimeout(turnMs)
    await page.keyboard.up('ArrowRight')
    await ui('#aim.reach').waitFor()
  }

  // Hold the first script so even a fast GPU gets a full loading screen
  // in the snapshot. The shipping game never waits for a splash timer.
  const gate = Promise.withResolvers()
  await page.route('**/assets/*.js', async route => {
    await gate.promise
    await route.continue()
  }, { times: 1 })
  try {
    await page.goto(server.resolvedUrls.local[0] + '?backend=' + backend, { waitUntil: 'commit' })
    await ui('#load progress').waitFor()
    await ui('#load img').evaluateAll(images => Promise.all(images.map(image => image.decode())))
    await snap('splash')
  } finally {
    gate.resolve()
  }
  const info = await ready()
  await page.getByRole('heading', { name: 'Breakwater', exact: true }).waitFor()
  await ui('h1 img').evaluate(image => image.decode())
  await snap('menu')
  await click('#home [data-options]')
  await expectText('#controls', /W A S D/)
  await ui('#sens').press('ArrowRight')
  await expectText('#sensValue', '105%')
  await ui('#fov').press('ArrowLeft')
  await expectText('#fovValue', '67°')
  await ui('#motion').uncheck()
  const focusAvailable = await ui('#focus').isVisible()
  if (focusAvailable) await ui('#focus').check()
  await ui('#sound').uncheck()
  await ui('#scale').selectOption('0.75')
  await ui('#weather').selectOption('rain')
  await snap('settings')

  // Reopen the build to verify that settings survive a fresh session.
  await page.reload()
  await ready()
  await click('#home [data-options]')
  assert.equal(await ui('#sens').inputValue(), '105')
  assert.equal(await ui('#fov').inputValue(), '67')
  assert.equal(await ui('#weather').inputValue(), 'rain')
  assert.equal(await ui('#scale').inputValue(), '0.75')
  assert.ok(!await ui('#motion').isChecked())
  if (focusAvailable) assert.ok(await ui('#focus').isChecked())
  assert.ok(!await ui('#sound').isChecked())
  await click('#back')
  await press('KeyM')
  await ui('#mute:not(.off)').waitFor()

  await click('#play')
  await expectText('#counter', /0\/3/)
  await expectText('#slot', '1')
  await press('Digit2')
  await expectText('#name', /Przecinarka/)
  await press('Digit1')
  await expectText('#name', /^Młot$/)
  await snap('contract-rain')
  await map('contract-map', true)
  await pause(/Zlecenie/)
  await snap('pause')
  await click('#pause [data-options]')
  await ui('#weather').selectOption('snow')
  await click('#back')
  await click('#resume')
  await expectText('#counter', /0\/3/)
  await press('KeyF')
  // Give the first snowflakes time to drift down to eye level.
  await page.waitForTimeout(1700)
  await snap('contract-snow')
  await pause(/Zlecenie/)
  await click('#pause [data-home]')

  await click('#home [data-options]')
  assert.equal(await ui('#weather').inputValue(), 'snow')
  await ui('#weather').selectOption('clear')
  if (focusAvailable) await ui('#focus').uncheck()
  await click('#back')
  await click('#free')
  await expectText('#task', /Swobodna rozbiórka/)
  await expectText('#counter', /^0 wokseli$/)
  await map('sandbox-map', false)
  await press('Digit3')
  await expectText('#name', /Młot hydrauliczny/)
  await snap('sandbox')

  await approachHall(195)
  await snap('before')
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForTimeout(800)
  await snap('breach')
  await expectText('#counter', /^[1-9].*wokseli$/)
  const removed = await ui('#counter').textContent()
  await pause(/Swobodna rozbiórka/)
  await click('#pause [data-restart]')
  await expectText('#counter', /^0 wokseli$/)
  await expectText('#slot', '1')
  await snap('restart')

  // Turn a little farther to target the timber siding between the windows.
  // Step back to keep the burning patch and the spray in the frame.
  await press('Digit4')
  await expectText('#name', /^Palnik$/)
  await approachHall(335)
  await page.keyboard.press('KeyS', { delay: 185 })
  await ui('#aim.reach').waitFor()
  await page.mouse.down()
  await page.waitForTimeout(2600)
  await snap('fire')
  await expectText('#counter', /^[1-9].*wokseli$/)
  await page.mouse.up()
  await press('Digit5')
  await expectText('#name', /^Gaśnica$/)
  await page.mouse.down()
  await page.waitForTimeout(800)
  await snap('extinguisher')
  await page.mouse.up()
  await pause(/Swobodna rozbiórka/)
  await click('#pause [data-restart]')
  await expectText('#counter', /^0 wokseli$/)
  await expectText('#slot', '1')
  await pause(/Swobodna rozbiórka/)
  await click('#pause [data-options]')
  await ui('#weather').selectOption('dusk')
  await click('#back')
  await click('#resume')
  await ui('#hud').waitFor()
  await page.waitForTimeout(600)
  await snap('dusk')

  await pause(/Swobodna rozbiórka/)
  await click('#pause [data-home]')
  await expectText('#destination', /Dzielnica Młyńska/)
  await click('#district')
  await page.waitForURL(url => url.searchParams.get('map') === 'city')
  await ready()
  await expectText('#place', /Dzielnica Młyńska/)
  await expectText('#launch', /Swobodna rozbiórka/)
  await click('#play')
  await expectText('#task', /Dzielnica Młyńska/)
  await expectText('#counter', /^0 wokseli$/)
  await snap('city')
  await map('city-map', false)

  // Follow the interaction prompt so both fast and slow renderers stop
  // at the hotel control panel. A restart should rearm the same panel.
  async function approachPanel() {
    await page.keyboard.down('KeyW')
    try {
      await expectText('#prompt', /podpory ogrodu zimowego/i)
    } finally {
      await page.keyboard.up('KeyW')
    }
  }
  await approachPanel()
  await press('KeyE')
  await expectText('#toast', /Hotel.*podpory w ruchu/i)
  await page.waitForTimeout(1800)
  await expectText('#counter', /^[1-9].*wokseli$/)
  await expectText('#hint', /W ruch wprawiono/)
  await snap('collapse')
  await pause(/Swobodna rozbiórka/)
  await click('#pause [data-restart]')
  await expectText('#task', /Dzielnica Młyńska/)
  await expectText('#counter', /^0 wokseli$/)
  await expectText('#slot', '1')
  await approachPanel()
  assert.deepEqual([...errors], [])
  console.log(info, removed, '— menu, settings, weather, contract, maps, controls, pause, sandbox, destruction, fire, extinguisher, district, collapse and restart passed.')
} finally {
  await browser?.close()
  await new Promise(resolve => server.httpServer.close(resolve))
}
