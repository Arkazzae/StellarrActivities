import { strict as assert } from 'node:assert'
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { startLocal } from '../node_modules/@stellarr/sdk/dev/local.js'

// Two independent SDK identities, the built activity, and only the controls
// and HUD available to players. No privileged game state or transport mocks.
const out = path.resolve(process.env.SHOTS || '.cache/room')
await mkdir(out, { recursive:true })
const dir = await mkdtemp(path.join(tmpdir(),'breakwater-room-'))
const errors = new Set(), players = [], conflicts = []
let browser, local

async function join(name) {
  const page = await browser.newPage({locale:'en-US',viewport:{width:900,height:600}})
  page.setDefaultTimeout(90000)
  page.on('pageerror',error=>errors.add(name+' '+error.message))
  page.on('console',message=>{
    if (message.type() !== 'error' || message.location().url.endsWith('/favicon.ico')) return
    // The local simulator's rejected heartbeats are checked by body below.
    if (message.location().url.endsWith('/_stellarr/dev/room') && /409 \(Conflict\)/.test(message.text())) return
    errors.add(name+' '+message.text())
    console.error(name,message.location().url,message.text().slice(0,200))
  })
  page.on('response',response=>{
    if (response.status() === 409 && response.url().endsWith('/_stellarr/dev/room'))
      conflicts.push(response.text().then(reason=>{
        // A slow frame can miss the simulator's five-second heartbeat. The
        // SDK's next poll restores its seat; assert both live roles below.
        if (reason !== 'The frame is disconnected.') errors.add(name+' '+reason)
        else console.warn(name,'missed simulator heartbeat')
      }).catch(error=>errors.add(name+' '+error.message)))
  })
  const frame = page.frameLocator('#activity')
  const ui = selector=>frame.locator(selector)
  const wait = async (selector,hasText)=>{
    await ui(selector).filter({hasText}).waitFor()
    assert.deepEqual([...errors],[])
  }
  const snap = label=>page.screenshot({path:path.join(out,name+'-'+label+'.png'),timeout:10000})
  const player = {name,page,ui,wait,snap}
  players.push(player)
  await page.goto(local.origin)
  await ui('body[data-ready], #retry:not([hidden])').first().waitFor({state:'attached',timeout:180000})
  assert.deepEqual([...errors],[])
  await ui('#play:enabled').waitFor()
  await wait('#launch',/^Free demolition$/)
  console.log(name,await ui('#build').textContent(),await ui('#room').textContent())
  // Two live city renderers share one GPU on the test machine.
  await ui('#home [data-options]').click()
  await ui('#scale').selectOption('0.75')
  await ui('#back').click()
  return player
}

async function play(player,role) {
  const {ui,wait} = player
  await wait('#room',role)
  await ui('#play').click()
  await wait('#team strong',role)
  await wait('#team div',/ · You$/)
  await wait('#counter',/^0 voxels$/)
  assert.equal(await ui('#team div').count(),2)
}

async function approach({page,wait}) {
  // The prompt only lasts a fraction of a second when walking past.
  // Observe every rendered HUD update inside the SDK iframe.
  const activity = await page.locator('#activity').elementHandle()
  const frame = await activity.contentFrame()
  await page.keyboard.down('KeyW')
  try {
    await frame.waitForFunction(() => /Retract winter garden supports/i.test(document.querySelector('#prompt').textContent))
  } finally {
    await page.keyboard.up('KeyW')
  }
  await wait('#prompt',/Retract winter garden supports/i)
}

async function collapse(player) {
  await approach(player)
  await player.page.keyboard.press('KeyE')
  // Four shoes retract in sequence, each 4 × 4 × 6 cells. Waiting for
  // the first nonzero number could read a different stage on each screen.
  await player.wait('#counter',/^384 voxels$/)
  await player.wait('#hint',/voxels displaced/)
}

async function reset({page,ui,wait}) {
  await page.keyboard.press('KeyP')
  await ui('#pause [data-restart]').click()
  await wait('#counter',/^0 voxels$/)
}

try {
  // The simulator reloads both players on file changes. Keep this session on
  // the same build even when another check rebuilds dist during host migration.
  const activityRoot = path.join(dir,'activity')
  await cp('dist',activityRoot,{recursive:true})
  local = await startLocal(activityRoot,0,{mode:'voice',progressDir:dir,storageDir:dir,
    dedicated:process.env.DEDICATED==='1'})
  browser = await chromium.launch({
    channel:process.env.CHROME_CHANNEL || 'chrome',
    args:['--disable-background-timer-throttling','--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows','--enable-unsafe-webgpu','--enable-unsafe-swiftshader'],
  })
  const host = await join('host'), guest = await join('guest')
  await play(host,/Host.*2\/4/)
  await play(guest,/Crew.*2\/4/)
  console.log('Both players entered the district')
  await guest.page.keyboard.press('KeyP')
  await guest.ui('#pause').waitFor()
  await guest.wait('#mode',/^Co-op demolition$/)
  assert.equal(await guest.ui('#pause [data-restart]').isVisible(),false)
  await guest.ui('#resume').click()

  // The host and guest stand at the same car. Only one can take the
  // wheel. The guest can drive away after the host vacates the seat.
  await host.wait('#prompt',/Hatchback/)
  await guest.page.keyboard.down('KeyA')
  try { await guest.wait('#prompt',/Hatchback/) }
  finally { await guest.page.keyboard.up('KeyA') }
  await host.page.keyboard.press('KeyE')
  await host.wait('#name',/Hatchback/)
  await guest.ui('#prompt:empty').waitFor({state:'attached'})
  await host.page.keyboard.press('KeyE')
  await guest.wait('#prompt',/Hatchback/)
  await guest.page.keyboard.press('KeyE')
  await guest.wait('#name',/Hatchback/)
  await host.ui('#prompt:empty').waitFor({state:'attached'})
  await guest.page.keyboard.down('KeyW')
  try { await guest.wait('#name',/[2-9]\d km/) }
  finally { await guest.page.keyboard.up('KeyW') }
  await guest.page.keyboard.down('Space')
  try { await guest.wait('#name',/·\s+0 km/) }
  finally { await guest.page.keyboard.up('Space') }
  await guest.page.keyboard.press('KeyE')
  await guest.wait('#name',/^Sledgehammer$/)
  await guest.wait('#prompt',/Hatchback/)
  assert.equal(await host.ui('#prompt').textContent(),'')
  await reset(host)
  await host.wait('#prompt',/Hatchback/)
  await guest.ui('#prompt:empty').waitFor({state:'attached'})
  console.log('Both drivers saw exclusive control and the same car departure')

  // A guest presses the hotel switch. Both players must see the falling
  // gallery and agree on the number of removed voxels.
  await collapse(guest)
  await host.wait('#hint',/voxels displaced/)
  const counter = await guest.ui('#counter').textContent()
  await host.wait('#counter',counter)
  assert.equal(await host.ui('#counter').textContent(),counter)
  console.log('Guest triggered shared collapse',counter)
  if (process.env.SHOTS) await Promise.all(players.map(p=>p.snap('collapse')))

  await reset(host)
  await guest.wait('#counter',/^0 voxels$/)
  assert.doesNotMatch(await guest.ui('#hint').textContent(),/voxels displaced/)
  await host.wait('#team strong',/Host.*2\/4/)
  await guest.wait('#team strong',/Crew.*2\/4/)
  console.log('Host restart restored both cities')
  await host.page.close()

  // The simulator evicts the disconnected seat after its reconnect grace.
  await guest.wait('#team strong',/Host.*1\/4/)
  await collapse(guest)
  assert.equal(await guest.ui('#counter').textContent(),counter)
  if (process.env.SHOTS) await guest.snap('promoted')
  await reset(guest)
  await guest.wait('#team strong',/Host.*1\/4/)
  console.log('Remaining player took over, used the rearmed panel and restarted')
  await Promise.all(conflicts)
  assert.deepEqual([...errors],[])
} catch (error) {
  for (const p of players) if (!p.page.isClosed()) {
    await p.snap('failure').catch(()=>{})
    console.error(p.name,await p.ui('body').innerText({timeout:2000}).catch(()=>p.page.url()))
  }
  throw error
} finally {
  await browser?.close()
  local?.server.close()
  await rm(dir,{recursive:true,force:true})
}
