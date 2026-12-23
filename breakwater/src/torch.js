import { buildMesh } from 'zorzajs'
import { quat, vec3 } from 'zorzajs/core'
import { tips } from './tools.js'
import { SMOKE } from './flames.js'

// The cutting jet is a pair of crossed ribbons. Local -Z runs from the
// nozzle to the tip.
export function jetMesh(material) {
  return buildMesh({
    name:'jet',material,stretch:true,
    positions:[-.5,0,0, .5,0,0, .5,0,-1, -.5,0,-1,
      0,-.5,0, 0,.5,0, 0,.5,-1, 0,-.5,-1],
    uvs:[0,0,1,0,1,1,0,1, 0,0,1,0,1,1,0,1],
    indices:[0,1,2,0,2,3, 4,5,6,4,6,7],
  })
}
export const jetHook = {
  name:'cuttingJet',
  wgsl: /* wgsl */ `
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  // Blue envelope carrying a bright, much narrower near-white spine.
  var o = s;
  let t = s.uv.y;
  let x = 2.0*s.uv.x-1.0;
  let wave = 22.0*t-51.0*s.time;
  let offset = t*t*(0.12*sin(wave)+0.07*sin(1.7*wave+5.0*t));
  let r = abs(x+offset);
  let profile = 0.13+0.52*t+0.063*t*sin(wave*2.4);
  let envelope = 1.0-smoothstep(0.1,1.0,r/profile);
  let ring = 1.0-smoothstep(0.22,0.76,r/profile);
  let white = (1.0-smoothstep(0.015,0.092,r))*(1.0-smoothstep(0.08,0.59,t));
  let stream = mix(vec3f(0.02,0.135,2.4),vec3f(0.036,1.02,4.7),ring);
  o.base = mix(stream,vec3f(4.7,6.6,8.2),white);
  o.alpha = envelope*(0.94+0.06*sin(wave*1.7))*(1.0-smoothstep(0.39,1.0,t));
  return o;
}`,
}

const puff = {texture:SMOKE,sheet:{columns:8,rows:8,fps:0},rotation:[0,6.28],spin:[-1,1],blend:'premultiplied',lit:true}
export const torchKinds = [
  {name:'pilot',capacity:32,maxEmitters:1,life:[.038,.086],speed:[3.4,5.3],size:[.0015,.004],
    direction:[0,0,-1],align:'velocity',stretch:.008,spread:.023,
    color:[[0,.09,.87,3.1,.55],[.51,.045,.51,2.6,.25],[1,.06,.19,2.4,0]]},
  // The jet of the extinguisher, and the cloud it makes on a surface.
  {...puff,name:'foam',capacity:180,maxEmitters:1,life:[.26,.5],speed:[8,13],size:[.07,.15],
    sizeOverLife:[[0,.25],[.3,1.5],[1,4.6]],direction:[0,0,-1],spread:.085,gravity:[0,-3.4,0],soft:.1,
    color:[[0,.86,.95,1,.9],[.45,.84,.9,.95,.62],[1,.9,.93,.96,0]]},
  {...puff,name:'cloud',capacity:120,maxEmitters:1,life:[.7,1.6],speed:[.7,2.8],size:[.3,.6],
    sizeOverLife:[[0,.5],[.3,1.5],[1,2.9]],direction:[0,0,-1],spread:1.25,drag:2.6,gravity:[.08,-.5,0],soft:.25,
    color:[[0,.86,.93,.98,0],[.12,.84,.9,.95,.5],[1,.88,.92,.95,0]]},
]

export function createTorch(scene) {
  const beam=scene.add('jet',{visible:false,castShadows:false})
  const tip=vec3.create(), q=quat.create()
  const make=()=>({pilot:scene.addEmitter('pilot'),foam:scene.addEmitter('foam'),cloud:scene.addEmitter('cloud')})
  let sources=make()

  function off() { beam.visible=false }
  function spray(state,position,rotation,scale,dt,hit) {
    const {tool,dir,eye}=state, cutting=tool===3
    if(!dt) return
    vec3.transformQuat(tip,tips[tool],rotation)
    for(let i=0;i<3;i++) tip[i]=position[i]+tip[i]*scale
    const aim=dir.map((v,i)=>(hit ? hit.point[i] : v*(cutting?1.42:2.7)+eye[i])-tip[i])
    const distance=Math.hypot(...aim)
    if(distance<.001) return off()
    quat.fromYawPitchRoll(q,-Math.atan2(aim[0],-aim[2]),Math.atan2(aim[1],Math.hypot(aim[0],aim[2])),0)
    const source=sources[cutting?'pilot':'foam']
    source.position.set(...tip)
    source.quaternion.set(...q)
    beam.visible=cutting
    if(cutting) {
      beam.position.set(...tip)
      beam.quaternion.set(...q)
      beam.scale.set(.046,.046,Math.min(distance,hit ? .67 : .52))
      if(distance>.38) source.burst(Math.ceil(dt*95))
      return
    }
    source.burst(Math.ceil(dt*210))
    if(!hit) return
    const [x,y,z]=hit.normal
    quat.fromYawPitchRoll(q,-Math.atan2(x,-z),Math.atan2(y,Math.hypot(x,z)),0)
    sources.cloud.position.set(...hit.point.map((v,i)=>v+.08*hit.normal[i]))
    sources.cloud.quaternion.set(...q)
    sources.cloud.burst(Math.floor(dt*52+Math.random()))
  }
  function reset() {
    off()
    for(const e of Object.values(sources)) e.remove({now:true})
    sources=make()
  }
  return {spray,off,reset}
}
