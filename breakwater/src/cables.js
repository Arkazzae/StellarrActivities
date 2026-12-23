import { quat } from 'zorzajs/core'
import { SCALE, GRAVITY } from './world.js'

// A slack line has no structural role in the voxel grid. Endpoints watch
// their supporting voxels. Once released, they stay free until the reset.
export class Cable {
  constructor([a,b,sag]) {
    const n = Math.ceil(Math.hypot(...a.map((v,k)=>v-b[k]))/(.48*SCALE))
    this.nodes = Array.from({length:n+1},(_,i)=>{
      const t = i/n
      const x = (a[0]+.5+t*(b[0]-a[0]))/SCALE
      const y = (a[1]+.5+t*(b[1]-a[1])-4*sag*t*(1-t))/SCALE
      const z = (a[2]+.5+t*(b[2]-a[2]))/SCALE
      return {x,y,z,px:x,py:y,pz:z,anchor:i===0?a:i===n?b:null}
    })
    this.lengths = this.nodes.slice(1).map(({x,y,z},i)=>{
      const v = this.nodes[i]
      return Math.hypot(x-v.x,y-v.y,z-v.z)
    })
  }
  step(world,dt,time) {
    for (const p of this.nodes) {
      if (p.anchor && world.get(...p.anchor)) continue
      p.anchor = null
      const {x,y,z} = p
      const dx = (x-p.px)*.989, dy = (y-p.py)*.989, dz = (z-p.pz)*.989
      p.px=x; p.py=y; p.pz=z
      p.x += dx + dt*dt*.16*Math.sin(time*1.63+z*.37)
      p.y += dy - dt*dt*GRAVITY
      p.z += dz
      if (world.get(Math.floor(p.x*SCALE),Math.floor(p.y*SCALE),Math.floor(p.z*SCALE))) {
        p.x=x; p.y=y; p.z=z
      }
    }
    // Alternate constraint directions to avoid a bias toward either end.
    const n = this.lengths.length
    for (let pass=0;pass<6;pass++) {
      for (let j=0;j<n;j++) {
        const i = pass%2 ? n-j-1 : j
        const a = this.nodes[i], b = this.nodes[i+1]
        const x=b.x-a.x, y=b.y-a.y, z=b.z-a.z
        const weight = Number(!a.anchor)+Number(!b.anchor)
        if (!weight) continue
        const f = (1-this.lengths[i]/Math.max(1e-6,Math.hypot(x,y,z)))/weight
        if (!a.anchor) { a.x+=x*f; a.y+=y*f; a.z+=z*f }
        if (!b.anchor) { b.x-=x*f; b.y-=y*f; b.z-=z*f }
      }
      for (const p of this.nodes) if (p.y < .022) {
        p.py = p.y = .022
        p.px = (p.x+p.px)/2
        p.pz = (p.z+p.pz)/2
      }
    }
  }
}

export function drawCables(scene,game) {
  const handles = game.cables.map(c=>c.lengths.map(()=>scene.add('wire',{tint:[.023,.022,.021,1]})))
  const q = quat.create()
  return () => {
    for (let k=0;k<game.cables.length;k++) {
      const nodes = game.cables[k].nodes
      for (let i=0;i<nodes.length-1;i++) {
        const a = nodes[i], b = nodes[i+1]
        const x=b.x-a.x, y=b.y-a.y, z=b.z-a.z
        quat.fromYawPitchRoll(q,-Math.atan2(x,-z),Math.atan2(y,Math.hypot(x,z)),0)
        const line=handles[k][i]
        line.position.set((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5)
        line.quaternion.set(q[0],q[1],q[2],q[3])
        line.scale=Math.max(.001,Math.hypot(x,y,z))
      }
    }
  }
}
