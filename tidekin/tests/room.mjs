import assert from 'node:assert/strict'
import { cp,mkdir,mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { startLocal } from '../node_modules/@stellarr/sdk/dev/local.js'

// Every page uses a distinct SDK player in the same simulated voice channel.
const temp=await mkdtemp(join(tmpdir(),'tidekin-voice-'))
const dir=join(temp,'package'),shots='.cache/shots'
const errors=[],pages=[]
let host,browser
async function open(locale,phone=false) {
  const page=await browser.newPage({locale,hasTouch:phone,
    viewport:phone?{width:390,height:844}:{width:1280,height:820}})
  pages.push(page)
  page.setDefaultTimeout(22000)
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
  page.on('console',m=>{
    if(m.type()==='error' && !m.location().url.endsWith('favicon.ico')) {
      errors.push(m.text());console.error(m.text().slice(0,200))
    }
  })
  const at=s=>page.frameLocator('#activity').locator(s)
  // The simulator scales the phone iframe inside a desktop slot. Target
  // the displayed coordinates so that taps also exercise its transform.
  async function click(s) {
    if(!phone) return at(s).click()
    await at(s).waitFor()
    await at(s).scrollIntoViewIfNeeded()
    const [frame,p]=await Promise.all([page.locator('#activity').boundingBox(),at(s).evaluate(el=>{
      const {x,y,width,height}=el.getBoundingClientRect()
      return [(x+width/2)/innerWidth,(y+height/2)/innerHeight]
    })])
    await page.touchscreen.tap(frame.x+p[0]*frame.width,frame.y+p[1]*frame.height)
  }
  const wait=(s,text)=>at(s).filter({hasText:text}).waitFor()
  const snap=id=>page.screenshot({path:join(shots,id+'.png')})
  await page.goto(host.origin)
  await at('#channel').waitFor()
  return {page,at,click,wait,snap}
}
try {
  await mkdir(shots,{recursive:true})
  await cp('dist',dir,{recursive:true})
  host=await startLocal(dir,0,{mode:'voice',progressDir:temp,storageDir:temp,
    dedicated:process.env.DEDICATED==='1'})
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',
    args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
  const a=await open('en-GB')
  await a.wait('#play','Join reef')
  await a.click('#channel')
  await a.at('#pvpToggle:enabled[aria-checked="false"]').waitFor()
  await a.click('#pvpToggle')
  await a.wait('#pvpState','On')
  await a.click('#pvpToggle')
  await a.wait('#pvpState','Off')
  await a.click('#modalActions button')
  await a.click('#play')
  await a.click('#choices button:nth-child(1)')
  await a.wait('#hero','Nibbler')
  await a.wait('#swimmers','1')
  console.log('Host swimming')
  const b=await open('pl-PL',true)
  await b.wait('#channelCount','2')
  await b.snap('voice-home')
  await b.click('#lab')
  await b.click('#previous')
  await b.wait('#speciesName','Kłapacz')
  await b.click('#catalogSave')
  await b.at('#creatureName').fill('Rekin')
  await b.click('#saveForm button')
  await b.wait('#speciesName','Rekin')
  await b.click('#backHome')
  await b.click('#play')
  await b.snap('voice-choices')
  await b.click('#choices button:nth-child(4)')
  await b.wait('#hero','Rekin')
  await Promise.all([a.wait('#swimmers','2'),b.wait('#swimmers','2'),a.wait('.ally','Player'),b.wait('.ally','Player')])
  assert.equal(await a.at('#bite').isVisible(),false)
  assert.equal(await b.at('#bite').isVisible(),true)
  await Promise.all([a.snap('voice-host'),b.snap('voice-guest')])
  const before=await a.at('.ally').getAttribute('style')
  await b.click('#dash')
  await b.at('#dash:disabled').waitFor()
  await b.click('#bite')
  await b.at('#bite:disabled').waitFor()
  assert.notEqual(await a.at('.ally').getAttribute('style'),before)
  console.log('Two different bodies, guest movement and bite replicated')
  await b.click('#pause')
  await a.wait('.ally','Resting')
  // Food positions and predators vary by session. A dash is available
  // independently of whether another creature has eaten the first pellet.
  await a.page.keyboard.press('Shift')
  await a.at('#dash:disabled').waitFor()
  await b.at('#modal[open]').waitFor()
  await b.at('#pvpToggle:disabled[aria-checked="false"]').waitFor()
  await b.wait('#pvpHint','Tylko gospodarz')
  await a.click('#pause')
  await a.click('#pvpToggle')
  await Promise.all([a.wait('#pvpState','On'),b.wait('#pvpState','Włączone')])
  await Promise.all([a.snap('pvp-host'),b.snap('pvp-guest')])
  await a.click('#modalActions button:first-child')
  await b.click('#modalActions button:first-child')
  await Promise.all([a.at('#pvpBadge').waitFor(),b.at('#pvpBadge').waitFor()])
  await b.snap('pvp-playing')
  await b.page.reload()
  await b.wait('#hero','Rekin')
  await b.wait('#swimmers','2')
  await b.at('#pvpBadge').waitFor()
  console.log('Host switched PvP while both were paused. Guest reconnected with PvP still on')
  const c=await open('en-US')
  await c.wait('#roomMode','PvP')
  await c.click('#play')
  await c.wait('#choiceHint','Snapjaw')
  assert.equal(await c.at('#choices button').count(),3)
  await c.click('#choices button:nth-child(2)')
  await c.wait('#hero','Sunwisp')
  await c.at('#pvpBadge .shield').waitFor()
  await Promise.all([a.wait('#swimmers','3'),b.wait('#swimmers','3'),c.wait('#swimmers','3')])
  await c.snap('voice-three')
  console.log('Late join on the same map, private catalogs kept separate')
  await a.page.close()
  await Promise.all([b.wait('#swimmers',/^2$/),c.wait('#swimmers',/^2$/)])
  await b.wait('#hero','Rekin')
  await c.wait('#hero','Sunwisp')
  await Promise.all([b.click('#pause'),c.click('#pause')])
  const [promoted,guest]=await b.at('#pvpToggle').isEnabled()?[b,c]:[c,b]
  await promoted.at('#pvpToggle:enabled[aria-checked="true"]').waitFor()
  await guest.at('#pvpToggle:disabled[aria-checked="true"]').waitFor()
  await promoted.click('#pvpToggle')
  await guest.at('#pvpToggle[aria-checked="false"]').waitFor()
  await Promise.all([b.click('#modalActions button:first-child'),c.click('#modalActions button:first-child')])
  await Promise.all([b.at('#pvpBadge').waitFor({state:'hidden'}),c.at('#pvpBadge').waitFor({state:'hidden'})])
  console.log('PvP stayed on after host migration. Only the new host could turn it off')
  await c.click('#dash')
  await c.at('#dash:disabled').waitFor()
  await c.click('#pause')
  await c.click('#modalActions button:last-child')
  await c.at('#home').waitFor()
  await b.wait('#swimmers',/^1$/)
  assert.deepEqual(errors,[])
  console.log('SDK host migration, guest control and individual leave passed')
} catch(error) {
  await Promise.all(pages.filter(p=>!p.isClosed()).map(async(p,i)=>{
    const f=p.frames().find(f=>f!==p.mainFrame())
    if(f) console.log(i,(await f.locator('body').innerText({timeout:1500})).slice(0,300))
    await p.screenshot({path:join(shots,'voice-error'+i+'.png')})
  }))
  throw error
} finally {
  await browser?.close()
  host?.server.close()
  await rm(temp,{recursive:true,force:true})
}
