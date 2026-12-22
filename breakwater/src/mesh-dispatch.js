import { CHUNK, HEIGHT } from './world.js'
import { chunkCenter } from './mesh.js'

// Copy just the samples seen by the face, bevel and sky rays. Preserve
// the chunk's elevation and align X/Z to the original 32-cell grid.
const pad=CHUNK+1, extent=CHUNK+2*pad, width=5*CHUNK, plane=width*width
export function snapshot(world,key,reuse) {
  const x=key%world.columns*CHUNK-pad
  const y=Math.floor(key/world.layer)*CHUNK
  const z=Math.floor(key/world.columns)%world.rows*CHUNK-pad
  const bottom=Math.max(0,y-CHUNK), top=Math.min(HEIGHT,y+3*CHUNK+1)
  const data=reuse ?? new Uint8Array(extent*extent*(4*CHUNK+1))
  const a=Math.max(0,-x), b=Math.min(extent,world.width-x)
  const front=Math.max(0,-z), back=Math.min(extent,world.depth-z)
  if(a || b<extent || front || back<extent) data.fill(0)
  for(let j=bottom;j<top;j++) {
    let source=world.index(x+a,j,z+front)
    let dest=((j-bottom)*extent+front)*extent+a
    for(let k=front;k<back;k++,source+=world.width,dest+=extent) {
      data.set(world.data.subarray(source,source+b-a),dest)
    }
  }
  return {key,y,bottom,top,data}
}

export function unpack({key,y,bottom,top,data},target) {
  const field=target ?? new Uint8Array(plane*HEIGHT)
  const lo=2*CHUNK-pad
  let src=0
  for(let j=bottom;j<top;j++) {
    let i=j*plane+lo*(width+1)
    for(let k=0;k<extent;k++,i+=width,src+=extent) field.set(data.subarray(src,src+extent),i)
  }
  const world={width,depth:width,plane,columns:5,rows:5,layer:25,chunkCount:25*HEIGHT/CHUNK,data:field,
    index:(x,y,z)=>x+z*width+y*plane}
  return {world,local:12+y/CHUNK*25,key}
}

// Queue only distant edits. Player actions still have a synchronous path
// when a browser or host policy disallows module workers. A second hit on
// an in-flight chunk stays dirty for the next snapshot.
export class MeshDispatch {
  pending=new Set()
  ready=[]
  pool=[]
  disabled=false

  constructor(world) {
    this.world=world
  }

  fill(eye) {
    const {world}=this
    if(this.disabled || world.dirty.size<16) return
    try {
      if(!this.worker) {
        const worker=new Worker(new URL('./mesh-worker.js',import.meta.url),{type:'module'})
        this.worker=worker
        worker.onmessage=({data})=>{
          if(worker!==this.worker) return
          this.ready.push(data)
          this.pool.push(data.data)
        }
        worker.onerror=event=>{
          event.preventDefault()
          if(worker!==this.worker) return
          this.stop()
          this.disabled=true
        }
        this.pool=Array(6).fill(null)
      }
      const end=performance.now()+1.6
      for(const key of world.dirty) {
        if(!this.pool.length || performance.now()>=end) break
        if(this.pending.has(key)) continue
        const [x,y,z]=chunkCenter(world,key)
        if((x-eye[0])**2+(y-eye[1])**2+(z-eye[2])**2<16*16) continue
        const packet=snapshot(world,key,this.pool.pop())
        this.worker.postMessage(packet,[packet.data.buffer])
        world.dirty.delete(key)
        this.pending.add(key)
      }
    } catch {
      this.stop()
      this.disabled=true
    }
  }

  stop() {
    this.worker?.terminate()
    for(const k of this.pending) this.world.dirty.add(k)
    this.pending.clear()
    this.pool.length=this.ready.length=0
    this.worker=null
  }
}
