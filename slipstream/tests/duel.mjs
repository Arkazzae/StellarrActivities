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
  async function driver(url = origin, locale = 'pl-PL') {
    const page = await browser.newPage({ locale, viewport: { width: 1100, height: 690 } })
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
  if (process.env.REPLAY === '1') await playReplay(driver)
  else if (process.env.TEAMS === '1') await playTeams(driver)
  else await playDuel(driver)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.close()
  personal?.server.close()
  await rm(dir, { recursive: true, force: true })
}

async function playDuel(driver) {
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
  console.log('Leave, seat release and reclaim, profile reload and personal mode OK')
}

async function playTeams(driver) {
  const format = '[data-prop="teamSize"][data-value="2"]'
  const duration = '[data-prop="duration"][data-value="120"]'
  const players = []
  for (let i = 0; i < 3; i++) {
    const p = await driver(undefined, i === 1 ? 'en-GB' : 'pl-PL')
    players.push(p)
    assert.equal(await p.get('html').getAttribute('lang'), i === 1 ? 'en' : 'pl')
    await p.click('#go-duel')
    if (!i) {
      await p.click(format)
      await p.click(duration)
    }
    await p.get(format + '[aria-pressed="true"]').waitFor()
    await p.get(duration + '[aria-pressed="true"]').waitFor()
    assert.equal(await p.get(format).isDisabled(), i !== 0)
  }
  for (const [i, p] of players.entries()) {
    await p.get('#ready-count').filter({ hasText: '/3' }).waitFor()
    await p.get('.driver[data-slot="3"]').filter({ hasText: 'Bot' }).waitFor()
    assert.ok(await p.get('#overlay').isHidden())
    await p.snap('teams-lobby-' + i)
    await p.click('#race-ready')
  }
  for (const [i, p] of players.entries()) {
    await p.get('#overlay').waitFor()
    assert.equal(await p.get('#overlay').getAttribute('data-side'), String(i % 2))
    await p.get('#race-count').waitFor({ state: 'hidden' })
    await p.snap('teams-match-' + i)
  }
  // The third person's car shares the host's colour but has its own boost.
  const guest = players[2]
  await guest.page.keyboard.down('w')
  await guest.page.keyboard.down('b')
  await guest
    .get('#boost')
    .filter({ hasText: /^(0|[1-9]|1\d)$/ })
    .waitFor()
  await guest.page.keyboard.up('b')
  await guest.page.keyboard.up('w')
  assert.equal(await players[0].get('#boost').innerText(), '33')
  await guest.get('#clock').filter({ hasText: /^1:/ }).waitFor()
  const clocks = await Promise.all(players.map((p) => p.get('#clock').innerText()))
  const seconds = clocks.map((clock) => clock.split(':').reduce((s, n) => 60 * s + Number(n), 0))
  assert.ok(Math.max(...seconds) <= 120 && Math.max(...seconds) - Math.min(...seconds) <= 1, clocks.join('/'))
  await guest.click('#pause')
  await guest.click('#leave')
  for (const [i, p] of players.slice(0, 2).entries()) {
    await p.get('#race-ready').waitFor()
    assert.match(await p.get('#grid-note').textContent(), i ? /left the match/ : /opuścił/)
  }
  console.log('2v2 with three people and a bot, host settings, teammate boost, clocks and leave OK', clocks)
}

async function playReplay(driver) {
  const host = await driver()
  const guest = await driver(undefined, 'en-GB')
  const both = [host, guest]
  const waitBoth = (selector, text, timeout) =>
    Promise.all(both.map((p) => p.get(selector).filter({ hasText: text }).waitFor({ timeout })))
  for (const p of both) {
    await p.click('#go-duel')
    await p.click('#race-ready')
  }
  await Promise.all(both.map((p) => p.get('#overlay').waitFor()))
  // Boost alone accelerates the blue car into the ball. Holding the gas
  // after running out of boost changes the angle at the kickoff.
  await host.page.keyboard.down('b')
  await waitBoth('#blue', /^1$/)
  await host.page.keyboard.up('b')
  await waitBoth('#orange', /^0$/)
  await Promise.all(both.map((p, i) => p.snap('online-goal-' + i)))
  for (const [i, p] of both.entries()) {
    await p.get('#skip').waitFor()
    assert.equal(await p.get('#replay strong').textContent(), i ? 'REPLAY' : 'POWTÓRKA')
  }
  // Wait for the first replay image to reach both compositors.
  await Promise.all(
    both.map((p) =>
      p
        .get('#overlay.replay')
        .evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
        ),
    ),
  )
  const clocks = await Promise.all(both.map((p) => p.get('#clock').innerText()))
  assert.equal(clocks[0], clocks[1])
  await Promise.all(both.map((p, i) => p.snap('online-replay-' + i)))
  console.log('Both players see the goal and replay', clocks)

  await guest.click('#skip')
  await guest
    .get('#mode')
    .filter({ hasText: /OTHER PLAYERS WATCHING REPLAY/ })
    .waitFor()
  assert.ok(await guest.get('#skip').isHidden())
  assert.ok(await host.get('#skip').isVisible())
  await guest.snap('online-skipped')
  assert.ok(await host.get('#skip').isVisible())
  await host.page.keyboard.press('Space')
  for (const label of ['3', '2', '1', 'START!']) {
    await waitBoth('#race-count', label, 2500)
    console.log('Shared restart', label)
  }
  await Promise.all(both.map((p) => p.get('#race-count').waitFor({ state: 'hidden' })))
  for (const p of both) {
    assert.equal(await p.get('#blue').textContent(), '1')
    assert.equal(await p.get('#boost').textContent(), '33')
    assert.ok(await p.get('#skip').isHidden())
  }
}
