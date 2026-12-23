import { SCALE } from './world.js'

// Loose pieces of the city. A section is meshed once, when it breaks away,
// with a joint for every block in it. From then on the blocks only follow
// their bodies. A falling wall can break up again and again without new
// geometry, and the pieces of a whole house draw in a few calls.
const BLOCKS = 200, REACH = 200, CATCH_UP = .16

export function matrix(out,at,p,q,o,origin) {
  const [x,y,z,w]=q
  const a=1-2*(y*y+z*z), b=2*(x*y-w*z), c=2*(x*z+w*y)
  const d=2*(x*y+w*z), e=1-2*(x*x+z*z), f=2*(y*z-w*x)
  const g=2*(x*z-w*y), h=2*(y*z+w*x), i=1-2*(x*x+y*y)
  const u=origin[0]-o[0], v=origin[1]-o[1], t=origin[2]-o[2]
  out[at]=a; out[at+1]=b; out[at+2]=c; out[at+3]=p[0]+a*u+b*v+c*t-origin[0]
  out[at+4]=d; out[at+5]=e; out[at+6]=f; out[at+7]=p[1]+d*u+e*v+f*t-origin[1]
  out[at+8]=g; out[at+9]=h; out[at+10]=i; out[at+11]=p[2]+g*u+h*v+i*t-origin[2]
}

// Between two poses the shorter way round. The steps are small.
function between(out,a,b,t) {
  const s=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]<0 ? -1 : 1
  let n=0
  for(let i=0;i<4;i++) { out[i]=a[i]*(1-t)*s+b[i]*t; n+=out[i]*out[i] }
  n=1/Math.sqrt(n)
  for(let i=0;i<4;i++) out[i]*=n
}

export class Wrecks {
  list=[]
  // Sections whose mesh is not in the scene yet.
  waiting=[]
  released=[]
  serial=0

  constructor(scene,world,jobs) {
    this.scene=scene
    this.world=world
    this.jobs=jobs
    this.p=[0,0,0]
    this.o=[0,0,0]
    this.q=[0,0,0,1]
  }

  // Blocks that came loose or were cut to a new shape since the last frame.
  collect() {
    const fresh=[]
    let job=null
    for(const b of this.world.clusters) {
      if(b.known===b.revision) continue
      b.known=b.revision
      let start=null
      for(const node of b.nodes) {
        if(node.piece || !node.cells.length) continue
        start??={p:[b.x,b.y,b.z],q:b.q.slice(),o:[b.ox/SCALE,b.oy/SCALE,b.oz/SCALE]}
        const at=[node.x,node.y,node.z]
        if(!job || job.nodes.length>=BLOCKS || at.some((v,k)=>Math.max(job.hi[k],v)-Math.min(job.lo[k],v)>REACH)) {
          job={id:++this.serial,name:'wreck'+this.serial,nodes:[],starts:[],lo:at.slice(),hi:at.slice()}
          fresh.push(job)
        }
        for(let k=0;k<3;k++) {
          job.lo[k]=Math.min(job.lo[k],at[k])
          job.hi[k]=Math.max(job.hi[k],at[k])
        }
        node.piece={job,k:job.nodes.length,body:b,quiet:0,due:0}
        job.nodes.push(node)
        job.starts.push(start)
      }
    }
    for(const j of fresh) {
      const {nodes,lo,hi}=j
      let n=0
      for(const node of nodes) n+=node.cells.length
      j.cells=new Int32Array(n)
      j.ids=new Uint8Array(n)
      j.sizes=new Uint32Array(nodes.length)
      let to=0
      nodes.forEach((node,k)=>{
        j.cells.set(node.cells,to)
        j.ids.set(node.ids,to)
        to+=j.sizes[k]=node.cells.length
      })
      j.origin=lo.map((v,k)=>Math.round((v+hi[k])/2)/SCALE)
      this.waiting.push(j)
    }
    return fresh
  }

  // The tiles a section was cut from. They have to swap in the same frame.
  tiles(job,into) {
    const {world}=this, {width,plane}=world
    let last=-1
    for(const i of job.cells) {
      const x=i%width, y=Math.floor(i/plane), k=world.chunk(x,y,(i%plane-x)/width)
      if(k!==last) into.add(last=k)
    }
  }

  stage(edit,job,mesh) {
    job.corner=mesh.corner
    job.mesh=edit.addMeshes([mesh])
  }

  // The geometry is in the scene. Pieces have moved on since they broke off,
  // so let them catch up over a few frames instead of jumping there.
  show(job) {
    const {scene}=this, n=job.nodes.length
    this.waiting.splice(this.waiting.indexOf(job),1)
    job.first=scene.allocateJoints(n)
    job.object=scene.add(job.mesh,{position:job.origin,jointOffset:job.first,user:job.corner})
    job.age=0
    job.cells=job.ids=null
    job.dead=new Uint8Array(n)
    this.list.push(job)
  }

  update(dt,blend) {
    const {scene,p,q,o,jobs}=this
    const next=jobs.serial+Number(this.world.dirty.size>0 || this.waiting.some(job=>!job.sent))
    for(let n=this.list.length-1;n>=0;n--) {
      const job=this.list[n], {nodes,starts,first,origin,dead}=job
      job.age+=dt
      const t=Math.min(1,job.age/CATCH_UP), ease=t*t*(3-2*t)
      const out=scene.joints
      let live=0, low=nodes.length, high=-1
      for(let k=0;k<nodes.length;k++) {
        if(dead[k]) continue
        const node=nodes[k], piece=node.piece, body=node.body, at=12*(first+k)
        if(!body || body.gone || !body.nodes.length) {
          // Ground to rubble, or cut into smaller blocks. Stay in place
          // until the geometry that replaces this one is on screen.
          if(!piece.due) piece.due=next
          if(jobs.published>=piece.due) {
            dead[k]=1
            out.fill(0,at,at+12)
            low=Math.min(low,k)
            high=k
          } else live++
          continue
        }
        live++
        if(body.asleep && t===1 && piece.body===body && piece.quiet>1) continue
        piece.quiet=body.asleep ? piece.quiet+1 : 0
        piece.body=body
        // Trees swing on every tick and have no solver body to blend.
        const s=body.phys && !body.asleep ? blend : 1
        p[0]=body.px+(body.x-body.px)*s
        p[1]=body.py+(body.y-body.py)*s
        p[2]=body.pz+(body.z-body.pz)*s
        if(s<1) between(q,body.pq,body.q,s)
        else for(let i=0;i<4;i++) q[i]=body.q[i]
        o[0]=body.ox/SCALE; o[1]=body.oy/SCALE; o[2]=body.oz/SCALE
        if(ease<1) this.approach(starts[k],node,ease)
        matrix(out,at,p,q,o,origin)
        low=Math.min(low,k)
        high=k
      }
      if(high>=low) scene.markJoints(first+low,high-low+1)
      if(live) continue
      job.object.remove()
      scene.freeJoints(first,nodes.length)
      this.released.push(job.mesh)
      this.list.splice(n,1)
    }
  }

  // Blend about the centre of the block, which may ride on another body now.
  approach(start,node,t) {
    const {p,q,o}=this
    const c=[node.x/SCALE,node.y/SCALE,node.z/SCALE]
    const now=turn(q,c[0]-o[0],c[1]-o[1],c[2]-o[2]), then=turn(start.q,c[0]-start.o[0],c[1]-start.o[1],c[2]-start.o[2])
    for(let i=0;i<3;i++) {
      p[i]=(start.p[i]+then[i])*(1-t)+(p[i]+now[i])*t
      o[i]=c[i]
    }
    between(q,start.q,q.slice(),t)
  }

  reset() {
    const {scene}=this
    for(const job of this.list) {
      job.object.remove()
      scene.freeJoints(job.first,job.nodes.length)
      this.released.push(job.mesh)
    }
    this.list.length=this.waiting.length=0
  }
}

function turn([x,y,z,w],a,b,c) {
  const u=2*(y*c-z*b), v=2*(z*a-x*c), t=2*(x*b-y*a)
  return [a+w*u+y*t-z*v, b+w*v+z*u-x*t, c+w*t+x*v-y*u]
}
