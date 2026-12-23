import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world.js'
import { M, foliage } from '../src/materials.js'
import { Fire } from '../src/fire.js'
import { frame } from '../src/harbour.js'
import { plantTrees } from '../src/trees.js'
import { sever, ticks } from './support.js'

const species=['spruce','pine','birch','linden','cherry','maple']
const site=[64,64,55]

function fell(w) {
  const cut=[]
  for(let x=63;x<=65;x++) for(let z=63;z<=65;z++) {
    cut.push([x,7,z])
  }
  w.felling=[0,0,1]
  sever(w,cut)
  ticks(w,2)
}

test('reordering the planting list preserves every cell, including the colour of the canopy',()=>{
  const a=new World(128,128), b=new World(128,128)
  const sites=[[27,21,48],[94,87,68],[48,70,53]]
  plantTrees(frame(a,[]),'spruce',sites)
  plantTrees(frame(b,[]),'spruce',sites.reverse())
  assert.equal(Buffer.compare(a.data,b.data),0)
})

for (const kind of species) test(kind+' tips about the cut as a single body across chunk boundaries',()=>{
  const w=new World(128,128)
  plantTrees(frame(w,[]),kind,[site])
  const initial=w.data.slice()
  w.track()
  let impact
  w.onImpact=point=>{impact=point}
  fell(w)
  assert.equal(w.clusters.length,1)
  const body=w.clusters[0]
  assert.ok(body.hinge)
  assert.ok(body.voxels.some(v=>foliage.includes(v[3])))
  assert.equal(w.data.subarray(8*w.plane).some(Boolean),false)
  const {z,y}=body
  w.step(.65)
  assert.ok(body.z<z && body.y<y)
  assert.ok(body.hinge.angle>.15 && body.hinge.angle<1.3)
  assert.equal(w.clusters.length,1)
  w.step(3)
  assert.equal(w.clusters.length,0)
  assert.ok(body.hinge.angle>Math.PI/3)
  assert.ok(impact[1]<.3,'crown must reach the ground before breaking up')
  assert.ok(w.data.includes(M.Bark))
  assert.ok(w.data.some(id=>foliage.includes(id)))
  w.restore()
  assert.equal(Buffer.compare(w.data,initial),0)
})

test('a hammer cut above the lowest needles pivots at the ragged stump',()=>{
  const w=new World(128,384)
  plantTrees(frame(w,[]),'spruce',[[66,339,75]])
  const hit=w.ray([8.3125,2.025,44.3125],[0,Math.sin(-.39),-Math.cos(-.39)],2.4)
  assert.equal(hit.id,M.Bark)
  w.hit(hit,0)
  ticks(w,2)
  assert.equal(w.clusters.length,1)
  const {hinge}=w.clusters[0]
  assert.ok(Math.hypot(hinge.foot[0]-8.3125,hinge.foot[2]-42.4375)<.2)
  w.step(3)
  assert.equal(w.clusters.length,0)
  assert.ok(hinge.angle>1.3,'low boughs should give way under the trunk')
})

test('living materials ignite and burn away',()=>{
  for(const id of [M.Birch,...foliage]) {
    const w=new World(32,32), fire=new Fire(w)
    w.set(8,0,8,id)
    const target={point:[1.0625,.0625,1.0625],normal:[0,1,0]}
    assert.ok(fire.ignite(target))
    fire.step(id===M.Birch ? 14 : 5)
    // A trunk may leave a charred stump behind, leaves never do.
    const left=w.get(8,0,8)
    assert.ok(!left || id===M.Birch && left===M.Char)
    assert.equal(fire.size,0)
    assert.equal(fire.ignite(target),false)
  }
})
