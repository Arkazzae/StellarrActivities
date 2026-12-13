import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4221 } })
const errors = []
let browser

async function start(touch = false) {
  const page = await browser.newPage({
    viewport: touch ? { width: 844, height: 390 } : { width: 1440, height: 900 },
    isMobile: touch,
    hasTouch: touch,
  })
  page.setDefaultTimeout(20000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('#load').waitFor({ state: 'detached' })
  const activate = touch ? 'tap' : 'click'
  await page.locator('#go-modes')[activate]()
  await page.locator('#start-game')[activate]()
  await page.locator('#clock').waitFor()
  assert.equal(await page.textContent('#clock'), '5:00')
  return page
}

try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await start()
  const menu = page.locator('#menu[open]')
  const clockChanged = (time) =>
    page.waitForFunction((previous) => document.querySelector('#clock').textContent !== previous, time)

  // The clock already stands still at kickoff. Start driving before testing pause.
  await page.keyboard.down('w')
  await clockChanged('5:00')
  await page.keyboard.up('w')
  await page.keyboard.press('Escape')
  await menu.waitFor()
  assert.equal(await page.evaluate(() => document.activeElement.id), 'resume')
  const frozen = await page.textContent('#clock')
  await menu.locator('#pause-settings').click()
  const music = menu.locator('[data-volume="musicVolume"]')
  await music.waitFor()
  assert.equal(await music.inputValue(), '45')
  const pace = menu.locator('[data-range="cameraPace"]')
  assert.equal(await pace.inputValue(), '85')
  await pace.focus()
  await page.keyboard.press('ArrowLeft')
  assert.equal(await pace.inputValue(), '84')
  const comfort = menu.locator('[data-setting="comfortCamera"]')
  assert.equal(await comfort.getAttribute('aria-pressed'), 'true')
  await comfort.click()
  assert.equal(await comfort.getAttribute('aria-pressed'), 'false')
  assert.equal(await pace.isVisible(), false)
  await comfort.click()
  assert.equal(await pace.inputValue(), '84')
  const ballCam = menu.locator('[data-setting="ballCam"]')
  assert.equal(await ballCam.getAttribute('aria-pressed'), 'true')
  await ballCam.click()
  assert.equal(await ballCam.getAttribute('aria-pressed'), 'false')
  await menu.locator('[data-prop="locale"][data-value="en"]').click()
  assert.equal(await page.getAttribute('html', 'lang'), 'en')
  await page.keyboard.press('Escape')
  await menu.locator('#resume').waitFor()
  assert.equal(await music.isVisible(), false)
  await menu.locator('#pause-controls').click()
  await menu.locator('[data-prop="device"][data-value="ps"]').click()
  const commands = menu.locator('.commands')
  await commands.waitFor()
  assert.match(await commands.textContent(), /R2/)
  // Cross a full second even on fast machines so a running clock would change.
  await page.waitForTimeout(1100)
  await page.keyboard.press('Escape')
  await menu.locator('#resume').waitFor()
  assert.equal(await commands.isVisible(), false)
  assert.deepEqual(await menu.locator('#pause-keys kbd').allTextContents(), ['↑ ↓', 'Enter', 'Esc'])
  assert.match(await menu.locator('#pause-keys').textContent(), /Esc Resume$/)
  assert.equal(await page.textContent('#clock'), frozen)
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  assert.equal(await page.textContent('#cam span'), 'CAR CAM')
  await clockChanged(frozen)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('Escape')
  await menu.waitFor()
  assert.equal(await menu.locator('.pause-layout').evaluate((e) => getComputedStyle(e).animationName), 'none')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'pause-settings')
  await page.keyboard.press('Enter')
  assert.equal(await pace.inputValue(), '84')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  await page.close()

  const mobile = await start(true)
  const dialog = mobile.locator('#menu[open]')
  await mobile.tap('#pause')
  await dialog.locator('#pause-settings').tap()
  await dialog.locator('[data-volume="musicVolume"]').waitFor()
  await dialog.locator('#pause-back').tap()
  await dialog.locator('#resume').tap()
  await dialog.waitFor({ state: 'hidden' })
  await mobile.locator('#pause').waitFor()
  await mobile.close()
  assert.deepEqual(errors, [])
  console.log(
    'Passed pause focus, settings, language, PS4 controls, frozen clock, resume and touch navigation.',
  )
} finally {
  await browser?.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
