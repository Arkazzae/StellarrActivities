import assert from 'node:assert/strict'
import test from 'node:test'
import { configureLens, graphicsDefaults, graphicsSupport, horizonRange, lightingCode, particleDensity } from '../src/graphics.js'
import { createDust } from '../src/dust.js'
import { buildHorizon } from '../src/horizon.js'
import { M } from '../src/materials.js'
import { createWeather } from '../src/weather.js'

function renderer(hdr=true) {
  const engine={
    caps:{taa:hdr,viewTargetMaxSize:hdr ? 8192 : 0},
    knobs:{depthOfField:true,bloomMips:6}, post:{focusDistance:5},
  }
  const camera={}, support=graphicsSupport(engine)
  const set=opts=>configureLens(engine,camera,{...graphicsDefaults,...opts},support)
  return {post:engine.post,camera,support,set}
}

test('lens settings apply live and reset to the original rendering settings',()=>{
  const {post,camera,set}=renderer()
  const reference=set({})
  const original={...post}
  assert.equal(reference,1.15)
  assert.equal(original.bloom,.083)
  assert.equal(original.taa,true)
  assert.equal(original.depthOfField,false)
  const ev=set({fov:90,scale:.5,sharpen:72,focus:true,taa:false,exposure:1,
    autoExposure:false,grain:false,vignette:false,bloom:false,toneMapper:'agx'})
  assert.equal(ev,2*reference)
  assert.equal(camera.fovY,Math.PI/2)
  assert.equal(post.renderScale,.5)
  assert.equal(post.sharpen,.72)
  assert.equal(post.toneMapper,'agx')
  assert.equal(post.depthOfField,true)
  assert.equal(post.focusDistance,5)
  assert.equal(post.taa,false)
  for (const id of ['bloom','grain','vignette']) assert.equal(post[id],0)
  assert.equal(set({}),reference)
  assert.deepEqual(post,original)
})

test('WebGL without floating-point targets keeps manual exposure and dynamic scaling',()=>{
  const {post,support,set}=renderer(false)
  assert.deepEqual(support,{taa:false,focus:false,bloom:false,autoExposure:false,dynamic:true})
  assert.equal(set({focus:true,dynamic:true,exposure:-2}),1.15/4)
  assert.equal(post.dynamicResolution,true)
  assert.equal(post.bloom,0)
  assert.equal(post.depthOfField,false)
  assert.equal(post.autoExposure,false)
  assert.equal(post.taa,false)
})

test('glass, metal and wet ground can change reflections independently of weather and occlusion',()=>{
  for (const [sky,weather] of ['clear','dusk','rain'].entries()) {
    for (const [rays,reflections] of ['off','low','high'].entries()) {
      for (const ao of [true,false]) {
        const code=lightingCode(weather,{reflections,ao})
        assert.equal(code%4,sky)
        assert.equal(Math.floor(code/4)%4,rays)
        assert.equal(code>=16,ao)
      }
    }
  }
})

test('horizon detail changes on a stationary camera while every sector remains visible',()=>{
  const visible=new Set()
  const horizon=buildHorizon([],6)({
    spawn:name=>name,
    setVisible:(name,on)=>on ? visible.add(name) : visible.delete(name),
  })
  const counts=[]
  for (const level of ['high','medium','low','high']) {
    horizon([25,2,63],horizonRange[level])
    counts.push([visible.size,[...visible].filter(id=>id.startsWith('near-')).length])
  }
  assert.ok(counts.every(([n])=>n===counts[0][0]))
  assert.equal(counts[2][1],0)
  assert.ok(counts[0][1]>counts[1][1] && counts[1][1]>0)
  assert.deepEqual(counts[0],counts[3])
})

test('lower particle budgets thin out precipitation and collapse dust without removing them',()=>{
  function draw(density) {
    const world={width:1024,depth:1024,get:()=>0}
    const counts={clouds:0,fallout:0,snow:0}
    const scene={
      particles:{addEmitter:name=>name,setEmitterPosition(){},burst(name,n){counts[name]+=n}},
      spawn(){counts.clouds++},setUser(){},
    }
    createDust(scene,world).burst([8,2,8],M.Brick,2000,true,density)
    createWeather(scene,world)('snow',[30,3,30],1/15,density)
    return counts
  }
  const [low,medium,high]=['low','medium','high'].map(level=>draw(particleDensity[level]))
  for (const id of Object.keys(high)) {
    assert.ok(0<low[id] && low[id]<medium[id] && medium[id]<high[id],id)
  }
})
