import { quat, vec3 } from 'zorzajs/core'
import { tips } from './tools.js'
import { Billows } from './billows.js'
import { buildMesh } from 'zorzajs'

// A pair of crossed ribbons. Local -Z always runs from the source to the
// tip. The blue jet and the larger standing flames share geometry, but
// have independent width, length and shading.
export function jetMesh(material) {
  return buildMesh({
    name:'jet',material,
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
  var o = s;
  let t = s.uv.y;
  let x = 2.0*s.uv.x-1.0;
  if (s.user.z > 0.0) {
    // Two scales of curl travel up the tongue at different speeds. Break
    // the outer edge into small wisps without cutting the root loose.
    let phase = s.user.x;
    let clock = s.time*8.3+phase;
    let wave = t*9.5-clock;
    let billow = sin(wave+1.6*sin(t*4.8-clock*0.49));
    let wrinkle = sin(27.0*t+5.0*x-clock*2.35+billow);
    let bend = t*(0.39*billow+0.12*wrinkle+s.user.y);
    let axis = x-bend;
    let tear = sin(14.0*axis+wave+wrinkle*0.75);
    let reach = 0.83+0.075*sin(clock*1.43)+0.085*tear;
    let wide = 0.49+0.16*sin(t*7.0)+0.055*wrinkle;
    let shell = wide*(1.0-t/reach)-abs(axis)+t*(0.105*tear+0.053*wrinkle);
    let split = 0.14-abs(axis-0.42+0.14*billow)-0.25*t+0.05*wrinkle;
    let field = max(shell,split);
    let body = smoothstep(-0.09,0.07,field);
    let halo = smoothstep(-0.28,0.035,field);
    let gold = smoothstep(0.0,0.26,field+0.06*wrinkle-0.14*t);
    let heart = smoothstep(0.21,0.49,field+0.08*tear-0.22*t);
    let warm = mix(vec3f(2.4,0.092,0.006),vec3f(5.3,1.14,0.015),gold);
    o.base = mix(warm,vec3f(7.5,4.35,0.64),heart);
    o.alpha = (0.74*body+0.16*halo)*s.user.z*(1.0-smoothstep(0.78,1.0,t));
    return o;
  }
  // Blue envelope carrying a bright, much narrower near-white spine.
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

// Soft, shaded billows with an irregular silhouette. Each puff chooses a
// quadrant of this procedural texture, rotating it as the plume rises.
export function billows() {
  const size = 128
  const data = new Uint8Array(size*size*4)
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const x = (i%64-31.5)/32, y = (j%64-31.5)/32
    const f = Math.sin(i*.27+j*.31)+.75*Math.sin(j*.47-i*.24)+.42*Math.cos(i*.75+j*.62)
    const r = Math.hypot(x,y) + .047*f
    const a = Math.min(1,Math.max(0,(.845-r)*3.1))
    const shade = Math.min(255,195+f*10-52*y)
    const k = 4*(i+size*j)
    data[k] = data[k+1] = data[k+2] = shade
    data[k+3] = 255*a*a*(3-2*a)
  }
  return {usage:'baseColor',image:{width:size,height:size,data}}
}

const textured = {texture:1,sheet:{columns:2,rows:2,randomStart:true,fps:4},rotation:[0,6.28],spin:[-1.6,1.6]}
const pockets = 16
export const combustionKinds = [
  {...textured,name:'soot',capacity:56,maxEmitters:pockets,life:[1.65,3.8],speed:[.62,1.29],
    size:[.38,.73], sizeOverLife:[[0,.19],[.4,1.34],[1,3.4]],soft:.25,
    spread:.47,gravity:[.32,.37,-.11],turbulence:{amplitude:.27,frequency:.41},
    color:[[0,1.7,.32,.052,0],[.13,.37,.09,.028,.34],[.32,.052,.045,.043,.68],[.57,.048,.045,.042,.57],[1,.145,.14,.133,0]],
    blend:'premultiplied',sort:true,volumeFade:true},
  {...textured,name:'flame',capacity:76,maxEmitters:pockets,life:[.25,.62],speed:[.81,1.72],
    size:[.09,.24],sizeOverLife:[[0,.36],[.26,1.18],[.62,.73],[1,.04]],spread:.29,gravity:[.28,1.4,0],
    align:'velocity',stretch:.051,spin:[-.31,.31],rotation:[-.22,.22],blend:'premultiplied',sort:true,
    turbulence:{amplitude:.072,frequency:2.6},shape:{kind:'sphere',radius:.07},
    color:[[0,7.3,3.4,.21,.8],[.26,5.4,1.53,.042,.72],[.58,3.3,.41,.008,.56],[.8,1.9,.12,.003,.33],[1,.35,.012,0,0]]},
  {name:'cinder',capacity:30,maxEmitters:pockets,life:[.37,1.34],speed:[1.2,3.5],size:[.006,.032],
    align:'velocity',stretch:.022,spread:.82,drag:.84,gravity:[.51,1.1,0],
    color:[[0,16,5.46,.24,1],[.7,8,.95,.08,.92],[1,3,.12,.02,0]]},
  {name:'pilot',capacity:32,maxEmitters:1,life:[.038,.086],speed:[3.4,5.3],size:[.0015,.004],
    direction:[0,0,-1], align:'velocity',stretch:.008,spread:.023,
    color:[[0,.09,.87,3.1,.55],[.51,.045,.51,2.6,.25],[1,.06,.19,2.4,0]]},
  {...textured,name:'foam',capacity:155,maxEmitters:1,life:[.25,.48],speed:[8,13],
    size:[.048,.13],sizeOverLife:[[0,.1],[.23,1.1],[1,3.8]],blend:'premultiplied',sort:true,
    direction:[0,0,-1],spread:.09,gravity:[0,-3.4,0],soft:.1,
    color:[[0,.85,.96,1,.95],[.42,.84,.9,.95,.8],[1,.93,.95,.98,0]]},
]

// A local density field follows the largest active patch. The smaller
// chimney wisps elsewhere use particles. The field persists after dousing.
const w=40, h=60, d=40, count=w*h*d, spacing=.16
const halfSize = [w*spacing/2,h*spacing/2,d*spacing/2]
const hide = {position:[24,-80,24],halfSize}
export const smokeVolume = {
  ...hide, size:{width:w,height:h,depth:d}, density:new Uint8Array(count),
  medium:{extinction:2.15,scattering:[.142,.125,.11],anisotropy:.18},
  receiveShadows:true,localLights:true,localLightSteps:8,
}

class Plume {
  density = new Uint8Array(count)
  next = new Uint8Array(count)
  timer = 0
  alive = 0
  time = 0
  update(scene,cells,dt) {
    if (!cells.length && this.alive<=0) return
    this.timer += dt
    if (this.timer < .055) return
    this.time += this.timer
    this.alive = cells.length ? 6 : this.alive-this.timer
    this.timer = 0
    if (this.alive <= 0) return this.clear(scene)
    const focus = cells[0]
    if (focus && (!this.origin || Math.abs(focus.x-this.origin[0]-halfSize[0])>2.65 ||
      Math.abs(focus.z-this.origin[2]-halfSize[2])>2.65 || Math.abs(focus.y-this.origin[1]-1)>3)) {
      this.density.fill(0)
      this.origin = [focus.x-halfSize[0],Math.max(-.1,focus.y-1),focus.z-halfSize[2]]
      scene.setVolumePose(1,{position:this.origin.map((v,i)=>v+halfSize[i]),halfSize})
    }
    const a = this.density, b = this.next
    // Upwind transport with wind shear and alternating lateral eddies.
    for (let z=1;z<d-1;z++) for (let y=1;y<h;y++) {
      const wind = .14+.23*Math.sin(.28*y-.2*z-this.time*2.7)
      const row = w*(y+z*h)
      for (let x=1;x<w-1;x++) {
        const i = row+x, j = i-w
        const rise = .75*a[j]+.25*a[i]
        const draw = a[j+(wind>0?-1:1)]
        const curl = .12*(a[j-w*h]+a[j+w*h]+a[j-1]+a[j+1])
        b[i] = Math.max(0,(rise*(.52-Math.abs(wind))+draw*Math.abs(wind)+curl)*.976-.42)
      }
    }
    for (const cell of cells) {
      const x = Math.floor((cell.x-this.origin[0])/spacing)
      const y = Math.floor((cell.y-this.origin[1]+.27)/spacing)
      const z = Math.floor((cell.z-this.origin[2])/spacing)
      if (x<2||x>=w-2||y<1||y>=h-2||z<2||z>=d-2) continue
      const center = x+w*(y+h*z)
      for (let v=-1;v<=1;v++) for (let u=-1;u<=1;u++) {
        const i = center+u+w*h*v
        b[i] = Math.min(255,b[i]+145*cell.heat/(1+v*v+u*u))
      }
    }
    this.density=b
    this.next=a
    scene.writeVolume(1,b)
  }
  clear(scene) {
    if (this.origin) scene.setVolumePose(1,hide)
    this.alive=0
    this.origin=null
    this.density.fill(0)
    this.next.fill(0)
  }
}

const faces = [[0,1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,-1,0]]

// Keep the emitter anchored to an open side of the burning voxel. Prefer
// the top face, then a vertical face, and only then the underside.
function outward(world,c) {
  for (const side of faces) {
    if (!world.get(c.i+side[0],c.j+side[1],c.k+side[2])) return side
  }
  return faces[0]
}

export function createCombustion(scene,game,firstLight) {
  const fx = scene.particles, plume = new Plume()
  const ribbon = () => scene.spawn('jet',{visible:false,castShadows:false})
  const beam = ribbon(), tongues = Array.from({length:pockets},ribbon)
  const patches = []
  const caps = new Billows(scene,game.world)
  const make = name=>fx.addEmitter(name)
  const jets = {3:make('pilot'),4:make('foam')}
  const sources = Array.from({length:pockets},()=>['flame','soot','cinder'].map(make))
  const emitterPos = vec3.create(), q = quat.create()
  let previous = 0, jitter = 0, lit = 0
  const light = (i,x,y,z,intensity,range=5) => scene.setLight(firstLight+i,{
    kind:'point',position:[x,y,z],color:[1,.282,.043],range,intensity,
  })
  function update(eye,dt,yaw=0,pitch=0) {
    const cells = game.fire.cells
    if (!dt) return
    if (game.tool!==3 || !game.spraying) scene.setVisible(beam,false)
    plume.update(scene,cells,dt)
    jitter += dt
    // A dense wall shares emitters. Greedy spacing favours established
    // flames and holds each phase steady when the front grows.
    patches.length = 0
    for (const cell of cells) {
      let crowded = false
      for (const p of patches) {
        if ((cell.x-p.x)**2+(cell.z-p.z)**2+.36*(cell.y-p.y)**2 < .049) {
          crowded = true
          break
        }
      }
      if (!crowded) patches.push(cell)
      if (patches.length === pockets) break
    }
    const n = patches.length
    let loudest = 0
    for (let i=0;i<n;i++) {
      const c = patches[i]
      const [dx,dy,dz] = outward(game.world,c)
      const x=c.x+dx*.131,y=c.y+dy*.102,z=c.z+dz*.131
      const group = sources[i]
      const strength = c.heat*(1+Math.min(1.7,cells.length/42))
      const phase = ((c.key*109)%997)*.012
      const pulse = Math.sin(jitter*8.6+phase)
      const width = .20+.14*c.heat+.052*strength
      const height = (.19+.42*c.heat+.19*strength)*(1+.11*pulse+.12*Math.sin(phase*4))
      const tongue = tongues[i]
      if (i>=previous) scene.setVisible(tongue,true)
      scene.setUser(tongue,phase,.16*Math.cos(phase),.5+.47*c.heat)
      quat.fromYawPitchRoll(q,phase,Math.PI/2,0)
      scene.setTransformAxes(tongue,x,y-.048,z,...q,width,width*.74,height)
      // Emission rates follow heat, with stochastic rounding to keep tiny
      // sources alive independently of display refresh rate.
      for (let k=0;k<group.length;k++) {
        fx.setEmitterPosition(group[k],x,y,z)
        const num = Math.floor([9,2.4,2.7][k]*strength*dt+Math.random())
        if (num) fx.burst(group[k],num)
      }
      const rate = Math.min(5*strength,32/n)
      const amount = Math.floor(rate*dt+Math.random())
      for (let j=0;j<amount;j++) caps.smoke(x,y,z,dx,dz,strength)
      loudest = Math.max(loudest,strength/(1+.24*Math.hypot(x-eye[0],y-eye[1],z-eye[2])))
      if (i<4) {
        const flicker = 1+.17*Math.sin(jitter*24+3*i)+.1*Math.sin(jitter*57)
        light(i,x+dx*.19,y+.28,z+dz*.19,flicker*(.72+strength*1.31),4.6+strength)
      }
    }
    for (let i=n;i<previous;i++) scene.setVisible(tongues[i],false)
    for (let i=n;i<lit;i++) light(i,0,-25,0,0)
    previous = n
    lit = Math.min(n,4)
    caps.update(eye,dt,yaw,pitch)
    game.sound.fire(Math.min(1,loudest))
  }
  function jet(state,position,rotation,scale,dt,point) {
    const {tool,dir,eye} = state
    if (!dt || !jets[tool] || !game.spraying) return
    vec3.transformQuat(emitterPos,tips[tool],rotation)
    for (let i=0;i<3;i++) emitterPos[i] = position[i]+emitterPos[i]*scale
    const aim = dir.map((v,i)=>(point ? point[i] : v*(tool===3?1.42:2.7)+eye[i])-emitterPos[i])
    const distance = Math.hypot(...aim)
    if (distance < .001) {
      scene.setVisible(beam,false)
      return
    }
    quat.fromYawPitchRoll(q,-Math.atan2(aim[0],-aim[2]),Math.atan2(aim[1],Math.hypot(aim[0],aim[2])),0)
    fx.setEmitterTransform(jets[tool],...emitterPos,...q)
    if (tool===3) {
      scene.setVisible(beam,true)
      const length = Math.min(distance,point ? .67 : .52)
      scene.setTransformAxes(beam,...emitterPos,...q,.046,.046,length)
    }
    if (tool===4 || distance>.38) fx.burst(jets[tool],Math.ceil(dt*(tool===3?95:186)))
    if (tool===4) {
      const amount = Math.floor(dt*58+Math.random())
      for (let i=0;i<amount;i++) caps.foam(emitterPos,aim)
    }
  }
  function reset() {
    scene.setVisible(beam,false)
    plume.clear(scene)
    caps.clear()
    for (const [i,row] of sources.entries()) {
      for (const id of row) fx.removeEmitter(id,true)
      sources[i] = ['flame','soot','cinder'].map(make)
    }
    for(const i of [3,4]) {
      fx.removeEmitter(jets[i],true)
      jets[i] = make(i===3?'pilot':'foam')
    }
    for (let i=0;i<previous;i++) scene.setVisible(tongues[i],false)
    for (let i=0;i<lit;i++) light(i,0,-25,0,0)
    previous = lit = jitter = 0
    patches.length = 0
  }
  return {update,jet,reset}
}
