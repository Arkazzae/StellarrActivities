import { M } from './materials.js'
import { sites } from './sites.js'

// Only columns touched by a tunnel or an excavation allocate storage.
// Two shoreline coordinates per row replace the 142 MB dense volume. Chunk XZ matches the city.
export const ROCK_DEPTH = 64
const pitch=32, plane=pitch*pitch
const slot=(x,y,z)=>(x&31)+(z&31)*pitch+(y+ROCK_DEPTH)*plane

// A material by depth. Fields and beaches are soft, a town stands on gravel.
function layer(rural,y) {
  if(y===-ROCK_DEPTH) return M.Bedrock
  if(y>=-2) return rural ? M.Turf : M.Concrete
  if(y>=-9) return rural ? M.Loam : M.Gravel
  if(y>=-22) return M.Loam
  if(y>=-32) return M.Gravel
  if(y>=-46) return M.Stone
  return M.Shale
}

const strata=[false,true].map(rural=>Uint8Array.from({length:ROCK_DEPTH},(_,i)=>layer(rural,i-ROCK_DEPTH)))

export class Earth {
  depth=ROCK_DEPTH
  tiles=new Map()
  revision=0
  changed=new Map()
  dirty=new Set()
  open=new Set()
  surfaceChanged=false
  constructor(world) {
    const site=world.site ?? sites.mill
    this.rural=Uint8Array.from({length:world.width},(_,x)=>Number(site.rural(x/8)))
    this.columns=world.columns
    this.rows=world.rows
    this.width=world.width
    this.left=new Int16Array(world.depth)
    this.right=new Int16Array(world.depth)
    for(let z=0;z<world.depth;z++) {
      this.left[z]=site.left(z/8)*8
      this.right[z]=site.right(z/8)*8
    }
  }
  key(x,z) { return (x>>5)+(z>>5)*this.columns }
  get(x,y,z) {
    if(y< -ROCK_DEPTH || !(x>=this.left[z] && x<this.right[z])) return 0
    const tile=this.tiles.get(this.key(x,z))
    return tile ? tile[slot(x,y,z)] : strata[this.rural[x]][y+ROCK_DEPTH]
  }
  // Untouched ground can stand in for a solid block in the collision grid.
  whole(x,z,size) {
    if(this.tiles.get(this.key(x,z))) return false
    for(let k=z;k<Math.min(z+size,this.left.length);k++) if(this.left[k]>x || this.right[k]<x+size) return false
    return true
  }
  // One fixed skin at the water's edge prevents digging through the sea
  // wall and seeing an empty underside. The stepped western beach has
  // short returns on the two cross faces of each step.
  locked(x,y,z) {
    return y<=-ROCK_DEPTH || z<=0 || z>=this.left.length-1 ||
      x<=Math.max(this.left[z-1],this.left[z],this.left[z+1]) ||
      x>=Math.min(this.right[z-1],this.right[z],this.right[z+1])-1
  }
  writable(key) {
    let a=this.tiles.get(key)
    if(this.undo && !this.undo.has(key)) this.undo.set(key,a?.slice())
    if(!a) {
      const ground=strata[this.rural[key%this.columns*pitch]]
      a=new Uint8Array(ROCK_DEPTH*plane)
      for(let y=0;y<ROCK_DEPTH;y++) a.fill(ground[y],y*plane,(y+1)*plane)
      this.tiles.set(key,a)
    }
    return a
  }
  touch(k) {
    this.dirty.add(k)
    const x=k%this.columns,z=Math.floor(k/this.columns)
    for(let dz=-1;dz<=1;dz++) for(let dx=-1;dx<=1;dx++) {
      if(x+dx>=0 && x+dx<this.columns && z+dz>=0 && z+dz<this.rows) this.dirty.add(k+dx+dz*this.columns)
    }
  }
  set(x,y,z,id) {
    if(this.locked(x,y,z) || this.get(x,y,z)===id) return
    const key=this.key(x,z)
    this.writable(key)[slot(x,y,z)]=id
    this.dirty.add(key)
    if((x&31)===0 || (x&31)===31 || (z&31)===0 || (z&31)===31) this.touch(key)
    if(this.undo) this.changed.set(key,++this.revision)
    if(y===-1) {
      const i=x+z*this.width
      if(id) this.open.delete(i)
      else this.open.add(i)
      this.surfaceChanged=true
    }
  }
  box(x,y,z,w,h,d,id) {
    for(let b=Math.max(-ROCK_DEPTH+1,y);b<Math.min(0,y+h);b++)
      for(let c=z;c<z+d;c++) for(let a=x;a<x+w;a++) this.set(a,b,c,id)
  }
  track() {
    this.undo=new Map()
    this.originalOpen=new Set(this.open)
  }
  restore() {
    for(const [key,original] of this.undo) {
      if(original) this.tiles.set(key,original)
      else this.tiles.delete(key)
      this.touch(key)
      this.changed.set(key,++this.revision)
    }
    if(this.undo.size) {
      this.open=new Set(this.originalOpen)
      this.surfaceChanged=true
    }
    this.undo.clear()
  }
}
