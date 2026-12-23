import { quat } from 'zorzajs/core'
import { buildMesh } from 'zorzajs'

// Both sheets come from tools/bake_fx.py. The flame loops, the smoke plays
// once from a tight ball to thin shreds.
export const SMOKE = 1, FLAME = 2
const RATE = 30

// Upright cards that stand on their lower edge and turn to the camera.
export function flameMesh(material) {
  return buildMesh({name:'flame',material,stretch:true,
    positions:[-.5,0,0,.5,0,0,.5,1,0,-.5,1,0],normals:[0,0,1,0,0,1,0,0,1,0,0,1],
    uvs:[0,1,1,1,1,0,0,0],indices:[0,1,2,0,2,3]})
}

// The sheet stores how hot the gas is, never a colour. The hook turns heat
// into the glow of soot, so a dying fire goes from white over orange to red.
export const flameHook = {
  name:'flame', textures:['flameSheet'],
  wgsl: /* wgsl */ `
fn cardUv(uv: vec2f, frame: f32) -> vec2f {
  let n = frame-64.0*floor(frame/64.0);
  let row = floor(n/8.0);
  return (vec2f(n-8.0*row,row)+clamp(uv,vec2f(0.006),vec2f(0.994)))*0.125;
}
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  var o = s;
  let up = 1.0-s.uv.y;
  let time = s.time*${RATE}.0*(0.88+0.24*fract(s.user.x*7.13))+s.user.x*64.0;
  // Neighbours share a sheet. Mirror every other one and lean each of them
  // its own way, so a row of flames never moves in step.
  var x = select(s.uv.x,1.0-s.uv.x,fract(s.user.x*3.7)>0.5);
  x = x+up*up*(0.075*sin(s.time*1.9+s.user.x*17.0)+0.03*sin(s.time*5.3+s.user.x*31.0+up*5.0));
  // A flame is drawn in at its root, where it leaves the wood.
  let root = 1.0-smoothstep(0.02,0.50,up);
  x = 0.5+(x-0.5)*(1.0+1.15*root*root)+0.05*root*sin(s.time*3.7+s.user.x*23.0);
  let uv = vec2f(x,s.uv.y);
  let a = textureSample(flameSheet,hookSampler,cardUv(uv,floor(time)));
  let b = textureSample(flameSheet,hookSampler,cardUv(uv,floor(time)+1.0));
  let texel = mix(a,b,fract(time));
  let inside = step(0.0,x)*step(x,1.0);
  // Eat into the lower part from below, in streaks that wander. Neither the
  // card nor a row of cards may ever end in a line.
  let ragged = 0.5+0.5*sin(uv.x*23.0+s.user.x*40.0+s.time*2.3)*sin(uv.x*9.0-s.time*1.7+s.user.x*9.0);
  let bite = root*(0.30+0.55*ragged);
  let cover = smoothstep(bite,bite+0.30+0.45*root,texel.a)*smoothstep(0.0,0.10,up);
  let heat = pow(max(texel.r,0.0),0.4545)*(0.60+0.45*s.user.y)*(1.0-0.50*root);
  var glow = mix(vec3f(0.22,0.012,0.001),vec3f(2.3,0.33,0.018),smoothstep(0.10,0.40,heat));
  glow = mix(glow,vec3f(5.6,1.75,0.17),smoothstep(0.36,0.70,heat));
  glow = mix(glow,vec3f(9.5,5.1,1.45),smoothstep(0.68,1.02,heat));
  o.base = glow;
  o.alpha = clamp(cover*inside*(0.60+0.50*heat)*s.alpha,0.0,1.0);
  return o;
}`,
}

// Hot air bends the picture behind it. The four strongest fires near the
// camera are projected in the hook, which skips anything in front of them.
export const hazeHook = {
  name:'heatHaze', depth:true, params:{a:'vec4f',b:'vec4f',c:'vec4f',d:'vec4f'},
  wgsl: /* wgsl */ `
fn shimmer(c: ScreenHookIn, fire: vec4f) -> vec2f {
  if (fire.w <= 0.0) { return vec2f(0.0); }
  let p = sceneProject(fire.xyz+vec3f(0.0,1.35,0.0));
  if (p.w < 0.4) { return vec2f(0.0); }
  let q = p.xyz/p.w;
  let d = (c.uv-q.xy)*vec2f(c.size.x/c.size.y,0.62)*p.w;
  let mask = 1.0-smoothstep(0.25,1.25,length(d));
  if (mask <= 0.0 || sceneDepthAt(c.uv) > q.z*1.02) { return vec2f(0.0); }
  let rise = d.y*5.4+c.time*5.2;
  let wave = sin(rise+3.1*sin(d.x*2.7+c.time*1.3))+0.6*sin(rise*2.3+d.x*7.0);
  return vec2f(wave,0.55*sin(rise*1.7+d.x*4.0))*mask*mask*fire.w*0.0042/p.w;
}
fn distort(c: ScreenHookIn) -> vec2f {
  return c.uv+shimmer(c,c.params.a)+shimmer(c,c.params.b)+shimmer(c,c.params.c)+shimmer(c,c.params.d);
}`,
}

// A source that dies keeps its slot until its last smoke is gone, hence the
// spare emitters.
const puff = {texture:SMOKE,sheet:{columns:8,rows:8,fps:0},blend:'premultiplied',rotation:[-.5,.5]}
const SOURCES = 10, COLUMNS = 4, LAMPS = 5, SPARE = 8
export const fireKinds = [
  // Torn off tongues between the cards.
  {name:'lick',capacity:90,maxEmitters:1,texture:FLAME,sheet:{columns:8,rows:8,fps:34,randomStart:true},
    life:[.32,.75],speed:[.5,1.5],spread:.3,gravity:[.1,1.3,0],size:[.2,.5],sizeOverLife:[[0,.5],[.35,1],[1,.35]],
    rotation:[-.25,.25],spin:[-.5,.5],blend:'premultiplied',soft:.12,
    color:[[0,9,4.2,.9,0],[.14,8,2.9,.36,.85],[.55,5,1,.06,.75],[1,1.2,.06,.003,0]]},
  {name:'cinder',capacity:40,maxEmitters:SOURCES+SPARE,life:[.7,2.3],speed:[.7,2.6],size:[.006,.02],shape:{kind:'box',size:[.7,.3,.7]},
    align:'velocity',stretch:.02,spread:.7,drag:.7,gravity:[.35,1.25,.08],turbulence:{amplitude:.35,frequency:.9},
    color:[[0,14,5.4,.5,1],[.6,9,1.5,.08,1],[1,2,.08,.01,0]]},
  {...puff,name:'soot',capacity:44,maxEmitters:SOURCES+SPARE,life:[2.4,4.4],speed:[.7,1.3],spread:.3,shape:{kind:'box',size:[.5,.2,.5]},
    size:[.6,.95],sizeOverLife:[[0,.55],[.35,1.4],[1,3.3]],spin:[-.22,.22],gravity:[.16,.36,-.05],drag:.3,
    turbulence:{amplitude:.3,frequency:.35},soft:.4,lit:true,volumeFade:true,
    color:[[0,.12,.10,.09,0],[.10,.085,.075,.07,.62],[.45,.10,.092,.088,.55],[1,.20,.19,.185,0]]},
  // A burning house feeds one tall column instead of hundreds of puffs.
  {...puff,name:'column',capacity:60,maxEmitters:COLUMNS*2+1,life:[5,8.5],speed:[1.5,2.4],spread:.16,shape:{kind:'box',size:[1.8,.6,1.8]},
    size:[1.9,2.8],sizeOverLife:[[0,.5],[.3,1.5],[1,3.4]],spin:[-.12,.12],gravity:[.26,.30,-.08],drag:.16,
    turbulence:{amplitude:.8,frequency:.18},soft:.9,lit:true,
    color:[[0,.10,.085,.075,0],[.07,.07,.062,.058,.74],[.5,.095,.088,.084,.62],[1,.22,.21,.205,0]]},
]

// Size of the cubes in which bricks share a flame, by distance.
const near = [[13,.75],[27,1.5],[62,3],[Infinity,6]]
const spread = 4096

// Gather burning bricks into at most `budget` fires. Pure bookkeeping, so
// the tests can run it without a scene.
export function gather(fire,eye,yaw,budget,out=[]) {
  const groups=new Map(), sx=Math.sin(yaw), sz=-Math.cos(yaw)
  out.length=0
  const add=(x,y,z,power,key)=>{
    const dx=x-eye[0], dy=y-eye[1], dz=z-eye[2], d=Math.sqrt(dx*dx+dy*dy+dz*dz)
    if(d>190 || (d>14 && dx*sx+dz*sz<-4)) return
    let level=0
    while(d>=near[level][0]) level++
    const size=near[level][1]
    key??=level+4*(Math.floor(x/size)+spread*(Math.floor(z/size)+spread*(Math.floor(y/size)+64)))
    let g=groups.get(key)
    if(!g) {
      groups.set(key,g={key,x:0,y:Infinity,z:0,n:0,power:0,d,size,x0:x,x1:x,z0:z,z1:z})
      out.push(g)
    }
    g.x+=x*power; g.z+=z*power
    g.y=Math.min(g.y,y)
    g.x0=Math.min(g.x0,x); g.x1=Math.max(g.x1,x)
    g.z0=Math.min(g.z0,z); g.z1=Math.max(g.z1,z)
    g.d=Math.min(g.d,d)
    g.power+=power
    g.n++
  }
  for(const b of fire.burning.values()) if(b.power>.04) add(b.x,b.y,b.z,b.power)
  for(const c of fire.carried) if(c.y || c.x) add(c.x,c.y,c.z,c.power*1.5,-1-c.key)
  for(const g of out) {
    g.x/=g.power; g.z/=g.power
    g.heat=g.power/g.n
    // How large it looks. A blaze across the bay never hides the one at hand.
    g.score=g.heat*(g.size/(g.d+1.5))**2*(1+.15*Math.sqrt(g.n))
  }
  out.sort((a,b)=>b.score-a.score || a.key-b.key)
  if(out.length>budget) out.length=budget
  return out
}

// A flame under a ledge licks around its edge. Find how far it has to come out
// towards the viewer, or how tall it may be where there is no way around.
export function around(world,x,y,z,ax,az,height) {
  let best=0, room=0
  for(let out=0;out<=1.3;out+=.26) {
    const a=Math.floor((x+ax*out)*8), c=Math.floor((z+az*out)*8)
    let h=.4
    while(h<height && !world.get(a,Math.floor((y+h)*8),c)) h+=.125
    if(h>=height) return {out,room:height}
    if(h>room+.2) { room=h; best=out }
  }
  return {out:best,room:Math.max(.45,room)}
}

// The local smoke around the biggest fire is a real volume. The grid is
// coarse and cheap to move. A scrolling detail tile adds the curls.
const w=24, h=34, d=24, count=w*h*d, spacing=.36
const halfSize=[w*spacing/2,h*spacing/2,d*spacing/2]
const hide={position:[24,-80,24],halfSize}
function curls(n=24) {
  const bytes=new Uint8Array(n**3), tau=2*Math.PI/n
  for(let z=0,i=0;z<n;z++) for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const a=x*tau, b=y*tau, c=z*tau
    const v=Math.sin(2*a+1.7*Math.sin(b+c))+Math.sin(3*b+1.9*Math.sin(c*2+a))+Math.sin(2*c+1.6*Math.sin(a+2*b))
      +.6*Math.sin(5*a-3*b+4*c)+.5*Math.sin(4*a+5*b-3*c)
    bytes[i++]=Math.round(255*Math.min(1,Math.max(0,.5+v*.21)))
  }
  return {size:{width:n,height:n,depth:n},density:bytes,scale:.42,scroll:[0,0,0]}
}
export const smokeVolume=()=>({
  name:'smoke', ...hide, size:{width:w,height:h,depth:d}, density:new Uint8Array(count), detail:curls(),
  medium:{extinction:1.7,scattering:[.17,.152,.138],anisotropy:.2},
  receiveShadows:true,localLights:true,localLightSteps:6,
})

class Plume {
  density=new Uint8Array(count)
  next=new Uint8Array(count)
  timer=0; alive=0; time=0; origin=null

  update(volume,fires,dt) {
    if(!fires.length && this.alive<=0) return
    this.timer+=dt
    if(this.timer<.066) return
    this.time+=this.timer
    this.alive=fires.length ? 5 : this.alive-this.timer
    this.timer=0
    if(this.alive<=0) return this.clear(volume)
    const focus=fires[0], a=this.density, b=this.next
    if(focus && (!this.origin || Math.abs(focus.x-this.origin[0]-halfSize[0])>2.6 ||
      Math.abs(focus.z-this.origin[2]-halfSize[2])>2.6 || Math.abs(focus.y-this.origin[1]-1)>4)) {
      a.fill(0)
      this.origin=[focus.x-halfSize[0],Math.max(-.1,focus.y-1),focus.z-halfSize[2]]
      volume.set({position:this.origin.map((v,i)=>v+halfSize[i]),halfSize})
    }
    for(let z=1;z<d-1;z++) for(let y=1;y<h;y++) {
      const wind=.13+.22*Math.sin(.31*y-.27*z-this.time*2.3), side=wind>0?-1:1, pull=Math.abs(wind), row=w*(y+z*h)
      for(let x=1;x<w-1;x++) {
        const i=row+x, j=i-w
        b[i]=Math.max(0,((.8*a[j]+.2*a[i])*(.56-pull)+a[j+side]*pull+.11*(a[j-w*h]+a[j+w*h]+a[j-1]+a[j+1]))*.978-.5)
      }
    }
    for(const f of fires) {
      const x=Math.floor((f.x-this.origin[0])/spacing), y=Math.floor((f.y-this.origin[1]+.5)/spacing), z=Math.floor((f.z-this.origin[2])/spacing)
      if(x<2 || x>=w-2 || y<1 || y>=h-2 || z<2 || z>=d-2) continue
      const middle=x+w*(y+h*z)
      for(let v=-1;v<=1;v++) for(let u=-1;u<=1;u++) {
        const i=middle+u+w*h*v
        b[i]=Math.min(255,b[i]+120*Math.min(1.3,f.power)/(1+v*v+u*u))
      }
    }
    this.density=b
    this.next=a
    volume.write(b)
  }

  clear(volume) {
    if(this.origin) volume.set(hide)
    this.alive=0
    this.origin=null
    this.density.fill(0)
    this.next.fill(0)
  }
}

export function createFlames(scene,game,firstLight,{detail}) {
  const plume=new Plume(), volume=scene.volumes.smoke, screen=scene.screen, q=quat.create()
  const flames=new Map(), cards=[], free=[], fires=[]
  const kinds=new Map(['lick','cinder','soot','column'].map(name=>[name,[]]))
  const lamps=Array.from({length:LAMPS},(_,i)=>({light:scene.lights[firstLight+i],key:null,power:0,phase:i*2.1}))
  // Emitters that were taken down but still hold a slot for their last smoke.
  const leaving=new Map(fireKinds.map(k=>[k.name,[]])), linger=new Map(fireKinds.map(k=>[k.name,k.life[1]+.3]))
  let clock=0, wait=0, licks=0, cursor=0, tint=0

  const emitter=name=>{ const e=scene.addEmitter(name,{rate:0}); e.key=null; kinds.get(name).push(e); return e }
  const lick=emitter('lick')
  const open=()=>{
    for(let i=0;i<SOURCES;i++) { emitter('soot'); emitter('cinder') }
    for(let i=0;i<COLUMNS;i++) emitter('column')
  }
  open()

  // Hand the emitters to the strongest fires that are not next to each
  // other. A source keeps its emitter while it burns, so smoke never hops.
  function assign(name,list,distance,rate) {
    const slots=kinds.get(name), chosen=[], gone=leaving.get(name)
    while(gone.length && gone[0]<=clock) gone.shift()
    for(const f of list) {
      if(chosen.length===slots.length) break
      if(!chosen.some(c=>(c.x-f.x)**2+(c.z-f.z)**2+.4*(c.y-f.y)**2<distance*distance)) chosen.push(f)
    }
    const taken=new Set(chosen.map(f=>f.key))
    for(const e of slots) if(!taken.has(e.key)) { e.key=null; e.rate=0 }
    for(const f of chosen) {
      let e=slots.find(s=>s.key===f.key)
      if(!e) {
        // An emitter spawns along its way, so replace it instead of moving it.
        const i=slots.findIndex(s=>s.key===null)
        if(i<0) continue
        const spare=name==='column' ? COLUMNS+1 : SPARE
        if(gone.length>=spare) continue
        slots[i].remove()
        gone.push(clock+linger.get(name))
        const fresh=scene.addEmitter(name,{rate:0,position:[f.x,f.y+.3,f.z]})
        e=slots[i]=fresh
        e.key=f.key
      }
      e.position.set(f.x,f.y+.3,f.z)
      e.rate=rate(f)
    }
  }

  function update(eye,dt,yaw,pitch,budget,density) {
    if(!(dt>0)) return fires[0]
    clock+=dt
    if((wait-=dt)<=0) {
      wait=.11
      gather(game.fire,eye,yaw,budget,fires)
      const seen=new Set()
      for(const f of fires) {
        seen.add(f.key)
        const wide=Math.max(f.x1-f.x0,f.z1-f.z0)
        const width=Math.min(f.size*2.2,.62+.75*wide+.14*Math.sqrt(f.n))*(.72+.4*f.heat)
        let height=width*(1.42+.42*f.heat)*(f.size>2?.84:1), out=0
        if(f.d<40) {
          const ax=eye[0]-f.x, az=eye[2]-f.z, l=Math.max(.01,Math.hypot(ax,az)), near=.16+width*.2
          const way=around(game.world,f.x+ax/l*near,f.y,f.z+az/l*near,ax/l,az/l,height*.8)
          out=way.out
          height=Math.min(height,way.room*1.25)
        }
        let c=flames.get(f.key)
        // No two neighbours stand equally high or grow equally tall.
        const own=(Math.abs(f.key)*.61803399)%1, other=(Math.abs(f.key)*.75487767)%1
        height*=.82+.42*own
        if(!c) flames.set(f.key,c={x:f.x,y:f.y,z:f.z,w:width*.5,h:height*.3,power:f.heat,alpha:0,out:0,phase:own,drop:(other-.6)*.42*Math.min(1.6,f.size),card:null})
        c.to=f; c.width=width; c.height=height; c.ledge=out; c.lit=true
      }
      for(const [key,c] of flames) if(!seen.has(key)) c.lit=false
      const smoky=fires.filter(f=>f.d<70)
      assign('soot',smoky,1.7,f=>density*Math.min(9,2.2+3.2*f.power))
      assign('cinder',smoky.filter(f=>f.d<32),1.4,f=>density*Math.min(14,3+4*f.power))
      const total=fires.reduce((sum,f)=>sum+f.power,0)
      assign('column',total>14 ? fires.filter(f=>f.power>1.2) : [],5.5,f=>density*Math.min(6.4,2.4+.32*f.power))
    }
    const ease=1-Math.exp(-7*dt), rideEase=1-Math.exp(-22*dt)
    quat.fromYawPitchRoll(q,-yaw,Math.max(-.62,Math.min(.35,pitch*.7)),0)
    for(const [key,c] of flames) {
      const f=c.to, k=key<0 ? rideEase : ease
      c.x+=(f.x-c.x)*k; c.y+=(f.y-c.y)*k; c.z+=(f.z-c.z)*k
      c.w+=(c.width-c.w)*ease; c.h+=((c.lit?c.height:c.height*.4)-c.h)*ease
      c.power+=((c.lit?f.heat:0)-c.power)*ease
      c.out+=(c.ledge-c.out)*ease
      c.alpha+=((c.lit?1:0)-c.alpha)*ease
      if(!c.lit && c.alpha<.03) {
        if(c.card) { c.card.visible=false; free.push(c.card) }
        flames.delete(key)
        continue
      }
      if(!c.card) {
        c.card=free.pop()
        if(!c.card) cards.push(c.card=scene.add('flame',{visible:false,castShadows:false}))
        c.card.visible=true
      }
      // Stand a little in front of the wall that burns.
      const dx=eye[0]-c.x, dy=eye[1]-c.y, dz=eye[2]-c.z, away=Math.hypot(dx,dy,dz)
      const step=Math.min(away*.3,.16+c.w*.24)/Math.max(.01,away), flat=Math.hypot(dx,dz)
      const side=step+Math.min(flat*.4,c.out)/Math.max(.01,flat)
      const pulse=1+.06*Math.sin(clock*9+c.phase*40)+.04*Math.sin(clock*17+c.phase*90)
      c.card.position.set(c.x+dx*side,c.y-.26-c.drop+Math.max(-.1,dy*step*.4),c.z+dz*side)
      c.card.quaternion.set(q[0],q[1],q[2],q[3])
      c.card.scale.set(c.w,c.h*pulse,1)
      c.card.user.set(c.phase,c.power,0)
      // Fade out before the near plane cuts through a card.
      c.card.tint=[1,1,1,c.alpha*Math.min(1,Math.max(0,away*1.7-.45))]
    }
    // Loose tongues jump between the burning cells close by.
    const close=fires.filter(f=>f.d<11)
    licks+=dt*Math.min(34,close.length*4.5)*density
    if(licks>=1 && close.length) {
      const f=close[cursor++%close.length]
      lick.position.set(f.x+(Math.random()-.5)*(f.x1-f.x0+.35),f.y+Math.random()*.4,f.z+(Math.random()-.5)*(f.z1-f.z0+.35))
      lick.burst(Math.min(3,Math.floor(licks)))
    }
    licks%=1
    light(eye,dt)
    if(budget>=48) plume.update(volume,fires.filter(f=>f.d<17),dt)
    else if(plume.origin) plume.clear(volume)
    if(plume.origin) detail.scroll=[.05*clock%1,1-.34*clock%1,.03*clock%1]
    haze(budget>=48)
    let loudest=0
    for(const f of fires) loudest=Math.max(loudest,Math.min(2.2,f.power)/(1+.24*f.d))
    game.sound.fire(Math.min(1,loudest))
    return fires[0]
  }

  // Lamps fade out where a fire dies and in where the next one burns.
  function light(eye,dt) {
    const wanted=[]
    for(const f of fires) {
      if(wanted.length===LAMPS) break
      if(f.d<46 && !wanted.some(o=>(o.x-f.x)**2+(o.y-f.y)**2+(o.z-f.z)**2<2.6)) wanted.push(f)
    }
    const held=new Set(lamps.map(l=>l.key))
    for(const l of lamps) {
      const f=wanted.find(o=>o.key===l.key)
      if(!f) {
        l.power*=Math.exp(-9*dt)
        if(l.power<.03) {
          const next=wanted.find(o=>!held.has(o.key))
          if(next) held.add(next.key)
          l.key=next?.key ?? null
          if(!next && l.power) { l.power=0; l.light.set({intensity:0}) }
          if(!next) continue
          l.light.position.set(next.x,next.y+.55,next.z)
        }
      } else {
        l.power+=(Math.min(3.4,.7+1.05*f.power)-l.power)*(1-Math.exp(-6*dt))
        l.light.position.set(f.x+.05*Math.sin(clock*11+l.phase),f.y+.55+.07*Math.sin(clock*13+l.phase*2),f.z)
        l.size=f.size
      }
      if(!l.power) { l.power=.04; continue }
      const flicker=1+.13*Math.sin(clock*21+l.phase*3)+.09*Math.sin(clock*47+l.phase)
      l.light.set({intensity:l.power*flicker*1.7,range:4.4+1.5*l.power+(l.size??1)})
    }
  }

  const slots=['a','b','c','d']
  function haze(on) {
    if(!screen) return
    const hot=on ? fires.filter(f=>f.d<24 && f.heat>.3) : []
    if(!hot.length && !tint) return
    tint=hot.length
    slots.forEach((name,i)=>{
      const f=hot[i]
      screen.params[name]=f ? [f.x,f.y,f.z,Math.min(1.5,.5+.5*f.power)*(1-f.d/24)] : [0,0,0,0]
    })
  }

  function reset() {
    plume.clear(volume)
    for(const c of flames.values()) if(c.card) { c.card.visible=false; free.push(c.card) }
    flames.clear()
    fires.length=0
    for(const name of ['soot','cinder','column']) {
      for(const e of kinds.get(name)) e.remove({now:true})
      kinds.get(name).length=leaving.get(name).length=0
    }
    open()
    for(const l of lamps) { l.key=null; l.power=0; l.light.set({intensity:0}) }
    haze(false)
    wait=licks=0
  }
  return {update,reset,get count(){return flames.size}}
}
