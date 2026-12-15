import { buildMesh, geometry } from 'zorzajs'
import { linear } from './materials.js'
import { ferry } from './outer-ferry.js'
import { island } from './outer-isles.js'
import { town } from './outer-town.js'
import { viaduct } from './outer-rail.js'
import { outerPort } from './outer-port.js'

// These meshes live entirely outside the simulation. Each sector has one
// detailed model and a cheaper silhouette. Both use the same local origin.
const cube = geometry.box()
export const distantHook = {
  name:'outerCoast', params:{dusk:'f32'},
  wgsl: /* wgsl */ `
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  var o=s;
  let p=floor(s.world*5.0);
  let seed=fract(dot(p,vec3f(0.1031,0.3721,0.2105)));
  let grain=fract(seed*(seed+32.13));
  let light=mix(0.81,1.08,s.uv.y);
  o.base=s.base*light*(0.94+0.12*grain);
  o.emissive=s.base*s.uv.x*(1.15+3.1*s.params.dusk);
  o.roughness=0.83;
  return o;
}`,
}

function batch(name,boxes,material,[cx,cy,cz]) {
  const count=boxes.length*24
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3)
  const colors=new Float32Array(count*4),uvs=new Float32Array(count*2)
  const indices=new Uint32Array(boxes.length*36)
  const palette=new Map()
  for(let i=0;i<boxes.length;i++) {
    const [x,y,z,w,h,d,paint,glow=0]=boxes[i]
    if(!palette.has(paint)) palette.set(paint,linear(paint))
    const [r,g,b]=palette.get(paint)
    const v=i*24
    normals.set(cube.normals,v*3)
    for(let k=0;k<24;k++) {
      const px=cube.positions[k*3]+.5, py=cube.positions[k*3+1]+.5, pz=cube.positions[k*3+2]+.5
      const p=v+k
      positions[p*3]=x-cx+px*w
      positions[p*3+1]=y-cy+py*h
      positions[p*3+2]=z-cz+pz*d
      colors[p*4]=r
      colors[p*4+1]=g
      colors[p*4+2]=b
      colors[p*4+3]=1
      uvs[p*2]=glow
      uvs[p*2+1]=py
    }
    for(let j=0;j<36;j++) indices[i*36+j]=v+cube.indices[j]
  }
  return buildMesh({name,material,positions,normals,colors,uvs,indices,wideIndices:true})
}

export function buildHorizon(meshes,material) {
  const sectors=[]
  scenery((id,model)=>{
    const hi=[],lo=[]
    model((...box)=>hi.push(box),false)
    model((...box)=>lo.push(box),true)
    const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity]
    for(const box of hi) for(let j=0;j<3;j++) {
      min[j]=Math.min(min[j],box[j])
      max[j]=Math.max(max[j],box[j]+box[j+3])
    }
    const position=min.map((a,i)=>(a+max[i])/2)
    const names=['near-'+id,'far-'+id]
    meshes.push(batch(names[0],hi,material,position),batch(names[1],lo,material,position))
    sectors.push({min,max,names,position})
  })
  return scene=>{
    for(const s of sectors) {
      s.handles=s.names.map(name=>scene.spawn(name,{position:s.position,castShadows:false,visible:false}))
    }
    return ([x,,z],range=84)=>{
      for(const s of sectors) {
        const dx=Math.max(s.min[0]-x,0,x-s.max[0])
        const dz=Math.max(s.min[2]-z,0,z-s.max[2])
        const radius=range && s.active===0 ? range+10 : range
        const lod=dx*dx+dz*dz<radius*radius?0:1
        if(lod===s.active) continue
        if(s.active!==undefined) scene.setVisible(s.handles[s.active],false)
        scene.setVisible(s.handles[lod],true)
        s.active=lod
      }
    }
  }
}

const conifers=[0x214c41,0x345347,0x41593e,0x356152,0x50684a]
function ridgePine(box,x,y,z,h,k) {
  for (let j=0;j<3;j++) {
    const r=h*[.175,.116,.055][j]
    box(x-r,y+h*[0,.52,.77][j],z-r,2*r,h*[.6,.29,.23][j],2*r,conifers[(k+j)%5])
  }
}

export function scenery(sector) {
  for(let i=0;i<8;i++) sector('isle'+i,(box,far)=>island(box,far,i))
  for(let i=0;i<6;i++) sector('town'+i,(box,far)=>town(box,far,i))
  for(let i=0;i<8;i++) sector('rail'+i,(box,far)=>viaduct(box,far,i))
  // Distant terraced ridges on all four sides of the sound.
  for(let side=0;side<4;side++) for(let part=0;part<4;part++) {
    sector('rock'+side+'-'+part,box=>{
      for(let i=0;i<14;i++) {
        const k=part*14+i, a=k*9-132
        const u=Math.sin(.21*k+side)+.46*Math.cos(.58*k)+.21*Math.sin(1.33*k)
        const height=22+u*10+4*Math.sin(k*.29+side*2.7)
        for(let band=0;band<3;band++) {
          const b=(side<2?-1:1)*(83+18*band+u*4)+(side===2?240:side===3?144:0)
          const h=height*(.34+.31*band)+Math.sin(k*1.72+band*2.1)*1.5
          box(side%2?a:b,-1.8,side%2?b:a,side%2?9.06:22,h+1.8,side%2?22:9.06,
            [0x3e5548,0x545e5d,0x596062][band])
          if(band===2) continue
          // Break up the long shelf edges with uneven rock faces and
          // pockets of trees. Leave the saddles open between thickets.
          for(let d=0;d<3;d++) {
            const q=k*3+d, p=a+d*3
            const ledge=1.6+1.23*Math.sin(.63*q+band)+.34*Math.sin(1.33*q)
            const inset=3+2*Math.cos(q*2.13+band)
            const face=side<2?b+10:b-inset
            const span=12+inset
            box(side%2?p:face,-1.7,side%2?face:p,side%2?3.05:span,Math.max(1,h+1.7+ledge),
              side%2?span:3.05,band?0x536060:0x435349)
            if(Math.sin(q*0.41+side+band) < -.38) continue
            const t=side<2?b+20:b+1
            ridgePine(box,side%2?p+1:t,h+ledge,side%2?t:p+1,3.1+((k+4*d)%5),k+d)
          }
        }
      }
    })
  }
  outerPort(sector)
  sector('ferry',ferry)
}
