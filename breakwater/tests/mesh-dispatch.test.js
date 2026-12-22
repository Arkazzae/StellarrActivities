import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world.js'
import { localChunkMesh, reflectionTile } from '../src/mesh.js'
import { snapshot, unpack, MeshDispatch } from '../src/mesh-dispatch.js'
import { M } from '../src/materials.js'

test('background rebuild has the same faces, lighting and reflection tile as a live chunk',()=>{
  const w=new World(192,192)
  w.box(0,0,0,192,1,192,M.Plank)
  w.box(76,0,71,3,150,14,M.Glass)
  w.box(68,95,71,27,2,18,M.Roof)
  w.box(40,0,38,64,114,4,M.Stone)
  w.box(163,128,165,29,32,27,M.Wood)
  let data, field
  const pixels=new Uint8Array(4096), expected=new Uint8Array(4096)
  for(const key of [w.chunk(71,36,68),w.chunk(71,96,68),w.chunkCount-1,0,w.chunk(76,133,78)]) {
    const packet=snapshot(w,key,data)
    data=packet.data
    const {world,local}=unpack(packet,field)
    field=world.data
    const live=localChunkMesh(w,key), copy=localChunkMesh(world,local)
    assert.deepEqual(copy.indices,live.indices)
    assert.deepEqual(copy.vertices,live.vertices)
    reflectionTile(w,key,expected)
    reflectionTile(world,local,pixels)
    assert.deepEqual(pixels,expected)
  }
})

test('reset preserves pending work and a host without workers keeps all dirty chunks',()=>{
  const w=new World(256,256), service=new MeshDispatch(w)
  w.dirty.clear()
  for(let i=10;i<30;i++) service.pending.add(i)
  service.stop()
  assert.equal(w.dirty.size,20)
  assert.equal(service.pending.size,0)
  service.fill([0,1,0])
  assert.equal(w.dirty.size,20)
})

test('a saturated worker pool cannot spawn extra workers or lose edits on reset',t=>{
  let created=0,stopped=0
  const previous=globalThis.Worker
  globalThis.Worker=class {
    constructor(){ created++ }
    postMessage(){}
    terminate(){ stopped++ }
  }
  t.after(()=>{ if(previous) globalThis.Worker=previous; else delete globalThis.Worker })
  const w=new World(256,256), service=new MeshDispatch(w)
  const total=w.dirty.size
  for(let i=0;i<20;i++) service.fill([-50,2,-50])
  assert.equal(created,1)
  assert.equal(service.pending.size,6)
  assert.equal(w.dirty.size,total-6)
  const old=service.worker
  service.stop()
  old.onmessage({data:{}})
  assert.equal(stopped,1)
  assert.equal(service.ready.length,0)
  assert.equal(w.dirty.size,total)
})
