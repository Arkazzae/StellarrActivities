import { quat } from 'zorzajs/core'
import { M } from './materials.js'

// A fast spray of fine grit sits inside larger, slower clouds. Separate
// emitters preserve simultaneous impacts when a whole facade hits at once.
const texture = {texture:1,sheet:{columns:2,rows:2,randomStart:true,fps:3},rotation:[0,6.28],spin:[-.9,.9]}
export const debrisKinds = [
  {...texture, name:'fallout',capacity:68,maxEmitters:8,shape:{kind:'sphere',radius:.39},speed:[.7,3.8],
    size:[.18,.59],spread:2.1,life:[1.1,2.7],sizeOverLife:[[0,.32],[.36,1.52],[1,3.6]],
    gravity:[.22,-.54,-.05],drag:1.55,soft:.3,turbulence:{amplitude:.28,frequency:.6},
    color:[[0,.42,.33,.23,.55],[.33,.35,.29,.26,.35],[1,.25,.24,.22,0]],sort:true,blend:'premultiplied'},
  {...texture,name:'engineSmoke',capacity:120,maxEmitters:1,shape:{kind:'sphere',radius:.095},
    speed:[.24,.52],size:[.16,.41],spread:.56,life:[1.6,2.85],sizeOverLife:[[0,.32],[.36,1.65],[1,3.8]],
    gravity:[.24,.89,-.06],drag:.42,soft:.21,turbulence:{amplitude:.17,frequency:.65},
    color:[[0,.16,.135,.12,.43],[.38,.096,.091,.088,.64],[1,.21,.205,.186,0]],sort:true,blend:'premultiplied'},
  {...texture,name:'steam',capacity:70,maxEmitters:1,shape:{kind:'sphere',radius:.037},speed:[.41,.63],
    size:[.048,.13],spread:.55,life:[.56,1.13],sizeOverLife:[[0,.5],[1,4.2]],
    gravity:[.08,.64,0],soft:.1,color:[[0,.82,.87,.94,.13],[.23,1,.95,.89,.41],[1,.73,.8,.93,0]],
    blend:'premultiplied'},
]
// Reserve the denser layer for impacts even during a long fracture wave.
const capacity = 208, splitLimit = 64
const brick = [M.Brick,M.Red,M.RedDark,M.RedLight]
const masonry = [M.Concrete,M.Stone,M.White,M.Cream,M.Slate,M.Gravel,M.Shale]
const clean = [M.Glass,M.Glow,M.Lamp,M.Tail,M.Steel,M.Iron,M.Roof,M.Tin]

export function createDust(scene,world) {
  const clouds=[], fx=scene.particles, q=quat.create()
  let cursor=0, bursts=0, splitCount=0
  const slots=Array.from({length:8},()=>fx.addEmitter('fallout'))
  let smoke=fx.addEmitter('engineSmoke'), nextSmoke=0
  function exhaust(vehicles,dt) {
    if(dt<=0 || (nextSmoke-=dt)>0) return
    nextSmoke=.115
    for(const car of vehicles) {
      if(car.engine>.74 || car.voxels.length<110) continue
      const [x,z]=car.point(car.type==='lift'?-1:car.type==='hatch'?1.48:1.75,0)
      fx.setEmitterPosition(smoke,x,car.type==='lift'?1.91:.84,z)
      fx.burst(smoke,car.power?1:2)
    }
  }
  let steam=fx.addEmitter('steam')
  function burst(point,id,weight,landing,density=1) {
    if (weight < 28) return
    const [x,y,z]=point
    const hard=clean.includes(id)
    const scale=Math.min(1.7,Math.cbrt(weight/1000))*(hard?.44:1)*(landing?1:.72)
    // Reserve the last two emitters for major landings, even when small
    // fragments arrive first. Glass and metal shed grit, not brick dust.
    if (bursts >= (landing ? scale>.8 ? 8 : 6 : 4)) return
    const emitter=slots[cursor++%slots.length]
    fx.setEmitterPosition(emitter,x,y,z)
    fx.burst(emitter,Math.ceil(scale*23*density))
    bursts++
    if (scale<.32) return
    const color=hard ? [.28,.302,.323] : brick.includes(id) ? [.40,.235,.159] :
      masonry.includes(id) ? [.43,.415,.375] : [.37,.30,.21]
    const room=Math.min(Math.ceil(capacity*density)-clouds.length,landing ? capacity : Math.ceil(splitLimit*density)-splitCount)
    if (room<=0) return
    const n=Math.min(room,Math.ceil(scale*density*(landing?10:4)))
    if(!landing) splitCount+=n
    // Stable positions and spin for the same impact in each player's view.
    let seed=Math.imul(x*8,73856093)^Math.imul(z*8,19349663)^Math.imul(y*8,83492791)^id
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    const low=y<0 ? y-.09 : .08
    for(let i=0;i<n;i++) {
      const angle=(i+random())*6.28/n, speed=(landing?5.8:2.1)*(.38+random())*scale
      const dx=Math.cos(angle),dz=Math.sin(angle)
      const puff=scene.spawn('billow',{castShadows:false,visible:false})
      scene.setUser(puff,random()*100,random()*100,0)
      const radius=scale*(.48+random()*1.23)
      clouds.push({puff,x:x+dx*radius,y:Math.max(low+.11,y+(random()-.5)*.84),z:z+dz*radius,
        vx:dx*speed,vy:landing ? .9+1.85*random() : (random()-.5)*2.2,vz:dz*speed,
        size:(1.52+random()*1.44)*scale,age:-random()*.12,
        life:1.47+random()*1.49+scale*(landing?1.18:.57),
        angle,spin:(random()-.5)*1.22,color,landing,low})
    }
  }
  function update(eye,dt,yaw,pitch,vapour) {
    bursts=0
    if(!dt) return
    if(vapour){
      fx.setEmitterPosition(steam,...vapour)
      fx.burst(steam,Math.ceil(36*dt))
    }
    let live=0
    for(const c of clouds){
      c.age+=dt
      if(c.age>=c.life) {
        if(!c.landing) splitCount--
        scene.despawn(c.puff)
        continue
      }
      clouds[live++]=c
      if(c.age<=0) continue
      if(c.age<=dt) scene.setVisible(c.puff,true)
      const t=c.age/c.life,drag=Math.exp(-1.38*dt)
      c.vx=c.vx*drag+.36*dt
      c.vz*=drag
      c.vy=c.vy*drag+(c.landing?.18:-.58)*dt
      const nx=c.x+c.vx*dt,nz=c.z+c.vz*dt
      if(world.get(Math.floor(nx*8),Math.floor(c.y*8),Math.floor(nz*8))) {
        c.vx*=-.23
        c.vz*=-.23
      } else { c.x=nx;c.z=nz }
      c.y=Math.max(c.low,c.y+c.vy*dt)
      const size=c.size*(.39+1.81*Math.sqrt(t))
      const distance=Math.hypot(eye[0]-c.x,eye[1]-c.y,eye[2]-c.z)
      const fade=Math.min(t*15,1,1.62*(1-t),Math.max(0,distance/size-.23))
      quat.fromYawPitchRoll(q,-yaw,pitch,c.angle+c.spin*c.age)
      scene.setTransform(c.puff,c.x,c.y,c.z,...q,size)
      scene.setTint(c.puff,...c.color,fade*(c.landing?.72:.51))
    }
    clouds.length=live
  }
  function reset(){
    for(const c of clouds) scene.despawn(c.puff)
    clouds.length=splitCount=cursor=bursts=0
    for(let i=0;i<slots.length;i++){
      fx.removeEmitter(slots[i],true)
      slots[i]=fx.addEmitter('fallout')
    }
    fx.removeEmitter(smoke,true)
    smoke=fx.addEmitter('engineSmoke')
    fx.removeEmitter(steam,true)
    steam=fx.addEmitter('steam')
  }
  return {burst,update,reset,exhaust}
}
