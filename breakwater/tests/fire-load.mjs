import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

// Sample real above-ground materials across the middle 120 m of the map.
// The odd stride visits each voxel exactly once before it wraps around. A fire
// burns half-metre bricks, so a few per chunk set the whole strip alight.
function seed(game) {
  const {world:w,fire}=game
  for(const key of w.built) {
    if(key%w.columns<10 || key%w.columns>=40 || key<w.layer || key>=4*w.layer) continue
    const x0=key%w.columns*32, y0=Math.floor(key/w.layer)*32, z0=Math.floor(key/w.columns)%w.rows*32
    let amount=0
    for(let i=0;i<32768 && amount<4;i++) {
      const n=(i*5671)%32768
      const x=x0+n%32, z=z0+((n>>5)%32), y=y0+(n>>10)
      const id=w.get(x,y,z)
      if(id && fire.add(x,y,z,id)) amount++
    }
  }
  return {bricks:fire.size}
}

const backend=process.env.BACKEND ?? 'webgpu', preset=process.env.PRESET ?? 'high'
assert.ok(['webgpu','webgl2'].includes(backend))
assert.ok(['high','medium','low'].includes(preset))
const server=await createServer({server:{port:0,host:'127.0.0.1',hmr:false,watch:null}})
await server.listen()
let browser
try {
  browser=await chromium.launch({channel:'chrome', args:['--enable-unsafe-webgpu','--enable-unsafe-swiftshader',
    ...(process.env.CHROME_ARGS ?? '').split(' ').filter(Boolean)]})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  let workers=0
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.message)})
  page.on('console',m=>{ if(m.type()==='error') errors.push(m.text()) })
  page.on('worker',worker=>{if(worker.url().includes('mesh-worker')) workers++})
  // Expose the test camera and counters only in this Playwright page.
  await page.route(/\/src\/main\.js(\?.*)?$/,async route=>{
    const response=await route.fetch()
    const body=(await response.text())
      .replace('const map = new YardMap','window.game=game; window.frames=[]; const map = new YardMap')
      .replace('view.draw(cam,config.weather,dt)',`if(playing()) {
        const yaw=Math.atan2(-19,81), pitch=Math.atan2(-16,Math.hypot(19,81))
        Object.assign(cam,{eye:[129,16,90],dir:[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),
          -Math.cos(yaw)*Math.cos(pitch)],yaw,pitch,showTool:false})
        window.frames.push(performance.now())
      }
      view.draw(cam,config.weather,dt)`)
    await route.fulfill({response,body})
  })
  await page.goto(server.resolvedUrls.local[0]+'?backend='+backend)
  await page.locator('#play').waitFor({timeout:100000})
  await page.locator('#home [data-options]').click()
  await page.locator('#preset').selectOption(preset)
  await page.locator('#back').click()
  await page.locator('#play').click()
  await page.addStyleTag({content:'#hud, #toast, #aim { display:none !important }'})
  await mkdir('.cache/fire-load',{recursive:true})
  const folder='.cache/fire-load/'+backend+'-'+preset
  const report=async (tag,duration)=>{
    await page.evaluate(()=>{window.frames.length=0})
    await page.waitForTimeout(duration)
    const result=await page.evaluate(()=>{
      const stamp=window.frames, ms=stamp.slice(1).map((v,i)=>v-stamp[i]).sort((a,b)=>a-b)
      const {world,fire,destroyed}=window.game
      return {fps:Math.round(1000*ms.length/(stamp.at(-1)-stamp[0])),frames:ms.length,
        p95:Math.round(ms[Math.floor(ms.length*.95)]),burning:fire.size,
        falling:world.clusters.length,awake:world.clusters.filter(b=>!b.asleep).length,removed:destroyed,queued:world.dirty.size}
    })
    console.log(backend,preset,tag,JSON.stringify(result))
    assert.ok(result.frames>0)
    return result
  }
  await page.waitForTimeout(1700)
  await report('before',4000)
  const initial=await page.evaluate(seed,await page.evaluateHandle(()=>window.game))
  console.log('Ignited',initial)
  assert.ok(initial.bricks>=400)
  await report('spread',4500)
  await page.screenshot({path:folder+'.jpg',type:'jpeg',quality:94})
  const peak=await report('collapse',8000)
  assert.ok(peak.removed>0)
  assert.ok(workers>=1)
  const start=performance.now()
  await page.evaluate(()=>window.game.reset())
  await page.waitForFunction(()=>window.game.world.dirty.size===0,null,{timeout:90000})
  console.log('Restored mesh queue in',Math.round(performance.now()-start),'ms')
  const reset=await report('reset',1500)
  assert.equal(reset.burning,0)
  assert.equal(reset.removed,0)
  assert.deepEqual(errors,[])
} finally {
  await browser?.close()
  await server.close()
}
