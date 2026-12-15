import { CHUNK, HEIGHT, SCALE } from './world.js'
import { M } from './materials.js'

// Work in voxels. One opaque cross-section of the full viewing cone is
// sufficient proof that *every* point of the chunk is hidden. Missing a
// blocker costs a draw, so we can bound the search and skip distant slices.
// The eye occupies a whole voxel to allow reuse during camera bob and turns.
const half = CHUNK/2
const solid = id => !!id && id !== M.Glass
const pad = .001

// Project a box onto planes normal to the dominant axis. The other
// coordinates are u and v. Start with a cheap rejection along the centre
// ray, then check every cell of the bounding rectangle, including its rim.
function blocked(grid, axis, u, v, eye, center) {
  const {world, stride, size, tile, pending, editing} = grid
  const {data} = world
  const depth = center[axis]-eye[axis]
  const sign = Math.sign(depth), distance = Math.abs(depth)
  const near = distance-half, far = distance+half
  if (near <= 4) return false
  const a = eye[u], b = eye[v]
  const du = center[u]-a, dv = center[v]-b
  const su = stride[u], sv = stride[v]
  const stepU = du/distance, stepV = dv/distance
  // This limits how far we look for a wall, never how far we draw.
  const end = Math.min(near,32*SCALE)
  const first = Math.floor(eye[axis])
  const lowU = du-half+.5, highU = du+half-.5
  const lowV = dv-half+.5, highV = dv+half-.5
  slice: for (let d=4; d<end; d+=d<64 ? 1 : d<128 ? 2 : 4) {
    const plane = first+sign*d
    if (plane<0 || plane>=size[axis]) continue
    const base = plane*stride[axis]
    if (!solid(data[base+Math.floor(a+d*stepU)*su+Math.floor(b+d*stepV)*sv])) continue
    // Include all eye/target corner pairs. On the near side of a box
    // the same lateral difference subtends a larger angle.
    const minT = (d-.5)/(far-.5), maxT = (d+.5)/(near+.5)
    const x0 = Math.floor(a-.5 + lowU*(lowU<0 ? maxT : minT) - pad)
    const x1 = Math.floor(a+.5 + highU*(highU<0 ? minT : maxT) + pad)
    const y0 = Math.floor(b-.5 + lowV*(lowV<0 ? maxT : minT) - pad)
    const y1 = Math.floor(b+.5 + highV*(highV<0 ? minT : maxT) + pad)
    if (x0<0 || y0<0 || x1>=size[u] || y1>=size[v]) continue
    if (editing) {
      // The simulation may already contain new rubble while the renderer
      // still shows the old mesh. Never use a tile in flux as an occluder.
      const row = (plane>>5)*tile[axis]
      for (let y=y0>>5; y<=y1>>5; y++) for (let x=x0>>5; x<=x1>>5; x++) {
        if (pending[row+y*tile[v]+x*tile[u]]) continue slice
      }
    }
    for (let y=y0; y<=y1; y++) {
      let i = base+y*sv+x0*su
      for (let x=x0; x<=x1; x++, i+=su) if (!solid(data[i])) continue slice
    }
    return true
  }
  return false
}

export class Occlusion {
  constructor(world) {
    this.world = world
    this.stride = [1,world.plane,world.width]
    this.size = [world.width,HEIGHT,world.depth]
    this.tile = [1,world.layer,world.columns]
    this.pending = new Uint8Array(world.chunkCount)
    this.hidden = new Uint8Array(world.chunkCount)
    this.eye = [NaN,NaN,NaN]
    this.center = [0,0,0]
    this.culled = 0
    this.editing = false
  }

  invalidate(keys) {
    for (const k of keys) {
      if (this.pending[k]) continue
      this.pending[k] = 1
      this.editing = true
      this.eye[0] = NaN
    }
  }

  committed() {
    if (!this.editing) return
    this.pending.fill(0)
    this.editing = false
    this.eye[0] = NaN
  }

  // Rubble or the chase camera can put the near plane through a wall.
  // In that case the closest opaque surface might itself be clipped.
  clearEye() {
    const [x,y,z] = this.eye
    for (let j=-1; j<=1; j++) for (let k=-1; k<=1; k++) for (let i=-1; i<=1; i++) {
      if (solid(this.world.get(Math.floor(x)+i,Math.floor(y)+j,Math.floor(z)+k))) return false
    }
    return true
  }

  occluded(k) {
    const {world,center,eye} = this
    center[0] = k%world.columns*CHUNK+half
    center[1] = Math.floor(k/world.layer)*CHUNK+half
    center[2] = Math.floor(k/world.columns)%world.rows*CHUNK+half
    const x = Math.abs(center[0]-eye[0]), y = Math.abs(center[1]-eye[1]), z = Math.abs(center[2]-eye[2])
    if (x>=z && x>=y) return blocked(this,0,2,1,eye,center)
    if (z>=y) return blocked(this,2,0,1,eye,center)
    return blocked(this,1,0,2,eye,center)
  }

  update(position,lots,scene) {
    const {eye,hidden} = this
    const x=Math.floor(position[0]*SCALE)+.5
    const y=Math.floor(position[1]*SCALE)+.5
    const z=Math.floor(position[2]*SCALE)+.5
    if (eye[0]===x && eye[1]===y && eye[2]===z) return
    eye[0]=x
    eye[1]=y
    eye[2]=z
    const clear = this.clearEye()
    let count=0
    for (const [k,handle] of lots) {
      const hide = Number(clear && this.occluded(k))
      count+=hide
      if (hide===hidden[k]) continue
      hidden[k]=hide
      scene.setCameraVisible(handle,!hide)
    }
    this.culled=count
  }
}
