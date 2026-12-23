import assert from 'node:assert/strict'
import test from 'node:test'
import { configureLens, graphicsDefaults, graphicsSupport, fireDetail, lightingCode, particleDensity } from '../src/graphics.js'
import { createDust } from '../src/dust.js'
import { M } from '../src/materials.js'
import { createWeather } from '../src/weather.js'
import { stage } from './support.js'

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

test('every quality level gives fire its own budget of flames',()=>{
  assert.ok(fireDetail[graphicsDefaults.fire]>0)
  assert.ok(fireDetail.low>0 && fireDetail.low<fireDetail.medium && fireDetail.medium<fireDetail.high)
})

test('lower particle budgets thin out precipitation and collapse dust without removing them',()=>{
  function draw(density) {
    const {scene,bursts}=stage(), world={width:1024,depth:1024,get:()=>0}
    const dust=createDust(scene,world)
    dust.burst([8,2,8],M.Brick,2000,true,density)
    dust.update(1/60)
    createWeather(scene,world)('snow',[30,3,30],1/15,density)
    const counts={}
    for (const {name,n} of bursts) counts[name]=(counts[name] ?? 0)+n
    return counts
  }
  const [low,medium,high]=['low','medium','high'].map(level=>draw(particleDensity[level]))
  for (const id of ['snow','fallout-warm','grit']) {
    assert.ok(0<low[id] && low[id]<medium[id] && medium[id]<high[id],id)
  }
})
