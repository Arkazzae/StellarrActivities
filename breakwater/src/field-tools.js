import { action, chargeLimit, slots } from './equipment.js'
import { M } from './materials.js'
import { SCALE, GRAVITY } from './world.js'

const cellOf = hit => hit.point.map((v,i)=>Math.floor(v*SCALE-.01*hit.normal[i]))
const along = (eye,dir,d) => eye.map((v,i)=>v+d*dir[i])

// Only ordered commands and the shared simulation clock move debris or
// trigger pulses. A replay has no dependency on the current camera or roster.
export class FieldTools {
  grips = new Map()
  charges = []
  pulses = []
  delay = 0

  constructor(game) {
    this.game=game
  }

  target(eye,dir,slot) {
    const range=slots[slot].range
    return this.game.fleet.ray(eye,dir,range)
  }

  // Rendering may interpolate the beam independently of the ordered edits.
  beam(id,tool,eye,dir) {
    if (tool!==7 && tool!==8) return null
    const b=this.grips.get(id)?.body
    const point=b ? [b.x,b.y,b.z] : this.target(eye,dir,tool)?.point ?? along(eye,dir,slots[tool].range)
    return {tool,eye,point}
  }

  hold(id,eye,dir) {
    let grip=this.grips.get(id)
    if (!grip) {
      const hit=this.target(eye,dir,7)
      if (!hit || hit.vehicle) return
      const body=hit.body ? hit.body.count<=1500 ? hit.body : null : this.game.world.detach(hit)
      if (!body) return
      body.grip=true
      this.game.world.space.thaw(body)
      body.wx=body.wy=body.wz=0
      // Start on the near side of a surface. A close hit must be pulled
      // towards the player instead of being shoved through its own opening.
      grip={body,distance:Math.max(.85,Math.min(2.55,hit.distance-.65))}
      this.grips.set(id,grip)
    }
    const wall=this.game.world.ray(eye,dir,3.2)
    grip.target=along(eye,dir,wall ? Math.max(.85,Math.min(grip.distance,wall.distance-.65)) : grip.distance)
    // Let go even if a peer disconnects before sending the button-up event.
    grip.remaining=.4
  }

  release(id) {
    const grip=this.grips.get(id)
    if (!grip) return
    const b=grip.body
    b.grip=false
    b.vx*=.3; b.vy*=.3; b.vz*=.3
    this.grips.delete(id)
  }

  leave(id) {
    this.release(id)
    this.charges=this.charges.filter(mark=>mark.id!==id)
  }

  count(id) {
    return this.charges.reduce((n,mark)=>n+Number(mark.id===id),0)
  }

  place(id,hit) {
    if (!hit || hit.vehicle || hit.body || hit.id===M.Bedrock) return
    const {point,normal}=hit, cell=cellOf(hit)
    if (this.count(id)>=chargeLimit || this.charges.length+this.pulses.length>=4*chargeLimit ||
        this.charges.some(m=>m.id===id && Math.hypot(...m.point.map((v,i)=>v-point[i]))<.45)) return
    this.charges.push({id,point,normal,cell,material:hit.id})
  }

  trigger(id) {
    const own=this.charges.filter(mark=>mark.id===id)
    this.charges=this.charges.filter(mark=>mark.id!==id)
    this.pulses.push(...own)
  }

  laser(hit,dir,local) {
    const game=this.game, count=game.strike(hit,8,dir)
    if (!count) return
    game.destroyed+=count
    if (!hit.vehicle && !hit.body) {
      // The centre cell is gone. Light exposed material on the fresh edge
      // instead of attaching a fire to air or to the far side of the wall.
      const cell=cellOf(hit)
      rim:for (let axis=0;axis<3;axis++) for (const sign of [-1,1]) {
        if (hit.normal[axis]) continue
        const [x,y,z]=cell.map((v,i)=>i===axis?v+sign:v)
        if (game.fire.add(x,y,z,game.world.get(x,y,z))) break rim
      }
    }
    if (!game.replaying) {
      if (local) game.hitPulse=.065
      game.view?.impact(hit.point,hit.id,count,true)
    }
  }

  apply({id,tool,eye,dir}) {
    if (tool===action.release) return this.release(id)
    if (tool===action.grip) return this.hold(id,eye,dir)
    if (tool===action.pulse) return this.trigger(id)
    const slot=slots.findIndex(s=>s.command===tool)
    if (slot<0) return
    const hit=this.target(eye,dir,slot)
    if (!hit) return
    if (tool===action.place) return this.place(id,hit)
    const game=this.game
    if (tool===action.laser) return this.laser(hit,dir,id===game.localId)
    game.contact(hit,game.strike(hit,slot,dir),slot,id===game.localId)
  }

  step(dt) {
    const game=this.game
    for (const [id,grip] of this.grips) {
      const {body:b,target:[x,y,z]}=grip
      grip.remaining-=dt
      if (grip.remaining<=0 || b.gone) {
        this.release(id)
        continue
      }
      // Damped attraction leaves all contact resolution to Zorza and the
      // voxel field. Changing the view never teleports a held piece.
      const dx=x-b.x,dy=y-b.y,dz=z-b.z
      const gain=1-Math.exp(-22*dt)
      const speed=9/Math.max(1,Math.hypot(dx,dy,dz))
      if (b.asleep) game.world.space.thaw(b)
      b.vx+=(dx*speed-b.vx)*gain
      b.vy+=(dy*speed-b.vy)*gain+GRAVITY*dt
      b.vz+=(dz*speed-b.vz)*gain
      b.wx*=.8; b.wy*=.8; b.wz*=.8
    }
    // A marker on a demolished cell disappears. Triggered groups are
    // already committed and resolve in placement order, one cut at a time.
    for (let i=this.charges.length-1;i>=0;i--) {
      if (!game.world.get(...this.charges[i].cell)) this.charges.splice(i,1)
    }
    this.delay=Math.max(0,this.delay-dt)
    if (this.delay || !this.pulses.length) return
    this.delay=.14
    const {id,point,normal,material}=this.pulses.shift()
    const hit={point,normal,id:material}
    let count=game.world.hit(hit,9)
    for (const car of game.fleet.vehicles) {
      if (car.voxels.length && Math.hypot(car.x-point[0],car.z-point[2])<6) {
        count+=car.damage(point,normal,2.25)
      }
    }
    game.contact(hit,count,9,id===game.localId)
    if (!game.replaying) game.view?.pulse?.(point)
  }
}
