import { M, density } from './materials.js'

// Resistance to bending is distinct from mass. Brittle glazing can carry
// its own weight yet break well before the timber frame beside it.
const strength=new Float32Array(256).fill(1)
for(const id of [M.Iron,M.Steel]) strength[id]=3.4
for(const id of [M.Timber,M.Tin,M.Roof,M.Plank]) strength[id]=1.55
for(const id of [M.Glass,M.Glow,M.Lamp]) strength[id]=.22
for(const id of [M.Stone,M.Concrete]) strength[id]=1.13

const dot=(r,i,v)=>r[i]*v[0]+r[i+1]*v[1]+r[i+2]*v[2]

// Resolve the actual point of the blow in the moving grid. A plate can
// break across a cantilever, a column across a row of windows. Do not cut
// every part of a building at the same world height.
export function crack(body,r,point,speed,scale) {
  const cells=body.voxels
  if(cells.length<216 || (body.generation??0)>=2 || speed<3.6) return
  const dx=point[0]-body.x, dy=point[1]-body.y, dz=point[2]-body.z
  const lower=[Infinity,Infinity,Infinity],upper=[-Infinity,-Infinity,-Infinity]
  let resistance=0
  for(const v of cells) {
    resistance+=strength[v[3]]
    for(let i=0;i<3;i++) {
      if(v[i]<lower[i]) lower[i]=v[i]
      if(v[i]>upper[i]) upper[i]=v[i]
    }
  }
  // Prefer a long lever between the contact and the mass centre. The
  // longest span breaks first on a broad, nearly centred landing.
  let axis=0, sign=1, score=0
  for(let i=0;i<3;i++) {
    const lever=r[i]*dx+r[3+i]*dy+r[6+i]*dz
    const weight=Math.abs(lever)+.38*(upper[i]-lower[i])
    if(weight>score) { score=weight; axis=i; sign=lever>0?-1:1 }
  }
  const span=upper[axis]-lower[axis]
  const threshold=(body.generation?7:5.35)*Math.sqrt(resistance/cells.length)
  if(span<1.12 || speed*Math.min(1.38,.83+score*.16)<threshold) return
  const start=sign===1?lower[axis]:upper[axis]
  const layers=new Float64Array(1+Math.round(span*scale))
  for(const v of cells) layers[Math.round(sign*(v[axis]-start)*scale)]+=strength[v[3]]
  let row=0, least=Infinity
  for(let i=Math.ceil(layers.length*.23);i<layers.length*.63;i++) {
    const cost=(layers[i-1]+2*layers[i]+layers[i+1])*(1+Math.abs(i/layers.length-.39))
    if(cost<least) { least=cost; row=i }
  }
  const near=[],far=[], a=(axis+1)%3, b=(axis+2)%3
  for(const v of cells) {
    const edge=row+1.12*Math.sin(v[a]*3.7+v[b]*2)+.54*Math.sin(v[b]*6-v[a]*2)
    const group=sign*(v[axis]-start)*scale<edge ? near : far
    group.push(v)
  }
  if(Math.min(near.length,far.length)<48) return
  return [near,far]
}

// Preserve the world position of each voxel at the instant of fracture.
// Each new centre inherits v + ω × r. Rebuilding the bodies also resets
// their colliders and their independent car contact histories.
export function fragments(body,r,parts,point,speed) {
  const children=parts.map(group=>{
    let mass=0
    const center=[0,0,0]
    for(const v of group) {
      const m=density[v[3]]
      mass+=m
      for(let i=0;i<3;i++) center[i]+=v[i]*m
    }
    for(let i=0;i<3;i++) center[i]/=mass
    const voxels=group.map(v=>[v[0]-center[0],v[1]-center[1],v[2]-center[2],v[3]])
    const dx=dot(r,0,center), dy=dot(r,3,center), dz=dot(r,6,center)
    return {
      voxels,mass,generation:(body.generation??0)+1,
      x:body.x+dx,y:body.y+dy,z:body.z+dz,rx:body.rx,ry:body.ry,rz:body.rz,
      vx:body.vx+body.wy*dz-body.wz*dy,vy:body.vy+body.wz*dx-body.wx*dz,
      vz:body.vz+body.wx*dy-body.wy*dx,wx:body.wx,wy:body.wy,wz:body.wz,
    }
  })
  const [foot,free]=children
  const dx=free.x-foot.x, dz=free.z-foot.z
  const separation=Math.min(1.85,speed*.18)/Math.max(.45,Math.hypot(dx,dz))
  const fraction=foot.mass/(foot.mass+free.mass)
  // Tangential impulses cancel. Only the struck piece receives the
  // upward ground impulse. An overhanging upper end rolls away from it.
  foot.vx-=dx*separation*(1-fraction)
  foot.vz-=dz*separation*(1-fraction)
  free.vx+=dx*separation*fraction
  free.vz+=dz*separation*fraction
  foot.vy=Math.min(1.3,speed*.115)
  free.vy*=.57
  const armX=free.x-point[0], armZ=free.z-point[2]
  const torque=Math.min(2,speed*.19)/Math.max(.65,Math.hypot(armX,armZ))
  free.wx+=armZ*torque
  free.wz-=armX*torque
  return children
}
