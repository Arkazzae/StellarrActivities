import { buildMesh, createModel, geometry } from 'zorzajs'
import { colors, M } from './materials.js'
import { forkBounds } from './harbour.js'
import { CHUNK, HEIGHT, PORT, SCALE } from './world.js'

// The shadow cast by a contact is evaluated per corner. The wider sky
// visibility is evaluated per face, on the air side of the surface.
const layouts = new WeakMap()
export function layout(world) {
  if (layouts.has(world)) return layouts.get(world)
  const {width,depth,plane,columns,chunkCount} = world
  const stride = [1,plane,width], limits = [width,HEIGHT,depth]
  const across = width>PORT?96:48, paletteRow = Math.ceil(chunkCount/across)*32, liftRow=paletteRow+1
  const result = {
    stride, limits, sides:makeSides(stride,limits),
    vehicleWidth:width>PORT?52:forkBounds.w,
    vehicleOrigin:width>PORT?20.5:13.5,
    across, paletteRow, liftRow, atlasWidth:across*32, atlasHeight:liftRow+forkBounds.d,
    tileXY: key => ({ x:(key%across)*32, y:Math.floor(key/across)*32, width:32, height:32 }),
  }
  layouts.set(world,result)
  return result
}
const occlusion = [1, 0.81, 0.63, 0.45]
const levels = 48
export const GLASS_MATERIAL = 8
// Moving pieces keep the grain, the brick bond and the scratches they had on
// the building. Their vertices carry the original cell instead of a colour.
export const LOOSE_MATERIAL = 12, LOOSE_GLASS = 13, CELLS = 256
const CELL_UNIT = 65535/CELLS

// A small cone of oblique rays catches light slipping under a lintel or
// through a breach. Take short steps near the face and wider ones outside.
function skyRays(d, normal, stride) {
  const rays = []
  for (let k = 0; k < 4; k++) {
    const sign = k & 1 ? -1 : 1
    let dx, dy, dz
    if (d === 1) {
      dx = sign * (k < 2 ? 1 : -0.3)
      dz = sign * (k < 2 ? 0.3 : 1)
      dy = normal[1] > 0 ? 1 : -0.38
    } else {
      dx = normal[0] * (k < 2 ? 0.42 : 1) + (d === 2 ? sign*0.68 : 0)
      dz = normal[2] * (k < 2 ? 0.42 : 1) + (d === 0 ? sign*0.68 : 0)
      dy = k < 2 ? 1 : 0.45
    }
    const ray = []
    for (const step of [1,2,3,4,6,9,13,18,24,32]) {
      const x = Math.round(dx*step), z = Math.round(dz*step)
      ray.push({x,z,offset:x+stride[2]*z+stride[1]*Math.round(dy*step), weight:20/(20+step)})
    }
    rays.push(ray)
  }
  return rays
}

function skyVisibility(data, i, f, x, y, z) {
  const {limits,stride} = f
  if (x < 0 || z < 0 || x >= limits[0] || z >= limits[2] || y >= HEIGHT) return levels
  const down = f.n[1] < 0
  let overhead = 1
  if (!down) {
    // The zenith ray samples every layer to catch one-cell roofs.
    const end = Math.min(64,HEIGHT-1-y)
    for (let h=1; h<=end; h++) {
      const id = data[i+h*stride[1]]
      if (!id) continue
      overhead = id === M.Glow || id === M.Lamp ? 1 : id === M.Glass ? 0.65 : h/(24+h)
      break
    }
  }
  let visibility = 1
  for (const ray of f.rays) {
    for (const s of ray) {
      // Array bounds clip Y. Clip X and Z explicitly so the address never
      // wraps onto the next row or layer at the edge of the harbour.
      if (x+s.x < 0 || x+s.x >= limits[0] || z+s.z < 0 || z+s.z >= limits[2]) break
      const id = data[i+s.offset]
      if (!id) continue
      if (id !== M.Glow && id !== M.Lamp) visibility -= (id === M.Glass ? 0.09 : 0.25)*s.weight
      break
    }
  }
  const light = down ? 0.4+0.24*visibility : 0.3+0.34*overhead+0.36*visibility
  return Math.round(light*levels)
}

// Face tangent followed by bitangent gives the outward normal. Each basis
// tilts only toward open convex edges. The engine normalizes both streams.
function makeSides(steps,limits) {
  return Array.from({length:6}, (_, side) => {
    const d = side >> 1, sign = side % 2 ? -1 : 1
    const u = (d + (sign > 0 ? 1 : 2)) % 3, v = 3-d-u
    const n = [0,0,0]
    n[d] = sign
    const basis = []
    for (let b=-1; b<=1; b++) for (let a=-1; a<=1; a++) {
      const normal = n.slice(), tangent = [0,0,0]
      normal[u] = 0.14*a
      normal[v] = 0.14*b
      tangent[u] = 1
      tangent[d] = -sign*normal[u]
      basis.push({ normal, tangent })
    }
    return {d,sign,u,v,n,side,basis,limits,stride:steps,rays:skyRays(d,n,steps),offset:steps[d]*sign,du:steps[u],dv:steps[v]}
  })
}
const mobileSides = makeSides([1,1024,1024*1024])
// Loose blocks are meshed in a 64³ box, one block at a time.
const BOX = 64, boxSides = makeSides([1,BOX*BOX,BOX],[BOX,BOX,BOX])
const box = new Uint8Array(BOX**3)

// Two bits of contact occlusion and an index into the 3×3 normal table.
// A diagonal occluder can darken a corner but never rounds a concave seam.
function corner(left,right,diagonal,tiltU,tiltV) {
  const contact = left && right ? 3 : Number(!!left)+Number(!!right)+Number(!!diagonal)
  const tilt = contact ? 0 : tiltU+3*tiltV
  return contact + 4*(4+tilt)
}

// The 54 normal and tangent pairs, encoded once by Zorza's own mesh builder.
const bases = (() => {
  const positions=[], normals=[], tangents=[], indices=[]
  for (const {basis} of mobileSides) for (const {normal,tangent} of basis) {
    const k=positions.length/3
    positions.push(k,0,0)
    normals.push(...normal)
    tangents.push(...tangent,1)
    indices.push(k,k,k)
  }
  const {vertices}=buildMesh({name:'bases',positions,normals,tangents,uvs:positions.flatMap((_,i)=>i%3?[0]:[]),indices})
  return Array.from({length:54},(_,k)=>vertices.slice(24*k+8,24*k+16))
})()
const shades = colors.map(rgb => rgb && occlusion.map(ao =>
  Uint8Array.of(...rgb.map(c => Math.min(255,Math.round(c*(0.2+0.8*ao)*255))),255)))
const unorm = v => Math.round(Math.round(v*65535e9)/1e9)

// Every voxel mesh shares one vertex format: a position on the grid, one of
// 54 bases, a palette entry and a few levels of light. Write Zorza's packed
// layout straight away. The general mesh builder measures the error of every
// vertex it packs, which took most of the time of a chunk update.
class Surface {
  constructor() {
    this.points = new Float64Array(3*2048)
    this.codes = new Int32Array(2048)
    this.count = 0
    this.indices = []
    this.glass = []
    this.p = [0,0,0]
    this.runs = []
    this.joints = null
    this.base = null
  }

  grow() {
    for (const key of ['points','codes']) {
      const next = new this[key].constructor(this[key].length*2)
      next.set(this[key])
      this[key] = next
    }
  }

  face(x, y, z, id, f, field, i, mobile = false) {
    const {d,sign,u,v,n,du,dv,limits} = f
    const p = this.p
    p[0] = x
    p[1] = y
    p[2] = z
    let a=16, b=16, c=16, e=16, sky=levels
    if (field) {
      // For the outermost layer use an out-of-range address for each
      // missing side, including when two offsets are added at a corner.
      const absent = -0x40000000
      const l = !mobile && p[u] === 0 ? absent : -du
      const r = !mobile && p[u]*8 === limits[u]-1 ? absent : du
      const bottom = !mobile && p[v] === 0 ? absent : -dv
      const top = !mobile && p[v]*8 === limits[v]-1 ? absent : dv
      const outer = !mobile && (p[d]*8+sign < 0 || p[d]*8+sign >= limits[d]) ? absent : i+f.offset
      // The quay itself is a separate mesh at height zero.
      const left = !mobile && u === 1 && y === 0 ? 1 : field[outer+l]
      const low = !mobile && v === 1 && y === 0 ? 1 : field[outer+bottom]
      const right = field[outer+r], high = field[outer+top]
      const nx = field[i+l] ? 0 : -1, px = field[i+r] ? 0 : 1
      const ny = field[i+bottom] ? 0 : -1, py = field[i+top] ? 0 : 1
      a = corner(left,low,field[outer+l+bottom],nx,ny)
      b = corner(right,low,field[outer+r+bottom],px,ny)
      c = corner(right,high,field[outer+r+top],px,py)
      e = corner(left,high,field[outer+l+top],nx,py)
      if (!mobile) sky = skyVisibility(field,outer,f,x*8+n[0],y*8+n[1],z*8+n[2])
      if (limits && this.extend(f,i,id,sky,a,b,c,e)) return
    }
    if (this.count+4 > this.codes.length) this.grow()
    const {points,codes} = this, k = this.count, base = (id<<16)|(sky<<10)|(f.side<<6)
    p[d] += sign > 0 ? 0.125 : 0
    for (let j = 0; j < 4; j++) {
      if (j === 1) p[u] += 0.125
      if (j === 2) p[v] += 0.125
      if (j === 3) p[u] -= 0.125
      points[3*(k+j)] = p[0]
      points[3*(k+j)+1] = p[1]
      points[3*(k+j)+2] = p[2]
      codes[k+j] = base | (j === 0 ? a : j === 1 ? b : j === 2 ? c : e)
    }
    this.count += 4
    const indices = id === M.Glass ? this.glass : this.indices
    if ((a&3)+(c&3) < (b&3)+(e&3)) indices.push(k,k+1,k+3, k+1,k+2,k+3)
    else indices.push(k,k+1,k+2, k,k+2,k+3)
  }

  // Extend a coplanar strip only if the material, corner lighting and
  // normals are constant along it. Retain all shading at either end.
  extend(f,i,id,sky,a,b,c,e) {
    const axis = f.d === 0 ? 2 : 0, alongU = f.u === axis
    if (alongU ? a !== b || e !== c : a !== e || b !== c) return false
    const slot = axis === 2 ? 2*(i&BOX-1)+f.side : 2*BOX+f.side
    const run = this.runs[slot] ??= { next:-1, key:0, first:0 }
    const key = id | sky<<8 | a<<14 | c<<20
    const match = run.next === i && run.key === key
    run.next = i+f.stride[axis]
    if (match) {
      this.points[run.first] += 0.125
      this.points[run.first+3] += 0.125
    } else {
      run.first = 3*this.count + (alongU ? 3 : 6) + axis
      run.key = key
    }
    return match
  }

  // Weld only corners with exactly the same material, face direction,
  // tangent, normal, contact shade and sky visibility, and the same block.
  weld() {
    const {points,codes,joints,count} = this
    let bits = 8
    while (1<<bits < 2*count) bits++
    const table = new Int32Array(1<<bits), to = new Uint32Array(count), mask = (1<<bits)-1
    let kept = 0
    for (let i=0; i<count; i++) {
      const x=points[3*i], y=points[3*i+1], z=points[3*i+2], code=codes[i], joint=joints ? joints[i] : 0
      let h = Math.imul((x*16|0)+Math.imul(y*16|0,8191)+Math.imul(z*16|0,524287)+joint*31,0x9e3779b1)^Math.imul(code,0x85ebca6b)
      h = (h^h>>>15)&mask
      for (;; h = h+1&mask) {
        const k = table[h]-1
        if (k < 0) break
        if (codes[k]===code && points[3*k]===x && points[3*k+1]===y && points[3*k+2]===z && (!joints || joints[k]===joint)) {
          to[i] = k
          break
        }
      }
      if (table[h]) continue
      table[h] = kept+1
      to[i] = kept
      points[3*kept] = x
      points[3*kept+1] = y
      points[3*kept+2] = z
      codes[kept] = code
      if (joints) joints[kept] = joint
      kept++
    }
    this.count = kept
    for (const indices of [this.indices,this.glass]) {
      for (let j=0; j<indices.length; j++) indices[j] = to[indices[j]]
    }
  }

  build(name) {
    // Keep an empty slot replaceable with identical layout and submesh count.
    if (!this.count) this.face(0,-100,0,M.Black,mobileSides[2])
    // Keep the ranges even when a window is entirely gone. Replacing a
    // Zorza mesh may resize ranges but may not change their materials.
    // A degenerate triangle keeps empty draw ranges valid on both backends.
    if (!this.indices.length) this.indices.push(0,0,0)
    if (!this.glass.length) this.glass.push(0,0,0)
    const {points,codes,count,joints} = this, solid = this.indices.length
    const lo=[Infinity,Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity,-Infinity]
    const light = codes => (codes>>10&63)/levels*occlusion[codes&3]
    let first=Infinity, last=-Infinity
    for (let i=0; i<count; i++) {
      for (let k=0; k<3; k++) {
        const v = points[3*i+k]
        if (v < lo[k]) lo[k] = v
        if (v > hi[k]) hi[k] = v
      }
      const id = codes[i]>>16, l = Math.fround(light(codes[i]))
      if (id < first) first = id
      if (id > last) last = id
      if (l < lo[3]) lo[3] = l
      if (l > hi[3]) hi[3] = l
    }
    const stride = joints ? 32 : 24, vertices = new Uint8Array(count*stride), words = new Uint16Array(vertices.buffer)
    const scale = lo.map((v,k) => hi[k] > v ? 1/(hi[k]-v) : 0), step = last > first ? 65535/(last-first) : 0
    const base = this.base
    for (let i=0; i<count; i++) {
      const o = i*stride, w = o>>1, code = codes[i], id = code>>16
      for (let k=0; k<3; k++) words[w+k] = scale[k] && unorm((points[3*i+k]-lo[k])/(hi[k]-lo[k]))
      words[w+3] = 65535
      const basis = bases[9*(code>>6&15)+(code>>2&15)]
      for (let k=0; k<8; k++) vertices[o+8+k] = basis[k]
      if (base) {
        // The place of this corner on the untouched building, in cells. Two
        // axes go to the texture coordinates, the third one to a byte.
        const side = code>>6&15, d = side>>1, u = d ? 0 : 1, v = d === 2 ? 1 : 2
        words[w+8] = Math.round((points[3*i+u]*SCALE-base[u])*CELL_UNIT)
        words[w+9] = Math.round((points[3*i+v]*SCALE-base[v])*CELL_UNIT)
        vertices[o+20] = Math.round(255*(0.2+0.8*occlusion[code&3]))
        vertices[o+21] = id
        vertices[o+22] = Math.round(points[3*i+d]*SCALE-base[d])-(side&1 ? 0 : 1)
        vertices[o+23] = side
      } else {
        words[w+8] = Math.round((id-first)*step)
        words[w+9] = scale[3] && Math.round((Math.fround(light(code))-lo[3])/(hi[3]-lo[3])*65535)
        const shade = shades[id][code&3]
        for (let k=0; k<4; k++) vertices[o+20+k] = shade[k]
      }
      if (joints) {
        vertices[o+24] = joints[i]
        vertices[o+28] = 255
      }
    }
    const total = solid+this.glass.length, wide = count > 65535
    const indices = new (wide ? Uint32Array : Uint16Array)(total)
    indices.set(this.indices)
    indices.set(this.glass,solid)
    return {
      name, layout:joints ? 'skinned' : 'static', vertexCount:count, vertices,
      indices:new Uint8Array(indices.buffer), indexFormat:wide ? 'uint32' : 'uint16',
      aabbMin:lo.slice(0,3), aabbMax:hi.slice(0,3), vertexColors:true,
      uvMin:base ? [0,0] : [first,lo[3]], uvMax:base ? [CELLS,CELLS] : [last,hi[3]],
      submeshes:[
        {firstIndex:0,indexCount:solid,material:base ? LOOSE_MATERIAL : 0},
        {firstIndex:solid,indexCount:this.glass.length,material:base ? LOOSE_GLASS : GLASS_MATERIAL},
      ], indicesChecked:true,
    }
  }
}

export function emptyChunk(key) {
  return new Surface().build('dock'+key)
}

// Keep the instance origin fixed across edits, even when only a single
// corner survives. Every visible vertex stays within half a chunk per axis.
export function chunkCenter({columns, rows, layer}, key) {
  const size = CHUNK / SCALE
  return [
    (key % columns + 0.5) * size,
    (Math.floor(key / layer) + 0.5) * size,
    (Math.floor(key / columns) % rows + 0.5) * size,
  ]
}

export function chunkMesh(world, key, weld = false) {
  return buildChunk(world, key, weld, false)
}

export function localChunkMesh(world, key) {
  return buildChunk(world, key, true, true)
}

function buildChunk(world, key, weld, local) {
  const {data} = world
  const {sides,limits} = layout(world)
  const [cx, cy, cz] = chunkCenter(world, key)
  const x0 = cx*SCALE - CHUNK/2, y0 = cy*SCALE - CHUNK/2, z0 = cz*SCALE - CHUNK/2
  const mesh = new Surface()
  for (let y = y0; y < y0+CHUNK; y++) for (let z = z0; z < z0+CHUNK; z++) {
    let i = world.index(x0,y,z)
    for (let x = x0; x < x0+CHUNK; x++, i++) {
      const id = data[i]
      if (!id) continue
      for (const f of sides) {
        const axis = f.d === 0 ? x : f.d === 1 ? y : z
        const adjacent = axis + f.sign
        if (f.d === 1 && adjacent < 0) continue
        const j = i + f.offset
        if (adjacent >= 0 && adjacent < limits[f.d] && data[j] &&
          (data[j] !== M.Glass || id === M.Glass)) continue
        mesh.face(x/SCALE,y/SCALE,z/SCALE,id,f,data,i)
      }
    }
  }
  if(weld && mesh.count) mesh.weld()
  // Sample neighbours and lighting in world space. Recenter before Zorza
  // calculates bounds and before build() inserts the empty-slot marker.
  if (local) {
    const p = mesh.points
    for (let i = 0; i < 3*mesh.count; i += 3) {
      p[i] -= cx
      p[i+1] -= cy
      p[i+2] -= cz
    }
  }
  return mesh.build('dock'+key)
}

// A vehicle: cells are metres from its own origin.
export function clusterMesh(cells, slot) {
  const mesh = new Surface()
  mesh.base = cells.length ? [0,1,2].map(k => cells.reduce((low,c) => Math.min(low,c[k]*SCALE-.5),1e9)) : [0,0,0]
  const keyOf = (x,y,z) => Math.round(8*x) + 1024*(Math.round(8*y) + 1024*Math.round(8*z))
  const occupied = Object.create(null)
  for (const [x,y,z,id] of cells) occupied[keyOf(x,y,z)] = id
  for (const [x,y,z,id] of cells) {
    const i = keyOf(x,y,z)
    for (const f of mobileSides) {
      const neighbor = occupied[i+f.offset]
      if (!neighbor || (neighbor === M.Glass && id !== M.Glass)) mesh.face(x-1/16,y-1/16,z-1/16,id,f,occupied,i,true)
    }
  }
  return mesh.build('fall'+slot)
}

// A falling section is one skinned mesh with a joint for every block. When
// it breaks up, the blocks follow other bodies and no geometry changes. The
// faces between two blocks are part of the mesh, so a crack is never hollow.
// `sizes` splits `cells` and `ids` into blocks. Cells are world addresses.
export const REACH = 26
export function wreckMesh({name,cells,ids,sizes,origin,width,plane}) {
  const mesh = new Surface()
  mesh.joints = []
  mesh.base = [1e9,1e9,1e9]
  for (const i of cells) {
    const x=i%width, y=Math.floor(i/plane), z=(i%plane-x)/width
    if (x<mesh.base[0]) mesh.base[0]=x
    if (y<mesh.base[1]) mesh.base[1]=y
    if (z<mesh.base[2]) mesh.base[2]=z
  }
  const corner = mesh.base.slice()
  for (let k=0; k<3; k++) mesh.base[k] -= origin[k]*SCALE
  for (let n=0,first=0; n<sizes.length; first+=sizes[n++]) {
    const last = first+sizes[n]
    let x0=1e9, y0=1e9, z0=1e9, x1=0, y1=0, z1=0
    for (let k=first; k<last; k++) {
      const i=cells[k], x=i%width, y=Math.floor(i/plane), z=(i%plane-x)/width
      x0=Math.min(x0,x); y0=Math.min(y0,y); z0=Math.min(z0,z)
      x1=Math.max(x1,x); y1=Math.max(y1,y); z1=Math.max(z1,z)
    }
    // A block larger than the box is cut into slabs along its long side.
    const span = BOX-2
    for (let oz=z0; oz<=z1; oz+=span) for (let oy=y0; oy<=y1; oy+=span) for (let ox=x0; ox<=x1; ox+=span) {
      const w=Math.min(span,x1-ox+1), h=Math.min(span,y1-oy+1), d=Math.min(span,z1-oz+1)
      for (let k=first; k<last; k++) {
        const i=cells[k], x=i%width-ox, y=Math.floor(i/plane)-oy, z=Math.floor(i%plane/width)-oz
        if (x>=-1 && y>=-1 && z>=-1 && x<=span && y<=span && z<=span) box[x+1+BOX*(z+1+BOX*(y+1))]=ids[k]
      }
      mesh.runs.length = 0
      for (let y=1; y<=h; y++) for (let z=1; z<=d; z++) {
        let i=1+BOX*(z+BOX*y)
        for (let x=1; x<=w; x++,i++) {
          const id=box[i]
          if (!id) continue
          for (const f of boxSides) {
            const next=box[i+f.offset]
            if (next && (next!==M.Glass || id===M.Glass)) continue
            mesh.face((ox+x-1)/SCALE-origin[0],(oy+y-1)/SCALE-origin[1],(oz+z-1)/SCALE-origin[2],id,f,box,i,true)
          }
        }
      }
      for (let y=0; y<=h+1; y++) for (let z=0; z<=d+1; z++) {
        const i=BOX*(z+BOX*y)
        box.fill(0,i,i+w+2)
      }
    }
    while (mesh.joints.length < mesh.count) mesh.joints.push(n)
  }
  if (mesh.count) mesh.weld()
  else mesh.joints.push(0,0,0,0)
  const built = mesh.build(name)
  // Pieces travel. Keep the whole section in view until they are far away.
  return {...built, corner,
    boundsMin:built.aabbMin.map(v=>v-REACH), boundsMax:built.aabbMax.map(v=>v+REACH)}
}

// Each reflection texel holds the material indices of four successive
// height slices. The colour and light response come from a single palette
// row. The vehicle below that row retains full resolution and RGB.
export function writePalette(pixels,{paletteRow,atlasWidth}) {
  for (let id=1; id<colors.length; id++) {
    const i=4*(paletteRow*atlasWidth+id)
    const c=colors[id]
    pixels[i]=c[0]*255
    pixels[i+1]=c[1]*255
    pixels[i+2]=c[2]*255
    pixels[i+3]=id===M.Glow || id===M.Lamp ? 255 : 128
  }
}
export function writeVehicle(voxels,pixels,{atlasWidth,liftRow,vehicleOrigin,vehicleWidth}) {
  for (const [x,y,z,id] of voxels) {
    const u = Math.floor(x*8+vehicleOrigin) + Math.floor(y*8)*vehicleWidth
    const v = liftRow + Math.floor(z*8+forkBounds.d/2)
    const i = 4*(u+v*atlasWidth)
    const c = colors[id]
    pixels[i] = c[0]*255
    pixels[i+1] = c[1]*255
    pixels[i+2] = c[2]*255
    pixels[i+3] = id === M.Lamp || id === M.Tail ? 255 : 128
  }
}
export function reflectionTile(world, key, pixels, stride = 32, offset = 0) {
  const {data,width,columns,rows,layer,plane} = world
  const base = world.index(key%columns*CHUNK,Math.floor(key/layer)*CHUNK,(Math.floor(key/columns)%rows)*CHUNK)
  for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) {
    let dest = offset + 4*((16*(y>>3)+z)*stride+16*((y>>2)&1))+(y&3)
    let i = base+2*width*z+2*plane*y
    for (let x = 0; x < 16; x++, dest+=4, i+=2) {
      const j = i+plane
      const id = data[j] || data[j+1] || data[j+width] || data[j+width+1] ||
                 data[i] || data[i+1] || data[i+width] || data[i+width+1]
      pixels[dest] = id
    }
  }
}
export function boxes(name, parts, material = 1) {
  const model = createModel()
  for (const [x,y,z,w,h,d,color] of parts) {
    model.add(geometry.box(w,h,d), {position:[x,y,z], color, material})
  }
  return model.build(name, {wideIndices:true})
}
