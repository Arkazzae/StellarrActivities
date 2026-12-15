import { quat } from 'zorzajs/core'
import { World as PhysicsWorld, boxShape, compound } from 'zorzajs/physics'
import { M, density } from './materials.js'

export const STEP = 1/180
const MAX_BOXES=8
const steel=new Set([M.Iron,M.Steel,M.Tin,M.Roof])
const timber=new Set([M.Wood,M.Plank,M.Timber,M.Birch,M.Bark])

// The renderer, terrain contacts and damage keep every cell. Between two
// moving pieces use the largest *filled* cuboids of each piece. A hollow
// window or L-shaped beam must not acquire a solid bounding box.
function boxes(voxels,scale,cache) {
  const size=2048, layer=size*size, first=voxels[0]
  const at=new Map()
  for(const v of voxels) {
    const x=Math.round((v[0]-first[0])*scale), y=Math.round((v[1]-first[1])*scale)
    const z=Math.round((v[2]-first[2])*scale)
    at.set(x+z*size+y*layer,v)
  }
  const spans=[]
  for(const key of [...at.keys()].sort((a,b)=>a-b)) {
    const v=at.get(key)
    if(!v) continue
    let w=1,d=1,h=1
    while(at.has(key+w)) w++
    depth:for(;;d++) for(let i=0;i<w;i++) if(!at.has(key+i+d*size)) break depth
    height:for(;;h++) for(let z=0;z<d;z++) for(let i=0;i<w;i++) {
      if(!at.has(key+i+z*size+h*layer)) break height
    }
    let mass=0
    for(let y=0;y<h;y++) for(let z=0;z<d;z++) for(let x=0;x<w;x++) {
      const i=key+x+z*size+y*layer
      mass+=density[at.get(i)[3]]
      at.delete(i)
    }
    spans.push({v,w,h,d,mass})
  }
  spans.sort((a,b)=>b.mass-a.mass)
  return compound(spans.slice(0,MAX_BOXES).map(({v,w,h,d,mass})=>{
    const key=w+d*size+h*layer
    // A small clearance prevents edge chatter where two pieces have just
    // separated at the same seam. Share shape identities across drops.
    if(!cache.has(key)) cache.set(key,boxShape((w-.07)/scale,(h-.07)/scale,(d-.07)/scale))
    return {
      shape:cache.get(key), density:mass/(w*h*d),
      position:[v[0]+(w-1)/(2*scale),v[1]+(h-1)/(2*scale),v[2]+(d-1)/(2*scale)],
      friction:steel.has(v[3])?.38:.66, restitution:timber.has(v[3])?.17:.07,
    }
  }))
}

// Zorza evolves quaternions. The existing voxel, vehicle and drawing paths
// all consume the same XYZ rotation, including at the vertical singularity.
function pose(p,[x,y,z,w]) {
  const s=Math.max(-1,Math.min(1,2*(x*z+w*y)))
  if(Math.abs(s)>.99999999) {
    return {x:p[0],y:p[1],z:p[2],rx:Math.atan2(2*(y*z+w*x),1-2*(x*x+z*z)),ry:Math.asin(s),rz:0}
  }
  return {x:p[0],y:p[1],z:p[2],rx:Math.atan2(2*(w*x-y*z),1-2*(x*x+y*y)),
    ry:Math.asin(s),rz:Math.atan2(2*(w*z-x*y),1-2*(y*y+z*z))}
}

export class DebrisSpace {
  handles=new Map()
  shapes=new Map()
  position=new Float64Array(3)
  rotation=new Float64Array(4)
  inertia=new Float64Array(6)

  constructor(scale,gravity,limit) {
    this.scale=scale
    this.halfKick=gravity*STEP*.5
    this.physics=new PhysicsWorld({
      gravity:[0,-gravity,0],timestep:STEP,substeps:1,collisionSubsteps:1,
      maxBodies:limit,maxColliders:limit*MAX_BOXES,maxJoints:1,maxWaters:0,
      maxContacts:512,maxManifolds:256,maxEvents:256,enableSleep:false,
      maxRelaxIterations:3,blockSweeps:2,maxAngularSpeed:14,maxLinearSpeed:32,
    })
  }

  remove(b) {
    const id=this.handles.get(b)
    if(id===undefined) return
    this.physics.destroyBody(id)
    this.handles.delete(b)
  }

  advance(bodies) {
    const {physics,position,rotation}=this
    for(const b of this.handles.keys()) if(!bodies.includes(b)) this.remove(b)
    for(const b of bodies) {
      if(b.hinge) continue
      let id=this.handles.get(b)
      if(id===undefined) {
        quat.fromEuler(rotation,b.rx,b.ry,b.rz)
        id=physics.createBody({
          position:[b.x,b.y,b.z],rotation,shape:boxes(b.voxels,this.scale,this.shapes),
          mass:b.mass,centerOfMass:[0,0,0],angularDamping:.06,
        })
        this.handles.set(b,id)
      }
      // Centre gravity around the solver's drift. The game stores velocity
      // at integer ticks, Zorza integrates positions at the half tick.
      physics.setLinearVelocity(id,b.vx,b.vy+this.halfKick,b.vz)
      physics.setAngularVelocity(id,b.wx,b.wy,b.wz)
    }
    if(!this.handles.size) return
    physics.fixedStep()
    for(const [b,id] of this.handles) {
      physics.getPosition(id,position)
      physics.getRotation(id,rotation)
      b.next=pose(position,rotation)
      this.velocities(b,id)
      b.vy-=this.halfKick
    }
  }

  velocities(b,id) {
    const v=this.position
    this.physics.getLinearVelocity(id,v)
    b.vx=v[0]; b.vy=v[1]; b.vz=v[2]
    this.physics.getAngularVelocity(id,v)
    b.wx=v[0]; b.wy=v[1]; b.wz=v[2]
  }

  // Reject the penetrating pose against the live voxel field. There is
  // no second, stale collision mesh to rebuild when a floor gives way.
  rewind(b) {
    quat.fromEuler(this.rotation,b.rx,b.ry,b.rz)
    this.physics.setTransform(this.handles.get(b),[b.x,b.y,b.z],this.rotation)
  }

  // A corner landing transfers vertical momentum into rotation about the
  // contact. Effective inverse mass is 1/m + (r × n)ᵀ I⁻¹ (r × n), n=+Y.
  rebound(b,point,restitution) {
    const {physics,inertia}=this, id=this.handles.get(b)
    this.rewind(b)
    const x=point[0]-b.x, z=point[2]-b.z
    const approach=b.vy+b.wz*x-b.wx*z
    physics.worldInvInertia(physics.slotOf(id),inertia,0)
    const inverse=1/b.mass+z*z*inertia[0]+x*x*inertia[2]-2*x*z*inertia[4]
    const impulse=Math.max(0,-(1+restitution)*approach/inverse)
    const friction=Math.min(.57,impulse*.46/(b.mass*Math.max(.01,Math.hypot(b.vx,b.vz))))
    physics.setLinearVelocity(id,b.vx*(1-friction),b.vy,b.vz*(1-friction))
    physics.applyImpulse(id,0,impulse,0,point)
    this.velocities(b,id)
  }
}
