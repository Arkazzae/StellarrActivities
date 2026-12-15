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

// Two bits of contact occlusion and an index into the 3×3 normal table.
// A diagonal occluder can darken a corner but never rounds a concave seam.
function corner(left,right,diagonal,tiltU,tiltV) {
  const contact = left && right ? 3 : Number(!!left)+Number(!!right)+Number(!!diagonal)
  const tilt = contact ? 0 : tiltU+3*tiltV
  return contact + 4*(4+tilt)
}

class Surface {
  constructor() {
    this.positions = []
    this.indices = []
    this.glass = []
    this.normals = []
    this.tangents = []
    this.colors = []
    this.uvs = []
    this.p = [0,0,0]
    this.runs = []
    this.corners = []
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
      if (!mobile) {
        sky = skyVisibility(field,outer,f,x*8+n[0],y*8+n[1],z*8+n[2])
        if (this.extend(f,i,id,sky,a,b,c,e)) return
      }
    }
    const rgb = colors[id]
    const base = this.positions.length/3
    p[d] += sign > 0 ? 0.125 : 0
    for (let j = 0; j < 4; j++) {
      if (j === 1) p[u] += 0.125
      if (j === 2) p[v] += 0.125
      if (j === 3) p[u] -= 0.125
      const code = j === 0 ? a : j === 1 ? b : j === 2 ? c : e
      const {normal,tangent} = f.basis[code >> 2]
      if(!mobile) this.corners.push((id<<16)|(sky<<10)|(f.side<<6)|code)
      this.positions.push(p[0],p[1],p[2])
      this.normals.push(normal[0],normal[1],normal[2])
      this.tangents.push(tangent[0],tangent[1],tangent[2],1)
      const ao = occlusion[code & 3], contact = 0.2+0.8*ao
      this.colors.push(rgb[0]*contact, rgb[1]*contact, rgb[2]*contact, 1)
      this.uvs.push(id, sky/levels*ao)
    }
    const k = base
    const indices = id === M.Glass ? this.glass : this.indices
    if ((a&3)+(c&3) < (b&3)+(e&3)) indices.push(k,k+1,k+3, k+1,k+2,k+3)
    else indices.push(k,k+1,k+2, k,k+2,k+3)
  }

  // Extend a coplanar strip only if the material, corner lighting and
  // normals are constant along it. Retain all shading at either end.
  extend(f,i,id,sky,a,b,c,e) {
    const axis = f.d === 0 ? 2 : 0, alongU = f.u === axis
    if (alongU ? a !== b || e !== c : a !== e || b !== c) return false
    const slot = axis === 2 ? 2*(i&31)+f.side : 64+f.side
    const run = this.runs[slot] ??= { next:-1, key:0, first:0 }
    const key = id | sky<<8 | a<<14 | c<<20
    const match = run.next === i && run.key === key
    run.next = i+f.stride[axis]
    if (match) {
      this.positions[run.first] += 0.125
      this.positions[run.first+3] += 0.125
    } else {
      run.first = this.positions.length + (alongU ? 3 : 6) + axis
      run.key = key
    }
    return match
  }

  // Weld only corners with exactly the same material, face direction,
  // tangent, normal, contact shade and sky visibility. A chunk spans at
  // most 33 positions on each axis, so six bits per coordinate suffice.
  weld() {
    const ids=new Map(), compressed=new Uint32Array(this.corners.length)
    const streams=[[this.positions,3],[this.normals,3],[this.tangents,4],[this.colors,4],[this.uvs,2]]
    for(let i=0;i<compressed.length;i++) {
      const p=this.positions
      const cell=(p[i*3]*8&63)|((p[i*3+1]*8&63)<<6)|((p[i*3+2]*8&63)<<12)
      const key=cell*0x1000000+this.corners[i]
      const prev=ids.get(key)
      if(prev!==undefined) { compressed[i]=prev; continue }
      const to=ids.size
      compressed[i]=to
      ids.set(key,to)
      if(i!==to) for(const [data,n] of streams) {
        for(let j=0;j<n;j++) data[to*n+j]=data[i*n+j]
      }
    }
    for(const [data,n] of streams) data.length=ids.size*n
    for(const indices of [this.indices,this.glass]) {
      for(let j=0;j<indices.length;j++) indices[j]=compressed[indices[j]]
    }
  }

  build(name) {
    // Keep an empty slot replaceable with identical layout and submesh count.
    if (!this.positions.length) this.face(0,-100,0,M.Black,mobileSides[2])
    // Keep the ranges even when a window is entirely gone. Replacing a
    // Zorza mesh may resize ranges but may not change their materials.
    // A degenerate triangle keeps empty draw ranges valid on both backends.
    if (!this.indices.length) this.indices.push(0,0,0)
    if (!this.glass.length) this.glass.push(0,0,0)
    const solid = this.indices.length
    for (const index of this.glass) this.indices.push(index)
    return buildMesh({name, ...this, wideIndices:true, submeshes:[
      {firstIndex:0,indexCount:solid,material:0},
      {firstIndex:solid,indexCount:this.glass.length,material:GLASS_MATERIAL},
    ]})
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
  if(weld && mesh.corners.length) mesh.weld()
  // Sample neighbours and lighting in world space. Recenter before Zorza
  // calculates bounds and before build() inserts the empty-slot marker.
  if (local) {
    const p = mesh.positions
    for (let i = 0; i < p.length; i += 3) {
      p[i] -= cx
      p[i+1] -= cy
      p[i+2] -= cz
    }
  }
  return mesh.build('dock'+key)
}

export function clusterMesh(cells, slot) {
  const mesh = new Surface()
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
