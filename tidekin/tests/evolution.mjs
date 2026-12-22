import assert from 'node:assert/strict'
import { mkdir,mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { build,preview } from 'vite'
import { startLocal } from '../node_modules/@stellarr/sdk/dev/local.js'

// Collecting DNA by hand would take minutes. This build is the production
// bundle plus one hook that lets the test feed the swimmer.
const temp=await mkdtemp(join(tmpdir(),'tidekin-evolution-')),outDir=join(temp,'package'),shots='.cache/shots'
await build({logLevel:'error',build:{outDir},plugins:[{name:'test-hook',transform(code,id) {
  if(id.endsWith('/src/main.js')) return code+'\nwindow.tidekin={get world() {return w}}'
}}]})
await mkdir(shots,{recursive:true})
const errors=[]
const watch=p=>{
  p.setDefaultTimeout(16000)
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  p.on('console',m=>{if(m.type()==='error' && !m.location().url.endsWith('favicon.ico')) errors.push(m.text())})
  return p
}
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',
  args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
let server,host
const number=async(root,s)=>Number(await root.locator(s).innerText())

// The first press lays an egg. Skip the laps, then evolve with the second.
async function brood(p,root,name) {
  const button=root.locator('#divide')
  await button.filter({hasText:/Lay an egg|Złóż jajo/}).click()
  await root.locator('#instructions').filter({hasText:/ 0 \/ 3$/}).waitFor()
  if(name) await p.screenshot({path:join(shots,'egg-'+name+'.png')})
  for(const f of p.frames()) await f.evaluate(()=>{for(const e of window.tidekin?.world.eggs??[]) e.turn=100}).catch(()=>{})
  await button.filter({hasText:/Evolve|Ewoluuj/}).click()
}

async function solo(phone) {
  const name=phone ? 'phone' : 'desktop'
  const p=watch(await browser.newPage(phone ? {viewport:{width:375,height:812},hasTouch:true,isMobile:true} : {viewport:{width:1366,height:768}}))
  const click=s=>phone ? p.locator(s).tap() : p.locator(s).click()
  await p.goto(server.resolvedUrls.local[0]+'?play&seed=31&lang=en')
  await p.waitForSelector('#game:not([hidden])')
  assert.equal(await p.locator('#place').innerText(),'Lagoon')
  assert(await p.locator('#divide').isHidden())
  await p.evaluate(()=>{Object.assign(tidekin.world.player,{meals:21,energy:90,protectedUntil:Infinity})})
  await brood(p,p,name)
  assert.equal(await number(p,'#points'),21)
  assert(await p.locator('#undo').isDisabled())
  await click('#part-tail .plus')
  assert.equal(await number(p,'#points'),19)
  assert.equal(await p.locator('#cellRoom').innerText(),'5 / 10')
  await click('#part-tail .minus')
  assert.equal(await number(p,'#points'),21)
  await click('#undo');await click('#undo')
  assert.equal(await number(p,'#points'),21)
  assert(await p.locator('#undo').isDisabled())
  // A socket on the body plus a part from the shelf make a new cell.
  await p.locator('#sockets .bud').first().dispatchEvent('click')
  assert.equal(await p.locator('#cellName').innerText(),'New cell')
  assert.equal(await p.locator('#part-jaw .plus b').innerText(),'8')
  await click('#part-jaw .plus')
  assert.equal(await number(p,'#points'),13)
  assert.equal(await p.locator('#sockets .cell').count(),2)
  if(!phone) {
    // Drag a part straight onto an empty socket, then drag the cell around.
    const from=await p.locator('#part-spikes .grab').boundingBox(),to=await p.locator('#sockets .bud').last().boundingBox()
    await p.mouse.move(from.x+20,from.y+20);await p.mouse.down()
    await p.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:6})
    assert.equal(await p.locator('.ghost').count(),1)
    await p.mouse.up()
    assert.equal(await p.locator('.ghost').count(),0)
    assert.equal(await p.locator('#sockets .cell').count(),3)
    assert.equal(await number(p,'#points'),5)
    const cell=await p.locator('#sockets .cell').nth(1).boundingBox(),x=cell.x+cell.width/2,y=cell.y+cell.height/2
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+90,y+60,{steps:5});await p.mouse.up()
    assert.equal(await number(p,'#points'),5)
    await p.keyboard.press('ControlOrMeta+z')
  } else {
    await click('#part-spikes .plus');await click('#part-spikes .plus')
    assert.equal(await number(p,'#points'),7)
  }
  await p.screenshot({path:join(shots,'evolution-'+name+'.png')})
  await click('#part-venom .plus');await click('#part-venom .plus');await click('#part-venom .plus')
  assert.equal(await p.locator('#advice').innerText(),'Not enough DNA. Sell something or collect more.')
  const rest=await number(p,'#points')
  assert(rest>=0 && rest<4)
  for(const s of ['#evolution','#shelves','#report','#slide','#stats']) {
    assert(await p.locator(s).evaluate(el=>el.clientWidth>=el.scrollWidth-1),s+' overflow')
  }
  await click('#hatch')
  await p.waitForSelector('#game:not([hidden])')
  assert.match(await p.locator('#toast').innerText(),/New colony: Lagoon · 1 \/ 5/)
  const state=await p.evaluate(()=>({saved:tidekin.world.saved,generation:tidekin.world.generation,cells:tidekin.world.player.design.genome.length}))
  assert.deepEqual(state,{saved:rest,generation:2,cells:phone ? 2 : 3})
  // The map keeps the rest of the ocean running while the player is paused.
  if(phone) await click('#mapOpen')
  else await p.keyboard.press('m')
  await p.waitForSelector('#chart[open]')
  const still=await p.evaluate(()=>[tidekin.world.tick,tidekin.world.tide])
  await p.waitForFunction(old=>tidekin.world.tide>old+.5,still[1])
  assert.equal(await p.evaluate(()=>tidekin.world.tick),still[0])
  assert.equal(await p.locator('#waters .settled').count(),1)
  assert(await p.locator('#chart').evaluate(el=>el.clientWidth>=el.scrollWidth-1),'map overflow')
  await p.screenshot({path:join(shots,'map-'+name+'.png')})
  await click('#chartClose')
  // Backing out keeps the DNA.
  await p.evaluate(()=>{Object.assign(tidekin.world.player,{meals:40,energy:90})})
  await brood(p,p)
  await click('#part-eye .plus')
  await p.keyboard.press('Escape')
  await p.waitForSelector('#game:not([hidden])')
  assert.equal(await p.evaluate(()=>tidekin.world.player.meals>=40 && tidekin.world.generation),2)
  await p.close()
  console.log('Solo evolution and map:',name)
}

async function together() {
  host=await startLocal(outDir,0,{mode:'voice',progressDir:temp,storageDir:temp})
  const enter=async()=>{
    const p=watch(await browser.newPage({locale:'pl-PL',viewport:{width:1280,height:820}}))
    await p.goto(host.origin)
    const f=p.frameLocator('#activity')
    await f.locator('#channel').waitFor()
    await f.locator('#play').click()
    await f.locator('#choices button').first().click()
    await f.locator('#hero').filter({hasText:'Skubacz'}).waitFor()
    return {p,f}
  }
  const a=await enter(),b=await enter()
  assert(await b.f.locator('#mapOpen').isHidden())
  const world=x=>x.p.frames().filter(f=>f!==x.p.mainFrame())
  // The host's copy of the reef is the one that counts.
  for(const f of world(a)) await f.evaluate(()=>{
    if(window.tidekin) for(const o of tidekin.world.roster.values()) Object.assign(o,{meals:11,energy:90,protectedUntil:1e6})
  }).catch(()=>{})
  // The guest asks, the host lays the egg and counts the laps.
  await b.f.locator('#divide').filter({hasText:'Złóż jajo'}).click()
  await b.f.locator('#instructions').filter({hasText:/ 0 \/ 3$/}).waitFor()
  await b.p.screenshot({path:join(shots,'egg-voice.png')})
  for(const f of world(a)) await f.evaluate(()=>{for(const e of window.tidekin?.world.eggs??[]) e.turn=100}).catch(()=>{})
  await b.f.locator('#divide').filter({hasText:'Ewoluuj'}).click()
  assert.equal(await number(b.f,'#points'),11)
  assert.equal(await b.f.locator('#outcome').innerText(),'Utracone komórki nie odrosną. Niewydane DNA przepadnie po wykluciu.')
  await b.f.locator('#sockets .bud').first().click()
  await b.f.locator('#part-tail .plus').click()
  assert.equal(await number(b.f,'#points'),5)
  await b.p.screenshot({path:join(shots,'evolution-voice.png')})
  await b.f.locator('#hatch').click()
  await b.f.locator('#game').waitFor()
  await b.f.locator('#objectiveName').filter({hasText:'2 / 3'}).waitFor()
  assert.match(await b.f.locator('#dna').innerText(),/^DNA [0-3] \/ 12$/)
  await a.f.locator('#objectiveName').filter({hasText:'1 / 3'}).waitFor()
  console.log('Two swimmers in a channel: the host accepted the bill')
}
try {
  server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0},logLevel:'error'})
  const runs=await Promise.allSettled([solo(false),solo(true),together()])
  for(const r of runs) if(r.status==='rejected') throw r.reason
  assert.deepEqual(errors,[])
  console.log('Tidekin evolution checks passed')
} finally {
  await browser.close()
  server?.httpServer.close()
  host?.server.close()
  await rm(temp,{recursive:true,force:true})
}
