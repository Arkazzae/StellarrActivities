import test from 'node:test'
import assert from 'node:assert/strict'
import { chunkCenter, chunkMesh, localChunkMesh, emptyChunk, clusterMesh, reflectionTile, writeVehicle, writePalette, layout } from '../src/mesh.js'
import { forkBounds } from '../src/harbour.js'
import { World, SCALE, HEIGHT } from '../src/world.js'
import { colors, M } from '../src/materials.js'

test('reflection uploads do not overwrite the moving lift and a broken light clears its texel', () => {
  const world = new World(384,384)
  const {atlasHeight,atlasWidth,tileXY,liftRow} = layout(world)
  const pixels = new Uint8Array(4*atlasHeight*atlasWidth)
  const {w,d,h} = forkBounds
  const key = world.chunkCount-1, tile = tileXY(key)
  const offset = 4*(tile.x+tile.y*atlasWidth)
  const front = 4*((liftRow+d-1)*atlasWidth+w*h-1)
  const first = 4*liftRow*atlasWidth
  const last = offset+4*(31+31*atlasWidth)+3
  writePalette(pixels,layout(world))
  assert.equal(pixels[4*((liftRow-1)*atlasWidth+M.Lamp)+3],255)
  writeVehicle([[(-13)/8,1/16,(.5-d/2)/8,M.Lamp],[(w-14)/8,(h-.5)/8,(d/2-.5)/8,M.Steel]],pixels,layout(world))
  world.set(world.width-1,HEIGHT-1,world.depth-1,M.Lamp)
  reflectionTile(world,key,pixels,atlasWidth,offset)
  assert.equal(pixels[last],M.Lamp)
  world.set(world.width-1,HEIGHT-1,world.depth-1,M.Air)
  reflectionTile(world,key,pixels,atlasWidth,offset)
  assert.equal(pixels[last],0)
  assert.equal(pixels[first+3],255)
  assert.deepEqual([...pixels.slice(front,front+4)],[...colors[M.Steel].map(c=>Math.floor(c*255)),128])
})

// Validate the actual quantized Zorza static vertex stream. Round positions to
// cell boundaries, accounting for the 16-bit position range of each chunk.
function vertices(mesh) {
  assert.equal(mesh.layout,'static')
  assert.equal(mesh.vertices.byteLength,24*mesh.vertexCount)
  const data = new DataView(mesh.vertices.buffer,mesh.vertices.byteOffset,mesh.vertices.byteLength)
  return Array.from({length:mesh.vertexCount},(_,i) => {
    const off = 24*i
    const read = (at,low,high) => low+(high-low)*data.getUint16(off+at,true)/65535
    const p = mesh.aabbMin.map((lo,k) => Math.round(read(2*k,lo,mesh.aabbMax[k])*SCALE))
    let x = data.getInt16(off+8,true)/32767, y = data.getInt16(off+10,true)/32767
    const z = 1-Math.abs(x)-Math.abs(y)
    if (z < 0) {
      x += x < 0 ? -z : z
      y += y < 0 ? -z : z
    }
    const n = [x,y,z].map(v => v/Math.hypot(x,y,z))
    const id = Math.round(read(16,mesh.uvMin[0],mesh.uvMax[0]))
    const ambient = read(18,mesh.uvMin[1],mesh.uvMax[1])
    return {p,n,id,ambient}
  })
}

test('flat runs merge without removing faces, bridging gaps or blending two materials', () => {
  const w = new World()
  w.box(2,2,3,24,2,16,M.Teal)
  w.box(12,2,3,14,2,16,M.Red)
  w.box(9,2,3,2,2,16,M.Air)
  const mesh = chunkMesh(w,0)
  const points = vertices(mesh)
  const area = 2*(2*22+16*22+2*16*2)
  assert.ok(mesh.vertexCount/4 < area*0.6)
  assert.equal(mesh.submeshes[0].indexCount,mesh.vertexCount*1.5)
  let total = 0
  for (let i=0; i<points.length; i+=4) {
    const face = points.slice(i,i+4)
    for (const {p,id} of face) {
      assert.equal(id,face[0].id)
      assert.ok(id === M.Teal ? p[0] <= 12 : p[0] >= 12)
    }
    const [a,b,c] = face.map(v => v.p)
    assert.ok(Math.max(a[0],c[0]) <= 9 || Math.min(a[0],c[0]) >= 11)
    total += Math.hypot(...a.map((v,k) => v-b[k]))*Math.hypot(...b.map((v,k) => v-c[k]))
  }
  assert.equal(total,area)
  const top = points.filter(({n}) => n[1] > 0.97)
  assert.ok(top.some(({n}) => n[1] < 0.999)) // exposed edge
  assert.ok(top.some(({n}) => n[1] === 1)) // flat interior
})

test('a corner next to an overhang keeps a flat normal and receives contact shade', () => {
  const w = new World()
  w.set(10,2,10,M.White)
  w.set(11,3,10,M.Timber)
  const top = vertices(chunkMesh(w,0)).filter(({n,id}) => n[1] > 0.97 && id === M.White)
  const open = top.find(({p}) => p[0] === 10)
  const covered = top.find(({p}) => p[0] === 11)
  assert.equal(covered.n[1],1)
  assert.ok(open.n[0] < -0.07)
  assert.ok(covered.ambient < open.ambient)
})

test('an opening in a solid roof admits more light, with some lateral occlusion remaining', () => {
  const w = new World()
  w.set(15,1,16,M.White)
  const light = () => vertices(chunkMesh(w,0)).find(({id,n}) => id === M.White && n[1] > 0.97).ambient
  const sky = light()
  w.box(1,8,1,30,1,30,M.Roof)
  const covered = light()
  w.set(15,8,16,M.Air)
  const shaft = light()
  assert.ok(covered > 0.25 && covered < shaft && shaft < sky)
  assert.ok(sky > 0.99)
})

test('outer faces do not pick up occlusion wrapped from a different row', () => {
  const w = new World()
  w.set(0,8,10,M.White)
  const before = chunkMesh(w,0)
  w.box(w.width-2,8,8,2,25,5,M.Concrete)
  const after = chunkMesh(w,0)
  assert.deepEqual(before.vertices,after.vertices)
  assert.deepEqual(before.uvMin,after.uvMin)
})

test('mobile sections hide internal faces and pack bevel normals, empty slots stay valid', () => {
  const mesh = clusterMesh([[-1/16,0,0,M.Teal],[1/16,0,0,M.Teal]],0)
  assert.equal(mesh.vertexCount,40)
  assert.ok(vertices(mesh).some(({n}) => n[1] > 0.97 && n[1] < 1))
  assert.equal(clusterMesh([],1).vertexCount,4)
})

test('glass keeps its own draw range as windows break and preserves the opaque face behind it', () => {
  const w = new World()
  w.set(5,9,10,M.Iron)
  w.set(5,9,11,M.Glass)
  const window = chunkMesh(w,0)
  assert.equal(window.submeshes[0].indexCount,36)
  assert.equal(window.submeshes[1].indexCount,30)
  w.set(5,9,11,M.Air)
  const breach = chunkMesh(w,0)
  assert.deepEqual(window.submeshes.map(s=>s.material),breach.submeshes.map(s=>s.material))
  assert.equal(breach.submeshes[1].indexCount,3)
})

test('the full city atlas retains four materials per texel and fits a 4096 texture',()=>{
  const world=new World()
  const {atlasWidth,atlasHeight,tileXY}=layout(world)
  assert.ok(Math.max(atlasWidth,atlasHeight)<=4096)
  const k=world.chunkCount-1, rect=tileXY(k)
  assert.ok(rect.x+rect.width<=atlasWidth && rect.y+rect.height<=atlasHeight)
  const buffer=new Uint8Array(32*32*4)
  const ids=[M.Tin,M.Lamp,M.Red,M.Glass]
  for(let y=0;y<16;y++) world.set(world.width-1,HEIGHT-32+y*2,world.depth-1,ids[y%4])
  reflectionTile(world,k,buffer)
  for(const x of [15,31]) for(const y of [15,31]) {
    const start=(x+y*32)*4
    assert.deepEqual([...buffer.slice(start,start+4)],ids)
  }
})

test('welding shared corners changes neither triangle attributes nor materials',()=>{
  const world=new World()
  world.box(2,0,2,18,18,18,M.Brick)
  world.box(3,3,2,14,7,1,M.Glass)
  const original=chunkMesh(world,0), welded=chunkMesh(world,0,true)
  assert.ok(welded.vertexCount<original.vertexCount)
  assert.equal(welded.indices.length,original.indices.length)
  assert.deepEqual(welded.submeshes,original.submeshes)
  const a=vertices(original),b=vertices(welded)
  const stream=m=>new Uint16Array(m.indices.buffer,m.indices.byteOffset,m.indices.byteLength/2)
  const before=stream(original), after=stream(welded)
  for(let i=0;i<before.length;i++) assert.deepEqual(a[before[i]],b[after[i]])
})

test('local chunks reconstruct welded world positions, shading and glass at the far corner', () => {
  const world = new World(96,128)
  const key = world.chunkCount - 1
  const center = chunkCenter(world,key)
  assert.deepEqual(chunkCenter(world,0),[2,2,2])
  assert.deepEqual(chunkCenter(world,world.chunk(40,71,100)),[6,10,14])
  assert.deepEqual(center,[10,18,14])
  world.box(62,128,96,23,14,16,M.Brick)
  world.box(68,131,96,12,8,1,M.Glass)
  world.set(95,159,127,M.Roof)
  const original = chunkMesh(world,key,true)
  const local = localChunkMesh(world,key)
  assert.deepEqual(local.aabbMin,[-2,-2,-2])
  assert.deepEqual(local.aabbMax,[2,2,2])
  assert.deepEqual(local.submeshes,original.submeshes)
  assert.deepEqual(local.indices,original.indices)
  assert.deepEqual(local.vertices,original.vertices)
  const points = vertices(local)
  for (const {p} of points) for (let i=0; i<3; i++) p[i] += center[i]*SCALE
  assert.deepEqual(points,vertices(original))

  // Zorza's dynamic culling sphere includes the offset from the instance
  // transform to the centre of its box, in addition to the half-diagonal.
  function radius({aabbMin:lo,aabbMax:hi}) {
    const midpoint = hi.map((v,i) => (v+lo[i])/2)
    const half = hi.map((v,i) => (v-lo[i])/2)
    return Math.hypot(...midpoint) + Math.hypot(...half)
  }
  assert.equal(radius(local),Math.hypot(2,2,2))
  assert.ok(radius(original) > 20)
})

test('shared faces stay culled across local chunks and negative heights remain visible until empty', () => {
  const world = new World(64,32)
  const left = world.chunk(31,32,8), right = world.chunk(32,32,8)
  world.box(31,32,8,2,1,1,M.Teal)
  for (const key of [left,right]) {
    const mesh = localChunkMesh(world,key)
    assert.ok(mesh.aabbMax[1] < 0 && mesh.aabbMax[1] > -10)
    assert.equal(mesh.submeshes[0].indexCount,5*6)
  }
  world.set(32,32,8,M.Air)
  assert.equal(localChunkMesh(world,left).submeshes[0].indexCount,6*6)
  const empty = localChunkMesh(world,right)
  assert.ok(empty.aabbMax[1] < -10)
  assert.deepEqual(empty,emptyChunk(right))
})
