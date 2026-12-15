import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { startLocal } from '../node_modules/@stellarr/sdk/dev/local.js';

// Use the SDK's opaque frame and temporary player saves, including on reload.
const dir = await mkdtemp(join(tmpdir(), 'farm-it-'));
const mode = process.env.MODE ?? 'personal';
const errors = new Set();
let local, browser, page, standalone;
try {
  local = await startLocal('dist', 0, { mode, progressDir: dir, storageDir: dir });
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows'],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(45000);
  if (process.env.BACKEND === 'webgl2') {
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  }
  page.on('pageerror', error => errors.add(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) {
      errors.add(message.text());
      console.error(message.text().slice(0, 400));
    }
  });

  const frame = page.frameLocator('#activity');
  const ui = selector => frame.locator(selector);
  const button = name => frame.getByRole('button', { name, exact: true });
  const scene = size => ui(`canvas[data-renderer="zorza"][data-world-size="${size}"]`).waitFor();
  const check = async () => {
    assert.deepEqual([...errors], []);
    assert.equal(await ui('.farm-save-warning').isVisible(), false);
  };
  await page.goto(local.origin);
  await scene(10);
  if (mode === 'voice') await ui('.farm-isles--menu').waitFor();
  await ui('.farm-menu__primary').click();
  await scene(3);
  const backend = await ui('canvas[data-renderer]').evaluate(canvas =>
    canvas.getContext('webgl2') ? 'webgl2' : canvas.getContext('webgpu') ? 'webgpu' : 'unknown');
  assert.notEqual(backend, 'unknown');
  if (process.env.BACKEND) assert.equal(backend, process.env.BACKEND);
  console.log(mode, backend, 'campaign loaded');
  await button('Uruchom').waitFor();
  await button('Prędkość symulacji 1x').click();
  await button('Przełącz na śledzenie drona').click();
  const editor = ui('#farm-editor-view-code textarea');
  await editor.fill('move(North)\nmove(North)');
  await button('Krok').click();
  await editor.fill('move(South)');
  await button('Krok').click();
  assert.equal(await ui('.farm-hud__position').textContent(), 'Dron (0, 0)');
  await editor.fill('if can_harvest():');
  await editor.press('End');
  await editor.press('Enter');
  await editor.pressSequentially('harvest()');
  const script = 'if can_harvest():\n    harvest()';
  assert.equal(await editor.inputValue(), script);
  await button('Uruchom').click();
  await ui('#farm-resource-Hay').filter({ hasText: /^1$/ }).waitFor();
  await ui('#farm-editor-tab-trial').click();
  await button('Porównaj skrypty').click();
  await ui('.farm-trial__table').waitFor();
  await check();

  const saved = page.waitForResponse(response => response.ok()
    && response.request().postData()?.includes('"saveProgress"'));
  await button('Pauza').click();
  await saved;
  await button('Menu główne').click();
  await ui('.farm-menu__option').filter({ hasText: 'Piaskownica' }).click();
  await scene(10);
  await button('Narzędzia debugowania').click();
  await button('25×').click();
  await button('30×30').click();
  await scene(30);
  await button('Resetuj do startowego 3×3').click();
  await scene(3);
  await check();
  await page.reload();
  await ui('.farm-menu__primary').filter({ hasText: 'Graj dalej' }).click();
  await scene(3);
  await button('Prędkość symulacji 2x').waitFor();
  await button('Przełącz na widok całej farmy').waitFor();
  assert.equal(await editor.inputValue(), script);
  assert.equal(await ui('#farm-resource-Hay').textContent(), '1');
  await check();
  console.log('Script, trial, harvest, sandbox resize and campaign progress after reload passed.');

  if (mode === 'personal') {
    await ui('[aria-label="Wybierz szablon skryptu"]').selectOption('starter_supplies');
    await button('Prędkość symulacji 2x').click();
    await button('Uruchom').click();
    await ui('.farm-hud__objective').filter({ hasText: 'Gotowe do odblokowania' }).click();
    const expanded = page.waitForResponse(response => response.ok()
      && response.request().postData()?.includes('"expand_5"'));
    await button('Odblokuj Wyspa 5×5').click();
    await expanded;
    await button('Zamknij drzewo technologii').click();
    await scene(5);
    await page.reload();
    await ui('.farm-menu__primary').filter({ hasText: 'Marchew i orka' }).click();
    await scene(5);
    await button('Prędkość symulacji 4x').waitFor();
    await check();
    console.log('First expansion and next campaign milestone persisted.');

    // A standalone game must protect an unreadable local save until the player confirms.
    standalone = await preview({ preview: { host: '127.0.0.1', port: 0 } });
    const solo = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    solo.on('pageerror', error => errors.add(error.message));
    await solo.addInitScript(() => {
      if (!localStorage.getItem('farm-it:personal')) localStorage.setItem('farm-it:personal', '{');
    });
    await solo.goto(standalone.resolvedUrls.local[0]);
    const start = solo.locator('.farm-menu__primary');
    const readSave = () => solo.evaluate(() => localStorage.getItem('farm-it:personal'));
    await start.click();
    await solo.getByText('Zostaw zapis').click();
    assert.equal(await readSave(), '{');
    await start.click();
    await solo.getByText('Zacznij od nowa').click();
    await solo.locator('canvas[data-world-size="3"]').waitFor();
    assert.equal(JSON.parse(await readSave()).farm.w, 3);
    await solo.reload();
    await start.filter({ hasText: 'Graj dalej' }).waitFor();
    assert.deepEqual([...errors], []);
    console.log('Damaged local save remained untouched until confirmation.');
  }

  if (mode === 'voice') {
    const guest = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    guest.on('pageerror', error => errors.add(error.message));
    const other = guest.frameLocator('#activity');
    await guest.goto(local.origin);
    await other.locator('.farm-menu__primary').click();
    await other.getByRole('button', { name: 'Archipelag', exact: true }).click();
    await button('Archipelag').click();
    const count = '#farm-archipelago .farm-isles__count';
    await other.locator(count).filter({ hasText: /^0\/60$/ }).waitFor();
    await button('Wylosuj inne zlecenie').click();
    await other.locator(count).filter({ hasText: /^0\/(55|65)$/ }).waitFor();
    await ui('.farm-isles__give:enabled').click();
    await other.locator(count).filter({ hasText: /^1\// }).waitFor();
    await button('Odwiedź').click();
    await ui('.farm-hud__visit').filter({ hasText: 'Kampania 3×3' }).waitFor();
    await ui('.farm-hud__visit button').click();
    await ui('.farm-hud__visit').waitFor({ state: 'hidden' });
    await check();
    console.log('Two players shared an order, delivery and island visit.');
  }
} catch (error) {
  console.error([...errors]);
  if (page) console.error(await page.frameLocator('#activity').locator('body').innerText({ timeout: 1000 }).catch(() => page.url()));
  throw error;
} finally {
  await browser?.close();
  await standalone?.close();
  local?.server.close();
  await rm(dir, { recursive: true, force: true });
}
