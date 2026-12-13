import { Stepper } from 'zorzajs/core'
import { World, sheet } from './world.js'
import { Player } from './player.js'
import { Lift } from './lift.js'
import { buildHarbour } from './harbour.js'
import { Contract } from './contract.js'
import { durations } from './tools.js'
import { coast } from './coast.js'
import { Fire } from './fire.js'
import { Cable } from './cables.js'
import { CameraMotion } from './motion.js'
import { Fixtures } from './fixtures.js'
import { portDetails } from './port-details.js'

const reach = [2.4,2.1,2.65,2.85,5.2]
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x))
const towards = (yaw,pitch) => [Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)]

export class Game {
  keys = new Set()
  world = new World()
  fire = new Fire(this.world)
  constructor(sound, notify, error, build = buildHarbour, landscape = coast) {
    this.level = build(this.world)
    if (build===buildHarbour) portDetails(this.world,this.level)
    this.lift = new Lift(this.world)
    this.coast = landscape
    this.sound = sound
    this.notify = notify
    this.error = error
    this.parked = {x:this.lift.x,z:this.lift.z}
    this.initial = this.world.data.slice()
    this.fire.onBurn = count=>{this.destroyed += count}
    this.world.onFracture = (point,id,count) => {
      this.displaced += count
      this.view?.fracture?.(point,id,count,false)
      if(count>140) sound.collapse(count)
    }
    this.world.onImpact = (point,id,count) => {
      this.motion.collapse(point,count,this.player)
      sound.collapse(count)
      this.view?.fracture?.(point,id,count,true)
    }
    this.reset(false)
  }
  reset(sandbox) {
    this.clock = new Stepper({rate:90,maxSteps:12},dt => this.fixed(dt))
    this.keys.clear()
    const {world,level} = this
    if (this.player) {
      // Only revert chunks that really changed, even after a large collapse.
      const bytes = world.data, original = this.initial
      for (let i=0;i<bytes.length;i++) if (bytes[i] !== original[i]) {
        const x = i%384, z = (i/384|0)%384, y = i/147456|0
        world.set(x,y,z,original[i])
      }
      world.particles.length = world.clusters.length = 0
      world.resetStructure()
      world.seed = 7463
      Object.assign(this.lift,this.parked,{yaw:Math.PI/2,rx:0,ry:0,rz:0,speed:0,steer:0,cooldown:0,driving:false,lastWalk:null})
      this.sound.drive(false,0)
      this.sound.spray(-1)
      this.sound.fire(0)
      this.fire.reset()
      this.view?.reset()
    }
    this.lift.onSmash = (hit,count) => this.contact(hit,count,2)
    this.cables = level.cables.map(pins=>new Cable(pins))
    this.motion = new CameraMotion()
    this.fixtures = new Fixtures(level,world)
    this.player = new Player(level.spawn)
    this.sandbox = sandbox
    this.contract = new Contract(level,sandbox)
    this.tool = this.requested = 0
    this.swap = this.phase = this.walk = this.time = this.shake = 0
    this.displaced = this.destroyed = this.swayX = this.swayY = this.hitPulse = 0
    this.attacking = this.torch = false
    this.sprayTime = this.cutTime = 0
    this.cutPoint = null
  }
  select(i) {
    if (this.lift.driving || this.requested === i) return
    this.requested = i
    this.cutTime = this.sprayTime = 0
    this.phase = 0
    this.sound.equip()
  }
  interact() {
    const {world,player,lift,contract} = this
    if (!lift.driving && contract.collect(world,player)) {
      this.sound.pickup()
      this.notify(contract.count === 1 ? 'Prom odpływa za 90 s' :
        contract.count === 3 ? 'Wróć na nabrzeże' : 'Odzyskano skrzynię')
    } else if (!lift.driving && this.fixtures.use(this)) return
    else if (lift.driving || lift.near(player)) {
      if (!lift.toggle(world,player)) return this.notify('Brak miejsca na wyjście')
      this.phase = 0
      this.attacking = false
      this.torch = false
      this.view.engine.cut()
    }
  }
  startSwing() {
    if (this.tool>=3 || this.phase || this.swap || this.lift.driving) return
    this.phase = 0.0001
    this.sound.swing(this.tool)
  }
  contact(hit,count,tool) {
    if (count === 0) return
    this.destroyed += count
    this.shake = [0.026,0.008,0.046][tool]
    this.hitPulse = 0.11
    this.sound.impact(tool,hit.id,count)
    this.view?.impact(hit.point,hit.id,count,tool===1)
  }
  target() {
    return this.world.ray(this.player.eye,this.player.dir,reach[this.tool])
  }
  get spraying() {
    return this.tool>=3 && !this.swap && !this.lift.driving && this.attacking
  }
  continuous(dt) {
    this.phase = clamp(this.phase+(this.spraying ? dt : -dt)/durations[this.tool],0,.5)
    this.sprayTime = Math.max(0,this.sprayTime-dt)
    if (!this.spraying) this.cutPoint = null
    this.cutTime = Math.max(0,this.cutTime-dt)
    if (!this.spraying || this.sprayTime) return
    this.sprayTime = .085
    const hit = this.target()
    if (this.tool===3) {
      if (!hit) { this.cutPoint = null; return }
      if (this.fire.ignite(hit)) this.view.impact(hit.point,hit.id,2,true)
      if (!sheet.has(hit.id)) { this.cutPoint = null; return }
      if (!this.cutPoint || Math.hypot(...hit.point.map((v,i)=>v-this.cutPoint[i]))>.16) {
        this.cutPoint = hit.point
        this.cutTime = .16
      } else if (!this.cutTime) {
        this.cutPoint = null
        this.destroyed += this.world.hit(hit,3)
        this.hitPulse = .07
      }
    } else {
      const eye = this.player.eye, dir = this.player.dir
      const end = hit?.distance ?? reach[4]
      for (let t=.3;t<end;t+=.45) this.fire.extinguish(eye.map((v,i)=>v+dir[i]*t),.28+t*.16)
      if (hit) this.fire.extinguish(hit.point,.67+end*.08)
    }
  }
  turn(dx,dy) {
    const p = this.player
    if (this.lift.driving) return
    p.yaw += dx
    p.pitch = clamp(p.pitch-dy,-1.47,1.47)
    this.swayX = clamp(this.swayX+dx*.44,-.1,.1)
    this.swayY = clamp(this.swayY-dy*.44,-.1,.1)
  }
  fixed(dt) {
    const {player:p,lift,world,keys} = this
    this.time += dt
    this.hitPulse = Math.max(0,this.hitPulse-dt)
    this.swayX *= Math.exp(-12*dt)
    this.swayY *= Math.exp(-12*dt)
    this.shake *= Math.exp(-13*dt)
    if (!lift.driving) {
      const falling = p.vy
      p.step(world,keys,dt)
      if (p.grounded && falling < -3.4) {
        this.motion.land(-falling)
        this.shake = .019
        this.sound.land()
      }
      if (p.grounded && p.speed>.2) {
        const prev = Math.floor(this.walk/Math.PI)
        this.walk += p.speed*2.15*dt
        if (Math.floor(this.walk/Math.PI) !== prev) this.sound.step(p.speed>5)
      }
      const dx = Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'))
      const dy = Number(keys.has('ArrowDown'))-Number(keys.has('ArrowUp'))
      if (dx || dy) this.turn(dx*dt*1.9,dy*dt*1.5)
      if (this.tool !== this.requested) {
        this.swap = Math.min(1,this.swap+dt*9)
        if (this.swap === 1) this.tool = this.requested
      } else this.swap = Math.max(0,this.swap-dt*7)
      if (this.attacking) this.startSwing()
      if (this.tool>=3) this.continuous(dt)
      else if (this.phase) {
        const prev = this.phase
        this.phase += dt/durations[this.tool]
        if (prev < .38 && this.phase >= .38) {
          const hit = this.target()
          if (hit) this.contact(hit,world.hit(hit,this.tool),this.tool)
        }
        if (this.phase >= 1) this.phase = 0
      }
    }
    lift.step(world,p,keys,dt)
    this.motion.step(p,dt)
    this.fixtures.step(this,dt)
    world.step(dt,p)
    this.fire.step(dt)
    for (const cable of this.cables) cable.step(world,dt,this.time)
  }
  tick(dt) {
    this.clock.advance(dt)
    this.contract.step(this.player,dt)
    this.sound.drive(this.lift.driving,this.lift.speed)
    this.sound.spray(this.spraying ? this.tool : -1)
  }
  camera(home, motion, time) {
    const p = this.player, lift = this.lift, eye = p.eye
    let yaw = p.yaw, pitch = p.pitch, roll = 0
    if (home) {
      yaw -= .064 + (motion ? .028*Math.sin(time*.15) : 0)
      pitch = this.level.district ? .237 : .083
      eye[1] += .55
    } else if (lift.driving) {
      const sn = Math.sin(lift.yaw), cs = Math.cos(lift.yaw)
      const anchor = [lift.x,2.7,lift.z], arm = [-sn*7,2.8,cs*7]
      const length = Math.hypot(...arm)
      const wall = this.world.ray(anchor,arm,length)
      const fraction = wall ? Math.max(.05,(wall.distance-.22)/length) : 1
      if (fraction < .43) {
        eye[0] += sn*2.28
        eye[2] -= cs*2.28
        pitch = -.25
      } else {
        for (let i=0;i<3;i++) eye[i] = anchor[i]+arm[i]*fraction
        pitch = -.31
      }
    } else if (motion) {
      const shift = this.motion.sample(this.time,this.walk,this.shake)
      eye[0] += Math.cos(yaw)*shift.lateral
      eye[2] += Math.sin(yaw)*shift.lateral
      eye[1] += shift.vertical
      pitch += shift.pitch
      yaw += shift.yaw
      roll = shift.roll
    }
    return {
      eye,dir:towards(yaw,pitch),yaw,pitch,roll,torch:this.torch,
      showTool:!home && !lift.driving, tool:this.tool, phase:this.phase, swap:this.swap,
      walk:this.walk, speed:motion?p.speed:0, time:this.time,
      swayX:motion?this.swayX:0, swayY:motion?this.swayY:0,
    }
  }
}
