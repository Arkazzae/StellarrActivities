import { buildMesh } from 'zorzajs'
import { earthCenter, earthMesh } from './subsoil-mesh.js'
import { M } from './materials.js'
import { EXTENSION, WEST, WATERFRONT, WIDTH, DEPTH, QUAY, shore } from './geography.js'
import { SCALE } from './world.js'

// The sea used to run under the whole level. Clip its actual geometry
// to the outline of the land so it cannot appear halfway down a stair.
function sheet(name,material) {
  const positions=[],indices=[],normals=[]
  return {
    rect(x,z,end,back) {
      if(x>=end || z>=back) return
      const i=positions.length/3
      positions.push(x,0,z, x,0,back, end,0,back, end,0,z)
      for(let j=0;j<4;j++) normals.push(0,1,0)
      indices.push(i,i+1,i+2,i,i+2,i+3)
    },
    build() { return buildMesh({name,material,positions,normals,indices,wideIndices:true}) },
  }
}

export function bay(material) {
  const water=sheet('sea',material)
  water.rect(-450,-450,WIDTH+450,0)
  water.rect(-450,DEPTH,WIDTH+450,DEPTH+450)
  water.rect(WIDTH,0,WIDTH+450,QUAY)
  water.rect(WATERFRONT,QUAY,WIDTH+450,DEPTH)
  for(let z=0;z<DEPTH;z+=.25) water.rect(-450,z,shore(z),z+.25)
  return water.build()
}

// Outside the simulation the road never acquires holes. Share the same
// ground hook and the exact shoreline rows used by the playable beach.
export function apron(material) {
  const edge=sheet('apron',material)
  for(let z=0;z<EXTENSION;z+=.25) {
    const n=z-EXTENSION, s=z+DEPTH
    edge.rect(shore(n),n,WIDTH+EXTENSION,n+.25)
    edge.rect(shore(s),s,WATERFRONT,s+.25)
  }
  edge.rect(WIDTH,0,WIDTH+EXTENSION,QUAY)
  return edge.build()
}

// Split only the rows containing actual holes. Never draw the road over
// a missing voxel. Adjacent runs with equal endpoints share a rectangle.
export function paving(world,material) {
  const out=sheet('deck',material)
  const {earth,width,depth}=world
  const rows=new Map()
  for(const i of earth.open) {
    const z=Math.floor(i/width)
    if(!rows.has(z)) rows.set(z,[])
    rows.get(z).push(i%width)
  }
  let x0=0,x1=0,start=0
  for(let z=0;z<=depth;z++) {
    const holes=rows.get(z)
    const a=earth.left[z], b=earth.right[z]
    if(!holes && a===x0 && b===x1) continue
    out.rect(x0/SCALE,start/SCALE,x1/SCALE,z/SCALE)
    start=z
    x0=a; x1=b
    if(!holes) continue
    holes.sort((u,v)=>u-v)
    for(const x of holes) {
      out.rect(x0/SCALE,z/SCALE,x/SCALE,(z+1)/SCALE)
      x0=x+1
    }
  }
  // The slot is replaced in-place even when the last hole is refilled.
  return out.build()
}

// Retaining walls below the wharf. The west side has its own stepped
// beach mesh. These faces never cross a street or a tunnel.
export function seawalls(material) {
  const positions=[],indices=[],normals=[]
  const east=WIDTH+EXTENSION, north=-EXTENSION, south=DEPTH+EXTENSION
  for(const [x,z,u,v] of [[WEST,north,east,north],[east,north,east,QUAY],
      [east,QUAY,WATERFRONT,QUAY],[WATERFRONT,QUAY,WATERFRONT,south],[WATERFRONT,south,WEST,south]]) {
    const i=positions.length/3, n=[Math.sign(v-z),0,Math.sign(x-u)]
    positions.push(x,0,z,u,0,v,u,-1,v,x,-1,z)
    for(let j=0;j<4;j++) normals.push(...n)
    indices.push(i,i+1,i+2,i,i+2,i+3)
  }
  return buildMesh({name:'revetment',positions,indices,normals,material})
}

export const underground={
  name:'strata',
  wgsl: /* wgsl */ `
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  var o=s;
  let p=floor(s.world*8.0-s.normal*0.25);
  let seed=fract(dot(p,vec3f(0.1031,0.3721,0.2105)));
  let grain=fract(seed*(seed+32.13));
  let id=s.uv.x;
  let rock=id==${M.Stone}.0 || id>=${M.Gravel}.0 || id==${M.Loam}.0;
  let course=floor((p.y+1.6*sin(p.z*0.29+p.x*0.065)+0.87*sin(p.x*0.43))*0.52);
  let iron=fract(course*0.317);
  let stripe=mix(vec3f(0.52,0.54,0.58),vec3f(1.19,1.04,0.86),iron);
  let tint=select(vec3f(1.0),stripe,rock);
  let damp=0.5+0.5*sin(p.z*0.32+p.x*0.53+sin(p.y*0.34));
  let wet=select(0.0,0.14+0.65*damp,s.world.y< -2.0);
  let light=id==${M.Glow}.0 || id==${M.Lamp}.0 || id==${M.Tail}.0;
  let masonry=id==${M.Brick}.0;
  let mortar=fract((p.x+p.z+floor(p.y*0.5)*2.0)/5.0)<0.05 && fract(p.y*0.5)<0.25;
  o.base=s.base*tint*(0.78+0.33*grain)*(1.0-0.28*wet)*select(1.0,0.58,masonry && mortar);
  o.roughness=0.86-0.68*wet;
  o.occlusion=s.uv.y*(0.35+0.48*smoothstep(-3.0,0.0,s.world.y));
  o.emissive=select(o.base*0.028,s.base*2.7,light);
  return o;
}`,
}

function vacant(key,material) {
  return buildMesh({name:'soil'+key,material,positions:[0,0,0,0,0,0,0,0,0],normals:[0,1,0,0,1,0,0,1,0],
    colors:[1,1,1,1,1,1,1,1,1,1,1,1],uvs:[0,0,0,0,0,0],indices:[0,1,2],wideIndices:true})
}

export function buildUnderground(world,meshes,materials) {
  const {earth}=world
  const deck=meshes.length
  meshes.push(paving(world,materials.ground),seawalls(materials.ground))
  const offset=meshes.length, instances=new Map()
  for(let k=0;k<world.layer;k++) {
    const tile=earth.dirty.has(k) && earthMesh(world,k,materials.soil)
    if(tile) instances.set(k,null)
    meshes.push(tile || vacant(k,materials.soil))
  }
  earth.dirty.clear()
  earth.surfaceChanged=false
  return scene=>{
    scene.spawn('deck')
    scene.spawn('revetment',{castShadows:false})
    function add(k) {
      instances.set(k,scene.spawn(offset+k,{position:earthCenter(world,k)}))
    }
    for(const k of instances.keys()) add(k)
    return edit=>{
      if(earth.surfaceChanged) edit.replaceMesh(deck,paving(world,materials.ground))
      const addLater=[],remove=[]
      for(const k of earth.dirty) {
        const mesh=earthMesh(world,k,materials.soil)
        if(mesh) {
          edit.replaceMesh(offset+k,mesh)
          if(!instances.has(k)) addLater.push(k)
        } else if(instances.has(k)) {
          edit.replaceMesh(offset+k,vacant(k,materials.soil))
          remove.push(k)
        }
      }
      earth.dirty.clear()
      earth.surfaceChanged=false
      return ()=>{
        for(const k of remove) {
          scene.despawn(instances.get(k))
          instances.delete(k)
        }
        for(const k of addLater) add(k)
      }
    }
  }
}
