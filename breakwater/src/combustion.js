import { quat, vec3 } from 'zorzajs/core'
import { tips } from './tools.js'
import { Billows } from './billows.js'
import { buildMesh } from 'zorzajs'

// Two crossed, tapered sheets keep a bright continuous core between
// the moving nozzle and the short-lived luminous particles.
export function jetMesh(material) {
  return buildMesh({
    name:'jet',material,
    positions:[-.009,0,0, .009,0,0, .068,0,-1, -.068,0,-1,
      0,-.009,0, 0,.009,0, 0,.068,-1, 0,-.068,-1],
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
  let pulse = 0.83 + 0.17*sin(42.0*t - 85.0*s.time);
  let rim = abs(2.0*s.uv.x-1.0+0.12*t*sin(12.0*t-35.0*s.time));
  let core = 1.0-smoothstep(0.06,0.93,rim);
  o.base = mix(vec3f(0.09,0.48,2.1),vec3f(1.7,2.8,3.8),core*core);
  o.alpha = core*pulse*(1.0-smoothstep(0.02,0.81,t));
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
    const r = Math.hypot(x,y) + .061*f
    const a = Math.min(1,Math.max(0,(.88-r)*3.1))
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
    size:[.35,.76], sizeOverLife:[[0,.32],[.4,1.36],[1,3.8]],soft:.25,
    spread:.47,gravity:[.32,.37,-.11],turbulence:{amplitude:.27,frequency:.41},
    color:[[0,.83,.21,.03,.24],[.12,.13,.097,.076,.62],[.36,.063,.056,.05,.6],[1,.19,.175,.16,0]],
    blend:'premultiplied',sort:true,volumeFade:true},
  {...textured,name:'flame',capacity:76,maxEmitters:pockets,life:[.25,.62],speed:[.81,1.72],
    size:[.16,.41],sizeOverLife:[[0,.58],[.26,1.28],[.62,.9],[1,.08]],spread:.33,gravity:[.28,1.4,0],
    align:'velocity',stretch:.084,spin:[-.31,.31],rotation:[-.22,.22],blend:'premultiplied',sort:true,
    turbulence:{amplitude:.072,frequency:2.6},shape:{kind:'sphere',radius:.105},
    color:[[0,6.8,1.64,.13,.96],[.26,4.9,.61,.033,.95],[.58,2.65,.18,.008,.91],[.8,1.66,.074,.003,.6],[1,.35,.012,0,0]]},
  {name:'cinder',capacity:30,maxEmitters:pockets,life:[.37,1.34],speed:[1.2,3.5],size:[.006,.032],
    align:'velocity',stretch:.022,spread:.82,drag:.84,gravity:[.51,1.1,0],
    color:[[0,16,5.46,.24,1],[.7,8,.95,.08,.92],[1,3,.12,.02,0]]},
  {name:'pilot',capacity:60,maxEmitters:1,life:[.06,.105],speed:[3.6,5.3],size:[.003,.009],
    direction:[0,0,-1], align:'velocity',stretch:.005,spread:.012,
    color:[[0,.084,.73,3.1,.78],[.51,.085,.65,2.6,.59],[1,1.8,.46,.025,0]]},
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
  const beam = scene.spawn('jet',{visible:false,castShadows:false})
  const caps = new Billows(scene,game.world)
  const make = name=>fx.addEmitter(name)
  const jets = {3:make('pilot'),4:make('foam')}
  const sources = Array.from({length:pockets},()=>['flame','soot','cinder'].map(make))
  const emitterPos = vec3.create(), q = quat.create()
  let previous = 0, jitter = 0
  const light = (i,x,y,z,intensity,range=5) => scene.setLight(firstLight+i,{
    kind:'point',position:[x,y,z],color:[1,.247,.038],range,intensity,
  })
  function update(eye,dt,yaw=0,pitch=0) {
    const cells = game.fire.cells
    if (!dt) return
    if (game.tool!==3 || !game.spraying) scene.setVisible(beam,false)
    plume.update(scene,cells,dt)
    jitter += dt
    const n = Math.min(pockets,cells.length)
    let loudest = 0
    for (let i=0;i<n;i++) {
      const c = cells[Math.floor(i*cells.length/n)]
      const [dx,dy,dz] = outward(game.world,c)
      const x=c.x+dx*.131,y=c.y+dy*.102,z=c.z+dz*.131
      const group = sources[i]
      const strength = c.heat*(1+Math.min(1.7,cells.length/42))
      // Emission rates follow heat, with stochastic rounding to keep tiny
      // sources alive independently of display refresh rate.
      for (let k=0;k<group.length;k++) {
        fx.setEmitterPosition(group[k],x,y,z)
        const num = Math.floor([18,3.1,3][k]*strength*dt+Math.random())
        if (num) fx.burst(group[k],num)
      }
      const rate = Math.min(7*strength,40/n)
      const amount = Math.floor(rate*dt+Math.random())
      for (let j=0;j<amount;j++) caps.smoke(x,y,z,dx,dz,strength)
      loudest = Math.max(loudest,strength/(1+.24*Math.hypot(x-eye[0],y-eye[1],z-eye[2])))
      if (i<4) {
        const flicker = 1+.17*Math.sin(jitter*24+3*i)+.1*Math.sin(jitter*57)
        light(i,x+dx*.19,y+.28,z+dz*.19,flicker*(1.12+strength*1.76),4.6+strength)
      }
    }
    for (let i=n;i<previous;i++) light(i,0,-25,0,0)
    previous = Math.min(n,4)
    caps.update(eye,dt,yaw,pitch)
    game.sound.fire(Math.min(1,loudest))
  }
  function jet(state,position,rotation,scale,dt,point) {
    const {tool,dir,eye} = state
    if (!dt || !jets[tool] || !game.spraying) return
    vec3.transformQuat(emitterPos,tips[tool],rotation)
    for (let i=0;i<3;i++) emitterPos[i] = position[i]+emitterPos[i]*scale
    const aim = dir.map((v,i)=>(point ? point[i] : v*(tool===3?1.42:2.7)+eye[i])-emitterPos[i])
    quat.fromYawPitchRoll(q,-Math.atan2(aim[0],-aim[2]),Math.atan2(aim[1],Math.hypot(aim[0],aim[2])),0)
    fx.setEmitterTransform(jets[tool],...emitterPos,...q)
    if (tool===3) {
      scene.setVisible(beam,true)
      scene.setTransform(beam,...emitterPos,...q,Math.max(.001,Math.min(.39,Math.hypot(...aim))))
    }
    fx.burst(jets[tool],Math.ceil(dt*(tool===3?207:186)))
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
    for (let i=0;i<previous;i++) light(i,0,-25,0,0)
    previous=0
  }
  return {update,jet,reset}
}
