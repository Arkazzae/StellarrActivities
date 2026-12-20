import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright'

// Use the SDK's default opaque frame with a fresh private progress directory.
// A browser-storage fallback cannot make this test pass.
const home=await mkdtemp(join(tmpdir(),'tidekin-preview-'))
const host=spawn(process.execPath,['node_modules/@stellarr/sdk/cli.js','dev','--mode','personal','--dir','dist','--port','0'],{
  env:{...process.env,HOME:home,USERPROFILE:home},stdio:['ignore','pipe','inherit'],
})
const exited=once(host,'exit')
const output=createInterface({input:host.stdout})
let browser
try {
  const [line]=await Promise.race([
    once(output,'line',{signal:AbortSignal.timeout(10000)}),
    exited.then(()=>{throw Error('Stellarr preview failed to start')}),
  ])
  const url=line.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0]
  assert(url,line)
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome'})
  const p=await browser.newPage({locale:'en-GB',viewport:{width:1366,height:840}})
  p.setDefaultTimeout(16000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  const frame=p.frameLocator('iframe.activity').first()
  const at=selector=>frame.locator(selector)
  async function enter() {
    await at('#reef[data-engine]').waitFor()
    await at('#lab').click()
    await at('#catalogSave:enabled').waitFor()
  }
  await p.goto(url)
  await enter()
  assert.equal(await at('#speciesName').innerText(),'Nibbler')
  assert.equal(await at('#catalog button').count(),3)
  await at('#catalogSave').click()
  assert.match(await at('#saveWhere').innerText(),/Stellarr/)
  await at('#creatureName').fill('Tideskip')
  await at('#saveForm button').click()
  await at('#catalog button:nth-child(4)').waitFor()
  await p.reload()
  await enter()
  await at('#catalog button:nth-child(4)').click()
  assert.equal(await at('#speciesName').innerText(),'Tideskip')
  await at('#trainTab').click()
  assert.equal((await at('#episodes').innerText()).replace(/\D/g,''),'2000')
  await at('#catalogSave').click()
  await at('#modalActions button:last-child').click()
  await at('#modalActions button:last-child').click()
  await at('#catalog button:nth-child(4)').waitFor({state:'detached'})
  await p.reload()
  await enter()
  assert.equal(await at('#catalog button').count(),3)
  const pl=await browser.newPage({locale:'pl-PL'})
  await pl.goto(url)
  const studio=pl.frameLocator('iframe.activity').first()
  await studio.locator('#lab').click()
  await studio.locator('#catalogSave:enabled').waitFor()
  assert.equal(await studio.locator('#speciesName').innerText(),'Skubacz')
  assert.equal(await studio.locator('#trainTab').innerText(),'Trening')
  assert.deepEqual(errors,[])
  console.log('Stellarr personal preview passed in English and Polish, including save, reload and deletion')
} finally {
  await browser?.close()
  output.close()
  host.kill()
  await exited
  await rm(home,{recursive:true,force:true})
}
