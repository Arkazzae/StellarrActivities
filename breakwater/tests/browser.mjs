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
const server = await preview({ build: {outDir: process.env.DEMO ? '.cache/demo' : 'dist'}, preview: { host: '127.0.0.1', port: 4191 } })
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    // CHROME_ARGS picks a real GPU for WebGL 2, e.g. --use-angle=gl-egl.
    args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', ...(process.env.CHROME_ARGS || '').split(' ').filter(Boolean)],
  })
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(90000)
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
  async function map(name) {
    await page.keyboard.down('Tab')
    await ui('#map').waitFor()
    assert.ok(await ui('#hud').isHidden())
    assert.ok(await ui('.legend').isVisible())
    // Centre the mouse while the map suppresses camera movement. Otherwise
    // clicking at the crosshair can turn the view in pointer-lock mode.
    await page.mouse.move(683, 384)
    await snap(name)
    if(name==='city-map') {
      await page.mouse.wheel(0,-100)
      await expectText('#mapHelp',/2×/)
      await page.mouse.wheel(0,-100)
      await expectText('#mapHelp',/4×/)
      await press('ArrowRight')
      await snap('close-map')
    }
    await page.keyboard.up('Tab')
    await ui('#hud').waitFor()
  }
  async function pause(mode) {
    await press('KeyP')
    await ui('#pause').waitFor()
    await expectText('#mode', mode)
    assert.ok(await ui('#hud').isHidden())
  }
  async function approachKiosk() {
    // The covered tram stop on the right is a fixed corner. Sliding
    // against it gives the same target at every rendering speed.
    await page.keyboard.down('KeyD')
    try {
      await ui('#aim.reach').waitFor()
      await page.waitForTimeout(1250)
    } finally { await page.keyboard.up('KeyD') }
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
  await expectText('#performance', /FPS/)
  assert.equal(await ui('#preset').inputValue(), 'high')
  await ui('#preset').selectOption('low')
  assert.equal(await ui('#scale').inputValue(),'0.75')
  assert.equal(await ui('#shadows').inputValue(),'off')
  assert.equal(await ui('#fire').inputValue(),'low')
  assert.ok(!await ui('#ao').isChecked())
  await ui('#preset').selectOption('medium')
  assert.equal(await ui('#shadows').inputValue(),'sun')
  assert.equal(await ui('#particles').inputValue(),'medium')
  await ui('#dynamic').check()
  await ui('#autoScale').waitFor()
  assert.ok(await ui('#scale').isDisabled())
  assert.equal(await ui('#preset').inputValue(),'custom')
  await ui('#sharpen').press('ArrowRight')
  await expectText('#sharpenValue', '55%')
  await ui('#toneMapper').selectOption('neutral')
  await ui('#exposure').press('ArrowRight')
  await expectText('#exposureValue', '+0.1 EV')
  await click('#resetGraphics')
  assert.equal(await ui('#preset').inputValue(),'high')
  assert.ok(!await ui('#dynamic').isChecked())
  assert.ok(await ui('#sharpen').isDisabled())
  assert.equal(await ui('#toneMapper').inputValue(),'aces')
  assert.equal(await ui('#exposure').inputValue(),'0')
  await ui('#fps').check()
  await ui('#toneMapper').selectOption('agx')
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
  await page.keyboard.down('KeyH')
  await ui('#menu.preview').waitFor({state:'attached'})
  await snap('settings-preview')
  await page.keyboard.up('KeyH')
  await ui('#menu:not(.preview)').waitFor()

  // Reopen the build to verify that settings survive a fresh session.
  await page.reload()
  await ready()
  await click('#home [data-options]')
  assert.equal(await ui('#sens').inputValue(), '105')
  assert.equal(await ui('#fov').inputValue(), '67')
  assert.equal(await ui('#weather').inputValue(), 'rain')
  assert.equal(await ui('#scale').inputValue(), '0.75')
  assert.equal(await ui('#preset').inputValue(),'custom')
  assert.equal(await ui('#toneMapper').inputValue(),'agx')
  assert.ok(await ui('#fps').isChecked())
  assert.ok(!await ui('#motion').isChecked())
  if (focusAvailable) assert.ok(await ui('#focus').isChecked())
  assert.ok(!await ui('#sound').isChecked())
  await click('#back')
  await press('KeyM')
  await ui('#mute:not(.off)').waitFor()

  await click('#play')
  await expectText('#frameMeter', /FPS/)
  await expectText('#counter', /^0 voxels$/)
  await expectText('#slot', '1')
  await press('Digit2')
  await expectText('#name', /Circular saw/)
  await press('Digit1')
  await expectText('#name', /^Sledgehammer$/)
  await snap('city-rain')
  await map('rain-map')
  await pause(/Free demolition/)
  await snap('pause')
  await click('#pause [data-options]')
  await click('#resetGraphics')
  assert.equal(await ui('#sens').inputValue(),'105')
  assert.equal(await ui('#fov').inputValue(),'68')
  assert.ok(!await ui('#motion').isChecked())
  assert.ok(!await ui('#fps').isChecked())
  await ui('#weather').selectOption('snow')
  await click('#back')
  await click('#resume')
  await expectText('#counter', /^0 voxels$/)
  await press('KeyF')
  // Give the first snowflakes time to drift down to eye level.
  await page.waitForTimeout(1700)
  await snap('city-snow')
  await pause(/Free demolition/)
  await click('#pause [data-home]')

  await click('#home [data-options]')
  assert.equal(await ui('#weather').inputValue(), 'snow')
  await ui('#weather').selectOption('clear')
  if (focusAvailable) await ui('#focus').uncheck()
  await click('#back')
  await click('#play')
  await expectText('#task', /Mill District/)
  await expectText('#counter', /^0 voxels$/)
  for(const [key,name] of [[6,'Hydraulic crusher'],[7,'Tunnel borer'],[8,'Gravity grip'],[9,'Cutting laser'],[0,'Pulse charge']]) {
    await press('Digit'+key)
    await expectText('#name',name)
  }
  await press('Digit3')
  await expectText('#name', /Jackhammer/)
  await snap('sandbox')

  await approachKiosk()
  await snap('before')
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForTimeout(800)
  await snap('breach')
  await expectText('#counter', /^[1-9].* voxels?$/)
  const removed = await ui('#counter').textContent()
  await pause(/Free demolition/)
  await click('#pause [data-restart]')
  await expectText('#counter', /^0 voxels$/)
  await expectText('#slot', '1')
  await snap('restart')

  // Turn along the enamelled panels of the stop. They are metal, so the
  // torch cuts them and nothing catches fire.
  await press('Digit4')
  await expectText('#name', /^Blowtorch$/)
  await approachKiosk()
  await page.keyboard.press('ArrowRight', { delay: 370 })
  await ui('#aim.reach').waitFor()
  await page.mouse.down()
  await page.waitForTimeout(2600)
  await snap('torch')
  await expectText('#counter', /^[1-9].* voxels?$/)
  await page.mouse.up()
  await press('Digit5')
  await expectText('#name', /^Extinguisher$/)
  await page.mouse.down()
  await page.waitForTimeout(800)
  await snap('extinguisher')
  await page.mouse.up()
  await pause(/Free demolition/)
  await click('#pause [data-restart]')
  await expectText('#counter', /^0 voxels$/)
  await expectText('#slot', '1')
  await pause(/Free demolition/)
  await click('#pause [data-options]')
  await ui('#weather').selectOption('dusk')
  await click('#back')
  await click('#resume')
  await ui('#hud').waitFor()
  await page.waitForTimeout(600)
  await snap('dusk')

  await pause(/Free demolition/)
  await click('#pause [data-home]')
  assert.equal(await ui('#district,#destination,#free,#time,#end,#waypoint').count(),0)
  await expectText('#place', /Mill District/)
  await expectText('#launch', /Free demolition/)
  await click('#play')
  await expectText('#task', /Mill District/)
  await expectText('#counter', /^0 voxels$/)
  await snap('city')
  await map('city-map')
  await expectText('#prompt', /Enter.*Hatchback/)
  await press('KeyE')
  await expectText('#prompt', /Exit vehicle/)
  await expectText('#name', /Hatchback.*0 km/)
  await page.keyboard.down('KeyW')
  await expectText('#name', /[1-9]\d km/)
  await snap('driving')
  await page.keyboard.up('KeyW')
  await page.keyboard.down('Space')
  await expectText('#name', /·\s+0 km/)
  await page.keyboard.up('Space')
  await press('KeyE')
  await expectText('#name', /^Sledgehammer$/)
  await pause(/Free demolition/)
  await click('#pause [data-restart]')
  await expectText('#counter', /^0 voxels$/)

  // The path passes the side of the panel. Check the HUD each animation
  // frame so a long gap between locator polls cannot skip the prompt.
  async function approachPanel() {
    await expectText('#prompt', /Enter.*Hatchback/)
    // A slow frame can land between the key press and the first observer.
    // Wait for pointer lock after restart, then stop on the HUD update.
    await page.waitForFunction(()=>document.pointerLockElement || !document.querySelector('#toast').textContent)
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const prompt=document.querySelector('#prompt')
      const walk=type=>document.dispatchEvent(new KeyboardEvent(type,{code:'KeyW',key:'w'}))
      const watcher=new MutationObserver(()=>{
        if(/winter garden supports/i.test(prompt.textContent)) finish(true)
      })
      const timer=setTimeout(()=>finish(false),12000)
      function finish(found) {
        watcher.disconnect()
        clearTimeout(timer)
        walk('keyup')
        if(found) resolve()
        else reject(new Error('No support panel on approach: '+document.body.innerText))
      }
      watcher.observe(prompt,{subtree:true,childList:true})
      walk('keydown')
    }))
    await expectText('#prompt', /winter garden supports/i)
  }
  await approachPanel()
  await press('KeyE')
  await expectText('#toast', /Hotel.*Retracting supports/i)
  await page.waitForTimeout(1800)
  await expectText('#counter', /^[1-9].* voxels?$/)
  await expectText('#hint', /voxels displaced/)
  await snap('collapse')
  await pause(/Free demolition/)
  await click('#pause [data-restart]')
  await expectText('#task', /Mill District/)
  await expectText('#counter', /^0 voxels$/)
  await expectText('#slot', '1')
  await approachPanel()

  // The other map opens in a fresh page and stays chosen after a reload.
  await pause(/Free demolition/)
  await click('#pause [data-home]')
  await ui('[data-map=mill][aria-pressed=true]').waitFor()
  await click('[data-map=mole]')
  await expectText('#place', /Copper Mole/)
  await ready()
  assert.equal(new URL(page.url()).searchParams.get('map'),'mole')
  await snap('mole-menu')
  await page.goto(server.resolvedUrls.local[0] + '?backend=' + backend)
  await ready()
  await expectText('#place', /Copper Mole/)
  await click('#play')
  await expectText('#task', /Copper Mole/)
  await expectText('#counter', /^0 voxels$/)
  await snap('mole')
  await map('mole-map')
  await pause(/Free demolition/)
  await click('#pause [data-home]')
  await click('[data-map=mill]')
  await expectText('#place', /Mill District/)
  await ready()
  assert.deepEqual([...errors], [])
  console.log(info, removed, '— menu, settings, weather, city map, controls, pause, sandbox, destruction, fire, extinguisher, district, collapse and restart passed.')
} finally {
  await browser?.close()
  await new Promise(resolve => server.httpServer.close(resolve))
}
