import test from 'node:test'
import assert from 'node:assert/strict'
import { Sound } from '../src/sound.js'
import { durations } from '../src/tools.js'
import { M } from '../src/materials.js'

test('hammer air rush builds to a whip just before contact, including on misses', () => {
  const sound = new Sound(), layers = []
  sound.voice = (type, from, to, length, gain, start, attack, pan) => {
    assert.ok(attack > 0 && attack < length)
    layers.push({ type, peak:start+attack, pan })
  }
  sound.swing(0)
  assert.ok(layers.every(v => v.type === 'noise'))
  const hit = durations[0] * .38
  assert.ok(layers.length >= 3)
  assert.ok(layers[0].pan > 0 && layers.at(-1).pan < 0)
  for (let i=1; i<layers.length; i++) assert.ok(layers[i].peak > layers[i-1].peak)
  assert.ok(hit > layers.at(-1).peak && hit - layers.at(-1).peak < .01)
})

test('hammer crack follows the surface and precedes the low thump', t => {
  t.mock.method(Math,'random',()=>.5)
  const sound = new Sound(), cracks = []
  for (const id of [M.Leaf,M.Wood,M.Brick,M.Iron,M.Glass]) {
    const layers = []
    sound.voice = (type, from, to, length, gain, start=0, attack=.003) => {
      layers.push({ type, from, to, length, peak:start+attack })
    }
    sound.impact(0,id,50)
    const crack = layers.find(v=>v.type==='noise' && v.peak < .002)
    const thump = layers.find(v=>v.type==='sine' && v.from < 150 && v.to < 60)
    assert.ok(crack.length < .1 && thump.length > .3 && thump.peak > crack.peak)
    cracks.push(crack.from)
  }
  for (let i=1; i<cracks.length; i++) assert.ok(cracks[i] > cracks[i-1])
})

// Record the scheduled source lifetimes and smooth gain targets. No audio
// device, timer or browser is needed to exercise the production graph.
function rig() {
  const sound = new Sound(), sources = [], targets = []
  const connect = next=>next
  const param = () => ({
    setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
    setTargetAtTime(value, time, lag) { targets.push({value,time,lag}) },
  })
  const source = () => {
    const node = { connect, frequency:param(), start() {}, stop(time) { this.end = time } }
    sources.push(node)
    return node
  }
  sound.ctx = {
    currentTime:0, createBufferSource:source, createOscillator:source,
    createGain:()=>({connect,gain:param()}),
    createBiquadFilter:()=>({connect,frequency:param(),Q:param()}),
    createStereoPanner:()=>({connect,pan:param()}),
  }
  return {sound,sources,targets}
}

test('holding the torch varies its flow without spawning more voices, then releases once', () => {
  const {sound,sources,targets} = rig()
  sound.spray(3)
  const loops = sources.filter(node=>node.end===undefined)
  const initial = sources.length
  assert.ok(loops.length >= 3 && initial > loops.length)
  for (let i=1;i<=240;i++) {
    sound.ctx.currentTime = i/120
    sound.spray(3)
  }
  assert.equal(sources.length,initial)
  assert.ok(targets.length > 10 && targets.length < 80)
  assert.ok(targets.every(({value,lag})=>value > 0 && value < 1.2 && lag > 0))
  assert.ok(new Set(targets.map(t=>t.value)).size > 5)
  sound.spray(-1)
  assert.ok(sources.length > initial)
  assert.ok(sources.every(node=>node.end < 2.3))
  const count = sources.length
  sound.spray(-1)
  assert.equal(sources.length,count)
  assert.equal(targets.at(-1).value,0)
})

test('paused torch is silent and disposing a live torch adds no shutoff voices', () => {
  const {sound,sources} = rig()
  sound.setPaused(true)
  sound.spray(3)
  assert.equal(sources.length,0)
  sound.setPaused(false)
  sound.spray(3)
  const count = sources.length
  sound.dispose()
  assert.equal(sources.length,count)
  assert.ok(sources.every(node=>Number.isFinite(node.end)))
  assert.equal(sound.jet,null)
})

test('each industrial drive holds one sound graph until release or a tool switch',()=>{
  const {sound,sources}=rig()
  for (const tool of [6,7,8]) {
    const prev=sources.slice()
    sound.spray(tool)
    assert.ok(prev.every(n=>Number.isFinite(n.end)))
    assert.ok(sources.some(n=>n.end===undefined))
    const count=sources.length
    for(let i=0;i<120;i++) {
      sound.ctx.currentTime+=1/120
      sound.spray(tool)
    }
    assert.equal(sources.length,count)
  }
  sound.spray(-1)
  assert.ok(sources.every(n=>Number.isFinite(n.end)))
})

test('industrial controls have distinct attack and contact envelopes',()=>{
  const sound=new Sound()
  const record=fn=>{
    const voices=[]
    sound.voice=(type,from,to,length,gain,delay=0,attack=.003)=>{
      assert.ok(from>0 && to>0 && gain>0 && delay>=0 && attack>0 && attack<length)
      voices.push({type,length,delay})
    }
    fn()
    assert.ok(voices.length)
    return voices
  }
  for(const i of [5,9]) {
    const press=record(()=>sound.swing(i))
    assert.ok(press.some(v=>Math.abs(v.delay-durations[i]*.38)<1e-6))
    const hit=record(()=>sound.impact(i,M.Brick,200))
    assert.ok(hit.some(v=>v.length>.4 && v.type==='noise'))
  }
  const cut=record(()=>sound.impact(6,M.Brick,200))
  assert.ok(cut.every(v=>v.length<.2))
})

test('falling material changes timbre, strength, stereo position and travel time', t=>{
  t.mock.method(Math,'random',()=>.5)
  function record(energy,id,x,yaw=0) {
    const sound=new Sound(), layers=[]
    sound.ctx={currentTime:1}
    sound.voice=(type,hz,end,len,volume,delay,attack,pan)=>{
      assert.ok(volume>0 && attack>0 && attack<len && Math.abs(pan)<1)
      layers.push({type,hz,volume,delay,pan})
    }
    sound.collapse(energy,id,[x,1.65,0],{x:0,y:0,z:0,yaw},true)
    return layers
  }
  const heavy=record(2200,M.Brick,4), far=record(2200,M.Brick,50)
  const light=record(4,M.Brick,4)
  assert.ok(heavy[0].volume > light[0].volume*4)
  assert.ok(heavy[0].volume > far[0].volume*5)
  assert.ok(heavy[0].delay < far[0].delay)
  assert.ok(heavy.every(v=>v.pan>0))
  assert.ok(record(2200,M.Wood,4,Math.PI).every(v=>v.pan<0))
  assert.ok(heavy.some(v=>v.type==='sine' && v.hz<100))
  assert.ok(!light.some(v=>v.type==='sine'))
  const snaps=[M.Wood,M.Brick,M.Iron,M.Glass].map(id=>record(1500,id,1)[0].hz)
  assert.equal(new Set(snaps).size,4)
  assert.deepEqual(record(5,M.Glass,100),[])
})

test('a fracture or a pebble cannot silence the big landing, and the burst is bounded',()=>{
  const {sound,sources}=rig()
  sound.collapse(2000)
  const crack=sources.length
  assert.ok(crack>0)
  sound.collapse(3,M.Brick,null,null,true)
  const pebble=sources.length
  assert.ok(pebble>crack)
  sound.collapse(4000,M.Brick,null,null,true)
  const n=sources.length
  assert.ok(n>pebble && n<20)
  for(let i=0;i<250;i++) {
    sound.collapse(4000,M.Glass,null,null,true)
    sound.tree(true)
    sound.collapse(3000)
  }
  assert.equal(sources.length,n)
  sound.ctx.currentTime+=.25
  sound.tree(true)
  assert.ok(sources.length>n)
  assert.ok(sources.every(node=>Number.isFinite(node.end)))
})
