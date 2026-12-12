import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { startLocal } from '../node_modules/@stellarr/sdk/dev/local.js'

// Exercise the published SDK, including its sandbox and identity boundaries,
// rather than creating a second Match in the same JavaScript context.
const out = path.resolve(process.env.SHOTS || '.cache/duel')
await mkdir(out, { recursive: true })
const dir = await mkdtemp(path.join(tmpdir(), 'slipstream-'))
const options = { progressDir: dir, storageDir: dir, dedicated: process.env.DEDICATED === '1' }
const { server, origin } = await startLocal('dist', 0, { ...options, mode: 'voice' })
let browser, personal
const errors = []
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args: [
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--enable-unsafe-swiftshader',
    ],
  })
  async function driver(url = origin) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 690 } })
    page.setDefaultTimeout(18000)
    page.on('pageerror', (e) => {
      console.error(e.message)
      errors.push(e.message)
    })
    page.on('console', (m) => {
      if (m.location().url.endsWith('/favicon.ico')) return // Outer simulator page has no favicon.
      if (['error', 'warning'].includes(m.type())) console.log(m.location().url, m.text().slice(0, 200))
      if (m.type() === 'error') errors.push(m.text())
    })
    await page.goto(url)
    const game = page.frameLocator('#activity')
    await game.locator('#go-modes').waitFor()
    await game.locator('#load').waitFor({ state: 'detached' })
    return {
      page,
      get: (query) => game.locator(query),
      click: (query) => game.locator(query).click(),
      snap: (name) => page.screenshot({ path: path.join(out, name + '.jpg'), quality: 92 }),
    }
  }
  const blue = await driver()
  await blue.snap('start')
  await blue.click('#go-duel')
  await blue.click('#race-ready')
  await blue.snap('waiting')
  const orange = await driver()
  await orange.click('#go-garage')
  await orange.click('[data-prop="model"][data-value="atlas"]')
  await orange.click('[data-prop="color"][data-value="16759823"]')
  await orange.click('#done')
  await orange.click('#go-duel')
  await orange.get('.driver.ready').waitFor()
  await orange.snap('lobby')
  await orange.click('#race-ready')
  for (const [i, driver] of [blue, orange].entries()) {
    await driver.get('#overlay').waitFor()
    assert.equal(await driver.get('#overlay').getAttribute('data-side'), String(i))
    await driver.snap('side' + i)
  }
  console.log('Both players entered the same fixture')
  await blue.get('#race-count').waitFor({ state: 'hidden' })
  await orange.get('#race-count').waitFor({ state: 'hidden' })
  await orange.page.keyboard.down('w')
  await orange.page.keyboard.down('b')
  await orange
    .get('#boost')
    .filter({ hasText: /^(0|[1-9]|1\d)$/ })
    .waitFor()
  await orange.page.keyboard.up('b')
  await blue.page.keyboard.down('w')
  await blue.page.keyboard.down('b')
  await blue
    .get('#boost')
    .filter({ hasText: /^(0|[1-9]|1\d)$/ })
    .waitFor()
  await blue.page.keyboard.up('b')
  await blue.page.keyboard.up('w')
  await orange.page.keyboard.up('w')
  await Promise.all([blue.snap('blue'), orange.snap('orange')])
  const clocks = await Promise.all([blue, orange].map((driver) => driver.get('#clock').innerText()))
  const seconds = clocks.map((clock) => clock.split(':').reduce((s, n) => 60 * s + Number(n), 0))
  assert.ok(Math.max(...seconds) < 300 && Math.abs(seconds[0] - seconds[1]) <= 1, clocks.join('/'))
  console.log('Both inputs applied, synchronized clocks', clocks)
  await blue.click('#pause')
  await blue.click('#leave')
  await orange.get('#race-ready').waitFor()
  assert.match(await orange.get('#grid-note').textContent(), /opuścił/)
  await orange.snap('left')
  await orange.click('#release-seat')
  await orange.get('#race-ready').filter({ hasText: 'Zajmij miejsce' }).waitFor()
  await orange.click('#race-ready')
  await orange.get('#release-seat').waitFor()
  await orange.page.reload()
  await orange.click('#go-garage')
  assert.equal(await orange.get('[data-value="atlas"]').getAttribute('aria-pressed'), 'true')
  await orange.page.close()
  await blue.page.close()
  personal = await startLocal('dist', 0, { ...options, mode: 'personal' })
  const solo = await driver(personal.origin)
  assert.equal(await solo.get('#go-duel').count(), 0)
  await solo.click('#go-modes')
  await solo.click('#start-game')
  await solo.get('#overlay').waitFor()
  await solo.snap('solo')
  assert.deepEqual(errors, [])
  console.log('Leave, seat release and reclaim, profile reload and personal mode OK')
} finally {
  await browser?.close()
  server.close()
  personal?.server.close()
  await rm(dir, { recursive: true, force: true })
}
