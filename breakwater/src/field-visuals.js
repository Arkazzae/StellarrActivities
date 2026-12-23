import { buildMesh } from 'zorzajs'
import { quat } from 'zorzajs/core'
import { boxes } from './mesh.js'
import { chargeLimit, slots } from './equipment.js'

// The two ribbons run down local -Z. Separate UV ranges let the electrical
// branches twist independently while keeping both endpoints on the axis.
export function fieldMeshes(material) {
  const indices=[0,1,2,0,2,3], uvs=[0,0,1,0,1,1,0,1]
  const beam=buildMesh({
    name:'linkBeam',material,stretch:true,
    positions:[-.5,0,0, .5,0,0, .5,0,-1, -.5,0,-1,
      0,-.5,0, 0,.5,0, 0,.5,-1, 0,-.5,-1],
    uvs:[...uvs,2,0,3,0,3,1,2,1],
    indices:[...indices,4,5,6,4,6,7],
  })
  const halo=buildMesh({
    name:'fieldHalo',material,
    positions:[-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],uvs,indices,
  })
  // The opaque housing takes normal hardware lighting. Only the signal
  // lens uses the unlit shader, so it remains legible in a dark room.
  const dark=0x202a33, gold=0xf5ab1a, steel=0x66737b
  const housing=boxes('pulseModule',[
    [0,0,.017,.32,.196,.034,dark],
    [0,0,.052,.265,.224,.056,gold],
    [0,0,.085,.134,.18,.034,dark],
    [0,0,.106,.091,.091,.014,steel],
    [0,0,.115,.066,.066,.009,0x151b21],
    ...[-1,1].flatMap(s=>[
      [s*.143,0,.052,.039,.159,.05,steel],
      [s*.105,0,.084,.035,.15,.023,dark],
      ...[-1,0,1].map(n=>[s*.105,n*.044,.099,.022,.016,.009,gold]),
      [0,s*.071,.103,.071,.011,.006,steel],
    ]),
  ])
  return [beam,halo,housing]
}

export const fieldHook={
  name:'fieldEffects',
  wgsl: /* wgsl */ `
fn fieldArc(u: f32) -> f32 {
  let tri = abs(fract(vec3f(u,2.4*u,5.3*u))*2.0-vec3f(1.0));
  return dot(tri-vec3f(0.5),vec3f(0.69,0.38,0.19));
}
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  var o = s;
  let mode = s.user.x;
  let cyan = vec3f(0.012,1.52,3.8);
  let red = vec3f(5.4,0.018,0.009);
  let white = vec3f(5.6,6.1,6.4);
  if (mode < 1.5) {
    let plane = step(1.5,s.uv.x);
    let x = 2.0*s.uv.x-4.0*plane-1.0;
    let r = abs(x);
    if (mode > 0.5) {
      let hot = 1.0-smoothstep(0.02,0.104,r);
      o.base = mix(red,vec3f(7.5,4.0,3.5),hot);
      o.alpha = 0.76*(1.0-smoothstep(0.06,0.28,r))+0.24*(1.0-smoothstep(0.0,1.0,r));
      return o;
    }
    let t = s.uv.y;
    let clock = s.time*3.1+s.user.y+plane*1.72;
    let u = t*(3.0+1.15*s.user.z);
    let pinch = 4.0*t*(1.0-t);
    let bend = 0.33*sin(1.37*u-clock*2.7)+fieldArc(u-clock);
    let branch = min(abs(x-pinch*bend),abs(x+pinch*(0.39+fieldArc(u*1.34+clock))));
    let arc = 1.0-smoothstep(0.0,0.063,branch);
    let core = 1.0-smoothstep(0.015,0.106,r);
    let envelope = 1.0-smoothstep(0.0,0.61,r);
    o.base = mix(cyan,white,max(core,arc*0.68));
    o.alpha = min(1.0,0.26*envelope+0.74*core+0.89*arc);
    return o;
  }
  let v = s.uv*2.0-vec2f(1.0);
  let d = length(v);
  if (mode < 2.5) {
    // Narrow advancing crest and a slower cooling wake. The centre
    // stays transparent even when a wave is close to the camera.
    let age = s.user.y;
    let crest = abs(d-0.88);
    let ring = 1.0-smoothstep(0.0,0.039,crest);
    let wake = 1.0-smoothstep(0.0,0.094,abs(d-0.81+0.28*age));
    let glow = 1.0-smoothstep(0.0,0.118,crest);
    o.base = mix(vec3f(3.2,0.61,0.036),vec3f(5.2,3.8,1.4),ring);
    o.alpha = (0.57*ring+0.17*glow+0.19*wake)*(1.0-smoothstep(0.08,1.0,age));
    return o;
  }
  let edge = 1.0-smoothstep(0.0,1.0,d);
  if (mode < 3.5) {
    let beat = 0.75+0.25*sin(5.8*s.time+s.user.z);
    let tint = mix(vec3f(5.2,1.37,0.034),cyan,s.user.y);
    let lens = 1.0-smoothstep(0.18,0.32,d);
    o.base = mix(tint,white,lens*0.38)*beat;
    o.alpha = max(lens,edge*edge*0.72);
    return o;
  }
  let hot = 1.0-smoothstep(0.0,0.27,d);
  o.base = mix(mix(cyan,red,s.user.y),white,hot);
  o.alpha = max(hot,edge*edge);
  return o;
}`,
}

export function createFieldVisuals(scene,game) {
  const q=quat.create(), waves=[]
  function place(object,x,y,z,scale) {
    object.position.set(x,y,z)
    object.quaternion.set(q[0],q[1],q[2],q[3])
    if(scale) object.scale=scale
  }
  // Draw slots are frame-local. A disconnected peer or a different
  // inventory slot never leaves a hidden handle keyed to a player ID.
  function pool(name) {
    const handles=[]
    let used=0, shown=0
    return {
      take() {
        if(used===handles.length) handles.push(scene.add(name,{visible:false,castShadows:false}))
        const handle=handles[used++]
        if(used>shown) {
          handle.visible=true
          shown=used
        }
        return handle
      },
      finish() {
        while(shown>used) handles[--shown].visible=false
        used=0
      },
      clear() {
        used=0
        while(shown) handles[--shown].visible=false
      },
    }
  }
  const links=pool('linkBeam'), halos=pool('fieldHalo'), modules=pool('pulseModule')
  function beam(id,tip) {
    const target=game.beam(id)
    if(!target) return
    const {tool,point,eye}=target
    const dx=point[0]-tip[0], dy=point[1]-tip[1], dz=point[2]-tip[2]
    const length=Math.hypot(dx,dy,dz)
    if(length<.001) return
    const laser=Number(tool===8)
    const width=laser ? .054 : Math.min(.22,.066+.054*length)
    quat.fromYawPitchRoll(q,-Math.atan2(dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)),0)
    const link=links.take()
    link.user.set(laser,id===game.localId?0:1.9,length)
    place(link,...tip)
    link.scale.set(width,width,length)
    // A ray reaching its range limit has no surface for a glint.
    if(eye && Math.hypot(point[0]-eye[0],point[1]-eye[1],point[2]-eye[2])>=slots[tool].range-.001) return
    const spot=halos.take(), back=Math.min(.5,.015/length)
    spot.user.set(4,laser,0)
    place(spot,point[0]-dx*back,point[1]-dy*back,point[2]-dz*back,laser ? .135 : .26)
  }
  function pulse(point) {
    waves.push({point,age:0})
  }
  function update(dt,yaw,pitch) {
    const count=Math.min(game.charges.length,4*chargeLimit)
    for(let i=0;i<count;i++) {
      const {id,point,normal:[x,y,z]}=game.charges[i]
      quat.fromYawPitchRoll(q,Math.atan2(x,z),-Math.atan2(y,Math.hypot(x,z)),0)
      place(modules.take(),...point,1)
      const lens=halos.take()
      lens.user.set(3,Number(id!==game.localId),i*1.47)
      place(lens,point[0]+x*.122,point[1]+y*.122,point[2]+z*.122,.21)
    }
    if(waves.length) quat.fromYawPitchRoll(q,-yaw,pitch,0)
    for(let i=waves.length-1;i>=0;i--) {
      const wave=waves[i]
      wave.age+=dt/.42
      if(wave.age>=1) {
        waves.splice(i,1)
        continue
      }
      const ring=halos.take()
      ring.user.set(2,wave.age,0)
      place(ring,...wave.point,.19+5.25*wave.age*(2-wave.age))
    }
    links.finish()
    halos.finish()
    modules.finish()
  }
  function reset() {
    links.clear()
    halos.clear()
    modules.clear()
    waves.length=0
  }
  return {pulse,reset,beam,update}
}
