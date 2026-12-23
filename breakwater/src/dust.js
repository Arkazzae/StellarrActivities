import { M, paintedMetal } from './materials.js'
import { SMOKE } from './flames.js'

// Dust lives on the GPU. A collapse writes a few hundred spawn records and
// costs nothing afterwards. Broken brick and timber are warm, concrete and
// plaster are pale, so a kind exists in two colours.
const puff = {texture:SMOKE,sheet:{columns:8,rows:8,fps:0},rotation:[0,6.28],blend:'premultiplied',lit:true}
const tones = {
  warm:[[.74,.55,.41],[.66,.54,.44],[.56,.50,.44]],
  pale:[[.86,.82,.74],[.77,.74,.68],[.64,.62,.58]],
}
const fade = ([a,b,c],peak) => [[0,...a,0],[.06,...a,peak],[.42,...b,peak*.66],[1,...c,0]]
const both = kind => Object.entries(tones).map(([tone,ramp])=>({...puff,...kind,name:kind.name+'-'+tone,color:fade(ramp,kind.peak),peak:undefined}))
export const debrisKinds = [
  // A wall hits the street: a ring of dust runs outward and stays for long.
  ...both({name:'surge',capacity:72,maxEmitters:7,shape:{kind:'sphere',radius:1.1},radial:true,peak:.8,
    speed:[2.2,9.5],drag:1.75,size:[2.1,3.8],sizeOverLife:[[0,.6],[.2,1.15],[1,2.5]],life:[2.6,5.6],spin:[-.2,.2],
    gravity:[.2,.1,-.05],turbulence:{amplitude:.5,frequency:.3},soft:.8}),
  // A house coming down leaves a bank of dust that hides the street.
  ...both({name:'pall',capacity:44,maxEmitters:6,shape:{kind:'sphere',radius:3.4},radial:true,peak:.92,
    speed:[1.1,6.4],drag:.95,size:[3.8,6.2],sizeOverLife:[[0,.62],[.22,1.1],[1,2]],life:[6,12],spin:[-.07,.07],
    gravity:[.16,.05,-.05],turbulence:{amplitude:.6,frequency:.13},soft:1.8}),
  // What a break or a smaller landing throws up.
  ...both({name:'fallout',capacity:46,maxEmitters:10,shape:{kind:'sphere',radius:.5},peak:.62,
    speed:[.5,2.6],spread:2.4,drag:1.6,size:[1.1,2.1],sizeOverLife:[[0,.75],[.3,1.25],[1,2.3]],life:[1.2,2.9],spin:[-.5,.5],
    gravity:[.2,-.54,-.05],turbulence:{amplitude:.28,frequency:.5},soft:.5}),
  // A joint that starts to give way sheds a thin curtain first.
  ...both({name:'trickle',capacity:26,maxEmitters:12,shape:{kind:'box',size:[1,.12,1]},peak:.42,
    speed:[.05,.4],spread:2.8,drag:.9,size:[.12,.34],sizeOverLife:[[0,.4],[1,2.7]],life:[.8,1.7],spin:[-.6,.6],
    gravity:[.08,-2.1,0],soft:.15}),
  {name:'grit',capacity:150,maxEmitters:6,shape:{kind:'sphere',radius:.4},speed:[1.4,6.5],spread:2.5,life:[.5,1.3],
    size:[.012,.042],align:'velocity',stretch:.012,gravity:[0,-9.8,0],ground:{height:.01,bounce:.24,friction:.5},
    blend:'premultiplied',lit:true,color:[[0,.36,.31,.26,1],[.85,.33,.29,.25,1],[1,.3,.27,.24,0]]},
  {...puff,name:'engineSmoke',capacity:120,maxEmitters:1,shape:{kind:'sphere',radius:.095},
    speed:[.24,.52],size:[.2,.45],spread:.56,life:[1.6,2.85],sizeOverLife:[[0,.32],[.36,1.65],[1,3.8]],
    gravity:[.24,.89,-.06],drag:.42,spin:[-.5,.5],soft:.21,turbulence:{amplitude:.17,frequency:.65},
    color:[[0,.16,.135,.12,0],[.2,.096,.091,.088,.64],[1,.21,.205,.186,0]]},
  {...puff,name:'steam',capacity:70,maxEmitters:1,shape:{kind:'sphere',radius:.037},speed:[.41,.63],
    size:[.07,.16],spread:.55,life:[.56,1.13],sizeOverLife:[[0,.5],[1,4.2]],
    gravity:[.08,.64,0],soft:.1,color:[[0,.82,.87,.94,.1],[.23,1,.95,.89,.5],[1,.73,.8,.93,0]]},
]
for(const kind of debrisKinds) delete kind.peak
// Keep puffs off the pavement, but leave those in the tunnels where they are.
const above = (y,least) => y<-.6 ? y : Math.max(least,y)
const clean = new Set([M.Glass,M.Glow,M.Lamp,M.Tail,M.Steel,M.Iron,M.Roof,M.Tin,...paintedMetal])
const pale = new Set([M.Concrete,M.Stone,M.White,M.Cream,M.Slate,M.Gravel,M.Shale,M.WhiteStone,M.CreamStone,...clean])

export function createDust(scene) {
  const names=['surge','pall','fallout','trickle'].flatMap(n=>Object.keys(tones).map(t=>n+'-'+t)).concat('grit')
  const limits=new Map(debrisKinds.map(k=>[k.name,k.maxEmitters]))
  let pools, smoke, steam, nextSmoke=0
  function open() {
    pools=new Map(names.map(name=>[name,{next:0,used:0,list:Array.from({length:limits.get(name)},()=>scene.addEmitter(name))}]))
    smoke=scene.addEmitter('engineSmoke')
    steam=scene.addEmitter('steam')
  }
  open()
  // An emitter has one position per frame. Take turns, and drop what is
  // too much for one frame instead of moving an earlier burst.
  function puffAt(name,point,count) {
    const pool=pools.get(name)
    if(pool.used>=pool.list.length || count<1) return
    pool.used++
    const e=pool.list[pool.next++%pool.list.length]
    e.position.set(...point)
    e.burst(Math.ceil(count))
  }
  // Dozens of blocks are crushed in one frame of a collapse. Together they
  // drive one surge out of every four metres of the front.
  const fronts=new Map()
  let bank=0
  function gather(x,y,z,tone,weight) {
    const key=Math.floor(x/4)+4096*Math.floor(z/4)+(tone==='pale' ? .5 : 0)
    let f=fronts.get(key)
    if(!f) fronts.set(key,f={x:0,y:0,z:0,tone,weight:0})
    f.x+=x*weight; f.y+=y*weight; f.z+=z*weight
    f.weight+=weight
  }
  function flush(dt) {
    for(const [key,f] of fronts) if(f.weight<120) fronts.delete(key)
    if(!fronts.size) return
    const list=[...fronts.values()].sort((a,b)=>b.weight-a.weight)
    fronts.clear()
    let total=0, x=0, y=0, z=0
    for(const f of list) {
      total+=f.weight
      x+=f.x; y+=f.y; z+=f.z
      const at=[f.x/f.weight,above(f.y/f.weight,.7),f.z/f.weight]
      puffAt('surge-'+f.tone,at,quality*Math.min(22,1+Math.sqrt(f.weight)*.14))
      puffAt('grit',at,quality*Math.min(60,Math.sqrt(f.weight)*.8))
    }
    bank=Math.min(26,bank+total*.0011)
    if(bank<1) return
    const n=Math.min(6,Math.floor(bank))
    bank-=n
    puffAt('pall-'+list[0].tone,[x/total,above(y/total,1.6),z/total],quality*n)
  }
  let quality=1
  function burst([x,y,z],id,weight,landing,density=1) {
    quality=density
    if(weight<28) return
    const tone=pale.has(id) ? 'pale' : 'warm', hard=clean.has(id) ? .4 : 1
    const size=Math.min(1.9,Math.cbrt(weight/1000))
    gather(x,y,z,tone,weight*hard*(landing ? 1 : .8))
    puffAt('fallout-'+tone,[x,above(y,.35),z],hard*density*Math.min(14,2+7*size))
    if(size>.35) puffAt('grit',[x,above(y,.2),z],density*Math.min(80,34*size))
  }
  function crack(point,id,faces,density=1) {
    if(faces>5) puffAt('trickle-'+(pale.has(id) ? 'pale' : 'warm'),point,density*Math.min(9,2+faces*.12)*(clean.has(id) ? .3 : 1))
  }
  function exhaust(vehicles,dt) {
    if(dt<=0 || (nextSmoke-=dt)>0) return
    nextSmoke=.115
    for(const car of vehicles) {
      if(car.engine>.74 || car.voxels.length<110) continue
      const [x,z]=car.point(car.type==='lift'?-1:car.type==='hatch'?1.48:1.75,0)
      smoke.position.set(x,car.type==='lift'?1.91:.84,z)
      smoke.burst(car.power?1:2)
    }
  }
  function update(dt,vapour) {
    flush(dt)
    for(const pool of pools.values()) pool.used=0
    if(!(dt>0) || !vapour) return
    steam.position.set(...vapour)
    steam.burst(Math.ceil(36*dt))
  }
  function reset() {
    for(const {list} of pools.values()) for(const e of list) e.remove({now:true})
    fronts.clear()
    bank=0
    smoke.remove({now:true})
    steam.remove({now:true})
    open()
  }
  return {burst,crack,update,reset,exhaust}
}
