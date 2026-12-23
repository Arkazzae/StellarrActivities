import test from 'node:test'
import assert from 'node:assert/strict'
import { World, SCALE } from '../src/world.js'
import { M } from '../src/materials.js'
import { Wrecks, matrix } from '../src/wrecks.js'
import { wreckMesh } from '../src/mesh.js'
import { rotate } from '../src/rigid.js'
import { box, release, stage, ticks } from './support.js'

function setup() {
  const w=new World(192,192), {scene,objects}=stage()
  scene.joints=new Float32Array(12*4096)
  let next=0
  const held=new Map()
  scene.allocateJoints=n=>{ held.set(next,n); next+=n; return next-n }
  scene.freeJoints=(first,n)=>{ assert.equal(held.get(first),n); held.delete(first) }
  scene.markJoints=()=>{}
  const jobs={serial:0,published:0}, wrecks=new Wrecks(scene,w,jobs)
  // What the renderer does once the geometry of a section is ready.
  const publish=()=>{
    for (const job of wrecks.collect()) {
      const mesh=wreckMesh({...job,width:w.width,plane:w.plane})
      wrecks.stage({addMeshes:list=>list[0].name},job,mesh)
      wrecks.show(job)
    }
    jobs.published=++jobs.serial
  }
  const where=(job,k,[a,b,c])=>{
    const m=scene.joints, at=12*(job.first+k), v=[a-job.origin[0],b-job.origin[1],c-job.origin[2]]
    return [0,1,2].map(r=>m[at+4*r]*v[0]+m[at+4*r+1]*v[1]+m[at+4*r+2]*v[2]+m[at+4*r+3]+job.origin[r])
  }
  return {w,scene,objects,wrecks,publish,held,where,jobs}
}
const tower=w=>{ w.box(60,100,60,16,40,16,M.Brick); return release(w,60,100,60)[0] }

test('every block of a section follows its own body',()=>{
  const {w,wrecks,publish,where}=setup()
  const body=tower(w)
  assert.ok(body.nodes.length>4)
  publish()
  for (let i=0; i<420; i++) { ticks(w,1); if (i%3===0) publish(); wrecks.update(1/60,1) }
  let moved=0
  for (const b of w.clusters) for (const n of b.nodes) {
    const {job,k}=n.piece, point=[n.x/SCALE,n.y/SCALE,n.z/SCALE]
    const arm=rotate(b.q,[(n.x-b.ox)/SCALE,(n.y-b.oy)/SCALE,(n.z-b.oz)/SCALE])
    const p=where(job,k,point)
    for (let r=0; r<3; r++) assert.ok(Math.abs(p[r]-[b.x,b.y,b.z][r]-arm[r])<1e-3)
    if (Math.abs(p[1]-point[1])>5) moved++
  }
  assert.ok(moved>2)
})

test('a piece starts where the wall was and never jumps by more than it moves',()=>{
  const {w,wrecks,publish,where}=setup()
  const body=tower(w), n=body.nodes[0], at=[n.x/SCALE,n.y/SCALE,n.z/SCALE]
  const {job,k}=(wrecks.collect(),n.piece)
  // The workers need a few frames, in which the piece has already dropped.
  ticks(w,12)
  wrecks.stage({addMeshes:list=>list[0].name},job,wreckMesh({...job,width:w.width,plane:w.plane}))
  wrecks.show(job)
  wrecks.update(1/1000,1)
  let last=where(job,k,at)
  assert.ok(Math.abs(last[1]-at[1])<.03)
  for (let i=0; i<40; i++) {
    ticks(w,1)
    wrecks.update(1/90,1)
    const p=where(job,k,at)
    assert.ok(p[1]<=last[1]+1e-4 && last[1]-p[1]<.16,'step '+(last[1]-p[1]))
    last=p
  }
})

test('sections that were ground up give back their joints and their meshes',()=>{
  const {w,objects,wrecks,publish,held}=setup()
  tower(w)
  publish()
  wrecks.update(1/60,1)
  assert.ok(objects.size===1 && held.size===1)
  w.resetStructure()
  for (let i=0; i<3; i++) { publish(); wrecks.update(1/60,1) }
  assert.equal(objects.size,1,'the view forgets a round through reset')
  wrecks.reset()
  assert.equal(objects.size+held.size+wrecks.list.length,0)
  assert.equal(wrecks.released.length,1)

  const b=tower(w)
  publish()
  for (const n of b.nodes.slice()) w.grind(b,n)
  w.discard(b)
  for (let i=0; i<4; i++) { wrecks.update(1/60,1); publish() }
  assert.equal(objects.size+held.size,0)
  assert.equal(wrecks.released.length,2)
})

test('a section mesh names the block of every vertex and closes each block',()=>{
  const w=new World(96,96), cells=[], ids=[], sizes=[]
  for (const x of [20,24]) {
    for (const [a,b,c] of box(x,10,30,4,6,4)) { cells.push(w.index(a,b,c)); ids.push(M.Brick) }
    sizes.push(96)
  }
  const mesh=wreckMesh({name:'wreck1',cells,ids,sizes,origin:[3,1.6,4],width:w.width,plane:w.plane})
  // Two closed boxes: the faces between them are there, ready for a crack.
  let quads=0
  const area=mesh.indices.length/6
  quads=area
  assert.ok(quads>=12)
  assert.deepEqual(mesh.corner,[20,10,30])
  assert.ok(mesh.boundsMax[0]-mesh.aabbMax[0]>=20)
})

test('the joint matrix equals a rotation about the centre of mass',()=>{
  const out=new Float32Array(24), q=[.1,.7,-.2,0], origin=[4,2,9], o=[3.5,2.5,8]
  q[3]=Math.sqrt(1-q.reduce((n,v)=>n+v*v,0))
  matrix(out,12,[7,1,-3],q,o,origin)
  const point=[3.2,4.1,8.8], v=point.map((c,i)=>c-origin[i])
  const turned=rotate(q,point.map((c,i)=>c-o[i]))
  for (let r=0; r<3; r++) {
    const got=out[12+4*r]*v[0]+out[13+4*r]*v[1]+out[14+4*r]*v[2]+out[15+4*r]+origin[r]
    assert.ok(Math.abs(got-[7,1,-3][r]-turned[r])<1e-5)
  }
})
