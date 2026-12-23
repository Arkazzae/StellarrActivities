import { CHUNK, HEIGHT } from './world.js'

// Geometry is built in a small pool of workers. Every worker keeps a window
// of the city, 8×8 columns of tiles, and receives only the tiles that have
// changed since it last saw them. Everything that broke in one frame comes
// back as one batch, so a wall and the pieces it broke into swap together.
export const SPAN = 8
const LEVELS = HEIGHT/CHUNK, width = SPAN*CHUNK, plane = width*width
const TILE = CHUNK**3

// A burning street sends hundreds of tiles a second. Rows start on multiples
// of 32 cells, so whole words can be copied without a view for every row.
const WORDS = CHUNK/4
const wordsOf = field => field.words?.buffer===field.data.buffer ? field.words : field.words=new Int32Array(field.data.buffer)

export function readTile(world,key) {
  const {columns,rows,layer}=world, from=wordsOf(world), to=new Int32Array(TILE/4)
  const x=key%columns*CHUNK, z=Math.floor(key/columns)%rows*CHUNK, y=Math.floor(key/layer)*CHUNK
  for(let j=0,n=0;j<CHUNK;j++) for(let k=0;k<CHUNK;k++) {
    for(let i=world.index(x,y+j,z+k)>>2,end=i+WORDS;i<end;i++) to[n++]=from[i]
  }
  return new Uint8Array(to.buffer)
}

// The part of the city that a worker can see, in the shape of a World.
export class Yard {
  data=new Uint8Array(plane*HEIGHT)
  width=width; depth=width; plane=plane
  columns=SPAN; rows=SPAN; layer=SPAN*SPAN; chunkCount=SPAN*SPAN*LEVELS
  index(x,y,z) { return x+z*width+y*plane }
  write(slot,bytes) {
    const x=slot%SPAN*CHUNK, z=Math.floor(slot/SPAN)%SPAN*CHUNK, y=Math.floor(slot/this.layer)*CHUNK
    const from=new Int32Array(bytes.buffer,bytes.byteOffset,TILE/4), to=wordsOf(this)
    for(let j=0,n=0;j<CHUNK;j++) for(let k=0;k<CHUNK;k++) {
      for(let i=this.index(x,y+j,z+k)>>2,end=i+WORDS;i<end;i++) to[i]=from[n++]
    }
  }
}

const crewSize = () => Math.max(1,Math.min(3,(globalThis.navigator?.hardwareConcurrency ?? 4)-2))

export class MeshDispatch {
  // Tiles under construction, with the last batch that contains them.
  pending=new Map()
  batches=[]
  serial=0
  published=0
  disabled=false
  crew=[]

  constructor(world,size=crewSize()) {
    this.world=world
    this.size=size
  }

  start() {
    if(this.disabled || this.crew.length) return
    try {
      for(let i=0;i<this.size;i++) {
        const worker=new Worker(new URL('./mesh-worker.js',import.meta.url),{type:'module'})
        const member={worker,x:null,z:null,tiles:new Map()}
        this.crew.push(member)
        worker.onmessage=({data})=>{ if(this.crew.includes(member)) this.receive(data) }
        worker.onerror=event=>{
          event.preventDefault()
          if(this.crew.includes(member)) this.fail()
        }
      }
    } catch { this.fail() }
  }

  // A browser or a host policy may disallow module workers. The view then
  // builds everything on its own thread, a few milliseconds per frame.
  fail() {
    this.stop()
    this.disabled=true
    this.wake?.()
  }

  receive({serial,...result}) {
    const batch=this.batches.find(b=>b.serial===serial)
    if(!batch) return
    batch.results.push(result)
    if(!--batch.left) this.wake?.()
  }

  // Bring a worker's window up to date around one tile.
  supply(member,key) {
    const {world}=this, {columns,rows,layer}=world
    const cx=key%columns, cz=Math.floor(key/columns)%rows, cy=Math.floor(key/layer)
    const fresh=member.x===null || cx-1<member.x || cx+1>=member.x+SPAN || cz-1<member.z || cz+1>=member.z+SPAN
    if(fresh) {
      member.x=cx-SPAN/2
      member.z=cz-SPAN/2
      member.tiles.clear()
    }
    const tiles=[]
    // Light reaches a face from one tile below to three tiles above.
    for(let y=Math.max(0,cy-1);y<=Math.min(LEVELS-1,cy+3);y++) for(let z=cz-1;z<=cz+1;z++) for(let x=cx-1;x<=cx+1;x++) {
      if(x<0 || z<0 || x>=columns || z>=rows) continue
      const k=x+z*columns+y*layer, version=world.version[k]
      if((member.tiles.get(k) ?? 0)===version) continue
      member.tiles.set(k,version)
      tiles.push({slot:x-member.x+SPAN*(z-member.z+SPAN*y),bytes:readTile(world,k)})
    }
    return {fresh,tiles,slot:cx-member.x+SPAN*(cz-member.z+SPAN*cy)}
  }

  // Neighbouring tiles go to the same worker, so few of them are sent twice.
  submit(keys,wrecks=[],soil=[]) {
    this.start()
    if(this.disabled) return false
    const {world,crew}=this, serial=++this.serial
    const batch={serial,keys,wrecks,soil,left:keys.length+wrecks.length+soil.length,results:[]}
    this.batches.push(batch)
    try {
      wrecks.forEach((job,n)=>{
        const {id,name,cells,ids,sizes,origin}=job
        crew[n%crew.length].worker.postMessage({serial,wreck:{id,name,cells,ids,sizes,origin,width:world.width,plane:world.plane}})
      })
      // The far end of the list keeps the tiles of one place on one worker.
      soil.forEach((ground,n)=>crew[(crew.length-1+n)%crew.length].worker.postMessage({serial,ground}))
      const order=keys.map(k=>[k%world.columns*4096+Math.floor(k/world.columns)%world.rows,k]).sort((a,b)=>a[0]-b[0] || a[1]-b[1])
      order.forEach(([,key],n)=>{
        const member=crew[Math.floor(n*crew.length/order.length)]
        const packet={serial,key,...this.supply(member,key)}
        member.worker.postMessage(packet,packet.tiles.map(t=>t.bytes.buffer))
        world.dirty.delete(key)
        this.pending.set(key,serial)
      })
    } catch {
      this.fail()
      return false
    }
    return true
  }

  // Batches are published in the order in which the city changed.
  take() {
    if(!this.batches.length || this.batches[0].left) return null
    const batch=this.batches.shift()
    for(const key of batch.keys) if(this.pending.get(key)===batch.serial) this.pending.delete(key)
    return batch
  }

  stop() {
    for(const {worker} of this.crew) worker.terminate()
    for(const key of this.pending.keys()) this.world.dirty.add(key)
    const {earth}=this.world
    for(const {soil} of this.batches) for(const {key} of soil) {
      if(key===undefined) earth.surfaceChanged=true
      else earth.dirty.add(key)
    }
    this.pending.clear()
    this.crew.length=this.batches.length=0
    this.published=this.serial
  }
}
