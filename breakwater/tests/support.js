// Shared by the tests of the destruction model.
export function ticks(world,n,dt=1/90) { for(let i=0;i<n;i++) world.step(dt) }

// Remove cells the way a tool does, so the load they carried moves on.
export function sever(world,cells) {
  world.cut(Array.from(cells,([x,y,z])=>world.index(x,y,z)))
}

export function* box(x,y,z,w,h,d) {
  for(let j=y;j<y+h;j++) for(let k=z;k<z+d;k++) for(let i=x;i<x+w;i++) yield [i,j,k]
}

// A solid that hangs in the air comes loose as soon as it is analysed.
export function release(world,x,y,z) {
  const node=world.structure.grow(world.index(x,y,z))
  world.structure.dirty.add(node)
  world.structure.wait=0
  const before=new Set(world.clusters)
  world.step(1/45)
  return world.clusters.filter(b=>!before.has(b))
}

// Every cell in a loose piece with its material.
export function loose(world) {
  return world.clusters.flatMap(b=>b.nodes.flatMap(n=>Array.from(n.cells,(i,k)=>[i,n.ids[k]])))
}

export function count(world,test=id=>id>0) {
  let n=0
  for(const id of world.data) if(id && test(id)) n++
  return n
}

export const largest=world=>Math.max(0,...world.clusters.map(b=>b.nodes.length))

// Stands in for a Zorza scene: records objects, lamps and particle bursts.
export function stage() {
  const objects=new Set(), emitters=new Set(), bursts=[]
  const triple=(...init)=>Object.assign(init,{set(...v) { v.forEach((n,i)=>{ this[i]=n }) }})
  const lamp=()=>({position:triple(0,0,0),intensity:0,set(o) {
    if(o.position) this.position.set(...o.position)
    if('intensity' in o) this.intensity=o.intensity
  }})
  const scene={
    lights:Array.from({length:16},lamp),
    volumes:{smoke:{writes:0,set(o) { Object.assign(this,o) },write() { this.writes++ }}},
    screen:{params:{a:[0,0,0,0],b:[0,0,0,0],c:[0,0,0,0],d:[0,0,0,0]}},
    add(name,options={}) {
      const o={name,visible:true,...options,position:triple(0,0,0),quaternion:triple(0,0,0,1),user:triple(0,0,0),
        size:triple(1,1,1),set scale(v) { this.size.set(v,v,v) },get scale() { return this.size },
        remove() { objects.delete(o) }}
      objects.add(o)
      return o
    },
    addEmitter(name,options={}) {
      const e={name,alive:true,rate:0,...options,position:triple(...options.position ?? [0,0,0]),quaternion:triple(0,0,0,1),
        burst(n) { bursts.push({name,n,at:[...e.position]}) },
        remove() { e.alive=false; emitters.delete(e) }}
      emitters.add(e)
      return e
    },
  }
  const shown=name=>[...objects].filter(o=>o.visible && (!name || o.name===name))
  return {scene,objects,emitters,bursts,shown}
}
