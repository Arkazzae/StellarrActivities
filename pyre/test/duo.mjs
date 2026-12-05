// Linked chambers in real browser windows: two, then three players against
// `stellarr dev`, driven over the Chrome DevTools Protocol. No dependencies —
// Node's WebSocket and fetch plus the system chromium. Checks that the edge
// opens, water is conserved across chambers, pause reads as pause, the ring
// agrees in every window and the chamber map shows everyone.
// Run: node test/duo.mjs   (builds dist/, starts its own simulator and browser)
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const log = (...a) => console.log('duo:', ...a);
const WATER = 4; // M.water; the pour below counts on it

function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const port = s.address().port; s.close(() => resolve(port)); });
  });
}
async function waitHttp(url, timeout = 25000) {
  const end = Date.now() + timeout;
  for (;;) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch { /* not up yet */ }
    if (Date.now() > end) throw new Error('timeout waiting for ' + url);
    await sleep(150);
  }
}
function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`)));
  });
}
async function waitFor(fn, label = '', timeout = 20000, step = 200) {
  const end = Date.now() + timeout;
  for (;;) {
    if (await fn()) return;
    if (Date.now() > end) throw new Error('timeout waiting for ' + (label || 'a page condition'));
    await sleep(step);
  }
}

// A tiny CDP client over the browser WebSocket; flat sessions route by id.
class CDP {
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.pending = new Map(); this.listeners = [];
    ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.id !== undefined && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? reject(new Error(m.error.message)) : resolve(m.result);
      } else for (const fn of this.listeners) fn(m);
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('CDP connect failed')), { once: true });
    });
    return new CDP(ws);
  }
  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  on(fn) { this.listeners.push(fn); }
}

// One player = one tab (fresh sessionStorage = fresh identity). The activity
// runs in a cross-origin iframe: an OOPIF target when site isolation is on,
// an execution context of the page when it is off. Support both.
async function newPlayer(browser, url, frameOrigin) {
  const { targetId } = await browser.send('Target.createTarget', { url });
  const { sessionId: page } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  let frameSession = null;
  const contexts = new Map();
  browser.on(m => {
    if (m.sessionId !== page) return;
    // The shell has exactly one iframe (the activity). Its target attaches
    // before the URL commits, so match the type, not the address.
    if (m.method === 'Target.attachedToTarget' && m.params.targetInfo.type === 'iframe')
      frameSession = m.params.sessionId;
    if (m.method === 'Runtime.executionContextCreated') contexts.set(m.params.context.id, m.params.context);
  });
  await browser.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, page);
  await browser.send('Runtime.enable', {}, page);
  // Headless backgrounds every tab but the last; the activity must keep its
  // frames running in all of them, so emulate focus and an active lifecycle.
  await browser.send('Emulation.setFocusEmulationEnabled', { enabled: true }, page);
  await browser.send('Page.setWebLifecycleState', { state: 'active' }, page).catch(() => {});
  const evaluate = async expression => {
    const contextId = frameSession ? undefined : [...contexts.values()].find(c => c.origin.startsWith(frameOrigin))?.id;
    if (!frameSession && contextId === undefined) throw new Error('activity frame not ready');
    const r = await browser.send('Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true, ...(contextId !== undefined ? { contextId } : {}) },
      frameSession ?? page);
    if (r.exceptionDetails) throw new Error('page eval: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
    return r.result.value;
  };
  await waitFor(async () => { try { return await evaluate('!!window.pyre'); } catch { return false; } }, 'pyre handle', 30000);
  return { evaluate };
}

const MENU_OPEN = '!!window.pyre && document.getElementById("main-menu").open';
const START_LINKED = `(() => {
  const b = [...document.querySelectorAll('.mm-modes button')].find(x => x.querySelector('b')?.textContent === 'Połączone komory');
  if (!b) return 'no linked button';
  if (b.getAttribute('aria-disabled') === 'true') return 'linked blocked: ' + b.querySelector('small').textContent;
  b.click();
  const start = document.querySelector('[data-mm=start]');
  if (start.getAttribute('aria-disabled') === 'true') return 'start disabled: ' + document.querySelector('.mm-who').textContent;
  start.click();
  return 'ok';
})()`;
const JOIN_RUNNING = `(() => {
  if (document.querySelector('.mm-running').hidden) return false;
  document.querySelector('[data-mm=join]').click();
  return true;
})()`;
const LINKED = 'pyre.linked()';
const WATER_STATS = `(() => {
  const w = pyre.world(), l = pyre.linked();
  let n = 0; for (const k of w.kind) if (k === ${WATER}) n++;
  return { count: n, waiting: l.waiting, outbox: l.outbox };
})()`;

let chrome, sim, profile;
async function main() {
  await run(process.execPath, ['tools/build.mjs'], root);
  const simPort = await freePort(), cdpPort = await freePort();
  profile = await mkdtemp(join(tmpdir(), 'osyp-duo-'));
  // The system chromium on Linux, Chrome where chromium is not installed.
  const chromeBin = [process.env.CHROME_BIN, 'chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    .filter(Boolean).find(c => c.includes('/') ? existsSync(c) : spawnSync('which', [c], { stdio: 'ignore' }).status === 0);
  if (!chromeBin) throw new Error('no chromium or Chrome found; set CHROME_BIN');
  log('browser:', chromeBin);
  sim = spawn(process.execPath, ['node_modules/@stellarr/sdk/cli.js', 'dev', '--dir', 'dist', '--port', String(simPort), '--mode', 'voice'], { cwd: root, stdio: 'ignore' });
  chrome = spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
    // Current headless Chrome gates WebGPU behind SwiftShader on this flag,
    // and --disable-gpu kills the software adapter outright: without both
    // choices the app takes its no-GPU fatal path before window.pyre.
    '--enable-unsafe-swiftshader',
    '--no-first-run', '--no-default-browser-check', '--window-size=1280,800',
    // Every player window must keep running its frames: a backgrounded tab
    // would (correctly) fall silent, and the test could not tell the modes apart.
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=IntensiveWakeUpThrottling,CalculateNativeWinOcclusion',
    `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' });
  try {
    const origin = `http://127.0.0.1:${simPort}`;
    const config = await waitHttp(origin + '/_stellarr/config');
    const { webSocketDebuggerUrl } = await waitHttp(`http://127.0.0.1:${cdpPort}/json/version`);
    const browser = await CDP.connect(webSocketDebuggerUrl);
    const player = () => newPlayer(browser, origin + '/', config.frame);

    // --- Two windows: the host starts linked, the other joins.
    const a = await player();
    await waitFor(() => a.evaluate(MENU_OPEN), 'menu in A');
    const b = await player();
    await waitFor(() => b.evaluate(MENU_OPEN), 'menu in B');
    // A must see B in the room before the mode unlocks ("Potrzebna druga osoba").
    await waitFor(() => a.evaluate(`document.querySelectorAll('.mm-people .avatar').length >= 2`), 'A sees B');
    const started = await a.evaluate(START_LINKED);
    assert.equal(started, 'ok', 'the host can pick Połączone komory and start');
    await waitFor(() => a.evaluate(LINKED), 'linked mode in A');
    // B was in the room when the round started, so it enters automatically;
    // the "Dołącz do gry" button is only for late arrivals (C below).
    await waitFor(() => b.evaluate(LINKED), 'linked mode in B');
    await waitFor(async () => {
      const [la, lb] = await Promise.all([a.evaluate(LINKED), b.evaluate(LINKED)]);
      return la.states.every(s => s === 'open') && lb.states.every(s => s === 'open');
    }, 'both edges open').catch(async error => {
      const dump = `(() => ({ vis: document.visibilityState, focus: document.hasFocus(), linked: pyre.linked(), room: pyre.room(),
        people: [...document.querySelectorAll('.mm-people .avatar')].map(x => x.title) }))()`;
      console.error('A:', JSON.stringify(await a.evaluate(dump)));
      console.error('B:', JSON.stringify(await b.evaluate(dump)));
      throw error;
    });
    const [ia, ib] = await Promise.all([a.evaluate(LINKED), b.evaluate(LINKED)]);
    assert.deepEqual(ia.neighbours, [ib.me, ib.me], 'two chambers make a cylinder');
    assert.deepEqual(ib.neighbours, [ia.me, ia.me]);
    log('OK: two windows, both edges open, cylinder ring');

    // Edge bars name the neighbour and the state, chip graczy is visible.
    // The bars refresh on the 250 ms stats clock, so give them a moment.
    for (const [p, other] of [[a, ib], [b, ia]]) {
      await waitFor(() => p.evaluate(`(() => {
        const text = document.getElementById('edge-left').querySelector('span').textContent;
        return text.includes(${JSON.stringify(other.me.slice(0, 4))}) && text.includes('przejście otwarte');
      })()`), 'edge bar open text');
      const bars = await p.evaluate(`(() => {
        const chip = !document.getElementById('players').hidden;
        const text = s => document.getElementById(s).querySelector('span').textContent;
        return { chip, left: text('edge-left'), right: text('edge-right'),
          hidden: document.getElementById('edge-left').hidden || document.getElementById('edge-right').hidden };
      })()`);
      assert.ok(bars.chip && !bars.hidden, 'players chip and edge bars visible');
      assert.ok(bars.left.includes(other.me.slice(0, 4)) && bars.left.includes('przejście otwarte'), 'left bar: ' + bars.left);
      assert.ok(bars.right.includes(other.me.slice(0, 4)), 'right bar names the neighbour');
    }
    log('OK: edge bars and players chip');

    // --- Conservation: pour a known block of water in A, nothing may vanish
    // or double on the way to B (in-flight messages account for the slack).
    const x0 = 360, x1 = 446, y0 = 80, y1 = 140;
    const poured = (x1 - x0 + 1) * (y1 - y0 + 1);
    await b.evaluate(`pyre.edit({ type: 'scene', scene: 'empty' })`);
    await a.evaluate(`pyre.edit({ type: 'scene', scene: 'empty' });
      pyre.edit({ type: 'rect', x0: ${x0}, y0: ${y0}, x1: ${x1}, y1: ${y1}, erase: false, material: ${WATER}, filled: true })`);
    let min = Infinity, max = -Infinity;
    const end = Date.now() + 20000;
    while (Date.now() < end) {
      const [sa, sb] = await Promise.all([a.evaluate(WATER_STATS), b.evaluate(WATER_STATS)]);
      const total = sa.count + sb.count + sa.waiting + sb.waiting + sa.outbox + sb.outbox;
      min = Math.min(min, total); max = Math.max(max, total);
      await sleep(400);
    }
    // While flowing, the two samples are not simultaneous (a particle counted
    // in A may land in B before B's sample) and messages in flight are counted
    // nowhere — so only a loose band here. The exact check comes at rest.
    assert.ok(max <= poured + 250, `no gross doubling while flowing (max ${max} of ${poured})`);
    assert.ok(min >= poured - 800, `no water lost beyond in-flight slack (min ${min} of ${poured})`);
    // Pause both chambers: nothing steps, nothing lands, the outboxes drain
    // back into the queues — the total freezes and can be counted exactly.
    await a.evaluate(`document.getElementById('play').click()`);
    await b.evaluate(`document.getElementById('play').click()`);
    await sleep(1500);
    const [sa, sb] = await Promise.all([a.evaluate(WATER_STATS), b.evaluate(WATER_STATS)]);
    const total = sa.count + sb.count + sa.waiting + sb.waiting + sa.outbox + sb.outbox;
    assert.equal(sa.outbox + sb.outbox, 0, 'paused outboxes drained');
    assert.equal(total, poured, `every cell of water accounted for at rest (${total} of ${poured})`);
    // The passage conducts: a clear share of the pour is in B. (How fast the
    // pools level out depends on the frame rate headless manages; the engine
    // tests cover equalisation exactly.)
    assert.ok(sb.count + sb.waiting > 250, `water reached the neighbour (${sb.count + sb.waiting})`);
    await a.evaluate(`document.getElementById('play').click()`);
    await b.evaluate(`document.getElementById('play').click()`);
    log(`OK: water conserved (${poured} poured, ${sb.count + sb.waiting} crossed, exact total at rest)`);

    // --- Pause in A reads as pause in B, not silence; the bar says so.
    await a.evaluate(`document.getElementById('play').click()`);
    await waitFor(async () => (await b.evaluate(LINKED)).states.includes('paused'), 'pause seen in B');
    const barPaused = await b.evaluate(`document.getElementById('edge-left').querySelector('span').textContent`);
    assert.ok(barPaused.includes('pauza'), 'bar announces the pause: ' + barPaused);
    await a.evaluate(`document.getElementById('play').click()`);
    await waitFor(async () => (await b.evaluate(LINKED)).states.every(s => s === 'open'), 'resume in B');
    log('OK: pause propagates and the edge bar says so');

    // --- A third window: the ring must agree in all three.
    const c = await player();
    await waitFor(() => c.evaluate(MENU_OPEN), 'menu in C');
    await waitFor(() => c.evaluate(JOIN_RUNNING), 'join button in C');
    await waitFor(() => c.evaluate(LINKED), 'linked mode in C');
    // Presence reaches the three windows at different moments: wait until
    // every one of them has seen the third player, not just A.
    await waitFor(async () => {
      const all = await Promise.all([a.evaluate(LINKED), b.evaluate(LINKED), c.evaluate(LINKED)]);
      return all.every(l => l && l.neighbours[0] && l.neighbours[1] && l.neighbours[0] !== l.neighbours[1]);
    }, 'ring of three in every window');
    const infos = await Promise.all([a.evaluate(LINKED), b.evaluate(LINKED), c.evaluate(LINKED)]);
    const ids = infos.map(i => i.me).sort();
    assert.equal(new Set(ids).size, 3, 'three distinct players');
    for (const info of infos) {
      const at = ids.indexOf(info.me);
      assert.deepEqual(info.neighbours, [ids[(at + 2) % 3], ids[(at + 1) % 3]], `ring agrees for ${info.me}`);
    }
    await waitFor(async () => (await c.evaluate(LINKED)).states.every(s => s === 'open'), 'edges open in C');
    log('OK: three windows, one ring, edges open');

    // --- Chamber map: thumbnails of everyone, names, arrows; read-only.
    await a.evaluate(`document.getElementById('komora').click(); document.querySelector('[data-action=map]').click()`);
    await waitFor(() => a.evaluate(`document.getElementById('chamber-map').open`), 'map dialog open');
    await waitFor(() => a.evaluate(`document.querySelectorAll('#map-ring .map-cell img[src]').length >= 3`), 'map thumbnails', 12000);
    const map = await a.evaluate(`(() => ({
      cells: document.querySelectorAll('#map-ring .map-cell').length,
      arrows: document.querySelectorAll('#map-ring .map-arrow').length,
      names: [...document.querySelectorAll('#map-ring figcaption')].map(f => f.textContent),
    }))()`);
    assert.equal(map.cells, 3, 'map shows three chambers');
    assert.equal(map.arrows, 2, 'arrows between them');
    assert.ok(map.names.every(n => n.startsWith('Player')), 'names on the map');
    await a.evaluate(`document.querySelector('[data-map=close]').click()`);
    log('OK: chamber map shows the ring with thumbnails');

    log('PASS: linked chambers hold up in two and three windows');
  } finally {
    await cleanup();
  }
}

async function cleanup() {
  for (const child of [chrome, sim]) {
    if (!child || child.exitCode !== null || child.signalCode !== null) continue;
    child.kill('SIGTERM');
    await Promise.race([new Promise(resolve => child.once('exit', resolve)), sleep(3000)]);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }
  // Chromium may still be flushing its profile; retry, never mask the result.
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 }).catch(() => {});
}
const watchdog = setTimeout(() => { console.error('duo: FAIL (watchdog, 150 s)'); void cleanup().then(() => process.exit(1)); }, 150_000);
main().then(() => { clearTimeout(watchdog); process.exit(0); }, async error => {
  clearTimeout(watchdog);
  console.error('duo: FAIL:', error.message);
  await cleanup();
  process.exit(1);
});