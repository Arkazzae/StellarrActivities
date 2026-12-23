import { buildMesh } from 'zorzajs'
import { colors, M } from './materials.js'
import { CHUNK, SCALE } from './world.js'

// One mesh per vertical column. A one-cell halo supplies both seam
// visibility and the diagonal neighbours used by corner occlusion.
const row = CHUNK + 2, plane = row * row
const stride = [1, plane, row]
const outside = 255
const light = [1, 205/255, 158/255, 108/255]

export function earthCenter(world, key) {
  return [
    (key % world.columns + .5) * CHUNK / SCALE,
    -world.earth.depth / (2*SCALE),
    (Math.floor(key / world.columns) + .5) * CHUNK / SCALE,
  ]
}

// Unallocated columns are uncut. The only geometry they can own is
// the rock wall of a neighbouring excavation right up against the seam.
function openBorder(world, key) {
  const { columns, earth } = world
  const x = key % columns
  function cut(adjacent, start, step) {
    const tile = earth.tiles.get(adjacent)
    if (!tile) return false
    for (let k=0; k<CHUNK; k++) {
      const col = start + k*step
      if (!tile[col]) continue // no bedrock under the sea
      for (let p=col+CHUNK*CHUNK; p<tile.length; p+=CHUNK*CHUNK) if (!tile[p]) return true
    }
    return false
  }
  return (x > 0 && cut(key-1, CHUNK-1, CHUNK)) ||
    (x+1 < columns && cut(key+1, 0, CHUNK)) ||
    cut(key-columns, CHUNK*(CHUNK-1), 1) || cut(key+columns, 0, 1)
}

function sample(world, key, tile) {
  const depth = world.earth.depth
  const x0 = (key % world.columns)*CHUNK, z0 = Math.floor(key/world.columns)*CHUNK
  const field = new Uint8Array((depth+2)*plane)
  if (tile) {
    let source = 0
    for (let y=1; y<=depth; y++) {
      for (let z=1; z<=CHUNK; z++) {
        const base = y*plane+z*row+1
        for (let x=0; x<CHUNK; x++) field[base+x] = tile[source++]
      }
    }
  } else field.fill(outside)
  for (let z=0; z<row; z++) for (let x=0; x<row; x++) {
    const u=x0+x-1, v=z0+z-1, base=plane+z*row+x
    const border = x===0 || x===row-1 || z===0 || z===row-1
    if (border || !tile) {
      // Only a one-cell skin is needed on an uncut tile.
      if (!border && x>1 && z>1 && x<CHUNK && z<CHUNK) continue
      for (let y=0; y<depth; y++) field[base+y*plane] = world.get(u,y-depth,v)
    }
    if (!world.get(u,-depth,v)) {
      // The coast has its own vertical retaining walls. Suppress every
      // interface with the sea, including the underside of an overhang.
      for (let y=0; y<=depth; y++) field[base+y*plane] = outside
    } else field[base+depth*plane] = world.get(u,0,v)
  }
  return field
}

function corner(a,b,c) {
  return a && b ? 3 : Number(!!a) + Number(!!b) + Number(!!c)
}

// Sample in the empty half-space. Adjacent polygons then agree on the
// light at each shared vertex, even if different tiles own the faces.
export function shade(f, i, u, v) {
  const l=f[i-u], r=f[i+u], b=f[i-v], t=f[i+v]
  return corner(l,b,f[i-u-v]) | corner(r,b,f[i+u-v])<<2 |
    corner(r,t,f[i+u+v])<<4 | corner(l,t,f[i-u+v])<<6
}

function quad(mesh, axis, slice, u, v, w, h, code) {
  const id = code & 255, reverse = code & 256, ao = code >> 9
  const [r,g,b] = colors[id]
  const { positions, normals, tangents, uvs, colors:rgb, half, point } = mesh
  const indices = mesh.glass && id===M.Glass ? mesh.glass : mesh.indices
  const start = positions.length/3, a=(axis+1)%3, c=(axis+2)%3
  point[axis] = slice
  const sign = reverse ? -1 : 1
  for (let k=0; k<4; k++) {
    point[a] = u + (k===1 || k===2 ? w : 0)
    point[c] = v + (k>=2 ? h : 0)
    positions.push((point[0]-half[0])/SCALE, (point[1]-half[1])/SCALE, (point[2]-half[2])/SCALE)
    normals.push(axis===0?sign:0, axis===1?sign:0, axis===2?sign:0)
    tangents.push(a===0?1:0, a===1?1:0, a===2?1:0, sign)
    const value=light[(ao>>(2*k))&3]
    const contact=mesh.glass ? .2+.8*value : 1
    rgb.push(r*contact,g*contact,b*contact,1)
    uvs.push(id,value)
  }
  // Flip both the winding on negative sides and the interpolation
  // diagonal when the opposite pair of corners is more occluded.
  const p=start, q=start+(reverse?3:1), s=start+2, t=start+(reverse?1:3)
  if ((ao&3)+((ao>>4)&3) < ((ao>>2)&3)+(ao>>6)) indices.push(p,q,t,q,s,t)
  else indices.push(p,q,s,p,s,t)
}

// Fuse whole rectangles on flat spans and long strips along creases.
// Merging in one direction is safe only when that pair of edges has
// identical lighting. Keep uneven corners as individual quads.
export function rectangles(mesh, mask, axis, slice, width, height) {
  for (let v=0; v<height; v++) for (let u=0; u<width; u++) {
    const p=v*width+u, code=mask[p]
    if (!code) continue
    const ao=code>>9, a=ao&3, b=(ao>>2)&3, c=(ao>>4)&3, d=ao>>6
    let w=1, h=1
    if (a===b && c===d) while (u+w<width && mask[p+w]===code) w++
    if (a===d && b===c) {
      grow: while (v+h<height) {
        for (let j=0; j<w; j++) if (mask[p+h*width+j]!==code) break grow
        h++
      }
    }
    quad(mesh,axis,slice,u,v,w,h,code)
    for (let k=0; k<h; k++) mask.fill(0,p+k*width,p+k*width+w)
    u += w-1
  }
}

// What a column looks like with its halo, or null where nothing was dug.
export function earthField(world, key) {
  const tile = world.earth.tiles.get(key)
  return tile || openBorder(world,key) ? sample(world,key,tile) : null
}

export function earthMesh(world, key, material) {
  const field = earthField(world,key)
  return field && earthSurface(field,key,material)
}

export function earthSurface(field, key, material) {
  const depth = field.length/plane-2
  // Skip the solid strata above and beneath the tunnel. Keep one
  // extra row of rock at either end for the floor and ceiling faces.
  const top=(depth+1)*plane
  const first=field.indexOf(0,plane)
  if (first<0 || first>=top) return null
  const low=Math.max(0,Math.floor(first/plane)-2)
  const high=Math.min(depth,Math.floor(field.lastIndexOf(0,top-1)/plane)+1)
  const mask = new Uint32Array(CHUNK*Math.max(depth,CHUNK))
  const size=[CHUNK,high-low,CHUNK], half=[CHUNK/2,depth/2,CHUNK/2]
  const mesh = {positions:[], normals:[], tangents:[], colors:[], uvs:[], indices:[], point:[0,0,0],
    half:[half[0],half[1]-low,half[2]]}
  for (let axis=0; axis<3; axis++) {
    const a=(axis+1)%3, b=(axis+2)%3
    const width=size[a], height=size[b], du=stride[a], dv=stride[b], step=stride[axis]
    // Compare each pair once. X/Z faces belong to the solid voxel's
    // column. At Y=0 emit only ceilings of buildings over an open shaft.
    for (let s=axis===1?1:0; s<=size[axis]; s++) {
      const positive=s>0 && (axis!==1 || s+low<depth)
      const negative=s<size[axis] || axis===1
      const start=(1+low)*plane+row+1+s*step
      let any=false
      for (let v=0; v<height; v++) {
        let j=start+v*dv
        for (let u=0; u<width; u++, j+=du) {
          const lo=field[j-step], hi=field[j]
          if (lo ? hi || !positive : !hi || !negative) continue
          const id=lo || hi
          if (id===outside) continue
          const ao=shade(field,lo?j:j-step,du,dv)
          mask[v*width+u] = id | (lo?0:256) | (ao<<9)
          any=true
        }
      }
      if (any) rectangles(mesh,mask,axis,s,width,height)
    }
  }
  if (!mesh.indices.length) return null
  // 65535 = 255 * 257. Reserve the last 1/257 of each range so the
  // 16-bit decoder lands on exact eighth-metres across every tile seam.
  const min=half.map(n=>-n/SCALE), max=half.map(n=>n/SCALE*(1+2/256))
  return buildMesh({name:'soil'+key, material, ...mesh, wideIndices:true,
    ranges:{aabbMin:min,aabbMax:max,uvMin:[0,0],uvMax:[255,1]}})
}
