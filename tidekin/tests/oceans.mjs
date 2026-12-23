import assert from 'node:assert/strict'
import { cp,mkdir,mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { startLocal } from '../node_modules/@stellarr/sdk/dev/local.js'

// Large maps in a voice channel: watching together, swimming in the same
// water, playing alone next to it and handing the ocean to another host.
// The two channels do not depend on each other, so they run side by side.
const temp=await mkdtemp(join(tmpdir(),'tidekin-oceans-'))
const dir=join(temp,'package'),shots='.cache/shots'
const errors=[],pages=[],hosts=[]
let browser
async function channel(name) {
  const home=join(temp,name)
  await mkdir(home)
  const host=await startLocal(dir,0,{mode:'voice',progressDir:home,storageDir:home})
  hosts.push(host)
  return locale=>open(host,locale)
}
async function open(host,locale) {
  const page=await browser.newPage({locale,viewport:{width:1280,height:820}})
  pages.push(page)
  page.setDefaultTimeout(20000)
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack)})
  page.on('console',m=>{
    if(['error','warning'].includes(m.type()) && !m.location().url.endsWith('favicon.ico') && !/GPU|WebGL|powerPreference/i.test(m.text())) {
      errors.push(m.text());console.error(m.text().slice(0,300))
    }
  })
  const at=s=>page.frameLocator('#activity').locator(s)
  const click=s=>at(s).click()
  const wait=(s,text)=>at(s).filter({hasText:text}).first().waitFor()
  const number=async s=>Number((await at(s).innerText()).replace(/\D/g,''))
  const until=async(what,check)=>{
    for(let i=0;i<80;i++) {if(await check()) return;await page.waitForTimeout(125)}
    throw Error('Timed out: '+what)
  }
  const snap=id=>page.screenshot({path:join(shots,id+'.png')})
  await page.goto(host.origin)
  await at('#channel').waitFor()
  return {page,at,click,wait,number,until,snap}
}
const everyone=p=>Promise.all(['graze','bask','hunt'].map(k=>p.number('#n-'+k))).then(n=>n.reduce((a,b)=>a+b))
// The host picks a large map and watches it.
async function spread(a,seed) {
  await a.click('#observe')
  await a.click('#modalActions button:nth-child(1)')
  assert.equal(await a.at('input[name=size]').count(),4)
  await a.at('#worldSeed').fill(seed)
  await a.click('#modalActions button:nth-child(1)')
  await a.at('#watch').waitFor()
}
async function together() {
  const enter=await channel('together'),a=await enter('en-GB'),b=await enter('pl-PL')
  await b.snap('voice-menu')

  // The guest cannot start a large map, and the small reef has nothing to watch.
  await b.click('#observe')
  await b.click('#modalActions button:nth-child(1)')
  await b.wait('#modalText','małej rafie')
  // Whoever waits there joins in as soon as the host has picked a map.
  await spread(a,'77')
  await b.at('#watch').waitFor()
  await b.until('creatures at the guest',async()=>await everyone(b)>250)
  await b.at('#speeds button:disabled').first().waitFor()
  await a.at('#company button',{hasText:'Player'}).waitFor()
  await b.at('#company button',{hasText:'Player'}).waitFor()
  await a.page.keyboard.press('5')
  await b.at('#speeds button[aria-pressed=true]',{hasText:'64×'}).waitFor()
  await b.until('time to pass',async()=>/min/.test(await b.at('#tideClock').innerText()))
  await a.page.waitForTimeout(4000)
  await a.page.keyboard.press('2')
  await Promise.all([a.snap('together-host'),b.snap('together-guest')])
  console.log('Host and guest watch the same ocean, the host sets the speed')

  // Pick somebody on the guest's screen. The host answers who it is.
  await b.until('a creature to follow',async()=>{
    for(let i=0;i<12 && !await b.at('#card').isVisible();i++) {
      const frame=await b.page.locator('#activity').boundingBox()
      await b.page.mouse.click(frame.x+frame.width*(.2+.05*i),frame.y+frame.height*(.3+.04*(i%8)))
      await b.page.waitForTimeout(90)
    }
    return b.at('#card').isVisible()
  })
  await b.at('#organs>div').first().waitFor()
  await b.page.waitForTimeout(1500)
  await b.snap('together-card')
  await b.page.keyboard.press('Escape')
  await b.click('#population')
  await b.at('#clans button').first().waitFor()
  await b.at('#clans button canvas').first().waitFor()
  await b.snap('together-population')
  await b.click('#almanacClose')
  console.log('The guest follows a creature and reads the history')

  // Jump into the same water while the host keeps watching.
  await b.click('#dive')
  await b.click('#choices button:nth-child(1)')
  await b.wait('#hero','Skubacz')
  await b.at('#mapOpen').waitFor()
  assert(!await b.at('#radar').isVisible())
  await a.at('#speeds button:disabled').first().waitFor()
  await b.page.waitForTimeout(1500)
  await b.page.keyboard.down('d')
  await b.page.waitForTimeout(1200)
  await b.page.keyboard.up('d')
  await b.snap('ocean-guest')
  await b.page.keyboard.press('m')
  await b.at('#chart[open]').waitFor()
  await b.snap('ocean-guest-map')
  await b.page.keyboard.press('m')
  await a.click('#dive')
  await a.click('#choices button:nth-child(2)')
  await a.wait('#hero','Sunwisp')
  await Promise.all([a.wait('#swimmers','2'),b.wait('#swimmers','2')])
  await a.page.waitForTimeout(800)
  await Promise.all([a.snap('ocean-host'),b.snap('ocean-guest-two')])
  console.log('Both swim in the evolving ocean')

  // A solo game next to the channel. The host still serves everyone else.
  await a.click('#pause')
  await a.click('#modalActions button:last-child')
  await b.wait('#swimmers',/^1$/)
  await a.click('#solo')
  await a.at('#mapOpen').waitFor()
  await a.wait('#dna','DNA')
  assert(!await a.at('#crew').isVisible())
  assert(await a.at('#growth').isVisible())
  const before=await b.at('#hpBar').evaluate(el=>el.value)
  await b.until('the ocean to go on',async()=>await b.at('#hpBar').evaluate(el=>el.value)!==before)
  assert(!await b.at('#network').isVisible())
  await a.snap('solo-in-channel')
  console.log('Solo game inside the channel, the shared ocean goes on')

  // Back to the small reef: nothing left to watch.
  await b.click('#pause')
  await b.click('#modalActions button:last-child')
  await b.click('#observe')
  await b.click('#modalActions button:nth-child(1)')
  await b.at('#watch').waitFor()
  await a.click('#pause')
  await a.click('#modalActions button:last-child')
  await a.click('#channel')
  await a.click('#modalActions button:nth-child(1)')
  await a.at('input[name=size][value="31"]').check({force:true})
  await a.click('#modalActions button:nth-child(1)')
  await b.at('#home').waitFor()
  await b.wait('#toast','małą rafę')
  console.log('The host closes the large map and everybody is back on the title screen')
}
// The next host takes over the whole ocean.
async function handover() {
  const enter=await channel('handover'),a=await enter('en-GB'),b=await enter('pl-PL'),c=await enter('en-US')
  await spread(a,'5')
  await a.page.keyboard.press('5')
  await b.click('#observe')
  await b.click('#modalActions button:nth-child(1)')
  await b.at('#watch').waitFor()
  await b.until('two minutes to pass',async()=>/^([2-9]|\d\d+) min|h/.test(await b.at('#tideClock').innerText()))
  await b.click('#dive')
  await b.click('#choices button:nth-child(1)')
  await b.wait('#hero','Skubacz')
  await c.click('#observe')
  await c.click('#modalActions button:nth-child(1)')
  await c.at('#watch').waitFor()
  await c.until('creatures',async()=>await everyone(c)>250)
  await c.page.waitForTimeout(11000)
  const full=await everyone(c),age=await c.at('#tideClock').innerText()
  await a.page.close()
  await b.page.waitForTimeout(3000)
  await b.wait('#swimmers',/^1$/)
  await b.wait('#hero','Skubacz')
  await b.until('the new host',async()=>!await b.at('#network').isVisible())
  await c.until('the same crowd',async()=>Math.abs(await everyone(c)-full)<.25*full)
  await c.until('the clock to go on',async()=>/min|h/.test(await c.at('#tideClock').innerText()))
  await c.snap('after-migration')
  console.log('Host migration kept the ocean: '+full+' creatures at '+age+', now '+await everyone(c)+' at '+await c.at('#tideClock').innerText())
}
try {
  await mkdir(shots,{recursive:true})
  await cp('dist',dir,{recursive:true})
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',
    args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
  const [first,second]=await Promise.allSettled([together(),handover()])
  for(const run of [first,second]) if(run.reason) throw run.reason
  assert.deepEqual(errors,[])
} catch(error) {
  await Promise.all(pages.filter(p=>!p.isClosed()).map((p,i)=>p.screenshot({path:join(shots,'ocean-error'+i+'.png')})))
  throw error
} finally {
  await browser?.close()
  for(const host of hosts) host.server.close()
  await rm(temp,{recursive:true,force:true})
}
