import { M, foliage } from './materials.js'

const timber = new Set([M.Bark,M.Birch,M.Timber])
const leaves = new Set(foliage)

// Only a detached trunk carrying a crown qualifies. A flower box torn off
// a balcony, or a branch still attached to a wall, uses ordinary debris.
export function isTree(cells,data) {
  if(cells.length<256 || cells.length>10000) return false
  let wood=0, green=0
  for(const i of cells) {
    const id=data[i]
    if(timber.has(id)) wood++
    else if(leaves.has(id)) green++
    else return false
  }
  return wood>=36 && green>=80
}

// The bole can slide down to the stump. Once it bears on the cut, the
// moving mass turns about the lower end until the crown hits something.
export function hinge(body,foot,normal,density,gravity) {
  const offset=[body.x-foot[0],body.y-foot[1],body.z-foot[2]]
  if(offset[1]<.85) return null
  let dx=offset[0]-normal[0]*.35, dz=offset[2]-normal[2]*.35
  const length=Math.hypot(dx,dz)
  if(length<.0001) { dx=1; dz=0 }
  else { dx/=length; dz/=length }
  let inertia=0
  const outer=[], base=[]
  for(const v of body.voxels) {
    const height=offset[1]+v[1], along=dx*(offset[0]+v[0])+dz*(offset[2]+v[2])
    inertia+=density[v[3]]*(height*height+along*along)
    // A real cut is jagged. Slide the whole foot down as a unit until
    // the first splinter bears on the stump. Let the cut faces pivot.
    if(height<.5 && timber.has(v[3])) {
      base.push([body.x+v[0],height,body.z+v[2]])
    } else if(timber.has(v[3]) || Math.abs(along)<height*.27) {
      // The tips of the lower branches fold under the falling crown.
      // Only wood and the central part of the crown can take the load.
      outer.push(v)
    }
  }
  return {foot,offset,dx,dz,outer,base,fall:0,angle:0,speed:.32,
    acceleration:gravity*body.mass*offset[1]/inertia}
}

// Convert rotation about the horizontal axis (dz,0,-dx) to the same
// XYZ Euler angles used by the renderer and the voxel contact solver.
export function turnTree(tree,h) {
  const {dx,dz}=tree
  tree.speed+=tree.acceleration*Math.sin(tree.angle)*h
  tree.angle=Math.min(Math.PI*.5,tree.angle+tree.speed*h)
  const c=Math.cos(tree.angle), s=Math.sin(tree.angle)
  return {
    rx:Math.atan2(s*dz,c+(1-c)*dx*dx),
    ry:Math.asin(-(1-c)*dx*dz),
    rz:Math.atan2(-s*dx,c+(1-c)*dz*dz),
  }
}
