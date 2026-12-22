import { buildMesh } from 'zorzajs'
import { CHUNK, SCALE } from './world.js'
import { M } from './materials.js'
import { GLASS_MATERIAL } from './mesh.js'
import { rectangles, shade } from './subsoil-mesh.js'
import { frame } from './harbour.js'
import { northExtension } from './north-extension.js'
import { southExtension } from './south-extension.js'
import { westExtension } from './west-extension.js'
import { eastExtension } from './east-extension.js'

// Temporary sparse cells. A one-cell overlap, written in the same order as
// the solids, makes faces and corner lighting agree across sector seams.
// This field is never attached to the playable World.
const row=CHUNK+2, plane=row*row, strides=[1,plane,row]
const span=4*CHUNK
export function surroundings(field) {
  const g=frame(field,[])
  northExtension(g)
  southExtension(g)
  westExtension(g)
  eastExtension(g)
}

function sectors(build) {
  const tiles=new Map(), groups=new Map()
  build({
    box(x,y,z,w,h,d,id) {
      for(let j=(y-1)>>5;j<=(y+h)>>5;j++) for(let k=(z-1)>>5;k<=(z+d)>>5;k++)
        for(let i=(x-1)>>5;i<=(x+w)>>5;i++) {
          const key=i+128*(k+128*j)
          let tile=tiles.get(key)
          const u=i*CHUNK,v=j*CHUNK,t=k*CHUNK
          if(!tile) {
            if(!id) continue
            tile={u,v,t,cells:new Uint8Array(plane*row)}
            tiles.set(key,tile)
          }
          const left=Math.max(x-u+1,0), right=Math.min(x+w-u+1,row)
          const bottom=Math.max(y-v+1,0), top=Math.min(y+h-v+1,row)
          const front=Math.max(z-t+1,0), back=Math.min(z+d-t+1,row)
          if(!tile.used && id && left<row-1 && right>1 && bottom<row-1 && top>1 && front<row-1 && back>1) {
            const a=Math.floor(u/span), b=Math.floor(t/span), group=a+128*b
            if(!groups.has(group)) groups.set(group,{center:[(a+.5)*span,64,(b+.5)*span],tiles:[]})
            groups.get(group).tiles.push(tile)
            tile.used=true
          }
          for(let yy=bottom;yy<top;yy++) for(let zz=front;zz<back;zz++) {
            const offset=yy*plane+zz*row
            tile.cells.fill(id,offset+left,offset+right)
          }
        }
    },
  })
  return groups
}

function surface(mesh,{u,v,t,cells},center,mask) {
  mesh.half=[center[0]-u,center[1]-v,center[2]-t]
  for(let axis=0;axis<3;axis++) {
    const du=strides[(axis+1)%3], dv=strides[(axis+2)%3], step=strides[axis]
    for(let s=0;s<=CHUNK;s++) {
      const start=plane+row+1+s*step
      let any=false
      for(let b=0;b<CHUNK;b++) {
        let j=start+b*dv
        for(let a=0;a<CHUNK;a++,j+=du) {
          const lo=cells[j-step], hi=cells[j]
          if(lo===hi) continue
          // The opaque side of a window needs a face behind the pane.
          const positive=lo && (!hi || hi===M.Glass)
          if(positive ? s===0 : s===CHUNK || (lo && lo!==M.Glass)) continue
          const ao=shade(cells,positive?j:j-step,du,dv)
          mask[b*CHUNK+a]=(positive?lo:hi|256) | (ao<<9)
          any=true
        }
      }
      if(any) rectangles(mesh,mask,axis,s,CHUNK,CHUNK)
    }
  }
}

// A fixed, full resolution model per 16 m sector. Zorza clips the bounds
// of each instance. No distance thresholds, mutable slots or ticking IDs.
export async function buildExtension(meshes,progress,build=surroundings) {
  const groups=sectors(build), placements=[]
  const mask=new Uint32Array(CHUNK*CHUNK)
  let next=0
  for(const [key,{tiles,center}] of groups) {
    const model={positions:[],normals:[],tangents:[],colors:[],uvs:[],indices:[],glass:[],point:[0,0,0]}
    for(const tile of tiles) {
      surface(model,tile,center,mask)
      tile.cells=null
    }
    const solid=model.indices.length
    if(!solid && !model.glass.length) continue
    for(const i of model.glass) model.indices.push(i)
    const name='extension'+key, submeshes=[]
    if(solid) submeshes.push({firstIndex:0,indexCount:solid,material:0})
    if(model.glass.length) submeshes.push({firstIndex:solid,indexCount:model.glass.length,material:GLASS_MATERIAL})
    meshes.push(buildMesh({name,...model,wideIndices:true,submeshes}))
    placements.push({name,position:center.map(v=>v/SCALE)})
    if(progress && performance.now()>=next) {
      await progress(67+Math.round(8*placements.length/groups.size))
      next=performance.now()+90
    }
  }
  return placements
}
