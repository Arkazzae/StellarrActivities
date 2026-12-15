import test from 'node:test'
import assert from 'node:assert/strict'
import { World, SCALE } from '../src/world.js'
import { M } from '../src/materials.js'
import { Earth } from '../src/earth.js'
import { earthCenter, earthMesh } from '../src/subsoil-mesh.js'

function terrain() {
  const w = new World(224,160)
  w.earth = new Earth(w)
  return w
}

// Recover actual cell coverage after Zorza's vertex quantization. Each face
// is identified by its adjacent air voxel, normal axis and winding.
function faces(w) {
  const cells=new Map(), lights=new Set()
  let quads=0
  for (const key of w.earth.dirty) {
    const mesh=earthMesh(w,key,12)
    if (!mesh) continue
    const center=earthCenter(w,key)
    assert.equal(mesh.name,'soil'+key)
    assert.equal(mesh.submeshes[0].material,12)
    const data=new DataView(mesh.vertices.buffer,mesh.vertices.byteOffset)
    const indices=new Uint16Array(mesh.indices.buffer,mesh.indices.byteOffset,mesh.indices.byteLength/2)
    const points=Array.from({length:mesh.vertexCount},(_,i)=>{
      const offset=i*24
      lights.add(data.getUint16(offset+18,true)/65535)
      return center.map((c,a)=>{
        const min=mesh.aabbMin[a], span=mesh.aabbMax[a]-min
        const n=(c+min+span*data.getUint16(offset+2*a,true)/65535)*SCALE
        assert.ok(Number.isInteger(n),'vertex must land exactly on a voxel edge')
        return n
      })
    })
    for (let i=0; i<indices.length; i+=6) {
      quads++
      const [p,q,r]=Array.from(indices.slice(i,i+3),j=>points[j])
      const corners=Array.from(indices.slice(i,i+6),j=>points[j])
      const start=p.map((_,d)=>Math.min(...corners.map(v=>v[d])))
      const end=p.map((_,d)=>Math.max(...corners.map(v=>v[d])))
      const d=start.findIndex((v,j)=>v===end[j])
      const a=(d+1)%3, b=(d+2)%3
      const sign=Math.sign((q[a]-p[a])*(r[b]-p[b])-(r[a]-p[a])*(q[b]-p[b]))
      const id=data.getUint16(indices[i]*24+16,true)/257
      const air=[...start]
      if (sign<0) air[d]--
      for (air[a]=start[a]; air[a]<end[a]; air[a]++) {
        for (air[b]=start[b]; air[b]<end[b]; air[b]++) {
          const face=[...air,d,sign].join(',')
          assert.ok(!cells.has(face),'duplicate face '+face)
          cells.set(face,id)
        }
      }
    }
  }
  return {cells,lights,quads}
}

test('open shaft across four tiles preserves all strata, bedrock and building ceilings',()=>{
  const w=terrain()
  assert.deepEqual(earthCenter(w,w.earth.key(128,96)),[18,-4,14])
  w.box(124,-12,90,8,12,12,M.Air)
  w.set(126,0,96,M.Brick)
  w.set(125,-63,91,M.Air)
  const expected=new Map()
  for (let y=-63; y<0; y++) for (let x=124; x<132; x++) for (let z=90; z<102; z++) {
    if (w.get(x,y,z)) continue
    for (let d=0; d<3; d++) for (const sign of [-1,1]) {
      const solid=[x,y,z]
      solid[d]-=sign
      const id=w.get(...solid)
      if (id) expected.set([x,y,z,d,sign].join(','),id)
    }
  }
  assert.equal(expected.get('126,-1,96,1,-1'),M.Brick)
  assert.equal(expected.get('125,-63,91,1,1'),M.Bedrock)
  assert.deepEqual(faces(w).cells,expected)
})

test('untouched tiles emit only shared excavation walls and vanish after restore',()=>{
  const w=terrain(), key=w.earth.key(128,84)
  assert.equal(earthMesh(w,key,12),null)
  w.earth.track()
  w.set(127,-10,84,M.Air)
  assert.equal(w.earth.tiles.has(key),false)
  assert.equal(earthMesh(w,key,12).vertexCount,4)
  assert.equal(faces(w).cells.size,6)
  w.earth.restore()
  assert.equal(earthMesh(w,key,12),null)
  const coast=w.earth.key(w.earth.left[60],60)
  w.earth.writable(coast)
  assert.equal(earthMesh(w,coast,12),null)
})

test('tunnel panels merge while retaining dark corners and bright centers',()=>{
  const w=terrain()
  w.box(112,-44,70,42,10,20,M.Air)
  const {cells,lights,quads}=faces(w)
  assert.equal(cells.size,2*(42*10 + 42*20 + 10*20))
  assert.ok(quads<100)
  assert.equal(Math.max(...lights),1)
  assert.equal(Math.min(...lights),108/255)
})
