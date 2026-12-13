import test from 'node:test'
import assert from 'node:assert/strict'
import { atlasHeight, atlasWidth, chunkMesh, clusterMesh, liftRow, reflectionTile, tileXY, writeLift, chunkCount } from '../src/mesh.js'
import { forkBounds } from '../src/harbour.js'
import { World, SCALE, HEIGHT } from '../src/world.js'
import { colors, M } from '../src/materials.js'

test('reflection uploads do not overwrite the moving lift and a broken light clears its texel', () => {
  const world = new World(), pixels = new Uint8Array(4*atlasHeight*atlasWidth)
  const {w,d,h} = forkBounds
  const key = chunkCount-1, tile = tileXY(key)
  const offset = 4*(tile.x+tile.y*atlasWidth)
  const front = 4*((liftRow+d-1)*atlasWidth+w*h-1)
  const first = 4*liftRow*atlasWidth
  writeLift([[(-13)/8,1/16,(.5-d/2)/8,M.Lamp],[(w-14)/8,(h-.5)/8,(d/2-.5)/8,M.Steel]],pixels)
  world.set(383,HEIGHT-1,383,M.Lamp)
  reflectionTile(world.data,key,pixels,atlasWidth,offset)
  assert.equal(pixels[first-1],255)
  world.set(383,HEIGHT-1,383,M.Air)
  reflectionTile(world.data,key,pixels,atlasWidth,offset)
  assert.equal(pixels[first-1],0)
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
  const mesh = chunkMesh(w.data,0)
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
  const top = vertices(chunkMesh(w.data,0)).filter(({n,id}) => n[1] > 0.97 && id === M.White)
  const open = top.find(({p}) => p[0] === 10)
  const covered = top.find(({p}) => p[0] === 11)
  assert.equal(covered.n[1],1)
  assert.ok(open.n[0] < -0.07)
  assert.ok(covered.ambient < open.ambient)
})

test('an opening in a solid roof admits more light, with some lateral occlusion remaining', () => {
  const w = new World()
  w.set(15,1,16,M.White)
  const light = () => vertices(chunkMesh(w.data,0)).find(({id,n}) => id === M.White && n[1] > 0.97).ambient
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
  const before = chunkMesh(w.data,0)
  w.box(382,8,8,2,25,5,M.Concrete)
  const after = chunkMesh(w.data,0)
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
  const window = chunkMesh(w.data,0)
  assert.equal(window.submeshes[0].indexCount,36)
  assert.equal(window.submeshes[1].indexCount,30)
  w.set(5,9,11,M.Air)
  const breach = chunkMesh(w.data,0)
  assert.deepEqual(window.submeshes.map(s=>s.material),breach.submeshes.map(s=>s.material))
  assert.equal(breach.submeshes[1].indexCount,3)
})
