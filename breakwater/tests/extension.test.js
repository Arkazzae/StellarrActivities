import test from 'node:test'
import assert from 'node:assert/strict'
import { surroundings, buildExtension } from '../src/extension.js'
import { WIDTH, DEPTH, WATERFRONT, QUAY, trail } from '../src/geography.js'
import { SCALE, CHUNK, HEIGHT } from '../src/world.js'
import { M, colors } from '../src/materials.js'
import { GLASS_MATERIAL } from '../src/mesh.js'

const width=WIDTH*SCALE, depth=DEPTH*SCALE, rim=20*SCALE
const quay=QUAY*SCALE, coast=WATERFRONT*SCALE

test('all four 20 m strips stay outside the editable town and shipyard',()=>{
  const strips={north:new Set(),south:new Set(),west:new Set(),east:new Set()}
  const frontages={north:new Set(),south:new Set(),east:new Set()}
  function record(side,start,end,along,length) {
    for(let i=start;i<end;i++) strips[side].add(Math.floor(i/CHUNK))
    for(let i=along;i<along+length;i++) frontages[side]?.add(Math.floor(i/(4*CHUNK)))
  }
  let boats=false
  surroundings({box(x,y,z,w,h,d,id) {
    assert.ok([x,y,z,w,h,d,id].every(Number.isInteger))
    assert.ok(w>0 && h>0 && d>0 && colors[id])
    assert.ok(x>=-rim && x+w<=width+rim && z>=-rim && z+d<=depth+rim)
    assert.ok(y>=-12 && y+h<=HEIGHT)
    // Include air cuts in the exclusion test. The playable footprint
    // is L-shaped, with a second 20 m strip inside the harbour inlet.
    if(x+w>0 && z+d>0) {
      assert.ok(x>=coast || z>=depth,'town overlap at '+[x,y,z])
      assert.ok(x>=width || z>=quay,'shipyard overlap at '+[x,y,z])
    }
    if(z+d>quay+rim) assert.ok(x+w<=coast+rim)
    if(id===M.Air) return
    if(x+w<=0) record('west',-x-w,-x,z,d)
    else if(z+d<=0) record('north',-z-d,-z,x,w)
    else if(z>=depth) record('south',z-depth,z+d-depth,x,w)
    else if(z<quay) record('east',x-width,x+w-width,z,d)
    else if(x>=coast && y<0 && y+h>0) boats=true
    if(y<4*SCALE && x<40*SCALE && x>=0) for(let i=z;i<z+d;i++) {
      const path=trail(i/SCALE)*SCALE
      assert.ok(x+w<=path-2.5*SCALE || x>=path+2.5*SCALE,'trail obstructed at '+[x,y,i])
    }
  }})
  assert.ok(boats)
  for(const [side,bands] of Object.entries(strips)) {
    for(let i=0;i<rim/CHUNK;i++) assert.ok(bands.has(i),side+' missing depth band '+i)
  }
  // The western islands leave stretches of open water between them.
  for(const [side,end] of Object.entries({north:width,south:coast,east:quay})) {
    for(let i=0;i<end/(4*CHUNK);i++) assert.ok(frontages[side].has(i),side+' missing sector '+i)
  }
})

function indices(mesh) {
  const Type=mesh.indexFormat==='uint32'?Uint32Array:Uint16Array
  return new Type(mesh.indices.buffer,mesh.indices.byteOffset,mesh.indices.byteLength/Type.BYTES_PER_ELEMENT)
}

test('every static sector has one placement and complete solid or glass draw ranges',async()=>{
  const meshes=[]
  const placed=await buildExtension(meshes)
  const origins=new Map(placed.map(p=>[p.name,p.position]))
  assert.ok(placed.length>0)
  assert.equal(origins.size,placed.length)
  for(const mesh of meshes) {
    const position=origins.get(mesh.name)
    assert.ok(position?.every(Number.isFinite))
    origins.delete(mesh.name)
    for(let axis=0;axis<3;axis++) {
      const lo=mesh.aabbMin[axis]+position[axis], hi=mesh.aabbMax[axis]+position[axis]
      assert.ok(lo<hi && lo>=-20 && hi<=[WIDTH+20,HEIGHT/SCALE,DEPTH+20][axis])
    }
    const ids=indices(mesh)
    let cursor=0
    for(const range of mesh.submeshes) {
      assert.equal(range.firstIndex,cursor)
      assert.ok(range.material===0 || range.material===GLASS_MATERIAL)
      assert.ok(range.indexCount>0 && range.indexCount%3===0)
      cursor+=range.indexCount
    }
    assert.equal(cursor,ids.length)
    assert.ok(ids.length>0 && ids.every(i=>i<mesh.vertexCount))
  }
  assert.equal(origins.size,0)
})

test('a hollow block crossing eight tiles retains its opening and a single face below glass',async()=>{
  const meshes=[]
  const placements=await buildExtension(meshes,undefined,({box})=>{
    box(-2,-2,-2,4,4,4,M.Iron)
    box(-2,0,-2,4,2,4,M.Glass)
    box(-1,-2,-1,2,4,2,M.Air)
  })
  // Recover signed triangle areas in cell units. No interior tile seams
  // should appear at x=0 or z=0. Only iron faces upwards at y=0.
  const areas=new Map()
  for(const mesh of meshes) {
    const {position}=placements.find(p=>p.name===mesh.name)
    const view=new DataView(mesh.vertices.buffer,mesh.vertices.byteOffset)
    const ids=indices(mesh)
    const point=i=>position.map((origin,a)=>{
      const t=view.getUint16(ids[i]*24+2*a,true)/65535
      return Math.round((origin+mesh.aabbMin[a]+t*(mesh.aabbMax[a]-mesh.aabbMin[a]))*SCALE)
    })
    for(const {firstIndex,indexCount,material} of mesh.submeshes) {
      for(let i=firstIndex;i<firstIndex+indexCount;i+=3) {
        const p=point(i), q=point(i+1), r=point(i+2)
        const axis=p.findIndex((v,a)=>v===q[a] && v===r[a])
        assert.ok(axis>=0)
        const a=(axis+1)%3, b=(axis+2)%3
        const area=((q[a]-p[a])*(r[b]-p[b])-(r[a]-p[a])*(q[b]-p[b]))/2
        assert.notEqual(area,0)
        const key=[material,axis,p[axis],Math.sign(area)].join(',')
        areas.set(key,(areas.get(key)??0)+Math.abs(area))
      }
    }
  }
  const expected=new Map()
  for(const material of [0,GLASS_MATERIAL]) for(const axis of [0,2]) for(const side of [-1,1]) {
    expected.set([material,axis,side*2,side].join(','),8)
    expected.set([material,axis,side,-side].join(','),4)
  }
  expected.set('0,1,-2,-1',12)
  expected.set('0,1,0,1',12)
  expected.set([GLASS_MATERIAL,1,2,1].join(','),12)
  assert.deepEqual(areas,expected)
})
