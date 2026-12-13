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
  {...texture,name:'steam',capacity:70,maxEmitters:1,shape:{kind:'sphere',radius:.037},speed:[.41,.63],
    size:[.048,.13],spread:.55,life:[.56,1.13],sizeOverLife:[[0,.5],[1,4.2]],
    gravity:[.08,.64,0],soft:.1,color:[[0,.82,.87,.94,.13],[.23,1,.95,.89,.41],[1,.73,.8,.93,0]],
    blend:'premultiplied'},
]
const rand = () => Math.random()-.5
// Reserve the denser layer for impacts even during a long fracture wave.
const capacity = 208, splitLimit = 64
const brick = [M.Brick,M.Red,M.RedDark,M.RedLight]
const masonry = [M.Concrete,M.Stone,M.White,M.Cream,M.Glass]

export function createDust(scene,world) {
  const clouds=[], fx=scene.particles, q=quat.create()
  let cursor=0, bursts=0, splitCount=0
  const slots=Array.from({length:8},()=>fx.addEmitter('fallout'))
  let steam=fx.addEmitter('steam')
  function burst(point,id,count,landing) {
    if (count < 28) return
    const [x,y,z]=point
    const scale=Math.min(1.7,Math.cbrt(count/1000))
    const color=brick.includes(id) ? [.40,.235,.159] : masonry.includes(id) ? [.43,.415,.375] : [.37,.30,.21]
    if (bursts<8) {
      const emitter=slots[cursor++%8]
      fx.setEmitterPosition(emitter,x,y,z)
      fx.burst(emitter,Math.ceil(scale*23))
      bursts++
    }
    const room=Math.min(capacity-clouds.length,landing ? capacity : splitLimit-splitCount)
    const n=Math.min(room,Math.ceil(scale*(landing?10:4)))
    if(!landing) splitCount+=n
    for(let i=0;i<n;i++) {
      const angle=Math.random()*6.28, speed=(landing?5.8:2.1)*(.38+Math.random())*scale
      const dx=Math.cos(angle),dz=Math.sin(angle)
      const puff=scene.spawn('billow',{castShadows:false,visible:false})
      scene.setUser(puff,Math.random()*100,Math.random()*100,0)
      const radius=scale*(.48+Math.random()*1.23)
      clouds.push({puff,x:x+dx*radius,y:Math.max(.19,y+rand()*.84),z:z+dz*radius,
        vx:dx*speed,vy:landing ? .9+1.85*Math.random() : rand()*2.2,vz:dz*speed,
        size:(1.52+Math.random()*1.44)*scale,age:-Math.random()*.12,
        life:1.47+Math.random()*1.49+scale*(landing?1.18:.57),
        angle,spin:rand()*1.22,color,landing})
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
      c.y=Math.max(.08,c.y+c.vy*dt)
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
    clouds.length=splitCount=0
    for(let i=0;i<slots.length;i++){
      fx.removeEmitter(slots[i],true)
      slots[i]=fx.addEmitter('fallout')
    }
    fx.removeEmitter(steam,true)
    steam=fx.addEmitter('steam')
  }
  return {burst,update,reset}
}
