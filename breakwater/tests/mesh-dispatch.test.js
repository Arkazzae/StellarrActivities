import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world.js'
import { Earth } from '../src/earth.js'
import { localChunkMesh, reflectionTile } from '../src/mesh.js'
import { MeshDispatch } from '../src/mesh-dispatch.js'
import { M } from '../src/materials.js'

// Runs the real worker module on this thread. Replies wait in `mail`.
async function office(t) {
  const mail=[], before={Worker:globalThis.Worker,self:globalThis.self}
  let current=null
  globalThis.self={postMessage:data=>mail.push([current,data])}
  await import('../src/mesh-worker.js?'+t.name.length)
  const {onmessage}=globalThis.self
  globalThis.Worker=class {
    postMessage(data) { current=this; onmessage({data:structuredClone(data)}) }
    terminate() { this.stopped=true }
  }
  t.after(()=>{ for (const k of ['Worker','self']) if (before[k]) globalThis[k]=before[k]; else delete globalThis[k] })
  return {mail,deliver:()=>{ for (const [worker,data] of mail.splice(0)) worker.onmessage({data}) }}
}

function idle(t) {
  const crew=[], before=globalThis.Worker
  globalThis.Worker=class {
    sent=[]
    constructor() { crew.push(this) }
    postMessage(data) { this.sent.push(data) }
    terminate() { this.stopped=true }
  }
  t.after(()=>{ if (before) globalThis.Worker=before; else delete globalThis.Worker })
  return crew
}

test('a worker builds the same faces, lighting and reflections as the live world',async t=>{
  const {deliver}=await office(t)
  const w=new World(384,384)
  w.box(0,0,0,384,1,384,M.Plank)
  w.box(76,0,71,3,150,14,M.Glass)
  w.box(68,95,71,27,2,18,M.Roof)
  w.box(40,0,38,64,114,4,M.Stone)
  w.box(340,128,350,29,32,27,M.Wood)
  const service=new MeshDispatch(w,1), pixels=new Uint8Array(4096)
  const check=keys=>{
    assert.ok(service.submit(keys))
    deliver()
    const batch=service.take()
    assert.equal(batch.results.length,keys.length)
    for (const r of batch.results) {
      const live=localChunkMesh(w,r.key)
      assert.deepEqual(r.mesh.indices,live.indices)
      assert.deepEqual(r.mesh.vertices,live.vertices)
      reflectionTile(w,r.key,pixels)
      assert.deepEqual(r.pixels,pixels)
    }
  }
  const tiles=[w.chunk(71,36,68),w.chunk(71,96,68),0,w.chunk(76,133,78),w.chunk(345,130,355)]
  check(tiles)
  // The window only learns about edits through the version of a tile.
  w.set(75,36,71,M.Lamp)
  w.box(60,96,60,30,3,30,M.Air)
  check(tiles)
  check([w.chunkCount-1])
  check(tiles.slice(0,2))
})

test('batches are published in the order of the edits, whatever finishes first',t=>{
  const crew=idle(t), w=new World(256,256), service=new MeshDispatch(w,2)
  service.submit([1,2])
  service.submit([2,3])
  assert.equal(crew.length,2)
  assert.deepEqual([...service.pending],[[1,1],[2,2],[3,2]])
  service.receive({serial:2,key:2})
  service.receive({serial:2,key:3})
  assert.equal(service.take(),null)
  service.receive({serial:1,key:1})
  service.receive({serial:1,key:2})
  assert.equal(service.take().serial,1)
  assert.ok(service.pending.has(2),'a newer version of this tile is still on its way')
  assert.equal(service.take().serial,2)
  assert.equal(service.pending.size,0)
  service.receive({serial:9,key:3})
})

test('a restart puts unfinished tiles and soil back and ignores late replies',t=>{
  const crew=idle(t), w=new World(256,256)
  w.earth=new Earth(w)
  const service=new MeshDispatch(w,3), total=w.dirty.size
  w.earth.dirty.clear()
  w.earth.surfaceChanged=false
  service.submit([4,5,6,7],[],[{key:9},{open:[]}])
  assert.equal(w.dirty.size,total-4)
  assert.equal(crew.reduce((n,c)=>n+c.sent.length,0),6)
  service.stop()
  assert.ok(crew.every(c=>c.stopped))
  assert.equal(w.dirty.size,total)
  assert.ok(w.earth.dirty.has(9) && w.earth.surfaceChanged)
  crew[0].onmessage({data:{serial:1,key:4}})
  assert.equal(service.take(),null)
  assert.equal(service.published,service.serial)
})

test('without workers every tile stays dirty for the view to build itself',t=>{
  const w=new World(256,256), before=globalThis.Worker
  delete globalThis.Worker
  t.after(()=>{ if (before) globalThis.Worker=before })
  const service=new MeshDispatch(w), total=w.dirty.size
  let woken=0
  service.wake=()=>woken++
  assert.equal(service.submit([1,2,3]),false)
  assert.ok(service.disabled && woken===1)
  assert.equal(w.dirty.size,total)
  assert.equal(service.batches.length+service.pending.size,0)
})

test('a worker that crashes hands its tiles back',t=>{
  const crew=idle(t), w=new World(256,256), service=new MeshDispatch(w,1), total=w.dirty.size
  service.submit([1,2,3])
  let quiet=false
  crew[0].onerror({preventDefault() { quiet=true }})
  assert.ok(quiet && service.disabled)
  assert.equal(w.dirty.size,total)
})
