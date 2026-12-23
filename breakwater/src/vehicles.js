import { buildCar } from './cars.js'
import { forkBounds } from './harbour.js'
import { Lift } from './lift.js'
import { M } from './materials.js'
import { SCALE, trace } from './world.js'
import { rotate } from './rigid.js'

const specs = {
  lift:   { name:'Forklift',  power:1 },
  hatch:  { name:'Hatchback', power:1.75 },
  pickup: { name:'Pickup',    power:1.46 },
  van:    { name:'Van',       power:1.25 },
}
const controls = ['KeyW','KeyS','KeyA','KeyD','ShiftLeft','Space']
export function driveMask(keys) {
  let mask=keys.has('ShiftRight')?16:0
  for(let i=0;i<controls.length;i++) if(keys.has(controls[i])) mask|=1<<i
  return mask
}

// A padded, body-local voxel field. Its cells are both the DDA targets and
// the source for collision geometry, so a smashed window opens a real hole.
const width=64, depth=32, height=34
const neighbours=[-1,1,-width,width,-width*depth,width*depth]
const clamp=x=>Math.max(0,Math.min(1,x))
const offset=24.5, side=16.5
function index(x,y,z) { return x+width*(z+depth*y) }
const key=([f,y,r])=>index(Math.floor(f*SCALE+offset),Math.floor(y*SCALE),Math.floor(r*SCALE+side))
function integrity(voxels,type) {
  const parts=[0,0,0,0,0,0]
  for(const [x,y,z,id] of voxels) {
    if(id===M.Rubber && y<1.12) parts[(z>0?2:0)+(x>0?1:0)]++
    if(type==='lift' ? id===M.Orange && y<2 : id===M.Steel && x>.9 && Math.abs(z)<.63) parts[4]++
    if(id===M.Iron) parts[5]++
  }
  return parts
}

export class Vehicle extends Lift {
  revision=0
  keys=new Set()
  grid={width,depth,data:new Uint8Array(width*depth*height),index,
    inside:(x,y,z)=>x>=0&&x<width&&z>=0&&z<depth&&y>=0&&y<height}

  constructor(world,type,{x,z,yaw,variant=0,fork}={}) {
    super(world,type!=='lift',fork)
    this.type=type
    this.name=specs[type].name
    if(type!=='lift') {
      this.voxels=buildCar(type,variant).map(([f,y,r,id])=>[f/SCALE,(y+.5)/SCALE,r/SCALE,id])
      Object.assign(this,{x,z,yaw})
    }
    this.parked={x:this.x,z:this.z,yaw:this.yaw}
    this.original=this.voxels
    this.parts=integrity(this.original,type)
    this.lamps=this.original.filter(v=>v[3]===M.Lamp)
    this.reset()
  }

  reset() {
    Object.assign(this,this.parked,{driver:null,driving:false,speed:0,steer:0,cooldown:0,rx:0,rz:0,lastWalk:null})
    this.ry=Math.PI/2-this.yaw
    this.input(0)
    this.voxels=this.original
    this.rebuild()
  }

  rebuild() {
    const data=this.grid.data, skin=[]
    data.fill(0)
    let front=0,back=0,half=0,top=0
    for(const v of this.voxels) {
      data[key(v)]=v[3]
      front=Math.max(front,v[0])
      back=Math.min(back,v[0])
      half=Math.max(half,Math.abs(v[2]))
      top=Math.max(top,v[1])
    }
    for(const v of this.voxels) {
      const i=key(v)
      if(!data[i-1] || !data[i+1] || !data[i-width] || !data[i+width])
        skin.push([v[0],v[2],Math.floor(v[1]*SCALE)])
    }
    const bumper=this.type==='lift'?10:5
    skin.sort((a,b)=>Math.abs(a[2]-bumper)-Math.abs(b[2]-bumper))
    this.skin=new Float32Array(skin.flat())
    if(this.type!=='lift') this.bounds={front:front+.35,back:back-.35,width:half+.35,height:top+.065}
    this.top=top+.0625
    const lamps=this.lamps.filter(v=>data[key(v)]===M.Lamp)
    this.beam=lamps.length/Math.max(1,this.lamps.length)
    this.lightOrigin=[0,1,2].map(axis=>lamps.reduce((s,v)=>s+v[axis],0)/Math.max(1,lamps.length))
    const parts=integrity(this.voxels,this.type).map((count,i)=>count/Math.max(1,this.parts[i]))
    const wheels=parts.slice(0,4).map(n=>clamp((n-.25)/.66))
    this.engine=parts[4]
    this.tyres=wheels.filter(x=>x<.38).length
    this.health=Math.min(this.voxels.length/this.original.length,this.engine,parts[5])
    this.power=this.tyres>=2 || this.health<.27 ? 0 :
      specs[this.type].power*clamp(this.engine*1.14)*clamp(parts[5]*1.18)*(.56**this.tyres)
    this.drift=(wheels[0]+wheels[1]-wheels[2]-wheels[3])*.165
    this.revision++
  }

  near(p) { return !!this.power && super.near(p) }

  ray(eye,dir,range) {
    if(!this.voxels.length || Math.hypot(eye[0]-this.x,eye[2]-this.z)>range+4.2) return null
    const s=Math.sin(this.yaw),c=Math.cos(this.yaw)
    const [f,r]=this.local(eye[0],eye[2])
    const ray=[dir[0]*s-dir[2]*c,dir[1],dir[0]*c+dir[2]*s]
    const hit=trace(this.grid,[f+offset/SCALE,eye[1],r+side/SCALE],ray,range,height)
    if(!hit) return null
    const [a,b,d]=hit.normal
    const normal=[a*s+d*c,b,d*s-a*c]
    const delta=hit.distance/Math.hypot(...dir)
    return {id:hit.id,distance:hit.distance,point:eye.map((v,i)=>v+dir[i]*delta),normal,vehicle:this}
  }

  strike(hit,tool,dir) {
    const centre=hit.point.map((v,i)=>v-hit.normal[i]*.062)
    const radius={0:.4,1:.225,2:.87,3:.144,5:1.875,6:1.09,8:.15,9:2.25}[tool]
    return radius ? this.damage(centre,hit.normal,radius,tool===6 ? dir : null) : 0
  }

  // Break free disconnected fragments as soon as the last joint is cut.
  // Only the largest remaining island moves with the chassis.
  damage([x,y,z],normal,radius,axis) {
    const [f,r]=this.local(x,z), dropped=[], kept=[]
    const s=Math.sin(this.yaw), c=Math.cos(this.yaw)
    const df=axis ? axis[0]*s-axis[2]*c : 0, dr=axis ? axis[0]*c+axis[2]*s : 0
    const dy=axis?.[1]??0
    for(const v of this.voxels) {
      const t=Math.max(0,Math.min(4-radius,(v[0]-f)*df+(v[1]-y)*dy+(v[2]-r)*dr))
      const d=(v[0]-f-t*df)**2+(v[1]-y-t*dy)**2+(v[2]-r-t*dr)**2
      const factor=v[3]===M.Glass?1.62:v[3]===M.Iron?.82:1
      if(d<=(radius*factor)**2) dropped.push(v)
      else kept.push(v)
    }
    if(!dropped.length) return 0
    const unvisited=new Set(kept.map(key))
    let main=[]
    for(const start of unvisited) {
      const queue=[start]
      unvisited.delete(start)
      for(let i=0;i<queue.length;i++) for(const step of neighbours) {
        const next=queue[i]+step
        if(unvisited.delete(next)) queue.push(next)
      }
      if(queue.length>main.length) main=queue
    }
    const remaining=new Set(main)
    this.voxels=kept.filter(v=>{
      if(remaining.has(key(v))) return true
      dropped.push(v)
      return false
    })
    for(let i=0;i<dropped.length;i+=Math.ceil(dropped.length/42)) {
      const [a,b,d,id]=dropped[i], [u,v]=this.point(a,d)
      this.world.chip(u*SCALE-.5,b*SCALE-.5,v*SCALE-.5,id,normal,3.8)
    }
    this.rebuild()
    if (!this.power) this.speed=0
    return dropped.length
  }

  crumple(point,speed) {
    const normal=[0,.6,0], id=this.type==='lift'?M.Iron:M.Steel
    const radius=Math.min(.99,.16+speed*(this.type==='lift'?.028:.049))
    const count=this.damage(point,normal,radius)
    if(count) this.onSmash?.({point,normal,id},count)
  }

  input(mask) {
    this.keys.clear()
    controls.forEach((code,i)=>{ if(mask & (1<<i)) this.keys.add(code) })
    this.hold=.8
  }

  includes(x,y,z) {
    if(y>=this.top || Math.abs(this.x-x)>4.2 || Math.abs(this.z-z)>4.2) return false
    const [f,r]=this.local(x,z)
    const i=Math.floor(f*SCALE+offset), j=Math.floor(y*SCALE), k=Math.floor(r*SCALE+side)
    return this.grid.inside(i,j,k) && !!this.grid.data[index(i,j,k)]
  }
}

export class Fleet {
  // `parking` lists type, x, z and yaw. A forklift is picked up from the
  // voxels at its origin instead. The first vehicle is always one of those.
  constructor(world,parking) {
    this.world=world
    this.vehicles=[]
    for(const [type,x,z,yaw] of parking) {
      const variant=this.vehicles.filter(car=>car.type===type).length
      this.vehicles.push(new Vehicle(world,type,type==='lift' ? {fork:{x,z}} : {x,z,yaw,variant}))
    }
    for(const car of this.vehicles) {
      car.collide=(x,z,yaw)=>this.collide(car,x,z,yaw)
      car.blockedExit=(x,z)=>this.vehicles.some(b=>b!==car && b.includes(x,.62,z))
    }
    world.cars=this.vehicles
    world.onFall=tree=>this.crush(tree)
    world.onDent=(car,point,impulse,body)=>this.dent(car,point,impulse,body)
    world.reserved=(i,j,k)=>this.vehicles.some(v=>v.includes((i+.5)/SCALE,(j+.5)/SCALE,(k+.5)/SCALE))
  }

  reset() { for(const car of this.vehicles) car.reset() }

  driving(id) { return this.vehicles.find(v=>v.driver===id) }
  nearby(p) { return this.vehicles.find(v=>v.near(p)) }

  ray(eye,dir,reach) {
    let hit=this.world.ray(eye,dir,reach)
    for(const car of this.vehicles) hit=car.ray(eye,dir,hit?.distance??reach) || hit
    return this.world.debrisRay(eye,dir,hit?.distance??reach) || hit
  }

  action(id,tool,eye,player) {
    const own=this.driving(id)
    if(tool===72) {
      if(own) {
        own.driver=null
        own.driving=false
        own.speed=own.steer=own.rx=own.rz=0
        own.input(0)
      }
      return
    }
    if(tool===73 && !own) return false
    if(tool!==7 && tool!==73) return own?.input(tool-8)
    // Resolve entry from the transmitted position, even on the sender.
    const avatar={eye,x:eye[0],y:eye[1]-1.65,z:eye[2]}
    const car=own || this.nearby(avatar)
    if(!car || !car.toggle(this.world,avatar)) return false
    car.input(0)
    car.driver=own?null:id
    if(player) {
      delete avatar.eye
      Object.assign(player,avatar)
    }
    return true
  }

  step(dt) {
    for(const car of this.vehicles) if(car.driving) {
      car.hold-=dt
      if(car.hold<=0) car.keys.clear()
      car.step(this.world,{},car.keys,dt)
    }
  }

  collide(car,x,z,yaw) {
    const s=Math.sin(yaw),c=Math.cos(yaw)
    for(const other of this.vehicles) {
      if(other===car || Math.hypot(x-other.x,z-other.z)>8.4) continue
      const skin=car.skin
      for(let k=0;k<skin.length;k+=3) {
        const point=[x+s*skin[k]+c*skin[k+1],(skin[k+2]+.5)/SCALE,z-c*skin[k]+s*skin[k+1]]
        if(!other.includes(...point)) continue
        const speed=Math.hypot(car.speed,other.speed)
        if(speed>2.6) {
          other.crumple(point,speed)
          car.crumple(point,speed)
        }
        car.speed=other.speed=0
        return true
      }
    }
    return false
  }

  // Zorza reports what a loose piece did to a chassis. The same impulse
  // slows the car down when it is the one that pushes.
  dent(car,point,impulse,body) {
    car.speed*=1-Math.min(.4,impulse/9000)
    if(impulse<90 || (body.dents??=new Map()).get(car)>body.age-.35) return
    body.dents.set(car,body.age)
    // The chassis collides as one box. Move the dent to the nearest panel.
    const [f,r]=car.local(point[0],point[2]), s=Math.sin(car.yaw), c=Math.cos(car.yaw)
    let near=Infinity, panel=null
    for(const v of car.voxels) {
      const d=(v[0]-f)**2+(v[1]-point[1])**2+(v[2]-r)**2
      if(d<near) { near=d; panel=v }
    }
    if(!panel || near>1) return
    point=[car.x+panel[0]*s+panel[2]*c,panel[1],car.z-panel[0]*c+panel[2]*s]
    const normal=[0,-1,0]
    const lost=car.damage(point,normal,Math.min(1.5,.07+Math.cbrt(impulse*9)*.018))
    if(lost) car.onSmash?.({point,normal,id:M.Steel},lost)
  }

  // A felled tree is no solver body. Test the wood that leads its fall.
  crush(tree) {
    const {x,y,z,q,hinge:{outer}}=tree
    for(const car of this.vehicles) {
      if(!car.voxels.length || tree.crushed?.has(car) || Math.hypot(x-car.x,z-car.z)>16) continue
      for(let k=0;k<outer.length;k+=2) {
        const p=rotate(q,outer[k]), point=[x+p[0],y+p[1],z+p[2]]
        if(point[1]>=car.top || !car.includes(...point)) continue
        ;(tree.crushed??=new Set()).add(car)
        const normal=[0,-1,0], lost=car.damage(point,normal,Math.min(1.7,.1+Math.cbrt(tree.mass*tree.vy**2)*.017))
        if(lost) car.onSmash?.({point,normal,id:M.Steel},lost)
        break
      }
    }
  }
}
